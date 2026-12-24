#requires -Version 7.0
<#
.SYNOPSIS
Veröffentlicht das Feature `test-pwa-redirect` in der Staging-Umgebung.

.DESCRIPTION
Das Feature liegt als KV-Key `feature:test-pwa-redirect` im Namespace der
Edge-Router-Konfiguration (`TAG_CONFIG`). Es entscheidet, wohin ein TAG aus
einem KV-Range geleitet wird.

Wichtig: `urlTemplate` muss auf die App-Fassade zeigen
(`https://app-staging.myqr24.com/tag/{tagId}`), niemals auf die
Pages-Preview-Domain (`*.pages.dev`). Die account-app vergleicht
`redirect_uri` exakt gegen `APP_REDIRECT_URIS`; nur die Fassade ist dort
zugelassen. Ein Redirect auf `*.pages.dev` macht die Anmeldung unmöglich
(`invalid_redirect_uri`), weil `callbackUrl()` dann auf der Pages-Domain liegt.

Das Skript ist kein Deployment und schreibt keine Secrets:

* Es adressiert ausschließlich `--env staging` der Edge-Router-Konfiguration und
  prüft vorher Worker-Name und KV-Namespace-ID.
* Ein ungültiges Dokument wird nie geschrieben (fail-closed; alle Fehler werden
  gesammelt und gemeinsam gemeldet).
* Vor dem Schreiben wird der aktuelle Remote-Stand unter `artifacts/` gesichert;
  nach dem Schreiben wird der Key zurückgelesen und semantisch verglichen.

Die Prüfungen spiegeln `isTagFeature`/`isRedirectSigning` und die
TTL-Grenzen aus `apps/edge-router/src/index.ts`. Eine Regeländerung dort gehört
auch hier nachgezogen.

.PARAMETER Path
Feature-Dokument. Default: `seed/feature-test-pwa-redirect.staging.json`.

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
pwsh -NoProfile -File test/20-test-staging/publish-feature-test-pwa-redirect-staging.ps1 -DryRun

.EXAMPLE
pwsh -NoProfile -File test/20-test-staging/publish-feature-test-pwa-redirect-staging.ps1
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

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$edgeRouterPath = Join-Path $repositoryRoot 'apps\edge-router'
$configPath = 'wrangler.toml'
$configFullPath = Join-Path $edgeRouterPath $configPath
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'
$expectedWorkerName = 'myqr24-edge-routing-staging'
$expectedKvNamespaceId = 'e05d3c9ead4b40b389e0e63db098e87a'
$keyName = 'feature:test-pwa-redirect'
$kvBinding = 'TAG_CONFIG'
$expectedFeatureId = 'test-pwa-redirect'
# Die Fassade ist die einzige App-Origin, die in `APP_REDIRECT_URIS` der
# account-app steht. Die Pages-Preview-Domain ist nur Deploy-Ziel.
$expectedUrlTemplate = 'https://app-staging.myqr24.com/tag/{tagId}?type={rangeType}'
$allowedStatuses = @(301, 302, 303, 307, 308)
$allowedFields = @('id', 'type', 'enabled', 'urlTemplate', 'signing', 'status')
$minimumTtlSeconds = 10   # MIN_REDIRECT_TTL_SECONDS in apps/edge-router/src/index.ts
$maximumTtlSeconds = 300  # MAX_REDIRECT_TTL_SECONDS
$maximumDocumentBytes = 64 * 1024
$artifactsPath = Join-Path $PSScriptRoot 'artifacts'
$readBackAttempts = [int][Math]::Max(1, [Math]::Ceiling($ReadBackTimeoutSeconds / [double]$ReadBackDelaySeconds) + 1)

if (-not $Path) {
    $Path = Join-Path $PSScriptRoot 'seed\feature-test-pwa-redirect.staging.json'
}

function ConvertTo-CanonicalFeatureJson {
    <#
    .SYNOPSIS
    Serialisiert das Feature mit fester Feldreihenfolge, damit Datei und
    zurückgelesener Remote-Stand byteweise vergleichbar sind.
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][System.Collections.IDictionary]$Document)

    $canonical = [ordered]@{
        id          = [string]$Document['id']
        type        = [string]$Document['type']
        enabled     = [bool]$Document['enabled']
        urlTemplate = [string]$Document['urlTemplate']
        signing     = [ordered]@{ ttlSeconds = [int]$Document['signing']['ttlSeconds'] }
        status      = [int]$Document['status']
    }

    return (ConvertTo-Json -InputObject $canonical -Depth 10 -Compress)
}

