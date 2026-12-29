#requires -Version 7.0
<#
.SYNOPSIS
Gleicht die D1-Chargen der TAG-App mit den Ranges des Edge-Routers ab.

.DESCRIPTION
Der Edge-Router veroeffentlicht seine Ranges als KV-Dokument `tag-range-index`
(Quelle: `apps/edge-router/config/ranges.json`). Diese Router-Range ist der
aeussere Rahmen: Sie entscheidet, ob ein TAG aufgeloest und mit
`?type={rangeType}` an die TAG-App weitergegeben wird.

Die Ranges in D1 (`tag_ranges`) sind **Chargen** innerhalb dieses Rahmens
(Verhaeltnis 1:n, siehe `docs/KV-TAG-CONFIG.md` beim Edge-Router). Dieses Skript
prueft genau diese Beziehung und schreibt nichts - weder KV noch D1:

* FEHLER  eine Charge liegt in keiner AKTIVEN Router-Range derselben Laenge,
          ragt ueber die deckende Range hinaus oder ist mehrdeutig (mehrere
          deckende Ranges).
* HINWEIS Router-Range ohne Charge; `range_type` (D1) weicht vom `type`
          (Router) ab.
* OK      die Charge liegt vollstaendig in genau einer aktiven Range.

Exitcode 1 bei Fehlern, sonst 0. `-Strict` wertet auch Hinweise als Fehler.

.PARAMETER Source
`remote` (Default) liest `tag_ranges` aus D1 ueber wrangler (Ziel `-Target`).
`file` liest die Chargen aus `-ChargesFile` und braucht keinen Cloud-Zugriff.

.PARAMETER RouterConfig
Pfad der Router-Konfiguration. Default: `apps/edge-router/config/ranges.json`.

.PARAMETER ChargesFile
Pfad der Chargen-Datei (nur `-Source file`). Default:
`apps/tag-app/scripts/tag-ranges/tag-ranges.json`.

.PARAMETER Target
Zielumgebung fuer D1 und wrangler. Default: `staging`.

.PARAMETER Strict
Behandelt Hinweise wie Fehler (Exitcode 1).

.EXAMPLE
pwsh -NoProfile -File scripts/tools/check-range-alignment.ps1

