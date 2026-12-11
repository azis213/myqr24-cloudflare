# Account-App (`@myqr24/account-app`)

Registrierung, E-Mail-Verifikation und Login für alle myQR24-Anwendungen – als
eigenständiger Cloudflare Worker mit JSON-API, schlanker HTML-Oberfläche,
regionalen D1-Datenbanken und signiertem Session-Token.

**Status:** umgesetzt (94 Tests grün), Staging deployt
**Spezifikation:** [`doc/Account-Specification.md`](doc/Account-Specification.md) (Version 2, normativ)
**Umsetzungsplan:** [`doc/Umsetzungsplan.md`](doc/Umsetzungsplan.md)

---

## 1. Überblick

| Baustein | Umsetzung |
| --- | --- |
| Laufzeit | Cloudflare Worker, TypeScript, `compatibility_flags = ["nodejs_compat"]` |
| API | **Hono** unter `API_BASE_PATH` (Default `/api/v1`), 10 Endpunkte |
| UI | **Hono**, serverseitig gerendert, kein JavaScript, 9 Routen |
| Datenbank | D1, eine Datenbank **pro Region**, Schema in `database/main.sql` (idempotent) |
| Passwörter | PBKDF2-HMAC-SHA-256, 100 000 Iterationen, 16-Byte-Salt |
| Session | `v1.<payload>.<hmac-sha256>` – prüfbar ohne D1 (`verifySessionToken`) |
| Rollen | `roles`-Claim im Token (vorbereitet, keine Verwaltung im MVP) |
| Regionen | `eu` und `world` aktiv, `us` vorbereitet – **kein** Fallback |
| Mail | `worker-mailer` über SMTP 465, `log`-Fallback ohne Passwort |
| App-Integration | Muster B (Hosted Login + Einmal-Code) und Muster A (JSON-Login) |

## 2. Nachweise

| Gate | Ergebnis |
| --- | --- |
| `npx vitest run` | 94 Tests in 11 Dateien, alle grün |
| `npx tsc --noEmit` | ohne Befund |
| `wrangler deploy --dry-run --env staging` | ohne Befund |
| `wrangler deploy --dry-run --env production` | ohne Befund |

## 3. Schnellstart (lokal)

```sh
npm install
cd apps/account-app
cp .dev.vars.example .dev.vars
npm run db:local          # Schema in account-db-eu und account-db-world
npm run dev               # wrangler dev --env local
```

- UI: <http://localhost:8787>
- API: <http://localhost:8787/api/v1/regions>

Im `log`-Modus (Standard lokal) wird **keine** Mail versendet: der vollständige
Verifikationslink erscheint im Terminal.

### Deployment-Skript

`apps/account-app/scripts/deploy-account-app.ps1` bündelt Vorprüfung, Gates, Schema und Deployment:

| Aufruf | Wirkung |
| --- | --- |
| `pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target local` | Gates, Schema auf die lokalen Miniflare-Datenbanken, Start-Hinweis (`-Run` startet `wrangler dev`) |
| `... -Target staging` | Gates, Schema `--remote`, `wrangler deploy --env staging`, Smoke-Test auf `/api/v1/regions` (mit Wiederholung, weil eine neue Route erst nach einigen Sekunden greift) |
| `... -Target staging -DryRun` | wie oben, Deployment aber nur als `--dry-run` |
| `... -Target production -AllowProduction` | Production ist ohne diese Freigabe gesperrt |

Kurzform über npm: `npm run deploy:account:local` bzw. `npm run deploy:account:staging` (im
Teilprojekt zusätzlich `npm run deploy:local`, `npm run deploy:staging`, `npm run deploy:production`).

Alle Account-Deployment-Skripte liegen in `apps/account-app/scripts/`; der Aufrufort ist beliebig,
weil das Skript seine Pfade relativ zum eigenen Speicherort auflöst.

Der Lauf bricht mit klarer Meldung ab, wenn `database_id` noch Platzhalter (`<uuid …>`) enthält,
ein Pflicht-Secret fehlt oder die Gates rot sind. `-SkipTests` und `-SkipSchema` überspringen
Schritte, `-WhatIf` zeigt nur, was angewendet würde (Aufrufe mit `SupportsShouldProcess`).

## 4. Konfiguration

Alle Werte liegen in `wrangler.toml` (`[env.local]`, `[env.staging]`,
`[env.production]`) und werden pro Request validiert. Eine ungültige Konfiguration
antwortet fail-closed mit `503 config_invalid`.

