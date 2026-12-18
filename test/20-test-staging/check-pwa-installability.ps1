#requires -Version 7.0
<#
.SYNOPSIS
Prueft, ob die TAG-App von einer Origin als PWA installierbar ausgeliefert wird.

.DESCRIPTION
Chrome bietet "App installieren" nur an, wenn Manifest, Icons und Service Worker
sauber ausgeliefert werden. Ein HTTP 200 allein beweist dabei nichts: Cloudflare
Pages antwortet fuer fehlende Dateien mit dem SPA-Fallback `200 text/html`. Das
Skript prueft deshalb Inhalte statt Statuscodes:

* `/manifest.webmanifest` liefert `application/manifest+json` und gueltiges JSON,
* `id` ist explizit gesetzt und `start_url` liegt innerhalb von `scope`,
* jedes Icon ist ein echtes PNG mit den im Manifest deklarierten Massen
  (Breite/Hoehe werden aus dem IHDR-Kopf gelesen, nicht aus dem Dateinamen),
* mindestens ein Icon hat 192x192 und eines 512x512,
* ein `maskable`-Icon ist deklariert und hat keinen Alpha-Kanal,
* `/service-worker.js` wird als JavaScript ausgeliefert und enthaelt `CACHE_NAME`,
* `/` referenziert Manifest und Apple-Touch-Icon.

Warum die `id` so wichtig ist: Ohne `id` leitet Chrome die App-Identitaet aus
`start_url` ab. Eine spaetere Aenderung von `start_url` wuerde dann eine *neue*
App erzeugen: bestehende Installationen bekommen kein Update mehr und das Icon
erscheint doppelt. Mit `id = "/"` bleibt die Identitaet stabil - unabhaengig von
`start_url` (aktuell `/?source=pwa`) und unabhaengig vom Deploy.

.PARAMETER BaseUrl
Zu pruefende Origins. Default: die Fassade und die Pages-Production-Domain.

.PARAMETER TimeoutSec
HTTP-Timeout je Anfrage (Default 30).

.PARAMETER SkipIcons
Ueberspringt die Icon-Pruefung (nur Manifest und Service Worker).

.EXAMPLE
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1

