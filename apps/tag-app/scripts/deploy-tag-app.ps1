<#
.SYNOPSIS
Deployt die myQR24 TAG-App (Verwaltung) nach `staging` oder `production`.

.DESCRIPTION
Fuehrt in dieser Reihenfolge aus:

  0. Production-Gate: prueft Quellbaum und dist auf Diagnose-/Staging-Reste
     (nur bei -Target production; O-7 im Umsetzungsplan)
  1. Vorpruefung der Wrangler-Konfiguration (Zielabschnitt, D1, KV, Pages-Ziel)
  2. Qualitaetsgates: `tsc -b`, `vite build` und `vitest run`
  3. Worker-Validierung ohne Upload (`wrangler deploy --dry-run`)
  4. Migrationen: vergleicht `database/migrations/*.sql` mit der Historie
     `d1_migrations` (wrangler) und wendet offene Dateien nur mit `-Migrate`
     ueber `wrangler d1 migrations apply --force` an (Backup und Rollback je
     Datei; kein doppeltes Ausfuehren)
  5. Optional: KV-Konfiguration laden (`scripts/seed-config.ps1`, idempotent)
  6. Worker deployen (`wrangler deploy --config wrangler.app-api.toml --env <ziel>`)
  7. SPA deployen (`wrangler pages deploy dist`)
  8. Smoke-Test (`scripts/smoke-admin.mjs`) mit Wiederholung

Production ist ohne `-AllowProduction` gesperrt und braucht zusaetzlich einen
`[env.production]`-Abschnitt in `wrangler.app-api.toml`. Bei `-Target production`
bricht der Deploy ab, solange die Production-Checks (O-7) nicht gruen sind.

.PARAMETER Target
Zielumgebung: `staging` oder `production`.

.PARAMETER BaseUrl
Oeffentliche Basis-URL fuer den Smoke-Test (Default je Ziel).

.PARAMETER Migrate
Wendet offene Migrationen an: `d1_migrations` wird gegen die Dateien im
Migrationsordner verglichen, angewendet wird `wrangler d1 migrations apply --force`
(Backup und Rollback je Datei). Ist das Schema vorhanden, aber die Historie leer,
bricht der Lauf ab, statt alles erneut auszufuehren.

.PARAMETER SeedConfig
Laedt `config/price-tiers.json`, `config/feature-config.json` und
`config/addons.json` in KV `TAG_CONFIG` (idempotent).

.PARAMETER SkipTests
Ueberspringt Build und Testlauf der Qualitaetsgates (nicht empfohlen).

.PARAMETER SkipWorker
Deployt nur die SPA (z. B. reine UI-Aenderung ohne API-Anpassung).

.PARAMETER SkipPages
Deployt nur den Worker.

.PARAMETER SkipSmoke
Ueberspringt den Smoke-Test.

.PARAMETER StrictSmoke
Bricht bei fehlgeschlagenem Smoke-Test ab, statt zu warnen.

.PARAMETER AllowProduction
Production ohne diese Freigabe ist gesperrt; zusaetzlich muessen die
Production-Checks (O-7) gruen sein.

.PARAMETER DryRun
Baut, testet und validiert nur; die Production-Checks laufen mit.

.EXAMPLE
# Aus dem Repository-Wurzelverzeichnis
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging

.EXAMPLE
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging -SeedConfig -Migrate

.EXAMPLE
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging -DryRun
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('staging', 'production')]
    [string]$Target,

    [string]$BaseUrl = '',

    [switch]$Migrate,
    [switch]$SeedConfig,
    [switch]$SkipTests,
    [switch]$SkipWorker,
    [switch]$SkipPages,
    [switch]$SkipSmoke,
    [switch]$StrictSmoke,
    [switch]$AllowProduction,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$appPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoPath = (Resolve-Path (Join-Path $appPath '..\..')).Path