| Variable | Default | Bedeutung |
| --- | --- | --- |
| `API_BASE_PATH` | `/api/v1` | Präfix aller JSON-Routen |
| `REGIONS_ENABLED` | `eu,world` | aktive und sichtbare Regionen |
| `WORKER_REGION` | `eu` | Region dieses Deployments = Vorauswahl im Dialog |
| `PUBLIC_BASE_URL` | `http://localhost:8787` | Basis für Links in E-Mails |
| `APP_REDIRECT_URIS` | – | erlaubte Rücksprungziele (Muster B), exakter Vergleich |
| `CLIENT_TRANSPORT_POLICY` | `browser-only` | `browser-and-native` würde Muster C freigeben |
| `MAIL_DELIVERY` | `log` lokal / `smtp` sonst | `log` sendet nichts |
| `CORS_ALLOWED_ORIGINS` | – | exakte Origins, kein Wildcard |

### Secrets

Konvention: **Der Binding-Name ist umgebungsunabhängig**; nur `secret_name` im Secrets Store trägt
das Umgebungssuffix. Der Code liest ausschließlich den Binding-Namen (`src/secrets.ts` →
`SECRET_BINDINGS`).

| Slot | Binding (alle Umgebungen) | `secret_name` Staging / Production | Pflicht |
| --- | --- | --- | --- |
| Session-Signatur | `ACCOUNT_SESSION_SIGNING_SECRET` | `…_S01` / `…_P01` | ja (sonst `503` bei Login/Session) |
| API-Key | `ACCOUNT_FRONTEND_API_KEY` | `…_S01` / `…_P01` | nein (sonst `503 api_key_disabled` bei `/token`, `/session/verify`) |
| Mail-Postfach | `ACCOUNT_EMAIL_ACCOUNT_PWD` | `…_S01` / `…_P01` | nein (sonst `log`-Fallback) |

Alte Namen (`SESSION_SIGNING_SECRET`, `EMAIL_ACCOUNT_PWD`, `FRONTEND_API_KEY`) und Bindings mit
Umgebungssuffix werden nicht gelesen. `scripts/deploy-account-app.ps1` prüft beides beim Lauf.

## 5. Braucht es eine `.dev.vars` mit dem Mail-Passwort?

**Nur wenn du lokal echte Mails versenden willst – sonst nicht.**

- `[env.local]` hat `MAIL_DELIVERY = "log"`: es wird keine SMTP-Verbindung
  geöffnet, die Mail (inklusive Verifikationslink) landet im Terminal. Das Passwort
  ist dann unnötig, `ACCOUNT_EMAIL_ACCOUNT_PWD=''` bleibt leer.
- Für echten Versand lokal: `ACCOUNT_EMAIL_ACCOUNT_PWD='<dogado-postfach-passwort>'` in
  `.dev.vars` eintragen **und** den Modus umstellen, z. B.
  `npx wrangler dev --env local --var MAIL_DELIVERY:smtp`.
- In Staging und Production ist nichts zu tun – das Secret
  `ACCOUNT_EMAIL_ACCOUNT_PWD_S01` liegt bereits im Store.
- `ACCOUNT_SESSION_SIGNING_SECRET` und `ACCOUNT_FRONTEND_API_KEY` brauchen lokal **keine** echten
  Werte: die Beispielwerte aus `.dev.vars.example` genügen. Ohne `.dev.vars`
  antwortet der Login lokal mit `503 config_invalid` (kein Signing-Secret).
- `.dev.vars` ist per `.gitignore` ausgeschlossen und wird nie committet.

## 6. JSON-API

Alle Routen relativ zu `API_BASE_PATH`. Fehler haben immer die Form
`{ "error": { "code": …, "message": … } }`.

| Methode | Pfad | Auth | Zweck |
| --- | --- | --- | --- |
| `POST` | `/register` | Public + CSRF | **nur E-Mail**: offene Registrierung + Aktivierungslink, immer `202`; legt noch kein Konto an |
| `POST` | `/verify-email` | Public + CSRF | Token einlösen **und** Passwort setzen → Konto entsteht `active` |
| `POST` | `/resend-verification` | Public + CSRF | neuen Aktivierungslink senden, immer `202` |
| `POST` | `/login` | Public + CSRF | Token + Cookies, Fehler mit Regionshinweis |
| `POST` | `/logout` | Session | Cookies löschen |
| `GET` | `/session` | Session (Cookie/Bearer) | eigenes Konto (`roles` inklusive) |
| `GET` | `/session/verify` | API-Key | Token prüfen ohne D1 |
| `GET` | `/regions` | – | Regionskatalog mit Flaggen |
| `GET` | `/csrf` | – | CSRF-Cookie + `csrf_token` (Muster A) |
| `POST` | `/token` | API-Key | Einmal-Code gegen Session-Token (Muster B) |

