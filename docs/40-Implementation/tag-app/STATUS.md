# Implementierungsstatus: TAG-App

**Letzte Bewertung:** 2026-12-09
**Statusregeln:** [`README.md`](README.md)
**Fachliche Stories:** [`10-USER-STORIES.md`](10-USER-STORIES.md)

## Arbeitspakete

| ID | Arbeitspaket | Iteration | Status | Abhängigkeit / erwartete Evidenz |
| --- | --- | --- | --- | --- |
| APP-WP-01 | TAG-App-Implementierungsnachweis und Rückverfolgbarkeit | APP-I01 | implemented | Dokumente in `docs/40-Implementation/tag-app/` |
| APP-WP-02 | Öffentliche Routen, Pages-Deep-Link und Staging-PWA | APP-I01 | implemented | APP-TC-ROUTE-001 bis APP-TC-ROUTE-003, Pages-Aufruf |
| APP-WP-03 | Öffentlicher Fixture-Adapter und fail-closed Fehlerzustand | APP-I01 | implemented | APP-TC-ADAPTER-001 bis APP-TC-ADAPTER-003 |
| APP-WP-04 | Typisierte öffentliche Vault-Darstellung | APP-I01 | implemented | APP-TC-VAULT-001 bis APP-TC-VAULT-003 |
| APP-WP-05 | Öffentliche PWA-App-Shell und Cache-Grenzen | APP-I01 | implemented | APP-TC-PWA-001 bis APP-TC-PWA-003 |
| APP-WP-05A | Hochzeits-Vault-Demo: Tabs, Galerie, Dokumente und Zugangscode-UX | APP-I01A | implemented | `trauung1`, `fest2026`, `menue202`, Adaptertests und App-Build |
| APP-WP-06 | Kontrollierte Router→PWA-Staging-Integration | APP-I02 | blocked | aktiver Worker und tatsächlich gebundener KV-Namespace |
| APP-WP-06A | Gemeinsame PWA-Navigation, integrierter Scan und lokale Berechtigungspräferenzen | APP-I02A | planned | APP-TC-PERMISSION-001 bis APP-TC-PERMISSION-004, keine fachliche Autorisierung im Client |
| APP-WP-06B | Lokale React-/D1-/Access-Runtime, operative Contentprojektion und tokenbasierte Medienfreigabe | APP-I02B | implemented-local | `tag-edge-d1-routing-v1`, `tag-app-access-v1`, Hono Application API, flache D1-Contentmigration, 31 TAG-App-Tests, Docker-Cloudflare-Smoke für API/Edge und Dry-Runs; keine reale Mutation |
| APP-WP-07 | Öffentliche Application API, D1/R2 und Sichtbarkeiten | APP-I03 | planned | APP-TC-API-*, APP-TC-PERMISSION-005 bis APP-TC-PERMISSION-007, getrennte Staging-Ressourcen |
| APP-WP-08 | Owner-Authentisierung, Vault-Verwaltung und Audit | APP-I04 | planned | APP-TC-OWNER-*, API und Session-Modell |
| APP-WP-09 | Lost & Found, TAG Chat und Moderation | APP-I05 | planned | APP-TC-CHAT-*, Besucher-/Owner-Sessions |
| APP-WP-10 | TAG Guestbook und Medienpipeline | APP-I06 | planned | APP-TC-GUESTBOOK-*, Upload-/Queue-Fluss |
| APP-WP-11 | Check-ins, Collections, Campaigns und Datenschutz | APP-I07 | planned | APP-TC-CHECKIN-*, GeoFence- und Credit-Policy |

## Aktueller Staging-MVP

