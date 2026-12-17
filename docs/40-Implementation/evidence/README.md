# Evidenz

## Zuordnung der Nachweise

| Bereich | Nachweisstrang | Aktueller Stand |
| --- | --- | --- |
| Edge Router | [`../edge-router/`](../edge-router/) | Lokale Worker-Tests und Builds für den linearen 6/8/10-Vertrag verifiziert; frühere öffentliche Staging-Scans gehören zum abgelösten HMAC-Vertrag |
| TAG-App | [`../tag-app/`](../tag-app/) | Pages-Deploy und öffentlicher Vault-Staging-MVP vorhanden; zusätzliche Browser-/PWA-Nachweise offen |
| Router→TAG-App | [`../tag-app/20-TEST-STRATEGY.md`](../tag-app/20-TEST-STRATEGY.md#6-integrationsstrategie-edge-router--tag-app) | blockiert, bis aktiver Worker und gebundener KV-Namespace eindeutig identifiziert sind |
| W3L TCP/TCC/React/D1/Access | [`../../90-Session-Change-Summaries/2026-10-31-REACT-D1-ACCESS-CORRECTION.md`](../../90-Session-Change-Summaries/2026-10-31-REACT-D1-ACCESS-CORRECTION.md) | `implemented-local`: TCP 47/309, Router 73, TAG-App 11, TCC 18 Tests plus Builds/Dry-Runs; keine reale Cloudflare-Mutation |

Ein Nachweis gilt nur für den in der Tabelle angegebenen Strang. Insbesondere bestätigt der bisherige Scan-Redirect nicht die Sichtbarkeits-, Session- oder Feature-Autorisierung der späteren Application API.

## Primäre Evidenz

Die verbindliche technische Evidenz wird lokal oder in CI durch folgende Befehle erzeugt:

```sh
npm test
npm run build
npm run build:codec
```

Die Befehle müssen im jeweiligen Anwendungspaket oder über ein äquivalentes Root-Skript ausgeführt werden. Für den getrennten Edge-Codec-Worker gelten zusätzlich:

```sh
npm run test:router
npm run build:router
npm run build:codec
```

| Nachweis | Bedeutung |
| --- | --- |
| `npm test` erfolgreich | Alle automatisierten Unit- und Worker-Integrationstests sind erfolgreich |
| `npm run build` erfolgreich | Der TypeScript-Scan-Worker und die Pages-PWA können mit der aktuellen Konfiguration gebaut werden |
| `npm run build:codec` erfolgreich | Der getrennte private Codec-Worker kann mit seiner separaten Konfiguration gebaut werden |

## Dokumentation eines Durchlaufs

Nach einer erfolgreichen Implementierungsrunde werden im zugehörigen Strang die relevanten Arbeitspakete und Stories auf `verified` gesetzt:

- Edge Router: [`../edge-router/STATUS.md`](../edge-router/STATUS.md) und [`../edge-router/30-TRACEABILITY.md`](../edge-router/30-TRACEABILITY.md);
- TAG-App: [`../tag-app/STATUS.md`](../tag-app/STATUS.md) und [`../tag-app/30-TRACEABILITY.md`](../tag-app/30-TRACEABILITY.md).

Für den Status `verified` gelten zusätzlich die Regeln der jeweiligen Teststrategie.

### Verifizierter lokaler Durchlauf — 2026-09-30

| Befehl | Ergebnis |
| --- | --- |
| `npm test` | Erfolgreich: 1 Testdatei, 38 Tests bestanden |
| `npm run build` | Erfolgreich: `tsc --noEmit` und `wrangler deploy --dry-run --outdir dist` abgeschlossen |
| Wrangler-Dry-Run | Kein Deployment durchgeführt; Bundle: 18.05 KiB (gzip: 4.79 KiB) |

Der Dry-Run meldet aktuell keine Bindings, da die reale Cloudflare-KV-Namespace-ID bewusst nicht als Platzhalter in `wrangler.toml` hinterlegt wird. Vor dem ersten Deployment muss die auskommentierte `TAG_CONFIG`-KV-Bindung mit einer echten Namespace-ID aktiviert und die Secrets `FEISTEL_SECRET`, `TAG_HMAC_SECRET` sowie `REDIRECT_SIGNING_SECRET` gesetzt werden.

> **Nachtrag 2026-12-08 (Strict-Phase, ersetzt die Namensliste oben):** Der Worker liest ausschließlich die versionierten Namen `FEISTEL_SECRET_S01` und `REDIRECT_SIGNING_SECRET_S01` (optional `APP_BOOTSTRAP_SECRET_S01`). Unversionierte Namen werden ignoriert; `TAG_HMAC_SECRET[_S01]` gehört nicht zum linearen 6/8/10-Vertrag. Der obige Abschnitt bleibt als damaliger Nachweis erhalten.

### Abgelöste HMAC-Evidenz — 2026-10-06

> Die folgenden Codec- und Staging-Nachweise dokumentieren den früheren HMAC-/Slotvertrag für achtstellige IDs. Sie gelten **nicht** als Verifikation des aktuellen linearen 6/8/10-Vertrags und bleiben ausschließlich historisch nachvollziehbar.

### Verifizierter lokaler Codec-Worker-Durchlauf — 2026-10-06

Der öffentliche Scan-Worker und der neue private Codec-Worker verwenden den gemeinsamen, lokalen Feistel-/HMAC-Kern. Es wurde kein Deployment, keine Route und kein Secret gesetzt.

| Befehl | Ergebnis |
| --- | --- |
| `npm --prefix apps/edge-router test` | Erfolgreich: 2 Testdateien, 62 Tests bestanden; enthalten sind die 58 Scan-/Router-Regressionstests und 4 Codec-API-Contract-Tests. |
| `npm --prefix apps/edge-router run build` | Erfolgreicher Scan-Worker-Wrangler-Dry-Run; erwartete Staging-Bindungen `TAG_CONFIG` und `SCAN_ENVIRONMENT`; Bundle 23.21 KiB (gzip 6.68 KiB). |
| `npm --prefix apps/edge-router run build:codec` | Erfolgreicher Codec-Worker-Wrangler-Dry-Run; keine Nicht-Secret-Bindungen; Bundle 11.74 KiB (gzip 3.24 KiB). |

Der Codec-Dry-Run meldet absichtlich `No bindings found`: `FEISTEL_SECRET_S01`, `TAG_HMAC_SECRET_S01` und `TAG_CODEC_API_KEY_S01` werden ausschließlich als Cloudflare-Secrets zur Laufzeit gesetzt. KV- und Redirect-Signing-Bindungen sind für diesen Worker nicht konfiguriert.

### Verifizierter lokaler 6/8/10-Durchlauf — 2026-10-27

Der gemeinsame Codec-Kern, der Scan-Worker, der private Codec-Worker und die lokalen Generatorwerkzeuge verwenden den HMAC-freien linearen Vertrag für 6-, 8- und 10-stellige Base36-TAG-IDs. Die Feistel-Transformation und `FEISTEL_SECRET_S01` bleiben die einzige ID-bezogene kryptografische Abhängigkeit; `REDIRECT_SIGNING_SECRET_S01` bleibt ausschließlich für optionale kurzlebige Redirect-Signaturen zuständig.

| Befehl | Ergebnis |
| --- | --- |
| `npm test` | Erfolgreich: Edge Router/Codec 64/64 und TAG-App 5/5 Tests bestanden (insgesamt 69). |
| `npm run build` | Erfolgreich: Scan-Worker-Wrangler-Dry-Run mit Staging-`TAG_CONFIG`-/`SCAN_ENVIRONMENT`-Bindings sowie TAG-App-Produktionsbuild. |
| `npm run build:codec` | Erfolgreich: Codec-Worker-Wrangler-Dry-Run; Bundle 10,65 KiB (gzip 2,93 KiB), keine Nicht-Secret-Bindungen. |

Vor der erneuten Staging-Freigabe müssen Scan-Worker und Codec-Worker mit dem neuen Vertrag bereitgestellt werden. Danach sind für den Codec mindestens Auth-/Methodengate sowie autorisierte Encode-/Decode-Roundtrips für 6, 8 und 10 Stellen nachzuweisen. Bestehende 6-/8-Stellen-Live-Tests mit `TAG_HMAC_SECRET_S01` dürfen nicht fortgeschrieben werden.

### Bereitgestellter privater Codec-Worker — 2026-10-06

Der getrennte Staging-Worker wurde ohne KV-/Redirect-Bindungen bei Cloudflare veröffentlicht. Die nachträglich konfigurierte private Custom Route ist aktiv. Die drei erforderlichen Runtime-Secrets `FEISTEL_SECRET_S01`, `TAG_HMAC_SECRET_S01` und `TAG_CODEC_API_KEY_S01` wurden als nicht auslesbare Cloudflare-Staging-Secrets hinterlegt; ihre Werte sind nicht im Repository dokumentiert.

| Prüfung | Ergebnis |
| --- | --- |
| Deployment-Befehl | `npm --prefix apps/edge-router run deploy:codec:staging` erfolgreich |
| Worker | `myqr24-tag-codec-staging` |
| Cloudflare-Workers-URL | `https://myqr24-tag-codec-staging.azis213.workers.dev` |
| Version | `5dfa66d0-cee1-437c-9f62-6537173bcf3b` |
| Bindings | keine Nicht-Secret-Bindungen |
| Custom Route | `codec.s.myqr24.com/api/v1/*` eingerichtet und per DNS/TLS/HTTP geprüft |

Die private Staging-Route `codec.s.myqr24.com/api/v1/*` ist öffentlich per DNS auflösbar und erreicht den bereitgestellten Codec-Worker.

| Live-Prüfung ohne Zugangsdaten | Ergebnis |
| --- | --- |
| `POST https://myqr24-tag-codec-staging.azis213.workers.dev/api/v1/tag-codec/encode` | `401 Unauthorized`, JSON-Fehlercode `unauthorized`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, kein CORS-Header |
| TC-CODEC-STAGING-001: `POST https://codec.s.myqr24.com/api/v1/tag-codec/encode` | `401 Unauthorized`; DNS, TLS, Route und Bearer-Auth-Gate verifiziert |
| TC-CODEC-STAGING-001: `GET https://codec.s.myqr24.com/api/v1/tag-codec/encode` | `405 Method Not Allowed`, `Allow: POST`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |

| Autorisierter Live-Roundtrip | Ergebnis |
| --- | --- |
| TC-CODEC-STAGING-002: `POST /encode` und anschließender `POST /decode`, TAG-Länge 6 | Beide Requests `200 OK`; decodierter Wert stimmt mit dem kanonischen Eingabewert überein. |
| TC-CODEC-STAGING-003: `POST /encode` und anschließender `POST /decode`, TAG-Länge 8 | Beide Requests `200 OK`; der HMAC-geschützte Wert wird erfolgreich zurückgewonnen und stimmt mit dem ursprünglichen kanonischen Eingabewert überein. |

Damit sind DNS, TLS, die Custom Route, das Auth-Gate, das Methodengate sowie die autorisierte Codierung und Decodierung für beide unterstützten TAG-Längen über die vorgesehene Staging-Domain verifiziert. Die Bearer-Authentisierung bleibt auch nach WAF-/Rate-Limit-Regeln und optionalem Cloudflare Access oder einer IP-Allowlist verpflichtend.

### Wechsel auf den internen Staging-Host

Der vorstehende Deployment-Nachweis ist historische Evidenz für `codec.s.myqr24.com` und wird durch die Migration nicht umgeschrieben. Die Zielroute `internal.s.myqr24.com/api/v1/codec/*` wurde bereitgestellt. Dafür wurde ein proxied A-Record angelegt; DNS-Auflösung und HTTPS funktionieren.

| Prüfung | Ergebnis |
| --- | --- |
| Deployment-Version | `18527339-72fe-4f96-a28b-701b6cf76c10` |
| `POST https://internal.s.myqr24.com/api/v1/codec/encode` ohne Zugangsdaten | `401 Unauthorized`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| `GET https://internal.s.myqr24.com/api/v1/codec/encode` | `405 Method Not Allowed`, `Allow: POST`, `Cache-Control: no-store` |
| `POST https://codec.s.myqr24.com/api/v1/codec/encode` ohne Zugangsdaten | Weiterhin `401 Unauthorized`; alter Worker-DNS-Eintrag ist noch aktiv |

Damit sind nur DNS/TLS und das Auth-/Methodengate der neuen Route verifiziert. Der alte Worker-DNS-Eintrag muss noch separat entfernt werden. Autorisierte 6/8/10-Roundtrips, Secret-Parität sowie WAF-/Rate-Limit-/Access-Grenzen bleiben offen.

### Verifizierter öffentlicher Staging-Durchlauf — 2026-10-01

Die Staging-Worker-Route auf der kurzen, Cloudflare-proxied Scan-Domain wurde mit einem nicht produktiven, nicht in diesem Repository dokumentierten Testtag geprüft. Das Redirect-Ziel war die eigenständige Cloudflare-Pages-Test-PWA.

| Prüfung | Erwartung | Ergebnis |
| --- | --- | --- |
| Zulässige kurze Scan-URL | `302 Found` mit kurzlebiger Signatur im Redirect-Ziel | bestanden |
| Browser-End-to-End | Worker-Redirect wird verfolgt; PWA zeigt den erfolgreichen Staging-Nachweis | bestanden |
| Unzulässige Pfadform | `404 Not Found` | bestanden |
| Syntaktisch ungültige Tag-ID | `404 Not Found` | bestanden |
| `POST` auf zulässige Scan-URL | `405 Method Not Allowed`, `Allow: GET, HEAD` | bestanden |

Die Prüfung bestätigt die erste öffentliche Staging-Teststrecke über Cloudflare DNS, Cloudflare Workers, Staging-KV und Cloudflare Pages. Die zusätzliche sprechende Scan-Domain sowie die eigene PWA-Custom-Domain bleiben bis zur Dogado-/`myqr24.com`-DNS-Integration ausstehend.

### Verifizierter Staging-PWA-Deploy — 2026-10-02

Die neue öffentliche React-/Vite-PWA wurde in das bestehende Cloudflare-Pages-Projekt `myqr24-staging-test-pwa` deployt. Sie besitzt eine öffentliche Vault-MVP-Ansicht, Pages-SPA-Fallback für `/tag/*` und enthält keine Cloudflare-Secrets, Worker-, KV-, D1- oder R2-Bindings.

| Prüfung | Ergebnis |
| --- | --- |
| `npm test` | Erfolgreich: Router 41/41, Tag-App 3/3 Tests bestanden |
| `npm run build` | Erfolgreich: Staging-Worker-Dry-Run mit `TAG_CONFIG`-Binding und PWA-Produktionsbuild |
| Pages-Deploy | Erfolgreich in `myqr24-staging-test-pwa` |
| Stabile Deployment-Alias-URL | `https://main.myqr24-staging-test-pwa.pages.dev` |
| Direkter Aufruf `/tag/rsq45q` über Pages-Alias | Öffentliche Staging-Vault-Ansicht gerendert |
| Aktive kurze Scan-URL | `302 Found` mit kurzlebiger Signatur auf die weiterhin bestehende frühere Test-PWA |
| Aktiver falscher Pfad | `404 Not Found` |
| Aktive syntaktisch ungültige Tag-ID | `404 Not Found` |

Wichtiger Betriebsbefund: Die lokale Konfiguration bindet den Staging-Namespace `e05d3c9ead4b40b389e0e63db098e87a`; eine reine Schlüsselauflistung dieses Namespace ergab am 2026-10-02 keine Einträge. Die öffentlich aktive Scan-Route liefert gleichzeitig weiterhin einen validen Redirect der vorhandenen Alt-Teststrecke. Der aktive Worker beziehungsweise dessen produktive Redirect-Konfiguration ist daher vor einer KV-Änderung im Cloudflare-Dashboard zu identifizieren. Es darf keine KV-Konfiguration blind überschrieben werden.

Ziel für die kontrollierte Umstellung nach dieser Identifikation:

```text
https://main.myqr24-staging-test-pwa.pages.dev/tag/{tagId}
```

Später ist diese temporäre Pages-Alias-URL durch die Custom Domain `https://app-staging.myqr24.com/tag/{tagId}` zu ersetzen.

### Verifizierter Staging-Pages-Production-Deploy — 2026-12-09 (APP-BLK-001 aufgelöst)

Der Betriebsbefund vom 2026-10-02 („Scan-Redirect zeigt auf die frühere Test-PWA") hatte eine andere Ursache als zunächst vermutet: KV und Scan-Route waren korrekt, der `302` zeigte bereits signiert auf `https://app-staging.myqr24.com/tag/{tagId}`. Die Fassade lieferte dennoch die alte statische Testseite, weil das **Pages-Production-Deployment** zwei Monate alt war.

**Ursache:** `wrangler pages deploy` verwendet ohne `--branch` den aktuellen Git-Branch (`main`). Der Production-Branch des Projekts `myqr24-staging-test-pwa` ist `staging`; jeder Deploy entstand daher als **Preview** unter `main.myqr24-staging-test-pwa.pages.dev`, während `PAGES_ORIGIN` des Fassaden-Workers auf die unveränderte Production-Domain zeigte.

| Prüfung | Ergebnis |
| --- | --- |
| `deploy:staging` mit `--branch staging --commit-dirty=true` | Production-Deployment `d0aa1c98-d063-4bac-8e46-a5cb2ac2d165` (Branch `staging`, Commit `b5f3155`) |
| `https://myqr24-staging-test-pwa.pages.dev/` | `<title>myQR24 TAG</title>`, `/assets/index-CQrxfm8O.js` als `application/javascript` |
| `https://app-staging.myqr24.com/` (Fassade) | identische Shell über den Worker |
| `https://s.myqr24.com/t/g3brcxowbb` | `302` mit `mode=public&av=1&rv=1&nonce&exp&sig` |
| `POST /api/v1/tags/g3brcxowbb/access/public` | `200` + `Set-Cookie` |
| `GET /api/v1/tags/g3brcxowbb/content?elements=true&items=true` | `200`, 3 Elemente (`image`, `gallery`, `document`) mit 1 Item, `schema=myqr24-tag-content-v2` |
| `/tag/g3brcxowbb` mit Bootstrap | `200` mit `myQR24 TAG` |
| PIN-Fall `nk6tfgiery` | falscher PIN `404` neutral, `246813` `200` + Cookie `myqr24_tag_access_nk6tfgiery` + Scan-Quittung, Content `200` (9 836 B), `pin_version 3` |

**Betriebsregel:** Staging deployt ausschließlich Production (`--branch staging`); ein Preview-Deployment wird nicht benötigt. Ein `200` auf `/assets/index-*.js` ist kein Beweis, weil unbekannte Assets den SPA-Fallback `200 text/html` erhalten — der Read-back muss den `Content-Type` prüfen. `test/20-test-staging/deploy-pages-staging.ps1` erzwingt beides.

### Verifizierte PWA-Installierbarkeit — 2026-12-09

Ausgangspunkt war ein Betriebsbefund ohne Serverfehler: Nach dem Entfernen des Launcher-Icons bot Chrome weder „App installieren" noch „Zum Startbildschirm hinzufügen" an. Die App war nicht deinstalliert — die WebAPK-Registrierung in Chrome bestand weiter. Der Fall ist in `docs/10-Architecture/CLOUDFLARE_PWA_COMPONENT.md` (Abschnitt 8.3) dokumentiert.

Nach dem Manifest-/Service-Worker-Fix und dem Pages-Production-Deploy (`_headers` mitdeployt) meldet `test/20-test-staging/check-pwa-installability.ps1`:

| Origin | Ergebnis |
| --- | --- |
| `https://app-staging.myqr24.com` | `OK` |
| `https://myqr24-staging-test-pwa.pages.dev` | `OK` |

| Prüfpunkt | Beleg |
| --- | --- |
| Manifest | `200`, `Content-Type: application/manifest+json`, `Cache-Control: no-cache` |
| App-Identität | `"id": "/"` (entspricht dem bisherigen impliziten Wert, keine neue App) |
| `start_url` | `/?source=pwa` innerhalb `scope: "/"` |
| Icons | `/qr-icon-192.png` → `192x192`, `/qr-icon-512.png` → `512x512`, echte PNG-Signatur |
| Service Worker | `200`, JavaScript, `Service-Worker-Allowed: /`, Cache `myqr24-tag-app-shell-v4` |
| Startseite | Favicon `/qr-icon-192.png`, `apple-touch-icon`, `<link rel="manifest">` |
| Unit/Component | `apps/tag-app/src/pwa/installState.test.ts` (11), `apps/tag-app/src/components/InstallPrompt.test.tsx` (6), `apps/tag-app/test/service-worker-shell.test.ts` (4), insgesamt 158 Tests grün |

Negativ-Nachweis vor dem Deploy: derselbe Lauf meldete `Manifest: Feld id fehlt` und den Hinweis auf das fehlende `_headers` — die Prüfung greift also und meldet nicht pauschal `OK`.

**Betriebsregel:** `id` im Manifest wird nach der ersten Installation nie mehr geändert. `check:pwa` (Root-`package.json`) prüft das bei jedem Lauf; eine Änderung von `start_url` ist nur innerhalb dieser Identität zulässig.

Ein Commit, Pull Request oder CI-Lauf kann zusätzlich verlinkt werden. Es ist nicht nötig und nicht erwünscht, laufend flüchtige Terminalausgaben in das Repository zu kopieren.

## Verbotene Inhalte

Evidenzdateien dürfen nicht enthalten:

- produktive Cloudflare-Secrets;
- reale Tag-IDs oder Kundendaten;
- vollständige Produktions-KV-Dumps;
- private Redirect-Ziele;
- Token, Cookies oder Zugangsdaten.

## Fehlernachweis

Scheitert ein Test oder Build:

1. bleibt der Status `planned`, `in-progress` oder `implemented`;
2. wird die Ursache über einen ergänzenden Testfall abgesichert, sofern ein Produktfehler vorliegt;
3. darf die Traceability Matrix nicht als `verified` markiert werden.
