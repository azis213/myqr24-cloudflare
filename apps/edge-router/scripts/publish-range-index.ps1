#requires -Version 7.0
<#
.SYNOPSIS
Veröffentlicht den Range-Index des Edge Routers aus `config/ranges.json` in der
Staging-Umgebung.

.DESCRIPTION
Interim-Pfad ohne eigenen Admin-Worker: Das Dokument wird lokal vollständig
gegen die Regeln des Scan-Workers geprüft und anschließend mit
`wrangler kv key put` in den KV-Key `tag-range-index` geschrieben.

Quelle ist die versionierte Router-Konfiguration `apps/edge-router/config/ranges.json`
– der Range-Index liegt damit in der Komponente selbst und nicht mehr in der
Staging-Test-Suite.

Das Skript ist kein Deployment und schreibt keine Secrets:

* Es adressiert ausschließlich `--env staging` der Edge-Router-Konfiguration und
  prüft vorher Worker-Name und KV-Namespace-ID.
* Ein ungültiges Dokument wird nie geschrieben (fail-closed; alle Fehler werden
  gesammelt und gemeinsam gemeldet).
* Vor dem Schreiben wird der aktuelle Remote-Stand gelesen und unter
  `artifacts/` gesichert; nach dem Schreiben wird der Key zurückgelesen und mit
  der Datei verglichen.

Die Prüfungen spiegeln `isValidRange`/`isValidRangeIndex` aus
`apps/edge-router/src/index.ts` und `isCanonicalValue` aus
`apps/edge-router/src/codec/index.ts`. Eine Regeländerung dort gehört auch hier
nachgezogen. Das optionale Feld `type` (`[a-z][a-z0-9_-]{0,31}`) wird geprüft und
in die kanonische Serialisierung aufgenommen, damit der Diff Typänderungen zeigt.

.PARAMETER Path
Dokument mit dem Range-Index. Default: `../config/ranges.json`.

.PARAMETER DryRun
Nur prüfen, Remote-Stand lesen und Unterschiede zeigen; nichts schreiben.

.PARAMETER NoBackup
Kein Backup des vorherigen Remote-Stands schreiben.

.PARAMETER ReadBackTimeoutSeconds
Maximale Wartezeit in Sekunden, die der Read-back auf die KV-Propagation wartet
(Default 90). KV ist eventual consistent; ein sofortiger Vergleich schlägt
fälschlich fehl.

.PARAMETER ReadBackDelaySeconds
Pause in Sekunden zwischen zwei Read-back-Versuchen (Default 10).

.EXAMPLE
pwsh -NoProfile -File apps/edge-router/scripts/publish-range-index.ps1 -DryRun

.EXAMPLE
pwsh -NoProfile -File apps/edge-router/scripts/publish-range-index.ps1

.EXAMPLE
pwsh -NoProfile -File apps/edge-router/scripts/publish-range-index.ps1 -Path ../config/ranges.json -DryRun
#>
[CmdletBinding()]
param(
    [string]$Path,
    [switch]$DryRun,
    [switch]$NoBackup,
    [ValidateRange(10, 600)]
    [int]$ReadBackTimeoutSeconds = 90,
    [ValidateRange(1, 60)]
    [int]$ReadBackDelaySeconds = 10
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$edgeRouterPath = Join-Path $repositoryRoot 'apps\edge-router'
$configPath = 'wrangler.toml'
$configFullPath = Join-Path $edgeRouterPath $configPath
$modulePath = Join-Path $repositoryRoot 'test\20-test-staging\staging-deployment.ps1'
$expectedWorkerName = 'myqr24-edge-routing-staging'
$expectedKvNamespaceId = 'e05d3c9ead4b40b389e0e63db098e87a'
$keyName = 'tag-range-index'
$kvBinding = 'TAG_CONFIG'
$artifactsPath = Join-Path $PSScriptRoot 'artifacts'
$supportedLengths = @(6, 8, 10)
$identifierPattern = '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'
$routePattern = '^[a-z][a-z0-9]{0,7}$'
# Optionaler Range-Typ (`claimable`, `free`, ...). Der Router prüft nur die
# Struktur und reicht den Wert als `{rangeType}` an das Redirect-Ziel weiter.
$rangeTypePattern = '^[a-z][a-z0-9_-]{0,31}$'
$maximumDocumentBytes = 25 * 1024 * 1024
# KV ist eventual consistent (global üblich bis etwa 60 s): der Read-back pollt
# daher bis zu $ReadBackTimeoutSeconds Sekunden, statt nach wenigen Sekunden
# fälschlich einen Propagationsfehler zu melden.
$readBackAttempts = [int][Math]::Max(1, [Math]::Ceiling($ReadBackTimeoutSeconds / [double]$ReadBackDelaySeconds) + 1)

if (-not $Path) {
    $Path = Join-Path $PSScriptRoot '..\config\ranges.json'
}

function Get-Base36Bound {
    [CmdletBinding()]
    param([Parameter(Mandatory)][int]$Exponent)

    return [System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]::new(36), $Exponent)
}

