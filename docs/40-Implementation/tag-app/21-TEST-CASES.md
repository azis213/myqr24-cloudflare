# Testfälle: TAG-App

**Teststrategie:** [`20-TEST-STRATEGY.md`](20-TEST-STRATEGY.md)  
**Stories:** [`10-USER-STORIES.md`](10-USER-STORIES.md)  
**Testdaten:** [`22-TEST-DATA.md`](22-TEST-DATA.md)

## Aktuelle APP-I01-Testfälle

| ID | Story | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-ADAPTER-001 | APP-US-003, APP-US-010 | Unit | veröffentlichte Fixture-ID laden | kanonischer `PublicTagView` wird geliefert | implemented |
| APP-TC-ADAPTER-002 | APP-US-004 | Unit | syntaktisch ungültige ID laden | `UnknownPublicTagError`, keine Ersatzansicht | implemented |
| APP-TC-ADAPTER-003 | APP-US-004 | Unit | unbekannte, formal gültige ID laden | `UnknownPublicTagError`, keine Detaildaten | implemented |
| APP-TC-ROUTE-001 | APP-US-001 | Build/Browser | Route `/tag/stagv001` aufrufen | `TagPage` verarbeitet den achtstelligen Routenparameter | implemented |
| APP-TC-ROUTE-002 | APP-US-002 | Pages/Browser | direkten Staging-Aufruf `/tag/stagv001` durchführen | Pages liefert App-Shell, anschließend öffentliche Ansicht | implemented |
| APP-TC-ROUTE-003 | APP-US-002 | Component | unbekannte Client-Route aufrufen | kontrollierte Weiterleitung auf `/` | implemented |
| APP-TC-VAULT-001 | APP-US-010 | Component | veröffentlichte View rendern | Tag-Kontext, Blöcke und öffentliche Feature-Hinweise sind sichtbar | planned |
| APP-TC-VAULT-002 | APP-US-011 | Static/Component | Renderer und Quellcode gegen ungeprüftes HTML prüfen | kein `dangerouslySetInnerHTML`; nur typisierte Blockzweige | implemented |
| APP-TC-VAULT-003 | APP-US-013 | Component | externen Link rendern | neuer Kontext mit `rel="noreferrer"` | planned |
| APP-TC-PWA-001 | APP-US-005 | Static/Build | Produktions-Bootstrap prüfen | Service Worker wird nur bei `import.meta.env.PROD` registriert | implemented |
| APP-TC-PWA-002 | APP-US-005 | Static | Service-Worker-Requestregeln prüfen | nur same-origin `GET`, keine `/api/`-Cachebehandlung | implemented |
| APP-TC-PWA-003 | APP-US-005 | Browser/Staging | Manifest, Icons und Service Worker auf Staging prüfen | installierbare öffentliche Shell (Manifest `application/manifest+json`, echte PNGs 192/512, Service Worker als JavaScript); keine dynamischen Tag-Daten im Cache | implemented |
| APP-TC-PWA-004 | APP-US-005 | Unit | Installationssignale zu einem Zustand auflösen | `installed` gewinnt immer, danach WebView-Sperre, dann `promptable`, zuletzt `ios-manual`/`browser-menu` | implemented |
| APP-TC-PWA-005 | APP-US-005 | Unit | User-Agent von WebViews und In-App-Browsern auswerten | Android-WebView, Facebook, Instagram und iOS-WebView erkannt; Android-Chrome, Android-Firefox, Samsung Internet und iOS-Safari nicht | implemented |
| APP-TC-PWA-006 | APP-US-005 | Component | Installationshinweis in allen fünf Zuständen rendern | `installed` rendert nichts; Button nur bei `promptable`; `browser-menu` nennt App-Übersicht, `chrome://webapks`, Einstellungen → Apps und Website-Daten | implemented |
| APP-TC-PWA-007 | APP-US-005 | Contract/Staging | Manifest-Identität prüfen | `id` ist `/` und bleibt es; `start_url` liegt in `scope`; eine Änderung von `start_url` erzeugt keine neue App | implemented |
| APP-TC-PWA-008 | APP-US-005 | Static/Build | App-Shell-Ressourcen prüfen | `qr-icon-1024.png` (~332 KB) ist nicht im Precache; jede Shell-Ressource wird einzeln gecacht (`cache.add`, nicht `cache.addAll`); das Manifest wird nicht cache-first bedient (Test `apps/tag-app/test/service-worker-shell.test.ts`) | implemented |
| APP-TC-NAV-001 | APP-US-002 | Unit | Scan-Origin für einen App-Host auflösen | Staging-Fassade → `https://s.myqr24.com`, Production-Fassade → `https://p.myqr24.com`, `*.pages.dev` → Staging, `localhost`/Loopback/private IPv4 → `http://<host>:8786`, unbekannter Host → Staging; `VITE_SCAN_ORIGIN` überschreibt alles (Test `src/config/scanOrigin.test.ts`) | implemented |
| APP-TC-NAV-002 | APP-US-002 | Unit | Scan-URL für eine TAG-ID bauen | `<scan-origin>/t/<tagId>` in Kleinschreibung; IDs außerhalb des Routing-Formats (6/8/10 Zeichen) werfen, statt einen wirkungslosen Pfad zu erzeugen | implemented |
| APP-TC-NAV-003 | APP-US-002 | Component | Testseite `/tests` rendern | Jede Karte ist ein externer Link auf `…/t/<tagId>`, kein `href="/tag/…"`; das Ziel wird ohne Protokoll angezeigt; Rückweg zur Startseite vorhanden (Test `src/pages/TestsPage.test.tsx`) | implemented |
| APP-TC-NAV-004 | APP-US-002 | Component | Startseite rendern | Startseite zeigt die Testfälle nicht mehr selbst, sondern verweist auf `/tests`; Fixture-Karten erscheinen nur im Fixture-Modus (Test `src/pages/HomePage.test.tsx`) | implemented |
| APP-TC-NAV-005 | APP-US-002 | Pages/Staging | `/tests` direkt aufrufen und neu laden | Beide Origins liefern `200` mit der App-Shell; `deploy-pages-staging.ps1` prüft das ohne Redirect-Follow (ein `200`-Rewrite auf `index.html` würde `308 → /` erzeugen) | verified-staging (2026-12-09) |
| APP-TC-PWA-009 | APP-US-005 | Component | Installationsstatus im Footer in allen fünf Zuständen rendern | Text und Farbton je Zustand; `installed` zeigt „App installiert“ statt zu verschwinden; `<details>` nur bei vorhandenen Schritten; Button nur bei `promptable` (Test `src/components/InstallStatus.test.tsx`) | implemented |
| APP-TC-PWA-010 | APP-US-005 | Unit | Installationsanleitung je Plattform auswählen | `browser-menu` nennt auf dem Desktop die Adressleiste und nicht `chrome://webapks`; auf iOS führt der Weg über Safari; iPad im Desktop-Modus gilt als iOS | implemented |
| APP-TC-PWA-011 | APP-US-005 | Component/Shell | Installationsstatus auf Startseite, Testseite und TAG-Ansicht prüfen | `useInstallPrompt` läuft genau einmal in der Shell; der Footer zeigt auf jeder Route denselben Zustand, inklusive `/tag/:tagId` | implemented |