| Bereich | Implementierter Stand | Bewusste Grenze |
| --- | --- | --- |
| Öffentliche Route | React Router stellt `/`, `/tests` und `/tag/:tagId` dar; der Header trägt den Linkbutton „Tests“, die Testseite den Rückweg zur Startseite | keine Router- oder Berechtigungsentscheidung im Client |
| Pages-Deep-Link | `_redirects` sichert `/tag/*`; `/tests` und `/` beantwortet Pages als SPA-Route mit der App-Shell (`200`, ohne Redirect); `deploy-pages-staging.ps1` prüft `/tests` nach jedem Deploy ohne Redirect-Follow | weitere öffentliche Routen müssen bewusst geprüft werden; ein `200`-Rewrite auf `index.html` erzeugt `308 → /` |
| Testfälle | `/tests` listet die Staging-Testfälle als externe Links auf die Scan-Domain (`src/config/scanOrigin.ts`: Fassade → `s.myqr24.com`, lokal → `localhost:8786`) | Der Edge Router stellt die Signatur aus; die App kann sie nicht selbst erzeugen, interne `/tag/`-Links bleiben der Fehlerpfad |
| Datenzugriff | `services/tagContentView.ts` lädt `/api/v1/tags/{id}/content` über die Access-API derselben Origin (Bootstrap-Signatur → Session-Cookie); `fixtures` bleibt ein expliziter Offline-Modus | keine zweite Datenquelle im Client, keine Signaturprüfung im Browser |
| Fehlerdarstellung | ungültige oder unbekannte IDs liefern eine neutrale Nicht-verfügbar-Ansicht | nicht gleichbedeutend mit serverseitiger Sichtbarkeitsprüfung |
| Vault | typisierte öffentliche Blöcke: Hero, Text, Callout, Galerie, Dokumente und externer Link; Hochzeits-Fixtures mit Tabs und Einzelbild-Öffnung | nur nicht sensible Staging-Daten; keine private Sichtbarkeitsentscheidung im Client |
| Hochzeits-Demo | `trauung1` mit Galerie, Speisekarte, Einladung, angekündigtem Dankeschön und lokaler Zugangscode-/Upload-UX; `fest2026` ohne Gastuploads; `menue202` als Dokumentvariante | Zugangscode wird nicht geprüft, Uploads leben nur im Browser, Download- und Löschrechte sind nicht serverseitig autorisiert |
| PWA | Manifest, Icon, Produktions-Service-Worker, minimaler Shell-Cache und Installationsstatus im Footer jeder Seite (`InstallStatus`, Anleitung plattformspezifisch für Desktop, Android und iOS) | keine Offline-Tag-Daten oder privaten Cache-Inhalte |
| Gestaltung | Farben, Schriften und Formen wie die home-app (2026-12-18): Tokens in `src/styles.css`, Standardpalette in `rendering/palette.ts`, Doku in `docs/50-Design/app-design` | TAG-Themes aus Nutzdaten behalten Vorrang; eigene TAG-Paletten folgen |
| Verwaltungsrouten | Alles unter `/accounts` (Tags, Sammlung, Zahlungen, Einstellungen, Benachrichtigungen) hinter einer Guard-Route; TAG-Bereiche `content`, `ownership`, `settings`, `dashboard` als Platzhalter-Vorschau | Alt-Pfade entfernt; Platzhalter laden und speichern nichts |
| Staging-Pages | `app-staging.myqr24.com` ist eine Worker-Custom-Domain (`app-edge`): PWA und `/api/*` same-origin, kein CORS | weitere Custom Domains müssen bewusst ergänzt werden |
| API / Owner / weitere Features | nicht vorhanden | als `planned` geführt |

## Story-Status

| Story | Kurzbezeichnung | Iteration | Status |
| --- | --- | --- | --- |
| APP-US-001 | Öffentliche TAG-Zielroute öffnen | APP-I01 | implemented |
| APP-US-002 | Direkte TAG-Deep-Links auf Pages öffnen | APP-I01 | implemented |
| APP-US-003 | Öffentliche Tag-View-Daten über Adapter laden | APP-I01 | implemented |
| APP-US-004 | Nicht verfügbare öffentliche TAGs fail-closed darstellen | APP-I01 | implemented |
| APP-US-005 | Öffentliche PWA-App-Shell installieren und offline starten | APP-I01 | implemented |
| APP-US-006 | Router→PWA-Staging-Übergang prüfen | APP-I02 | blocked |
| APP-US-010 | Öffentlichen Vault-Inhalt ansehen | APP-I01 | implemented |
| APP-US-011 | Typisierte öffentliche Vault-Blöcke sicher rendern | APP-I01 | implemented |
| APP-US-012 | Öffentliche Galerie und Medien zugänglich anzeigen | APP-I03 | planned |
| APP-US-013 | Freigegebene externe Links sicher öffnen | APP-I01 | implemented |
| APP-US-014 | Öffentliche Sichtbarkeit serverseitig durchsetzen | APP-I03 | planned |
| APP-US-015 | Öffentliche Inhalte cache-sicher widerrufen | APP-I03 | planned |
| APP-US-016 | Hochzeits-Vault als öffentliche Galerie und Dokumentansicht darstellen | APP-I01A | implemented |
| APP-US-017 | Zugangscode- und Upload-UX als explizit nicht persistente Staging-Demo darstellen | APP-I01A | implemented |
| APP-US-018 | Gast- und Owner-Sessions für Upload, eigene Löschung und autorisierte Downloads durchsetzen | APP-I03 | planned |
| APP-US-020 bis APP-US-025 | Owner- und Inhaltsverwaltung | APP-I04 | planned |
| APP-US-030 bis APP-US-035 | TAG Chat und Lost & Found | APP-I05 | planned |
| APP-US-040 bis APP-US-044 | TAG Guestbook | APP-I06 | planned |
| APP-US-050 bis APP-US-056 | Check-ins, Collections und Campaigns | APP-I07 | planned |
| APP-US-060 bis APP-US-063 | gemeinsame Navigation, integrierter Scan und Berechtigungszentrum | APP-I02A | planned |
| APP-US-064 bis APP-US-065 | serverseitige Capabilities und datensparsame Scan-Speicherung | APP-I03 | planned |

