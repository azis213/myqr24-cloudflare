# Status: myQR24 home-app

**Stand:** 2026-12-12
**Bezug:** [`Umsetzungsplan.md`](Umsetzungsplan.md), [`Plattform-Spezifikation.md`](Plattform-Spezifikation.md), [`Preis-und-Feature-Matrix.md`](Preis-und-Feature-Matrix.md)
**TAG-Verwaltung:** Die Spezifikation für „Meine Tags", TAG-Assistent, TAG-Detail und Tarifdarstellung
liegt jetzt bei der App: [`apps/tag-app/docs/Tag-App-Spezifikation.md`](../../tag-app/docs/Tag-App-Spezifikation.md).
Kapitel 12 dieser Spezifikation ist nur noch eine Kurzfassung mit Verweis; die Preisleiter der
Startseite und die Matrix bleiben hier führend.

**Gestaltung:** Farben, Typografie und Formen sind zentral dokumentiert in
[`docs/50-Design/app-design/`](../../../docs/50-Design/app-design/README.md)
(`tokens.md`, `home-app.md`). Die App führt ihre Kopie in `src/styles/site.css`.

## Umgebung

| Umgebung | Seite | Projekt | Branch | Index |
| --- | --- | --- | --- | --- |
| Staging | `https://www-staging.myqr24.com` | Pages `myqr24-home` | `main` | `noindex` + Staging-Banner |
| Production | `https://www.myqr24.com` | Pages `myqr24-home` | `main` | indexierbar (gesperrt bis `-AllowProduction`) |

**Deployment 2026-12-11:** Custom Domain `www-staging.myqr24.com` ist am Projekt
`myqr24-home` verbunden; Pages liefert sie **direkt** aus (Production-Branch). Eine Custom
Domain zeigt immer auf `main`, deshalb wird Staging aktuell auf `main` deployt
(`PAGES_PROJECT=myqr24-home`, `PAGES_BRANCH=main` in `.env.staging`). Verifiziert:
`/de/` 200 (CSP, 23 KB), `/auth/callback/` 200, `/healthz` 200 (`status=ok`), `/` 302 → `/de/`.
Der frühere Übergangs-Worker `myqr24-home-staging-proxy` wurde gelöscht, die Dateien
(`wrangler.staging-proxy.toml`, `worker/staging-proxy.mjs`) sind aus dem Repo entfernt.

**Hero-Beispiel:** `EXAMPLE_TAG_ID=56cvus01p4` (aktiver Staging-TAG, Scan führt auf
`app-staging.myqr24.com`). Der Build erzeugt daraus QR-SVG, TAG-ID und Statuszeile.

**Anmeldung (Endstand 2026-12-11): Authorization Code + PKCE.** Die Startseite bleibt
statisch und hält kein Secret; sie tauscht den Einmal-Code im Browser gegen ein Token
(siehe [`ADR-004`](../../../docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md)).

| Schritt | Ergebnis |
| --- | --- |
| „Anmelden"/„TAG anlegen" | `site.js` erzeugt Verifier + `state`, hängt `code_challenge` (S256) an: `account-staging.myqr24.com/login|register?redirect_uri={SITE_URL}/auth/callback&state=…&code_challenge=…&code_challenge_method=S256` |
| Login in der account-app | setzt IdP-Cookies (SSO) und antwortet `303` auf `/auth/callback?code=…&state=…` |
| `/auth/callback` | prüft `state`, ruft `POST /api/v1/token` mit `{code, redirect_uri, code_verifier}` **ohne API-Key**, speichert das Token im `sessionStorage` und leitet auf `/de/` |
| Kopfzeile | `GET /api/v1/session` mit `Authorization: Bearer` → Konto-Chip, „Meine Tags", „Abmelden" (löscht Token **und** IdP-Session) |

Zusätzlich bleiben `redirect_uri`, `state` und die PKCE-Challenge über **jeden GET-Schritt**
erhalten (Regionswechsel, Links `Anmelden`/`Registrieren`/`Zur Anmeldung`) – sonst landete man
nach einem Regionswechsel auf `/account` statt in der aufrufenden App.

