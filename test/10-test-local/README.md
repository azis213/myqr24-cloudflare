# Lokale manuelle Testumgebung

Diese Topologie stellt den derzeit implementierten Stand der **TAG Control Plane (TCP)**, des **TAG Control Centers (TCC)**, der **TAG-App**, einer ausschließlich lokalen MySQL-8.4-Datenbank sowie der lokalen **Cloudflare-Runtime** mit TAG Application API, Media Signer und Edge Router für manuelle Tests bereit.

## Aktueller Umfang

| Komponente | Lokale Adresse | Status |
| --- | --- | --- |
| TAG Control Plane | `http://localhost:8080/` | Laravel-Grundgerüst, Standardseite |
| TCP Health API | `http://localhost:8080/api/v1/health` | implementiert |
| MySQL 8.4 | nur internes Compose-Netz | implementiert |
| TCP-Testdatenbank `myqr24_test` | nur internes Compose-Netz | isolierter Laravel-/MySQL-Testpfad |
| Private TAG Codec | nur internes Compose-Netz `http://tag-codec:8788` | lokaler Wrangler-Worker mit synthetischen Secrets |
| TAG Control Center (TCC) | `http://localhost:5174/` | Vite-Dev-Server mit Login-, E-Mail-MFA-, Session- und Logout-UI |
| TAG-App | `http://localhost:5173/` | Vite-Dev-Server im API-Modus (`/api`-Proxy auf die Application API) |
| TAG-App PWA | `http://localhost:4174/` | statisches nginx-Image (`apps/tag-app/Dockerfile.pwa`) mit `/api`-Proxy |
| TAG Application API | `http://localhost:8787/` | lokaler Wrangler-Worker mit D1/R2 und Seed-Endpunkt |
| TAG Media Signer | nur internes Compose-Netz | lokaler Wrangler-Worker, fail-closed |
| Edge Router | `http://localhost:8786/` | lokaler Wrangler-Worker mit KV/D1-Projektion |
| TAG Codec API | `http://127.0.0.1:8788/` | lokal, ausschließlich Loopback, Bearer-Auth |

MySQL wird bewusst **nicht** auf einen Host-Port veröffentlicht. Nur TCP kann sie über den Compose-DNS-Namen `mysql` erreichen.

## Voraussetzungen

- Docker Engine mit Docker Compose Plugin;
- PowerShell 7 oder Windows PowerShell;
- eine lokale Docker-Engine;
- ausschließlich synthetische lokale Zugangsdaten.

Es werden keine Cloudflare-, Dogado-, Staging- oder Produktionssecrets verwendet.

Der Private-Codec ist für TCP-Testprozesse im Compose-Netz unter
`http://tag-codec:8788` erreichbar. Zusätzlich wird er für lokale Tests
ausschließlich auf `127.0.0.1:8788` veröffentlicht; die Bindung erfolgt nicht
auf `0.0.0.0`. TCC und Browser erhalten weder diese Adresse noch den Service-Key.

Die TAG-App läuft standardmäßig im API-Modus
(`VITE_TAG_APP_DATA_SOURCE=api`) und rendert echte TAG-Daten über den
`/api`-Proxy derselben Origin. Der reine Fixture-Modus
(`VITE_TAG_APP_DATA_SOURCE=fixtures`) bleibt für UI-Arbeit ohne API verfügbar:
er verwendet ausschließlich nicht sensible, versionierte UI-Fixtures und weist
weder eine Pages-/Worker-Integration noch serverseitige Autorisierung nach.
Für den vollständigen Nachweis inklusive Session, PIN und Content die
Cloudflare-Docker-Umgebung starten (siehe unten).
zusätzlich einen echten lokalen Wrangler-Worker mit D1/R2-Seed; Details stehen
im Abschnitt „Vollständige Cloudflare-Docker-Umgebung starten“.

## Umgebung starten

Aus dem Repository-Root:

```powershell
.\test\10-test-local\scripts\start-local-test.ps1
```

Beim ersten Start wird `test/10-test-local/.env.local` aus `.env.example` erzeugt. Die Datei ist global ignoriert und darf nur lokale, synthetische Werte enthalten.

## Vollständige Cloudflare-Docker-Umgebung starten

