# myQR24 home-app

Öffentliche Startseite von myQR24 (`www.myqr24.com`, Staging: `www-staging.myqr24.com`).
Statische Seite, zur **Build-Zeit** gerendert und über **Cloudflare Pages** ausgeliefert.
Keine Bindings, keine Secrets, kein Datenzugriff zur Laufzeit.

## Befehle

```pwsh
npm run build:home              # Build für Staging (apps/home-app/dist)
npm run build:home:production   # Build für Production
npm run test:home               # Build + Tests (vitest)
npm run dev:home                # Build + lokaler Pages-Server auf :8788
npm run deploy:home:staging     # Deploy nach Staging (siehe Skript unten)
```

Aus dem App-Verzeichnis:

```pwsh
node scripts/build.mjs --env staging
node scripts/build.mjs --env production
npx wrangler pages dev dist --port 8788
pwsh -NoProfile -File scripts/deploy-home-app.ps1 -Target staging -DryRun
```

## Konfiguration

Alle Werte sind **Build-Zeit**-Variablen aus `.env.staging` / `.env.production`
(echte Umgebungsvariablen haben Vorrang). Beide Dateien enthalten keine Secrets und
liegen deshalb im Repository.

| Variable | Bedeutung | Pflicht |
| --- | --- | --- |
| `SITE_URL` | öffentliche Adresse der Seite (Canonical, sitemap) | ja |
| `ACCOUNT_BASE_URL` | Login/Registrierung (`account-staging.myqr24.com`) | **ja** (Build bricht sonst ab) |
| `APP_BASE_URL` | Rücksprungziel nach dem Login (`app-staging.myqr24.com/auth/callback`) | **ja** |
| `SCAN_BASE_URL` | Scan-Basis für den Beispiel-TAG (`https://s.myqr24.com/t/`) | ja |
| `EXAMPLE_TAG_ID` | Beispiel-TAG im Hero (6/8/10 Base36-Zeichen); leer = kein QR | nein |
| `SITE_ENV` | `staging` oder `production` | ja |
| `NOINDEX` | Staging `true`, Production `false` (Skript erzwingt das) | ja |
| `LANGS` | verfügbare Sprachen, aktuell `de` | nein |
| `OPERATOR_NAME` / `OPERATOR_ADDRESS` / `OPERATOR_EMAIL` | Impressum und Datenschutz | für Production **Pflicht** |

## Aufbau

```text
src/site.mjs            Konfiguration laden, prüfen, Auth-Links bauen
src/content.mjs         Inhalte: Stufen, Presets, FAQ, Copy, Footer
src/layout.mjs          Seitenrahmen, Header/Footer, Karten, Preisleiter, Tabellen
src/qr.mjs              QR-Code als SVG (Build-Zeit)
src/pages/*.mjs         je Seite ein Template
src/styles/site.css     Tokens und Komponenten (keine externen Schriften)
src/client/site.js      ~1 KB: `state` für Logins ergänzen
scripts/build.mjs       erzeugt dist/ inkl. _headers, _redirects, robots, sitemap
scripts/deploy-home-app.ps1  Deploy-Skript (Build, Tests, Prüfungen, Upload, Smoke-Test)
test/*.test.mjs         Struktur-, Inhalts-, Sicherheits- und Konfigurationstests
```

## Deploy-Skript

`scripts/deploy-home-app.ps1` läuft wie das Skript der account-app in festen Stufen:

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
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target staging -DryRun
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target staging
pwsh -NoProfile -File apps/home-app/scripts/deploy-home-app.ps1 -Target production -AllowProduction
```

**Production ist ohne `-AllowProduction` gesperrt.** Ein fehlgeschlagener Smoke-Test
bleibt eine Warnung (Custom Domain greift oft erst nach Minuten); mit `-StrictSmoke`
bricht das Skript ab. Ohne Token in CI: `-SkipProjectCheck`.

## Nach dem ersten Deployment

1. Custom Domain verbinden (**Dashboard**): Workers & Pages → `myqr24-home` →
   *Custom domains* → *Set up a domain* → `www-staging.myqr24.com`.
   Wrangler 4.144 hat **keinen** CLI-Befehl für Pages-Domains; ein bestehender
   Wildcard-Eintrag `*.myqr24.com` wird dabei durch den spezifischeren Eintrag ersetzt.
2. Route des alten Workers freigeben: in `apps/platform-home/wrangler.toml` die Route
   `www.myqr24.com/*` entfernen (sonst gewinnt der bisherige „under construction"-Worker).
3. `EXAMPLE_TAG_ID` setzen (aktiver Staging-TAG), erneut deployen – dann zeigt der Hero
   QR-Code, TAG-ID und Status.
4. Für Production zusätzlich `OPERATOR_*` in `.env.production` füllen.

Bis die Custom Domain verbunden ist, ist die Staging-Fassung unter diesen Adressen erreichbar:

```text
https://staging.myqr24-home.pages.dev   (Branch-Alias, immer aktuell)
https://<deployment-id>.myqr24-home.pages.dev  (unveränderliches Deployment)
```

Smoke-Test manuell:

```pwsh
node scripts/smoke.mjs --base https://staging.myqr24-home.pages.dev
```

## Nicht Teil dieser App

Konto, Login, TAG-Verwaltung, Zahlungen und Inhalte liegen in `apps/account-app` und
`apps/tag-app`. Die Startseite verlinkt nur dorthin und kennt keine Sessions.