$wranglerPath = Join-Path $appPath 'wrangler.app-api.toml'
$packagePath = Join-Path $appPath 'package.json'
$distPath = Join-Path $appPath 'dist'
$configPath = Join-Path $appPath 'config'

$defaultUrls = @{
    staging    = 'https://app-staging.myqr24.com'
    production = 'https://app.myqr24.com'
}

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

function Write-Note {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "    $Message" -ForegroundColor Yellow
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

<#
Fuehrt ein Kommando im App-Verzeichnis aus und bricht bei Exitcode != 0 ab.
#>
function Invoke-InApp {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$FailureMessage,
        [switch]$Quiet
    )

    Push-Location -LiteralPath $appPath

    try {
        if ($Quiet) {
            & $FilePath @Arguments 2>&1 | Out-Null
        }
        else {
            & $FilePath @Arguments
        }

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
        [Parameter(Mandatory = $true)][string]$FailureMessage,
        [switch]$Quiet
    )

    Write-Detail ("npx " + ($Arguments -join ' '))
    Invoke-InApp -FilePath $npx -Arguments $Arguments -FailureMessage $FailureMessage -Quiet:$Quiet
}

<#
Liest `wrangler.app-api.toml`: Worker-Name, D1-Datenbank, Migrationsordner und
den KV-Namespace des Zielabschnitts. Bewusst ein kleiner Zeilenleser – die Datei
enthaelt nur wenige Schluessel und keine Secrets.
#>
function Get-WranglerConfig {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Environment
    )

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Die Wrangler-Konfiguration fehlt: $Path"
    }

    $section = ''
    $result = [ordered]@{
        WorkerName    = ''
        DatabaseName  = ''
        DatabaseId    = ''
        MigrationsDir = ''
        KvBinding     = ''
        KvId          = ''
        HasTargetEnv  = $false
    }

    $inTargetD1 = $false
    $inTargetKv = $false
    $targetSection = "env.$Environment"

    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()

        if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }

        if ($trimmed -match '^\[\[?([^\]]+)\]\]?$') {
            $section = $Matches[1]
            $inTargetD1 = $section -eq "$targetSection.d1_databases"
            $inTargetKv = $section -eq "$targetSection.kv_namespaces"

            if ($section -eq $targetSection) { $result.HasTargetEnv = $true }
            continue
        }

        if ($section -eq '' -and $trimmed -match '^name\s*=\s*"([^"]+)"') {
            $result.WorkerName = $Matches[1]
            continue
        }

        if ($section -eq $targetSection -and $trimmed -match '^name\s*=\s*"([^"]+)"') {
            $result.WorkerName = $Matches[1]
            continue
        }

        if ($inTargetD1) {
            if ($trimmed -match '^database_name\s*=\s*"([^"]+)"') { $result.DatabaseName = $Matches[1] }
            elseif ($trimmed -match '^database_id\s*=\s*"([^"]+)"') { $result.DatabaseId = $Matches[1] }
            elseif ($trimmed -match '^migrations_dir\s*=\s*"([^"]+)"') { $result.MigrationsDir = $Matches[1] }
            continue
        }

        if ($inTargetKv) {
            if ($trimmed -match '^binding\s*=\s*"([^"]+)"') { $result.KvBinding = $Matches[1] }
            elseif ($trimmed -match '^id\s*=\s*"([^"]+)"') { $result.KvId = $Matches[1] }
        }
    }

    return [pscustomobject]$result
}