function ConvertFrom-RangeBound {
    [CmdletBinding()]
    param([AllowNull()][object]$Value)

    if ($Value -isnot [string] -or $Value -notmatch '^\d+$') {
        return $null
    }

    return [System.Numerics.BigInteger]::Parse($Value, [System.Globalization.CultureInfo]::InvariantCulture)
}

function ConvertTo-CanonicalRangeIndexJson {
    <#
    .SYNOPSIS
    Serialisiert ein geprüftes Dokument mit fester Feldreihenfolge, damit
    Datei und zurückgelesener Remote-Stand byteweise vergleichbar sind.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][System.Collections.IDictionary]$Document)

    $canonicalRanges = @()
    foreach ($range in @($Document['ranges'])) {
        $entry = [ordered]@{
            id      = [string]$range['id']
            start   = [string]$range['start']
            end     = [string]$range['end']
            groupId = [string]$range['groupId']
            length  = [int]$range['length']
            active  = [bool]$range['active']
        }
        if ($range.ContainsKey('type')) {
            $entry['type'] = [string]$range['type']
        }
        if ($range.ContainsKey('description')) {
            $entry['description'] = [string]$range['description']
        }
        if ($range.ContainsKey('routes')) {
            $entry['routes'] = @(@($range['routes']) | ForEach-Object { [string]$_ })
        }
        $canonicalRanges += $entry
    }

    $canonical = [ordered]@{
        version = [int]$Document['version']
        ranges  = @($canonicalRanges)
    }

    return (ConvertTo-Json -InputObject $canonical -Depth 10 -Compress)
}

