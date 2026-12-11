<#
.SYNOPSIS
Deployt die myQR24 home-app nach `staging` oder `production` (Cloudflare Pages).

.DESCRIPTION
Fuehrt in dieser Reihenfolge aus:

  1. Vorpruefung der Konfiguration (`.env.<ziel>`, `wrangler.toml`, Betreiberangaben)
  2. Qualitaetsgates: Build der Staging-Fassung und `vitest run`
  3. Build der Zielfassung (`node scripts/build.mjs --env <ziel>`)
  4. Sicherheitscheck des Builds (CSP, noindex, keine Drittanbieter-Ressourcen)
  5. Pages-Projekt sicherstellen (nur wenn noetig und nicht mit -SkipProjectCheck)
  6. Upload: `wrangler pages deploy dist --project-name <projekt> --branch <branch>`
  7. Smoke-Test auf `SITE_URL` (`/de/`, `/healthz`, Header, robots.txt)

Production ist ohne `-AllowProduction` gesperrt.

.PARAMETER Target
Zielumgebung: `staging` oder `production`.

.PARAMETER SkipTests
Ueberspringt Build und Testlauf der Qualitaetsgates (nicht empfohlen).

.PARAMETER AllowProduction
Production ohne diese Freigabe ist gesperrt (vorher Staging abnehmen).

.PARAMETER SkipProjectCheck
Ueberspringt `wrangler pages project list` (z. B. ohne API-Token in CI).

.PARAMETER StrictSmoke
Bricht ab, wenn der Smoke-Test nach allen Versuchen fehlschlaegt. Ohne diese
Option bleibt ein fehlgeschlagener Smoke-Test eine Warnung, weil eine neu
angelegte Custom Domain erst nach einigen Minuten greift.

.PARAMETER DryRun
Baut und prueft nur; es wird nichts hochgeladen.

.EXAMPLE
# Aus dem Repository-Wurzelverzeichnis
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target staging

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target staging -DryRun

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target production -AllowProduction
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('staging', 'production')]
    [string]$Target,

    [switch]$SkipTests,
    [switch]$AllowProduction,
    [switch]$SkipProjectCheck,
    [switch]$StrictSmoke,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$appPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoPath = (Resolve-Path (Join-Path $appPath '..\..')).Path
$wranglerPath = Join-Path $appPath 'wrangler.toml'
$distPath = Join-Path $appPath 'dist'
$envPath = Join-Path $appPath ".env.$Target"

function Write-Step {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Ok {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "    $Message" -ForegroundColor Green
}

function Write-Detail {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "    $Message" -ForegroundColor DarkGray
}

function Get-NpxCommand {
    foreach ($candidate in @('npx', 'npx.cmd')) {
        $command = Get-Command $candidate -ErrorAction SilentlyContinue

        if ($null -ne $command) {
            return $command.Source
        }
    }

    throw 'npx wurde nicht gefunden. Node.js installieren und den PATH pruefen.'
}

$npx = Get-NpxCommand

function Invoke-InApp {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    Push-Location -LiteralPath $appPath

    try {
        & $FilePath @Arguments

        if ($LASTEXITCODE -ne 0) {
            throw ('{0} (Exitcode {1})' -f $FailureMessage, $LASTEXITCODE)
        }
    }
    finally {
        Pop-Location
    }
}

function Invoke-Npx {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    Write-Detail ("npx " + ($Arguments -join ' '))
    Invoke-InApp -FilePath $npx -Arguments $Arguments -FailureMessage $FailureMessage
}

<#
Liest `wrangler.toml`: Projektname (Pages-Projekt) und Ausgabeverzeichnis.
Bewusst ein kleiner Zeilenleser; die Datei enthaelt nur wenige Schluessel.
#>
function Get-PagesConfig {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Die Wrangler-Konfiguration fehlt: $Path"
    }

    $projectName = ''
    $outputDir = ''

    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()

        if ($trimmed -match '^name\s*=\s*"([^"]+)"\s*$' -and $projectName -eq '') {
            $projectName = $Matches[1]
            continue
        }

        if ($trimmed -match '^pages_build_output_dir\s*=\s*"([^"]+)"\s*$') {
            $outputDir = $Matches[1]
        }
    }

    return [pscustomobject]@{
        ProjectName = $projectName
        OutputDir   = $outputDir
    }
}

<#
Liest eine `.env`-Datei als Hashtabelle (nur `SCHLUESSEL=wert`, keine Secrets).
#>
function Get-EnvFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    $values = @{}

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Die Build-Konfiguration fehlt: $Path"
    }

    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()

        if ($trimmed -eq '' -or $trimmed.StartsWith('#')) {
            continue
        }

        $separator = $trimmed.IndexOf('=')

        if ($separator -lt 1) {
            continue
        }

        $key = $trimmed.Substring(0, $separator).Trim()
        $value = $trimmed.Substring($separator + 1).Trim().Trim('"').Trim("'")
        $values[$key] = $value
    }

    return $values
}

# ------------------------------------------------------------------ Vorpruefung

