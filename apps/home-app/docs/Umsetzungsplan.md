# Umsetzungsplan: myQR24 home-app (Staging)

**Version:** 1.0
**Stand:** 2026-12-11
**Ziel:** Die Startseite von `www.myqr24.com` ist auf **Staging** erreichbar, führt in Login und Registrierung und ist dort mit **maximal 10 Testnutzern** benutzbar.
**Grundlage:** [`Plattform-Spezifikation.md`](Plattform-Spezifikation.md) (v1.3), [`Preis-und-Feature-Matrix.md`](Preis-und-Feature-Matrix.md), [`ADR-003`](../../../docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md)
**Vorbild der Form:** [`apps/account-app/docs/Umsetzungsplan.md`](../../account-app/docs/Umsetzungsplan.md)

---

## 1. Auftrag und Ergebnis

### 1.0 Umsetzungsstand

Der Stand wird laufend in [`STATUS.md`](STATUS.md) geführt. Kurzfassung (2026-12-11):
W1 (Gerüst, Build), W2 (Startseite S1–S14), W3 (Unterseiten), W4 (Deploy-Skript) und
W5-Login-Limit (`HOME_APP_USER_COUNT=10` in der account-app) sind **umgesetzt und getestet**.
Die **Anmelde-Kette** ist ebenfalls fertig: Rücksprung auf `{SITE_URL}/auth/callback`, danach
liest die Startseite `GET /api/v1/session` und zeigt Konto-Chip, „Meine Tags" und „Abmelden".
`www-staging.myqr24.com` ist als Custom Domain an Pages `myqr24-home` gebunden und wird
direkt ausgeliefert; die frühere Übergangs-Brücke ist entfernt. Staging läuft auf der
Production-Branch `main` (`PAGES_PROJECT`/`PAGES_BRANCH` in `.env.staging`), weil eine
Custom Domain immer `main` zeigt. Offen sind W5c (Zahlungssimulation) und die manuelle
Abnahme (Lighthouse, Screenreader, echter Scan).

### 1.1 Ergebnis (Definition of Done)

- [ ] `https://www-staging.myqr24.com/de/` liefert die Startseite (S1–S14) aus einem Cloudflare-Pages-Projekt.
- [ ] `/` leitet auf `/de/` um; `sitemap.xml`, `robots.txt`, `healthz` vorhanden.
- [ ] „TAG anlegen" und „Anmelden" führen auf `account-staging.myqr24.com` **mit** `redirect_uri`, `state`, `lang=de`.
- [ ] Nach Login landet der Testnutzer in `app-staging.myqr24.com/tags`.
- [ ] Auf Staging sind **maximal 10 verschiedene Konten** nutzbar (`HOME_APP_USER_COUNT=10`); das elfte wird mit einer neutralen Meldung abgewiesen.
- [ ] Startseite ohne JavaScript vollständig lesbar; Lighthouse mobil ≥ 95 / A11y 100 / SEO ≥ 95.
- [ ] Kein Request an Drittanbieter; CSP ohne `unsafe-inline`.
- [ ] Auf Staging ist sichtbar, dass es Staging ist (Kennzeichnung, `noindex`).
- [ ] Kauf, Upgrade, Verlängerung und Erweiterungen sind auf Staging **simuliert** vollständig durchspielbar (`PAYMENT_MODE=simulated`), ohne Zahlungsanbieter und ohne Zahlungsdaten.

### 1.2 Nicht Teil dieses Plans

- Produktiv-Deployment (`www.myqr24.com`) – folgt nach Staging-Abnahme.
- Zahlungsanbieter (D-25), Google-Login, Magic Link, Passwort-Reset.
- Unterseiten jenseits der in Kapitel 10 festgelegten Mindestfassung (Blog v1.1, Tools v1.2).
- Umsetzung der TAG-Features in der App (Claim, Freigaben, Erweiterungen) – eigene Etappen W5/W6a.

---

## 2. Ausgangslage im Repo

| Baustein | Stand | Bedeutung für den Plan |
| --- | --- | --- |
| `apps/platform-home` | Worker mit **einer** HTML-Seite, Route `www.myqr24.com/*` | wird ersetzt; Route muss frei werden |
| `apps/tag-app` | Vite/React-PWA, Pages-Deploy `myqr24-staging-test-pwa` (`--branch staging`), App-Edge-Fassade | Login-Ziel und Ziel nach dem Login existieren |
| `apps/account-app` | Worker auf `account-staging.myqr24.com`, Registrierung/Login/Verify, `scripts/deploy-account-app.ps1` | hier entsteht das 10-Nutzer-Limit |
| `apps/edge-router` | Staging-Hosts `s.qx4.uk`, `s.myqr24.com` | liefert den Beispiel-TAG für den Hero |
| `apps/home-app` | bislang nur `docs/`, `assets/` | wird jetzt zur App ausgebaut |
| Wurzel-Skripte | `build:*`, `deploy:*`, `test:*` je Workspace | werden um `home` ergänzt |

**Fehlt heute:** Workspace `@myqr24/home-app`, Pages-Projekt `myqr24-home`, Staging-Domain `www-staging.myqr24.com`, Build-Skript, Tests, Login-Limit.

---

## 3. Entscheidungen vor W1

| ID | Entscheidung | Empfehlung | Auswirkung |
| --- | --- | --- | --- |
| **D-1** | Auslieferung | **Cloudflare Pages** (`myqr24-home`) mit Build-Zeit-Rendering | Build-Skript, `_redirects`, `_headers` |
| **D-44** | Staging-Domain | **`www-staging.myqr24.com`** (Custom Domain am Pages-Projekt) | DNS/TLS, keine Dritt-Origin |
| **D-7** | Beispiel-TAG für den Hero | vorhandener Staging-TAG `s.myqr24.com/t/{id}` | `EXAMPLE_TAG_ID` als Variable |
| **D-43** | Login-Limit | **`HOME_APP_USER_COUNT`**, erzwungen in der **account-app** | Kapitel 6 |
| **D-25** | Zahlung | manuelle Freischaltung, kein Anbieter | S12 zeigt Preise, Kauf = „Kontakt" |
| **D-45** | Zahlung in Staging | **Simulator** (`PAYMENT_MODE=simulated`), gleicher Fulfillment-Pfad wie später der Anbieter | Kapitel 12 |

