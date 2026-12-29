#requires -Version 7.0
<#
.SYNOPSIS
Legt eine Claimable-TAG-Range im Range-Index des Edge-Routers an (Staging).

.DESCRIPTION
Das Skript ergänzt eine Claim-Range im lokalen Staging-Index
`test/20-test-staging/seed/tag-range-index.staging.json` und veröffentlicht ihn
anschließend über `test/20-test-staging/publish-range-index-staging.ps1`.

Es ist bewusst klein gehalten: solange wir nicht in Produktion sind, brauchen wir
keine TAG Control Platform und keinen TCC, sondern ein reproduzierbares Skript.

Geprüft wird exakt das, was der Scan-Worker beim Lesen erzwingt
(`isValidRangeIndex` in `apps/edge-router/src/index.ts`):

* Längen 6, 8, 10 und kanonische Grenzen `36^(L-2) <= Wert < 36^L`,
* global streng aufsteigende, überlappungsfreie Ranges,
* eindeutige `id`, `groupId`-Muster und optionaler `routes`-Scope.

Ein ungültiges oder überlappendes Dokument wird nie geschrieben. Eine bestehende
Range wird nur ersetzt, wenn sie ausdrücklich per `-SupersedeRangeId` genannt
wird; mit `-KeepSupersededStart` bleibt ihr erster Wert als Testanker erhalten.

Was das Skript nicht tut: keine D1-Zeilen, keine Claim-PINs, keine KV-Gruppen,
keine `range-rule:`/`feature:`-Keys. Eine Claim-Range antwortet nur dann mit dem
Claim-Ziel, wenn `group:{GroupId}` und die Feature-Kette existieren – sonst
antwortet der Router fail-closed mit `404`.

Optional legt das Skript anschließend die **D1-Claim-Range** über die API an
(`POST /api/v1/claim-ranges`). Dafür liest es `scripts/tag-ranges/tag-ranges.json`
(Range, PIN, API-Basis, Admin-Key-Name) und den Admin-Key aus der dort genannten
Umgebungsvariable. `-SkipClaimRange` bleibt beim KV-Teil; `-DryRun` zeigt den
API-Payload ohne PIN; `-RotatePin` ersetzt eine vorhandene PIN (pin_version + 1).

.PARAMETER RangeId
Stabile Range-ID im Index (Muster `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`).

.PARAMETER GroupId
Gruppe im KV, die die Feature-Kette der Range bestimmt (`group:{GroupId}`).

.PARAMETER Start
Erster dekodierter kanonischer Wert als dezimaler String.

.PARAMETER Count
Anzahl claimbarer TAGs (Default 1000). Das Ende ist `Start + Count - 1`.

.PARAMETER Length
TAG-Länge 6, 8 oder 10 (Default 10).

.PARAMETER Routes
Optionaler Routen-Scope, z. B. `t` oder `t`,`t1`. Ohne Angabe gilt die Range für
alle unterstützten Routenfamilien.

.PARAMETER SupersedeRangeId
Entfernt diese bestehende Range aus dem Index, weil die neue Range sie
überlappt.

.PARAMETER KeepSupersededStart
Behält den ersten Wert der ersetzten Range als eigene Ein-Wert-Range (Testanker).

.PARAMETER IndexPath
Pfad der Index-Datei. Default: `test/20-test-staging/seed/tag-range-index.staging.json`.

.PARAMETER DryRun
Nur prüfen und Unterschiede zeigen; weder Datei noch KV werden verändert.

.PARAMETER NoPublish
Index-Datei schreiben, aber nicht nach KV veröffentlichen.