Für TAG Application API, Media Signer, Edge Router, D1/R2/KV-Seed und Smoke-Tests:

```powershell
npm run local:cloudflare
```

Alternativ direkt:

```powershell
.\test\00-Test-Scripts\start-cloudflare-test-env.ps1
```

Das Skript:

1. ergänzt fehlende lokale Ports und synthetische Secrets in `.env.local`,
2. schreibt die ignorierten `.dev.vars` für TAG-App-API und Edge Router (Binding-Namen, nicht die `*_S01`-Verweisfelder),
3. startet den bestehenden TCP/TCC/TAG-App-Stack,
4. startet die Cloudflare-Profile `tag-media-signer`, `tag-app-api` und `edge-router`,
5. erzeugt Content (R2) und Projektionen (D1) über die lokale API (`/api/local/seed`; nur bei der Erstinitialisierung),
6. schreibt die Routing-Projektion aus der API in die Edge-D1 und die KV-Projektion (nur bei der Erstinitialisierung),
7. prüft Public- und PIN-Zugang, Content, Item-Medien, fail-closed Media Signer und die vollständige Browser-Kette (Edge-`302` → Session → Content → Medien).

### Seeding, Secrets und Neustarts

- **Seeding läuft nur einmal:** Nach einem erfolgreichen Seed entsteht die ignorierte Markerdatei `test/10-test-local/.seeded`. Bei späteren Starts/Rebuilds wird nicht erneut geseedet, damit eigene Publish-Stände und Items erhalten bleiben. Erzwingen mit `.\test\00-Test-Scripts\start-cloudflare-test-env.ps1 -Reseed`; ein frisches State-Volume (`-ResetData`) seedet ebenfalls automatisch.
- **Secrets bleiben stabil:** `.env.local` wird nur beim ersten Start aus `.env.example` erzeugt; Platzhalter (`replace-with…`) werden einmalig durch zufällige Werte ersetzt und danach nie überschrieben. Edge-Router und Codec teilen sich denselben Feistel-Schlüssel (`LOCAL_EDGE_FEISTEL_SECRET` = `LOCAL_CODEC_FEISTEL_SECRET`).
- **Neue Secrets ⇒ Container-Recreate:** Ändern sich `.env.local` oder `apps/tag-app/.dev.vars` bzw. `apps/edge-router/.dev.vars`, werden `tag-app-api`, `edge-router` und `tag-codec` per `--force-recreate` neu erstellt. Ein reiner `docker compose restart` würde alte Secrets im laufenden Prozess behalten.
- **Einheitliches Quoting:** Die Skripte schreiben Werte in `.env.local` und `.dev.vars` ausschließlich in einfachen Anführungszeichen (`NAME='wert'`) und entfernen sie beim Lesen wieder. Wrangler und Docker Compose parsen diese Dateien mit dotenv-Semantik, in der ein unquotiertes `#` einen Kommentar beginnt und den Wert abschneidet; Leerzeichen, `=` und `#` bleiben nur durch das Quoting erhalten. Nicht verwaltete Zeilen bleiben unverändert; vorhandene unquotierte Werte der verwalteten Schlüssel werden beim nächsten Start einmalig quotiert normalisiert.
- **Smoke-Modus:** `APP_API_SMOKE_EXPECT=seed` prüft alle Fixtures (Public-Session, PIN-Richtigkeit, TAG-Bindung des PINs, Content, PNG-Item-Medien); `basic` (Standard bei übersprungenem Seeding) prüft nur die fail-closed-Pfade, die Publisher-Authentifizierung und den gesperrten lokalen Seed-Endpunkt.
- **Range-Check des Edge Routers:** Der lokale Worker läuft mit `RANGE_CHECK = "enforce"` aus `apps/edge-router/wrangler.local.toml`; `RANGE_FALLBACK_GROUP_ID` zeigt auf `local-group`. Der lokale Index `seed/kv/tag-range-index.json` deckt die kanonischen Bereiche für 6-, 8- und 10-stellige IDs ab, damit die Fixture-IDs ohne Pflegeaufwand durch das Gate kommen.
- **HTTP-Redirect nur lokal:** `wrangler.local.toml` setzt `ALLOW_INSECURE_PAGES_REDIRECT = "true"`, damit der PWA-Redirect auf `http://localhost:…` zeigen darf. Die Ausnahme gilt ausschließlich für Loopback-Hosts und existiert nur in dieser Datei; Staging und Produktion verlangen HTTPS (`toPagesDefaultRedirect`, Test `TC-PAGES-002`).
- **`.dev.vars`-Namen:** Der Scan-Worker liest lokal die Binding-Namen `FEISTEL_SECRET`, `REDIRECT_SIGNING_SECRET`, `APP_BOOTSTRAP_SECRET`, `TAG_CODEC_API_KEY`. Die `*_S01`-Namen sind ausschließlich die `secret_name`-Verweise der Wrangler-Umgebungen. Der Codec-Container schreibt keine `.dev.vars` mehr (er bekommt seine Werte über `--var`), sonst würde er die Secrets des Scan-Workers überschreiben.

