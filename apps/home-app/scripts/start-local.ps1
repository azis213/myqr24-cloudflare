<#
.SYNOPSIS
Startet die myQR24 home-app lokal (Build + Cloudflare Pages Dev).

.DESCRIPTION
Baut die Startseite fuer die gewaehlte Umgebung und startet sie mit
`wrangler pages dev`. Damit gelten lokal dieselben Regeln wie spaeter bei
Cloudflare Pages: `_headers` (CSP, Cache), `_redirects`, `/healthz` und der
Staging-Banner.

Ablauf:

  1. Vorpruefung: `node`/`npx`, `.env.<Env>`, Port frei
  2. Build ueber `npm run build` bzw. `npm run build:production`
     (die npm-Skripte sind die einzige Stelle, die den Build kennt)
  3. `wrangler pages dev dist --port <Port>` im Vordergrund

Die Anmeldung bleibt auf die Umgebung aus `.env.<Env>` gerichtet
(`account-staging.myqr24.com`); der Login springt deshalb nach dem
Ruecksprung nicht auf `localhost` zurueck. Fuer den Konto-Chip ist das
Verhalten unter `www-staging.myqr24.com` massgeblich (siehe README).

.PARAMETER Port
Port des lokalen Servers (Standard 8788).

.PARAMETER Env
Build-Umgebung: `staging` (Standard) oder `production`.

.PARAMETER SkipBuild
Startet ohne neuen Build (nutzt das vorhandene `dist/`).

.PARAMETER Open
Oeffnet die Startseite im Standardbrowser.

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/start-local.ps1

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/start-local.ps1 -Port 8790 -Open

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/start-local.ps1 -SkipBuild
#>
[CmdletBinding()]
param(
    [ValidateRange(1024, 65535)]
    [int]$Port = 8788,

    [ValidateSet('staging', 'production')]
    [string]$Env = 'staging',

    [switch]$SkipBuild,
    [switch]$Open
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$appPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$distPath = Join-Path $appPath 'dist'
$indexPath = Join-Path $distPath 'de\index.html'
$envPath = Join-Path $appPath ".env.$Env"
$url = "http://localhost:$Port/de/"
$healthUrl = "http://localhost:$Port/healthz"

function Write-Step {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Detail {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "    $Message" -ForegroundColor DarkGray
}

function Get-CommandPath {
    param([Parameter(Mandatory = $true)][string]$Name)

    foreach ($candidate in @($Name, "$Name.cmd", "$Name.exe")) {
        $command = Get-Command $candidate -ErrorAction SilentlyContinue

        if ($null -ne $command) {
            return $command.Source
        }
    }

    throw "$Name wurde nicht gefunden. Node.js installieren und den PATH pruefen."
}

function Invoke-Npm {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    $npm = Get-CommandPath 'npm'

    Push-Location -LiteralPath $appPath

    try {
        & $npm @Arguments

        if ($LASTEXITCODE -ne 0) {
            throw ('{0} (Exitcode {1})' -f $FailureMessage, $LASTEXITCODE)
        }
    }
    finally {
        Pop-Location
    }
}

if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
    throw "Die Build-Konfiguration fehlt: $envPath"
}

$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue

if ($null -ne $listener) {
    throw "Port $Port ist bereits belegt. Mit -Port einen freien Port waehlen."
}

Write-Step ("home-app lokal ({0})" -f $Env)

if (-not $SkipBuild) {
    $script = if ($Env -eq 'production') { 'build:production' } else { 'build' }

    Write-Step ("Build: npm run {0}" -f $script)
    Invoke-Npm -Arguments @('run', $script, '--silent') -FailureMessage 'Der Build ist fehlgeschlagen.'
}
elseif (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) {
    throw 'Ohne Build fehlt dist/de/index.html. Einmal ohne -SkipBuild starten.'
}

if (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) {
    throw "Der Build ist unvollstaendig: $indexPath fehlt."
}

Write-Step 'Lokaler Server (wrangler pages dev)'
Write-Detail ("Startseite: {0}" -f $url)
Write-Detail ("Health:     {0}" -f $healthUrl)
Write-Detail 'Header, Redirects und Banner kommen aus dist/_headers und dist/_redirects.'
Write-Detail ("Login-Ziel: {0}" -f $(if ((Get-Content -LiteralPath $envPath -Raw) -match '(?m)^\s*ACCOUNT_BASE_URL\s*=\s*(\S+)') { $Matches[1] } else { 'siehe .env' }))
Write-Detail 'Beenden mit Ctrl+C.'

if ($Open) {
    Start-Process $url | Out-Null
}

$npx = Get-CommandPath 'npx'

Push-Location -LiteralPath $appPath

try {
    & $npx wrangler pages dev dist --port $Port

    if ($LASTEXITCODE -ne 0) {
        throw ('wrangler pages dev wurde mit Exitcode {0} beendet.' -f $LASTEXITCODE)
    }
}
finally {
    Pop-Location
    Write-Host '    Server beendet.' -ForegroundColor DarkGray
}
