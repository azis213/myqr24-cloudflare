# Staging-Deployments (Worker getrennt von Secrets)

Dieser Ordner enthält die Skripte für die Staging-Umgebung. **Deployment und
Secret-Provisionierung sind strikt getrennt:**

| Aufgabe | Skript | Schreibt Secrets? |
| --- | --- | --- |
| Edge-Router (Scan-Worker) deployen | `deploy-edge-router-staging.ps1` | nein |
| Privaten Codec-Worker deployen | `deploy-codec-staging.ps1` | nein |
| TAG-App-API-Worker deployen | `deploy-tag-app-api-staging.ps1` | nein |
| Media-Signer-Worker deployen | `deploy-media-signer-staging.ps1` | nein |
| Statische TAG-App nach Pages deployen (Production) | `deploy-pages-staging.ps1` | nein |
| PWA-Installierbarkeit der TAG-App prüfen | `check-pwa-installability.ps1` | nein (nur lesende HTTP-Prüfungen) |
| TAG-App-Secrets setzen/rotieren | `import-tag-app-staging-secrets.ps1 -Target AppApi\|MediaSigner` | ja, ausschließlich hier |
| Range-Index nach Staging veröffentlichen | `publish-range-index-staging.ps1` | nein (schreibt ausschließlich KV `tag-range-index`) |

`staging-deployment.ps1` ist das gemeinsame Modul (wird dot-sourced) und stellt
`Get-StagingNpxExecutable`, `Assert-StagingWranglerLogin`,
`Get-StagingSecretName`, `Test-StagingSecretRequirement`,
`Get-StagingStoreBinding`, `Get-StagingStoreSecretName`,
`Assert-StagingStoreBinding`, `Write-StagingStoreInventory` und
`Invoke-StagingWorkerDeploy` bereit. `Import-TagAppStagingSecrets.ps1` bleibt der
niedrigschwellige Upload-Helper für die TAG-App-Worker.

## Regeln

1. **Kein Deployment rotiert Secrets.** Jedes `deploy-*-staging.ps1` prüft
   lediglich lesend, dass jeder benötigte Secret-Slot vorhanden ist, und bricht
   sonst ab. Edge-Router und Codec prüfen ihre Secrets-Store-Bindings
   (`Get-StagingStoreBinding`, `Get-StagingStoreSecretName`,
   `Assert-StagingStoreBinding` gegen `wrangler secrets-store secret list`), die
   TAG-App-Worker weiterhin ihre klassischen Worker-Secrets über
   `wrangler secret list`. Es wird nie etwas geschrieben oder rotiert.
2. **Secrets kommen aus dem Store, gebunden über feste Namen.** Der Code liest
   environment-unabhängige Binding-Namen (`FEISTEL_SECRET`,
   `REDIRECT_SIGNING_SECRET`, `APP_BOOTSTRAP_SECRET`, `TAG_CODEC_API_KEY`);
   `wrangler.toml`/`wrangler.codec.toml` legen fest, welcher Konto-Eintrag
   (`*_S01` in Staging, `*_P01` in Produktion) dahinter liegt. Ein klassisches
   Worker-Secret gleichen Namens blockiert das Binding und muss vor der
   Umstellung gelöscht werden. `-AllowConfigOverride` schaltet den
   `--strict`-Konfliktcheck für genau ein Deployment ab, wenn Bindings bewusst
   umgestellt werden; danach ist ein normales `--strict`-Deployment wieder sauber.
3. **`-DryRun` ist überall verfügbar.** Es wird gebaut, geprüft und nichts
   deployt.
4. **Secrets erscheinen nie in Ausgaben.** Werte werden weder gelesen noch
   angezeigt; Fehler aus `wrangler secret bulk` werden unterdrückt.

## Aufrufbeispiele