Der lokale Seed verwendet ein minimales D1-Testschema über die Bindung des laufenden Workers. Die vollständige produktive Migrations-DDL wird separat durch `database-schema.test.mjs` geprüft.

Danach erreichbar:

```text
Edge Router (Scan):    http://localhost:8786/t/<tagId>
TAG-App (Dev):         http://localhost:5173/
TAG-App (PWA-Image):   http://localhost:4174/     (npm run local:pwa)
TAG Application API:   http://localhost:8787/
TAG Compose-Codec:     http://127.0.0.1:8788/
TAG Control Center:    http://localhost:5174/
TCP Health:            http://localhost:8080/api/v1/health
```

### Browser-Einstieg: Edge → PWA → API

Der Browser startet **immer** über den Edge-Router. `http://localhost:5173/tag/<id>`
allein wird von der App abgewiesen: ohne Bootstrap-Signatur gibt es keine Session
(`APP-TC-ACCESS-012`).

```text
1. GET  http://localhost:8786/t/<id>          Host: s.qr4.uk
   -> 302 http://localhost:5173/tag/<id>?mode=&av=&rv=&nonce=&exp=&sig=
2. App: POST /api/v1/tags/<id>/access/public  bzw. POST /api/verify-pin
   -> 200 + Set-Cookie myqr24_tag_access (HttpOnly, Secure, SameSite=Strict, Path=/api)
3. App: GET  /api/v1/tags/<id>/content?elements=true&items=true
   -> Laufzeitdokument (view + elements + items)
```

`/api/*` erreicht die Application API lokal über den Proxy derselben Origin
(Vite: `server.proxy`, nginx-Image: `location /api/`). Das bildet die
`app-edge`-Fassade nach, die in Staging unter `app-staging.myqr24.com` läuft.

Test-TAGs der lokalen Umgebung (`apps/tag-app/workers/local-seed.ts`):

| TAG | Schutz | Einstieg |
| --- | --- | --- |
| `ab12cd` | public, Revision 8 | `http://localhost:8786/t/ab12cd` |
| `htalck1wk3` | public, Hero/Text/Galerie/Dokumente/Externer Link | `http://localhost:8786/t/htalck1wk3` |
| `7vm5m66gvt` | `pin_required`, PIN **246813**, Galerie erst nach PIN (`shared`) | `http://localhost:8786/t/7vm5m66gvt` |
| `h3hv59rxds` | `pin_required`, PIN **135791**, Einzelbild | `http://localhost:8786/t/h3hv59rxds` |

Die PINs sind an die TAG-ID gebunden: `246813` öffnet `h3hv59rxds` nicht. Nach
fünf Fehlversuchen pro TAG und Client-IP sperrt die API für 15 Minuten.

Die gesamte Kette prüft:

```powershell
npm run local:chain            # 4 Fixtures gegen http://localhost:5173
$env:APP_BASE_URL = 'http://localhost:4174'; npm run local:chain   # gegen das PWA-Image
$env:CHECK_PUBLISHED = '1';    npm run local:chain                 # zusätzlich die publizierten TAGs
```

Publizierte TAGs lokal verfügbar machen (nur für lokal fehlende IDs):

```powershell
npm run local:mirror                                   # vorhandene Stände bleiben unverändert
node test/10-test-local/scripts/mirror-staging-tags.mjs --replace   # erzwungen neu spiegeln
```