> **Warum D-43 in der account-app liegt:** Login und Registrierung sind dort die Autorität. Die home-app kann ein Limit nicht erzwingen – die Login-URL ist direkt aufrufbar. Die Variable heißt trotzdem `HOME_APP_USER_COUNT`, weil sie den **Testzugang zur home-app** begrenzt.

---

## 4. Zielarchitektur (Staging)

```text
Browser
  │  https://www-staging.myqr24.com/de/          -> Pages-Projekt myqr24-home
  │  https://account-staging.myqr24.com/login     -> account-app (Limit greift hier)
  │  https://app-staging.myqr24.com/tags          -> tag-app (nach Login)
  │  https://s.myqr24.com/t/{EXAMPLE_TAG_ID}      -> Edge-Router -> tag-app
  ▼
Cloudflare
  myqr24-home                 Pages, statisches HTML aus dist/
  myqr24-account-staging      D1 account-db-eu-stg / account-db-world-stg
  myqr24-tag-app-api-staging  D1 myqr24-stg-db, R2 myqr24-stg-blob
  myqr24-tag-app-edge-staging Fassade app-staging.myqr24.com
  myqr24-edge-routing-staging Scan-Router, KV TAG_CONFIG
```

| Host | Projekt/Worker | Zweck |
| --- | --- | --- |
| `www-staging.myqr24.com` | Pages `myqr24-home` | Startseite und Unterseiten |
| `account-staging.myqr24.com` | Worker `myqr24-account-staging` | Login, Registrierung, **Limit** |
| `app-staging.myqr24.com` | Worker `myqr24-tag-app-edge-staging` | TAG-Verwaltung, öffentliche TAG-Seite |
| `s.myqr24.com` | Worker `myqr24-edge-routing-staging` | Scan, Beispiel-TAG |

**Regel:** Die Startseite setzt **keine eigenen Cookies** und bleibt öffentlich cachebar. Den
angemeldeten Zustand liest sie über einen PKCE-Token aus der account-app (`sessionStorage`,
`Authorization: Bearer`, siehe [ADR-004](../../../docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md)).

---

## 5. Konfiguration der home-app

### 5.1 Variablen (Build-Zeit, `apps/home-app/.env.staging`)

| Variable | Staging-Wert | Produktion (später) |
| --- | --- | --- |
| `SITE_URL` | `https://www-staging.myqr24.com` | `https://www.myqr24.com` |
| `ACCOUNT_BASE_URL` | `https://account-staging.myqr24.com` | `https://account.myqr24.com` |
| `APP_BASE_URL` | `https://app-staging.myqr24.com` | `https://app.myqr24.com` |
| `EXAMPLE_TAG_ID` | Staging-TAG (8 Zeichen) | Production-Beispiel-TAG |
| `SCAN_BASE_URL` | `https://s.myqr24.com/t/` | `https://p.myqr24.com/t/` |
| `SITE_ENV` | `staging` | `production` |
| `LANGS` | `de` | `de` (später `de,en`) |
| `NOINDEX` | `true` | `false` |

- Fehlt `EXAMPLE_TAG_ID`, wird der Hero **ohne** QR und **ohne** „funktioniert"-Aussage gerendert (kein Fehler).
- Fehlt `ACCOUNT_BASE_URL` oder `APP_BASE_URL`, bricht der Build ab (fail-closed).
- Secrets: **keine**. Die home-app hat keine Credentials.

### 5.2 Ausgabe-Verzeichnis

```text
apps/home-app/dist/
  de/index.html
  de/funktionen/index.html
  de/preise/index.html
  de/regionen/index.html
  de/fuer-organisationen/index.html
  de/ueber-uns/index.html
  de/hilfe/index.html
  de/kontakt/index.html
  de/impressum/index.html
  de/datenschutz/index.html
  de/agb/index.html
  404.html
  brand/icon.svg
  brand/qr-icon-192.png
  brand/qr-icon-512.png
  assets/*.css, assets/*.js (max. 20 KB gzip), assets/fonts/*
  sitemap.xml
  robots.txt
  _headers
  _redirects
```

### 5.3 Repo-Struktur der neuen App

```text
apps/home-app/
  package.json            @myqr24/home-app
  wrangler.toml           Pages-Projekt + Staging-Env
  tsconfig.json
  .env.staging            Variablen aus 5.1 (committet, keine Secrets)
  content/de/*.md         Inhalte je Seite
  public/brand/*          Logo-Assets (Kopie aus tag-app/dist)
  public/fonts/*          Inter, JetBrains Mono (self-hosted)
  src/layout/*            Header, Footer, Cards, Mockups
  src/pages/*             je Seite ein Template
  src/styles/*            tokens.css, base.css, components.css
  scripts/build.ts        erzeugt dist/ inkl. sitemap.xml
  test/*.test.mjs         HTML-, Link-, A11y-Tests
```

---

## 6. Login-Limit `HOME_APP_USER_COUNT` (Staging-Schutz)

### 6.1 Semantik

| Begriff | Festlegung |
| --- | --- |
| Bedeutung | Anzahl **verschiedener Konten**, die auf dieser Umgebung nutzbar werden dürfen |
| Zählung | **einmalig pro Konto beim ersten erfolgreichen Login** (danach dauerhaft erlaubt) |
| Ort der Prüfung | **account-app** (Login-/Registrierungs-Handler) |
| Geltung | pro Region-Datenbank; auf Staging ist derzeit nur `eu` aktiv |
| Default | `0` = unbegrenzt (Produktion) |
| Staging-Wert | `10` |

### 6.2 Konfiguration

```toml
[env.staging.vars]
HOME_APP_USER_COUNT = "10"

[env.production.vars]
HOME_APP_USER_COUNT = "0"
```

- Wert wird pro Request gelesen, auf `0…10000` validiert; ungültig → `503 config_invalid` (fail-closed).
- Änderung wirkt sofort, **ohne** Deployment.
- Wird der Wert unter die aktuelle Anzahl gesenkt, behalten bestehende Konten ihren Zugang; **neue** Konten werden abgewiesen.

