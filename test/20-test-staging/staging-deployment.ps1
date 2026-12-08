#requires -Version 7.0
<#
.SYNOPSIS
Gemeinsame Helfer für getrennte Staging-Deployments.

.DESCRIPTION
Staging-Deployments und Secret-Provisionierung sind bewusst getrennt:

* `deploy-*-staging.ps1` deployen ausschließlich Worker-Code. Sie prüfen
  lesend, dass die benötigten Secrets unter ihrem versionierten Namen existieren,
  und schreiben oder rotieren niemals Secrets. Unversionierte Legacy-Namen werden
  vom Code nicht mehr gelesen; der Preflight bricht dann mit einem
  Umbenennungshinweis ab, bevor etwas deployt wird.
* `import-tag-app-staging-secrets.ps1` ist der einzige Weg, um TAG-App-Secrets
  aus `apps/tag-app/.dev.vars` zu aktualisieren, und wird nie implizit
  aufgerufen.

Damit bleibt ein Deployment reproduzierbar: derselbe Code, dieselben Secrets,
kein versehentlicher Schlüsselwechsel.
#>

function Get-StagingNpxExecutable {
    [CmdletBinding()]
    param()

    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'npm wurde nicht gefunden. Bitte Node.js installieren und sicherstellen, dass npm in PATH verfügbar ist.'
    }

    $npxExecutable = Get-Command npx.cmd -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty Source

    if (-not $npxExecutable) {
        throw 'Die echte npx.cmd-Anwendung wurde nicht gefunden.'
    }

    return $npxExecutable
}

function Assert-StagingWranglerLogin {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$NpxExecutable,

        [Parameter(Mandatory)]
        [string]$WorkingDirectory
    )

    Push-Location $WorkingDirectory
    try {
        & $NpxExecutable wrangler whoami | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "Wrangler-Anmeldung konnte nicht geprüft werden (Exit-Code $LASTEXITCODE)."
        }
    }
    finally {
        Pop-Location
    }
}

function Get-StagingSecretName {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$NpxExecutable,

        [Parameter(Mandatory)]
        [string]$WorkingDirectory,

        [Parameter(Mandatory)]
        [string]$ConfigPath
    )

    Push-Location $WorkingDirectory
    try {
        $raw = & $NpxExecutable wrangler secret list --config $ConfigPath --env staging --format json 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Die Staging-Secrets von '$ConfigPath' konnten nicht gelesen werden (Exit-Code $LASTEXITCODE). Existiert der Worker bereits?"
        }

        $entries = ($raw -join "`n") | ConvertFrom-Json
        return @($entries | ForEach-Object { [string]$_.name })
    }
    finally {
        Pop-Location
    }
}

function Test-StagingSecretRequirement {
    <#
    .SYNOPSIS
    Prüft lesend, dass jeder Secret-Slot unter seinem versionierten Namen
    existiert. Es wird nichts geschrieben und nichts rotiert.

    .DESCRIPTION
    Der Worker liest ausschließlich versionierte Secret-Namen (`*_S01`).
    Unversionierte Legacy-Namen werden ignoriert, auch wenn ein Wert vorhanden
    ist. Der Preflight bricht deshalb ab, bevor deployt wird, und nennt den
    Legacy-Namen als Hinweis, damit die Umbenennung ohne Wertwechsel erfolgen
    kann.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [string[]]$Available,

        [Parameter(Mandatory)]
        [System.Collections.IDictionary]$Groups
    )

    $missing = [System.Collections.Generic.List[string]]::new()
    $resolved = [ordered]@{}

    foreach ($groupName in ($Groups.Keys | Sort-Object)) {
        $candidates = @($Groups[$groupName] | ForEach-Object { [string]$_ })

        if ($candidates.Count -ne 1) {
            throw ("Die Secret-Gruppe '{0}' nennt {1} Namen ({2}). Der Worker liest genau einen versionierten Namen je Slot; Legacy-Fallbacks sind nicht mehr zulässig." -f $groupName, $candidates.Count, ($candidates -join ', '))
        }

        $requiredName = $candidates[0]

        if ($Available -contains $requiredName) {
            $resolved[$groupName] = $requiredName
            continue
        }

        $legacyBase = $requiredName -replace '_S\d{2,}$', ''
        $hint = ''
        if ($legacyBase -ne $requiredName -and $Available -contains $legacyBase) {
            $hint = (" Nur der unversionierte Name '{0}' ist gesetzt; er wird vom Code nicht mehr gelesen." -f $legacyBase)
        }

        $missing.Add(('{0} ({1}).{2}' -f $groupName, $requiredName, $hint))
    }

    if ($missing.Count -gt 0) {
        throw ("Fehlende versionierte Staging-Secrets: {0} Es wurde nichts deployt und nichts geschrieben. Benenne das Secret um, ohne den Wert zu wechseln: npx wrangler secret put <VERSIONIERTER_NAME> --env staging, danach npx wrangler secret delete <ALTER_NAME> --env staging." -f ($missing -join ' '))
    }

    return $resolved
}