```powershell
# Edge-Router nach Staging (prüft die Store-Bindings FEISTEL_SECRET, REDIRECT_SIGNING_SECRET, APP_BOOTSTRAP_SECRET)
pwsh -NoProfile -File test/20-test-staging/deploy-edge-router-staging.ps1 -DryRun
pwsh -NoProfile -File test/20-test-staging/deploy-edge-router-staging.ps1

# Nur Secrets der TAG-App-API aktualisieren (kein Deployment)
pwsh -NoProfile -File test/20-test-staging/import-tag-app-staging-secrets.ps1 -Target AppApi
```

## Ranges-Index veröffentlichen

`publish-range-index-staging.ps1` ist der Interim-Weg, um den Staging-Range-Index
in KV zu schreiben, solange die TCP-Outbox fehlt. Das Skript deployt keinen
Worker und schreibt keine Secrets; es schreibt ausschließlich den KV-Key
`tag-range-index` der Staging-Bindung `TAG_CONFIG` (`e05d3c9e…`).

```powershell
# Nur validieren und den Unterschied zum Remote-Stand zeigen
pwsh -NoProfile -File test/20-test-staging/publish-range-index-staging.ps1 -DryRun

# Veröffentlichen (schreibt ein Backup des vorherigen Standes nach artifacts/)
pwsh -NoProfile -File test/20-test-staging/publish-range-index-staging.ps1
```

Geprüft wird exakt das, was der Scan-Worker beim Lesen erzwingt
(`isValidRangeIndex` in `src/index.ts`): streng aufsteigende, überlappungsfreie
Ranges, kanonische Grenzen je Länge (`36^(L-2) ≤ Wert < 36^L`), Längen 6/8/10,
eindeutige `id`, `groupId`-Muster und optionaler `routes`-Scope. Ein ungültiges
Dokument wird nie geschrieben. Nach dem Schreiben liest das Skript den Key zurück
und vergleicht ihn mit der Datei; Abweichungen brechen mit Fehler ab. Weil
KV-Reads eventual consistent sind (global üblich bis etwa 60 s), pollt der
Read-back bis zu 90 Sekunden lang (`-ReadBackTimeoutSeconds`,
`-ReadBackDelaySeconds`) und meldet erst danach einen Fehler.

`tag-range-index` ist nicht secret, sondern Betriebsdaten: die Datei ist ein
Einspiel-Artefakt, keine Autorität. Sobald die TCP-Outbox schreibt, entfällt das
Skript.

### 10-Stellen-Range und `routes`-Scope

Der Seed enthält neben `staging-test-6-001` die Range `staging-test-10-001`:
`36^8 = 2821109907456` bis `2821109907856` (401 Werte). `36^8` ist die Untergrenze
des kanonischen 10-Stellen-Raums (`36^(L-2) ≤ Wert < 36^L`), die Obergrenze liegt
bei `+400`. Der Eintrag trägt erstmals einen `routes`-Scope (`["t"]`): er gilt nur
für die Routenfamilie `/t/`, während `staging-test-6-001` ohne `routes`-Feld
weiterhin auf `/t/` und `/t1/` auflöst.

Reproduzierbare Prüfwerte (über den Codec erzeugt, `length: 10`):