Login-Fehler bei falscher Region:

```json
{ "error": {
    "code": "invalid_credentials",
    "message": "Anmeldung nicht möglich. Prüfe E-Mail und Passwort – oder ob du die richtige Region gewählt hast.",
    "region": "eu", "hint": "check_region", "retryWithRegion": ["world"] } }
```

## 7. HTML-Routen

`/` · `/login` · `/register` · `/verify` · `/account` · `POST /logout`

Ablauf beim Konto anlegen:

1. `GET /register` – Feld **E-Mail**, die Region steht nur als Information da (aus
   `WORKER_REGION`); es gibt nichts zu prüfen, weil noch kein Konto existiert.
2. `POST /register` – schickt den Aktivierungslink. `303` auf `/verify?pending=1`.
3. Mail: „Aktiviere dein myQR24-Konto“ mit Link, Gültigkeit (48 h) und dem Hinweis
   „Wenn du diese Registrierung nicht angefordert hast, ignoriere diese E-Mail.“
4. `GET /verify?token=…` – zeigt die Adresse und verlangt **Passwort + Passwort
   bestätigen**. Der Token wird dabei nur gelesen, nicht verbraucht.
5. `POST /verify` – löst den Token ein, legt das Konto mit Passwort-Hash an, `303` auf
   `/login?activated=1`. Erst jetzt ist eine Anmeldung möglich.

Die Formular-Handler rufen **intern dieselben API-Handler** auf: Validierung,
Limits und Lockout existieren nur einmal. Die HTML-Schicht setzt Cookies, rendert
Fehler und leitet weiter. Kein `<script>`, CSP ohne Inline-Skripte.

**Kopfzeile und Regionsauswahl richten sich nach dem Zustand:**

| Zustand | Kopfzeile | Regionsauswahl |
| --- | --- | --- |
| abgemeldet | „Anmelden" · „Registrieren" | auf `/`, `/login`, `/register` |
| angemeldet | E-Mail-Adresse als Link auf `/account` | **nirgends** — Region steht als Flagge + Name in Meta-Liste, Lead und Footer |

`GET /login` eines angemeldeten Besuchers leitet mit `303` auf `/account` um; ein Aufruf mit
`redirect_uri` (Muster B) bleibt beim Formular, damit kein Einmal-Code ohne Zustimmung entsteht.
`/account` ist der Zielschirm des **direkten** Logins — wer aus einer anderen App kommt, wird
sofort dorthin zurückgeleitet.

## 8. Regionsmodell

- Jede Region hat **genau eine** D1-Datenbank; es gibt **keinen** Fallback.
- Auflösung: `?region=` → Cookie `myqr24_account_region` → `WORKER_REGION`.
- Ein Konto gehört zu genau einer Region. Dieselbe E-Mail darf sich in mehreren
  Regionen registrieren und erhält dabei **eigenständige Identitäten**.
- Fehlt das Binding einer aktivierten Region, antwortet der Worker mit
  `503 region_unavailable` (Deployment-Fehler).
- **Darstellung:** Regionen werden in der Oberfläche immer ausgeschrieben (`Europa`,
  `USA`, `Welt (übrige Regionen)`) und mit Flagge gezeigt — im Footer, in den
  Meta-Listen, auf `/account` und im „Gesucht in"-Hinweis. Die Flaggen sind
  40×30-PNGs von `flagcdn.com`, als Data-URI in `src/ui/flags.ts` eingebettet
  (kein externes CDN, kein zusätzlicher Request, `img-src 'self' data:` genügt).
  Für „Welt" gibt es keinen ISO-Code — dort steht `un.png` (Vereinte Nationen).
  Im `<option>` des Dropdowns ist nur Text möglich; die Flagge steht daneben.
  Das JSON-Feld `flag` in `GET /regions` bleibt das Emoji für SPAs.

## 9. Projektstruktur

```
apps/account-app/
  doc/                     Spezifikation, API-Vertrag und Umsetzungsplan
  database/main.sql        Schema (idempotent, einzige Quelle, keine Migrationen)
  wrangler.toml            [env.local] [env.staging] [env.production]
  .dev.vars.example        synthetische lokale Werte
  src/index.ts             Config, Region, Dispatch (API-Präfix wird entfernt)
  src/context.ts           Request-Kontext: Config, Region, DB, Secrets
  src/{config,regions,secrets,env,http}.ts
  src/security/            password, session-token, email, api-key, csrf,
                           client-transport, redirect
  src/db/                  accounts, registrations, auth-codes, throttle
  src/mail/                mailer (worker-mailer + log), templates
  src/api/app.ts           Hono-App der JSON-API
  src/ui/{app,layout,pages}.ts  Hono-App der HTML-Seiten
src/ui/flags.ts               Regionsflaggen als eingebettete PNG-Data-URIs
  test/                    Handler-Tests gegen echtes SQLite
```