### 6.3 Datenmodell (account-D1)

```sql
CREATE TABLE IF NOT EXISTS access_quota_members (
  account_sub   TEXT PRIMARY KEY,
  region        TEXT NOT NULL CHECK (region IN ('eu','world')),
  first_login_at TEXT NOT NULL
);
```

- Nur `sub` (Pseudonym) und Zeitpunkt – keine E-Mail, keine IP.
- Aufnahme ausschließlich beim ersten erfolgreichen Login.

### 6.4 Verhalten

| Endpunkt | Verhalten bei erreichtem Limit |
| --- | --- |
| `POST /login` (Konto bereits gezählt) | **erlaubt** wie immer |
| `POST /login` (Konto noch nicht gezählt, Limit erreicht) | `403 user_limit_reached`, neutraler Text, **kein** Token |
| `POST /register` | `403 user_limit_reached` mit sichtbarem Hinweis (Staging ist ein geschlossener Test) |
| `POST /verify-email` | `403 user_limit_reached`, falls das Limit zwischen Registrierung und Aktivierung erreicht wurde |
| `GET /session` | unverändert |

Ablauf im Login-Handler (Reihenfolge ist verbindlich):

1. Zugangsdaten und Sperren prüfen (bestehende Logik zuerst – keine Auskunft über Konten).
2. `INSERT OR IGNORE` in `access_quota_members` (`account_sub`, `region`, `now`).
3. `SELECT COUNT(*)`; ist der Zähler **größer** als `HOME_APP_USER_COUNT`, wird die eigene, gerade eingefügte Zeile gelöscht und `403 user_limit_reached` zurückgegeben.
4. Sonst Token ausstellen wie bisher.

### 6.5 Fehlercode und Meldungen

| Feld | Wert |
| --- | --- |
| Code | `user_limit_reached` |
| HTTP | `403` |
| Text (Login) | `Der Testzugang ist derzeit ausgelastet. Bitte wende dich an das myQR24-Team.` |
| Text (Registrierung) | `Der Testzugang ist ausgelastet. Neue Konten sind derzeit nicht möglich.` |
| Log | Zähler, Limit, Ergebnis – **ohne** E-Mail oder `sub` im Klartext |

### 6.6 Betrieb

| Aufgabe | Vorgehen |
| --- | --- |
| Limit erhöhen | `HOME_APP_USER_COUNT` in `wrangler.toml` ändern und deployen (oder Var im Dashboard) |
| Einzelnes Konto freigeben | Zeile in `access_quota_members` einfügen (Support) |
| Alles zurücksetzen | `DELETE FROM access_quota_members;` je Region-DB |
| Nachsehen, wer zählt | `SELECT region, COUNT(*) FROM access_quota_members GROUP BY region;` |
| Testkontrolle | Nach jedem Testlauf `SELECT COUNT(*)` dokumentieren (Evidence) |

### 6.7 Tests (account-app)

| ID | Test |
| --- | --- |
| `TC-QUOTA-01` | Limit 10: zehn verschiedene Konten loggen sich erfolgreich ein |
| `TC-QUOTA-02` | elftes Konto erhält `403 user_limit_reached`, kein Cookie/Token |
| `TC-QUOTA-03` | eines der zehn Konten loggt sich erneut ein (Zähler bleibt 10) |
| `TC-QUOTA-04` | Registrierung bei erreichtem Limit → `403`, keine Mail |
| `TC-QUOTA-05` | `HOME_APP_USER_COUNT=0` → unbegrenzt |
| `TC-QUOTA-06` | ungültiger Wert (`abc`, `-1`) → `503 config_invalid` |
| `TC-QUOTA-07` | Absenkung unter Bestand: bestehende Konten weiter erlaubt, neue nicht |

### 6.8 Bewusst nicht gewählt

| Alternative | Warum nicht |
| --- | --- |
| Limit in der home-app | nicht erzwingbar – die Login-URL ist direkt erreichbar |
| Cloudflare Access vor der Startseite | schützt nur die Startseite, nicht Login/App; zusätzliche Identity-Ebene |
| WAF-Rate-Limit | begrenzt Requests, nicht Nutzerkonten |
---

## 7. Arbeitspakete

### W1 – Gerüst und Build (2 Tage)

| Aufgabe | Details |
| --- | --- |
| Workspace anlegen | `apps/home-app/package.json` (`@myqr24/home-app`), `tsconfig.json`, Wurzel-Skripte `dev:home`, `build:home`, `test:home`, `deploy:home:staging` |
| Assets übernehmen | `public/brand/` aus `apps/tag-app/dist/` kopieren (`icon.svg`, `qr-icon-192.png`, `qr-icon-512.png`) |
| Schriften | `public/fonts/` (Inter, JetBrains Mono, `woff2`, self-hosted) |
| Design-Tokens | `src/styles/tokens.css` mit den Werten aus Spezifikation 8.2 |
| Layout | `src/layout/header.ts`, `footer.ts`, `page.ts` (HTML5, Skip-Link, ein `h1`) |
| Build | `scripts/build.ts`: liest `content.ts` + Templates, schreibt `dist/`, erzeugt `sitemap.xml`, kopiert `public/` |
| Sicherheitsdateien | `_headers` (CSP, Referrer, Permissions, Cache), `_redirects` (`/ /de/ 302`) |
| Healthcheck | `dist/healthz` bzw. Pages-Funktion `GET /healthz` → `{"status":"ok"}` |

**Exit:** `npm run build:home` erzeugt `dist/` mit `de/index.html`, `healthz`, `sitemap.xml`, `_headers`, `_redirects`; `npm run test:home` prüft Vorhandensein.

### W2 – Startseite S1–S14 (4 Tage)