.EXAMPLE
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1 -BaseUrl http://localhost:8786
#>
[CmdletBinding()]
param(
    [string[]]$BaseUrl = @(
        'https://app-staging.myqr24.com',
        'https://myqr24-staging-test-pwa.pages.dev'
    ),
    [int]$TimeoutSec = 30,
    [switch]$SkipIcons
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$expectedId = '/'
$expectedScope = '/'
$requiredIconSizes = @('192x192', '512x512')

function Test-JsonProperty {
    param(
        [Parameter(Mandatory)][object]$InputObject,
        [Parameter(Mandatory)][string]$Name
    )

    return $InputObject.PSObject.Properties.Name -contains $Name
}

function Get-PngDimensions {
    <#
        Liest Breite und Hoehe aus dem IHDR-Chunk. Ein `200` auf `/qr-icon-192.png`
        kann auch das SPA-Fallback (HTML) sein; nur die Signatur beweist ein PNG.
    #>
    param(
        [Parameter(Mandatory)][AllowEmptyCollection()][byte[]]$Bytes
    )

    if ($Bytes.Length -lt 24) { return $null }

    $signature = @(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
    for ($index = 0; $index -lt $signature.Count; $index++) {
        if ($Bytes[$index] -ne $signature[$index]) { return $null }
    }

    $width = [int]$Bytes[16] * 16777216 + [int]$Bytes[17] * 65536 + [int]$Bytes[18] * 256 + [int]$Bytes[19]
    $height = [int]$Bytes[20] * 16777216 + [int]$Bytes[21] * 65536 + [int]$Bytes[22] * 256 + [int]$Bytes[23]
    # Farbtyp steht im IHDR an Byte 25: 0 Graustufen, 2 RGB, 3 Palette, 4 Graustufen+Alpha, 6 RGBA.
    $colorType = [int]$Bytes[25]

    return [pscustomobject]@{ Width = $width; Height = $height; ColorType = $colorType }
}

function New-EmptyResponse {
    # Startwert, falls die Anfrage selbst scheitert (DNS, TLS, Timeout): dann
    # greift StrictMode nicht auf eine nicht gesetzte Variable zu.
    return [pscustomobject]@{
        StatusCode   = 0
        ContentType  = ''
        CacheControl = ''
        Allowed      = ''
        Bytes        = @()
    }
}

function Get-HeaderText {
    param(
        [Parameter(Mandatory)][AllowNull()]$Headers,
        [Parameter(Mandatory)][string]$Name
    )

    if ($null -eq $Headers) { return '' }

    try {
        return (@($Headers.GetValues($Name)) -join '; ')
    }
    catch {
        # Header nicht vorhanden: GetValues wirft InvalidOperationException.
        return ''
    }
}

function Get-RemoteBytes {
    param(
        [Parameter(Mandatory)][string]$Uri
    )

    # HttpClient statt Invoke-WebRequest: Statuscode und Header sind ohne
    # -OutFile-Umweg verfuegbar, und 404/500 werfen nicht (der Statuscode ist
    # Teil des Pruefergebnisses).
    $client = [System.Net.Http.HttpClient]::new()
    $client.Timeout = [System.TimeSpan]::FromSeconds($TimeoutSec)
    $response = $null

    try {
        $response = $client.GetAsync($Uri).GetAwaiter().GetResult()
        $bytes = $response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()

        return [pscustomobject]@{
            StatusCode   = [int]$response.StatusCode
            ContentType  = Get-HeaderText -Headers $response.Content.Headers -Name 'Content-Type'
            CacheControl = Get-HeaderText -Headers $response.Headers -Name 'Cache-Control'
            Allowed      = Get-HeaderText -Headers $response.Headers -Name 'Service-Worker-Allowed'
            Bytes        = $bytes
        }
    }
    finally {
        if ($null -ne $response) { $response.Dispose() }
        $client.Dispose()
    }
}

function Invoke-PwaCheck {
    param(
        [Parameter(Mandatory)][string]$Origin
    )

    $origin = $Origin.TrimEnd('/')
    $problems = [System.Collections.Generic.List[string]]::new()
    $warnings = [System.Collections.Generic.List[string]]::new()

    Write-Host ''
    Write-Host "Origin: $origin" -ForegroundColor Cyan

    # --- Manifest ------------------------------------------------------------
    $manifestResponse = New-EmptyResponse
    try {
        $manifestResponse = Get-RemoteBytes -Uri "$origin/manifest.webmanifest"
    }
    catch {
        $problems.Add("Manifest: nicht erreichbar ($($_.Exception.Message))")
    }

    $manifestText = if ($manifestResponse.Bytes.Length -gt 0) {
        [System.Text.Encoding]::UTF8.GetString($manifestResponse.Bytes)
    }
    else {
        ''
    }

    if ($manifestResponse.StatusCode -ne 200) {
        $problems.Add("Manifest: HTTP $($manifestResponse.StatusCode) statt 200")
    }
    if ($manifestResponse.ContentType -notmatch 'manifest\+json') {
        $problems.Add("Manifest: Content-Type '$($manifestResponse.ContentType)' statt 'application/manifest+json'")
    }
    if ($manifestResponse.CacheControl -notmatch 'no-cache') {
        $warnings.Add('Manifest: kein Cache-Control no-cache - eine alte Fassung kann die Installation blockieren')
    }

    $manifest = $null
    try {
        $manifest = $manifestText | ConvertFrom-Json
    }
    catch {
        $problems.Add("Manifest: kein gueltiges JSON ($($_.Exception.Message))")
    }

    if ($null -ne $manifest) {
        if (-not (Test-JsonProperty -InputObject $manifest -Name 'id')) {
            $problems.Add('Manifest: Feld id fehlt - Chrome leitet die App-Identitaet aus start_url ab')
        }
        elseif ([string]$manifest.id -ne $expectedId) {
            $problems.Add(
                ("Manifest: id ist '{0}' statt '{1}'. Das erzeugt eine neue App-Identitaet: " +
                 'bestehende Installationen erhalten kein Update mehr und das Icon erscheint doppelt.') -f $manifest.id, $expectedId
            )
        }

        if (-not (Test-JsonProperty -InputObject $manifest -Name 'scope') -or [string]$manifest.scope -ne $expectedScope) {
            $problems.Add("Manifest: scope ist nicht '$expectedScope'")
        }

        if (-not (Test-JsonProperty -InputObject $manifest -Name 'start_url')) {
            $problems.Add('Manifest: start_url fehlt')
        }
        else {
            $startUri = [uri]::new([uri]"$origin/", [string]$manifest.start_url)
            $scopeUri = [uri]::new([uri]"$origin/", $(if (Test-JsonProperty -InputObject $manifest -Name 'scope') { [string]$manifest.scope } else { '/' }))
            if (-not $startUri.AbsolutePath.StartsWith($scopeUri.AbsolutePath)) {
                $problems.Add("Manifest: start_url '$($startUri.AbsolutePath)' liegt ausserhalb von scope '$($scopeUri.AbsolutePath)'")
            }
            if ($startUri.Host -ne $scopeUri.Host) {
                $problems.Add('Manifest: start_url und scope haben unterschiedliche Hosts')
            }
        }

        $icons = @()
        if (Test-JsonProperty -InputObject $manifest -Name 'icons') {
            $icons = @($manifest.icons)
        }

        if ($icons.Count -eq 0) {
            $problems.Add('Manifest: keine icons deklariert')
        }
        else {
            $declaredSizes = @()
            foreach ($icon in $icons) {
                $declared = [string]$icon.sizes
                $declaredSizes += $declared

                if ($SkipIcons) { continue }

                $iconUri = [uri]::new([uri]"$origin/", [string]$icon.src).AbsoluteUri
                $iconResponse = New-EmptyResponse
                try {
                    $iconResponse = Get-RemoteBytes -Uri $iconUri
                }
                catch {
                    $problems.Add("Icon $($icon.src): nicht erreichbar ($($_.Exception.Message))")
                    continue
                }

                if ($iconResponse.StatusCode -ne 200) {
                    $problems.Add("Icon $($icon.src): HTTP $($iconResponse.StatusCode)")
                    continue
                }
                if ($iconResponse.ContentType -notmatch 'image/png') {
                    $problems.Add("Icon $($icon.src): Content-Type '$($iconResponse.ContentType)' statt 'image/png'")
                }

                $dimensions = Get-PngDimensions -Bytes $iconResponse.Bytes
                if ($null -eq $dimensions) {
                    $problems.Add("Icon $($icon.src): keine PNG-Signatur - das ist der SPA-Fallback, kein Bild")
                    continue
                }
                if ($declared -match '^(\d+)x(\d+)$') {
                    $declaredWidth = [int]$Matches[1]
                    $declaredHeight = [int]$Matches[2]
                    if ($dimensions.Width -ne $declaredWidth -or $dimensions.Height -ne $declaredHeight) {
                        $problems.Add(
                            "Icon $($icon.src): deklariert ${declaredWidth}x${declaredHeight}, ausgeliefert $($dimensions.Width)x$($dimensions.Height)"
                        )
                    }
                    else {
                        Write-Host "  Icon $($icon.src): $($dimensions.Width)x$($dimensions.Height) echtes PNG" -ForegroundColor Green
                    }
                }

                if (([string]$icon.purpose) -match 'maskable' -and $dimensions.ColorType -eq 6) {
                    $problems.Add(
                        "Icon $($icon.src): maskable mit Alpha-Kanal - Android maskiert sonst ueber schwarzem Grund"
                    )
                }
            }

            foreach ($size in $requiredIconSizes) {
                if ($declaredSizes -notcontains $size) {
                    $problems.Add("Manifest: Icon $size fehlt (Chrome verlangt 192 und 512)")
                }
            }

            $maskableIcons = @($icons | Where-Object { ([string]$_.purpose) -match 'maskable' })

            if ($maskableIcons.Count -eq 0) {
                $warnings.Add('Manifest: kein purpose "maskable" - runde Launcher setzen das Icon auf eigenen Hintergrund')
            }
            else {
                Write-Host "  Manifest: $($maskableIcons.Count) maskable-Icon(s) deklariert" -ForegroundColor Green
            }
        }
    }

    # --- Service Worker ------------------------------------------------------
    $swResponse = New-EmptyResponse
    try {
        $swResponse = Get-RemoteBytes -Uri "$origin/service-worker.js"
    }
    catch {
        $problems.Add("Service Worker: nicht erreichbar ($($_.Exception.Message))")
    }

    $swText = if ($swResponse.Bytes.Length -gt 0) {
        [System.Text.Encoding]::UTF8.GetString($swResponse.Bytes)
    }
    else {
        ''
    }

    if ($swResponse.StatusCode -ne 200) {
        $problems.Add("Service Worker: HTTP $($swResponse.StatusCode) statt 200")
    }
    if ($swResponse.ContentType -notmatch 'javascript') {
        $problems.Add("Service Worker: Content-Type '$($swResponse.ContentType)' statt JavaScript - das ist der SPA-Fallback")
    }
    if ($swText -notmatch 'CACHE_NAME') {
        $problems.Add('Service Worker: kein CACHE_NAME im Inhalt - es wurde nicht die erwartete Datei ausgeliefert')
    }
    if ($swText -match '"/qr-icon-1024\.png"') {
        $problems.Add(
            'Service Worker: qr-icon-1024.png (1024x1024) liegt noch im Precache - eine einzige langsame Datei ' +
            'laesst die Installation des Service Workers scheitern'
        )
    }
    else {
        Write-Host '  Service Worker: qr-icon-1024.png nicht im Precache' -ForegroundColor Green
    }
    if ([string]::IsNullOrWhiteSpace($swResponse.Allowed)) {
        $warnings.Add('Service Worker: Header Service-Worker-Allowed fehlt - public/_headers vermutlich nicht aktiv')
    }
    else {
        Write-Host "  Service Worker: $($swResponse.Allowed.Trim()) (-Allowed)" -ForegroundColor Green
    }

    # --- HTML-Einstieg -------------------------------------------------------
    $htmlResponse = New-EmptyResponse
    try {
        $htmlResponse = Get-RemoteBytes -Uri "$origin/"
    }
    catch {
        $problems.Add("Startseite: nicht erreichbar ($($_.Exception.Message))")
    }

    $html = if ($htmlResponse.Bytes.Length -gt 0) {
        [System.Text.Encoding]::UTF8.GetString($htmlResponse.Bytes)
    }
    else {
        ''
    }

    if ($htmlResponse.StatusCode -ne 200) {
        $problems.Add("Startseite: HTTP $($htmlResponse.StatusCode) statt 200")
    }
    if ($html -notmatch 'rel="manifest"') {
        $problems.Add('Startseite: kein <link rel="manifest"> - Chrome findet das Manifest nicht')
    }
    if ($html -notmatch 'apple-touch-icon') {
        $problems.Add('Startseite: kein apple-touch-icon')
    }
    if ($html -match 'href="/qr-icon-1024\.png"') {
        $warnings.Add('Startseite: Favicon zeigt noch auf das grosse qr-icon-1024.png (1024x1024) statt auf qr-icon-192.png')
    }
    if ($html -match 'Staging-Tag-Test') {
        $problems.Add('Startseite: liefert noch die alte statische Testseite (APP-BLK-001)')
    }

    return [pscustomobject]@{
        Origin   = $origin
        Problems = $problems
        Warnings = $warnings
    }
}

Write-Host ''
Write-Host 'PWA-Installierbarkeit der TAG-App wird geprueft ...' -ForegroundColor Cyan
Write-Host ("Origins: {0}" -f ($BaseUrl -join ', ')) -ForegroundColor Green

$results = foreach ($origin in $BaseUrl) {
    try {
        Invoke-PwaCheck -Origin $origin
    }
    catch {
        Write-Host "  Origin nicht erreichbar: $origin ($($_.Exception.Message))" -ForegroundColor Red
        [pscustomobject]@{
            Origin   = $origin
            Problems = [System.Collections.Generic.List[string]]::new([string[]]@("Origin nicht erreichbar: $($_.Exception.Message)"))
            Warnings = [System.Collections.Generic.List[string]]::new()
        }
    }
}

$results = @($results)

Write-Host ''
Write-Host 'Zusammenfassung' -ForegroundColor Cyan
foreach ($result in $results) {
    if ($result.Problems.Count -eq 0) {
        Write-Host "  OK      $($result.Origin)" -ForegroundColor Green
    }
    else {
        Write-Host "  FEHLER  $($result.Origin)" -ForegroundColor Red
    }
    foreach ($warning in $result.Warnings) {
        Write-Host "    Hinweis: $warning" -ForegroundColor Yellow
    }
    foreach ($problem in $result.Problems) {
        Write-Host "    Fehler:  $problem" -ForegroundColor Red
    }
}

$failed = @($results | Where-Object { $_.Problems.Count -gt 0 })
if ($failed.Count -gt 0) {
    throw ("PWA-Pruefung fehlgeschlagen fuer: {0}" -f (($failed | ForEach-Object { $_.Origin }) -join ', '))
}

Write-Host ''
Write-Host 'Manifest, Icons und Service Worker sind installierbar ausgeliefert.' -ForegroundColor Green
Write-Host ('App-Identitaet bleibt https://<origin>/ (id "{0}"), unabhaengig von start_url.' -f $expectedId) -ForegroundColor Yellow
Write-Host '' -ForegroundColor Yellow
Write-Host 'Wenn Chrome trotzdem keine Installation anbietet: Die Seite ist sehr wahrscheinlich schon' -ForegroundColor Yellow
Write-Host 'als WebAPK registriert. Pruefen: App-Uebersicht des Launchers, Einstellungen -> Apps,' -ForegroundColor Yellow
Write-Host 'chrome://webapks. Siehe docs/10-Architecture/CLOUDFLARE_PWA_COMPONENT.md.' -ForegroundColor Yellow
