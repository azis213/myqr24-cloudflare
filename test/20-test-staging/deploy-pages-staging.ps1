#requires -Version 7.0
<#
.SYNOPSIS
Deployt die statische TAG-App nach Staging als **Production**-Deployment.

.DESCRIPTION
`wrangler pages deploy` ohne `--branch` nimmt den aktuellen Git-Branch. Der
Production-Branch des Pages-Projekts `myqr24-staging-test-pwa` ist `staging`.
Ein Deploy aus `main` landet deshalb als **Preview** unter
`https://main.myqr24-staging-test-pwa.pages.dev`, waehrend die Production-Domain
`https://myqr24-staging-test-pwa.pages.dev` unveraendert bleibt. Genau daraus
entstand APP-BLK-001: Der Scan-Redirect war korrekt, aber die Fassade
`app-staging.myqr24.com` (PAGES_ORIGIN in wrangler.app-edge.toml) zeigte
weiterhin die alte statische Testseite.

Dieses Skript erzwingt deshalb `--branch staging` und weist nach dem Deploy per
HTTP nach, dass

* die Production-Domain die neue React-Shell ausliefert (Titel `myQR24 TAG`,
  kein `Staging-Tag-Test`),
* das referenzierte `/assets/index-*.js` wirklich als JavaScript ausgeliefert
  wird (fuer fehlende Assets antwortet die Domain mit dem SPA-Fallback
  `200 text/html`; ein Statuscode 200 allein beweist also nichts),
* dieselbe Shell auch ueber die Fassade `https://app-staging.myqr24.com/`
  erscheint.

Staging braucht kein Preview-Deployment. Wie man bewusst auf Preview
zurueckstellt, steht als Kommentar bei `PAGES_ORIGIN` in
`apps/tag-app/wrangler.app-edge.toml`.

.PARAMETER DryRun
Prueft Konfiguration und Wrangler-Login, baut und deployt nichts.

.PARAMETER SkipBuild
Verwendet das vorhandene `dist/` ohne `npm run build`.

.PARAMETER TimeoutSeconds
Wartezeit fuer die globale Propagation nach dem Deploy (Default 180).

.PARAMETER PollSeconds
Poll-Intervall in Sekunden (Default 5).
#>
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$SkipBuild,
    [int]$TimeoutSeconds = 180,
    [int]$PollSeconds = 5
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$tagAppPath = Join-Path $repositoryRoot 'apps\tag-app'
$distPath = Join-Path $tagAppPath 'dist'
$packageJsonPath = Join-Path $tagAppPath 'package.json'
$edgeConfigPath = Join-Path $tagAppPath 'wrangler.app-edge.toml'
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'

$projectName = 'myqr24-staging-test-pwa'
$productionBranch = 'staging'
$productionUrl = "https://$projectName.pages.dev"
$facadeUrl = 'https://app-staging.myqr24.com'
$expectedTitle = 'myQR24 TAG'
$legacyTitle = 'Staging-Tag-Test'

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Deployment-Modul fehlt: $modulePath"
}
. $modulePath

# --- Preflight: Deploy-Skript muss den Production-Branch erzwingen -----------
if (-not (Test-Path -LiteralPath $packageJsonPath -PathType Leaf)) {
    throw "package.json der TAG-App fehlt: $packageJsonPath"
}

$packageJson = Get-Content -LiteralPath $packageJsonPath -Raw | ConvertFrom-Json
$deployScript = [string]$packageJson.scripts.'deploy:staging'

if ([string]::IsNullOrWhiteSpace($deployScript)) {
    throw 'package.json enthaelt kein deploy:staging-Skript.'
}
if ($deployScript -notmatch [regex]::Escape($projectName)) {
    throw "deploy:staging zeigt nicht auf das Pages-Projekt $projectName."
}
if ($deployScript -notmatch ('--branch\s+{0}\b' -f [regex]::Escape($productionBranch))) {
    throw ("deploy:staging erzwingt nicht --branch $productionBranch. Ohne --branch deployt wrangler auf den " +
        "aktuellen Git-Branch und legt damit nur ein Preview-Deployment an (Ursache von APP-BLK-001).")
}

# --- Preflight: Fassade muss auf die Production-Domain zeigen ----------------
if (-not (Test-Path -LiteralPath $edgeConfigPath -PathType Leaf)) {
    throw "Die App-Edge-Konfiguration fehlt: $edgeConfigPath"
}

