# myQR24 home-app

Öffentliche Startseite von myQR24 (`www.myqr24.com`, Staging: `www-staging.myqr24.com`).
Statische Seite, zur **Build-Zeit** gerendert und über **Cloudflare Pages** ausgeliefert.
Keine Bindings, keine Secrets, kein Datenzugriff zur Laufzeit.

## Anmeldung

Die Startseite bleibt statisch; die **account-app** ist die Autorität für die Session.
Angemeldet wird mit **Authorization Code + PKCE** (RFC 7636) – siehe
[ADR-004](../../docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md).

```text
1. Klick „Anmelden": site.js erzeugt Verifier (32 Byte) + state,
   Challenge = base64url(SHA-256(verifier)), beides in sessionStorage
2. account-app /login?redirect_uri={SITE_URL}/auth/callback&state=…&code_challenge=…&code_challenge_method=S256
3. Login setzt die IdP-Cookies (SSO) und antwortet 303 auf
   {SITE_URL}/auth/callback?code=…&state=…
4. /auth/callback prüft state und tauscht den Code:
   POST {ACCOUNT}/api/v1/token  { code, redirect_uri, code_verifier }   (ohne API-Key)
5. Token (12 h) liegt im sessionStorage; /de/ fragt GET /api/v1/session
   mit `Authorization: Bearer` und zeigt Konto-Chip, „Meine Tags", „Abmelden"
```

Voraussetzungen:

| Seite | Einstellung |
| --- | --- |
| account-app | `APP_REDIRECT_URIS` enthält `{SITE_URL}/auth/callback` (exakter String) und `SITE_URL` im `form-action` der CSP |
| account-app | `CORS_ALLOWED_ORIGINS` enthält `{SITE_URL}` (für `POST /token` und `GET /session`) |
| home-app | `SITE_URL` = tatsächlich erreichbare Adresse (bestimmt `redirect_uri`) |
| Browser | `sessionStorage` und `crypto.subtle` (jeder aktuelle Browser) |

Ohne JavaScript bleibt die Seite vollständig lesbar – dann steht dauerhaft „Anmelden" in der
Kopfzeile. „Abmelden" löscht das Token **und** beendet die IdP-Session
(`GET /api/v1/csrf` + `POST /api/v1/logout`).

Es gibt **kein Secret** in der Startseite: der API-Key der account-app bleibt Server-Clients
vorbehalten; der Token-Tausch ist allein durch PKCE geschützt.

### Assets

`site.css` und `site.js` tragen einen **Inhalts-Hash im Dateinamen** (`site.<hash>.css|js`) und
werden mit `Cache-Control: public, max-age=31536000, immutable` ausgeliefert. Nach einer
Änderung entsteht automatisch ein neuer Name – ein veraltetes CDN-Objekt kann den Client also
nicht mehr blockieren.

Voraussetzungen (gegenseitig, sonst bleibt es beim abgemeldeten Zustand):

| Seite | Einstellung |
| --- | --- |
| account-app | `APP_REDIRECT_URIS` enthält `{SITE_URL}/auth/callback` (exakter String) |
| account-app | `CORS_ALLOWED_ORIGINS` enthält `{SITE_URL}` (für `GET /session` mit Credentials) |
| home-app | `SITE_URL` = tatsächlich erreichbare Adresse der Seite |
| Browser | Cookies der account-app (SameSite=Lax, gleiche Site `myqr24.com`) |

Ohne JavaScript funktioniert die Seite vollständig; dann steht dauerhaft „Anmelden" in der
Kopfzeile (kein Konto-Chip). Abmelden läuft über `GET /api/v1/csrf` + `POST /api/v1/logout`
mit `credentials: "include"`; schlägt das fehl, bleibt der Weg über die Konto-Seite.

## Befehle

```pwsh
npm run build:home              # Build für Staging (apps/home-app/dist)
npm run build:home:production   # Build für Production
npm run test:home               # Typen (tsc) + Build + Tests (vitest)
npm run start:home              # Build + lokaler Pages-Server auf :8788
npm run dev:home                # dasselbe (Alias auf start-local.ps1)
npm run deploy:home:staging     # Deploy nach Staging (deploy-staging.ps1)
```