function Test-RangeIndexDocument {
    <#
    .SYNOPSIS
    Prüft ein Range-Index-Dokument gegen die Regeln des Scan-Workers und gibt
    alle Verstöße zurück. Ein leeres Ergebnis bedeutet: schreibbar.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][hashtable]$Document)

    $errors = [System.Collections.Generic.List[string]]::new()

    if (-not $Document.ContainsKey('version')) {
        $errors.Add('version fehlt; der Scan-Worker erwartet ein Dokument mit version und ranges.')
    }
    elseif (-not ($Document['version'] -is [int] -or $Document['version'] -is [long])) {
        $errors.Add('version muss eine Zahl sein.')
    }
    elseif ([int]$Document['version'] -ne 2) {
        $errors.Add(('version {0} wird nicht unterstützt (erwartet: 2).' -f $Document['version']))
    }

    if (-not $Document.ContainsKey('ranges')) {
        $errors.Add('ranges fehlt; der Scan-Worker wertet das Dokument dann nicht aus.')
        return $errors
    }
    if ($Document['ranges'] -isnot [System.Collections.IList]) {
        $errors.Add('ranges muss ein Array sein.')
        return $errors
    }

    $ranges = @($Document['ranges'])
    if ($ranges.Count -eq 0) {
        $errors.Add('ranges ist leer; der Scan-Worker würde keine TAG-ID mehr auflösen.')
    }

    $previousEnd = [System.Numerics.BigInteger]::MinusOne
    $ids = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)

    for ($index = 0; $index -lt $ranges.Count; $index++) {
        $label = 'ranges[{0}]' -f $index
        $range = $ranges[$index]

        if ($range -isnot [hashtable]) {
            $errors.Add(('{0} ist kein Objekt.' -f $label))
            continue
        }

        $id = if ($range.ContainsKey('id')) { $range['id'] } else { $null }
        if ($id -isnot [string] -or $id -notmatch $identifierPattern) {
            $errors.Add(('{0}.id muss dem Muster {1} entsprechen.' -f $label, $identifierPattern))
        }
        elseif (-not $ids.Add($id)) {
            $errors.Add(('{0}.id "{1}" ist nicht eindeutig.' -f $label, $id))
        }

        $groupId = if ($range.ContainsKey('groupId')) { $range['groupId'] } else { $null }
        if ($groupId -isnot [string] -or $groupId -notmatch $identifierPattern) {
            $errors.Add(('{0}.groupId muss dem Muster {1} entsprechen.' -f $label, $identifierPattern))
        }

        if ($range.ContainsKey('type')) {
            $rangeType = $range['type']
            if ($rangeType -isnot [string] -or $rangeType -notmatch $rangeTypePattern) {
                $errors.Add(('{0}.type muss dem Muster {1} entsprechen (Feld ist optional).' -f $label, $rangeTypePattern))
            }
        }

        if ($range.ContainsKey('description')) {
            $description = $range['description']
            if ($description -isnot [string] -or $description.Length -lt 1 -or $description.Length -gt 200) {
                $errors.Add(('{0}.description muss ein String mit 1 bis 200 Zeichen sein (Feld ist optional).' -f $label))
            }
        }

        if (-not $range.ContainsKey('active') -or $range['active'] -isnot [bool]) {
            $errors.Add(('{0}.active muss ein Boolean sein.' -f $label))
        }

        $length = if ($range.ContainsKey('length')) { $range['length'] } else { $null }
        $lengthIsValid = ($length -is [int] -or $length -is [long]) -and ($supportedLengths -contains [int]$length)
        if (-not $lengthIsValid) {
            $errors.Add(('{0}.length muss 6, 8 oder 10 sein.' -f $label))
        }

        $startText = if ($range.ContainsKey('start')) { $range['start'] } else { $null }
        $endText = if ($range.ContainsKey('end')) { $range['end'] } else { $null }
        $start = ConvertFrom-RangeBound -Value $startText
        $end = ConvertFrom-RangeBound -Value $endText

        if ($null -eq $start) {
            $errors.Add(('{0}.start muss ein dezimaler String sein (Base36-Wert als Ganzzahl).' -f $label))
        }
        if ($null -eq $end) {
            $errors.Add(('{0}.end muss ein dezimaler String sein (Base36-Wert als Ganzzahl).' -f $label))
        }

        if ($null -ne $start -and $null -ne $end) {
            if ([System.Numerics.BigInteger]::Compare($start, $end) -gt 0) {
                $errors.Add(('{0}: start ({1}) liegt hinter end ({2}).' -f $label, $startText, $endText))
            }

            if ([System.Numerics.BigInteger]::Compare($start, $previousEnd) -le 0) {
                $errors.Add(('{0}: start ({1}) muss über dem Ende der vorherigen Range ({2}) liegen; der Index muss global streng aufsteigend und überlappungsfrei sein.' -f $label, $startText, $previousEnd))
            }

            if ($lengthIsValid) {
                $canonicalLength = [int]$length
                $lowerBound = Get-Base36Bound -Exponent ($canonicalLength - 2)
                $upperBound = Get-Base36Bound -Exponent $canonicalLength

                if ([System.Numerics.BigInteger]::Compare($start, $lowerBound) -lt 0 -or
                    [System.Numerics.BigInteger]::Compare($start, $upperBound) -ge 0) {
                    $errors.Add(('{0}: start ({1}) liegt nicht im kanonischen Raum für {2} Stellen [{3}, {4}).' -f $label, $startText, $canonicalLength, $lowerBound, $upperBound))
                }
                if ([System.Numerics.BigInteger]::Compare($end, $lowerBound) -lt 0 -or
                    [System.Numerics.BigInteger]::Compare($end, $upperBound) -ge 0) {
                    $errors.Add(('{0}: end ({1}) liegt nicht im kanonischen Raum für {2} Stellen [{3}, {4}).' -f $label, $endText, $canonicalLength, $lowerBound, $upperBound))
                }
            }

            $previousEnd = $end
        }

        if ($range.ContainsKey('routes')) {
            $routes = $range['routes']
            if ($routes -isnot [System.Collections.IList] -or @($routes).Count -eq 0) {
                $errors.Add(('{0}.routes muss ein nicht leeres Array sein (Feld weglassen = alle Routen).' -f $label))
            }
            else {
                $seenRoutes = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
                for ($routeIndex = 0; $routeIndex -lt @($routes).Count; $routeIndex++) {
                    $route = @($routes)[$routeIndex]
                    if ($route -isnot [string] -or $route -notmatch $routePattern) {
                        $errors.Add(('{0}.routes[{1}] muss dem Muster {2} entsprechen.' -f $label, $routeIndex, $routePattern))
                    }
                    elseif (-not $seenRoutes.Add($route)) {
                        $errors.Add(('{0}.routes[{1}] "{2}" ist doppelt.' -f $label, $routeIndex, $route))
                    }
                }
            }
        }
    }

    return $errors
}