## Lokaler Pages-/R2-v1-Slice

- React Pages liefert wieder `/tag/*` als App-Shell. `TagPage` verwendet im normalen Pfad nur den D1-/Access-Bootstrap; Fixtures bleiben ein expliziter Testmodus.
- `workers/app-api.ts` verwendet Hono mit typisierten Bindings und prüft Bootstrap, Session, D1-Status, Access-Version und Scope vor dem Lesen der aktuellen Tag-/Element-JSONs aus R2. Der R2-Pfad wird ausschließlich aus dem numerischen TAG-PK und den D1-Dateinamen abgeleitet. Element-Payloads kommen aus R2; Item-Mitgliedschaft und Anzeigefelder kommen aus D1. Zentrale Hono-Fallbacks und Middleware erhalten neutrale Fehler sowie `no-store`/`nosniff` auch an den HTTP-Grenzen.
- `database/0002_tag_content.sql` modelliert genau einen aktuellen Contentstand pro TAG: numerischer TAG-PK, Base36-Suchindex, Elemente, 52-Bit-Items, relationale Mitgliedschaft, Varianten sowie Range-/Global-Beschreibungen. Migration `0005` erlaubt gleiche Dateinamen bei verschiedenen Content-IDs. Der Worker unterstützt lokal API-Key-geschützte Originaluploads für Bilder/Dokumente, sessiongeschütztes Original-Lesen und explizites Bild-Delete; Small-/Medium-Varianten, Owner-/Gast-Upload, Dokument-Delete und Cleanup bleiben offen.
- `database/main.sql` ist der vollständige, nicht-destruktive Snapshot des aktuellen D1-Schemas für die spätere Erstinstallation einer leeren Datenbank. Er wird automatisiert gegen das Ergebnis von `0001`/`0002`/`0003`/`0005` getestet; der Dev-Reset `0004` ist bewusst ausgeschlossen und `main.sql` ist nicht auf bestehende, bereits migrierte Datenbanken anzuwenden.
- `workers/app-api.local.ts` und `workers/local-seed.ts` bilden die lokale Docker-Testumgebung; Upload-/Lese-/Delete-Routen sind im Application API Worker registriert. Migration `0005` und Secret `TAG_CONTENT_API_KEY_S01` müssen vor einem Staging-Deployment separat auf der Zielumgebung angewendet/eingerichtet werden.
- PIN-Prüfung verwendet **PBKDF2-HMAC-SHA-256** über Web Crypto (`workers/pin-hash.ts`): 100 000 Iterationen, 16-Byte-Salt, 32-Byte-Ausgabe, serverseitiger Pepper `APP_PIN_PEPPER_S01`, Bindung an die TAG-ID, gespeichert als `pbkdf2-sha256$<iterationen>$<salt-base64url>$<hash-base64url>`. Sie sperrt pro TAG/Client-Signal nach fünf Fehlversuchen für 15 Minuten. Argon2id via `hash-wasm` ist verworfen: die Worker-Runtime verbietet `WebAssembly.compile` zur Laufzeit (`Wasm code generation disallowed by embedder`), weshalb `/api/verify-pin` mit `500` antwortete. Der Media-Signer erhält nur den vom Application API autorisierten und abgeleiteten Objekt-Key und bleibt vor dem W3D-Credential-Gate fail-closed.
- `test/app-api.test.ts`, `tagAccessService.test.ts`, `database-schema.test.mjs`, `content-id.test.ts`, `content-paths.test.ts`, `pin-hash.test.ts` und `tag-test-admin-pin.test.ts` decken Public-/PIN-Sessions, Widerruf, numerische Content-IDs, R2-Pfadableitung, Schema-Constraints, Medien-Signing, Hono-Routinggrenzen, Request-Validierung, PIN-Hashformat/-Verifikation und neutrale Fehler lokal ab. Reale D1-/R2-/Pages-/Service-Binding-Deployments bleiben externe Gates.
- Staging-Nachweis (2026-12-09, `app-staging.myqr24.com` über den Fassaden-Worker `myqr24-app-edge-staging`): `https://s.myqr24.com/t/nk6tfgiery` → `302` mit signiertem Bootstrap (`mode=pin_required`, `av=1`, `rv=2`, `nonce`, `exp`, `sig`); falscher PIN → `404` (neutral), richtiger PIN → `200` `{"status":"authorized","mode":"pin"}` mit `myqr24_tag_access` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`, `Max-Age=2592000`); anschließend `GET /api/v1/tags/nk6tfgiery/content` → `200`; `POST …/access/public` auf demselben PIN-TAG → `404`. Der PIN-Hash liegt in D1 (`tag_pin_credentials`, `pin_version 2`), `tag_routing.protection_mode = pin_required`.
- **Nachweis (2026-12-17, Session-Modell 1.2):** Test-PIN `246813` für `nk6tfgiery` neu gesetzt (gleicher Wert, `pin_version 2 → 3`, `session_ttl_seconds 2592000`); die zwei laufenden PIN-Sessions wurden widerrufen (`revoked_at`). Scan `https://s.myqr24.com/t/nk6tfgiery` → `302` mit `mode=pin_required&av=1&rv=2`; `POST /api/verify-pin` mit `246813` → `200` mit Cookie **je TAG** `myqr24_tag_access_nk6tfgiery` **und** Scan-Quittung `myqr24_tag_scan_nk6tfgiery` (`scanStored: true`, `ttlSeconds 2592000`); `GET /api/v1/tags/nk6tfgiery/content?elements=true&items=true&viewAs=guest` → `200` (9 836 B); falscher PIN → `404` neutral; `POST …/access/public` → `404`. Worker `myqr24-tag-app-api-staging`, Version `88a8d639-043c-4f00-b050-e82356c07dfd`; Migrationen 0003 (Beiträge) und 0004 (PIN-Session-Policy) angewendet.

