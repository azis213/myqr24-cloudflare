# Status: myQR24 home-app

**Stand:** 2026-12-11
**Bezug:** [`Umsetzungsplan.md`](Umsetzungsplan.md), [`Plattform-Spezifikation.md`](Plattform-Spezifikation.md), [`Preis-und-Feature-Matrix.md`](Preis-und-Feature-Matrix.md)

## Umgebung

| Umgebung | Seite | Projekt | Branch | Index |
| --- | --- | --- | --- | --- |
| Staging | `https://staging.myqr24-home.pages.dev` (Ziel: `www-staging.myqr24.com`) | Pages `myqr24-home` | `staging` | `noindex` + Staging-Banner |
| Production | `https://www.myqr24.com` | Pages `myqr24-home` | `main` | indexierbar (gesperrt bis `-AllowProduction`) |

**Deployment 2026-12-11:** Projekt `myqr24-home` angelegt, 23 Dateien je Deployment.
Aktuellster Deploy: `staging.myqr24-home.pages.dev` (Branch-Alias, immer aktuell).
Verifiziert per `scripts/smoke.mjs`: `/de/` 200, Titel „myQR24 – Ein TAG. Jeder Zweck. Ein Scan.",
genau eine `h1`, `/healthz` 200 (`status=ok`), `/` 302 → `/de/`, CSP ohne `unsafe-inline`,
`nosniff`; Hero enthält QR-SVG, TAG-ID und Scan-Link zu `s.myqr24.com/t/56cvus01p4`.
`www-staging.myqr24.com` antwortet noch mit 404, weil die Custom Domain im Dashboard
verbunden werden muss (Wrangler 4.144 hat keinen CLI-Befehl dafür).

**Hero-Beispiel:** `EXAMPLE_TAG_ID=56cvus01p4` (aktiver Staging-TAG, Scan führt auf
`app-staging.myqr24.com`). Der Build erzeugt daraus QR-SVG, TAG-ID und Statuszeile.

## Was umgesetzt ist

| Etappe | Inhalt | Status |
| --- | --- | --- |
| **W1** | Workspace, Build (`scripts/build.mjs`), Assets, Tokens, `_headers`/`_redirects`/`healthz` | **fertig** |
| **W2** | Startseite S1–S14 inkl. Preisleiter, FAQ, Regionen, Sticky-CTA | **fertig** |
| **W3** | 13 Unterseiten inkl. Impressum, Datenschutz, AGB (Mindestfassung) | **fertig** |
| **W4** | Deploy-Skript mit Gates, Build-Prüfung, Projektanlage, Upload, Smoke-Test | **fertig** (Upload offen, siehe unten) |
| **W5** | Login-Limit `HOME_APP_USER_COUNT=10` in der account-app | **fertig** (Tests `TC-QUOTA-01…07`) |
| **W5c** | Zahlungssimulation (`PAYMENT_MODE`) | **offen** – Konzept in Umsetzungsplan Kapitel 12 |
| **W6** | Automatisierte Tests der Startseite | **fertig** (34 Tests) |
| **W6** | Manuelle Abnahme (Lighthouse, Screenreader, echter Scan) | **offen** |
| **W7** | README, STATUS, Umsetzungsplan-Update | **fertig** |

## Tests

```pwsh
npm run test:home     # Build + 34 Tests (Struktur, Inhalte, Sicherheit, Konfiguration)
npm run test:account  # 106 Tests inkl. TC-QUOTA-01…07
```

Abgedeckt: 14 Seiten vorhanden · genau eine `h1` je Seite · Titel/Description/Canonical ·
keine Template-Reste · interne Links existieren · keine Drittanbieter-Ressourcen ·
CSP ohne `unsafe-inline` · `_redirects` `/` → `/de/` · `robots.txt` Disallow auf Staging ·
`sitemap.xml` vollständig · sechs Preisstufen in Reihenfolge · Free-Grenzen · acht FAQ ·
beide Regionen · drei Add-ons · keine unbelegten Aussagen · fail-closed-Konfiguration ·
Auth-Links mit `redirect_uri`/`lang`/`region` · Beispiel-TAG mit/ohne `EXAMPLE_TAG_ID`.

## Offene Punkte vor dem Staging-Test

1. ~~Pages-Projekt anlegen und uploaden~~ – **erledigt** (Branch-Alias `staging.myqr24-home.pages.dev`).
2. **Custom Domain** verbinden: Dashboard → `myqr24-home` → *Custom domains* →
   `www-staging.myqr24.com` (ersetzt den Wildcard-Eintrag für diesen Host).
3. **Alte Route freigeben:** `www.myqr24.com/*` in `apps/platform-home/wrangler.toml`
   entfernen, damit der „under construction"-Worker nicht mehr greift (erst vor Production).
4. **`EXAMPLE_TAG_ID`** in `.env.staging` setzen (aktiver Staging-TAG), sonst zeigt der
   Hero keinen QR – bewusst ohne Ersatzaussage.
5. **Betreiberangaben** (`OPERATOR_*`) ergänzen; Impressum/Datenschutz zeigen bis dahin
   einen sichtbaren Hinweis.
6. **account-app migrieren und deployen**, damit `HOME_APP_USER_COUNT=10` greift:
   `pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target staging`
7. **Manuelle Abnahme** nach Plan 9.1 (Lighthouse, Tastatur, Scan mit Handy, 10-Nutzer-Test).

## Betriebshinweise

- Limit zurücksetzen: `npx wrangler d1 execute account-db-eu-stg --remote --command "DELETE FROM access_quota_members;"`
- Belegung ansehen: `SELECT region, COUNT(*) FROM access_quota_members GROUP BY region;`
- Rollback Startseite: Pages → Deployments → vorheriges Deployment aktivieren.
- Die Startseite hat keine Secrets; `.env.staging` und `.env.production` dürfen im Repo liegen.

## Änderungshistorie

| Datum | Änderung |
| --- | --- |
| 2026-12-11 | Erste Fassung: W1–W4 umgesetzt, Login-Limit in der account-app, 34 Tests grün |