Der Spiegel liest den Staging-Bootstrap über `https://s.myqr24.com/t/<id>`, holt
den Content mit einer echten Session und schreibt ihn über
`POST /api/local/import` in die lokale D1/R2. Die R2-Originale der Items werden
nicht kopiert; Item-Bilder antworten lokal mit `404`, ihre Metadaten bleiben
sichtbar.

Lokale API-Testdaten (Fixture `ab12cd`):

```text
tagId=ab12cd
revision=8
contentId=1850000000000000
element=cel_gallery
```

Item-Medien laufen lokal über `GET /api/v1/tags/<id>/items/<contentId>/media`
(R2, ohne Signer) und liefern echte Bilder. Nur der Signatur-Pfad
`POST /api/get-image-url` bleibt absichtlich fail-closed (`404`); das ist kein
Fehler, sondern der bestehende R2-Signatur-Gate.

Der Codec ist nur über Loopback erreichbar und benötigt
`Authorization: Bearer <LOCAL_CODEC_API_KEY>`. Eine vollständige Anleitung mit
Start, Endpunkten, TCP-Zugriff, Reset und Fehlerbehebung steht in
[`scripts/Codec-Local-use.md`](scripts/Codec-Local-use.md). Beispiel:

```powershell
$key = (Get-Content test/10-test-local/.env.local |
    Where-Object { $_ -match '^LOCAL_CODEC_API_KEY=(.*)$' } |
    ForEach-Object { $Matches[1] })

curl.exe -sS -X POST "http://127.0.0.1:8788/api/v1/codec/decode" `
  -H "Authorization: Bearer $key" `
  -H "Content-Type: application/json" `
  -d '{"tagId":"ab12cd"}'
```

### Cloudflare-Testdaten zurücksetzen

Wenn Tests den D1/R2/KV-Zustand verändert haben:

```powershell
npm run local:cloudflare:reset
```

Alternativ direkt:

```powershell
.\test\00-Test-Scripts\reset-cloudflare-test-data.ps1
```

Das Skript stoppt die Cloudflare-Worker, löscht ausschließlich das benannte Volume `myqr24-local-test_cloudflare_state` und baut den initialen Seed wieder auf. MySQL-, TCP- und TCC-Daten bleiben erhalten. Für einen vollständigen Reset inklusive MySQL siehe `reset-local-test.ps1`.

## Lokaler Bootstrap-Admin

TCP erstellt beim Start nach den Migrationen idempotent den konfigurierten Platform-Admin. Für die lokale Testumgebung lautet die E-Mail-Adresse:

```text
azis213@gmail.com
```

Das zugehörige Initialpasswort wird ausschließlich als
`TCP_BOOTSTRAP_ADMIN_INITIAL_PASSWORD` in der ignorierten Datei
`test/10-test-local/.env.local` gespeichert. Es darf weder in Git, noch in
Tests, Logs, Dokumentation oder Chatnachrichten kopiert werden. Ein vorhandenes
Konto wird bei späteren Starts nicht verändert. Ein Passwortreset ist nur durch
den expliziten, lokalen Command `php artisan tcp:bootstrap-platform-admin
--reset-password` möglich.

Die Anmeldung erfolgt über TCC unter `http://localhost:5174/`. Die lokale
Vorgabe `TCP_EMAIL_MFA_ENABLED=false` erlaubt den direkten Passwortlogin für
den Bootstrap-Admin, weil kein externer Mailtransport für lokale Tests benötigt
wird. Der lokale Default-Mailer `log` versendet keine E-Mails.

Für Staging und Produktion muss `TCP_EMAIL_MFA_ENABLED=true` gesetzt werden.
Dann wird Dogado SMTP über `web218.dogado.net:465` mit implizitem TLS
(`MAIL_SCHEME=smtps`) verwendet. Benutzername und Absender sind
`no-reply@myqr24.com`; `MAIL_PASSWORD` bleibt ausschließlich im
Deployment-Secret-Store beziehungsweise in der nicht versionierten Environment.
Ein SMTP-Passwort darf weder durch TCC gesetzt noch in Datenbank, Git,
Dokumentation, Tests oder Logs gespeichert werden.

Um das PHP-Image erneut zu bauen:

```powershell
.\test\10-test-local\scripts\start-local-test.ps1 -Rebuild
```

Der Startvorgang:

