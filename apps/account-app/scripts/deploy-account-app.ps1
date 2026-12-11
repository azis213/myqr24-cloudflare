<#
.SYNOPSIS
Deployt die myQR24 Account-App nach `local`, `staging` oder `production`.

.DESCRIPTION
Fuehrt in dieser Reihenfolge aus:

  1. Vorpruefung der `wrangler.toml` (Worker-Name, D1-Bindings, Platzhalter, Secrets)
  2. Qualitaetsgates: `tsc --noEmit` und `vitest run` (abschaltbar mit -SkipTests)
  3. Schema aus `database/main.sql` auf jede Region-Datenbank (idempotent, wiederholbar)
  4. Deployment: `wrangler deploy --env <ziel>`; fuer `local` wird nur der Startbefehl
     ausgegeben (oder mit -Run direkt gestartet)
  5. Smoke-Test auf `/api/v1/regions` (nur staging/production), mit Wiederholung, weil
     eine neue Worker-Route erst nach einigen Sekunden greift

Das Schema wird direkt angewendet; Migrationen gibt es in diesem Teilprojekt nicht.
Der Aufrufort ist beliebig: alle Pfade werden relativ zum Skript aufgeloest.

.PARAMETER Target
Zielumgebung: `local`, `staging` oder `production`.

.PARAMETER SkipTests
Ueberspringt Typpruefung und Testlauf.

.PARAMETER SkipSchema
Ueberspringt das Anwenden von `database/main.sql`.

.PARAMETER AllowProduction
Production ist ohne diese Freigabe gesperrt (vorher Staging-Abnahme).

.PARAMETER DryRun
Deployment nur als `wrangler deploy --dry-run` (kein Upload). Das Schema wird weiterhin
angewendet, sofern nicht -SkipSchema gesetzt ist.

.PARAMETER Run
Nur fuer `local`: startet nach dem Schema `wrangler dev --env local`.

.EXAMPLE
# Aus dem Teilprojekt heraus
pwsh -NoProfile -File ./scripts/deploy-account-app.ps1 -Target local

.EXAMPLE
# Aus dem Repository-Wurzelverzeichnis heraus
pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target staging -DryRun

.EXAMPLE
pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target production -AllowProduction
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('local', 'staging', 'production')]
    [string]$Target,

    [switch]$SkipTests,
    [switch]$SkipSchema,
    [switch]$AllowProduction,
    [switch]$DryRun,
    [switch]$Run
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Das Skript liegt im Teilprojekt: apps/account-app/scripts/deploy-account-app.ps1
$appPath = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$wranglerPath = Join-Path $appPath 'wrangler.toml'
$schemaPath = Join-Path $appPath 'database\main.sql'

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

function Invoke-Npx {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$FailureMessage
    )

    Write-Detail ("npx " + ($Arguments -join ' '))

    Push-Location -LiteralPath $appPath

    try {
        & $npx @Arguments

        if ($LASTEXITCODE -ne 0) {
            throw ('{0} (Exitcode {1})' -f $FailureMessage, $LASTEXITCODE)
        }
    }
    finally {
        Pop-Location
    }
}

