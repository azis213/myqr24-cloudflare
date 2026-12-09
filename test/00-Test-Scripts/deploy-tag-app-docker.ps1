[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$KeepRedirectOnDevServer
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$testRoot = Join-Path $repositoryRoot 'test\10-test-local'
$composeFile = Join-Path $testRoot 'compose.yaml'
$environmentFile = Join-Path $testRoot '.env.local'
$helper = Join-Path $testRoot 'scripts\cloudflare-test-data.ps1'
$edgeDevVars = Join-Path $repositoryRoot 'apps\edge-router\.dev.vars'

if (-not (Test-Path -LiteralPath $environmentFile)) {
    throw "Local Docker environment is not configured. Run test\10-test-local\scripts\start-local-test.ps1 once to create and review .env.local."
}

. $helper

$values = Read-LocalEnvironment -EnvironmentFile $environmentFile
$pwaPort = 4174
if (-not [string]::IsNullOrWhiteSpace([string]$values['LOCAL_TAG_APP_PWA_PORT'])) { $pwaPort = [int]$values['LOCAL_TAG_APP_PWA_PORT'] }
$edgePort = 8786
if (-not [string]::IsNullOrWhiteSpace([string]$values['LOCAL_EDGE_ROUTER_PORT'])) { $edgePort = [int]$values['LOCAL_EDGE_ROUTER_PORT'] }
$apiPort = 8787
if (-not [string]::IsNullOrWhiteSpace([string]$values['LOCAL_TAG_APP_API_PORT'])) { $apiPort = [int]$values['LOCAL_TAG_APP_API_PORT'] }

# 1. Statisches Image bauen und starten (apps/tag-app/Dockerfile.pwa -> nginx).
$composeArguments = @(
    'compose',
    '--env-file', $environmentFile,
    '-f', $composeFile,
    '--profile', 'cloudflare',
    '--profile', 'pwa',
    'up',
    '--detach'
)
if (-not $SkipBuild) { $composeArguments += '--build' }
$composeArguments += 'tag-app-pwa'

Push-Location $repositoryRoot
try {
    & docker @composeArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose could not start the TAG-App PWA image."
    }
}
finally {
    Pop-Location
}

# 2. Scan-Einstieg auf die gebaute PWA zeigen lassen. Der Edge-Router liest
#    PAGES_URL_TEMPLATE aus .dev.vars; ein Neustart übernimmt den Wert.
if (-not $KeepRedirectOnDevServer) {
    $template = "http://localhost:$pwaPort/tag/{tagId}"
    Set-LocalDevVars -Path $edgeDevVars -Updates @{ PAGES_URL_TEMPLATE = $template }
    Push-Location $repositoryRoot
    try {
        & docker compose --env-file $environmentFile -f $composeFile --profile cloudflare restart edge-router
        if ($LASTEXITCODE -ne 0) {
            Write-Warning 'Edge Router could not be restarted; the redirect still points to the dev server.'
        }
    }
    finally {
        Pop-Location
    }
    Wait-LocalTcpPort -Port $edgePort -TimeoutSeconds 120
}

# 3. Smoke-Test: statische Auslieferung, SPA-Fallback und /api-Proxy.
$baseUrl = "http://localhost:$pwaPort"
$smokePaths = @(
    '/',
    '/tests',
    '/tag/htalck1wk3',
    '/manifest.webmanifest',
    '/service-worker.js',
    '/qr-icon-192.png',
    '/qr-icon-512.png'
)
$deadline = (Get-Date).AddMinutes(4)
$ready = $false

do {
    try {
        foreach ($path in $smokePaths) {
            $response = Invoke-WebRequest -Uri "$baseUrl$path" -UseBasicParsing -TimeoutSec 5
            if ($response.StatusCode -ne 200) {
                throw "PWA endpoint $path returned HTTP $($response.StatusCode)."
            }
        }
        $ready = $true
    }
    catch {
        Start-Sleep -Seconds 2
    }
} while (-not $ready -and (Get-Date) -lt $deadline)

if (-not $ready) {
    throw "TAG-App PWA did not become ready within four minutes. Inspect Docker logs with: docker compose --env-file `"$environmentFile`" -f `"$composeFile`" logs --follow tag-app-pwa"
}

$manifestResponse = Invoke-WebRequest -Uri "$baseUrl/manifest.webmanifest" -UseBasicParsing
$manifestJson = [System.Text.Encoding]::UTF8.GetString([byte[]]$manifestResponse.Content)
$manifest = $manifestJson | ConvertFrom-Json
foreach ($size in @('192x192', '512x512')) {
    if ($manifest.icons.sizes -notcontains $size) {
        throw "PWA manifest is missing the required $size icon."
    }
}

# Der Proxy muss die API erreichen: ohne Session antwortet sie fail-closed mit 404.
try {
    $apiResponse = Invoke-WebRequest -Uri "$baseUrl/api/v1/tags/htalck1wk3/content" -UseBasicParsing -TimeoutSec 10
    throw "The /api proxy did not stay fail-closed: HTTP $($apiResponse.StatusCode)."
}
catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    if ($status -ne 404) { throw }
}

Write-Host ''
Write-Host 'TAG-App PWA image is running in the Docker test environment.' -ForegroundColor Green
Write-Host "Preview:            $baseUrl/"
Write-Host "Scan entry (edge):  http://localhost:$edgePort/t/htalck1wk3"
Write-Host "Application API:    http://localhost:$apiPort/"
Write-Host ''
Write-Host 'Test-TAGs: htalck1wk3 (public), 7vm5m66gvt (PIN 246813), h3hv59rxds (PIN 135791), ab12cd (public)'
Write-Warning 'This preview uses HTTP. Installing the PWA on a phone requires HTTPS; use an HTTPS deployment or tunnel.'
