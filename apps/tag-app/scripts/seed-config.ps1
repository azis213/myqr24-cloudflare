# Lädt die Tarif-Konfiguration in den KV-Namespace TAG_CONFIG (Staging).
#
# KV ist die einzige Quelle für Preise, Laufzeiten und Grenzen (ADR-003). Die
# drei Dokumente liegen unter `config/` und werden hier veröffentlicht:
#   price-tiers, feature-config, addons
#
# Aufruf:
#   pwsh -NoProfile -File apps/tag-app/scripts/seed-config.ps1 -Target staging
#   pwsh -NoProfile -File apps/tag-app/scripts/seed-config.ps1 -Target staging -DryRun
param(
    [ValidateSet("staging", "local")]
    [string]$Target = "staging",
    [string]$NamespaceId = "e05d3c9ead4b40b389e0e63db098e87a",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$configDir = Join-Path $PSScriptRoot "..\config"
$documents = @("price-tiers", "feature-config", "addons")

foreach ($document in $documents) {
    $file = Join-Path $configDir "$document.json"
    if (-not (Test-Path -LiteralPath $file)) {
        throw "Konfigurationsdatei fehlt: $file"
    }

    # JSON vor dem Upload prüfen: ein kaputtes Dokument würde die API auf
    # `503 config_invalid` schalten.
    $null = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json

    if ($DryRun) {
        Write-Host "[dry-run] wrangler kv key put $document --namespace-id $NamespaceId --path $file --remote"
        continue
    }

    $arguments = @(
        "wrangler", "kv", "key", "put", $document,
        "--namespace-id", $NamespaceId,
        "--path", $file
    )
    if ($Target -eq "staging") {
        # `caches.default` im Worker wird erst mit einem neuen Deploy wirksam;
        # der KV-Wert selbst ist sofort verfügbar.
        $arguments += @("--remote")
    }

    Write-Host "==> $document nach $Target"
    & npx @arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Upload von $document fehlgeschlagen (Exit $LASTEXITCODE)."
    }
}

Write-Host "==> Konfiguration geladen ($($documents -join ', '))."
Write-Host "    Prüfen: curl https://app-staging.myqr24.com/api/v1/tariffs"
