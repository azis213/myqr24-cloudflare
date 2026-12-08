#requires -Version 7.0
<#
.SYNOPSIS
Gemeinsame Helfer für getrennte Staging-Deployments.

.DESCRIPTION
Staging-Deployments und Secret-Provisionierung sind bewusst getrennt:

* `deploy-*-staging.ps1` deployen ausschließlich Worker-Code. Sie prüfen
  lesend, dass die benötigten Secrets vorhanden sind, und schreiben oder rotieren
  niemals Secrets. Zwei Quellen sind zulässig: klassische Worker-Secrets
  (`wrangler secret list`, TAG-App-Worker) und Secrets-Store-Bindings
  (`[[env.staging.secrets_store_secrets]]`, Edge-Router und Codec). Bei
  Store-Bindings prüft der Preflight zusätzlich, dass jeder deklarierte
  `secret_name` im Store existiert; ein fehlender Eintrag bricht ab, bevor etwas
  deployt wird.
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

function Get-StagingStoreBinding {
    <#
    .SYNOPSIS
    Liest die Secrets-Store-Bindings aus `[[env.staging.secrets_store_secrets]]`.
    Reine Konfigurationsprüfung: kein Secret-Wert, kein Schreibzugriff.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$ConfigPath
    )

    if (-not (Test-Path -LiteralPath $ConfigPath -PathType Leaf)) {
        throw "Die Wrangler-Konfiguration fehlt: $ConfigPath"
    }

    $bindings = [System.Collections.Generic.List[object]]::new()
    $current = $null
    $inBlock = $false

    foreach ($line in (Get-Content -LiteralPath $ConfigPath)) {
        $trimmed = $line.Trim()

        if ($trimmed -eq '[[env.staging.secrets_store_secrets]]') {
            if ($null -ne $current) { $bindings.Add($current) }
            $current = [ordered]@{ binding = ''; store_id = ''; secret_name = '' }
            $inBlock = $true
            continue
        }

        if (-not $inBlock) { continue }

        if ($trimmed -match '^\[') {
            if ($null -ne $current) { $bindings.Add($current) }
            $current = $null
            $inBlock = $false
            continue
        }

        if ($trimmed -match '^(binding|store_id|secret_name)\s*=\s*"([^"]*)"\s*$') {
            $current[$matches[1]] = $matches[2]
        }
    }

    if ($null -ne $current) { $bindings.Add($current) }

    if ($bindings.Count -eq 0) {
        throw "Die Konfiguration '$ConfigPath' deklariert keine [[env.staging.secrets_store_secrets]]-Bindings."
    }

    foreach ($entry in $bindings) {
        foreach ($key in 'binding', 'store_id', 'secret_name') {
            if ([string]::IsNullOrWhiteSpace([string]$entry[$key])) {
                throw ("Ein Secrets-Store-Binding in '{0}' hat kein '{1}'." -f $ConfigPath, $key)
            }
        }
    }

    return $bindings
}

function Get-StagingStoreSecretName {
    <#
    .SYNOPSIS
    Liest lesend die im Store vorhandenen Secret-Namen. Werte werden nie gelesen
    und nie ausgegeben.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [string]$NpxExecutable,

        [Parameter(Mandatory)]
        [string]$WorkingDirectory,

        [Parameter(Mandatory)]
        [string[]]$StoreIds
    )

    $names = [System.Collections.Generic.List[string]]::new()

    Push-Location $WorkingDirectory
    try {
        foreach ($storeId in $StoreIds) {
            $raw = & $NpxExecutable wrangler secrets-store secret list $storeId --remote --per-page 50 2>&1
            if ($LASTEXITCODE -ne 0) {
                throw "Der Secrets Store '$storeId' konnte nicht gelesen werden (Exit-Code $LASTEXITCODE). Existiert der Store im Konto?"
            }

            foreach ($line in (($raw -join "`n") -split "`n")) {
                if ($line -match 'Listing secrets' -or $line -notmatch '([0-9a-f]{32})') { continue }

                $secretId = $matches[1]
                $prefix = $line.Substring(0, $line.IndexOf($secretId))
                $candidate = ($prefix -replace '[^A-Za-z0-9_]', ' ').Trim()

                if ($candidate -match '^[A-Za-z][A-Za-z0-9_]*$') {
                    $names.Add($candidate)
                }
            }
        }
    }
    finally {
        Pop-Location
    }

    return @($names | Sort-Object -Unique)
}