$edgeConfig = Get-Content -LiteralPath $edgeConfigPath -Raw
$expectedPagesOrigin = 'PAGES_ORIGIN = "{0}"' -f $productionUrl
if (-not $edgeConfig.Contains($expectedPagesOrigin)) {
    throw ("PAGES_ORIGIN in wrangler.app-edge.toml ist nicht auf $productionUrl gesetzt. " +
        "Die Fassade wuerde sonst nicht das Production-Deployment ausliefern.")
}

$npxExecutable = Get-StagingNpxExecutable
Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $tagAppPath

Write-Host ''
Write-Host 'TAG-App-Pages-Deployment (Staging, Production) wird geprueft ...' -ForegroundColor Cyan
Write-Host "Pages-Projekt: $projectName" -ForegroundColor Green
Write-Host "Production-Branch: $productionBranch (Preview wird nicht benoetigt)" -ForegroundColor Green
Write-Host "Production-URL: $productionUrl" -ForegroundColor Green
Write-Host "Fassade: $facadeUrl" -ForegroundColor Green
Write-Host 'Es wird kein Worker, keine D1-Migration und kein Secret geaendert.' -ForegroundColor Yellow

if ($DryRun) {
    Write-Host ''
    Write-Host 'DryRun: geplante Schritte' -ForegroundColor Cyan
    Write-Host '  1. npm run build in apps/tag-app'
    Write-Host ("  2. npx wrangler pages deploy dist --project-name {0} --branch {1} --commit-dirty=true" -f $projectName, $productionBranch)
    Write-Host ("  3. Read-back: GET {0}/ (Titel '{1}', Asset application/javascript)" -f $productionUrl, $expectedTitle)
    Write-Host ("  4. Read-back: GET {0}/ (gleiche Shell ueber die Fassade)" -f $facadeUrl)
    Write-Host ''
    Write-Host 'DryRun beendet: nichts gebaut, nichts deployt.' -ForegroundColor Yellow
    return
}

# --- Build + Deploy ----------------------------------------------------------
Push-Location $tagAppPath
try {
    if (-not $SkipBuild) {
        Write-Host ''
        Write-Host 'Build wird ausgefuehrt (npm run build) ...' -ForegroundColor Cyan
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build ist fehlgeschlagen (Exit-Code $LASTEXITCODE)."
        }
    }

    $distIndex = Join-Path $distPath 'index.html'
    if (-not (Test-Path -LiteralPath $distIndex -PathType Leaf)) {
        throw "dist/index.html fehlt. Ohne Build nicht deploybar: $distIndex"
    }

    Write-Host ''
    Write-Host 'Deployment nach Pages (Production-Branch) ...' -ForegroundColor Cyan
    & $npxExecutable wrangler pages deploy dist --project-name $projectName --branch $productionBranch --commit-dirty=true
    if ($LASTEXITCODE -ne 0) {
        throw "wrangler pages deploy ist fehlgeschlagen (Exit-Code $LASTEXITCODE)."
    }
}
finally {
    Pop-Location
}

Write-Host ''
Write-Host 'Aktuelle Deployments (erste Zeilen):' -ForegroundColor Cyan
& $npxExecutable wrangler pages deployment list --project-name $projectName |
    Select-Object -First 6 |
    ForEach-Object { Write-Host "  $_" }