<#
Liest Pages-Projekt und Branch aus den npm-Skripten (`deploy` / `deploy:<ziel>`),
damit Skript und `package.json` nicht auseinanderlaufen.
#>
function Get-PagesTarget {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Environment
    )

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "package.json fehlt: $Path"
    }

    $package = Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json
    $scriptName = if ($Environment -eq 'production') { 'deploy' } else { "deploy:$Environment" }
    $scripts = $package.scripts.PSObject.Properties

    $command = $null
    foreach ($property in $scripts) {
        if ($property.Name -eq $scriptName) { $command = [string]$property.Value; break }
    }

    if (-not $command) {
        throw ("In package.json fehlt das Skript '{0}' mit --project-name/--branch." -f $scriptName)
    }

    # Getrennte Treffer: `-match` ueberschreibt $Matches, zwei Pruefungen wuerden
    # sonst den Branch-Wert als Projektnamen zurueckgeben.
    $projectMatch = [regex]::Match($command, '--project-name\s+([^\s"]+)')
    $branchMatch = [regex]::Match($command, '--branch\s+([^\s"]+)')

    if (-not $projectMatch.Success -or -not $branchMatch.Success) {
        throw ("Das Skript '{0}' nennt kein --project-name/--branch." -f $scriptName)
    }

    return [pscustomobject]@{
        ProjectName = $projectMatch.Groups[1].Value
        Branch      = $branchMatch.Groups[1].Value
        ScriptName  = $scriptName
    }
}