function Get-RemoteRangeIndex {
    <#
    .SYNOPSIS
    Liest den aktuellen KV-Stand read-only. Ein fehlender Key ist kein Fehler,
    ein Auth- oder Netzwerkfehler dagegen schon.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$NpxExecutable,
        [Parameter(Mandatory)][string]$WorkingDirectory,
        [Parameter(Mandatory)][string]$ConfigPath,
        [Parameter(Mandatory)][string]$Binding,
        [Parameter(Mandatory)][string]$KeyName
    )

    Push-Location $WorkingDirectory
    $previousOutputEncoding = [Console]::OutputEncoding
    try {
        # wrangler liefert UTF-8. Ohne diese Umstellung dekodiert PowerShell die
        # Ausgabe mit der Konsolen-Codepage; Umlaute in `description` wuerden den
        # semantischen Vergleich faelschlich scheitern lassen.
        [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
        $raw = & $NpxExecutable wrangler kv key get $KeyName --binding $Binding --remote --config $ConfigPath --env staging --text 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        [Console]::OutputEncoding = $previousOutputEncoding
        Pop-Location
    }

    $text = (($raw | Out-String) -replace "`0", '').Trim()

    if ($exitCode -ne 0) {
        if ($text -match "(?i)couldn't find key|key not found|not found") {
            return [pscustomobject]@{ Exists = $false; Text = ''; Document = $null }
        }
        throw "Der Remote-Stand von '$KeyName' konnte nicht gelesen werden (Exit-Code $exitCode). Prüfe Anmeldung und Netzwerk: $text"
    }

    $document = $null
    if ($text.Length -gt 0) {
        $startIndex = $text.IndexOf('{')
        $jsonText = if ($startIndex -gt 0) { $text.Substring($startIndex) } else { $text }
        try {
            $document = ConvertFrom-Json -InputObject $jsonText -AsHashtable -ErrorAction Stop
        }
        catch {
            throw "'$KeyName' enthält keinen lesbaren JSON-Stand. Das Skript überschreibt einen unbekannten Wert nicht. Rohinhalt: $jsonText"
        }
    }

    return [pscustomobject]@{ Exists = ($text.Length -gt 0); Text = $text; Document = $document }
}

function Write-RangeIndexSummary {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][hashtable]$Document,
        [Parameter(Mandatory)][string]$Title
    )

    $ranges = @($Document['ranges'])
    Write-Host $Title -ForegroundColor Cyan
    Write-Host (('  Ranges: {0}' -f $ranges.Count)) -ForegroundColor Green

    foreach ($length in $supportedLengths) {
        $count = @($ranges | Where-Object { $_.ContainsKey('length') -and [int]$_['length'] -eq $length }).Count
        Write-Host (('  {0} Stellen: {1}' -f $length, $count)) -ForegroundColor Green
    }

    $inactive = @($ranges | Where-Object { $_.ContainsKey('active') -and $_['active'] -eq $false }).Count
    Write-Host (('  inaktiv: {0}' -f $inactive)) -ForegroundColor Green

    foreach ($range in $ranges) {
        if ($range -isnot [hashtable]) { continue }
        $routes = if ($range.ContainsKey('routes')) { (@($range['routes']) -join ', ') } else { '<alle>' }
        Write-Host (('  - {0} [{1}] length={2} {3}..{4} group={5} routes={6} active={7}' -f `
            $range['id'], $(if ($range['active'] -eq $true) { 'aktiv' } else { 'inaktiv' }), $range['length'], `
            $range['start'], $range['end'], $range['groupId'], $routes, $range['active'])) -ForegroundColor Gray
    }
}