## Lokale Docker-Browserstrecke

- **Datenquelle:** `apps/tag-app/workers/local-seed.ts` schreibt vier Fixtures über die echten Bindings (`APP_DB`, `PRIVATE_CONTENT`): `ab12cd` (Revision 8, Bestand der bisherigen Smoke-Tests), `htalck1wk3` (public, Hero/RichText/Galerie/Dokumente/externer Link), `7vm5m66gvt` (PIN `246813`, Galerie `shared`) und `h3hv59rxds` (PIN `135791`, Einzelbild). Die PINs sind TAG-gebunden; `246813` öffnet `h3hv59rxds` nicht. `PROTECTED_TAG_IDS` verhindert, dass ein Fixture die publizierten TAGs (`g3brcxowbb`, `nk6tfgiery`, `56cvus01p4`) überschreibt.
- **Bilder:** Items werden als echte PNGs ins R2 geschrieben (`zlibStored`-Deflate im Worker, keine Zusatzabhängigkeit). Sie laufen über `GET /api/v1/tags/{id}/items/{contentId}/media` (R2, ohne Signer); nur `POST /api/get-image-url` bleibt fail-closed.
- **Fassade:** Die PWA ruft `/api/*` auf ihrer eigenen Origin auf. Lokal übernehmen das der Vite-Proxy (`server.proxy`/`preview.proxy`) bzw. das nginx-PWA-Image (`apps/tag-app/Dockerfile.pwa`, `location /api/`); in Staging `app-edge`.
- **Redirect:** `wrangler.local.toml` erlaubt `http://localhost:…` nur über `ALLOW_INSECURE_PAGES_REDIRECT` (Loopback, `TC-PAGES-002`). Der Codec-Container schreibt keine `.dev.vars` mehr, sonst überschreibt er die Secrets des Scan-Workers.
- **Nachweis (2026-12-09):** `npm run local:chain` grün für `ab12cd`, `htalck1wk3`, `7vm5m66gvt`, `h3hv59rxds` gegen Dev-Server (5173) und nginx-Image (4174); `CHECK_PUBLISHED=1` zusätzlich grün für `g3brcxowbb` (9 Blöcke, 6 Items/Medien inkl. PDF), `56cvus01p4`, `nk6tfgiery`. `app-api-smoke.mjs` deckt Public-Session, falschen/fremden PIN (`404`), richtigen PIN (`200`) und PNG-Item-Medien ab.

### Aufgelöster Blocker: APP-BLK-001 (2026-12-09)

Die ursprüngliche Beschreibung traf die Ursache nicht: KV-Namespace und Scan-Route waren in Ordnung, der `302` zeigte bereits signiert auf `https://app-staging.myqr24.com/tag/{tagId}`. Die Fassade lieferte trotzdem die alte statische Testseite, weil das **Pages-Production-Deployment** seit zwei Monaten unverändert war.

**Ursache:** `wrangler pages deploy` verwendet ohne `--branch` den aktuellen Git-Branch (`main`). Der Production-Branch von `myqr24-staging-test-pwa` ist aber `staging`. Jeder Deploy entstand daher als **Preview** unter `main.myqr24-staging-test-pwa.pages.dev`, während `PAGES_ORIGIN` der Fassade auf die unveränderte Production-Domain zeigte.