| Aufgabe | Details |
| --- | --- |
| S1 Header | Logo-Lockup, Navigation, Sprachumschalter (in v1 unsichtbar), `Anmelden`, `Registrieren` |
| S2 Hero | Copy aus 9.2, Beispiel-TAG-Karte mit QR aus `EXAMPLE_TAG_ID`, Häkchen-Zeile |
| S3 Presets | vier Karten (Dynamic Link zuerst) |
| S4–S8 | Schritte, Problem, TAG-Seite, Lost & Found, Freigabe |
| S9 | Wartung/Betrieb mit Beispieltabelle |
| S10–S11 | Organisationen, Regionen |
| S12 + S12a + S12b | Preisleiter (6 Stufen), Detailansicht, Erweiterungskarten aus der Preis-Matrix |
| S13–S14 | FAQ (8), Abschluss-CTA, Sticky-CTA, Footer |
| Staging-Kennzeichnung | Banner `Staging – Testbetrieb` + `noindex` (`NOINDEX=true`) |

**Exit:** AC-01…AC-12 auf lokalem Preview erfüllt (Struktur, QR, Regionen, Lighthouse-Basis).

### W3 – Unterseiten und Rechtstexte (3 Tage)

| Seite | Inhalt |
| --- | --- |
| `/de/funktionen` | Presets + Fähigkeiten (Anker `#dynamic-link`, `#lost-found`, `#content-vault`, `#event`) |
| `/de/funktionen/claim-uebergabe` | Claim- und Übergabeablauf, Fristen |
| `/de/funktionen/freigabe` | Sichtbarkeitsmatrix, Dauern, Widerruf |
| `/de/regionen` | Regionen, was wo liegt, was im KV steht |
| `/de/preise` | Preisleiter + S12a |
| `/de/fuer-organisationen` | B2B-Einstieg, Demo-CTA |
| `/de/ueber-uns`, `/de/hilfe`, `/de/kontakt` | Kurzfassungen |
| `/de/impressum`, `/de/datenschutz`, `/de/agb` | Text vom Betreiber/juristisch geprüft |

**Exit:** AC-06 (kein 404 in Navigation/Footer), AC-31 (Rechtliches erreichbar).

### W4 – Staging-Deployment (1 Tag)

| Aufgabe | Details |
| --- | --- |
| Pages-Projekt | `myqr24-home` anlegen, `--branch staging` als Production-Branch für Staging-Deployments |
| Domain | `www-staging.myqr24.com` als Custom Domain, TLS prüfen |
| Route freigeben | `www.myqr24.com/*` in `apps/platform-home/wrangler.toml` **entfernen** (sonst gewinnt der alte Worker) |
| Deploy | `npx wrangler pages deploy dist --project-name myqr24-home --branch staging --commit-dirty=true` |
| Header prüfen | `curl -I` auf `/de/` (CSP, `x-content-type-options`, Cache) |
| Alt-Worker | bis zur Abnahme unter interner Route belassen, danach als veraltet markieren |

**Exit:** `https://www-staging.myqr24.com/de/` liefert 200, `/` → 302, `healthz` antwortet, kein Drittanbieter-Request.

### W5 – Auth-Kette und Login-Limit (2 Tage)

| Aufgabe | Details |
| --- | --- |
| CTA-Ziele | `redirect_uri={APP_BASE_URL}/auth/callback`, `state` zufällig im `sessionStorage`, `lang=de` |
| Anmelden/Registrieren | Links im Header, Hero, Footer, S12/S14 |
| Limit-Variable | `HOME_APP_USER_COUNT=10` in `account-app` `[env.staging.vars]` |
| Limit-Logik | Tabelle `access_quota_members`, Login-/Registrierungs-Handler wie 6.4, Fehlercode `user_limit_reached` |
| UI im Account | verständliche Meldung + Kontaktlink |
| Doku | `apps/account-app/docs/Account-Specification.md` (§2.2 Variablen) und `account-api-v1.md` (§0 Kurzvertrag/Fehlercodes) um `HOME_APP_USER_COUNT` und `user_limit_reached` ergänzen |
| Tests | `TC-QUOTA-01…07` in der account-app |

**Exit:** AC-04, AC-05, AC-17…AC-24 (Login-Kette), AC-33…AC-39 (Limit) erfüllt; 11. Konto wird abgewiesen.

### W5c – Zahlungssimulation (3 Tage)

| Aufgabe | Details |
| --- | --- |
| Flag | `PAYMENT_MODE` (`simulated`/`manual`/`provider`), Boot-Check, `/healthz` zeigt den Modus |
| Datenmodell | `payment_intents`, `payment_events` (Kapitel 12.3) |
| Fulfillment | `POST /internal/payments/events` mit HMAC (`PAYMENT_WEBHOOK_SECRET`), idempotent je `event_id`, schreibt `tag_entitlements`/`tag_addons`/`management_outbox` |
| Kauf-Endpunkt | `POST /api/tags/{id}/purchase` → Intent aus KV-Preisen, `redirectUrl` auf Simulator |
| Simulator | Seiten `/staging/checkout` und `/staging/payments`, Fälle aus 12.5 |
| Zeitraffer | `sim_clock_offset_minutes` in KV (wirkt auch im Notify-Worker) |
| Absicherung | Routen nur bei `simulated`, Eigentümerprüfung, `SIMULATOR_TOKEN` für CI, Banner „keine echte Zahlung" |
| Tests | `TC-SIM-01…14` |
| Doku | `Zahlungen`-Seite (D-42) zeigt Belege mit Präfix `SIM-`; Spezifikation 4.10 um den Modus ergänzen |

**Exit:** Kauf, Ablehnung, Doppel-Webhook, Widerruf, Upgrade, Verlängerung, alle drei Erweiterungen und Ablauf im Zeitraffer sind auf Staging nachweisbar.

### W6 – Test und Abnahme (3 Tage)

| Aufgabe | Details |
| --- | --- |
| Automatisiert | Link-Crawl über `dist/` (`test/links.test.mjs`), HTML-Struktur (Sektionen, `h1`, Anker), Header-Test |
| Manuell | Tastatur, Screenreader (NVDA/VoiceOver), Zoom 200 %, `prefers-reduced-motion` |
| Scan-Test | QR der Hero-Karte mit echtem Handy, Ziel `s.myqr24.com/t/{EXAMPLE_TAG_ID}` |
| Lighthouse | mobil ≥ 95 / 100 / ≥ 95, Werte dokumentieren |
| 10-Nutzer-Test | 10 Testkonten anlegen, 11. Konto versuchen, Zähler dokumentieren |
| Evidence | Screenshots + `SELECT COUNT(*)` nach `docs/40-Implementation/evidence/` |