<#
Fuehrt eine D1-Abfrage mit `--json` aus und gibt die erste Zeile zurueck.
`wrangler` mischt Statuszeilen in stdout, deshalb wird das JSON-Fragment gesucht.
#>
function Get-D1Row {
    param(
        [Parameter(Mandatory = $true)][string]$Database,
        [Parameter(Mandatory = $true)][string]$Sql,
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    Push-Location -LiteralPath $appPath

    try {
        $raw = & $npx wrangler d1 execute $Database --remote --config wrangler.app-api.toml --env $Target --json --command $Sql 2>&1 | Out-String

        if ($LASTEXITCODE -ne 0) {
            throw ('{0} (Exitcode {1})' -f $FailureMessage, $LASTEXITCODE)
        }
    }
    finally {
        Pop-Location
    }

    $match = [regex]::Match($raw, '(?s)\[\s*\{.*\}\s*\]')

    if (-not $match.Success) {
        throw ('{0}: keine JSON-Antwort erhalten.' -f $FailureMessage)
    }

    $parsed = $match.Value | ConvertFrom-Json

    if (@($parsed).Count -eq 0) { return $null }

    $rows = @($parsed[0].results)

    if ($rows.Count -eq 0 -or $null -eq $parsed[0].results) { return $null }

    return $rows[0]
}

<#
Alle Namen aus der Migrationshistorie (`d1_migrations`). Liefert ein leeres
Array, wenn die Tabelle fehlt oder keine Zeilen enthaelt.
#>
function Get-D1Names {
    param(
        [Parameter(Mandatory = $true)][string]$Database,
        [Parameter(Mandatory = $true)][string]$Sql,
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    Push-Location -LiteralPath $appPath

    try {
        $raw = & $npx wrangler d1 execute $Database --remote --config wrangler.app-api.toml --env $Target --json --command $Sql 2>&1 | Out-String

        if ($LASTEXITCODE -ne 0) {
            throw ('{0} (Exitcode {1})' -f $FailureMessage, $LASTEXITCODE)
        }
    }
    finally {
        Pop-Location
    }

    $match = [regex]::Match($raw, '(?s)\[\s*\{.*\}\s*\]')

    if (-not $match.Success) {
        throw ('{0}: keine JSON-Antwort erhalten.' -f $FailureMessage)
    }

    $parsed = $match.Value | ConvertFrom-Json

    if (@($parsed).Count -eq 0 -or $null -eq $parsed[0].results) { return @() }

    return @($parsed[0].results | ForEach-Object { [string]$_.name })
}


<#
Smoke-Test mit Wiederholung: ein frisch deployter Worker braucht manchmal ein
paar Sekunden, bis alle Colos nachgezogen sind.
#>
function Invoke-Smoke {
    param(
        [Parameter(Mandatory = $true)][string]$Url,
        [int]$Attempts = 2,
        [int]$DelaySeconds = 8
    )

    for ($attempt = 1; $attempt -le $Attempts; $attempt++) {
        Write-Detail ("Versuch {0}/{1}: {2}" -f $attempt, $Attempts, $Url)

        try {
            Invoke-InApp -FilePath (Get-Command node).Source -Arguments @('scripts/smoke-admin.mjs', '--base', $Url) -FailureMessage 'Der Smoke-Test ist fehlgeschlagen.'
            return $true
        }
        catch {
            Write-Note ("Smoke-Fehler: {0}" -f $_.Exception.Message)
        }

        if ($attempt -lt $Attempts) { Start-Sleep -Seconds $DelaySeconds }
    }

    return $false
}

<#
Prueft den Quellbaum vor einem Production-Deploy auf Diagnose- und
Staging-Reste. Die Listen sind deklarativ und lassen sich erweitern.
#>
function Assert-ProductionReady {
    param([Parameter(Mandatory = $true)][string]$AppPath)

    $forbiddenPaths = @(
        @{ Relative = 'src\performance'; Reason = 'Diagnose-Monitoring (O-7)' },
        @{ Relative = 'src\build.ts'; Reason = 'Build-Stempel (O-7)' },
        @{ Relative = 'src\build.test.ts'; Reason = 'Build-Stempel-Test (O-7)' },
        @{ Relative = 'src\pages\TestsPage.tsx'; Reason = 'Staging-Testseite' },
        @{ Relative = 'public\overlay-test.html'; Reason = 'Overlay-Testseite' },
        @{ Relative = 'src\app\hitTestRefresh.ts'; Reason = 'Hit-Test-Workaround' },
        @{ Relative = 'src\app\compositorRefresh.ts'; Reason = 'Scroll-Nudge-Workaround' }
    )

    $forbiddenPatterns = @(
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = '<PerformanceBadge'; Reason = 'PerformanceBadge (O-7)' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'from "../performance'; Reason = 'PerformanceBadge-Import (O-7)' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'buildId('; Reason = 'Build-Stempel (O-7)' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'from "../build'; Reason = 'Build-Stempel-Import (O-7)' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'Testf'; Reason = 'Testfaelle-Link' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'myQR24 Staging'; Reason = 'Staging-Label' },
        @{ Relative = 'src\App.tsx'; Pattern = 'TestsPage'; Reason = 'Testseiten-Route' },
        @{ Relative = 'src\App.tsx'; Pattern = '"/tests"'; Reason = 'Testseiten-Route' },
        @{ Relative = 'src\styles\shell.css'; Pattern = '.admin-build'; Reason = 'Build-Stempel-CSS (O-7)' },
        @{ Relative = 'src\styles\shell.css'; Pattern = '.admin-perf'; Reason = 'Monitoring-CSS (O-7)' }
    )

    $requiredPaths = @(
        @{ Relative = 'src\app\useIsMobileLayout.ts'; Reason = 'Mobile-Dialog-Layout' }
    )

    $requiredPatterns = @(
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'showModal'; Reason = 'modales Menue' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'admin-drawer'; Reason = 'Dialog-Klasse' },
        @{ Relative = 'src\app\AppShell.tsx'; Pattern = 'useIsMobileLayout'; Reason = 'Mobile-Dialog-Layout' },
        @{ Relative = 'src\styles\shell.css'; Pattern = '.admin-drawer'; Reason = 'Dialog-CSS' }
    )

    $problems = @()

    foreach ($entry in $forbiddenPaths) {
        $fullPath = Join-Path $AppPath $entry.Relative
        if (Test-Path -LiteralPath $fullPath) {
            $problems += ("{0} vorhanden ({1})" -f $entry.Relative, $entry.Reason)
        }
    }

    foreach ($entry in $forbiddenPatterns) {
        $fullPath = Join-Path $AppPath $entry.Relative
        if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) { continue }
        if (Select-String -LiteralPath $fullPath -SimpleMatch -Pattern $entry.Pattern -Quiet) {
            $problems += ("{0}: '{1}' gefunden ({2})" -f $entry.Relative, $entry.Pattern, $entry.Reason)
        }
    }

    foreach ($entry in $requiredPaths) {
        $fullPath = Join-Path $AppPath $entry.Relative
        if (-not (Test-Path -LiteralPath $fullPath)) {
            $problems += ("{0} fehlt ({1})" -f $entry.Relative, $entry.Reason)
        }
    }

    foreach ($entry in $requiredPatterns) {
        $fullPath = Join-Path $AppPath $entry.Relative
        if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
            $problems += ("{0} fehlt ({1})" -f $entry.Relative, $entry.Reason)
            continue
        }
        if (-not (Select-String -LiteralPath $fullPath -SimpleMatch -Pattern $entry.Pattern -Quiet)) {
            $problems += ("{0}: '{1}' fehlt ({2})" -f $entry.Relative, $entry.Pattern, $entry.Reason)
        }
    }

    if ($problems.Count -gt 0) {
        Write-Note 'Production-Quellchecks fehlgeschlagen:'
        foreach ($problem in $problems) { Write-Note ("  - " + $problem) }
        throw 'Production enthaelt Diagnose-/Staging-Reste. Erst O-7 im Umsetzungsplan abarbeiten.'
    }
}