**Fix:** `deploy:staging` in `apps/tag-app/package.json` erzwingt `--branch staging --commit-dirty=true`. `test/20-test-staging/deploy-pages-staging.ps1` prüft den Branch vorab und weist nach dem Upload Production-Domain und Fassade per Read-back nach (Titel `myQR24 TAG`, `/assets/index-*.js` mit `application/javascript`; ein `200` allein genügt nicht, weil unbekannte Assets den SPA-Fallback `200 text/html` erhalten). Staging braucht kein Preview-Deployment; die bewusste Rückkehr auf Preview ist bei `PAGES_ORIGIN` in `apps/tag-app/wrangler.app-edge.toml` dokumentiert.

**Nachweis (2026-12-09):** Production-Deployment `d0aa1c98-d063-4bac-8e46-a5cb2ac2d165` (Branch `staging`, Commit `b5f3155`). `https://s.myqr24.com/t/g3brcxowbb` → `302` mit Signatur → `POST /api/v1/tags/g3brcxowbb/access/public` `200` → `GET …/content?elements=true&items=true` `200` (3 Elemente `image`, `gallery`, `document`, 1 Item) → `/tag/g3brcxowbb` `200` mit `myQR24 TAG`. PIN-Fall `nk6tfgiery`: falscher PIN `404` neutral, `246813` `200` mit Cookie, Content `200` (9 422 B).

### Betriebsbefund: PWA-Installation (2026-12-09)

Nach dem Entfernen des Launcher-Icons bot Chrome weder „App installieren" noch „Zum Startbildschirm hinzufügen" an. Die Serverseite war dabei vollständig in Ordnung: Manifest `200 application/manifest+json`, Icons 192×192 und 512×512 als echte PNGs, HTTPS, keine `Content-Security-Policy` und kein `X-Frame-Options`.

**Ursache:** Die App war nie deinstalliert. Chrome führte sie weiterhin als **WebAPK**; entfernt worden war nur die Verknüpfung auf dem Startbildschirm. Solange die Registrierung besteht, zeigt Chrome kein Installationsangebot — und „Zum Startbildschirm hinzufügen" fehlt ebenfalls, weil die App schon als installiert gilt. Die App selbst war über die App-Übersicht des Launchers weiterhin startbar.

**Zur Historie der App-Identität:** Sie war über alle Fassungen identisch. Die erste statische Test-PWA (`fa7a8eb`) hatte `start_url: "/"`, keinen `scope` und nur ein SVG-Icon, die React-Fassung (`dfc3852`) `start_url: "/"` und `scope: "/"`. Ohne `id` leitet Chrome die Identität aus `start_url` ab — beide ergaben deshalb `https://app-staging.myqr24.com/`. Die neue App war aus Chromes Sicht also dieselbe App, nicht eine Neuinstallation.

**Umgesetzt:**

- `apps/tag-app/public/manifest.webmanifest`: **`"id": "/"`** entspricht exakt dem bisherigen impliziten Wert, ändert die Identität also nicht — und macht `start_url` erstmals gefahrlos änderbar. Neu außerdem `start_url: "/?source=pwa"`, `display_override`, `dir`, `categories`, `prefer_related_applications: false`. Bewusst **kein** `purpose: "maskable"`: Das Motiv reicht bis an die abgerundeten Ecken und läge außerhalb der Safe-Zone.
- `apps/tag-app/public/_headers` (neu): Manifest als `application/manifest+json` mit `no-cache`, Service Worker `no-cache` plus `Service-Worker-Allowed: /`, Icons eine Woche Cache.
- `apps/tag-app/public/service-worker.js`: Cache `v4`, `qr-icon.png` (1,2 MB) nicht mehr im Precache, jede Shell-Ressource einzeln per `cache.add` (ein Fehlschlag bricht die Installation nicht mehr ab).
- `apps/tag-app/index.html`: Favicon auf `/qr-icon-192.png` umgestellt; `qr-icon.png` bleibt unverändert als Quelldatei abrufbar.
- `apps/tag-app/src/pwa/installState.ts` (neu): reine Entscheidungslogik (`installed`, `webview`, `promptable`, `ios-manual`, `browser-menu`) inklusive WebView-/iOS-Safari-Erkennung und der Deinstallations-Anleitung.
- `apps/tag-app/src/pwa/install.ts` (neu): `useInstallPrompt` fängt `beforeinstallprompt` ab und beobachtet `display-mode`/`appinstalled`.
- `apps/tag-app/src/components/InstallPrompt.tsx` (neu): rendert in `installed` **nichts** und bietet den Installations-Button nur bei echtem Prompt.
- `test/20-test-staging/check-pwa-installability.ps1` (neu): prüft Manifest-Content-Type, `id`-Stabilität, `start_url` innerhalb `scope`, echte PNG-Maße aus dem IHDR-Kopf, `192`/`512`, Service Worker als JavaScript und die HTML-Referenzen — auf Fassade und Pages-Domain.