Write-Step "Zielumgebung: $Target"

if ($Target -eq 'production' -and -not $AllowProduction) {
    throw 'Production ist gesperrt: erst Staging abnehmen, dann mit -AllowProduction erneut starten.'
}

$pages = Get-PagesConfig -Path $wranglerPath

if ($pages.ProjectName -eq '') {
    throw "In $wranglerPath fehlt der Pages-Projektname (`name`)."
}

if ($pages.OutputDir -ne 'dist') {
    Write-Warning ("pages_build_output_dir ist '{0}' statt 'dist'. Das Skript nutzt apps/home-app/dist." -f $pages.OutputDir)
}

$config = Get-EnvFile -Path $envPath

foreach ($required in @('SITE_URL', 'ACCOUNT_BASE_URL', 'APP_BASE_URL', 'SCAN_BASE_URL')) {
    if (-not $config.ContainsKey($required) -or $config[$required] -eq '') {
        throw "In $envPath fehlt $required."
    }
}

if ($config['SITE_ENV'] -ne $Target) {
    throw ("SITE_ENV in {0} ist '{1}' statt '{2}'." -f $envPath, $config['SITE_ENV'], $Target)
}

$expectNoindex = $Target -eq 'staging'

if ($expectNoindex -and $config['NOINDEX'] -ne 'true') {
    throw 'Staging muss NOINDEX=true setzen, sonst indexieren Suchmaschinen die Testseite.'
}

if (-not $expectNoindex -and $config['NOINDEX'] -eq 'true') {
    throw 'Production darf NOINDEX nicht auf true setzen.'
}

$missingOperator = @()

foreach ($key in @('OPERATOR_NAME', 'OPERATOR_ADDRESS', 'OPERATOR_EMAIL')) {
    if (-not $config.ContainsKey($key) -or $config[$key] -eq '') {
        $missingOperator += $key
    }
}

if ($missingOperator.Count -gt 0) {
    if ($Target -eq 'production') {
        throw ("Impressum und Datenschutz brauchen Betreiberangaben. Fehlt in {0}: {1}" -f $envPath, ($missingOperator -join ', '))
    }

    Write-Warning ("Betreiberangaben fehlen fuer Staging ({0}) - Impressum zeigt einen Hinweis." -f ($missingOperator -join ', '))
}

if ($config['EXAMPLE_TAG_ID'] -eq '') {
    Write-Warning 'EXAMPLE_TAG_ID ist leer: der Hero zeigt keinen Beispiel-QR (Spezifikation D-7).'
}

<#
Pages-Ziel: Eine Custom Domain zeigt immer auf die Production-Branch eines Projekts.
Staging und Production koennen daher nicht dauerhaft dasselbe Projekt mit
unterschiedlichen Branches nutzen. Beide Werte stehen in `.env.<ziel>`, damit ein
spaeterer Umzug auf ein eigenes Staging-Projekt nur eine Zeile kostet.
#>
$projectName = if ($config.ContainsKey('PAGES_PROJECT') -and $config['PAGES_PROJECT'] -ne '') {
    [string]$config['PAGES_PROJECT']
}
else {
    $pages.ProjectName
}

$branch = if ($config.ContainsKey('PAGES_BRANCH') -and $config['PAGES_BRANCH'] -ne '') {
    [string]$config['PAGES_BRANCH']
}
elseif ($Target -eq 'production') { 'main' }
else { 'staging' }

Write-Ok ("Pages-Projekt: {0}" -f $projectName)
Write-Detail ("Startseite: {0}/de/" -f $config['SITE_URL'])
Write-Detail ("Login-Ziel: {0}" -f $config['ACCOUNT_BASE_URL'])
Write-Detail ("Branch:     {0}" -f $branch)

# -------------------------------------------------------------- Qualitaetsgates

if (-not $SkipTests) {
    Write-Step 'Qualitaetsgates (Build und Tests)'

    Invoke-InApp -FilePath (Get-Command node).Source -Arguments @('scripts/build.mjs', '--env', 'staging') -FailureMessage 'Der Build ist fehlgeschlagen.'
    Invoke-Npx -Arguments @('vitest', 'run') -FailureMessage 'Die Tests sind fehlgeschlagen.'

    Write-Ok 'Build und Tests sind gruen.'
}

# ------------------------------------------------------------------- Zielbuild

Write-Step ("Build fuer {0}" -f $Target)

Invoke-InApp -FilePath (Get-Command node).Source -Arguments @('scripts/build.mjs', '--env', $Target) -FailureMessage 'Der Zielbuild ist fehlgeschlagen.'

# --------------------------------------------------------------- Build-Pruefung

Write-Step 'Build-Pruefung (Sicherheit und Staging-Kennzeichnung)'

$indexPath = Join-Path $distPath 'de\index.html'
$headersPath = Join-Path $distPath '_headers'
$healthPath = Join-Path $distPath 'healthz'

foreach ($file in @($indexPath, $headersPath, $healthPath)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Der Build ist unvollstaendig: $file fehlt."
    }
}