function Assert-StagingStoreBinding {
    <#
    .SYNOPSIS
    Prüft lesend, dass jeder deklarierte Store-Eintrag im Konto existiert.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [object[]]$Bindings,

        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [string[]]$Available
    )

    $missing = [System.Collections.Generic.List[string]]::new()

    foreach ($entry in $Bindings) {
        if ($Available -notcontains [string]$entry.secret_name) {
            $missing.Add(('{0} -> {1} (Store {2})' -f $entry.binding, $entry.secret_name, $entry.store_id))
        }
    }

    if ($missing.Count -gt 0) {
        throw ("Fehlende Secrets-Store-Einträge: {0} Es wurde nichts deployt und nichts geschrieben. Lege den Eintrag an: npx wrangler secrets-store secret create <store-id> --name <NAME> --scopes workers --remote" -f ($missing -join ' '))
    }
}

function Write-StagingStoreInventory {
    <#
    .SYNOPSIS
    Zeigt je Binding den gebundenen Store-Eintrag. Reine Ausgabe, kein Schreibzugriff.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [object[]]$Bindings
    )

    Write-Host 'Secrets: Secrets-Store-Bindings geprüft (lesend), keine Rotation und kein Upload.' -ForegroundColor Yellow
    Write-Host 'Vom Worker gebundene Store-Einträge:' -ForegroundColor Yellow
    foreach ($entry in $Bindings) {
        Write-Host ("  {0} -> {1}/{2}" -f $entry.binding, $entry.store_id, $entry.secret_name) -ForegroundColor Green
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

        [System.Collections.IDictionary]$SecretGroups,

        [switch]$StoreBound,

        [switch]$DryRun,

        [switch]$AllowConfigOverride
    )

    if ($StoreBound) {
        $bindings = Get-StagingStoreBinding -ConfigPath (Join-Path $WorkingDirectory $ConfigPath)
        $storeIds = @($bindings | ForEach-Object { [string]$_.store_id } | Sort-Object -Unique)
        $available = Get-StagingStoreSecretName -NpxExecutable $NpxExecutable -WorkingDirectory $WorkingDirectory -StoreIds $storeIds
        Assert-StagingStoreBinding -Bindings $bindings -Available $available
        Write-StagingStoreInventory -Bindings $bindings
    }
    else {
        if ($null -eq $SecretGroups) {
            throw "'$WorkerName' erwartet -SecretGroups oder -StoreBound."
        }

        $available = Get-StagingSecretName -NpxExecutable $NpxExecutable -WorkingDirectory $WorkingDirectory -ConfigPath $ConfigPath
        $resolvedSecrets = Test-StagingSecretRequirement -Available $available -Groups $SecretGroups
        Write-StagingSecretInventory -Available $available -Resolved $resolvedSecrets
    }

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

        if ($AllowConfigOverride) {
            Write-Warning 'Der Konflikt-Check (--strict) ist für dieses Deployment bewusst abgeschaltet: Diese Wrangler-Konfiguration ändert Bindings absichtlich. Prüfe die Diff-Ausgabe oben, bevor du weitermachst.'
            & $NpxExecutable wrangler deploy --config $ConfigPath --env staging
        }
        else {
            & $NpxExecutable wrangler deploy --config $ConfigPath --env staging --strict
        }
        if ($LASTEXITCODE -ne 0) {
            throw "'$WorkerName' konnte nicht nach Staging deployt werden (Exit-Code $LASTEXITCODE)."
        }
    }
    finally {
        Pop-Location
    }

    Write-Host ("{0} erfolgreich nach Staging deployt." -f $WorkerName) -ForegroundColor Green
}