**Nachweis (2026-12-09):** `npm run deploy:staging` grün, `_headers` mitdeployt. `check-pwa-installability.ps1` meldet für `https://app-staging.myqr24.com` und `https://myqr24-staging-test-pwa.pages.dev` jeweils `OK`; Manifest `Content-Type: application/manifest+json`, `Cache-Control: no-cache`, `"id": "/"`, `"start_url": "/?source=pwa"`, Icons `192x192` und `512x512` als echte PNGs. `npm test --workspace=@myqr24/tag-app` 158 Tests grün (davon 21 neu: `installState.test.ts` 11, `InstallPrompt.test.tsx` 6, `service-worker-shell.test.ts` 4).

### Icon-Refresh aus dem Design-Master (2026-12-18)

- Der Design-Master liegt **außerhalb der App**: `docs/50-Design/app-icons/assets/MyQR24-App-Icon-Master.png` (947×943 px, Alpha; die Kachel wird im Alpha-Kanal gemessen und füllt die Datei nahezu vollständig).
- Erzeugung und Verteilung sind zentral: `docs/50-Design/app-icons/scripts/make-icons.mjs` (`npm run icons:gen`) schreibt `gen-icons/`, `sync-icons.mjs` (`npm run icons:sync`) kopiert die fünf Dateien nach `apps/tag-app/public/` und `apps/home-app/public/brand/`. Die App enthält danach nur die PNGs – keine Design-Vorlagen, kein Generierungsskript.
- Dateinamen identisch in beiden Apps: `qr-icon-192.png` (15,6 KB), `qr-icon-512.png` (86,9 KB), `qr-icon-1024.png` (331,8 KB), `apple-touch-icon-180.png` (14,5 KB) und `maskable-512.png` (88,1 KB, **randlos**, über `--maskable-scale` verkleinerbar). `qr-icon-1024.png` ersetzt das frühere `qr-icon.png`; `_headers` und die Prüfskripte wurden angepasst.
- `apps/tag-app/public/manifest.webmanifest`: 192/512 mit `purpose: "any"` plus `maskable-512.png` mit `purpose: "maskable"`; `id`, `start_url`, `scope` unverändert.
- `apps/tag-app/index.html`: SVG-Favicon entfernt (das Design hat keinen Vektor); Favicon `qr-icon-192.png`, Apple-Touch `apple-touch-icon-180.png`.
- `apps/tag-app/public/service-worker.js`: Cache `myqr24-tag-app-shell-v7` (Icons liegen im `APP_SHELL`).
- `apps/tag-app/public/_headers`: Wochen-Cache für die Icons inklusive `maskable-512.png` und `apple-touch-icon-180.png`.
- Neuer Regressionstest `apps/tag-app/test/pwa-manifest.test.ts`: App-Identität, 192/512/`maskable`, echte PNG-Maße aus dem IHDR-Kopf, `maskable`/Apple-Touch deckend, übrige Icons transparent (`tRNS`-fähig), kein `icon.svg` mehr.
- `test/20-test-staging/check-pwa-installability.ps1`: prüft zusätzlich ein deklariertes `maskable`-Icon und dessen Alpha-Kanal (Farbtyp im IHDR).
- Bewusster Kompromiss: Das `maskable`-Icon ist randlos (Motiv 100 %); auf exakt runden Launcher-Masken werden die Kachelränder und die Klammernspitzen angeschnitten. Mit `npm run icons:gen -- --maskable-scale=0.92` lässt sich das Motiv bei Bedarf verkleinern.

## Blocker

| ID | Betroffener Bereich | Beschreibung | Auflösungskriterium |
| --- | --- | --- | --- |
| APP-BLK-002 | APP-I03 bis APP-I07 | Die Hono Application API und die operative D1-Contentprojektion existieren lokal. Die Migrationen `0003`/`0004`, Worker-Bereitstellung und `TAG_CONTENT_API_KEY_S01` sind noch nicht in Staging nachgewiesen; TCP-Publisher und Owner-/Gast-Sessions bleiben separat offen. | Migration/Secret nach Freigabe auf Staging anwenden und Smoke-Test ausführen; TCP-Publish sowie PIN-/Owner-/Gast-Upload später separat umsetzen. |
| APP-BLK-003 | APP-US-061 | Kamera- und QR-Scan-API-Verfügbarkeit ist Browser- und Geräteabhängig; eine PWA kann externe NFC-/QR-Links nicht plattformübergreifend garantiert direkt übernehmen. | Scanner mit manueller Eingabe als Fallback implementieren; App Links/Universal Links nur bei späterer nativer Hülle bewerten. |

## TAG-Verwaltung (Umsetzungsplan T0–T9, Stand 2026-12-12)