function Write-RangeIndexDifference {
    <#
    .SYNOPSIS
    Zeigt je Range-ID, was sich gegenüber dem Remote-Stand ändert.
    #>
    [CmdletBinding()]
    param(
        [AllowNull()][object]$CurrentDocument,
        [Parameter(Mandatory)][hashtable]$TargetDocument
    )

    $targetById = [ordered]@{}
    foreach ($range in @($TargetDocument['ranges'])) {
        $targetById[[string]$range['id']] = (ConvertTo-CanonicalRangeIndexJson -Document ([ordered]@{ version = 2; ranges = @($range) }))
    }

    if ($null -eq $CurrentDocument) {
        Write-Host '  Remote: kein bestehender Stand (erstmaliges Schreiben).' -ForegroundColor Yellow
        foreach ($id in $targetById.Keys) {
            Write-Host (('  + {0}' -f $id)) -ForegroundColor Yellow
        }
        return
    }

    $currentById = [ordered]@{}
    foreach ($range in @($CurrentDocument['ranges'])) {
        if ($range -isnot [hashtable]) { continue }
        $currentById[[string]$range['id']] = (ConvertTo-CanonicalRangeIndexJson -Document ([ordered]@{ version = 2; ranges = @($range) }))
    }

    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($id in $targetById.Keys) {
        [void]$seen.Add($id)
        if (-not $currentById.Contains($id)) {
            Write-Host (('  + {0} (neu)' -f $id)) -ForegroundColor Yellow
        }
        elseif ($currentById[$id] -cne $targetById[$id]) {
            Write-Host (('  ~ {0} (geändert)' -f $id)) -ForegroundColor Yellow
        }
        else {
            Write-Host (('  = {0} (unverändert)' -f $id)) -ForegroundColor DarkGray
        }
    }

    foreach ($id in $currentById.Keys) {
        if (-not $seen.Contains($id)) {
            Write-Host (('  - {0} (entfernt)' -f $id)) -ForegroundColor Yellow
        }
    }
}

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Modul fehlt: $modulePath"
}
. $modulePath

if (-not (Test-Path -LiteralPath $configFullPath -PathType Leaf)) {
    throw "Die Edge-Router-Konfiguration fehlt: $configFullPath"
}

$config = Get-Content -LiteralPath $configFullPath -Raw
if ($config -notmatch '(?m)^\[env\.staging\]\s*$') {
    throw 'Die Wrangler-Konfiguration enthält keinen [env.staging]-Abschnitt.'
}
if ($config -notmatch ('(?m)^name\s*=\s*"{0}"\s*$' -f [regex]::Escape($expectedWorkerName))) {
    throw "Die Staging-Konfiguration definiert nicht den erwarteten Worker '$expectedWorkerName'."
}
if ($config -notmatch ('binding\s*=\s*"{0}"' -f [regex]::Escape($kvBinding))) {
    throw "Die Staging-Konfiguration bindet nicht die KV-Bindung '$kvBinding'."
}
if ($config -notmatch [regex]::Escape($expectedKvNamespaceId)) {
    throw "Die Staging-Konfiguration bindet nicht den erwarteten KV-Namespace $expectedKvNamespaceId."
}

if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "Die Index-Datei fehlt: $Path"
}
$resolvedPath = (Resolve-Path -LiteralPath $Path).Path
$fileInfo = Get-Item -LiteralPath $resolvedPath
if ($fileInfo.Length -eq 0) {
    throw "Die Index-Datei ist leer: $resolvedPath"
}
if ($fileInfo.Length -gt $maximumDocumentBytes) {
    throw ("Die Index-Datei ist {0} Bytes groß und überschreitet das KV-Limit von {1} Bytes." -f $fileInfo.Length, $maximumDocumentBytes)
}

$bytes = [System.IO.File]::ReadAllBytes($resolvedPath)
if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
    throw "Die Index-Datei beginnt mit einem UTF-8-BOM. Speichere sie ohne BOM, damit JSON.parse im Worker den Wert lesen kann: $resolvedPath"
}

$rawJson = [System.Text.Encoding]::UTF8.GetString($bytes)
try {
    $document = ConvertFrom-Json -InputObject $rawJson -AsHashtable -ErrorAction Stop
}
catch {
    throw "Die Index-Datei enthält kein gültiges JSON: $resolvedPath. $($_.Exception.Message)"
}
if ($document -isnot [hashtable]) {
    throw "Die Index-Datei muss ein JSON-Objekt mit version und ranges enthalten: $resolvedPath"
}

$errors = @(Test-RangeIndexDocument -Document $document)
if ($errors.Count -gt 0) {
    $listed = $errors | Select-Object -First 25
    $message = "Das Dokument ist ungültig; es wurde nichts geschrieben ({0} Verstoß/Verstöße):`n  - {1}" -f $errors.Count, ($listed -join "`n  - ")
    if ($errors.Count -gt $listed.Count) {
        $message += "`n  … und {0} weitere." -f ($errors.Count - $listed.Count)
    }
    throw $message
}

Write-Host ''
Write-Host 'Range-Index für Staging' -ForegroundColor Cyan
Write-Host "Quelle: $resolvedPath" -ForegroundColor Green
Write-Host "Ziel: apps/edge-router/$configPath · Environment staging · KV '$kvBinding' · Key '$keyName'" -ForegroundColor Green
Write-RangeIndexSummary -Document $document -Title 'Dokument:'