.EXAMPLE
pwsh -NoProfile -File scripts/tools/check-range-alignment.ps1 -Source file -Strict
#>
[CmdletBinding()]
param(
    [ValidateSet('remote', 'file')]
    [string]$Source = 'remote',
    [string]$RouterConfig,
    [string]$ChargesFile,
    [ValidateSet('staging', 'local')]
    [string]$Target = 'staging',
    [switch]$Strict
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$appPath = Join-Path $repositoryRoot 'apps\tag-app'

if (-not $RouterConfig) { $RouterConfig = Join-Path $repositoryRoot 'apps\edge-router\config\ranges.json' }
if (-not $ChargesFile) { $ChargesFile = Join-Path $appPath 'scripts\tag-ranges\tag-ranges.json' }

$supportedLengths = @(6, 8, 10)
$identifierPattern = '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'
$failures = 0
$notices = 0

function Write-Section { param([string]$Text) Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Ok { param([string]$Text) Write-Host ("  OK      {0}" -f $Text) -ForegroundColor Green }
function Write-Notice { param([string]$Text) $script:notices++; Write-Host ("  HINWEIS {0}" -f $Text) -ForegroundColor Yellow }
function Write-Failure { param([string]$Text) $script:failures++; Write-Host ("  FEHLER  {0}" -f $Text) -ForegroundColor Red }

function ConvertTo-DecodedValue {
    param([AllowNull()][object]$Value, [Parameter(Mandatory = $true)][string]$Label)

    if ($null -eq $Value) { throw ("{0} fehlt." -f $Label) }
    $text = ([string]$Value).Trim()
    if ($text -notmatch '^\d+$') { throw ("{0} ist keine dezimale Ganzzahl: '{1}'." -f $Label, $text) }

    return [System.Numerics.BigInteger]::Parse($text)
}

function Assert-RangeLength {
    param([AllowNull()][object]$Value, [Parameter(Mandatory = $true)][string]$Label)

    $length = 0
    if (-not [int]::TryParse(([string]$Value), [ref]$length)) { throw ("{0} ist keine Zahl: '{1}'." -f $Label, $Value) }
    if ($supportedLengths -notcontains $length) { throw ("{0} muss 6, 8 oder 10 sein: {1}" -f $Label, $length) }

    return $length
}

function Get-RouterRanges {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw ("Die Router-Konfiguration fehlt: {0}" -f $Path) }

    $document = Get-Content -LiteralPath $Path -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable
    $items = @($document['ranges'])

    if ($items.Count -eq 0) { throw ("Die Router-Konfiguration enthaelt keine Ranges: {0}" -f $Path) }

    $ranges = @()

    foreach ($item in $items) {
        $id = [string]$item['id']
        if ($id -notmatch $identifierPattern) { throw ("Range-ID '{0}' entspricht nicht dem Muster {1}." -f $id, $identifierPattern) }

        $length = Assert-RangeLength -Value $item['length'] -Label ("length von '{0}'" -f $id)
        $start = ConvertTo-DecodedValue -Value $item['start'] -Label ("start von '{0}'" -f $id)
        $end = ConvertTo-DecodedValue -Value $item['end'] -Label ("end von '{0}'" -f $id)

        if ($start -gt $end) { throw ("Range '{0}': start liegt hinter end." -f $id) }

        $ranges += [pscustomobject]@{
            Id     = $id
            Length = $length
            Start  = $start
            End    = $end
            Type   = if ($item.ContainsKey('type') -and $item['type']) { [string]$item['type'] } else { '' }
            Active = [bool]$item['active']
        }
    }

    return $ranges
}

function Get-ChargesFromFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw ("Die Chargen-Datei fehlt: {0}`nKopiere scripts/tag-ranges/tag-ranges.example.json nach tag-ranges.json und trage die PINs ein." -f $Path)
    }

    $document = Get-Content -LiteralPath $Path -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable
    $items = @($document['ranges'])

    if ($items.Count -eq 0) { throw ("Die Chargen-Datei enthaelt keine Ranges: {0}" -f $Path) }

    $charges = @()

    foreach ($item in $items) {
        $id = [string]$item['rangeId']

        $charges += [pscustomobject]@{
            Id     = $id
            Length = Assert-RangeLength -Value $item['length'] -Label ("length von '{0}'" -f $id)
            Start  = ConvertTo-DecodedValue -Value $item['start'] -Label ("start von '{0}'" -f $id)
            End    = ConvertTo-DecodedValue -Value $item['end'] -Label ("end von '{0}'" -f $id)
            Type   = [string]$item['rangeType']
            Status = if ($item.ContainsKey('status') -and $item['status']) { [string]$item['status'] } else { 'open' }
        }
    }

    return $charges
}

<#
Liest die Chargen direkt aus D1 (`tag_ranges`). D1 ist die Autoritaet fuer den
Ist-Zustand; die Datei `tag-ranges.json` ist nur der Seed.
#>
function Get-ChargesFromD1 {
    param([Parameter(Mandatory = $true)][string]$Environment)

    $sql = 'SELECT range_id, range_type, length, start, end, status FROM tag_ranges ORDER BY range_id'
    $raw = ''

    Push-Location -LiteralPath $appPath

    try {
        $raw = & npx wrangler d1 execute APP_DB --remote --config wrangler.app-api.toml --env $Environment --json --command $sql 2>&1 | Out-String

        if ($LASTEXITCODE -ne 0) { throw ('Die D1-Abfrage ist fehlgeschlagen (Exitcode {0}).' -f $LASTEXITCODE) }
    }
    finally {
        Pop-Location
    }

    $match = [regex]::Match($raw, '(?s)\[\s*\{.*\}\s*\]')

    if (-not $match.Success) { throw 'Die D1-Abfrage lieferte keine JSON-Antwort.' }

    $parsed = $match.Value | ConvertFrom-Json
    $rows = if (@($parsed).Count -gt 0 -and $null -ne $parsed[0].results) { @($parsed[0].results) } else { @() }

    $charges = @()

    foreach ($row in $rows) {
        $charges += [pscustomobject]@{
            Id     = [string]$row.range_id
            Length = [int]$row.length
            Start  = ConvertTo-DecodedValue -Value $row.start -Label ("start von '{0}'" -f $row.range_id)
            End    = ConvertTo-DecodedValue -Value $row.end -Label ("end von '{0}'" -f $row.range_id)
            Type   = [string]$row.range_type
            Status = [string]$row.status
        }
    }

    return $charges
}