<#
Prueft das gebaute dist vor einem Production-Deploy. Faengt auch den Fall ab,
dass mit -SkipTests ein altes Staging-dist deployt wuerde.
#>
function Assert-ProductionArtifacts {
    param([Parameter(Mandatory = $true)][string]$DistPath)

    $problems = @()
    $assetsPath = Join-Path $DistPath 'assets'

    if (Test-Path -LiteralPath (Join-Path $DistPath 'overlay-test.html')) {
        $problems += 'dist/overlay-test.html vorhanden (Overlay-Testseite)'
    }

    if (-not (Test-Path -LiteralPath $assetsPath -PathType Container)) {
        throw "Production-dist unvollstaendig: $assetsPath fehlt."
    }

    $bundles = @(Get-ChildItem -LiteralPath $assetsPath -Filter '*.js' -File)
    $styles = @(Get-ChildItem -LiteralPath $assetsPath -Filter '*.css' -File)

    foreach ($file in $bundles) {
        if ($file.Name -like 'TestsPage-*.js') {
            $problems += ("dist/assets/{0} vorhanden (Staging-Testseite)" -f $file.Name)
        }
        foreach ($pattern in @('Long Tasks', 'Testf', 'myQR24 Staging', '/tests')) {
            if (Select-String -LiteralPath $file.FullName -SimpleMatch -Pattern $pattern -Quiet) {
                $problems += ("dist/assets/{0}: '{1}' gefunden" -f $file.Name, $pattern)
            }
        }
    }

    foreach ($file in $styles) {
        foreach ($pattern in @('.admin-build', '.admin-perf')) {
            if (Select-String -LiteralPath $file.FullName -SimpleMatch -Pattern $pattern -Quiet) {
                $problems += ("dist/assets/{0}: '{1}' gefunden" -f $file.Name, $pattern)
            }
        }
    }

    $indexBundles = @($bundles | Where-Object { $_.Name -like 'index-*.js' })
    $hasShowModal = $false
    foreach ($file in $indexBundles) {
        if (Select-String -LiteralPath $file.FullName -SimpleMatch -Pattern 'showModal' -Quiet) {
            $hasShowModal = $true
            break
        }
    }
    if (-not $hasShowModal) {
        $problems += 'showModal fehlt im index-Bundle (Dialog-Menue)'
    }

    $indexStyles = @($styles | Where-Object { $_.Name -like 'index-*.css' })
    $hasDrawerCss = $false
    foreach ($file in $indexStyles) {
        if (Select-String -LiteralPath $file.FullName -SimpleMatch -Pattern '.admin-drawer' -Quiet) {
            $hasDrawerCss = $true
            break
        }
    }
    if (-not $hasDrawerCss) {
        $problems += '.admin-drawer fehlt im index-CSS (Dialog-Menue)'
    }

    if ($problems.Count -gt 0) {
        Write-Note 'Production-Artefakt-Checks fehlgeschlagen:'
        foreach ($problem in $problems) { Write-Note ("  - " + $problem) }
        throw 'Das Production-dist enthaelt Diagnose-/Staging-Reste oder nicht den Dialog-Fix.'
    }
}