**End-to-End-Nachweis (live, temporäres Testkonto, danach gelöscht):** Challenge im Formular
(`S256`) → `POST /login` **303** auf `/auth/callback?code=…` → CORS-Preflight `204` →
falscher Verifier `400 invalid_grant` → richtiger Verifier **200 + Token ohne API-Key** →
`GET /api/v1/session` mit Bearer **200 authenticated** → Replay `400 invalid_grant`.

**Auslieferung:** `www-staging.myqr24.com` ist als Custom Domain am Projekt `myqr24-home`
verbunden (Pages, Production-Branch `main`); die frühere Übergangs-Brücke ist entfernt.
`pages.dev` bleibt als Vorschau-Alias nutzbar. Vor dem Produktivbetrieb muss Staging in ein
eigenes Projekt (`myqr24-home-staging`) umziehen, sonst teilen beide Umgebungen dieselbe
Production-Branch.

**Gelernt aus der Fehlersuche (bleibt relevant):**
1. **CSP `form-action` gilt auch für die Weiterleitung nach einem Formular-POST.** Fehlt die
   Ziel-Origin, blockiert der Browser den Rücksprung stumm; die CSP wird deshalb zur Laufzeit
   aus `APP_REDIRECT_URIS` gebaut.
2. **CSRF-Token muss nach einem abgelehnten POST erneuert werden**, sonst scheitert jeder
   weitere Klick („Sicherheits-Token abgelaufen").
3. **Assets brauchen einen Inhalts-Hash im Namen**, sonst liefert das CDN mit
   `immutable`-Cache eine veraltete `site.js` aus.
4. **Trägerfelder müssen jeden GET-Schritt überleben.** Regionswechsel und die Links
   `Anmelden`/`Registrieren`/`Zur Anmeldung` tragen `redirect_uri`, `state` und die
   PKCE-Challenge als Query-Parameter (ohne `_csrf`). Vorher ging das Rücksprungziel beim
   Regionswechsel verloren und der Login endete auf `/account`.

**Host-Bindung (2026-12-11):** `account-staging.myqr24.com` ist als **Custom Domain** am Worker
`myqr24-account-staging` hinterlegt (vorher nur eine Worker-Route). Die Route ist aus
`apps/account-app/wrangler.toml` entfernt; Deploy und Login funktionieren unverändert.

## Was umgesetzt ist

| Etappe | Inhalt | Status |
| --- | --- | --- |
| **W1** | Workspace, Build (`scripts/build.ts`), Assets, Tokens, `_headers`/`_redirects`/`healthz` | **fertig** |
| **W2** | Startseite S1–S14 inkl. Preisleiter, FAQ, Regionen, Sticky-CTA | **fertig** |
| **W3** | 13 Unterseiten inkl. Impressum, Datenschutz, AGB (Mindestfassung) | **fertig** |
| **W4** | Deploy-Skript mit Gates, Build-Prüfung, Projektanlage, Upload, Smoke-Test | **fertig** |
| **W5** | Login-Limit `HOME_APP_USER_COUNT=10` in der account-app | **fertig** (Tests `TC-QUOTA-01…07`) |
| **W5b** | Login mit Authorization Code + PKCE, Konto-Anzeige auf der Startseite | **fertig** (ADR-004) |
| **W5c** | Zahlungssimulation (`PAYMENT_MODE`) | **offen** – Konzept in Umsetzungsplan Kapitel 12 |
| **W6** | Automatisierte Tests der Startseite | **fertig** (41 Tests) |
| **W6** | Manuelle Abnahme (Lighthouse, Screenreader, echter Scan) | **offen** |
| **W7** | README, STATUS, Umsetzungsplan-Update | **fertig** |

## Tests

```pwsh
npm run test:home     # Typen (tsc) + Build + 41 Tests (Struktur, Inhalte, Sicherheit, Konfiguration, PKCE)
npm run test:account  # 112 Tests inkl. TC-QUOTA-01…07 und PKCE-Tausch
```

Abgedeckt: 15 Seiten vorhanden · genau eine `h1` je Seite · Titel/Description/Canonical ·
keine Template-Reste · interne Links existieren · keine Drittanbieter-Ressourcen ·
CSP ohne `unsafe-inline` · `_redirects` `/` → `/de/` · `robots.txt` Disallow auf Staging ·
`sitemap.xml` vollständig · sechs Preisstufen in Reihenfolge · Free-Grenzen · acht FAQ ·
beide Regionen · drei Add-ons · keine unbelegten Aussagen · fail-closed-Konfiguration ·
Auth-Links mit `redirect_uri` · PKCE (`code_challenge`, S256, `code_verifier`, Token-Tausch) ·
Beispiel-TAG mit/ohne `EXAMPLE_TAG_ID`.

## Offene Punkte vor dem Staging-Test

1. ~~Pages-Projekt anlegen und uploaden~~ – **erledigt** (`myqr24-home`, Branch `main`).
2. ~~Custom Domain verbinden~~ – **erledigt** (`www-staging.myqr24.com`, Pages liefert direkt).
3. **Alte Route freigeben:** `www.myqr24.com/*` in `apps/platform-home/wrangler.toml`
   entfernen, damit der „under construction"-Worker nicht mehr greift (erst vor Production).
4. **Betreiberangaben** (`OPERATOR_*`) ergänzen; Impressum/Datenschutz zeigen bis dahin
   einen sichtbaren Hinweis.
5. **Projekttrennung vor Production:** eigenes Projekt `myqr24-home-staging` anlegen,
   Domain umhängen, `PAGES_PROJECT` in `.env.staging` ändern (siehe README).
6. **Manuelle Abnahme** nach Plan 9.1 (Lighthouse, Tastatur, Scan mit Handy, 10-Nutzer-Test).

## Betriebshinweise

- Limit zurücksetzen: `npx wrangler d1 execute account-db-eu-stg --remote --command "DELETE FROM access_quota_members;"`
- Belegung ansehen: `SELECT region, COUNT(*) FROM access_quota_members GROUP BY region;`
- Rollback Startseite: Pages → Deployments → vorheriges Deployment aktivieren.
- Die Startseite hat keine Secrets; `.env.staging` und `.env.production` dürfen im Repo liegen.

## Änderungshistorie

| Datum | Änderung |
| --- | --- |
| 2026-12-11 | Erste Fassung: W1–W4 umgesetzt, Login-Limit in der account-app, 34 Tests grün |
| 2026-12-17 | Marken-Refresh nach Brand-Sheet: Tokens Deep Navy/Cyber Blue/Scan Cyan/Digital Purple, Wortmarke „my**QR24**" mit Verlauf, neues Icon inkl. PNGs, Blueprint-Raster in Hero und Abschluss-Sektion, Sektionsnummern `01 | …`; 41 Tests grün |
| 2026-12-17 | TypeScript + Vite: `src/**` auf `.ts` umgestellt, `tsc --noEmit` als Gate, Vite bündelt nur Client-JS/CSS (`site.<hash>.css|js`), HTML bleibt Build-Zeit; neue Skripte `deploy-staging.ps1` und `start-local.ps1`; Icon aus `MyQR24_APP_ICON.jpeg` gilt jetzt auch in der TAG-App-PWA (Service-Worker-Cache `v5`) |
| 2026-12-18 | Icons identisch zur TAG-App aus dem gemeinsamen Master `assets/Desing/MyQR24_APP_ICON_1024.png`: `icon.svg` entfernt, Header/Footer nutzen `qr-icon-192.png` (32 px), Manifest zusätzlich `maskable`, `/brand/*` mit 7 Tagen Cache; neuer Test `test/icons.test.mjs` (46 Tests) |
| 2026-12-18 | Icons zentralisiert: Design-Master, Generierung (`make-icons.mjs`) und Verteilung (`sync-icons.mjs`) liegen in `docs/50-Design/app-icons`; `qr-icon-1024.png` ersetzt `app-icon-1024.png`, App-Skript `make-brand-assets.ts` entfernt. Übernahme per `npm run icons:gen` / `icons:sync` / `icons:check` |
| 2026-12-18 | `maskable-512.png` ist jetzt randlos (Motiv 100 %); Kachelränder und Klammernspitzen werden von der Launcher-Maske beschnitten. Neue Option `--maskable-scale` (bzw. `MASKABLE_SCALE`) zum Verkleinern ohne Codeänderung |