# --- Read-back ---------------------------------------------------------------
function Get-StagingPagesShellState {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$BaseUrl
    )

    $response = Invoke-WebRequest -Uri "$BaseUrl/" -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 30
    $html = [string]$response.Content
    $assetMatch = [regex]::Match($html, '/assets/index-[A-Za-z0-9_-]+\.js')

    $assetContentType = $null
    if ($assetMatch.Success) {
        $assetResponse = Invoke-WebRequest -Uri ($BaseUrl + $assetMatch.Value) -Method Head `
            -UseBasicParsing -SkipHttpErrorCheck -TimeoutSec 30
        $assetContentType = [string]$assetResponse.Headers['Content-Type']
    }

    $hasExpectedTitle = $html.Contains($expectedTitle)
    $hasLegacyTitle = $html.Contains($legacyTitle)

    [pscustomobject]@{
        StatusCode       = [int]$response.StatusCode
        HasExpectedTitle = $hasExpectedTitle
        HasLegacyTitle   = $hasLegacyTitle
        AssetPath        = if ($assetMatch.Success) { $assetMatch.Value } else { $null }
        AssetContentType = $assetContentType
        IsNewShell       = (
            $response.StatusCode -eq 200 -and
            $hasExpectedTitle -and
            -not $hasLegacyTitle -and
            $assetMatch.Success -and
            $assetContentType -match 'javascript'
        )
    }
}

function Wait-StagingPagesShell {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$BaseUrl,

        [Parameter(Mandatory)]
        [string]$Label
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $state = $null

    do {
        try {
            $state = Get-StagingPagesShellState -BaseUrl $BaseUrl
        }
        catch {
            $state = [pscustomobject]@{
                StatusCode       = 0
                HasExpectedTitle = $false
                HasLegacyTitle   = $false
                AssetPath        = $null
                AssetContentType = $null
                IsNewShell       = $false
            }
        }

        if ($state.IsNewShell) {
            Write-Host ("  {0}: neue Shell aktiv ({1}, {2})" -f $Label, $state.AssetPath, $state.AssetContentType) -ForegroundColor Green
            return $state
        }

        Start-Sleep -Seconds $PollSeconds
    } while ((Get-Date) -lt $deadline)

    $details = 'HTTP {0}; Titel "myQR24 TAG": {1}; alter Titel "Staging-Tag-Test": {2}; Asset: {3}; Content-Type: {4}' -f `
        $state.StatusCode, $state.HasExpectedTitle, $state.HasLegacyTitle, $state.AssetPath, $state.AssetContentType
    throw ("{0} liefert nach {1}s noch nicht die neue React-Shell. {2}`n" +
        "Pruefe mit 'npx wrangler pages deployment list --project-name {3}', ob ein Production-Deployment " +
        "entstanden ist; ein neues Preview-Deployment bedeutet, dass --branch verloren ging.") -f `
        $Label, $TimeoutSeconds, $details, $projectName
}

Write-Host ''
Write-Host 'Read-back der ausgelieferten Shell ...' -ForegroundColor Cyan

Wait-StagingPagesShell -BaseUrl $productionUrl -Label 'Production-Domain' | Out-Null
Wait-StagingPagesShell -BaseUrl $facadeUrl -Label 'Fassade app-staging' | Out-Null

# Die Testseite ist eine SPA-Route ohne eigene Datei. Cloudflare Pages
# beantwortet fehlende Pfade dieses Projekts mit der App-Shell; ein 200-Rewrite
# auf `index.html` waere hier falsch (Pages antwortet dann mit `308 Location: /`).
# Der Check folgt deshalb KEINEN Redirects: er verlangt einen echten 200.
function Assert-StagingTestsRoute {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$BaseUrl,

        [Parameter(Mandatory)]
        [string]$Label
    )

    # `Invoke-WebRequest -MaximumRedirection 0` wirft in PowerShell 7 trotz
    # `-SkipHttpErrorCheck`; deshalb ein HttpClient ohne automatische Redirects.
    $handler = [System.Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $client = [System.Net.Http.HttpClient]::new($handler)
    try {
        $response = $client.GetAsync("$BaseUrl/tests").GetAwaiter().GetResult()
        $statusCode = [int]$response.StatusCode
        $html = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    }
    finally {
        $client.Dispose()
    }

    if ($statusCode -ne 200) {
        throw ("{0} liefert /tests mit HTTP {1} statt 200. Ein 3xx bedeutet, dass Pages den Pfad " +
            "normalisiert (beobachtet bei einem 200-Rewrite auf index.html); der Direktaufruf landet " +
            "dann nicht auf der Testseite.") -f $Label, $statusCode
    }
    if (-not $html.Contains($expectedTitle) -or $html.Contains($legacyTitle)) {
        throw "{0} liefert auf /tests nicht die App-Shell." -f $Label
    }

    Write-Host ("  {0}: /tests liefert die App-Shell (HTTP 200)" -f $Label) -ForegroundColor Green
}

Assert-StagingTestsRoute -BaseUrl $productionUrl -Label 'Production-Domain'
Assert-StagingTestsRoute -BaseUrl $facadeUrl -Label 'Fassade app-staging'

Write-Host ''
Write-Host 'Pages-Production-Deployment ist aktiv; die Fassade liefert die neue TAG-App.' -ForegroundColor Yellow
Write-Host "Naechster Schritt: https://s.myqr24.com/t/<tagId> scannen (302 -> $facadeUrl/tag/<tagId>)." -ForegroundColor Yellow
Write-Host "Testfaelle: $facadeUrl/tests" -ForegroundColor Yellow
