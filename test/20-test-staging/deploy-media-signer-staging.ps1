[CmdletBinding()]
param(
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$tagAppPath = Join-Path $repositoryRoot 'apps\tag-app'
$workerConfigPath = Join-Path $tagAppPath 'wrangler.media-signer.toml'
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'
$expectedWorkerName = 'myqr24-media-signer-staging'

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Deployment-Modul fehlt: $modulePath"
}
. $modulePath

$npxExecutable = Get-StagingNpxExecutable

if (-not (Test-Path -LiteralPath $workerConfigPath -PathType Leaf)) {
    throw "Die Media-Signer-Worker-Konfiguration fehlt: $workerConfigPath"
}

$workerConfig = Get-Content -LiteralPath $workerConfigPath -Raw
if ($workerConfig -notmatch '(?m)^\[env\.staging\]\s*$' -or
    $workerConfig -notmatch '(?m)^name\s*=\s*"myqr24-media-signer-staging"\s*$') {
    throw 'Die Wrangler-Konfiguration entspricht nicht dem erwarteten Media-Signer-Staging-Worker.'
}
if ($workerConfig -match '(?m)^\s*routes\s*=') {
    throw 'Der Media-Signer darf keine öffentliche Route erhalten; Zugriff erfolgt ausschließlich über das Service Binding.'
}

Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $tagAppPath

Write-Host ''
Write-Host 'Media-Signer-Staging-Worker wird geprüft und deployt ...' -ForegroundColor Cyan
Write-Host "Worker: $expectedWorkerName" -ForegroundColor Green
Write-Host 'Konfiguration: apps/tag-app/wrangler.media-signer.toml · Environment: staging' -ForegroundColor Green
Write-Host 'Secrets werden ausschließlich geprüft, nie geschrieben oder rotiert.' -ForegroundColor Yellow
Write-Host 'Gelesen wird nur der versionierte Name APP_MEDIA_SIGNER_KEY_S01.' -ForegroundColor Yellow
Write-Host 'Secret-Uploads laufen separat über import-tag-app-staging-secrets.ps1 -Target MediaSigner.' -ForegroundColor Yellow
Write-Host 'R2-Signing-Zugangsdaten sind in dieser Worker-Konfiguration nicht vorhanden; echte R2-Signierung bleibt deaktiviert.' -ForegroundColor Yellow
Write-Host ''

Invoke-StagingWorkerDeploy -NpxExecutable $npxExecutable `
    -WorkingDirectory $tagAppPath `
    -ConfigPath 'wrangler.media-signer.toml' `
    -WorkerName $expectedWorkerName `
    -SecretGroups ([ordered]@{
        mediaSignerKey = @('APP_MEDIA_SIGNER_KEY_S01')
    }) `
    -DryRun:$DryRun

Write-Host ''
Write-Host 'Der Media-Signer-Code ist derzeit ein fail-closed Stub; das Secret aktiviert noch keine R2-Signierung.' -ForegroundColor Yellow