$npxExecutable = Get-StagingNpxExecutable
Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $edgeRouterPath

$remote = Get-RemoteRangeIndex -NpxExecutable $npxExecutable `
    -WorkingDirectory $edgeRouterPath `
    -ConfigPath $configPath `
    -Binding $kvBinding `
    -KeyName $keyName

Write-Host ''
if ($remote.Document) {
    Write-RangeIndexSummary -Document $remote.Document -Title 'Remote-Stand:'
}
else {
    Write-Host 'Remote-Stand: kein Dokument vorhanden.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Unterschiede (Remote -> Datei):' -ForegroundColor Cyan
Write-RangeIndexDifference -CurrentDocument $remote.Document -TargetDocument $document

if ($DryRun) {
    Write-Host ''
    Write-Host 'Dry-Run abgeschlossen; es wurde nichts geschrieben.' -ForegroundColor Cyan
    return
}

Write-Host ''
if ($remote.Exists -and -not $NoBackup) {
    if (-not (Test-Path -LiteralPath $artifactsPath)) {
        New-Item -ItemType Directory -Path $artifactsPath -Force | Out-Null
    }
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
    $backupPath = Join-Path $artifactsPath ("{0}.staging.{1}.json" -f $keyName, $stamp)
    [System.IO.File]::WriteAllText($backupPath, $remote.Text, [System.Text.UTF8Encoding]::new($false))
    Write-Host "Vorheriger Remote-Stand gesichert: $backupPath" -ForegroundColor Yellow
    Write-Host 'Wiederherstellen (falls nötig): npx wrangler kv key put tag-range-index --binding TAG_CONFIG --remote --env staging --path <Backup>' -ForegroundColor Yellow
}
elseif ($remote.Exists) {
    Write-Host 'Backup wurde mit -NoBackup abgeschaltet.' -ForegroundColor Yellow
}

Write-Host 'Schreibe den Range-Index nach Staging ...' -ForegroundColor Cyan
Push-Location $edgeRouterPath
try {
    & $npxExecutable wrangler kv key put $keyName --binding $kvBinding --remote --config $configPath --env staging --path $resolvedPath
    if ($LASTEXITCODE -ne 0) {
        throw "Der KV-Write ist fehlgeschlagen (Exit-Code $LASTEXITCODE)."
    }
}
finally {
    Pop-Location
}

$expectedJson = ConvertTo-CanonicalRangeIndexJson -Document $document
$actualJson = $null
for ($attempt = 1; $attempt -le $readBackAttempts; $attempt++) {
    $readBack = Get-RemoteRangeIndex -NpxExecutable $npxExecutable `
        -WorkingDirectory $edgeRouterPath `
        -ConfigPath $configPath `
        -Binding $kvBinding `
        -KeyName $keyName

    if ($readBack.Document) {
        $actualJson = ConvertTo-CanonicalRangeIndexJson -Document $readBack.Document
        if ($actualJson -ceq $expectedJson) {
            break
        }
    }

    if ($attempt -lt $readBackAttempts) {
        Write-Host ("KV noch nicht propagiert (Versuch {0}/{1}); nächste Prüfung in {2} s ..." -f $attempt, $readBackAttempts, $ReadBackDelaySeconds) -ForegroundColor Yellow
        Start-Sleep -Seconds $ReadBackDelaySeconds
    }
}

if ($actualJson -cne $expectedJson) {
    throw ("Der Read-back von '{0}' stimmt nach {1} s nicht mit der Datei überein. KV ist eventuell noch nicht propagiert; prüfe den Stand später erneut. Erwartet: {2} Erhalten: {3}" -f $keyName, $ReadBackTimeoutSeconds, $expectedJson, $actualJson)
}

Write-Host ''
Write-Host 'Read-back erfolgreich: der Remote-Stand entspricht der Datei (semantischer Vergleich über version, id, start, end, groupId, type, description, length, active und routes).' -ForegroundColor Green
Write-Host 'Der Scan-Worker liest den Index pro Anfrage; KV-Reads sind jedoch eventual consistent (global üblich bis etwa 60 Sekunden). Ein Worker-Deploy ist nicht nötig.' -ForegroundColor Cyan
Write-Host ("Veröffentlicht: {0} ({1} Ranges) aus {2}" -f $keyName, @($document['ranges']).Count, $resolvedPath) -ForegroundColor Green