| Wert | Tag-ID | Erwartung |
| --- | --- | --- |
| `2821109907456` (Start = 36^8) | `drf59nrnal` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907457` (Start + 1) | `n23ekkohd0` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907856` (Ende) | `nsq3ul9pph` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907857` (Ende + 1) | `fd5wxpsoid` | `404` (außerhalb jeder Range) |

KV ist eventual consistent (~60 s): erst prüfen, wenn der Key zurückgelesen wurde.

## PIN-Provisionierung und PIN-E2E (TAG-App)

Der PIN-Hash entsteht ausschließlich serverseitig: **PBKDF2-HMAC-SHA-256** über
Web Crypto (`apps/tag-app/workers/pin-hash.ts`), 100 000 Iterationen, 16-Byte-Salt,
32-Byte-Ausgabe, Passwortmaterial `Pepper ␀ TAG-ID ␀ PIN`. Gespeichert wird
`pbkdf2-sha256$<iterationen>$<salt-base64url>$<hash-base64url>` in
`tag_pin_credentials.pin_hash`; der Pepper liegt als Worker-Secret
`APP_PIN_PEPPER_S01` und steht in keiner Tabelle. Argon2id/`hash-wasm` ist
verworfen: die Worker-Runtime verbietet `WebAssembly.compile` zur Laufzeit.

**Regulärer Weg über die API:** `PUT /api/test-admin/tags/{tagId}` mit `pin` im
Body setzt Hash und `protection_mode = pin_required`; `GET
/api/test-admin/status` meldet `pinConfigured`. Beides nur bei
`TAG_TEST_ADMIN_ENVIRONMENT = staging` und gültigem `TAG_TEST_ADMIN_KEY`.
Hinweis (verifiziert 2026-12-17): Der Staging-Wert von `TAG_TEST_ADMIN_KEY_S01`
wird über `test/20-test-staging/import-tag-app-staging-secrets.ps1` aus
`APP_LOCAL_SEED_KEY` in `apps/tag-app/.dev.vars` gesetzt – der lokale Wert
funktioniert daher für Staging-Aufrufe. Secret niemals ausgeben.

**Bekannter Test-PIN:** `nk6tfgiery` → **`246813`** (Staging, `pin_version 3`
seit der Rotation am 2026-12-17). Ein PIN-Wechsel erhöht `pin_version` und
entwertet alle PIN-Sessions sofort; Geräte mit gespeicherter Scan-Quittung
können sich über `/scanlist` ohne neuen Scan erneut freischalten. Beim Setzen
über den Test-Admin `accessVersion`, `contentRevision` und `schemaVersion`
unbedingt unverändert mitschicken.

**Fallback, wenn der Admin-Key unbekannt ist:** Hash mit demselben Verfahren und
dem echten Pepper lokal berechnen (Node-Web-Crypto) und die Zeile per
`wrangler d1 execute` schreiben; `pin_version` dabei erhöhen und alte Sessions
löschen. Der Klartext-PIN bleibt in der Operator-Konsole.

```powershell
# nur Probe, kein Skript im Repo: Hash im neuen Format erzeugen
# (pepper = Wert von APP_PIN_PEPPER_S01, tagId, pin wie benötigt)
node --input-type=module --eval @'
import { readFileSync } from "node:fs";
const pepper = readFileSync(process.env.PEPPER_FILE, "utf8").trim();
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${pepper}\u0000${process.env.TAG}\u0000${process.env.PIN}`), "PBKDF2", false, ["deriveBits"]);
const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256));
const b64 = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
process.stdout.write(`pbkdf2-sha256$100000$${b64(salt)}$${b64(bits)}`);
'@
```

**E2E-Nachweis (zuletzt 2026-12-09 grün):** Der Edge-Router stellt den
signierten Bootstrap aus, deshalb beginnt die Probe am Scan-Host:

```powershell
# 1) Bootstrap holen: 302 auf app-staging mit mode/av/rv/nonce/exp/sig
curl.exe -sI https://s.myqr24.com/t/nk6tfgiery
# 2) falscher PIN -> 404 neutral, richtiger PIN -> 200 + myqr24_tag_access
# 3) danach GET /api/v1/tags/nk6tfgiery/content -> 200
# 4) POST /api/v1/tags/nk6tfgiery/access/public -> 404 (PIN-TAG)
```

Die Bootstrap-Parameter gelten 60 Sekunden; jede Probe muss ihren eigenen
`302` lesen. Erwartete Cookie-Attribute: `HttpOnly; Secure; SameSite=Strict;
Path=/api; Max-Age=2592000`.

## Edge-Router-spezifische Gates

`deploy-edge-router-staging.ps1` setzt voraus:

* `[env.staging]` mit `name = "myqr24-edge-routing-staging"`,
* KV-Bindung `TAG_CONFIG` = `e05d3c9ead4b40b389e0e63db098e87a`,
* Deploy-Zeit-Variable `RANGE_CHECK` = `enforce`, `tolerant` oder `off`,
* auflösbarer proxied DNS-Record für `s.myqr24.com`,
* deklarierte Secrets-Store-Bindings `FEISTEL_SECRET`, `REDIRECT_SIGNING_SECRET` und `APP_BOOTSTRAP_SECRET`, deren `secret_name` im Store existiert.

> **Umstellung abgeschlossen (2026-12-08):** Der Scan-Worker liest seine Secrets
> jetzt als Secrets-Store-Bindings. Die klassischen Worker-Secrets
> `FEISTEL_SECRET` und `REDIRECT_SIGNING_SECRET` wurden **vor** dem Deploy
> gelöscht, weil Cloudflare Binding und Secret nicht unter demselben Namen
> zulässt; die Werte liegen unverändert im Store (`*_S01`). Beleg nach dem
> Deploy: `/`, `/t/rsq45q` und `/t1/rsq45q` liefern `302`, der Codec dekodiert
> `rsq45q` zu `60466176`. Auch der Codec-Worker wurde von seinen klassischen
> Secrets befreit (`FEISTEL_SECRET_S01`, `TAG_CODEC_API_KEY_S01`,
> `TAG_HMAC_SECRET_S01`); er liest ausschließlich die Store-Bindings, `decode`
> und `encode` funktionieren danach unverändert. Ein Strict-Deploy ohne Override
> ist wieder erfolgreich.
>
> **Bereits entfernt:** `TAG_HMAC_SECRET` wurde am 2026-12-08 aus dem
> Staging-Scan-Worker gelöscht (`wrangler secret delete TAG_HMAC_SECRET --env
> staging`). Kein Codepfad liest den Namen – weder versioniert noch
> unversioniert –, weil der lineare 6/8/10-Vertrag keine HMAC-Stufe mehr hat.

Die D1-Bindung `TAG_ROUTING` (`myqr24-stg-db`, `98760be7-c5dd-493d-89d6-cf6c08fbb393`)
ist seit 2026-12-09 aktiv und mitdeployt; der Worker löst interne Routing-Records
(`status`, `protection_mode`, `access_version`, `content_revision`) daraus auf.
Fehlt die Bindung oder der Datensatz, bleibt der interne Zweig fail-closed, und
die KV-Projektion ist unverändert. `APP_BOOTSTRAP_SECRET` ist als Binding
deklariert und muss im Store existieren; der interne Bootstrap-Zweig antwortet
ohne auflösbaren Wert fail-closed.

## Pages-Deployment der TAG-App (Production, kein Preview)

`deploy-pages-staging.ps1` ist der kontrollierte Weg für die statische PWA. Es
baut, deployt **ausschließlich Production** und prüft das Ergebnis per Read-back.

```powershell
# Konfiguration und Wrangler-Login prüfen; baut und deployt nichts
pwsh -NoProfile -File test/20-test-staging/deploy-pages-staging.ps1 -DryRun

# Bauen, als Production deployen, Production-Domain und Fassade prüfen
pwsh -NoProfile -File test/20-test-staging/deploy-pages-staging.ps1
```

**Warum `--branch staging` zwingend ist:** `wrangler pages deploy` verwendet ohne
`--branch` den aktuellen Git-Branch. Der Production-Branch von
`myqr24-staging-test-pwa` ist `staging`. Ein Deploy aus `main` wird deshalb als
**Preview** unter `https://main.myqr24-staging-test-pwa.pages.dev` abgelegt,
während `https://myqr24-staging-test-pwa.pages.dev` unverändert bleibt — die
Fassade `app-staging.myqr24.com` (`PAGES_ORIGIN`) zeigt aber genau dorthin. Das
war APP-BLK-001: korrekter Scan-Redirect, sichtbar aber die alte Testseite.
Staging braucht kein Preview-Deployment; die bewusste Rückkehr auf Preview steht
als Kommentar bei `PAGES_ORIGIN` in `apps/tag-app/wrangler.app-edge.toml`.