Aus dem App-Verzeichnis:

```pwsh
npx vite-node scripts/build.ts --env staging
npx vite-node scripts/build.ts --env production
npm run check                                   # tsc --noEmit
pwsh -NoProfile -File scripts/start-local.ps1    # Build + wrangler pages dev
pwsh -NoProfile -File scripts/start-local.ps1 -SkipBuild -Port 8790 -Open
pwsh -NoProfile -File scripts/deploy-staging.ps1 -DryRun
pwsh -NoProfile -File scripts/deploy-staging.ps1 -Yes -StrictSmoke
```

### Lokal starten

`scripts/start-local.ps1` baut die gewählte Umgebung und startet `wrangler pages dev`.
Damit gelten lokal dieselben Regeln wie bei Cloudflare Pages: `_headers` (CSP, Cache),
`_redirects`, `/healthz` und der Staging-Banner.

```pwsh
pwsh -NoProfile -File scripts/start-local.ps1                 # http://localhost:8788/de/
pwsh -NoProfile -File scripts/start-local.ps1 -Open           # zusätzlich Browser öffnen
pwsh -NoProfile -File scripts/start-local.ps1 -Env production -SkipBuild
```

Hinweis: Login und Scan bleiben auf die Ziele aus `.env.<Env>` gerichtet
(`account-staging.myqr24.com`); der Konto-Chip funktioniert nur unter der echten
Domain `www-staging.myqr24.com` (gleiche Site wie die account-app), nicht auf `localhost`.


## Konfiguration

Alle Werte sind **Build-Zeit**-Variablen aus `.env.staging` / `.env.production`
(echte Umgebungsvariablen haben Vorrang). Beide Dateien enthalten keine Secrets und
liegen deshalb im Repository.

| Variable | Bedeutung | Pflicht |
| --- | --- | --- |
| `SITE_URL` | öffentliche Adresse der Seite (Canonical, sitemap, **Rücksprungziel nach dem Login**) | ja |
| `ACCOUNT_BASE_URL` | Login/Registrierung (`account-staging.myqr24.com`) | **ja** (Build bricht sonst ab) |
| `APP_BASE_URL` | Rücksprungziel nach dem Login (`app-staging.myqr24.com/auth/callback`) | **ja** |
| `SCAN_BASE_URL` | Scan-Basis für den Beispiel-TAG (`https://s.myqr24.com/t/`) | ja |
| `EXAMPLE_TAG_ID` | Beispiel-TAG im Hero (6/8/10 Base36-Zeichen); leer = kein QR | nein |
| `SITE_ENV` | `staging` oder `production` | ja |
| `NOINDEX` | Staging `true`, Production `false` (Skript erzwingt das) | ja |
| `LANGS` | verfügbare Sprachen, aktuell `de` | nein |
| `OPERATOR_NAME` / `OPERATOR_ADDRESS` / `OPERATOR_EMAIL` | Impressum und Datenschutz | für Production **Pflicht** |
| `PAGES_PROJECT` / `PAGES_BRANCH` | Pages-Projekt und Branch für den Upload (Default: Projekt aus `wrangler.toml`, Branch `main`/`staging`) | nein |

### Pages-Projekt und Branch

Eine **Custom Domain zeigt immer auf die Production-Branch** eines Pages-Projekts.
Deshalb läuft Staging derzeit auf `main` des Projekts `myqr24-home`, an dem
`www-staging.myqr24.com` hängt:

```text
myqr24-home   branch main   -> https://www-staging.myqr24.com   (Staging, noindex)
              preview       -> https://<deployment-id>.myqr24-home.pages.dev
```

Vor dem Produktivbetrieb muss Staging in ein eigenes Projekt umziehen, sonst teilen sich
beide Umgebungen dieselbe Production-Branch:

1. Projekt `myqr24-home-staging` anlegen und dorthin deployen
   (`PAGES_PROJECT=myqr24-home-staging` in `.env.staging`).