1. baut bei Bedarf das lokale PHP-8.4-Image mit Composer und `pdo_mysql`;
2. startet MySQL 8.4 in einem Compose-internen Netzwerk;
3. wartet auf den MySQL-Healthcheck;
4. führt TCP-Migrationen idempotent aus;
5. erstellt oder prüft den lokalen Bootstrap-Platform-Admin idempotent;
6. startet Laravel auf Port `8080`;
7. startet den getrennten Private-Codec-Worker im Compose-Netz; er erhält ausschließlich die synthetischen Werte `LOCAL_CODEC_FEISTEL_SECRET` und `LOCAL_CODEC_API_KEY` aus der ignorierten lokalen Umgebung;
8. startet den TCC-Vite-Dev-Server auf Port `5174` und installiert dessen lokale Node-Abhängigkeiten beim ersten Lauf in ein benanntes Docker-Volume;
9. startet die TAG-App auf Port `5173` und installiert ihre lokalen Node-Abhängigkeiten in ein eigenes benanntes Docker-Volume;
10. prüft TCP-Health sowie die Startseiten und den TAG-App-Deep-Link `/tag/ab12cd`.

Nach erfolgreichem Start:

```text
TCC:      http://localhost:5174/
TCP:      http://localhost:8080/
Health:   http://localhost:8080/api/v1/health
TAG-App:  http://localhost:5173/
Scan:     http://localhost:8786/t/ab12cd   (Edge-Router, signierter Bootstrap)
```

Der Deep Link `/tag/<id>` funktioniert nur mit gültigem Bootstrap; für den
Browser-Test deshalb über `http://localhost:8786/t/<id>` einsteigen. Ohne die
Cloudflare-Profile (`npm run local:cloudflare`) antwortet der `/api`-Proxy nicht
und die TAG-App zeigt den Fehlerpfad.

Die Host-Ports können in `.env.local` über `LOCAL_TCP_PORT`, `LOCAL_TCC_PORT` und `LOCAL_TAG_APP_PORT` geändert werden.

Der TAG-App-Port wird standardmäßig an alle Host-Netzwerkschnittstellen
(`LOCAL_TAG_APP_BIND_ADDRESS=0.0.0.0`) gebunden und ist dadurch grundsätzlich
auch von Geräten im selben WLAN erreichbar. Ermittle auf dem Entwicklungs-PC
seine WLAN-IPv4-Adresse mit `ipconfig` und öffne dort zum Beispiel
`http://<WLAN-IPv4>:5173/tag/ab12cd`. Die Windows-Firewall kann eingehende
Verbindungen weiterhin blockieren; erlaube bei Bedarf TCP-Port `5173` nur im
privaten Netzwerk. Für lokalen Zugriff ausschließlich auf diesem PC kann
`LOCAL_TAG_APP_BIND_ADDRESS=127.0.0.1` in `.env.local` gesetzt werden. TCP,
MySQL und andere Dienste werden durch diese Einstellung nicht zusätzlich
freigegeben.

Der TCC-Container proxyed `/tcp/*` intern an `tag-control-plane:8000`. Browseranfragen bleiben dadurch gegen `http://localhost:5174` same-origin; Cookies und CSRF-Verhalten können ohne lokale CORS-Ausnahme manuell geprüft werden. Für den separaten Host-Vite-Betrieb bleibt das Proxyziel standardmäßig `http://localhost:8080`.

## Automatisierte TCP-/MySQL-Tests

Der folgende Befehl verwendet ausschließlich die getrennte synthetische Datenbank
`LOCAL_MYSQL_TEST_DATABASE` (Vorgabe: `myqr24_test`). Er stellt die Datenbank bei
bereits vorhandenem MySQL-Volume sicher, führt `migrate:fresh` **nur** gegen diese
Testdatenbank aus und startet anschließend die Laravel-/MySQL-Tests:

```powershell
npm run local:test
```

Der Lauf prüft derzeit die Audit-Persistenz mit Korrelations-ID, rekursive
Secret-/Credential-Redaktion, Transaktionsrollback bei einer fehlgeschlagenen
Mutation sowie die Health-Endpunkt-Korrelation. Die manuelle Datenbank
`LOCAL_MYSQL_DATABASE` wird dabei nicht zurückgesetzt.

