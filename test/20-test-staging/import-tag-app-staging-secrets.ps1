[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('AppApi', 'MediaSigner')]
    [string]$Target
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$tagAppPath = Join-Path $repositoryRoot 'apps\tag-app'
$devVarsPath = Join-Path $tagAppPath '.dev.vars'
$secretHelperPath = Join-Path $PSScriptRoot 'Import-TagAppStagingSecrets.ps1'

if (-not (Test-Path -LiteralPath $secretHelperPath -PathType Leaf)) {
    throw "Der sichere Staging-Secret-Import-Helper fehlt: $secretHelperPath"
}
. $secretHelperPath

# Secret-Provisionierung ist bewusst vom Deployment getrennt: Sie ist der
# einzige Weg, um Staging-Werte zu setzen oder zu rotieren, und wird niemals
# implizit von einem deploy-*-staging.ps1-Skript aufgerufen.
$targets = @{
    AppApi = @{
        ConfigPath = 'wrangler.app-api.toml'
        SecretMap  = @{
            APP_BOOTSTRAP_SECRET_S01    = 'APP_BOOTSTRAP_SECRET_S01'
            APP_PIN_PEPPER_S01          = 'APP_PIN_PEPPER_S01'
            APP_MEDIA_SIGNER_KEY_S01    = 'APP_MEDIA_SIGNER_KEY_S01'
            APP_CONTENT_PUBLISH_KEY_S01 = 'APP_CONTENT_PUBLISH_KEY_S01'
            TAG_CONTENT_API_KEY_S01     = 'TAG_CONTENT_API_KEY_S01'
            TAG_TEST_ADMIN_KEY_S01      = 'APP_LOCAL_SEED_KEY'
        }
    }
    MediaSigner = @{
        ConfigPath = 'wrangler.media-signer.toml'
        SecretMap  = @{
            APP_MEDIA_SIGNER_KEY_S01 = 'APP_MEDIA_SIGNER_KEY_S01'
        }
    }
}

$selection = $targets[$Target]

Write-Host ''
Write-Host 'Staging-Secrets werden aus apps/tag-app/.dev.vars aktualisiert (Werte bleiben verborgen).' -ForegroundColor Yellow
Write-Host "Ziel-Worker-Konfiguration: apps/tag-app/$($selection.ConfigPath)" -ForegroundColor Yellow
Write-Host 'Dieser Schritt rotiert Secrets. Er ist bewusst kein Bestandteil eines Deployments.' -ForegroundColor Yellow
Write-Host ''

Push-Location $tagAppPath
try {
    Import-TagAppStagingSecrets -DevVarsPath $devVarsPath -ConfigPath $selection.ConfigPath -SecretMap $selection.SecretMap
}
finally {
    Pop-Location
}

Write-Host ''
Write-Host 'Secret-Provisionierung abgeschlossen. Ein Deployment ist dafür nicht erforderlich.' -ForegroundColor Green