`implemented` bedeutet hier: Testfall und/oder überprüfbarer Nachweis sind vorhanden. Für den Status `verified` der zugehörigen Story sind die gemäß Teststrategie geforderten automatisierten und Staging-Nachweise erforderlich.

## Lokale React-/D1-/Access-v1-Testfälle

| ID | Vertrag | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-ACCESS-001 | `tag-edge-d1-routing-v1` | Router/Unit | interner D1-Datensatz mit public/pin-Modus | 302 zur React-PWA mit zweckgebundenen `mode`/`av`/`rv`/`nonce`/`exp`/`sig`, ohne R2-Key | implemented-local |
| APP-TC-ACCESS-002 | `tag-app-access-v1` | API/Fake | Content ohne Session, public Bootstrap für PIN-TAG, manipulierte Parameter | neutral abgelehnt; kein Content oder Medienzugriff | implemented-local |
| APP-TC-ACCESS-003 | `tag-app-access-v1` | API/Fake | fünf falsche PINs je TAG/Client-Signal | PBKDF2-/Pepper-Prüfung, 15-Minuten-Sperre und neutrale Antwort | implemented-local |
| APP-TC-ACCESS-004 | `tag-app-access-v1` | API/Fake | korrekte PIN, danach Access-Version erhöhen | HttpOnly-Session liefert View; Access-Version widerruft sie zentral | implemented-local |
| APP-TC-ACCESS-005 | `tag-app-access-v1` | API/Fake | autorisierte Content-ID/Variante an Media-Signer | nur serverseitiges Service Binding; lokale Signierung bis Secret-Gate fail-closed | implemented-local |
| APP-TC-ACCESS-006 | `tag-app-access-v1` | Benchmark | PBKDF2-HMAC-SHA-256 mit 100 000 Iterationen, 16-Byte-Salt, Pepper und TAG-Bindung | Zeitmessung dokumentiert; Lauffähigkeit in der Worker-Runtime (`workerd`) belegt, Argon2id/`hash-wasm` ist dort wegen des WebAssembly-Verbots verworfen | implemented-local |
| APP-TC-ACCESS-007 | `tag-app-access-v1` | API/Fake | gültiger Public-Bootstrap über versionierte Hono-Route | TAG-gebundene Public-Session mit `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`; autorisierte Contentausgabe mit `no-store`/`nosniff` | implemented-local |
| APP-TC-ACCESS-008 | `tag-app-access-v1` | API/Routing | unbekannte Pfade, Trailing Slash, falsche Methode und `HEAD` über Hono | neutral `404`, `no-store`, `nosniff`, keine Sessionausstellung | implemented-local |
| APP-TC-ACCESS-009 | `tag-app-access-v1` | API/Validation | malformed JSON, falscher Content-Type und JSON-Array | neutral `400`, keine Session-, Throttle- oder Signer-Nebenwirkung | implemented-local |
| APP-TC-ACCESS-010 | `tag-app-access-v1` | API/Error | unerwarteter interner Fehler | neutral `500` ohne interne Details, mit `no-store`/`nosniff` | implemented-local |
| APP-TC-DATA-001 | TAG-App-Datenmodell v2 | Schema/SQLite | Access- und Content-Migrationsserie mehrfach lokal anwenden | idempotentes Schema mit gültigen Fremdschlüsseln; keine Revisionstabelle | implemented-local |
| APP-TC-DATA-002 | TAG-App-Datenmodell v2 | Schema/SQLite | numerischen TAG-PK und Base36-Lookup prüfen | numerischer PK, eindeutiger Base36-Index und kanonischer Längenraum erzwungen | implemented-local |
| APP-TC-DATA-003 | TAG-App-Datenmodell v2 | Schema/SQLite | benannte Elemente aus relationalen Item-Zuordnungen rekonstruieren | Reihenfolge, Sichtbarkeit und globale Items werden über Mitgliedschaft gelesen | implemented-local |
| APP-TC-DATA-004 | TAG-App-Datenmodell v2 | Unit/TS | 52-Bit-Content-ID und R2-Pfade ableiten | Sekunden/Zufall gepackt, JSON-Roundtrip, keine Base36-/Traversal-Segmente | implemented-local |
| APP-TC-DATA-005 | TAG-App-Datenmodell v2 | Schema/SQLite | parallele/namensgleiche Uploads und unfertige Items zuordnen | Dateiname pro Element eindeutig; `pending`/Quarantäne nicht zuordenbar | implemented-local |
| APP-TC-DATA-006 | TAG-App-Datenmodell v2 | Schema/SQLite | Varianten, Range- und Global-Beschreibungen speichern | Metadaten ohne Blob-Key; strenge Identifier und Fremdschlüssel | implemented-local |
| APP-TC-DATA-007 | TAG-App-Datenmodell v2 | Schema/SQLite | neue Revision projizieren | pro TAG bleibt genau ein aktueller Elementbestand; alter Bestand wird ersetzt | implemented-local |
| APP-TC-ACCESS-011 | `tag-app-access-v1` | API/Fake | Content- und Medienabruf über D1-Pfadprojektion | Tag-/Elementdateien aus numerischem Pfad; Content-ID dezimal; Signer erhält nur den serverseitig abgeleiteten Objekt-Key | implemented-local |
| APP-TC-ACCESS-012 | `tag-app-access-v1` | Staging E2E | `GET https://s.myqr24.com/t/nk6tfgiery` → signierter Bootstrap, dann `POST /api/verify-pin` mit falschem und richtigem PIN, danach `GET /api/v1/tags/nk6tfgiery/content` und `POST …/access/public` | `302` mit `mode=pin_required`/`av`/`rv`/`nonce`/`exp`/`sig`; falscher PIN → `404` neutral; richtiger PIN → `200` + `myqr24_tag_access` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`); Content → `200`; `access/public` auf PIN-TAG → `404` | verified-staging (2026-12-09) |
| APP-TC-ACCESS-013 | `tag-app-access-v1` | Lokal Docker (`npm run local:chain`) | Edge-`302` (`http://localhost:8786/t/<id>`) → Bootstrap → Session → `GET /api/v1/tags/<id>/content?elements=true&items=true` über Vite-Proxy (5173) und nginx-Image (4174), danach Item-Medien | `302` mit `mode`/`av`/`rv`/`nonce`/`exp`/`sig`; Session `200` + Cookie; Content `200` mit Blöcken/Items; Item-Medien `200` als PNG/JPEG/PDF; Fixtures `ab12cd`, `htalck1wk3`, `7vm5m66gvt` (PIN 246813), `h3hv59rxds` (PIN 135791) | verified-local (2026-12-09) |
| APP-TC-ACCESS-014 | `tag-app-access-v1` | Lokal API-Smoke (`app-api-smoke.mjs`, Modus `seed`) | `/api/verify-pin` mit falschem PIN, mit dem PIN des jeweils anderen PIN-TAGs und mit dem richtigen PIN; anschließend Content und Item-Medium | falscher und fremder PIN → `404` (TAG-Bindung des Hashes), richtiger PIN → `200` + Cookie; Content `200`; Item-Medium `200` `image/png`; `get-image-url` bleibt `404` | verified-local (2026-12-09) |