<#
Liest den Environment-Block der `wrangler.toml`: Worker-Name, Variablen, D1-Bindings und
Secrets-Store-Bindings. Bewusst ein kleiner Zeilenleser statt eines TOML-Parsers, weil nur
diese Datei und nur ein Environment gelesen werden.
#>
function Get-AccountConfig {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Environment
    )

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Die Wrangler-Konfiguration fehlt: $Path"
    }

    $lines = Get-Content -LiteralPath $Path
    $currentEnvironment = ''
    $mode = 'other'
    $workerName = ''
    $vars = @{}
    $databases = [System.Collections.Generic.List[object]]::new()
    $secrets = [System.Collections.Generic.List[object]]::new()
    $activeDatabase = $null
    $activeSecret = $null

    foreach ($line in $lines) {
        $trimmed = $line.Trim()

        if ($trimmed -match '^\[\[env\.([^.]+)\.([A-Za-z0-9_]+)\]\]$') {
            $currentEnvironment = $Matches[1]
            $mode = $Matches[2]

            if ($currentEnvironment -eq $Environment) {
                if ($mode -eq 'd1_databases') {
                    $activeDatabase = [pscustomobject]@{ Binding = ''; DatabaseName = ''; DatabaseId = '' }
                    [void]$databases.Add($activeDatabase)
                }
                elseif ($mode -eq 'secrets_store_secrets') {
                    $activeSecret = [pscustomobject]@{ Binding = ''; SecretName = '' }
                    [void]$secrets.Add($activeSecret)
                }
            }

            continue
        }

        if ($trimmed -match '^\[env\.([^.]+)\.vars\]$') {
            $currentEnvironment = $Matches[1]
            $mode = 'vars'
            continue
        }

        if ($trimmed -match '^\[env\.([^.]+)\]$') {
            $currentEnvironment = $Matches[1]
            $mode = 'environment'
            continue
        }

        if ($trimmed.StartsWith('[')) {
            $mode = 'other'
            continue
        }

        if ($currentEnvironment -ne $Environment) {
            continue
        }

        if ($trimmed -notmatch '^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"(.*)"\s*$') {
            continue
        }

        $key = $Matches[1]
        $value = $Matches[2]

        switch ($mode) {
            'environment' {
                if ($key -eq 'name') { $workerName = $value }
            }
            'vars' {
                $vars[$key] = $value
            }
            'd1_databases' {
                if ($null -ne $activeDatabase) {
                    if ($key -eq 'binding') { $activeDatabase.Binding = $value }
                    elseif ($key -eq 'database_name') { $activeDatabase.DatabaseName = $value }
                    elseif ($key -eq 'database_id') { $activeDatabase.DatabaseId = $value }
                }
            }
            'secrets_store_secrets' {
                if ($null -ne $activeSecret) {
                    if ($key -eq 'binding') { $activeSecret.Binding = $value }
                    elseif ($key -eq 'secret_name') { $activeSecret.SecretName = $value }
                }
            }
        }
    }

    return [pscustomobject]@{
        Environment = $Environment
        WorkerName  = $workerName
        Vars        = $vars
        Databases   = $databases
        Secrets     = $secrets
    }
}

# ------------------------------------------------------------------ Vorpruefung

Write-Step "Zielumgebung: $Target"

if ($Target -eq 'production' -and -not $AllowProduction) {
    throw 'Production ist gesperrt: erst Staging abnehmen, dann mit -AllowProduction erneut starten.'
}

if (-not (Test-Path -LiteralPath $schemaPath -PathType Leaf)) {
    throw "Die Schemaquelle fehlt: $schemaPath"
}

$config = Get-AccountConfig -Path $wranglerPath -Environment $Target

if ($config.WorkerName -eq '') {
    throw "In $wranglerPath fehlt der Worker-Name in [env.$Target]."
}

if ($config.Databases.Count -eq 0) {
    throw "In $wranglerPath fehlen D1-Bindings in [env.$Target]. Jede Region braucht eine eigene Datenbank."
}

$unsetDatabaseIds = @($config.Databases | Where-Object { $_.DatabaseId -match '<' })

if ($unsetDatabaseIds.Count -gt 0) {
    $lines = $unsetDatabaseIds |
        ForEach-Object { '  - {0} ({1}): database_id = {2}' -f $_.Binding, $_.DatabaseName, $_.DatabaseId }

    throw ("Vor dem Deployment fehlen echte database_id-Werte:`n{0}`nDatenbank mit 'wrangler d1 create' anlegen und die ID eintragen." -f ($lines -join [Environment]::NewLine))
}

$requiredVars = @('WORKER_REGION', 'REGIONS_ENABLED', 'PUBLIC_BASE_URL', 'MAIL_DELIVERY')
$missingVars = @($requiredVars | Where-Object { -not $config.Vars.ContainsKey($_) })

if ($missingVars.Count -gt 0) {
    throw ("In [env.$Target.vars] fehlen: " + ($missingVars -join ', '))
}

$secretBindings = @($config.Secrets | ForEach-Object { $_.Binding })

