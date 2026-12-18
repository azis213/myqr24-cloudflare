<#
.SYNOPSIS
Deployt die myQR24 home-app nach Cloudflare Pages (Staging).

.DESCRIPTION
Kurzer, fester Einstieg fuer den Staging-Deploy. Das Skript prueft die
Staging-Konfiguration selbst (`.env.staging`, `SITE_ENV`, `NOINDEX`) und ruft
dann `deploy-home-app.ps1 -Target staging` auf. Dort bleiben alle Gates:

  1. Build der Staging-Fassung + `vitest run`
  2. Build der Zielfassung
  3. Sicherheitscheck des Builds (CSP, noindex, Staging-Banner)
  4. Pages-Projekt pruefen/anlegen
  5. Upload (`wrangler pages deploy`)
  6. Smoke-Test auf Pages-Adresse und Custom Domain

Die Pruefungen liegen bewusst nur an einer Stelle; dieses Skript ist der
bequeme Einstieg und verhindert, dass versehentlich Production deployt wird.

.PARAMETER DryRun
Baut und prueft nur; es wird nichts hochgeladen.

.PARAMETER SkipTests
Ueberspringt Build und Testlauf der Qualitaetsgates (nicht empfohlen).

.PARAMETER SkipProjectCheck
Ueberspringt `wrangler pages project list` (z. B. ohne API-Token in CI).

.PARAMETER StrictSmoke
Bricht ab, wenn der Smoke-Test fehlschlaegt.

.PARAMETER Yes
Keine Rueckfrage vor dem Upload (fuer CI/automatisierte Laeufe).

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1 -DryRun

.EXAMPLE
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1 -Yes -StrictSmoke
#>
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$SkipTests,
    [switch]$SkipProjectCheck,
    [switch]$StrictSmoke,
    [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$appPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$deployScript = Join-Path $PSScriptRoot 'deploy-home-app.ps1'
$envPath = Join-Path $appPath '.env.staging'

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

<#
Liest eine `.env`-Datei als Hashtabelle (nur `SCHLUESSEL=wert`, keine Secrets).
#>
function Get-EnvFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    $values = @{}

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

if (-not (Test-Path -LiteralPath $deployScript -PathType Leaf)) {
    throw "Das Deploy-Skript fehlt: $deployScript"
}

if (-not (Test-Path -LiteralPath $envPath -PathType Leaf)) {
    throw "Die Staging-Konfiguration fehlt: $envPath"
}

foreach ($tool in @('node', 'pwsh')) {
    if ($null -eq (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool wurde nicht gefunden. Node.js bzw. PowerShell 7 installieren und den PATH pruefen."
    }
}

$config = Get-EnvFile -Path $envPath

if ($config['SITE_ENV'] -ne 'staging') {
    throw ("SITE_ENV in {0} ist '{1}' statt 'staging'." -f $envPath, $config['SITE_ENV'])
}

if ($config['NOINDEX'] -ne 'true') {
    throw 'Staging muss NOINDEX=true setzen, sonst indexieren Suchmaschinen die Testseite.'
}

foreach ($required in @('SITE_URL', 'ACCOUNT_BASE_URL', 'APP_BASE_URL')) {
    if (-not $config.ContainsKey($required) -or $config[$required] -eq '') {
        throw "In $envPath fehlt $required."
    }
}

$project = if ($config.ContainsKey('PAGES_PROJECT') -and $config['PAGES_PROJECT'] -ne '') {
    [string]$config['PAGES_PROJECT']
}
else {
    'myqr24-home'
}

$branch = if ($config.ContainsKey('PAGES_BRANCH') -and $config['PAGES_BRANCH'] -ne '') {
    [string]$config['PAGES_BRANCH']
}
else {
    'staging'
}

Write-Step 'home-app nach Cloudflare Pages (staging)'
Write-Detail ("Projekt:  {0}" -f $project)
Write-Detail ("Branch:   {0}" -f $branch)
Write-Detail ("Seite:    {0}/de/" -f ([string]$config['SITE_URL']).TrimEnd('/'))
Write-Detail ("Login:    {0}" -f $config['ACCOUNT_BASE_URL'])

if ($DryRun) {
    Write-Detail 'DryRun: Bau und Pruefung, kein Upload.'
}

if ($config.ContainsKey('EXAMPLE_TAG_ID') -and $config['EXAMPLE_TAG_ID'] -eq '') {
    Write-Warning 'EXAMPLE_TAG_ID ist leer: der Hero zeigt keinen Beispiel-QR.'
}

if (-not $Yes -and -not $DryRun) {
    <#
      Nicht-interaktive Laeufe (CI, npm-Skript ohne TTY) duerfen nicht auf eine
      Eingabe warten. Dort ist `-Yes` die ausdrueckliche Bestaetigung.
    #>
    if ($env:CI -or [Console]::IsInputRedirected) {
        throw 'Nicht-interaktiver Lauf: Deployment mit -Yes bestaetigen.'
    }

    $answer = Read-Host 'Deployment nach Staging starten? [j/N]'

    if ($answer -notmatch '^(j|ja|y|yes)$') {
        Write-Host 'Abgebrochen.' -ForegroundColor Yellow
        return
    }
}

$arguments = @('-Target', 'staging')

if ($DryRun) { $arguments += '-DryRun' }
if ($SkipTests) { $arguments += '-SkipTests' }
if ($SkipProjectCheck) { $arguments += '-SkipProjectCheck' }
if ($StrictSmoke) { $arguments += '-StrictSmoke' }

Write-Step 'Deploy-Skript ausfuehren'

& pwsh -NoProfile -File $deployScript @arguments

if ($LASTEXITCODE -ne 0) {
    throw ('Deployment fehlgeschlagen (Exitcode {0}).' -f $LASTEXITCODE)
}

Write-Ok 'Staging-Deployment abgeschlossen.'
