[CmdletBinding()]
param(
    [switch]$DryRun,

    [switch]$AllowConfigOverride
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$edgeRouterPath = Join-Path $repositoryRoot 'apps\edge-router'
$configPath = 'wrangler.toml'
$configFullPath = Join-Path $edgeRouterPath $configPath
$modulePath = Join-Path $PSScriptRoot 'staging-deployment.ps1'
$expectedWorkerName = 'myqr24-edge-routing-staging'
$expectedKvNamespaceId = 'e05d3c9ead4b40b389e0e63db098e87a'
$stagingHost = 's.myqr24.com'

if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Das gemeinsame Staging-Deployment-Modul fehlt: $modulePath"
}
. $modulePath

if (-not (Test-Path -LiteralPath $configFullPath -PathType Leaf)) {
    throw "Die Edge-Router-Konfiguration fehlt: $configFullPath"
}

$config = Get-Content -LiteralPath $configFullPath -Raw
if ($config -notmatch '(?m)^\[env\.staging\]\s*$' -or
    $config -notmatch '(?m)^name\s*=\s*"myqr24-edge-routing-staging"\s*$') {
    throw 'Die Wrangler-Konfiguration entspricht nicht dem erwarteten Edge-Router-Staging-Worker.'
}
if ($config -notmatch [regex]::Escape($expectedKvNamespaceId)) {
    throw "Die Staging-Konfiguration bindet nicht den erwarteten KV-Namespace $expectedKvNamespaceId."
}
if ($config -notmatch '(?m)^RANGE_CHECK\s*=\s*"(?:enforce|tolerant|off)"\s*$') {
    throw 'RANGE_CHECK fehlt in [env.staging.vars] oder enthält keinen der dokumentierten Werte (enforce, tolerant, off).'
}

foreach ($requiredBinding in 'FEISTEL_SECRET', 'REDIRECT_SIGNING_SECRET', 'APP_BOOTSTRAP_SECRET') {
    if ($config -notmatch ('(?m)^binding\s*=\s*"' + [regex]::Escape($requiredBinding) + '"\s*$')) {
        throw "Die Staging-Konfiguration bindet kein Secrets-Store-Secret auf $requiredBinding."
    }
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

$npxExecutable = Get-StagingNpxExecutable
Assert-StagingWranglerLogin -NpxExecutable $npxExecutable -WorkingDirectory $edgeRouterPath

Write-Host ''
Write-Host 'Edge-Router-Staging-Worker wird geprüft und deployt ...' -ForegroundColor Cyan
Write-Host "Worker: $expectedWorkerName" -ForegroundColor Green
Write-Host "Konfiguration: apps/edge-router/$configPath · Environment: staging" -ForegroundColor Green
Write-Host "Scan-Hosts: https://$stagingHost/t/*, https://$stagingHost/t1/*" -ForegroundColor Green
Write-Host 'RANGE_CHECK (Deploy-Zeit-Variable) wird aus [env.staging.vars] übernommen.' -ForegroundColor Green
Write-Host 'Secrets werden ausschließlich geprüft, nie geschrieben oder rotiert.' -ForegroundColor Yellow
Write-Host 'Gebunden werden die Secrets-Store-Einträge FEISTEL_SECRET_S01, REDIRECT_SIGNING_SECRET_S01 und APP_BOOTSTRAP_SECRET_S01 (open beta).' -ForegroundColor Yellow
Write-Host 'Der Preflight prüft, dass jeder deklarierte Store-Eintrag im Konto existiert; APP_BOOTSTRAP_SECRET bleibt im Betrieb optional.' -ForegroundColor Yellow
Write-Host 'Die D1-Bindung TAG_ROUTING bleibt Aufgabe des separaten D1-Gates und ist hier nicht aktiv.' -ForegroundColor Yellow
Write-Host ''

Invoke-StagingWorkerDeploy -NpxExecutable $npxExecutable `
    -WorkingDirectory $edgeRouterPath `
    -ConfigPath $configPath `
    -WorkerName $expectedWorkerName `
    -StoreBound `
    -DryRun:$DryRun `
    -AllowConfigOverride:$AllowConfigOverride

Write-Host ''
Write-Host 'Beleg nach dem Deployment: https://s.myqr24.com/ muss 302 auf https://www.myqr24.com/ antworten.' -ForegroundColor Cyan