$index = Get-Content -LiteralPath $indexPath -Raw
$headers = Get-Content -LiteralPath $headersPath -Raw

if ($headers -notmatch 'Content-Security-Policy:') { throw 'Die CSP fehlt in _headers.' }
if ($headers -match 'unsafe-inline') { throw 'Die CSP enthaelt unsafe-inline.' }
if ($index -match 'src="https?://') { throw 'Der Build laedt Ressourcen von Drittanbietern.' }
if ($index -notmatch '<h1[ >]') { throw 'Der Startseite fehlt die h1-Ueberschrift.' }

if ($expectNoindex) {
    if ($index -notmatch 'noindex') { throw 'Staging-Build ist nicht auf noindex gesetzt.' }
    if ($index -notmatch 'class="env-banner"') { throw 'Staging-Build zeigt keinen Staging-Hinweis.' }
}
elseif ($index -match 'class="env-banner"') {
    throw 'Production-Build enthaelt den Staging-Hinweis.'
}

Write-Ok 'Build ist konsistent.'

if ($DryRun) {
    Write-Step 'DryRun beendet (kein Upload).'
    Write-Ok ("Ausgabe: {0}" -f $distPath)
    return
}


# -------------------------------------------------------- Pages-Projekt pruefen

if (-not $SkipProjectCheck) {
    Write-Step 'Pages-Projekt pruefen'

    Push-Location -LiteralPath $appPath

    try {
        $projectList = & $npx wrangler pages project list 2>&1 | Out-String

        if ($LASTEXITCODE -ne 0) {
            Write-Warning 'Die Projektliste konnte nicht gelesen werden (Token/Netz). Pruefung wird uebersprungen.'
            Write-Detail $projectList.Trim()
        }
        elseif ($projectList -notmatch [regex]::Escape($projectName)) {
            Write-Detail ("Projekt '{0}' fehlt, wird angelegt." -f $projectName)

            if ($PSCmdlet.ShouldProcess($projectName, 'Pages-Projekt anlegen')) {
                & $npx wrangler pages project create $projectName --production-branch main

                if ($LASTEXITCODE -ne 0) {
                    throw 'Das Pages-Projekt konnte nicht angelegt werden.'
                }
            }
        }
        else {
            Write-Ok ("Projekt vorhanden: {0}" -f $projectName)
        }
    }
    finally {
        Pop-Location
    }
}

# --------------------------------------------------------------------- Upload

Write-Step 'Upload nach Cloudflare Pages'

$deployArguments = @(
    'wrangler', 'pages', 'deploy', 'dist',
    '--project-name', $projectName,
    '--branch', $branch,
    '--commit-dirty=true'
)

if ($PSCmdlet.ShouldProcess($projectName, "Deploy nach $Target")) {
    Invoke-Npx -Arguments $deployArguments -FailureMessage 'Das Deployment ist fehlgeschlagen.'
    Write-Ok ("{0} nach {1} deployt (Branch {2})." -f $projectName, $Target, $branch)
}

# ----------------------------------------------------------------- Smoke-Test

Write-Step 'Smoke-Test'

$baseUrl = ([string]$config['SITE_URL']).TrimEnd('/')
$previewUrl = if ($branch -eq 'main') {
    "https://$projectName.pages.dev"
}
else {
    "https://$branch.$projectName.pages.dev"
}

# Der Smoke-Test laeuft in Node: Invoke-WebRequest/curl nutzen unter Windows Schannel
# und scheitern in manchen Netzen mit HandshakeFailure, obwohl die Seite erreichbar ist.
function Invoke-Smoke {
    param(
        [Parameter(Mandatory = $true)][string]$Url,
        [switch]$Required
    )

    $smokeArguments = @('scripts/smoke.mjs', '--base', $Url, '--retries', '6', '--delay', '10')

    if ($Required -or $StrictSmoke) {
        $smokeArguments += '--strict'
    }

    Push-Location -LiteralPath $appPath

    try {
        & (Get-Command node).Source @smokeArguments

        if ($LASTEXITCODE -ne 0) {
            Write-Warning ("Smoke-Test meldet Fehler: {0}" -f $Url)
        }
    }
    finally {
        Pop-Location
    }
}

# 1. Immer die Pages-Adresse pruefen: sie ist ohne DNS-Aenderung erreichbar.
Write-Detail ("Pages-Adresse: {0}" -f $previewUrl)
Invoke-Smoke -Url $previewUrl -Required

# 2. Zusaetzlich die oeffentliche Domain, falls sie schon verbunden ist.
if ($baseUrl -ne $previewUrl) {
    Write-Detail ("Oeffentliche Domain: {0}" -f $baseUrl)
    Invoke-Smoke -Url $baseUrl
}

Write-Step 'Fertig'
Write-Ok ("Ziel: {0}, Projekt: {1}, Branch: {2}, Domain: {3}" -f $Target, $projectName, $branch, $baseUrl)
Write-Detail ("Immer aktuell: {0}" -f $previewUrl)