**Exit:** AC-25…AC-58 (soweit für v1 relevant) nachgewiesen, Abnahmeprotokoll unterschrieben.

### W7 – Dokumentation und Übergabe (1 Tag)

| Aufgabe | Details |
| --- | --- |
| STATUS | `apps/home-app/docs/STATUS.md`: Umgebung, Deploy-Kommandos, Limit-Wert, offene Punkte |
| Session-Summary | `docs/90-Session-Change-Summaries/…` mit Ergebnis und Evidence-Verweisen |
| README | `apps/home-app/README.md`: lokale Befehle, Staging-URL, Kontakt |
| Aufräumen | alte Route, alte Preview-Deployments, ungenutzte Worker |

---

## 8. Staging-Runbook

### 8.1 Erstdeployment

```pwsh
# 1. Abhängigkeiten und Build
npm install
npm run build:home

# 2. Lokale Kontrolle
npx wrangler pages dev apps/home-app/dist --port 8788

# 3. Pages-Projekt (einmalig)
npx wrangler pages project create myqr24-home --production-branch staging

# 4. Deployment
npx wrangler pages deploy apps/home-app/dist `
  --project-name myqr24-home --branch staging --commit-dirty=true

# 5. Custom Domain (einmalig, im Dashboard oder)
npx wrangler pages domain add www-staging.myqr24.com --project-name myqr24-home
```

### 8.2 Verifikation

```pwsh
curl.exe -sS -o NUL -w "%{http_code}" https://www-staging.myqr24.com/de/     # 200
curl.exe -sS -o NUL -w "%{http_code}" https://www-staging.myqr24.com/        # 302
curl.exe -sS https://www-staging.myqr24.com/healthz                          # {"status":"ok"}
curl.exe -sSI https://www-staging.myqr24.com/de/ | Select-String "content-security-policy|x-content-type-options|cache-control"
curl.exe -sS https://www-staging.myqr24.com/robots.txt                       # Disallow fuer Staging
```

### 8.3 Limit setzen und prüfen

```pwsh
# Variable (account-app, staging) aendern und deployen
pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target staging

# Belegung ansehen
npx wrangler d1 execute account-db-eu-stg --remote `
  --command "SELECT region, COUNT(*) AS used FROM access_quota_members GROUP BY region;"

# Zuruecksetzen (nur Staging)
npx wrangler d1 execute account-db-eu-stg --remote `
  --command "DELETE FROM access_quota_members;"
```

### 8.4 Rollback

| Fall | Vorgehen |
| --- | --- |
| Startseite fehlerhaft | vorheriges Pages-Deployment im Dashboard aktivieren (`Deployments → Rollback`) |
| Route-Konflikt mit `platform-home` | Route in `apps/platform-home/wrangler.toml` wiederherstellen und deployen |
| Tester ausgesperrt | `HOME_APP_USER_COUNT` erhöhen oder Zeile in `access_quota_members` einfügen |
| Limit falsch konfiguriert | `503 config_invalid` erwartet – Wert korrigieren, kein Datenverlust |

---

## 9. Test- und Abnahmeplan (Staging)

| AC-Bereich | Inhalt | Etappe | Art |
| --- | --- | --- | --- |
| AC-01…AC-03 | Startseite, Sektionen, Logo-Assets | W2 | automatisiert |
| AC-04, AC-05 | CTA-Ziele mit `redirect_uri`, `state`, `lang` | W5 | manuell + automatisiert |
| AC-06 | keine 404 in Navigation/Footer | W3 | Link-Crawler |
| AC-07, AC-08 | keine unbelegten Aussagen, Anker vorhanden | W2/W3 | Review |
| AC-09 | kein Platzhalter-Button im Login | W5 | manuell |
| AC-10…AC-12 | QR-Scan, Fallback ohne `EXAMPLE_TAG_ID`, SVG-Zugänglichkeit | W6 | manuell |
| AC-13…AC-16 | Regionen (datenhaltung) | **nicht** dieser Plan (App-Etappe W4) | – |
| AC-17…AC-24 | Login/Registrierung inkl. Limit | W5 | E2E |
| AC-25…AC-32 | Qualität, CSP, Barrierefreiheit | W6 | automatisiert + manuell |
| AC-33…AC-39 | Tarife/Free-Regeln auf der Startseite sichtbar | W2 | Review |
| AC-45, AC-46 | Kauf/Upgrade/Add-ons wirken sofort, `tagId` bleibt | W5c | E2E simuliert |
| AC-40…AC-58 | App-Funktionen (Tags, Detail, Benachrichtigungen) | spätere Etappen | – |

### 9.1 Manuelle Abnahmeliste (Staging)

1. Startseite auf Handy (375 px) und Desktop (1440 px) prüfen.
2. Ohne JavaScript laden: Text, Navigation, FAQ, Preisleiter sichtbar.
3. Tastatur: Skip-Link → Header → CTAs, Fokus immer sichtbar.
4. „TAG anlegen" → Registrierung, `state` und `lang` in der URL prüfen.
5. 10 Testkonten anlegen und anmelden; 11. Konto versuchen → Meldung.
6. Bestehendes Konto erneut anmelden (Zähler bleibt 10).
7. Hero-QR mit Handy scannen → Beispiel-TAG-Seite öffnet.
8. `curl`-Prüfungen aus 8.2 dokumentieren.
9. Lighthouse-Werte als Screenshot sichern.
10. Datenschutz/Impressum/AGB erreichbar, Inhalte plausibel.

---

## 10. Risiken

| Risiko | Wirkung | Gegenmaßnahme |
| --- | --- | --- |
| Route-Konflikt `platform-home` | neue Startseite erscheint nicht | Route vor W4 entfernen, Rollback dokumentiert |
| DNS/TLS für `www-staging` | Domain nicht erreichbar | Custom Domain über Pages, Zertifikat prüfen |
| Limit zu niedrig | Tester ausgesperrt | Reset-SQL + Erhöhung ohne Deployment |
| Limit vergessen zurückzusetzen | Testkonten dauerhaft gezählt | Reset im Runbook, Evidence nach Testlauf |
| Fonts-Lizenz/Dateigröße | Rechte- oder Performanceproblem | SIL-OFL-Schriften, `woff2`, `font-display: swap` |
| Preisangaben ändern sich | Widerspruch zur Matrix | Preise kommen aus `price-tiers`; Startseite liest Konfiguration |
| Beispiel-TAG verschwindet | Hero ohne Beweis | Fallback ohne QR (kein Fehler), Beispiel-TAG in Staging pflegen |

---

## 11. Zeitplan

| Woche | Etappen | Ergebnis |
| --- | --- | --- |
| 1 | W1, W2 (Start) | Gerüst, Header/Footer, Hero mit Beispiel-TAG |
| 2 | W2 (Rest), W3 | Startseite vollständig, Unterseiten |
| 3 | W4, W5 | Staging live, Login-Kette inkl. 10-Nutzer-Limit |
| 4 | W6, W7 | Abnahme, Evidence, Übergabe |

**Aufwand:** ca. **16 Personentage** (W2 und W3 teilweise parallel, daher 3–4 Kalenderwochen).

---

## 12. Zahlungssimulation in Staging

### 12.1 Prinzip: nur der Anbieter wird ersetzt

Zahlungen werden in Staging **nicht im UI vorgetäuscht**, sondern laufen über denselben Pfad wie später beim echten Anbieter:

```text
Stufe/Add-on waehlen
  -> POST /api/tags/{id}/purchase           payment_intents (status=created, provider=simulator)
  -> Seite /staging/checkout                Testperson waehlt Ausgang
  -> POST /internal/payments/events         HMAC-signiert, idempotent je event_id
  -> Fulfillment                            tag_entitlements, tag_addons, Quoten, management_outbox
  -> Beleg + Anzeige wie im Echtbetrieb
