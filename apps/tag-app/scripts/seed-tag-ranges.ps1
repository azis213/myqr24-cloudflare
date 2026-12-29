#requires -Version 7.0
<#
.SYNOPSIS
Deployt alle fachlichen TAG-Ranges nach D1 (`tag_ranges`).

.DESCRIPTION
Zweiter, unabhaengiger Seed neben dem KV-Index:

* Die Router-Konfiguration (`apps/edge-router/config/ranges.json`, veröffentlicht
  über `apps/edge-router/scripts/publish-range-index.ps1`) beschreibt die im
  Edge-Router freigeschalteten Bereiche.
* Diese Datei (`scripts/tag-ranges/tag-ranges.json`) beschreibt die fachlichen
  Ranges in D1: `claimable` (mit PIN), `free`, `issuance`, `test` – inklusive
  Beschreibung. Der Endpunkt ist `POST /api/v1/ranges`.

Die Ranges sind **Deployment-Daten** (sie werden in D1 geschrieben), keine
App-Konfiguration – deshalb liegen sie unter `scripts/tag-ranges/`, nicht unter
`config/`.

Der Admin-Key steht nicht in der Config, sondern in der Umgebungsvariable, die
`adminKeyEnv` nennt (Default `CLAIM_ADMIN_KEY`).

.PARAMETER Config
Pfad der Ranges-Config. Default: `scripts/tag-ranges/tag-ranges.json`.

.PARAMETER DryRun
Nur pruefen und die Payloads zeigen (ohne PIN); nichts senden.

.PARAMETER RotatePin
Erlaubt das Ersetzen einer vorhandenen Claim-PIN (`pin_version + 1`).