function Write-StagingSecretInventory {
    <#
    .SYNOPSIS
    Zeigt je Secret-Slot den tatsächlich gelesenen Namen an und weist auf
    unversionierte Restbestände hin. Reine Ausgabe, kein Schreibzugriff.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [string[]]$Available,

        [Parameter(Mandatory)]
        [System.Collections.IDictionary]$Resolved
    )

    Write-Host 'Secrets: ausschließlich geprüft (lesend), keine Rotation und kein Upload.' -ForegroundColor Yellow
    Write-Host 'Vom Worker gelesene Secret-Namen:' -ForegroundColor Yellow
    foreach ($groupName in $Resolved.Keys) {
        Write-Host ("  {0}: {1}" -f $groupName, $Resolved[$groupName]) -ForegroundColor Green
    }

    $unversioned = @($Available | Where-Object { $_ -notmatch '_S\d{2,}$' })
    if ($unversioned.Count -gt 0) {
        Write-Warning ("Unversionierte Secret-Namen ohne Versionskennung liegen ungenutzt im Worker: {0}. Der Code liest sie nicht; sie können umbenannt oder gelöscht werden." -f ($unversioned -join ', '))
    }
}

function Invoke-StagingWorkerDeploy {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$NpxExecutable,

        [Parameter(Mandatory)]
        [string]$WorkingDirectory,

        [Parameter(Mandatory)]
        [string]$ConfigPath,

        [Parameter(Mandatory)]
        [string]$WorkerName,

        [Parameter(Mandatory)]
        [System.Collections.IDictionary]$SecretGroups,

        [switch]$DryRun
    )

    $available = Get-StagingSecretName -NpxExecutable $NpxExecutable -WorkingDirectory $WorkingDirectory -ConfigPath $ConfigPath
    $resolvedSecrets = Test-StagingSecretRequirement -Available $available -Groups $SecretGroups
    Write-StagingSecretInventory -Available $available -Resolved $resolvedSecrets

    Push-Location $WorkingDirectory
    try {
        & $NpxExecutable wrangler deploy --dry-run --config $ConfigPath --env staging --strict
        if ($LASTEXITCODE -ne 0) {
            throw "Der Staging-Dry-Run für '$WorkerName' ist fehlgeschlagen (Exit-Code $LASTEXITCODE)."
        }

        if ($DryRun) {
            Write-Host 'Dry-Run abgeschlossen; es wurde nichts deployt.' -ForegroundColor Cyan
            return
        }

        & $NpxExecutable wrangler deploy --config $ConfigPath --env staging --strict
        if ($LASTEXITCODE -ne 0) {
            throw "'$WorkerName' konnte nicht nach Staging deployt werden (Exit-Code $LASTEXITCODE)."
        }
    }
    finally {
        Pop-Location
    }

    Write-Host ("{0} erfolgreich nach Staging deployt." -f $WorkerName) -ForegroundColor Green
}