## Router→PWA-Integration

| ID | Story | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-INTEGRATION-001 | APP-US-006 | Staging E2E | kanonische, gesäte Staging-Scans mit 6, 8 und 10 Stellen unter `/t/{tagId}` ausführen | jeder Scan führt per `302` auf die zugehörige `/tag/{tagId}`-Route; TAG-App rendert ausschließlich die öffentliche Fixture | blocked |
| APP-TC-INTEGRATION-002 | APP-US-006 | Staging E2E | route-lose, ungültige und nicht erlaubte Routenpfade am Scan-Host aufrufen | Router liefert `404`; keine App-Ansicht | blocked |
| APP-TC-INTEGRATION-003 | APP-US-006 | Configuration | aktiven Worker und KV-Namespace vor Redirect-Wechsel abgleichen | Änderung betrifft ausschließlich identifizierte Staging-Ressource | blocked |
| APP-TC-INTEGRATION-004 | APP-I02B | Docker/Cloudflare | vollständige lokale Runtime mit Seed starten | TAG-App-API liefert D1/R2-Content; Media Signer fail-closed; Edge Router liefert `302` | implemented-local |

## Geplante Permission- und Capability-Testfälle: APP-I02A und APP-I03

| ID | Stories | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-PERMISSION-001 | APP-US-060 | Component/Browser | Hauptnavigation und TAG-Kontext aus Scan aufrufen | öffentliche TAG-Route bleibt ohne Session erreichbar; Zurück-Navigation erhält Scan-/Vorher-Kontext | planned |
| APP-TC-PERMISSION-002 | APP-US-061, APP-US-062 | Unit/Component | App-Start und öffentliche TAG-Route mit Spy auf Kamera-, Standort-, Mikrofon- und Push-APIs rendern | keine Berechtigungs-API wird ohne bewusste Nutzeraktion aufgerufen | planned |
| APP-TC-PERMISSION-003 | APP-US-061, APP-US-062 | Browser/Component | Scan bewusst starten und Kamera ablehnen oder Scanner nicht unterstützen | Kamera wird erst nach Start angefragt; manueller TAG-ID-/URL-Fallback bleibt nutzbar; keine erneute Anfrage im selben Ablauf | planned |
| APP-TC-PERMISSION-004 | APP-US-062, APP-US-063 | Component | Standortpräferenz aktivieren, widerrufen und blockierten Systemstatus anzeigen | Ebenen werden getrennt dargestellt; Widerruf verhindert neue Erfassung und zeigt funktionsbezogenen Fallback | planned |
| APP-TC-PERMISSION-005 | APP-US-064 | Contract/Component | anonyme, angemeldete und Owner-Capability-Responses rendern | nur API-gelieferte Kontextaktionen erscheinen; öffentliche Inhalte bleiben vorrangig sichtbar | planned |
| APP-TC-PERMISSION-006 | APP-US-064 | Security/API | geschützte Aktion mit manipuliertem Button, lokaler Capability oder abgelaufener Response senden | API lehnt Request trotz Client-Zustand erneut autoritativ ab | planned |
| APP-TC-PERMISSION-007 | APP-US-063 bis APP-US-065 | Cache/Privacy | Präferenz-, Einwilligungs-, Scan- und Capability-Antworten sowie Service Worker prüfen | persönliche Antworten verwenden `no-store`; Service Worker persistiert keine privaten Daten | planned |
| APP-TC-CLAIM-001 | APP-US-016, APP-US-064 | Component/Contract | claimbare und nicht claimbare Capability rendern | Claim-Eingabe erscheint ausschließlich für die serverseitig gelieferte Capability; lokale TAG-ID-Historie erzeugt keine Claim-Aktion | planned |
| APP-TC-CLAIM-002 | APP-US-016 | API/Component | Claim mit gültigem Secret absenden | TAG-ID und Secret gehen nur per HTTPS an den öffentlichen Claim-Contract; Erfolg wird erst nach bestätigter Serverantwort angezeigt | planned |
| APP-TC-CLAIM-003 | APP-US-016, APP-US-017 | Privacy/Security | Secret nach Request, Netzwerkfehler, Abbruch und Seitennavigation prüfen | Secret fehlt in URL, Verlauf, Local-/Session Storage, Service-Worker-Cache, Telemetrie, Fehlermeldung und anschließendem UI-Zustand | planned |
| APP-TC-CLAIM-004 | APP-US-017 | Component/Security | neutrale Ablehnung, Sperre und Mehrfachklick behandeln | neutrale Meldung ohne Status-/Owner-/Policy-Leck; laufender Request ist gesperrt; App behauptet keinen lokalen Claim-Erfolg | planned |