Die Verwaltung aus [`apps/tag-app/docs/Tag-App-Spezifikation.md`](../../../apps/tag-app/docs/Tag-App-Spezifikation.md) ist umgesetzt und auf Staging deployt. Plan und Evidenz: [`apps/tag-app/docs/Umsetzungsplan.md`](../../../apps/tag-app/docs/Umsetzungsplan.md).

| Baustein | Stand | Nachweis |
| --- | --- | --- |
| Shell, Seitenleiste, Sitzung (PKCE) | implementiert | `src/app/**`, `src/session/**`; Tests für `returnTo`-Allowlist, State-Mismatch, aktive Markierung. Labels und Reihenfolge kommen aus `SIDEBAR_GROUPS` (`src/app/Sidebar.tsx`), Test `src/app/Sidebar.test.tsx` |
| Migration 0002 (`tag_ownership`, `tag_entitlements`, `tag_quota_usage`, `tag_stats`, `tag_addons`, `tag_test_slots`, `tag_issuance(_counter)`, `payment_intents/events`) | angewendet auf `myqr24-stg-db` | `test/database-schema.test.mjs` (9 Fälle, inkl. Migrationsvergleich und Kinder-Erhalt) |
| `GET/POST /api/v1/tags`, `/issuance`, `/{id}`, `/{id}/dashboard`, `PATCH`, `DELETE`, `GET /tariffs`, `/purchase`, `/payments`, `/payments/simulate` | implementiert | `test/admin-*.test.ts` |
| „Meine Tags", Assistent, Detail mit **Struktur-Panels**, Tarife, Zahlungen, Einstellungen, Benachrichtigungen | implementiert | Komponententests über `renderToStaticMarkup` |
| Staging-Deploy (Worker + Pages), Smoke | erfolgreich | 6/6 Smoke-Prüfungen; E2E: Token 200 → Anlegen `active` → Kauf 1000 ct aus KV → Simulation `succeeded` |

**Umgesetzt (Kachel und Typwahl, 1.25, 2026-12-29):** Die TAG-Kachel hat **keinen** Hauptbutton mehr
(`Öffnen`/`Zahlung abschließen`/`Details` entfallen, Klick auf die Zeile öffnet das Detail) und die
Einstellungen sind ein **Zahnrad-Icon**; der Typ-Link ist entfernt. Der TAG-Typ wird **direkt in den
Einstellungen** gewählt (`#typ`, fünf Karten, `Typ speichern`); `PUT /api/v1/tags/{id}/type` führt
Reset und neuen Typ in einem Vorgang aus (`reset: true`), ohne `reset` → `409 reset_required`,
`tag_type_locked` entfällt. Tests: `TagCard.test.tsx`, `TagSettingsPage.test.tsx`,
`app-api-tag-type.test.ts`.

**Umgesetzt** (Spezifikation **1.28**, 2026-12-30): Anlegen in **einem** Schritt mit **Typwahl**
(`POST /api/v1/tags { name?, tagType }`, fünf Karten; Range-`tag_type` nur Fallback) und
**Kontingent je Tarif** (`tag-count`-Feature, Fallback `price-tiers`: Free 3 · Starter 10 · Standard 25 ·
Comfort 50 · Premium/All 100; Claims zählen nicht, `409 tag_limit_reached`). Davor (1.27): Anlegen aus
der Range mit atomarem `counter` und Codec-Encode, Assistent entfernt. (1.26): typabhängiges Menü,
Einstellungen als einziger Schreibort (`#profil`, `#typ`, `#betrieb`, `#zugang`, `#tarif`,
`#gefahrenzone`).

**Noch offen:** TAG-Speicher aus echter R2-Messung (T23), Übergabe-PIN (T24), TAG-Pakete (T25).
**Starttyp kommt beim Anlegen aus der Typwahl** (Range nur Fallback; beim Claim aus der Range). Neue IDs
entstehen aus `start + counter` per Codec-Encode (`tag_ranges.counter`, Migration 0013); Anlegen ist
**ein** Schritt ohne Typ-/Tarifwahl, Tarif liegt am Konto. TAG-App-Range-Daten (`scripts/tag-ranges/tag-ranges.json`, D1-Chargen) und
Router-Ranges (`apps/edge-router/config/ranges.json`) werden getrennt gepflegt –
**1:n**, mehrere Chargen je Router-Range; die Router-Range darf größer sein. Etappen **T16–T24** im
[`Umsetzungsplan`](../../../apps/tag-app/docs/Umsetzungsplan.md), Konzept in
[`doc/refinements/tag-detail-konfiguration.md`](../../../apps/tag-app/docs/refinements/tag-detail-konfiguration.md);
offen: **O-7** (Quelle der Menü-/Feldmetadaten), **O-8** (Tarifwechsel im Block), **O-9** (Ort der
Tarifwahl), **O-10** (Free-Test-Slot pro Konto).