.EXAMPLE
pwsh -NoProfile -File apps/tag-app/scripts/claimable-tag-range.ps1 `
  -RangeId staging-claim-10-001 -GroupId staging-test `
  -Start 2821109907457 -Count 1000 -Length 10 -Routes t `
  -SupersedeRangeId staging-test-10-001 -KeepSupersededStart -DryRun

.EXAMPLE
pwsh -NoProfile -File apps/tag-app/scripts/claimable-tag-range.ps1 `
  -RangeId staging-claim-10-001 -GroupId staging-test `
  -Start 2821109907457 -Count 1000 -Length 10 -Routes t `
  -SupersedeRangeId staging-test-10-001 -KeepSupersededStart
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$RangeId,
    [Parameter(Mandatory)][string]$GroupId,
    [Parameter(Mandatory)][string]$Start,
    [ValidateRange(1, 1000000)][int]$Count = 1000,
    [ValidateSet(6, 8, 10)][int]$Length = 10,
    [string[]]$Routes,
    [string]$SupersedeRangeId,
    [switch]$KeepSupersededStart,
    [string]$IndexPath,
    [switch]$DryRun,
    [switch]$NoPublish,
    # Claim-Config (Range, PINs, API). Default: scripts/tag-ranges/tag-ranges.json
    [string]$Config,
    # Ueberschreibt die PIN aus der Config (hoechste Prioritaet).
    [string]$Pin,
    [switch]$RotatePin,
    # Nur KV-Range, keine D1-Claim-Range anlegen.
    [switch]$SkipClaimRange,
    [string]$ApiBaseUrl
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$edgeRouterPath = Join-Path $repositoryRoot 'apps\edge-router'
$seedPath = Join-Path $repositoryRoot 'test\20-test-staging\seed\tag-range-index.staging.json'
$publishScript = Join-Path $repositoryRoot 'test\20-test-staging\publish-range-index-staging.ps1'
$configPath = 'wrangler.toml'
$kvBinding = 'TAG_CONFIG'
$supportedLengths = @(6, 8, 10)
$identifierPattern = '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'
$routePattern = '^[a-z][a-z0-9]{0,7}$'
$defaultClaimConfigPath = Join-Path $repositoryRoot 'apps\tag-app\scripts\tag-ranges\tag-ranges.json'

if (-not $IndexPath) {
    $IndexPath = $seedPath
}

function Get-Base36Bound {
    [CmdletBinding()]
    param([Parameter(Mandatory)][int]$Exponent)

    return [System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]::new(36), $Exponent)
}

function ConvertTo-BigInteger {
    [CmdletBinding()]
    param([AllowNull()][object]$Value)

    if ($Value -isnot [string] -or $Value -notmatch '^\d+$') {
        return $null
    }

    return [System.Numerics.BigInteger]::Parse($Value, [System.Globalization.CultureInfo]::InvariantCulture)
}

function Test-BigIntegerAtMost {
    param(
        [Parameter(Mandatory)][System.Numerics.BigInteger]$Left,
        [Parameter(Mandatory)][System.Numerics.BigInteger]$Right
    )

    return [System.Numerics.BigInteger]::Compare($Left, $Right) -le 0
}

function Test-Overlap {
    param(
        [Parameter(Mandatory)][System.Numerics.BigInteger]$StartA,
        [Parameter(Mandatory)][System.Numerics.BigInteger]$EndA,
        [Parameter(Mandatory)][System.Numerics.BigInteger]$StartB,
        [Parameter(Mandatory)][System.Numerics.BigInteger]$EndB
    )

    return (Test-BigIntegerAtMost -Left $StartA -Right $EndB) -and
        (Test-BigIntegerAtMost -Left $StartB -Right $EndA)
}

function ConvertTo-RangeEntry {
    <#
    .SYNOPSIS
    Normalisiert eine Range in ein Objekt mit fester Feldreihenfolge, damit
    Datei und Vergleich stabil bleiben.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][System.Collections.IDictionary]$Range)

    $entry = [ordered]@{
        id      = [string]$Range['id']
        start   = [string]$Range['start']
        end     = [string]$Range['end']
        groupId = [string]$Range['groupId']
        length  = [int]$Range['length']
        active  = [bool]$Range['active']
    }

    if ($Range.Contains('routes')) {
        $entry['routes'] = @(@($Range['routes']) | ForEach-Object { [string]$_ })
    }

    return $entry
}

function Test-RangeEntryEqual {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Left,
        [Parameter(Mandatory)][System.Collections.IDictionary]$Right
    )

    if ($Left['id'] -cne $Right['id'] -or
        $Left['start'] -cne $Right['start'] -or
        $Left['end'] -cne $Right['end'] -or
        $Left['groupId'] -cne $Right['groupId'] -or
        [int]$Left['length'] -ne [int]$Right['length'] -or
        [bool]$Left['active'] -ne [bool]$Right['active']) {
        return $false
    }

    $leftRoutes = if ($Left.Contains('routes')) { @(@($Left['routes']) -join ',') } else { '' }
    $rightRoutes = if ($Right.Contains('routes')) { @(@($Right['routes']) -join ',') } else { '' }

    return $leftRoutes -ceq $rightRoutes
}