.EXAMPLE
pwsh -NoProfile -File apps/tag-app/scripts/seed-tag-ranges.ps1 -DryRun
#>
[CmdletBinding()]
param(
    [string]$Config,
    [switch]$DryRun,
    [switch]$RotatePin
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$defaultConfigPath = Join-Path $repositoryRoot 'apps\tag-app\scripts\tag-ranges\tag-ranges.json'
$identifierPattern = '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'
$allowedTypes = @('claimable', 'free', 'issuance', 'test')

if (-not $Config) {
    $Config = $defaultConfigPath
}

if (-not (Test-Path -LiteralPath $Config -PathType Leaf)) {
    throw ("Die Ranges-Config fehlt: {0}`nKopiere scripts/tag-ranges/tag-ranges.example.json nach tag-ranges.json und trage die PINs ein." -f $Config)
}

$claimConfig = Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json -AsHashtable
$apiBaseUrl = if ($claimConfig['apiBaseUrl']) { [string]$claimConfig['apiBaseUrl'] } else { 'https://app-staging.myqr24.com' }
$adminKeyEnv = if ($claimConfig['adminKeyEnv']) { [string]$claimConfig['adminKeyEnv'] } else { 'CLAIM_ADMIN_KEY' }
$defaultPin = if ($claimConfig.ContainsKey('defaultPin')) { [string]$claimConfig['defaultPin'] } else { '' }
$adminKey = [Environment]::GetEnvironmentVariable($adminKeyEnv)
if (-not $adminKey) {
    throw ("Die Umgebungsvariable '{0}' mit dem Admin-Key fehlt. Setze sie im Operator-Kontext, nicht in der Config." -f $adminKeyEnv)
}

$ranges = @($claimConfig['ranges'])
if ($ranges.Count -eq 0) {
    throw ("Die Config '{0}' enthält keine Ranges." -f $Config)
}

function Send-Range {
    [CmdletBinding()]
    param([Parameter(Mandatory)][System.Collections.IDictionary]$Payload)

    $uri = $apiBaseUrl.TrimEnd('/') + '/api/v1/ranges'
    $body = ConvertTo-Json -InputObject $Payload -Depth 6 -Compress
    try {
        return Invoke-RestMethod -Uri $uri -Method Post -Headers @{ authorization = "Bearer $adminKey" } -ContentType 'application/json' -Body $body
    }
    catch {
        $detail = $_.ErrorDetails.Message
        if (-not $detail) { $detail = $_.Exception.Message }
        throw ("Der Range-Endpunkt antwortete für '{0}' mit einem Fehler: {1}" -f $Payload['rangeId'], $detail)
    }
}

foreach ($range in $ranges) {
    if ($range -isnot [hashtable]) {
        throw 'Jeder Range-Eintrag muss ein JSON-Objekt sein.'
    }

    $rangeId = if ($range.ContainsKey('rangeId')) { [string]$range['rangeId'] } elseif ($range.ContainsKey('claimRangeId')) { [string]$range['claimRangeId'] } else { '' }
    if ($rangeId -notmatch $identifierPattern) {
        throw ("rangeId '{0}' entspricht nicht dem Muster {1}." -f $rangeId, $identifierPattern)
    }

    $rangeType = if ($range.ContainsKey('rangeType')) { [string]$range['rangeType'] } elseif ($range.ContainsKey('type')) { [string]$range['type'] } else { 'claimable' }
    if ($rangeType -notin $allowedTypes) {
        throw ("rangeType '{0}' ist nicht erlaubt (claimable, free, issuance, test)." -f $rangeType)
    }

    $tagType = if ($range.ContainsKey('tagType')) { [string]$range['tagType'] } else { 'redirect' }
    if ($tagType -notin @('redirect', 'text', 'content', 'lost-found', 'event')) {
        throw ("tagType '{0}' ist nicht erlaubt (redirect, text, content, lost-found, event)." -f $tagType)
    }

    $pinPolicy = if ($range.ContainsKey('pinPolicy')) { [string]$range['pinPolicy'] } else { if ($rangeType -eq 'claimable') { 'range_pin' } else { 'none' } }
    if ($pinPolicy -notin @('range_pin', 'none')) {
        throw ("pinPolicy '{0}' ist nicht erlaubt (range_pin, none)." -f $pinPolicy)
    }

    $resolvedPin = ''
    $pinSource = ''
    if ($rangeType -eq 'claimable' -and $pinPolicy -eq 'range_pin') {
        if ($range.ContainsKey('pin') -and $range['pin']) {
            $resolvedPin = [string]$range['pin']
            $pinSource = 'pin (Config)'
        }
        if (-not $resolvedPin -and $range.ContainsKey('pinEnv') -and $range['pinEnv']) {
            $pinEnvName = [string]$range['pinEnv']
            $resolvedPin = [Environment]::GetEnvironmentVariable($pinEnvName)
            $pinSource = "pinEnv $pinEnvName"
        }
        if (-not $resolvedPin -and $defaultPin) {
            $resolvedPin = $defaultPin
            $pinSource = 'defaultPin (Config)'
        }
        if (-not $resolvedPin) {
            throw ("Keine Claim-PIN für '{0}': setze pin, pinEnv oder defaultPin." -f $rangeId)
        }
        if ($resolvedPin -eq 'CHANGE_ME') {
            throw ("Die PIN für '{0}' ist noch der Platzhalter CHANGE_ME." -f $rangeId)
        }
        $resolvedPin = $resolvedPin -replace '\s+', ''
        if ($resolvedPin -notmatch '^\d{4,20}$') {
            throw ("Die Claim-PIN für '{0}' muss 4 bis 20 Ziffern haben." -f $rangeId)
        }
    }
    else {
        $pinPolicy = 'none'
        if ($range.ContainsKey('pin') -or $range.ContainsKey('pinEnv')) {
            throw ("'{0}' ist keine claimable-Range mit range_pin und darf keine PIN tragen." -f $rangeId)
        }
    }

    $payload = [ordered]@{
        rangeId     = $rangeId
        kvRangeId   = if ($range.ContainsKey('kvRangeId')) { [string]$range['kvRangeId'] } else { $null }
        name        = if ($range.ContainsKey('name')) { [string]$range['name'] } else { $rangeId }
        description = if ($range.ContainsKey('description')) { [string]$range['description'] } else { $null }
        rangeType   = $rangeType
        tagType     = $tagType
        start       = [string]$range['start']
        end         = [string]$range['end']
        length      = [int]$range['length']
        pinPolicy   = if ($rangeType -eq 'claimable') { $pinPolicy } else { $null }
        pin         = if ($resolvedPin) { $resolvedPin } else { $null }
        rotatePin   = [bool]$RotatePin
    }

    if ($DryRun) {
        $preview = [ordered]@{}
        foreach ($key in $payload.Keys) {
            if ($key -ne 'pin') { $preview[$key] = $payload[$key] }
        }
        $pinNote = if ($resolvedPin) { "PIN aus $pinSource (Wert nicht angezeigt)" } else { 'keine PIN' }
        Write-Host ("[dry-run] {0} · {1} · {2}" -f $rangeId, $rangeType, $pinNote) -ForegroundColor Cyan
        Write-Host (ConvertTo-Json -InputObject $preview -Depth 6) -ForegroundColor Gray
        continue
    }

    $response = Send-Range -Payload $payload
    Write-Host ("{0}: {1}" -f $rangeId, (ConvertTo-Json -InputObject $response -Compress)) -ForegroundColor Green
}

if ($DryRun) {
    Write-Host ''
    Write-Host 'Dry-Run abgeschlossen; es wurde nichts gesendet.' -ForegroundColor Cyan
}
else {
    Write-Host ''
    Write-Host ("Ranges deployt: {0} Einträge aus {1}" -f $ranges.Count, $Config) -ForegroundColor Green
}