**Nicht Teil:** öffentliches Rendering der TAG-Inhalte (Gast-Ansicht) – siehe [`apps/tag-app/docs/Tag-Rendering-Spezifikation.md`](../../../apps/tag-app/docs/Tag-Rendering-Spezifikation.md). Die Detailseite zeigt dafür bereits das Gerüst.

## Kamera-Scanner (Umsetzungsplan T15, Stand 2026-12-17)

| Baustein | Stand | Nachweis |
| --- | --- | --- |
| `/scanner` als **Lazy-Chunk** (`ScannerPage` + `jsQR`), Startseiten-Button, NFC deaktiviert | implementiert | `npm run build`: getrennte Chunks; `HomePage.test.tsx` |
| Cache v2 (`scans` + `captures`), gemeinsame Verbindung, 500er-Limit, „Gerät vergessen" leert beide | implementiert | `scanDb.ts`, `captureStore.test.ts`, `scanStore.test.ts` |
| Klassifizierung + WLAN-Parser (Escapes, nopass), **kein** Passwort im Cache | implementiert | `scanPayload.test.ts`, `wifiPayload.test.ts` |
| Kamera (Start auf Klick, Stream-Stopp, Foto-Fallback), nativer Decoder + `jsQR` | implementiert | `camera.ts`, `decoder.ts`, manuell auf iPhone/Android |
| Opt-ins (Auto-Sammlung nur angemeldet, Position lokal) + Positionsanzeige | implementiert | `prefs.test.ts`, `ScannerView.test.tsx`, `location.test.ts` |
| „TAG speichern" inkl. Login-Rückweg (`returnTo=/scanner`), fremde Links im neuen Tab | implementiert | `resultActions.test.ts`, `pkce.test.ts` |
| Scanlist „Weitere Scans", Sammlung mit Captures, Badge „unbekannt" | implementiert | `ScanListView.test.tsx`, `ScansView.test.tsx`, `scanRows.test.ts` |
| Smoke | erweitert | `scripts/smoke-admin.mjs`: `/scanner` liefert die Shell (Chunk lädt erst dort) |



### Sammlung „Meine Scans" (T14, abgeschlossen)

| Baustein | Stand | Nachweis |
| --- | --- | --- |
| Migration **0006** `account_collection_entries` (`id`, `(account_sub, url)` eindeutig, `url` 1…255, `added_at`; keine TAG-ID-Spalte, kein Fremdschlüssel) | angewendet | `test/database-schema.test.mjs` (0001–0006, Längen- und Eindeutigkeitsprüfung) |
| `GET/POST /api/v1/me/collections/scans`, `DELETE …/{id}` – **keine URL-Prüfung**, 255 Zeichen, 500 Einträge, `reachable` nur für Plattform-TAGs, kein Pruning | implementiert | `test/app-api-collections-scans.test.ts` (12 Fälle) |
| Gruppe **SAMMLUNGEN & SCANS** (`Meine Scans`, `+ Scan hinzufügen`), Routen `/accounts/collections/scans(/new)`; alle `/accounts`-Routen teilen eine Guard-Route, Alt-Redirects entfernt | implementiert | `src/app/Sidebar.test.tsx`, `src/App.tsx` |
| Sammlung als Favoritenliste (Merge mit Cache, Filter/Sortierung, Badge „Nicht erreichbar"), Formular ohne Prüfung | implementiert | `src/features/scans/**`, `src/pages/scans/**` |
| Scanlist ohne Konto-Schalter, nur „Scans verwalten: Login/Meine Sammlung" | implementiert | `src/pages/scanlist/ScanListView.test.tsx` |
| Smoke | erweitert | `scripts/smoke-admin.mjs`: Sammlung ohne Token `401`, `/accounts/collections/scans` liefert die Shell |

**Bekannte Einschränkungen:** „Mehr laden" nutzt den Cursor noch nicht im UI; Tag-IDs entstehen vorläufig lokal (Codec-Worker folgt); Tarif-Modell liegt in `src/tariff/` und wird in T4b nach `packages/tariff-model` gezogen.

## Aktualisierungsregel

Nach jeder Iteration:

1. werden Stories und Arbeitspakete mindestens auf `implemented` gesetzt, wenn Code und Testfälle vorhanden sind;
2. ergänzt `30-TRACEABILITY.md` Code-, Testdaten- und Evidenzreferenzen;
3. wird auf `verified` erhöht, wenn die zugehörigen automatisierten Tests, der App-Build und gegebenenfalls die Staging-Abnahme erfolgreich sind;
4. bleiben externe Abhängigkeiten als `blocked` sichtbar, statt sie durch lokale Fixtures zu verdecken.

`verified` für API-, Owner- oder private Feature-Stories setzt zusätzlich serverseitige Autorisierungs- und Cache-Tests voraus.