**Dokumente — welches wofür:**

| Dokument | Rolle | Verbindlich für |
| --- | --- | --- |
| [`doc/account-api-v1.md`](doc/account-api-v1.md) | **API-Vertrag** (Außensicht): 10 Endpunkte, 28 Fehlercodes, Idempotenz, Muster A/B | Konsumenten (andere Apps) |
| [`doc/Account-Specification.md`](doc/Account-Specification.md) | Spezifikation (Innensicht): Regionen, Datenmodell, Sicherheit, Betrieb, UI | diese Implementierung |
| [`doc/Umsetzungsplan.md`](doc/Umsetzungsplan.md) | Arbeitspakete, Testkatalog, Abnahme | Projektsteuerung |
| [`../../docs/10-Architecture/35-Contracts/account-api-v1.md`](../../docs/10-Architecture/35-Contracts/account-api-v1.md) | Zeiger im Monorepo auf den Vertrag | Auffindbarkeit repo-weit (entfällt beim Repository-Split) |

Der Vertrag ist für die Außensicht maßgeblich, die Spezifikation für die Innensicht. Bei Konflikt
gilt der Vertrag; geändert wird zuerst dort, dann Spezifikation und Code im selben Commit. Der
Vertrag liegt bewusst in `doc/`, damit er bei einem Repository-Split ohne Nacharbeit mitwandert.

## 10. Integration in andere Apps

- **Muster B (Hauptweg):** App leitet auf `/login?redirect_uri=…&state=…`, erhält
  `303 {redirect_uri}?code=…&state=…` und tauscht den Code serverseitig über
  `POST /token` mit API-Key. Kein Token in einer URL, kein CORS.
- **Muster A:** `GET /csrf` → `POST /login` mit `x-csrf-token` → Bearer-Token.
- **Muster C** (native/origin-lose Clients) ist über `CLIENT_TRANSPORT_POLICY`
  bewusst **deaktiviert**; Freischaltung nur per Runbook (Spezifikation 15.4).
- Andere Worker prüfen Tokens ohne D1 mit `verifySessionToken()` aus
  `src/security/session-token.ts` (Beispiel in Spezifikation 10.2).

## 11. Qualitätsgates

```sh
npm test --workspace=@myqr24/account-app
npx tsc --noEmit
npm run db:local
npx wrangler deploy --dry-run --env staging
npx wrangler deploy --dry-run --env production
```

## 12. Deployment-Stand und nächste Schritte

**Staging ist deployt (2026-12-10).** `myqr24-account-staging` läuft unter
`https://account-staging.myqr24.com`; gebunden über die Worker-Route
`account-staging.myqr24.com/*` in der Zone `myqr24.com`. Ein DNS-Eingriff war nicht nötig, weil
dort bereits ein proxied Wildcard-Record existiert (siehe
`docs/10-Architecture/CLOUDFLARE_DNS_AND_TLS_CONFIGURATION.md`, Kapitel 2). Das Schema wurde auf
`account-db-eu-stg` und `account-db-world-stg` angewendet, der Smoke-Test antwortet mit
`workerRegion=eu` und `eu`/`world` jeweils `dbAvailable: true`.

| Schritt | Stand Staging | Offen für Production |
| --- | --- | --- |
| `database_id` in `wrangler.toml` | gesetzt (`account-db-eu-stg`, `account-db-world-stg`) | `account-db-eu`, `account-db-world` eintragen |
| Secrets im Store | `ACCOUNT_SESSION_SIGNING_SECRET_S01`, `ACCOUNT_EMAIL_ACCOUNT_PWD_S01`, `ACCOUNT_FRONTEND_API_KEY_S01` aktiv | `*_P01`-Werte anlegen |
| Schema `--remote` | angewendet (6 Tabellen je Datenbank) | folgt beim ersten Production-Lauf |
| Route | `account-staging.myqr24.com/*` (in `wrangler.toml`) | Custom Domain `account.myqr24.com` im Dashboard |
| Deployment | `myqr24-account-staging` (`scripts/deploy-account-app.ps1 -Target staging`) | `... -Target production -AllowProduction` |

Nächster Schritt ist die Abnahme im Browser: Registrierung, Bestätigungsmail über SMTP,
Login, `/account`, Logout sowie Muster B (`GET /login?redirect_uri=…` → Code →
`POST /api/v1/token` mit `x-api-key`) von einem zweiten Client aus.
