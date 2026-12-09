[CmdletBinding()]
param(
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$tagAppPath = Join-Path $repositoryRoot 'apps\tag-app'
$workerConfigPath = Join-Path $tagAppPath 'wrangler.app-api.toml'
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'
$expectedWorkerName = 'myqr24-tag-app-api-staging'
$stagingHost = 'internal.s.myqr24.com'

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Deployment-Modul fehlt: $modulePath"
}
. $modulePath

$npxExecutable = Get-StagingNpxExecutable

if (-not (Test-Path -LiteralPath $workerConfigPath -PathType Leaf)) {
    throw "Die TAG-App-API-Worker-Konfiguration fehlt: $workerConfigPath"
}

$workerConfig = Get-Content -LiteralPath $workerConfigPath -Raw
if ($workerConfig -notmatch '(?m)^\[env\.staging\]\s*$' -or
    $workerConfig -notmatch '(?m)^routes\s*=\s*\[\{\s*pattern\s*=\s*"internal\.s\.myqr24\.com/api/\*"\s*,\s*zone_name\s*=\s*"myqr24\.com"\s*\}\s*\]?\s*$' -or
    $workerConfig -notmatch '(?m)^name\s*=\s*"myqr24-tag-app-api-staging"\s*$' -or
    $workerConfig -notmatch '(?m)^TAG_TEST_ADMIN_ENVIRONMENT\s*=\s*"staging"\s*$') {
    throw 'Die Wrangler-Konfiguration entspricht nicht dem erwarteten TAG-App-Staging-Worker und Environment-Gate.'
}

try {
    $hostRecords = Resolve-DnsName -Name $stagingHost -Type A -ErrorAction Stop |
        Where-Object Type -eq 'A'
}
catch {
    throw "Der proxied DNS-Record für $stagingHost fehlt oder ist nicht auflösbar. Lege ihn in der Cloudflare-Zone an, bevor du deployest."
}
if (-not $hostRecords) {
    throw "Für $stagingHost wurde kein A-Record gefunden. Lege einen proxied DNS-Record in Cloudflare an, bevor du deployest."
}

Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $tagAppPath

Write-Host ''
Write-Host 'TAG-App-API-Staging-Worker wird geprüft und deployt ...' -ForegroundColor Cyan
Write-Host "Worker: $expectedWorkerName" -ForegroundColor Green
Write-Host 'Konfiguration: apps/tag-app/wrangler.app-api.toml · Environment: staging' -ForegroundColor Green
Write-Host "Route: https://$stagingHost/api/* (Codec behält seine spezifischere Route)" -ForegroundColor Green
Write-Host 'Secrets werden ausschließlich geprüft, nie geschrieben oder rotiert.' -ForegroundColor Yellow
Write-Host 'Secret-Uploads laufen separat über import-tag-app-staging-secrets.ps1 -Target AppApi.' -ForegroundColor Yellow
Write-Host 'Es wird kein Pages-Projekt und keine D1-Migration geändert.' -ForegroundColor Yellow
Write-Host ''

Invoke-StagingWorkerDeploy -NpxExecutable $npxExecutable `
    -WorkingDirectory $tagAppPath `
    -ConfigPath 'wrangler.app-api.toml' `
    -WorkerName $expectedWorkerName `
    -SecretGroups ([ordered]@{
        bootstrap      = @('APP_BOOTSTRAP_SECRET_S01')
        pinPepper      = @('APP_PIN_PEPPER_S01')
        mediaSignerKey = @('APP_MEDIA_SIGNER_KEY_S01')
        publishKey     = @('APP_CONTENT_PUBLISH_KEY_S01')
        contentApiKey  = @('TAG_CONTENT_API_KEY_S01')
        testAdminKey   = @('TAG_TEST_ADMIN_KEY_S01')
    }) `
    -DryRun:$DryRun

Write-Host ''
Write-Host 'Staging-Worker erfolgreich deployt; die Staging-Secrets wurden nicht verändert.' -ForegroundColor Yellow