2. Im Dashboard die Domain `www-staging.myqr24.com` vom Projekt `myqr24-home` lösen und
   dem neuen Projekt zuweisen, `www.myqr24.com` an `myqr24-home` binden.
3. Deploy-Skript erneut ausführen und `smoke.mjs` auf beiden Domains prüfen.

## Aufbau

```text
src/site.ts             Konfiguration laden, prüfen, Auth-Links bauen
src/types.ts            Site, Page, SectionOptions, AssetPaths …
src/content.ts          Inhalte: Stufen, Presets, FAQ, Copy, Footer
src/layout.ts           Seitenrahmen, Header/Footer, Karten, Preisleiter, Tabellen
src/qr.ts               QR-Code als SVG (Build-Zeit)
src/pages/*.ts          je Seite ein Template
src/styles/site.css     Tokens und Komponenten (keine externen Schriften)
src/client/site.ts      PKCE-Client (~3,8 KB gebündelt, Budget 9 KB)
src/vite-env.d.ts       Vite-Typen für Asset-Importe (`*.css`)
vite.config.ts          bündelt nur Client-JS + CSS (Hash im Namen)
tsconfig.json           strict, noEmit; `npm run check` prüft die Typen
scripts/build.ts        erzeugt dist/ inkl. _headers, _redirects, robots, sitemap
scripts/deploy-home-app.ps1  Deploy-Engine (Vorprüfung, Gates, Upload, Smoke-Test)
scripts/deploy-staging.ps1   Einstieg für den Staging-Deploy (ruft die Engine auf)
scripts/start-local.ps1      Build + `wrangler pages dev` für die lokale Arbeit
test/*.test.mjs         Struktur-, Inhalts-, Sicherheits- und Konfigurationstests
```

### Warum TypeScript + Vite, aber kein Runtime-Framework

`tsc --noEmit` prüft Konfiguration, Inhalte und Templates vor dem Deploy; Vite bündelt
ausschließlich `src/client/site.ts` und `src/styles/site.css` und vergibt dabei die
gehashten Namen (`/assets/site.<hash>.css|js`). Das HTML entsteht weiterhin zur
**Build-Zeit** in `scripts/build.ts`; es gibt keinen Worker, keine Bindings und keinen
Laufzeit-Code. Deshalb bleibt die Seite statisch auf Cloudflare Pages und `_headers`
liefert `/assets/*` unverändert ein Jahr `immutable` aus.

### Marke und Icons

Die Gestaltung folgt dem Brand-Sheet: Deep Navy `#0A2540`, Cyber Blue `#0066FF`,
Scan Cyan `#00F2FE` (nur dekorativ), Digital Purple `#7B2CBF`, Weiß. Alle Werte stehen als
Tokens in `src/styles/site.css`; die Wortmarke „my**QR24**" trägt den Verlauf Blau → Violett
per `background-clip: text` (einfarbiger Fallback inklusive), Hero und Abschluss-Sektion
zeigen das Blueprint-Raster, die Startseite nummeriert ihre Kapitel `01 | …`.

Die Icons werden **außerhalb dieser App** erzeugt und zentral verwaltet:
`docs/50-Design/app-icons` (Master, Skripte, `gen-icons`). Diese App enthält nur die
fertigen PNGs unter `public/brand/` – keine Design-Vorlagen und keinen
Generierungsschritt. Übernehmen (aus dem Repository-Wurzelverzeichnis):

```pwsh
npm run icons:gen     # zentral aus dem Master erzeugen
npm run icons:sync    # nach apps/home-app/public/brand/ und apps/tag-app/public/ kopieren
npm run icons:check   # prüfen, ob beide Apps aktuell sind (Exitcode 1 bei Abweichung)
```

Dateinamen (identisch zur TAG-App): `qr-icon-192.png`, `qr-icon-512.png`,
`qr-icon-1024.png`, `apple-touch-icon-180.png`, `maskable-512.png`. Header und Footer
nutzen `/brand/qr-icon-192.png` (32 px); ein `icon.svg` gibt es bewusst nicht.
`apple-touch-icon` und `maskable` sind deckend, die übrigen Icons transparent.
`/brand/*` wird mit 7 Tagen Cache ausgeliefert (feste Dateinamen, deshalb kein
`immutable`).

