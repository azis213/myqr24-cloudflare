[CmdletBinding()]
param(
    [switch]$DryRun,

    [switch]$AllowConfigOverride
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$edgeRouterPath = Join-Path $repositoryRoot 'apps\edge-router'
$codecConfigPath = Join-Path $edgeRouterPath 'wrangler.codec.toml'
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'
$expectedWorkerName = 'myqr24-tag-codec-staging'
$expectedCustomDomain = 'internal.s.myqr24.com'
$expectedCodecRoute = 'internal.s.myqr24.com/api/v1/codec/*'

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Deployment-Modul fehlt: $modulePath"
}
. $modulePath

if (-not (Test-Path -LiteralPath $codecConfigPath -PathType Leaf)) {
    throw "Die Codec-Worker-Konfiguration fehlt: $codecConfigPath"
}

$codecConfig = Get-Content -LiteralPath $codecConfigPath -Raw
if ($codecConfig -notmatch '(?m)^\[env\.staging\]\s*$' -or
    $codecConfig -notmatch '(?m)^name\s*=\s*"myqr24-tag-codec-staging"\s*$' -or
    $codecConfig -notmatch '(?m)pattern\s*=\s*"internal\.s\.myqr24\.com"\s*,\s*zone_name\s*=\s*"myqr24\.com"\s*,\s*custom_domain\s*=\s*true\s*,\s*enabled\s*=\s*true\s*,\s*previews_enabled\s*=\s*true' -or
    $codecConfig -notmatch '(?m)pattern\s*=\s*"internal\.s\.myqr24\.com/api/v1/codec/\*"\s*,\s*zone_name\s*=\s*"myqr24\.com"' -or
    $codecConfig -notmatch '(?ms)\[env\.staging\.observability\.logs\]\s*enabled\s*=\s*true' -or
    $codecConfig -notmatch '(?ms)\[env\.staging\.observability\.issues\]\s*enabled\s*=\s*true') {
    throw 'Die Codec-Wrangler-Konfiguration entspricht nicht den verifizierten Remote-Routen und Observability-Einstellungen.'
}

foreach ($requiredBinding in 'FEISTEL_SECRET', 'TAG_CODEC_API_KEY') {
    if ($codecConfig -notmatch ('(?m)^binding\s*=\s*"' + [regex]::Escape($requiredBinding) + '"\s*$')) {
        throw "Die Codec-Staging-Konfiguration bindet kein Secrets-Store-Secret auf $requiredBinding."
    }
}

$npxExecutable = Get-StagingNpxExecutable

$codecHost = $expectedCustomDomain
try {
    $hostRecords = Resolve-DnsName -Name $codecHost -Type A -ErrorAction Stop |
        Where-Object Type -eq 'A'
}
catch {
    throw "Der proxied DNS-Record für $codecHost fehlt oder ist nicht auflösbar. Lege ihn in der Cloudflare-Zone an, bevor du deployest."
}

if (-not $hostRecords) {
    throw "Für $codecHost wurde kein A-Record gefunden. Lege einen proxied DNS-Record in Cloudflare an, bevor du deployest."
}

Write-Host ''
Write-Host 'Staging-Codec-Worker wird gebaut und nach Cloudflare deployt ...' -ForegroundColor Cyan
Write-Host "Worker: $expectedWorkerName" -ForegroundColor Green
Write-Host "Custom Domain: https://$codecHost (enabled; previews enabled)" -ForegroundColor Green
Write-Host "Codec route: https://$expectedCodecRoute" -ForegroundColor Green
Write-Host 'Secrets werden ausschließlich geprüft, nie geschrieben oder rotiert.' -ForegroundColor Yellow
Write-Host 'Gebunden werden die Secrets-Store-Einträge FEISTEL_SECRET_S01 und TAG_CODEC_API_KEY_S01 (open beta).' -ForegroundColor Yellow
Write-Host ''

Invoke-StagingWorkerDeploy -NpxExecutable $npxExecutable `
    -WorkingDirectory $edgeRouterPath `
    -ConfigPath 'wrangler.codec.toml' `
    -WorkerName $expectedWorkerName `
    -StoreBound `
    -DryRun:$DryRun `
    -AllowConfigOverride:$AllowConfigOverride