# ------------------------------------------------------------------ Vorpruefung

Write-Step "Zielumgebung: $Target"

if ($Target -eq 'production' -and -not $AllowProduction) {
    throw 'Production ist gesperrt: erst Staging abnehmen, dann mit -AllowProduction erneut starten.'
}

if ($Target -eq 'production') {
    Write-Step 'Production-Quellchecks (O-7)'
    Assert-ProductionReady -AppPath $appPath
    Write-Ok 'Keine Diagnose-/Staging-Reste im Quellbaum.'
}

$wrangler = Get-WranglerConfig -Path $wranglerPath -Environment $Target

if (-not $wrangler.HasTargetEnv) {
    throw ("In {0} fehlt der Abschnitt [env.{1}]. Erst Konfiguration ergaenzen, dann deployen." -f $wranglerPath, $Target)
}

if ($wrangler.WorkerName -eq '') { throw 'In wrangler.app-api.toml fehlt der Worker-Name.' }
if ($wrangler.DatabaseName -eq '') { throw ("In [env.{0}.d1_databases] fehlt database_name." -f $Target) }

$pages = Get-PagesTarget -Path $packagePath -Environment $Target

if ($wrangler.KvBinding -eq '' -or $wrangler.KvId -eq '') {
    Write-Note ("Kein KV-Namespace fuer [env.{0}] gefunden: /api/v1/tariffs antwortet 503 config_invalid." -f $Target)
}
elseif ($wrangler.KvId -notmatch '^[0-9a-f]{32}$') {
    Write-Note ("KV-Namespace-ID '{0}' sieht nicht wie eine echte ID aus (32 Hex-Zeichen)." -f $wrangler.KvId)
}

if ($BaseUrl -eq '') { $BaseUrl = $defaultUrls[$Target] }
$BaseUrl = $BaseUrl.TrimEnd('/')

Write-Ok ("Worker:       {0}" -f $wrangler.WorkerName)
Write-Ok ("Datenbank:    {0}" -f $wrangler.DatabaseName)
Write-Detail ("KV:           {0} ({1})" -f $wrangler.KvBinding, $wrangler.KvId)
Write-Ok ("Pages:        {0} (Branch {1})" -f $pages.ProjectName, $pages.Branch)
Write-Detail ("Smoke-Ziel:   {0}" -f $BaseUrl)

$migrationDir = if ($wrangler.MigrationsDir -ne '') { Join-Path $appPath $wrangler.MigrationsDir } else { '' }


# -------------------------------------------------------------- Qualitaetsgates

if (-not $SkipTests) {
    Write-Step 'Qualitaetsgates (Typpruefung, Build und Tests)'

    Invoke-Npx -Arguments @('tsc', '-b') -FailureMessage 'Die Typpruefung ist fehlgeschlagen.'
    Invoke-Npx -Arguments @('vite', 'build') -FailureMessage 'Der Build ist fehlgeschlagen.'
    Invoke-Npx -Arguments @('vitest', 'run') -FailureMessage 'Die Tests sind fehlgeschlagen.'

    Write-Ok 'Typpruefung, Build und Tests sind gruen.'
}

if (-not (Test-Path -LiteralPath (Join-Path $distPath 'index.html') -PathType Leaf)) {
    throw "Der Build fehlt: $distPath\index.html. Ohne -SkipTests ausfuehren oder 'npm run build' starten."
}

$redirects = Join-Path $distPath '_redirects'

if (-not (Test-Path -LiteralPath $redirects -PathType Leaf)) {
    throw 'Im Build fehlt _redirects (Deep-Links auf /accounts/* wuerden 404 liefern).'
}