```

Damit prüft Staging die **echte Fachlogik**: Preisauflösung aus `price-tiers` (`config_version`), Entitlement-Schreiben, Statuswechsel, Quoten, Add-ons, Outbox-Events und Belegdarstellung. Simuliert ist ausschließlich der Aufrufer des Webhooks – und genau der ist später der Zahlungsanbieter.

**Nicht simuliert wird:** Preislogik, Laufzeitberechnung, Kulanzfristen, Quoten, Berechtigungsprüfungen. Diese Regeln sollen im Test Fehler zeigen dürfen.

### 12.2 Bausteine

| Baustein | Zweck |
| --- | --- |
| `PAYMENT_MODE` | `simulated` (Staging), `manual` (v1 Produktion), `provider` (später) |
| `POST /api/tags/{id}/purchase` | legt Intent an, liefert `redirectUrl` |
| `POST /internal/payments/events` | einziger Weg, ein Entitlement zu erzeugen – für Simulator **und** Anbieter |
| `/staging/checkout` | Simulator-Seite mit den Fällen aus 12.5 |
| `/staging/payments` | Debugliste der letzten 20 Intents inkl. Events |
| `payment_intents`, `payment_events` | Beleg- und Auditgrundlage, in Produktion unverändert weiterverwendet |

### 12.3 Datenmodell (Ergänzung zu Anhang C)

```sql
CREATE TABLE IF NOT EXISTS payment_intents (
  intent_id        TEXT PRIMARY KEY,
  account_sub      TEXT NOT NULL,
  tag_id           TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  product          TEXT NOT NULL CHECK (product IN
                     ('tier','upgrade','renewal','storage_pack','duration_extension','event_boost')),
  tier             TEXT NULL,
  addon_id         TEXT NULL,
  amount_cents     INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency         TEXT NOT NULL DEFAULT 'EUR',
  provider         TEXT NOT NULL CHECK (provider IN ('simulator','manual','provider')),
  provider_ref     TEXT NULL,
  status           TEXT NOT NULL CHECK (status IN
                     ('created','pending','succeeded','declined','canceled','refunded')),
  simulation_case  TEXT NULL,
  config_version   INTEGER NOT NULL,
  idempotency_key  TEXT NOT NULL,
  created_at       TEXT NOT NULL,
  settled_at       TEXT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_idem_idx ON payment_intents (idempotency_key);
CREATE INDEX IF NOT EXISTS payment_intents_tag_idx ON payment_intents (tag_id, created_at);

CREATE TABLE IF NOT EXISTS payment_events (
  event_id        TEXT PRIMARY KEY,
  intent_id       TEXT NOT NULL REFERENCES payment_intents(intent_id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN
                    ('payment.succeeded','payment.pending','payment.declined',
                     'payment.canceled','payment.refunded')),
  source          TEXT NOT NULL CHECK (source IN ('simulator','provider','manual')),
  signature_valid INTEGER NOT NULL CHECK (signature_valid IN (0,1)),
  payload         TEXT NOT NULL,
  received_at     TEXT NOT NULL,
  applied_at      TEXT NULL
);

CREATE INDEX IF NOT EXISTS payment_events_intent_idx ON payment_events (intent_id, received_at);
```

- `amount_cents` wird **aus KV** berechnet (`price-tiers`, `addons`) und im Intent eingefroren – der Beleg bleibt korrekt, auch wenn Preise später ändern.
- `simulation_case` bleibt in Produktion leer; der Wert ist der einzige Unterschied zwischen Test und Echtbetrieb.
- `payment_events.event_id` ist der Idempotenzschlüssel: derselbe Wert zweimal → `already_applied`, keine zweite Wirkung.



### 12.4 Ablauf einer simulierten Zahlung

1. Besitzer wählt im Tarif-Sheet eine Stufe oder ein Add-on. Der Client sendet nur `{product, tier|addon_id}` – **keinen Preis**.
2. Edge prüft Eigentum und Free-Regeln (kein Add-on ohne Stufe) und liest den Preis aus KV; `amount_cents` und `config_version` werden im Intent festgehalten.
3. Edge antwortet `{intentId, redirectUrl: "/staging/checkout?intent=…"}` – bei `PAYMENT_MODE=manual` stattdessen „wird manuell freigeschaltet".
4. Die Simulator-Seite zeigt Produkt, Betrag, TAG, Stufe und Laufzeit sowie vier Schaltflächen: **Zahlung erfolgreich**, **Zahlung abgelehnt**, **Offen lassen**, **Abbrechen** – plus die Sonderfälle aus 12.5.
5. Der Simulator bildet ein Event (`event_id`, `intent_id`, `type`, `amount_cents`, `ts`), signiert es mit `PAYMENT_WEBHOOK_SECRET` (HMAC-SHA256) und ruft `POST /internal/payments/events` auf – **derselbe Endpunkt** wie später beim Anbieter.
6. Fulfillment im Edge: `payment_events` schreiben (Idempotenz) → `payment_intents.status` setzen → `tag_entitlements`/`tag_addons` schreiben (`tagId` bleibt) → `tag_routing.status` auf `active` (nur bei Erfolg) → `management_outbox` mit `tag.entitlement.changed` → Beleg `SIM-2026-0001`.
7. UI zeigt das Ergebnis wie im Echtbetrieb: Erfolg mit Laufzeit, „Zahlung nicht abgeschlossen – erneut versuchen", „wird geprüft".
8. Die Seite `Zahlungen` (Seitenleiste, D-42) listet alle Intents mit Status, Betrag, Belegnummer und Kennzeichen `SIMULATION`.

### 12.5 Simulationsfälle

| Fall | Auslöser | Erwartetes Ergebnis |
| --- | --- | --- |
| Erfolg | `case=succeeded` | Entitlement `active`, `valid_until` = +24 Monate, TAG `active`, Beleg, Outbox-Event |
| Ablehnung | `case=declined` | Intent `declined`, **kein** Entitlement, TAG unverändert, Wiederholung möglich |
| Offen | `case=pending` | Intent `pending`, TAG-Status unverändert (kein neuer Status), Banner „wird geprüft" |
| Abbruch | `case=canceled` | Intent `canceled`, kein Entitlement |
| Doppeltes Event | `case=double` | zweiter Aufruf mit gleicher `event_id` → `already_applied`, ein Entitlement, ein Beleg |
| Verspätetes Event | `case=late` | Event 60 Minuten später → wird angewandt, Log-Warnung, kein Doppel |
| Falsche Signatur | `case=bad_signature` | verworfen, `signature_valid=0`, Zähler im `/healthz`-Detail |
| Widerruf | `case=refund` | Intent `refunded`, Entitlement `revoked`, TAG `dormant`, Inhalte bleiben 30 Tage |
| Upgrade | höhere Stufe | Differenzbetrag, gleiche `tagId`, Laufzeit unverändert, sofort `active` |
| Verlängerung | gleiche Stufe erneut | `valid_until` +36 Monate, `renewal_count` +1, Beleg |
| Speicher-Paket | `product=storage_pack` | `tag_addons`-Zeile, +10 GB, sichtbar bis Laufzeitende |
| Laufzeit-Verlängerung | `product=duration_extension` | `tag_addons`-Zeile, +36 Monate |
| Event-Boost | `product=event_boost` | +7 Tage, mehrfach kaufbar, endet automatisch; bei Free-TAGs abgelehnt |
| Ablauf | Zeitraffer (12.6) | nach `valid_until` → `expired`, 90 Tage Kulanz, 30 Tage vorher `entitlement.expiring` |
| Free-Test | `tier=free` | kein Intent, `tag_test_slots`, TAG `dormant` bzw. `active` je Slot |

> Ablauf, Kulanz und Zustände folgen der Spezifikation (4.10, 6.6). Es werden **keine neuen TAG-Zustände** erfunden – „offen" und „abgelehnt" leben allein im Intent.

### 12.6 Zeitraffer für Laufzeiten

24/36 Monate, Kulanzfristen und Erinnerungen sind im Echtbetrieb nicht testbar:

| Element | Festlegung |
| --- | --- |
| Schalter | KV-Schlüssel `sim_clock_offset_minutes` (z. B. `1296000` = 30 Tage) |
| Wirkung | zentrale Funktion `now()` im Edge **und** im Notify-Worker liest den Offset |
| Gültigkeit | nur bei `PAYMENT_MODE=simulated`; in Produktion immer `0` |
| Einzelrequest | zusätzlich Header `X-Simulated-Now` (nur mit `SIMULATOR_TOKEN`) |
| Zurücksetzen | KV-Schlüssel löschen, `now()` ist wieder echt |
| Dokumentation | jedes Ergebnis mit Offset notieren, sonst sind Zeitpunkte nicht nachvollziehbar |

Damit prüfbar: `entitlement.expiring` (30 Tage vor Ablauf), `expired` + 90 Tage Kulanz, `event_boost` mit 7 Tagen, Free-Testfenster mit 30 Tagen, 14-Tage-Löschwarnung.

### 12.7 Simulator-Oberfläche

| Seite | Inhalt |
| --- | --- |
| `/staging/checkout?intent=…` | Produkt, Betrag (`39,00 €`), TAG-Titel + `tagId`, Stufe, Laufzeit, Herkunft (`Staging`), Banner `SIMULATION – es wird kein Geld bewegt`; Schaltflächen für alle Fälle aus 12.5, `state`/`intent` gegen Fremdaufruf geprüft |
| `/staging/payments` | letzte 20 Intents: Status, Produkt, Betrag, `simulation_case`, Event-Anzahl, Belegnummer |
| Tarif-Sheet in der App | Kauf-Button heißt bei `PAYMENT_MODE=simulated` „Kaufen (Simulation)" |
| Beleg | Nummer `SIM-JJJJ-NNNN`, Fußzeile `Simulierter Beleg – keine Zahlung erfolgt` |
| Nach dem Erfolg | gleiche Zielseite wie im Echtbetrieb (`/accounts/tags/{id}`), Banner bleibt sichtbar |

### 12.8 Absicherung

| Risiko | Maßnahme |
| --- | --- |
| Simulator in Produktion aktiv | `PAYMENT_MODE` wird beim Deploy geprüft; `simulated` in `[env.production]` → Deploy-Skript bricht ab, Worker antwortet `503 payment_mode_invalid` |
| Fremde Konten manipulieren | Simulator verlangt Session, prüft `ownerSub` des TAG, `intent.account_sub` muss passen |
| Automatisierte Aufrufe (CI) | `SIMULATOR_TOKEN` als Secret, Header `X-Sim-Token`; ohne Token nur interaktiv |
| Zufällige externe Aufrufe | Routen nur bei `simulated`; sonst `404`, kein Hinweis auf Existenz |
| Verwechslung mit Echtbetrieb | Banner auf jeder Staging-Seite, `SIM-` in Belegnummern, `source`/`provider` in der DB |
| Datenreste | Reset-SQL entfernt Test-Intents optional (`DELETE FROM payment_intents WHERE provider='simulator';`) |

### 12.9 Tests (`TC-SIM-01…14`)

| ID | Test |
| --- | --- |
| `TC-SIM-01` | Kauf Standard 10 € → Intent `succeeded`, Entitlement `active`, `valid_until` +24 Monate, Beleg `SIM-…` |
| `TC-SIM-02` | Ablehnung → kein Entitlement, TAG unverändert, erneuter Kauf möglich |
| `TC-SIM-03` | Offen → `pending`, TAG unverändert, Banner sichtbar |
| `TC-SIM-04` | Doppeltes Event → `already_applied`, genau ein Entitlement, ein Beleg |
| `TC-SIM-05` | Falsche Signatur → `payment_events.signature_valid=0`, keine Wirkung |
| `TC-SIM-06` | Widerruf → Entitlement `revoked`, TAG `dormant`, Inhalte unverändert vorhanden |
| `TC-SIM-07` | Upgrade Starter → Comfort: Differenz, gleiche `tagId`, Laufzeit unverändert |
| `TC-SIM-08` | Verlängerung → +36 Monate, `renewal_count` = 1, neuer Beleg |
| `TC-SIM-09` | Alle drei Add-ons → Quoten/+7 Tage/+36 Monate wirken sofort |
| `TC-SIM-10` | Zeitraffer 30 Tage vor Ablauf → `entitlement.expiring` ausgelöst (E-Mail/Push) |
| `TC-SIM-11` | Zeitraffer nach Ablauf → `expired`, danach Kulanz, danach `deletion_pending` |
| `TC-SIM-12` | Fremder Intent (anderes Konto) → `403`, keine Datenänderung |
| `TC-SIM-13` | `PAYMENT_MODE=manual` → keine Simulator-Routen (`404`), Kauf zeigt „manuelle Freischaltung" |
| `TC-SIM-14` | Free-TAG versucht Add-on → `409 addon_not_allowed` (Regel aus 4.12), kein Intent |

### 12.10 Übergang zum echten Anbieter

- Es ändert sich **nur** `PAYMENT_MODE` und `payment_intents.provider`.
- `POST /internal/payments/events` bleibt; der Anbieter-Webhook wird auf denselben Handler gelegt (Signaturprüfung je `provider`).
- `simulation_case` bleibt leer; die Simulator-Routen und `X-Simulated-Now` werden in Produktion nicht ausgeliefert (`404`).
- CI nutzt weiter `provider=simulator` – die Testfälle bleiben gültig, weil die Fachlogik identisch ist.

### 12.11 Verworfene Alternativen

| Alternative | Bewertung |
| --- | --- |
| Zahlung im UI „vortäuschen" (Button setzt direkt `active`) | prüft die halbe Kette nicht: keine Idempotenz, keine Signatur, keine Outbox, keine Belege |
| Anbieter-Testmodus (z. B. Testschlüssel) | braucht Konto, Schlüssel, externe Requests, echte Karten-Testnummern; widerspricht D-25 und dem Edge-First-Ansatz |
| Freischalten per Admin-Knopf im TCC | testet nur die Verwaltung, nicht den Kundenpfad; bleibt als `PAYMENT_MODE=manual` für Produktion erhalten |
| Feste Testdaten per SQL einspielen | schnell, aber ohne Beleg, ohne Event-Spur, nicht wiederholbar dokumentierbar |

### 12.12 Aufwand

**3 Tage** (W5c): Datenmodell und Fulfillment-Endpunkt 1 Tag, Simulator-UI und Fälle 1 Tag, Zeitraffer und Tests 1 Tag.


## 13. Checkliste vor dem ersten Staging-Deploy

- [ ] D-1 (Pages) und D-44 (`www-staging.myqr24.com`) bestätigt
- [ ] `EXAMPLE_TAG_ID` festgelegt (Staging-TAG existiert und ist aktiv)
- [ ] `ACCOUNT_BASE_URL` und `APP_BASE_URL` erreichbar
- [ ] `HOME_APP_USER_COUNT` in der account-app auf `10` gesetzt
- [ ] `access_quota_members` per Migration angelegt
- [ ] `PAYMENT_MODE=simulated` in `[env.staging.vars]` (`manual` in Produktion)
- [ ] `PAYMENT_WEBHOOK_SECRET` und `SIMULATOR_TOKEN` als Secrets gesetzt
- [ ] `payment_intents` und `payment_events` migriert
- [ ] Routes in `apps/platform-home/wrangler.toml` entfernt
- [ ] Logo-Assets kopiert (`icon.svg`, `qr-icon-192.png`, `qr-icon-512.png`)
- [ ] Impressum/Datenschutz/AGB in Mindestfassung vorhanden
- [ ] `robots.txt` mit `Disallow: /` und `noindex` aktiv
- [ ] Evidence-Ordner und Abnahmeprotokoll angelegt

## 14. Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 1.0 | 2026-12-11 | Erster Umsetzungsplan für die home-app: Staging-Ziel, Architektur, Variablen, Login-Limit `HOME_APP_USER_COUNT`, Arbeitspakete W1–W7, Runbook, Abnahmeplan, Risiken, Zeitplan |
| 1.1 | 2026-12-11 | Kapitel 12 **Zahlungssimulation in Staging** ergänzt (Modell, Fälle, Zeitraffer, Absicherung, Tests); W5c, D-45 und Checkliste nachgezogen |