## Deploy-Skripte

`scripts/deploy-staging.ps1` ist der Einstieg für Staging: Es prüft `.env.staging`
(`SITE_ENV`, `NOINDEX`, Pflicht-URLs), zeigt Projekt, Branch und Ziel-Domain an, fragt
einmal nach (`-Yes` überspringt) und ruft dann `scripts/deploy-home-app.ps1 -Target staging`
auf. Die Prüfungen und der Upload liegen bewusst nur dort.

`scripts/deploy-home-app.ps1` läuft in festen Stufen:

1. Vorprüfung: `.env.<ziel>`, Projektname, `SITE_ENV`, `NOINDEX`, Betreiberangaben
2. Qualitätsgates: Staging-Build + `vitest run`
3. Zielbuild (`--env <ziel>`)
4. Build-Prüfung: CSP ohne `unsafe-inline`, keine Drittanbieter-Ressourcen, `h1`,
   Staging-Banner bzw. dessen Abwesenheit in Production
5. Pages-Projekt prüfen/anlegen (`--production-branch main`)
6. Upload (`dist`, Branch `staging` bzw. `main`)
7. Smoke-Test auf `SITE_URL` (`/de/`, `/healthz`) mit Wiederholung

Beispiele:

```pwsh
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1 -DryRun
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target production -AllowProduction
```

**Production ist ohne `-AllowProduction` gesperrt.** Ein fehlgeschlagener Smoke-Test
bleibt eine Warnung (Custom Domain greift oft erst nach Minuten); mit `-StrictSmoke`
bricht das Skript ab. Ohne Token in CI: `-SkipProjectCheck`.

## Auslieferung und Konto-Chip

`www-staging.myqr24.com` hängt als Custom Domain am Pages-Projekt `myqr24-home` und wird
direkt von Pages ausgeliefert (seit 2026-12-11). Der frühere Übergangs-Worker
(`wrangler.staging-proxy.toml`) ist entfernt.

Warum die Domain dafür nötig war: `pages.dev` ist eine **eigene Site**. Cookies der
account-app (`SameSite=Lax`) werden von `<projekt>.pages.dev` nicht mitgesendet – dort
bliebe die Startseite dauerhaft „abgemeldet". Unter `www-staging.myqr24.com` ist die Site
gleich (`myqr24.com`), deshalb funktioniert der Konto-Chip.

Der `pages.dev`-Alias bleibt als **Vorschau** nutzbar (identischer Inhalt), zeigt aber
bewusst keinen angemeldeten Zustand.

## Nach dem ersten Deployment

1. ~~Custom Domain verbinden~~ – **erledigt** (`www-staging.myqr24.com` → `myqr24-home`).
2. Route des alten Workers freigeben: in `apps/platform-home/wrangler.toml` die Route
   `www.myqr24.com/*` entfernen (sonst gewinnt der bisherige „under construction"-Worker).
3. `EXAMPLE_TAG_ID` setzen (aktiver Staging-TAG), erneut deployen – dann zeigt der Hero
   QR-Code, TAG-ID und Status.
4. Für Production zusätzlich `OPERATOR_*` in `.env.production` füllen und die Projekttrennung
   nachziehen (siehe „Pages-Projekt und Branch").

Adressen der Staging-Fassung:

```text
https://www-staging.myqr24.com                  (Domain, Konto-Chip sichtbar)
https://myqr24-home.pages.dev                   (Production-Branch = staging, kein Chip)
https://<deployment-id>.myqr24-home.pages.dev   (unveränderliches Deployment)
```

Smoke-Test manuell:

```pwsh
node scripts/smoke.mjs --base https://staging.myqr24-home.pages.dev
```

## Nicht Teil dieser App

Konto, Login, TAG-Verwaltung, Zahlungen und Inhalte liegen in `apps/account-app` und
`apps/tag-app`. Die Startseite verlinkt nur dorthin und kennt keine Sessions.