if ((Get-Content -LiteralPath $redirects -Raw) -notmatch '/accounts') {
    Write-Note '_redirects enthaelt keine /accounts-Regel - bitte pruefen.'
}

Write-Ok 'Build ist vollstaendig (index.html, _redirects).'

if ($Target -eq 'production') {
    Write-Step 'Production-Artefakt-Checks (O-7)'
    Assert-ProductionArtifacts -DistPath $distPath
    Write-Ok 'Keine Diagnose-/Staging-Reste im dist.'
}

# ----------------------------------------------- Worker-Validierung (kein Upload)

Write-Step 'Worker-Validierung (dry-run)'
Invoke-Npx -Arguments @('wrangler', 'deploy', '--dry-run', '--config', 'wrangler.app-api.toml', '--env', $Target) -FailureMessage 'Die Worker-Konfiguration ist ungueltig.'
Write-Ok 'Bindings und Konfiguration sind aufloesbar.'

# ------------------------------------------------------------------ Migrationen

$migrationApplied = $false
$pendingMigrations = @()

Write-Step "Migrationen pruefen ($($wrangler.DatabaseName))"

if ($migrationDir -eq '' -or -not (Test-Path -LiteralPath $migrationDir -PathType Container)) {
    Write-Note 'Es gibt keinen Migrationsordner; der Migrationsstatus bleibt ungeprueft.'
}
else {
    $migrationFiles = @(Get-ChildItem -LiteralPath $migrationDir -Filter '*.sql' | Sort-Object Name)
    $appliedMigrations = @()

    try {
        $appliedMigrations = @(Get-D1Names -Database $wrangler.DatabaseName -Sql 'SELECT name FROM d1_migrations ORDER BY id' -FailureMessage 'Die Migrationshistorie konnte nicht gelesen werden.')
    }
    catch {
        Write-Note ("Migrationshistorie nicht lesbar: {0}" -f $_.Exception.Message)
    }

    if ($appliedMigrations.Count -eq 0) {
        $legacySchema = $null

        try {
            $legacySchema = Get-D1Row -Database $wrangler.DatabaseName -Sql "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tag_ownership'" -FailureMessage 'Der Schema-Marker konnte nicht geprueft werden.'
        }
        catch {
            Write-Note ("Schema-Marker nicht pruefbar: {0}" -f $_.Exception.Message)
        }

        if ($null -ne $legacySchema) {
            throw 'Altbestand ohne Migrationshistorie: das Schema ist vorhanden, `d1_migrations` ist leer. Trage die bereits angewendeten Migrationen nach (T21 im Umsetzungsplan), damit nichts doppelt ausgefuehrt wird.'
        }
    }

    $pendingMigrations = @($migrationFiles | Where-Object { $appliedMigrations -notcontains $_.Name })

    if ($pendingMigrations.Count -eq 0) {
        Write-Ok ("Schema ist aktuell ({0} Migrationen registriert)." -f $migrationFiles.Count)
        $migrationApplied = $true
    }
    elseif (-not $Migrate) {
        Write-Note ("{0} offene Migration(en): {1} - mit -Migrate anwenden." -f $pendingMigrations.Count, (($pendingMigrations | ForEach-Object { $_.Name }) -join ', '))
    }
    elseif ($DryRun) {
        Write-Note ("Dry-Run: {0} offene Migration(en) wuerden angewendet: {1}" -f $pendingMigrations.Count, (($pendingMigrations | ForEach-Object { $_.Name }) -join ', '))
    }
    else {
        Write-Detail ("wende an: {0}" -f (($pendingMigrations | ForEach-Object { $_.Name }) -join ', '))
        Invoke-Npx -Arguments @('wrangler', 'd1', 'migrations', 'apply', $wrangler.DatabaseName, '--remote', '--config', 'wrangler.app-api.toml', '--env', $Target, '--force') -FailureMessage 'Die Migrationen sind fehlgeschlagen (Rollback je Datei, vorheriges Backup).'

        Write-Ok 'Migrationen angewendet.'
        $migrationApplied = $true
    }
}