function Test-FeatureDocument {
    <#
    .SYNOPSIS
    Prüft das Dokument gegen `isTagFeature`/`isRedirectSigning` und die
    TTL-Grenzen des Edge-Routers. Alle Verstöße werden gesammelt (fail-closed).
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][hashtable]$Document)

    $errors = [System.Collections.Generic.List[string]]::new()

    foreach ($key in $Document.Keys) {
        if ($allowedFields -cnotcontains $key) {
            $errors.Add("Unbekanntes Feld '$key'; erlaubt sind: $($allowedFields -join ', ').")
        }
    }

    $id = $Document['id']
    if ($id -isnot [string] -or $id -cne $expectedFeatureId) {
        $errors.Add("id muss '$expectedFeatureId' sein (ist '$id').")
    }

    $featureType = $Document['type']
    if ($featureType -isnot [string] -or $featureType -cne 'redirect') {
        $errors.Add("type muss 'redirect' sein (ist '$featureType').")
    }

    $enabled = $Document['enabled']
    if ($enabled -isnot [bool]) {
        $errors.Add('enabled muss true oder false sein.')
    }
    elseif (-not $enabled) {
        $errors.Add('enabled muss true sein, sonst ignoriert der Router das Feature.')
    }

    $url = $Document['urlTemplate']
    if ($url -isnot [string]) {
        $errors.Add("urlTemplate fehlt (erwartet: $expectedUrlTemplate).")
    }
    elseif ($url -match '(?i)\.pages\.dev') {
        $errors.Add("urlTemplate zeigt auf die Pages-Preview-Domain. Die account-app erlaubt nur '$expectedUrlTemplate' (APP_REDIRECT_URIS); sonst scheitert der Login mit invalid_redirect_uri.")
    }
    elseif ($url -cne $expectedUrlTemplate) {
        $errors.Add("urlTemplate muss exakt '$expectedUrlTemplate' sein (ist '$url').")
    }

    $signing = $Document['signing']
    if ($signing -isnot [hashtable]) {
        $errors.Add('signing muss ein Objekt mit ttlSeconds sein.')
    }
    else {
        foreach ($key in $signing.Keys) {
            if ($key -cne 'ttlSeconds') {
                $errors.Add("signing enthält das unbekannte Feld '$key'; erlaubt ist nur ttlSeconds.")
            }
        }

        $ttl = $signing['ttlSeconds']
        if ($ttl -isnot [int] -and $ttl -isnot [long]) {
            $errors.Add('signing.ttlSeconds muss eine ganze Zahl sein.')
        }
        elseif ([int]$ttl -lt $minimumTtlSeconds -or [int]$ttl -gt $maximumTtlSeconds) {
            $errors.Add("signing.ttlSeconds muss zwischen $minimumTtlSeconds und $maximumTtlSeconds liegen (Router-Grenzen; ist $ttl).")
        }
    }

    $status = $Document['status']
    if (($status -isnot [int] -and $status -isnot [long]) -or ($allowedStatuses -cnotcontains [int]$status)) {
        $errors.Add("status muss einer von $($allowedStatuses -join ', ') sein (ist '$status').")
    }

    return $errors
}

function Get-RemoteFeature {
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
        # Ausgabe mit der Konsolen-Codepage.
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

function Write-FeatureSummary {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Document,
        [Parameter(Mandatory)][string]$Title
    )

    Write-Host $Title -ForegroundColor Cyan
    Write-Host ("  id          : {0}" -f $Document['id'])
    Write-Host ("  type        : {0}" -f $Document['type'])
    Write-Host ("  enabled     : {0}" -f $Document['enabled'])
    Write-Host ("  urlTemplate : {0}" -f $Document['urlTemplate'])
    if ($Document.Contains('signing')) {
        Write-Host ("  signing     : ttlSeconds={0}" -f $Document['signing']['ttlSeconds'])
    }
    if ($Document.Contains('status')) {
        Write-Host ("  status      : {0}" -f $Document['status'])
    }
}

function Write-FeatureDifference {
    [CmdletBinding()]
    param(
        [AllowNull()][System.Collections.IDictionary]$CurrentDocument,
        [Parameter(Mandatory)][System.Collections.IDictionary]$TargetDocument
    )

    if (-not $CurrentDocument) {
        Write-Host '  + (neu)' -ForegroundColor Yellow
        return
    }

    $currentJson = ConvertTo-CanonicalFeatureJson -Document $CurrentDocument
    $targetJson = ConvertTo-CanonicalFeatureJson -Document $TargetDocument

    if ($currentJson -ceq $targetJson) {
        Write-Host '  = (unverändert)' -ForegroundColor DarkGray
        return
    }

    Write-Host '  ~ (geändert)' -ForegroundColor Yellow
    Write-Host ("    alt: {0}" -f $currentJson) -ForegroundColor Yellow
    Write-Host ("    neu: {0}" -f $targetJson) -ForegroundColor Green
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
    throw "Die Feature-Datei fehlt: $Path"
}
$resolvedPath = (Resolve-Path -LiteralPath $Path).Path
$fileInfo = Get-Item -LiteralPath $resolvedPath
if ($fileInfo.Length -eq 0) {
    throw "Die Feature-Datei ist leer: $resolvedPath"
}
if ($fileInfo.Length -gt $maximumDocumentBytes) {
    throw ("Die Feature-Datei ist {0} Bytes groß und überschreitet das Limit von {1} Bytes." -f $fileInfo.Length, $maximumDocumentBytes)
}