| Prüfung nach dem Deploy | Bedingung |
| --- | --- |
| Production-Domain `/` | `200`, `<title>myQR24 TAG</title>`, kein `Staging-Tag-Test` |
| referenziertes Bundle | `/assets/index-*.js` als `application/javascript` |
| Fassade `/` | identische Shell über den Worker |
| `/tests` (beide Origins) | `200` mit der App-Shell, geprüft **ohne** Redirect-Follow; ein `200`-Rewrite auf `index.html` in `_redirects` führt zu `308 → /` und lässt den Direktaufruf auf der Startseite landen |

Ein `200` auf dem Bundle beweist nichts: Für fehlende Assets antwortet die
Pages-Domain mit dem SPA-Fallback `200 text/html`. Deshalb prüft das Skript den
`Content-Type`, pollt bis `-TimeoutSeconds` (Default 180) und bricht mit einem
Hinweis auf `wrangler pages deployment list` ab, falls doch nur ein
Preview-Deployment entstanden ist.

## PWA-Installierbarkeit prüfen

`check-pwa-installability.ps1` prüft, ob eine Origin als PWA installierbar
ausgeliefert wird. Es deployt nichts und schreibt nichts; es liest nur.

```powershell
# Fassade und Pages-Production-Domain
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1

# nur eine Origin (z. B. die lokale Docker-Strecke)
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1 -BaseUrl http://localhost:8786
```

| Prüfung | Bedingung |
| --- | --- |
| `/manifest.webmanifest` | `200`, `Content-Type: application/manifest+json`, `Cache-Control: no-cache`, gültiges JSON |
| `id` | `"/"` — entspricht dem bisherigen impliziten Wert und hält die App-Identität stabil |
| `scope` / `start_url` | `"/"`; `start_url` (`/?source=pwa`) liegt innerhalb von `scope` |
| Icons | `192x192` und `512x512`, echte PNGs (Breite/Höhe aus dem IHDR-Kopf, nicht aus dem Dateinamen) |
| `/service-worker.js` | `200`, JavaScript, `CACHE_NAME` im Inhalt, `Service-Worker-Allowed: /` |
| Startseite | `<link rel="manifest">`, `apple-touch-icon`, Favicon `/qr-icon-192.png`, kein `Staging-Tag-Test` |

**Warum der Inhalt geprüft wird:** Für jede fehlende Datei antwortet Pages mit
dem SPA-Fallback `200 text/html`. Ein `200` auf `/qr-icon-192.png` sagt also
nichts über das Bild aus; erst die PNG-Signatur und die Maße im IHDR-Kopf
beweisen es. Aus demselben Grund prüft das Skript bei `id` auf Gleichheit: Wird
`id` verändert, erzeugt Chrome eine **neue** App — bestehende Installationen
erhalten kein Update mehr, und das Icon erscheint doppelt.

**Wenn Chrome trotz grünem Lauf keine Installation anbietet,** ist die Seite in
aller Regel schon als WebAPK registriert; das Launcher-Icon kann trotzdem
fehlen. Prüfwege: App-Übersicht des Launchers, Android-Einstellungen → Apps,
`chrome://webapks`. Details und Reihenfolge stehen in
`docs/10-Architecture/CLOUDFLARE_PWA_COMPONENT.md`, Abschnitt 8.3.

Direkt nach einem Deploy kann ein bereits gecachtes Manifest noch die alte
Fassung liefern (Rand-Cache, meist unter einer Minute). `_headers` setzt deshalb
`Cache-Control: no-cache` für Manifest und Service Worker.