## Geplante Start-, Collection- und Sichtbarkeits-Testfälle: APP-I02A und APP-I03

| ID | Stories | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-HOME-001 | APP-US-070, APP-US-062 | Component/Browser | Route `/` laden und Berechtigungs-APIs überwachen | neutrale Startseite mit Scan, Anmeldung und Collection; keine Berechtigungsabfrage beim Start | planned |
| APP-TC-COLLECTION-001 | APP-US-071 | Component/Storage | TAG bewusst hinzufügen, doppelt hinzufügen und lokal löschen | nur explizite Aktion speichert; `tagId` ist idempotent; keine Credentials oder Ownerdaten werden persistiert | planned |
| APP-TC-COLLECTION-002 | APP-US-071, APP-US-073 | Integration | lokalen Eintrag nach Sichtbarkeitswechsel öffnen | aktueller Public View ersetzt Snapshot; geschlossene oder unbekannte Runtime liefert neutralen Status | planned |
| APP-TC-COLLECTION-003 | APP-US-072 | API/Authorization | lokale TAG-Liste mit und ohne Account-Session importieren; Einträge eines anderen Accounts abfragen | Import nur mit Session, pro Account/TAG idempotent, strikte Nutzerisolation und `no-store` | planned |
| APP-TC-PIN-001 | APP-US-073 | API/Privacy | `public`, `pin-required`, `closed` und unbekannten TAG aufrufen | nur `public` enthält Content; PIN-Modus enthält neutralen Einstieg; andere Fälle leaken keine Details | planned |
| APP-TC-PIN-002 | APP-US-073 | Security/Cache | Besucher-PIN eingeben, Seite wechseln und Cache/Storage prüfen | PIN steht weder in URL, Speicher, Logs noch Service-Worker-Cache; geschützter Response verwendet `no-store` | planned |
| APP-TC-OWNER-006 | APP-US-020 | Security/Authorization | Owner-Passphrase, Account-Owner-Session und Collection-Eintrag gegen denselben Schreibendpunkt prüfen | nur gültige TAG-gebundene Owner-Session oder Account-Zuordnung erlaubt Änderungen; Collection wird abgewiesen | planned |
| APP-TC-OWNER-007 | APP-US-020 | Security/Header | Owner-Passphrase mit Erfolg, falschem Wert, Rate-Limit und CSRF prüfen | neutrale Fehler; progressive Sperre; erfolgreiche Kurzsession ist `HttpOnly`, `Secure`, `SameSite=Strict` und TAG-begrenzt | planned |