# Der Binding-Name muss umgebungsunabhaengig sein; das Suffix gehoert nur in secret_name.
$suffixedBindings = @($secretBindings | Where-Object { $_ -match '_[SP]\d+$' })

if ($suffixedBindings.Count -gt 0) {
    throw ("Binding-Namen duerfen kein Umgebungssuffix tragen (gefunden: {0}). Das Suffix gehoert ausschliesslich in secret_name." -f ($suffixedBindings -join ', '))
}

if ($Target -eq 'local') {
    # Lokal kommen Secrets aus .dev.vars, nicht aus dem Secrets Store.
    # Schluessel = umgebungsunabhaengiger Binding-Name (siehe src/secrets.ts).
    $devVarsPath = Join-Path $appPath '.dev.vars'

    if (-not (Test-Path -LiteralPath $devVarsPath -PathType Leaf)) {
        Write-Warning ("Lokal fehlt {0}. Mit 'cp .dev.vars.example .dev.vars' anlegen; ohne ACCOUNT_SESSION_SIGNING_SECRET antwortet der Login mit 503 config_invalid." -f $devVarsPath)
    }
    else {
        $localChecks = @(
            @{ Binding = 'ACCOUNT_SESSION_SIGNING_SECRET'; Required = $true },
            @{ Binding = 'ACCOUNT_FRONTEND_API_KEY'; Required = $false }
        )

        foreach ($check in $localChecks) {
            $pattern = '^[ \t]*' + $check.Binding + '[ \t]*='

            if (Select-String -LiteralPath $devVarsPath -Pattern $pattern -Quiet) {
                Write-Detail ("Secret: {0} aus .dev.vars" -f $check.Binding)
                continue
            }

            if ($check.Required) {
                throw ("In {0} fehlt {1}. Der Schluessel muss dem umgebungsunabhaengigen Binding-Namen entsprechen (Vorlage: .dev.vars.example)." -f $devVarsPath, $check.Binding)
            }

            Write-Warning ("{0} fehlt in {1}: /token und /session/verify antworten lokal mit 503 api_key_disabled." -f $check.Binding, $devVarsPath)
        }
    }
}
else {
    $expectedSecretSuffix = if ($Target -eq 'staging') { '_S01' } else { '_P01' }

    $secretChecks = @(
        @{ Binding = 'ACCOUNT_SESSION_SIGNING_SECRET'; Required = $true },
        @{ Binding = 'ACCOUNT_EMAIL_ACCOUNT_PWD'; Required = $false },
        @{ Binding = 'ACCOUNT_FRONTEND_API_KEY'; Required = $false }
    )

    foreach ($check in $secretChecks) {
        $entry = $config.Secrets | Where-Object { $_.Binding -eq $check.Binding } | Select-Object -First 1

        if ($null -eq $entry) {
            if ($check.Required) {
                throw ("In {0} fehlt das Secrets-Store-Binding {1} fuer [env.{2}]." -f $wranglerPath, $check.Binding, $Target)
            }

            Write-Warning ("Binding {0} fehlt fuer {1}: betroffene Pfade antworten eingeschraenkt (log-Fallback bzw. 503 api_key_disabled)." -f $check.Binding, $Target)
            continue
        }

        if (-not $entry.SecretName.EndsWith($expectedSecretSuffix)) {
            throw ("Binding {0} muss in {1} auf ein Secret mit Suffix {2} zeigen (aktuell: {3})." -f $check.Binding, $Target, $expectedSecretSuffix, $entry.SecretName)
        }

        Write-Detail ("Secret: {0} -> {1}" -f $entry.Binding, $entry.SecretName)
    }
}

Write-Ok ("Worker: {0}" -f $config.WorkerName)

foreach ($database in $config.Databases) {
    Write-Detail ("D1: {0} -> {1}" -f $database.Binding, $database.DatabaseName)
}

# -------------------------------------------------------------- Qualitaetsgates