Die TAG-App- und Access-API-Tests sowie der Produktionsbuild lassen sich
separat aus dem Repository-Root ausführen:

```powershell
npm run test:app
npm run build:app
```

Die Access-API-Unit-Tests verwenden ausschließlich lokale Test-Doubles; sie
starten keinen zusätzlichen API-Worker. Die Docker-Variante mit echtem
Wrangler-Worker, D1/R2-Seed und Edge-Router-Smoke wird über
`start-cloudflare-test-env.ps1` gestartet.

Für einen Produktionsbuild der PWA im Docker-Testcontainer:

```powershell
.\test\00-Test-Scripts\deploy-tag-app-docker.ps1
```

Das Skript baut die TAG-App mit den lokalen Fixtures, startet den separaten
Compose-Service `tag-app-pwa` und prüft Startseite, Deep Link, Manifest,
Service Worker sowie beide Installationsicons. Der Dev-Server auf Port `5173`
bleibt davon unabhängig. Die PWA-Preview verwendet HTTP; eine Installation auf
einem Mobilgerät benötigt HTTPS und muss daher über ein HTTPS-Deployment oder
einen HTTPS-Tunnel erfolgen.

Um alle lokalen Compose-Dienste samt Cloudflare-Profil und PWA ohne Build-Cache
neu zu bauen und neu zu erstellen, anschließend Seed und Smoke-Tests auszuführen:

```powershell
.\test\00-Test-Scripts\rebuild-local-docker.ps1
```

Das Skript erhält benannte Daten-Volumes (einschließlich MySQL- und Worker-Daten)
und führt kein Cloudflare-Remote-Deployment aus. Vorab lässt sich die Compose-
Konfiguration ohne Änderungen prüfen:

```powershell
.\test\00-Test-Scripts\rebuild-local-docker.ps1 -DryRun
```

Zusätzlich startet der Testlauf den Compose-internen Private-Codec. Die
dedizierten TCP-Integrationstests aktivieren den HTTP-Driver nur testlokal und
prüfen die 6-/8-/10-stellige Reservierung über den echten Worker. Der
Standardtestdriver bleibt der secret-freie Fake.

## Umgebung anhalten

```powershell
.\test\10-test-local\scripts\stop-local-test.ps1
```

Der Befehl entfernt Container und Netzwerk, behält aber die benannten lokalen Volumes. Datenbankdaten bleiben damit für den nächsten manuellen Start erhalten.

## Lokale Daten vollständig zurücksetzen

> **Achtung:** Dieser Vorgang löscht alle Datenbank-, TCP-Storage-, TCC- und TAG-App-Dependency-Volumes dieser lokalen Testtopologie endgültig.

```powershell
.\test\10-test-local\scripts\reset-local-test.ps1
```

Zur nicht-interaktiven Ausführung, etwa bei einem lokalen Testlauf:

```powershell
.\test\10-test-local\scripts\reset-local-test.ps1 -Force
```

## Skripte und Verwendung