## Geplante API-/Vault-Testfälle: APP-I03 und APP-I04

| ID | Stories | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-API-001 | APP-US-003, APP-US-014 | Contract | öffentlichen View einer veröffentlichten TAG-ID laden | Response erfüllt `PublicTagView`; nur öffentliche Felder | planned |
| APP-TC-API-002 | APP-US-004, APP-US-014 | Security | unbekanntes, nicht veröffentlichtes und widerrufenes TAG laden | neutrale öffentliche Nichtverfügbarkeit; keine Details | planned |
| APP-TC-API-003 | APP-US-015 | Header/Integration | View vor und nach Widerruf abrufen | dokumentierte Cache-Header; widerrufener View nicht mehr abrufbar | planned |
| APP-TC-API-004 | APP-US-012, APP-US-014 | Security | private Medienreferenz über öffentliche URL aufrufen | Zugriff verweigert; kein öffentlicher Asset-Leak | planned |
| APP-TC-OWNER-001 | APP-US-020 | Security | Owner-Aktion ohne/mit ungültiger Session ausführen | serverseitig abgewiesen; keine Bearbeitung | planned |
| APP-TC-OWNER-002 | APP-US-020 | Security | schreibenden Cookie-Request ohne CSRF-Nachweis ausführen | Request wird abgewiesen | planned |
| APP-TC-OWNER-003 | APP-US-021, APP-US-022 | API/E2E | validen und ungültigen Vault-Block speichern | nur schema-konformer Block wird gespeichert und sichtbar geschaltet | planned |
| APP-TC-OWNER-004 | APP-US-023 | Integration | Datei mit falscher Signatur/MIME hochladen | Upload wird quarantänisiert oder abgelehnt | planned |
| APP-TC-OWNER-005 | APP-US-024, APP-US-025 | Security | private Freigabe widerrufen oder Einmalzugriff parallel aufrufen | Zugriff endet; atomare Einmalnutzung und Audit sind nachweisbar | planned |
| APP-TC-ACCESS-001 | APP-US-026 | API/Security | Owner- und Gastcode mit gültigem, falschem und formatwidrigem Wert absenden | nur valide serverseitige Prüfung erzeugt die passende rollenbezogene Session; Fehler bleiben neutral | planned |
| APP-TC-ACCESS-002 | APP-US-026 | Security/Header | erfolgreiche Owner- und Gastanmeldung prüfen | Cookie ist `HttpOnly`, `Secure`, `SameSite=Strict`, kurzlebig und enthält keinen Rollen- oder Code-Klartext | planned |
| APP-TC-ACCESS-003 | APP-US-026 | Authorization | Gast versucht Owner-Endpunkte, private Inhalte, Sichtbarkeits-/Freigabe-/Sessionverwaltung und fremden Gastbeitrag | alle nicht erlaubten Aktionen werden serverseitig abgewiesen; keine Detaildaten | planned |
| APP-TC-ACCESS-004 | APP-US-026 | Authorization/E2E | zwei Gast-Sessions erstellen; jede legt einen Beitrag an und versucht den Beitrag der anderen zu ändern oder zu löschen | nur die erzeugende gültige Gast-Session darf ihren eigenen Beitrag bearbeiten oder soft löschen | planned |
| APP-TC-ACCESS-005 | APP-US-026 | Security/Privacy | öffentliche View, PWA-Bundle, Logs und Evidenz des Staging-Flows prüfen | keine Zugangscodes, Hashes, Tokens, privaten Metadaten oder Session-Rohwerte enthalten | planned |