$bytes = [System.IO.File]::ReadAllBytes($resolvedPath)
if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
    throw "Die Feature-Datei beginnt mit einem UTF-8-BOM. Speichere sie ohne BOM: $resolvedPath"
}

$rawJson = [System.Text.Encoding]::UTF8.GetString($bytes)
try {
    $document = ConvertFrom-Json -InputObject $rawJson -AsHashtable -ErrorAction Stop
}
catch {
    throw "Die Feature-Datei enthält kein gültiges JSON: $resolvedPath. $($_.Exception.Message)"
}
if ($document -isnot [hashtable]) {
    throw "Die Feature-Datei muss ein JSON-Objekt enthalten: $resolvedPath"
}

$errors = @(Test-FeatureDocument -Document $document)
if ($errors.Count -gt 0) {
    $listed = $errors | Select-Object -First 25
    $message = "Das Dokument ist ungültig; es wurde nichts geschrieben ({0} Verstoß/Verstöße):`n  - {1}" -f $errors.Count, ($listed -join "`n  - ")
    if ($errors.Count -gt $listed.Count) {
        $message += "`n  … und {0} weitere." -f ($errors.Count - $listed.Count)
    }
    throw $message
}

Write-Host ''
Write-Host 'Feature test-pwa-redirect für Staging' -ForegroundColor Cyan
Write-Host "Quelle: $resolvedPath" -ForegroundColor Green
Write-Host "Ziel: apps/edge-router/$configPath · Environment staging · KV '$kvBinding' · Key '$keyName'" -ForegroundColor Green
Write-FeatureSummary -Document $document -Title 'Dokument:'

$npxExecutable = Get-StagingNpxExecutable
Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $edgeRouterPath

$remote = Get-RemoteFeature -NpxExecutable $npxExecutable `
    -WorkingDirectory $edgeRouterPath `
    -ConfigPath $configPath `
    -Binding $kvBinding `
    -KeyName $keyName

Write-Host ''
if ($remote.Document) {
    Write-FeatureSummary -Document $remote.Document -Title 'Remote-Stand:'
}
else {
    Write-Host 'Remote-Stand: kein Dokument vorhanden.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Unterschiede (Remote -> Datei):' -ForegroundColor Cyan
Write-FeatureDifference -CurrentDocument $remote.Document -TargetDocument $document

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
    $safeKeyName = $keyName -replace '[:\\/]', '-'
    $backupPath = Join-Path $artifactsPath ("{0}.staging.{1}.json" -f $safeKeyName, $stamp)
    [System.IO.File]::WriteAllText($backupPath, $remote.Text, [System.Text.UTF8Encoding]::new($false))
    Write-Host "Vorheriger Remote-Stand gesichert: $backupPath" -ForegroundColor Yellow
    Write-Host "Wiederherstellen (falls nötig): npx wrangler kv key put '$keyName' --binding $kvBinding --remote --config $configPath --env staging --path <Backup>" -ForegroundColor Yellow
}
elseif ($remote.Exists) {
    Write-Host 'Backup wurde mit -NoBackup abgeschaltet.' -ForegroundColor Yellow
}

Write-Host 'Schreibe das Feature nach Staging ...' -ForegroundColor Cyan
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

$expectedJson = ConvertTo-CanonicalFeatureJson -Document $document
$actualJson = $null
for ($attempt = 1; $attempt -le $readBackAttempts; $attempt++) {
    $readBack = Get-RemoteFeature -NpxExecutable $npxExecutable `
        -WorkingDirectory $edgeRouterPath `
        -ConfigPath $configPath `
        -Binding $kvBinding `
        -KeyName $keyName

    if ($readBack.Document) {
        $actualJson = ConvertTo-CanonicalFeatureJson -Document $readBack.Document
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
Write-Host 'Read-back erfolgreich: der Remote-Stand entspricht der Datei (semantischer Vergleich über id, type, enabled, urlTemplate, signing.ttlSeconds und status).' -ForegroundColor Green
Write-Host 'Der Scan-Worker liest den Key pro Anfrage; KV-Reads sind eventual consistent (global üblich bis etwa 60 Sekunden). Ein Worker-Deploy ist nicht nötig.' -ForegroundColor Cyan
Write-Host ("Veröffentlicht: {0} -> {1}" -f $keyName, $document['urlTemplate']) -ForegroundColor Green