# ---------------------------------------------------------------- Abgleich

Write-Host 'Range-Abgleich: Edge-Router (Rahmen) vs. TAG-App-Chargen' -ForegroundColor White
Write-Host ("  Router:  {0}" -f $RouterConfig.Replace($repositoryRoot + '\', '')) -ForegroundColor Gray
Write-Host ("  Chargen: {0}" -f $(if ($Source -eq 'remote') { "D1 tag_ranges ({0})" -f $Target } else { $ChargesFile.Replace($repositoryRoot + '\', '') })) -ForegroundColor Gray

$routerRanges = @(Get-RouterRanges -Path $RouterConfig)
$charges = if ($Source -eq 'remote') { @(Get-ChargesFromD1 -Environment $Target) } else { @(Get-ChargesFromFile -Path $ChargesFile) }

Write-Section ("Router-Ranges ({0})" -f $routerRanges.Count)

foreach ($range in $routerRanges) {
    $state = if ($range.Active) { 'aktiv' } else { 'inaktiv' }
    Write-Host ("  {0,-30} {1,2}  {2}..{3}  type={4,-10} {5}" -f $range.Id, $range.Length, $range.Start, $range.End, $range.Type, $state) -ForegroundColor Gray
}

Write-Section ("Chargen ({0})" -f $charges.Count)

if ($charges.Count -eq 0) { Write-Notice 'Es sind keine Chargen vorhanden (tag_ranges ist leer).' }

$covered = @{}

foreach ($charge in $charges) {
    $label = "{0} ({1} Stellen, {2}..{3}, {4})" -f $charge.Id, $charge.Length, $charge.Start, $charge.End, $charge.Type
    $sameLength = @($routerRanges | Where-Object { $_.Length -eq $charge.Length })
    $covering = @($sameLength | Where-Object { $_.Start -le $charge.Start -and $_.End -ge $charge.End })
    $active = @($covering | Where-Object { $_.Active })

    if ($active.Count -eq 0) {
        if ($covering.Count -gt 0) {
            Write-Failure ("{0}: deckende Router-Range ist inaktiv ({1})." -f $label, (($covering | ForEach-Object { $_.Id }) -join ', '))
        }
        elseif ($sameLength.Count -eq 0) {
            Write-Failure ("{0}: es gibt keine Router-Range mit dieser Laenge." -f $label)
        }
        else {
            Write-Failure ("{0}: liegt in keiner Router-Range." -f $label)
        }

        continue
    }

    if ($active.Count -gt 1) {
        Write-Failure ("{0}: mehrdeutig, deckende Ranges: {1}." -f $label, (($active | ForEach-Object { $_.Id }) -join ', '))
        continue
    }

    $owner = $active[0]
    $covered[$owner.Id] = $true

    if ($charge.Type -ne $owner.Type) {
        Write-Notice ("{0}: liegt in {1}, aber range_type '{2}' weicht vom Router-type '{3}' ab." -f $label, $owner.Id, $charge.Type, $owner.Type)
    }
    else {
        Write-Ok ("{0}: in {1}." -f $label, $owner.Id)
    }
}

Write-Section 'Router-Ranges ohne Charge'

$orphans = @($routerRanges | Where-Object { $_.Active -and -not $covered.ContainsKey($_.Id) })

if ($orphans.Count -eq 0) {
    Write-Host '  (keine)' -ForegroundColor Gray
}
else {
    foreach ($range in $orphans) {
        Write-Notice ("{0}: aktive Router-Range ohne Charge - TAGs erreichen die Claim-Seite, sind ohne Range-Credential aber nicht claimbar." -f $range.Id)
    }
}

Write-Section 'Ergebnis'
Write-Host ("  Fehler: {0} - Hinweise: {1}" -f $failures, $notices)

if ($failures -gt 0 -or ($Strict -and $notices -gt 0)) {
    Write-Host '  Nicht konform.' -ForegroundColor Red
    exit 1
}

Write-Host '  Konform.' -ForegroundColor Green
exit 0