## Geplante TAG-Feature-Testfälle: APP-I05 bis APP-I07

| ID | Stories | Ebene | Testfall | Erwartetes Ergebnis | Status |
| --- | --- | --- | --- | --- | --- |
| APP-TC-CHAT-001 | APP-US-030, APP-US-033 | API/Security | Finder-Nachricht für verlorenes, nicht verlorenes und geschlossenes TAG absenden | nur offener, verlorener und aktivierter Fall akzeptiert | planned |
| APP-TC-CHAT-002 | APP-US-031, APP-US-035 | Security/Cache | Thread-/Nachrichtenresponse prüfen | Session- und Rate-Limit-Prüfung; `no-store`; kein SW-Cache | planned |
| APP-TC-CHAT-003 | APP-US-032, APP-US-034 | E2E | Owner-Thread moderieren bzw. schließen | nur berechtigte Owner-Aktion; Audit; nicht mehr sichtbarer Inhalt | planned |
| APP-TC-GUESTBOOK-001 | APP-US-040, APP-US-041, APP-US-044 | API/Time | Einreichung vor, während und nach Zeitfenster | nur innerhalb des autoritativen Serverfensters möglich | planned |
| APP-TC-GUESTBOOK-002 | APP-US-042, APP-US-043 | E2E/Security | pending, rejected, deleted und published Beitrag anzeigen | öffentlicher View enthält ausschließlich published | planned |
| APP-TC-CHECKIN-001 | APP-US-050, APP-US-056 | Browser/Privacy | Standortfreigabe verweigern bzw. erteilen | keine stille Ortung; keine Rohkoordinaten in öffentlichen Responses | planned |
| APP-TC-CHECKIN-002 | APP-US-051 | API | GeoFence-Grenzfälle übermitteln | serverseitige Entscheidung für innerhalb, außerhalb, ungenau, zeitlich ungültig | planned |
| APP-TC-CHECKIN-003 | APP-US-052 | Sync | Offline-Ereignis doppelt, zu alt oder später synchronisieren | idempotent; nachvollziehbarer Status; erneute Serverprüfung | planned |
| APP-TC-CHECKIN-004 | APP-US-053 | Authorization | Collection einer anderen Besucher-Session abrufen | Zugriff verweigert; eigene Projektion `no-store` | planned |
| APP-TC-CHECKIN-005 | APP-US-054, APP-US-055 | Concurrency | gleichen gültigen Check-in parallel für Campaign bewerten | höchstens ein Credit/Reward; Audit und Deduplizierung vorhanden | planned |

## Ausführungszuordnung

| Bereich | Primärer Nachweis |
| --- | --- |
| aktueller Adapter | `apps/tag-app/src/services/publicTagViewService.test.ts` |
| App-Build | `npm run build` beziehungsweise gezielter TAG-App-Build |
| Router→PWA | Staging-Nachweis über `test/20-test-staging/deploy-pages-staging.ps1` (APP-BLK-001 behoben) |
| PWA-Installierbarkeit (APP-TC-PWA-003, -007) | `test/20-test-staging/check-pwa-installability.ps1` |
| App-Shell-Regeln (APP-TC-PWA-008) | `apps/tag-app/test/service-worker-shell.test.ts` |
| Installationszustand (APP-TC-PWA-004, -005) | `apps/tag-app/src/pwa/installState.test.ts` |
| Installationshinweis (APP-TC-PWA-006) | `apps/tag-app/src/components/InstallPrompt.test.tsx` |
| spätere API-Features | API-, Contract-, Security- und E2E-Tests je Iteration |