# ---------------------------------------------------------- KV-Konfiguration

if ($SeedConfig) {
    Write-Step 'KV-Konfiguration laden (TAG_CONFIG)'

    $seedScript = Join-Path $PSScriptRoot 'seed-config.ps1'
    $seedArguments = @('-NoProfile', '-File', $seedScript, '-Target', 'staging')

    if ($wrangler.KvId -ne '') { $seedArguments += @('-NamespaceId', $wrangler.KvId) }
    if ($DryRun) { $seedArguments += '-DryRun' }

    Invoke-InApp -FilePath (Get-Command pwsh).Source -Arguments $seedArguments -FailureMessage 'Die KV-Konfiguration konnte nicht geladen werden.'
    Write-Ok 'KV-Konfiguration ist geladen.'
}

if ($DryRun) {
    Write-Step 'DryRun beendet (kein Upload).'
    Write-Ok ("Ausgabe: {0}" -f $distPath)
    return
}


# ---------------------------------------------------------------- Worker-Deploy

if ($SkipWorker) {
    Write-Note 'Worker-Deploy uebersprungen (-SkipWorker).'
}
else {
    Write-Step 'Worker deployen'

    if ($PSCmdlet.ShouldProcess($wrangler.WorkerName, "Deploy nach $Target")) {
        Invoke-Npx -Arguments @('wrangler', 'deploy', '--config', 'wrangler.app-api.toml', '--env', $Target) -FailureMessage 'Der Worker-Deploy ist fehlgeschlagen.'
        Write-Ok ("{0} ist deployt." -f $wrangler.WorkerName)
    }
}

# ------------------------------------------------------------------ Pages-Deploy

if ($SkipPages) {
    Write-Note 'Pages-Deploy uebersprungen (-SkipPages).'
}
else {
    Write-Step 'SPA deployen (Cloudflare Pages)'

    if ($PSCmdlet.ShouldProcess($pages.ProjectName, "Deploy nach $Target")) {
        Invoke-Npx -Arguments @('wrangler', 'pages', 'deploy', 'dist', '--project-name', $pages.ProjectName, '--branch', $pages.Branch, '--commit-dirty=true') -FailureMessage 'Der Pages-Deploy ist fehlgeschlagen.'
        Write-Ok ("{0} ist deployt (Branch {1})." -f $pages.ProjectName, $pages.Branch)
    }
}

# -------------------------------------------------------------------- Smoke-Test

$smokeResult = 'uebersprungen'

if ($SkipSmoke) {
    Write-Note 'Smoke-Test uebersprungen (-SkipSmoke).'
}
else {
    Write-Step ("Smoke-Test ({0})" -f $BaseUrl)

    $passed = Invoke-Smoke -Url $BaseUrl

    if ($passed) {
        $smokeResult = 'bestanden'
        Write-Ok 'Smoke-Test bestanden.'
    }
    elseif ($StrictSmoke) {
        throw 'Der Smoke-Test ist fehlgeschlagen (-StrictSmoke).'
    }
    else {
        $smokeResult = 'Warnung'
        Write-Note 'Smoke-Test meldet Fehler; ohne -StrictSmoke bleibt das eine Warnung.'
    }
}

# ---------------------------------------------------------------------- Abschluss

Write-Step 'Fertig'
Write-Ok ("Ziel: {0} | Worker: {1} | Pages: {2} ({3})" -f $Target, $wrangler.WorkerName, $pages.ProjectName, $pages.Branch)
Write-Detail ("Domain:   {0}" -f $BaseUrl)
Write-Detail ("Migration: {0}" -f $(if ($migrationApplied) { 'aktuell' } elseif ($pendingMigrations.Count -gt 0) { ('{0} offen (-Migrate)' -f $pendingMigrations.Count) } else { 'ungeprueft' }))
Write-Detail ("Smoke:    {0}" -f $smokeResult)