function ConvertTo-CanonicalIndexJson {
    <#
    .SYNOPSIS
    Serialisiert das Dokument mit fester Feldreihenfolge (version, ranges[]).
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Entries)

    $document = [ordered]@{
        version = 2
        ranges  = @($Entries)
    }

    return (ConvertTo-Json -InputObject $document -Depth 10)
}

function Test-RangeIndexEntries {
    <#
    .SYNOPSIS
    Prüft den kompletten Zielindex wie der Scan-Worker und gibt alle Verstöße
    zurück. Ein leeres Ergebnis bedeutet: schreibbar.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Entries)

    $errors = [System.Collections.Generic.List[string]]::new()

    if ($Entries.Count -eq 0) {
        $errors.Add('Der Index enthielte keine Range; der Scan-Worker würde keine TAG-ID mehr auflösen.')
    }

    $previousEnd = [System.Numerics.BigInteger]::MinusOne
    $ids = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)

    for ($index = 0; $index -lt $Entries.Count; $index++) {
        $label = 'ranges[{0}]' -f $index
        $entry = $Entries[$index]
        $id = [string]$entry['id']

        if ($id -notmatch $identifierPattern) {
            $errors.Add(('{0}.id muss dem Muster {1} entsprechen.' -f $label, $identifierPattern))
        }
        elseif (-not $ids.Add($id)) {
            $errors.Add(('{0}.id "{1}" ist nicht eindeutig.' -f $label, $id))
        }

        if ([string]$entry['groupId'] -notmatch $identifierPattern) {
            $errors.Add(('{0}.groupId muss dem Muster {1} entsprechen.' -f $label, $identifierPattern))
        }

        $entryLength = [int]$entry['length']
        $lengthIsValid = $supportedLengths -contains $entryLength
        if (-not $lengthIsValid) {
            $errors.Add(('{0}.length muss 6, 8 oder 10 sein.' -f $label))
        }

        $startValue = ConvertTo-BigInteger -Value $entry['start']
        $endValue = ConvertTo-BigInteger -Value $entry['end']

        if ($null -eq $startValue) {
            $errors.Add(('{0}.start muss ein dezimaler String sein.' -f $label))
        }
        if ($null -eq $endValue) {
            $errors.Add(('{0}.end muss ein dezimaler String sein.' -f $label))
        }

        if ($null -ne $startValue -and $null -ne $endValue) {
            if ([System.Numerics.BigInteger]::Compare($startValue, $endValue) -gt 0) {
                $errors.Add(('{0}: start ({1}) liegt hinter end ({2}).' -f $label, $entry['start'], $entry['end']))
            }

            if ([System.Numerics.BigInteger]::Compare($startValue, $previousEnd) -le 0) {
                $errors.Add(('{0}: start ({1}) muss über dem Ende der vorherigen Range ({2}) liegen.' -f $label, $entry['start'], $previousEnd))
            }

            if ($lengthIsValid) {
                $lowerBound = Get-Base36Bound -Exponent ($entryLength - 2)
                $upperBound = Get-Base36Bound -Exponent $entryLength

                $bounds = @(
                    @{ Name = 'start'; Value = $startValue; Text = $entry['start'] },
                    @{ Name = 'end'; Value = $endValue; Text = $entry['end'] }
                )

                foreach ($bound in $bounds) {
                    if ([System.Numerics.BigInteger]::Compare($bound.Value, $lowerBound) -lt 0 -or
                        [System.Numerics.BigInteger]::Compare($bound.Value, $upperBound) -ge 0) {
                        $errors.Add(('{0}: {1} ({2}) liegt nicht im kanonischen Raum für {3} Stellen [{4}, {5}).' -f `
                                    $label, $bound.Name, $bound.Text, $entryLength, $lowerBound, $upperBound))
                    }
                }
            }

            $previousEnd = $endValue
        }

        if ($entry.Contains('routes')) {
            $routes = @($entry['routes'])
            if ($routes.Count -eq 0) {
                $errors.Add(('{0}.routes muss ein nicht leeres Array sein (Feld weglassen = alle Routen).' -f $label))
            }
            else {
                $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
                for ($routeIndex = 0; $routeIndex -lt $routes.Count; $routeIndex++) {
                    $route = [string]$routes[$routeIndex]
                    if ($route -notmatch $routePattern) {
                        $errors.Add(('{0}.routes[{1}] muss dem Muster {2} entsprechen.' -f $label, $routeIndex, $routePattern))
                    }
                    elseif (-not $seen.Add($route)) {
                        $errors.Add(('{0}.routes[{1}] "{2}" ist doppelt.' -f $label, $routeIndex, $route))
                    }
                }
            }
        }
    }

    return $errors
}

# ---------------------------------------------------------------------------
# Claim-Range ueber die API anlegen (D1)
# ---------------------------------------------------------------------------

function Send-ClaimRange {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Payload,
        [Parameter(Mandatory)][string]$BaseUrl,
        [Parameter(Mandatory)][string]$AdminKey
    )

    $uri = $BaseUrl.TrimEnd('/') + '/api/v1/ranges'
    $body = ConvertTo-Json -InputObject $Payload -Depth 5 -Compress
    try {
        $response = Invoke-RestMethod -Uri $uri -Method Post -Headers @{ authorization = "Bearer $AdminKey" } -ContentType 'application/json' -Body $body
        Write-Host ('Antwort: ' + (ConvertTo-Json -InputObject $response -Compress)) -ForegroundColor Green
        return $response
    }
    catch {
        $detail = $_.ErrorDetails.Message
        if (-not $detail) { $detail = $_.Exception.Message }
        throw ("Der Claim-Range-Endpunkt antwortete mit einem Fehler: {0}" -f $detail)
    }
}

# ---------------------------------------------------------------------------
# Eingaben prüfen
# ---------------------------------------------------------------------------

if ($RangeId -notmatch $identifierPattern) {
    throw ("-RangeId '{0}' entspricht nicht dem Muster {1}." -f $RangeId, $identifierPattern)
}
if ($GroupId -notmatch $identifierPattern) {
    throw ("-GroupId '{0}' entspricht nicht dem Muster {1}." -f $GroupId, $identifierPattern)
}
if ($KeepSupersededStart -and -not $SupersedeRangeId) {
    throw '-KeepSupersededStart benötigt -SupersedeRangeId.'
}
if ($SupersedeRangeId -and $SupersedeRangeId -ceq $RangeId) {
    throw '-SupersedeRangeId darf nicht identisch mit -RangeId sein.'
}

$startValue = ConvertTo-BigInteger -Value $Start
if ($null -eq $startValue) {
    throw ("-Start muss ein dezimaler String sein (Base36-Wert als Ganzzahl): '{0}'." -f $Start)
}

$countValue = [System.Numerics.BigInteger]::new($Count)
$endValue = [System.Numerics.BigInteger]::Subtract(
    [System.Numerics.BigInteger]::Add($startValue, $countValue),
    [System.Numerics.BigInteger]::One
)
$endText = $endValue.ToString([System.Globalization.CultureInfo]::InvariantCulture)

$lowerBound = Get-Base36Bound -Exponent ($Length - 2)
$upperBound = Get-Base36Bound -Exponent $Length

if ([System.Numerics.BigInteger]::Compare($startValue, $lowerBound) -lt 0 -or
    [System.Numerics.BigInteger]::Compare($endValue, $upperBound) -ge 0) {
    throw ("Der Bereich {0}..{1} liegt nicht im kanonischen Raum für {2} Stellen [{3}, {4})." -f `
            $Start, $endText, $Length, $lowerBound, $upperBound)
}

$routeList = @()
if ($Routes) {
    $seenRoutes = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
    foreach ($route in $Routes) {
        if ($route -notmatch $routePattern) {
            throw ("Route '{0}' entspricht nicht dem Muster {1}." -f $route, $routePattern)
        }
        if (-not $seenRoutes.Add($route)) {
            throw ("Route '{0}' ist doppelt angegeben." -f $route)
        }
        $routeList += $route
    }
}

# ---------------------------------------------------------------------------
# Claim-Config: Range, PIN und API-Payload (D1)
# ---------------------------------------------------------------------------

$claimConfigPath = if ($Config) { $Config } else { $defaultClaimConfigPath }
$claimPayload = $null
$claimApiBaseUrl = $null
$claimAdminKey = $null
$claimPinSource = ''

if (-not $SkipClaimRange) {
    if (-not (Test-Path -LiteralPath $claimConfigPath -PathType Leaf)) {
        throw ("Die Claim-Config fehlt: {0}`nKopiere scripts/tag-ranges/tag-ranges.example.json nach tag-ranges.json und trage die PIN ein." -f $claimConfigPath)
    }

    $claimConfig = Get-Content -LiteralPath $claimConfigPath -Raw | ConvertFrom-Json -AsHashtable
    $configRange = @($claimConfig['ranges']) | Where-Object { $_ -is [hashtable] -and $_['kvRangeId'] -eq $RangeId } | Select-Object -First 1
    if (-not $configRange) {
        throw ("Die Config '{0}' enthält keinen Eintrag für kvRangeId '{1}'." -f $claimConfigPath, $RangeId)
    }

    $claimRangeId = if ($configRange.ContainsKey('rangeId')) { [string]$configRange['rangeId'] } else { [string]$configRange['claimRangeId'] }
    if ($claimRangeId -notmatch $identifierPattern) {
        throw ("rangeId '{0}' entspricht nicht dem Muster {1}." -f $claimRangeId, $identifierPattern)
    }

    $claimType = if ($configRange.ContainsKey('type')) { [string]$configRange['type'] } else { 'claimable' }
    if ($claimType -notin @('claimable', 'free', 'issuance', 'test')) {
        throw ("type '{0}' ist nicht erlaubt (claimable, free, issuance, test)." -f $claimType)
    }
    $claimDescription = if ($configRange.ContainsKey('description')) { [string]$configRange['description'] } else { $null }

    $pinPolicy = if ($configRange.ContainsKey('pinPolicy')) { [string]$configRange['pinPolicy'] } else { if ($claimType -eq 'claimable') { 'range_pin' } else { 'none' } }
    if ($pinPolicy -notin @('range_pin', 'none')) {
        throw ("pinPolicy '{0}' ist nicht erlaubt (range_pin, none)." -f $pinPolicy)
    }

    $resolvedPin = ''
    if ($claimType -eq 'claimable' -and $pinPolicy -eq 'range_pin') {
        # PIN-Aufloesung: -Pin > Range-pin > Range-pinEnv > defaultPin.
        $resolvedPin = $Pin
        if ($resolvedPin) { $claimPinSource = '-Pin' }
        if (-not $resolvedPin -and $configRange.ContainsKey('pin') -and $configRange['pin']) {
            $resolvedPin = [string]$configRange['pin']
            $claimPinSource = 'Range-pin (Config)'
        }
        if (-not $resolvedPin -and $configRange.ContainsKey('pinEnv') -and $configRange['pinEnv']) {
            $pinEnvName = [string]$configRange['pinEnv']
            $resolvedPin = [Environment]::GetEnvironmentVariable($pinEnvName)
            $claimPinSource = "pinEnv $pinEnvName"
        }
        if (-not $resolvedPin -and $claimConfig.ContainsKey('defaultPin') -and $claimConfig['defaultPin']) {
            $resolvedPin = [string]$claimConfig['defaultPin']
            $claimPinSource = 'defaultPin (Config)'
        }
        if (-not $resolvedPin) {
            throw 'Keine Claim-PIN gefunden: setze -Pin, pin/pinEnv je Range oder defaultPin in der Config.'
        }
        if ($resolvedPin -eq 'CHANGE_ME') {
            throw 'Die PIN ist noch der Platzhalter CHANGE_ME aus der Beispiel-Config.'
        }
        $resolvedPin = $resolvedPin -replace '\s+', ''
        if ($resolvedPin -notmatch '^\d{4,20}$') {
            throw 'Die Claim-PIN muss 4 bis 20 Ziffern haben.'
        }
    }

    $claimApiBaseUrl = if ($ApiBaseUrl) { $ApiBaseUrl } elseif ($claimConfig['apiBaseUrl']) { [string]$claimConfig['apiBaseUrl'] } else { 'https://app-staging.myqr24.com' }
    $adminKeyEnv = if ($claimConfig['adminKeyEnv']) { [string]$claimConfig['adminKeyEnv'] } else { 'CLAIM_ADMIN_KEY' }
    $claimAdminKey = [Environment]::GetEnvironmentVariable($adminKeyEnv)
    if (-not $claimAdminKey) {
        throw ("Die Umgebungsvariable '{0}' mit dem Admin-Key fehlt. Setze sie im Operator-Kontext, nicht in der Config." -f $adminKeyEnv)
    }

    # Keine Limits/valid_until mehr: tag_ranges kennt nur den Status.

    $claimPayload = [ordered]@{
        rangeId     = $claimRangeId
        kvRangeId   = $RangeId
        name        = if ($configRange.ContainsKey('name')) { [string]$configRange['name'] } else { $RangeId }
        description = $claimDescription
        type        = $claimType
        start       = $Start
        end         = $endText
        length      = $Length
        pinPolicy   = if ($claimType -eq 'claimable') { $pinPolicy } else { $null }
        pin         = if ($resolvedPin) { $resolvedPin } else { $null }
        rotatePin   = [bool]$RotatePin
    }
}

# ---------------------------------------------------------------------------
# Index laden
# ---------------------------------------------------------------------------

if (-not (Test-Path -LiteralPath $IndexPath -PathType Leaf)) {
    throw ("Die Index-Datei fehlt: {0}" -f $IndexPath)
}
$resolvedIndexPath = (Resolve-Path -LiteralPath $IndexPath).Path
$bytes = [System.IO.File]::ReadAllBytes($resolvedIndexPath)

if ($bytes.Length -eq 0) {
    throw ("Die Index-Datei ist leer: {0}" -f $resolvedIndexPath)
}
if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
    throw ("Die Index-Datei beginnt mit einem UTF-8-BOM. Speichere sie ohne BOM: {0}" -f $resolvedIndexPath)
}

$rawJson = [System.Text.Encoding]::UTF8.GetString($bytes)
try {
    $document = ConvertFrom-Json -InputObject $rawJson -AsHashtable -ErrorAction Stop
}
catch {
    throw ("Die Index-Datei enthält kein gültiges JSON: {0}. {1}" -f $resolvedIndexPath, $_.Exception.Message)
}

if ($document -isnot [hashtable] -or
    -not $document.ContainsKey('version') -or
    [int]$document['version'] -ne 2 -or
    -not $document.ContainsKey('ranges') -or
    $document['ranges'] -isnot [System.Collections.IList]) {
    throw ("Die Index-Datei muss ein JSON-Objekt mit version = 2 und ranges[] enthalten: {0}" -f $resolvedIndexPath)
}

# ---------------------------------------------------------------------------
# Zielindex aufbauen
# ---------------------------------------------------------------------------

$originalEntries = [System.Collections.Generic.List[object]]::new()
$entries = [System.Collections.Generic.List[object]]::new()
$supersededEntry = $null

foreach ($range in @($document['ranges'])) {
    if ($range -isnot [hashtable]) {
        throw 'Jede Range im Index muss ein JSON-Objekt sein.'
    }

    $entry = ConvertTo-RangeEntry -Range $range
    $originalEntries.Add($entry)

    if ($SupersedeRangeId -and $entry['id'] -ceq $SupersedeRangeId) {
        $supersededEntry = $entry
        continue
    }

    $entries.Add($entry)
}

if ($SupersedeRangeId -and $null -eq $supersededEntry) {
    throw ("-SupersedeRangeId '{0}' wurde im Index nicht gefunden." -f $SupersedeRangeId)
}

if ($KeepSupersededStart -and $null -ne $supersededEntry) {
    $keptEntry = [ordered]@{
        id      = $supersededEntry['id']
        start   = $supersededEntry['start']
        end     = $supersededEntry['start']
        groupId = $supersededEntry['groupId']
        length  = $supersededEntry['length']
        active  = $supersededEntry['active']
    }
    if ($supersededEntry.Contains('routes')) {
        $keptEntry['routes'] = @($supersededEntry['routes'])
    }
    $entries.Add($keptEntry)
    Write-Host ("Testanker behalten: {0} {1}..{1}" -f $keptEntry['id'], $keptEntry['start']) -ForegroundColor Yellow
}

$desiredEntry = [ordered]@{
    id      = $RangeId
    start   = $Start
    end     = $endText
    groupId = $GroupId
    length  = $Length
    active  = $true
}
if ($routeList.Count -gt 0) {
    $desiredEntry['routes'] = @($routeList)
}

$currentEntry = $null
foreach ($entry in $entries) {
    if ($entry['id'] -ceq $RangeId) {
        $currentEntry = $entry
        break
    }
}

$unchanged = $false
if ($null -ne $currentEntry) {
    if (Test-RangeEntryEqual -Left $currentEntry -Right $desiredEntry) {
        $unchanged = $true
        Write-Host ("Range '{0}' ist bereits unverändert im Index." -f $RangeId) -ForegroundColor Yellow
    }
    else {
        throw ("Range '{0}' existiert bereits mit anderen Werten. Prüfe den Index oder nutze -SupersedeRangeId." -f $RangeId)
    }
}
else {
    foreach ($entry in $entries) {
        $otherStart = ConvertTo-BigInteger -Value $entry['start']
        $otherEnd = ConvertTo-BigInteger -Value $entry['end']

        if ($null -eq $otherStart -or $null -eq $otherEnd) {
            throw ("Range '{0}' hat ungültige Grenzen; der Index ist nicht vertrauenswürdig." -f $entry['id'])
        }

        if (Test-Overlap -StartA $startValue -EndA $endValue -StartB $otherStart -EndB $otherEnd) {
            throw ("Der Bereich {0}..{1} überlappt mit Range '{2}' ({3}..{4}). Nutze -SupersedeRangeId '{2}', wenn die alte Range ersetzt werden soll." -f `
                    $Start, $endText, $entry['id'], $entry['start'], $entry['end'])
        }
    }

    $entries.Add($desiredEntry)
}

$sortedEntries = @($entries | Sort-Object -Property @{ Expression = { [System.Numerics.BigInteger]::Parse([string]$_['start']) } })

$errors = @(Test-RangeIndexEntries -Entries $sortedEntries)
if ($errors.Count -gt 0) {
    $listed = $errors | Select-Object -First 25
    $message = "Der Zielindex ist ungültig; es wurde nichts geschrieben ({0} Verstoß/Verstöße):`n  - {1}" -f $errors.Count, ($listed -join "`n  - ")
    if ($errors.Count -gt $listed.Count) {
        $message += "`n  … und {0} weitere." -f ($errors.Count - $listed.Count)
    }
    throw $message
}

# ---------------------------------------------------------------------------
# Zusammenfassung und Unterschiede
# ---------------------------------------------------------------------------

$targetJson = ConvertTo-CanonicalIndexJson -Entries $sortedEntries
$originalJson = ConvertTo-CanonicalIndexJson -Entries @($originalEntries)
$changed = $originalJson -cne $targetJson
$routesText = if ($routeList.Count -gt 0) { $routeList -join ', ' } else { '<alle>' }

Write-Host ''
Write-Host 'Claimable-TAG-Range für Staging' -ForegroundColor Cyan
Write-Host ("Quelle:   {0}" -f $resolvedIndexPath) -ForegroundColor Green
Write-Host ("Range:    {0}" -f $RangeId) -ForegroundColor Green
Write-Host ("Bereich:  {0}..{1} ({2} Werte, Länge {3})" -f $Start, $endText, $Count, $Length) -ForegroundColor Green
Write-Host ("Gruppe:   {0} · Routen: {1} · aktiv: true" -f $GroupId, $routesText) -ForegroundColor Green
Write-Host ("Ranges im Zielindex: {0}" -f $sortedEntries.Count) -ForegroundColor Green

Write-Host ''
Write-Host 'Unterschiede (Datei -> Ziel):' -ForegroundColor Cyan
$originalById = [ordered]@{}
foreach ($entry in $originalEntries) { $originalById[[string]$entry['id']] = $entry }
$targetById = [ordered]@{}
foreach ($entry in $sortedEntries) { $targetById[[string]$entry['id']] = $entry }

foreach ($id in $targetById.Keys) {
    if (-not $originalById.Contains($id)) {
        Write-Host ("  + {0} (neu)" -f $id) -ForegroundColor Yellow
    }
    elseif (-not (Test-RangeEntryEqual -Left $originalById[$id] -Right $targetById[$id])) {
        Write-Host ("  ~ {0} (geändert)" -f $id) -ForegroundColor Yellow
    }
    else {
        Write-Host ("  = {0} (unverändert)" -f $id) -ForegroundColor DarkGray
    }
}
foreach ($id in $originalById.Keys) {
    if (-not $targetById.Contains($id)) {
        Write-Host ("  - {0} (entfernt)" -f $id) -ForegroundColor Yellow
    }
}

if ($DryRun) {
    Write-Host ''
    Write-Host 'Zielindex (Vorschau):' -ForegroundColor Cyan
    Write-Host $targetJson -ForegroundColor Gray
    if ($claimPayload) {
        $preview = [ordered]@{}
        foreach ($key in $claimPayload.Keys) {
            if ($key -ne 'pin') { $preview[$key] = $claimPayload[$key] }
        }
        Write-Host ''
        Write-Host ("Claim-Range (API-Payload, PIN aus {0}, Wert nicht angezeigt):" -f $claimPinSource) -ForegroundColor Cyan
        Write-Host (ConvertTo-Json -InputObject $preview -Depth 5) -ForegroundColor Gray
    }
    elseif ($SkipClaimRange) {
        Write-Host ''
        Write-Host 'Claim-Range: mit -SkipClaimRange übersprungen.' -ForegroundColor Yellow
    }
    Write-Host ''
    Write-Host 'Dry-Run abgeschlossen; es wurde nichts geschrieben.' -ForegroundColor Cyan
    return
}

if ($changed) {
    [System.IO.File]::WriteAllText($resolvedIndexPath, $targetJson + "`n", [System.Text.UTF8Encoding]::new($false))
    Write-Host ''
    Write-Host ("Index geschrieben: {0}" -f $resolvedIndexPath) -ForegroundColor Green
}
else {
    Write-Host ''
    Write-Host 'Der Index ist bereits aktuell; die Datei wurde nicht verändert.' -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# Veröffentlichen (fail-closed über das bestehende Publish-Skript)
# ---------------------------------------------------------------------------

function Test-ClaimGroupPresence {
    <#
    .SYNOPSIS
    Prüft read-only, ob group:{GroupId} im Staging-KV existiert. Fehlt die
    Gruppe, antwortet der Router für die Claim-Range fail-closed mit 404.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$GroupId)

    $modulePath = Join-Path $repositoryRoot 'test\20-test-staging\staging-deployment.ps1'
    if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
        Write-Warning ("Staging-Modul fehlt; 'group:{0}' wird nicht geprüft." -f $GroupId)
        return
    }

    try {
        . $modulePath
        $npxExecutable = Get-StagingNpxExecutable
        $keyName = 'group:{0}' -f $GroupId

        Push-Location $edgeRouterPath
        try {
            $raw = & $npxExecutable wrangler kv key get $keyName --binding $kvBinding --remote --config $configPath --env staging --text 2>&1
            $exitCode = $LASTEXITCODE
        }
        finally {
            Pop-Location
        }

        $text = (($raw | Out-String) -replace "`0", '').Trim()

        if ($exitCode -ne 0) {
            Write-Warning ("'$keyName' ist nicht lesbar oder fehlt (Exit-Code $exitCode). Die Claim-Range antwortet dann fail-closed mit 404. Ausgabe: $text")
            return
        }

        Write-Host ("Gruppen-Check: '$keyName' ist vorhanden.") -ForegroundColor Green
    }
    catch {
        Write-Warning ("Gruppen-Check für 'group:{0}' nicht möglich: {1}" -f $GroupId, $_.Exception.Message)
    }
}

if ($NoPublish) {
    Write-Host ''
    Write-Host 'Veröffentlichung mit -NoPublish abgeschaltet.' -ForegroundColor Yellow
    Write-Host 'Später veröffentlichen: pwsh -NoProfile -File test/20-test-staging/publish-range-index-staging.ps1 -Path <Index>' -ForegroundColor Yellow
    if ($claimPayload) {
        Write-Host ''
        Write-Host ("Claim-Range über die API anlegen: {0}" -f $claimApiBaseUrl) -ForegroundColor Cyan
        [void](Send-ClaimRange -Payload $claimPayload -BaseUrl $claimApiBaseUrl -AdminKey $claimAdminKey)
    }
    return
}

if (-not (Test-Path -LiteralPath $publishScript -PathType Leaf)) {
    throw ("Das Publish-Skript fehlt: {0}" -f $publishScript)
}

Test-ClaimGroupPresence -GroupId $GroupId

Write-Host ''
Write-Host 'Veröffentliche den Range-Index über das Publish-Skript (Validierung, Backup, Read-back) ...' -ForegroundColor Cyan
& $publishScript -Path $resolvedIndexPath

if ($claimPayload) {
    Write-Host ''
    Write-Host ("Claim-Range über die API anlegen: {0}" -f $claimApiBaseUrl) -ForegroundColor Cyan
    [void](Send-ClaimRange -Payload $claimPayload -BaseUrl $claimApiBaseUrl -AdminKey $claimAdminKey)
}