| Skript | Zweck | Noch erforderlich? |
| --- | --- | --- |
| `test/00-Test-Scripts/start-cloudflare-test-env.ps1` | startet den gesamten lokalen Stack inklusive TAG Application API, Media Signer, Edge Router, D1/R2/KV-Seed und Smoke-Tests | **Ja, zentraler Einstieg für die vollständige Umgebung** |
| `test/00-Test-Scripts/reset-cloudflare-test-data.ps1` | löscht nur den Cloudflare-Testzustand und baut die initialen Seed-Daten wieder auf | **Ja, für Datenchaos nach Tests** |
| `test/10-test-local/scripts/start-local-test.ps1` | startet TCP, TCC, Codec und TAG-App ohne Cloudflare-API-Profil | Ja, für leichte TCP-/TCC-/UI-Tests |
| `test/10-test-local/scripts/reset-local-test.ps1` | löscht alle lokalen Compose-Volumes inklusive MySQL | Ja, für einen vollständigen Neuanfang |
| `test/10-test-local/scripts/test-local-test.ps1` / `npm run local:test` | TCP-/MySQL-Testlauf in Docker | Ja |
| `test/00-Test-Scripts/deploy-tag-app-docker.ps1` / `npm run local:pwa` | baut das statische nginx-PWA-Image, startet es, richtet den Edge-Redirect darauf aus und prüft Manifest, Deep Link und `/api`-Proxy | Ja, echter PWA-Nachweis ohne Vite |
| `test/10-test-local/scripts/edge-chain.mjs` / `npm run local:chain` | prüft die Browser-Kette Edge-`302` → Session → Content → Item-Medien über Dev-Server oder PWA-Image (`APP_BASE_URL`, `CHECK_PUBLISHED`) | Ja, ersetzt manuelles Durchklicken |
| `test/10-test-local/scripts/mirror-staging-tags.mjs` / `npm run local:mirror` | spiegelt veröffentlichte Staging-TAGs über `/api/local/import` in die lokale Projektion (`--replace` erzwingt) | Optional, für lokal fehlende IDs |
| `test/00-Test-Scripts/test-edge-router.ps1` | führt die Edge-Router-Unit-Tests aus | Ja, unabhängig vom Docker-Start |
| `test/00-Test-Scripts/start-codec-worker.ps1` | startet den Codec-Worker auf dem Host unter `127.0.0.1:8788` | Optional; nicht gleichzeitig mit dem Compose-Codec starten, da beide Port `8788` belegen |
| `test/10-test-local/scripts/start-tag-control-plane.sh` | interner TCP-Container-Entrypoint | Ja, wird von Compose verwendet |
| `test/10-test-local/scripts/run-tag-control-plane-tests.sh` | interner TCP-Test-Entrypoint | Ja, wird von `npm run local:test` verwendet |
| `test/10-test-local/scripts/cloudflare-test-data.ps1` | gemeinsame Seed-/Compose-/Secret-Helfer inklusive Routing-SQL aus der API-Projektion | Ja, wird von Start- und Reset-Skript verwendet |
| `test/10-test-local/scripts/app-api-smoke.mjs` | prüft Public-/PIN-Zugang, D1/R2-Content, Item-Medien und fail-closed Media Signer | Ja, wird vom Startskript ausgeführt |

`start-cloudflare-test-env.ps1` ruft bewusst `start-local-test.ps1` auf, damit TCP/TCC/TAG-App weiterhin auch ohne Cloudflare-API gestartet werden können. Die älteren Einzelskripte bleiben deshalb erhalten.

## Logs und Status

```powershell
docker compose --env-file test/10-test-local/.env.local -f test/10-test-local/compose.yaml ps

docker compose --env-file test/10-test-local/.env.local -f test/10-test-local/compose.yaml --profile cloudflare logs --follow

docker compose --env-file test/10-test-local/.env.local -f test/10-test-local/compose.yaml --profile cloudflare logs --follow tag-app-api edge-router tag-media-signer
```

## Abgrenzung zu automatisierten Tests und Staging

Diese Umgebung ist für manuelle Exploration, lokale Smoke-Tests und komplexe Tests mit synthetischen Daten geeignet, darunter:

- TCP-/MySQL-Migrationen, Transaktionen und Sperrverhalten;
- TCP↔TCC-API-Contracts über den lokalen same-origin `/tcp`-Proxy;
- AuthZ-, CSRF-, Audit- und negative Tests;
- Browser-Smoke-Tests gegen lokale Services;
- lokale Worker-/Edge-Adaptertests mit Fakes oder Emulation;
- manuelle TAG-App-UI- und Deep-Link-Tests mit synthetischen Fixtures.

Die bestehende Topologie unter `tools/local-php-mysql/` bleibt separat. Sie ist ein schlanker, reproduzierbarer MySQL-Integrationstest-Runner und soll nicht auf manuelle Persistenz oder HTTP-Bedienung erweitert werden.

Ein Staging ist weiterhin erforderlich für Nachweise mit realen Betriebsabhängigkeiten:

- Cloudflare Worker, KV, Pages, DNS, TLS, CORS, Cache und Rate Limits;
- echte, least-privilege Publish-/Unpublish-Tokens;
- Dogado PHP-/MySQL-/Cron-/Queue-Kompatibilität;
- reale Deployment-, Backup-/Restore- und Observability-Nachweise;
- Staging-End-to-End-Abnahmen.

Lokale Tests validieren Implementierung und Verträge mit Fakes. Staging validiert die Integration mit bestätigten externen Ressourcen.