if (-not $SkipTests) {
    Write-Step 'Qualitaetsgates (Typpruefung und Tests)'
    Invoke-Npx -Arguments @('tsc', '--noEmit') -FailureMessage 'Die Typpruefung ist fehlgeschlagen.'
    Invoke-Npx -Arguments @('vitest', 'run') -FailureMessage 'Die Tests sind fehlgeschlagen.'
    Write-Ok 'Typpruefung und Tests sind gruen.'
}

# ---------------------------------------------------------------- Schema anwenden

if (-not $SkipSchema) {
    Write-Step 'Schema anwenden (database/main.sql, idempotent)'

    $scope = if ($Target -eq 'local') { '--local' } else { '--remote' }

    foreach ($database in $config.Databases) {
        $arguments = @(
            'wrangler', 'd1', 'execute', $database.DatabaseName, $scope,
            '--file', 'database/main.sql', '--env', $Target
        )

        if (-not $PSCmdlet.ShouldProcess(('{0} ({1})' -f $database.DatabaseName, $Target), 'Schema anwenden')) {
            continue
        }

        Invoke-Npx -Arguments $arguments -FailureMessage ("Schema auf {0} fehlgeschlagen." -f $database.DatabaseName)
        Write-Ok ("Schema auf {0} angewendet." -f $database.DatabaseName)
    }
}

# --------------------------------------------------------------------- Deployment

Write-Step 'Deployment'

if ($Target -eq 'local') {
    Write-Ok 'Lokal gibt es keinen Upload; die Miniflare-Datenbanken sind aktuell.'
    Write-Host '    Start: npm run dev --workspace=@myqr24/account-app   (oder dieses Skript mit -Run)' -ForegroundColor Yellow

    if ($Run) {
        Invoke-Npx -Arguments @('wrangler', 'dev', '--env', 'local') -FailureMessage 'wrangler dev wurde beendet.'
    }
}
else {
    $deployArguments = @('wrangler', 'deploy', '--env', $Target)

    if ($DryRun) {
        $deployArguments += '--dry-run'
    }

    if ($PSCmdlet.ShouldProcess($config.WorkerName, "Deploy nach $Target")) {
        Invoke-Npx -Arguments $deployArguments -FailureMessage 'Das Deployment ist fehlgeschlagen.'
        Write-Ok ("{0} nach {1} deployt." -f $config.WorkerName, $Target)
    }
}

# --------------------------------------------------------------------- Smoke-Test

if ($Target -ne 'local' -and -not $DryRun) {
    Write-Step 'Smoke-Test /api/v1/regions'

    $baseUrl = ([string]$config.Vars['PUBLIC_BASE_URL']).TrimEnd('/')
    $uri = "$baseUrl/api/v1/regions"

    # Eine neu ausgerollte Worker-Route ist nicht sofort aktiv: direkt nach dem Upload
    # beantwortet die Edge die Anfrage noch aus dem vorherigen Ziel (in dieser Zone der
    # Wildcard-Origin) und liefert 404. Deshalb mit Wiederholung pruefen.
    $maxAttempts = 6
    $delaySeconds = 10
    $response = $null
    $lastError = ''

    for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
        try {
            $response = Invoke-RestMethod -Uri $uri -Method Get -TimeoutSec 20
            break
        }
        catch {
            $lastError = $_.Exception.Message

            if ($attempt -lt $maxAttempts) {
                Write-Detail ("Versuch {0}/{1} fehlgeschlagen ({2}) - neue Routen brauchen meist ~30 s." -f $attempt, $maxAttempts, $lastError)
                Start-Sleep -Seconds $delaySeconds
            }
        }
    }

    if ($null -eq $response) {
        throw ("Smoke-Test fehlgeschlagen: {0} - {1} (nach {2} Versuchen)" -f $uri, $lastError, $maxAttempts)
    }

    if (-not ($response.PSObject.Properties.Name -contains 'workerRegion')) {
        throw "Die Antwort von $uri enthält kein Feld 'workerRegion'."
    }

    Write-Ok ("{0} -> workerRegion={1}, Regionen={2}" -f $uri, $response.workerRegion, ($response.regions.code -join ', '))
}

Write-Step 'Fertig'
Write-Ok ("Ziel: {0}, Worker: {1}" -f $Target, $config.WorkerName)
