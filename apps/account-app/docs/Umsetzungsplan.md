# Umsetzungsplan: myQR24 Account-App

**Status:** freigegeben, Umsetzung offen
**Stand:** 2026-12-10
**Grundlage:** [Account-Specification.md](Account-Specification.md) (Version 2, normativ)
**Framework:** Cloudflare Worker, TypeScript, **Hono**, D1, `worker-mailer`
**Nicht im Scope:** Passwort-Reset, MFA, Turnstile, Owner-/Vault-Fachlogik

---

## 1. Auftrag und Ergebnis

Es entsteht ein neuer, eigenständiger Worker unter `apps/account-app`, der Registrierung,
E-Mail-Verifikation und Login bereitstellt. Konfigurierbar sind:

- der **API-Pfad** (`API_BASE_PATH`, Default `/api/v1`),
- die **D1-Datenbank je Region** über Bindings `DB_WORLD`, `DB_EU`, `DB_US`,
- die im Frontend wählbare **Region** über ein Dropdown mit Flagge und Bezeichnung.

Entscheidung des Auftraggebers: `DB_WORLD` (ohne Jurisdiktion) wird als erste Datenbank
angelegt; `DB_EU` und `DB_US` werden als Bindings vorbereitet. Die Anmeldung eines Kontos
erfolgt immer in der Datenbank der aufgelösten Region.

Ergebnis der Umsetzung: ein deploybarer Worker mit 10 API-Endpunkten, 9 HTML-Routen, 6 Tabellen,
SMTP-Versand mit lokalem `log`-Fallback und einer Testsuite, die gegen echtes SQLite läuft.
Schema kommt aus der einzigen Quelle `database/main.sql` (idempotent, keine Migrationen im MVP).
Zusätzlich: Login aus fremden Apps heraus über Muster B (Hosted Login + Einmal-Code) und Muster A
(eingebettetes JSON-Login). Muster C (native Clients) und externe Identitätsanbieter sind
**vorbereitet, aber nicht aktiv**.

---

## 2. Analyse der Spezifikation (Ausgangsfassung)

| Befund in Version 1 | Auswirkung ohne Klärung | Festlegung in Version 2 |
| --- | --- | --- |
| API-Pfad hart `/api/v1` | nicht umgebungsspezifisch | `API_BASE_PATH`, normalisiert, fail-closed |
| ein D1-Binding `DB` | keine Regionalisierung möglich | `DB_WORLD` aktiv, `DB_EU`/`DB_US` vorbereitet |
| keine Regionsauswahl | Nutzer landet in „falscher“ Region | Katalog + Dropdown + Cookie, Vorauswahl = `WORKER_REGION` |
| Regionsfallback (Standort, Ersatzregion, Ersatzdatenbank) | Regionen vermischen sich, Login wird unvorhersehbar | **kein** Fallback, kein Standortbezug: Region ohne Binding → `503 region_unavailable` |
| Login-Fehler bei falscher Region | Nutzer weiß nicht, warum es scheitert | neutraler Fehler **plus** Regionshinweis und Wechsel im Formular (6.5) |
| `password_hash`/`password_salt` ohne Format | Hashes nicht migrierbar | `pbkdf2-sha256$<iter>$<digest>` + separates Salt |
| Session-Token „z. B. JWT“ | unklarer Verifier, `alg`-Risiko | `v1.<payload>.<sig>`, kein `alg`, kein JWT |
| Secrets per `wrangler secret put` | widerspricht Repo-Konvention | Secrets Store + `readSecret()`, `.dev.vars` lokal |
| API-Key „z. B. Header“ | Key landet im Browser-Bundle | Key nur für Server-Endpunkte, Browser via Origin/CSRF |
| CORS „sauber konfigurieren“ | Wildcard-Risiko | exakte Allowlist, Preflight fail-closed |
| Mail-Fallback nur „Fehlermeldung“ | lokale Entwicklung blockiert | `MAIL_DELIVERY = smtp` oder `log` |
| Schema ohne Constraints | inkonsistente Daten | Enums, FKs, Indizes, Throttle-Tabelle |
| Registrierung ohne Enumeration-Schutz | Konto-Existenz ausspähbar | immer `202 pending_verification` |
| kein Test-/Evidenzkonzept | „implemented“ ohne Nachweis | ACC-TC-Katalog + SQLite-D1-Brücke |
| Login in fremden Apps nicht vorgesehen | App müsste Nutzerdaten selbst verwalten | Muster B (Einmal-Code) und A (JSON-Login) in Abschnitt 15 der Spezifikation |
| CSRF-Cookie nur auf HTML-Seiten | SPA kann Double-Submit nicht erfüllen | `GET /csrf` |
| `Origin`-Pflicht sperrt native Clients aus | Muster C wäre später ein Umbau | `Sec-Fetch-Site`-Matrix + `CLIENT_TRANSPORT_POLICY`, Default `browser-only` |
| kein Platz für Google-Login | späterer Tabellenumbau in SQLite | `account_identities` in `database/main.sql` vorbereitet |
| keine Rollen im Token | spätere Vertragsänderung am Token | `account_roles` + `roles`-Claim ab Version 1 (AC-ADR-15) |
| Migrationen ab Tag 1 | zusätzlicher Schritt im Staging-Ablauf | `database/main.sql` idempotent, Migrationen erst bei Bedarf |

---

## 3. Architekturentscheidungen

### AC-ADR-01 – Regionale D1-Bindings, Region als Deployment-Konfiguration

Die D1-Jurisdiktion ist nur bei der Erstellung setzbar
(`wrangler d1 create <name> --jurisdiction=eu|us`) und danach unveränderlich; in Wrangler 4.144
existiert **kein** `jurisdiction`-Feld für `[[d1_databases]]`. Regionen werden deshalb über
Bindings abgebildet:

| Region | Binding | Datenbank | Status |
| --- | --- | --- | --- |
| `eu` | `DB_EU` | `account-db-eu[-stg]`, `--jurisdiction=eu` | aktiv (Zielregion des Deployments) |
| `world` | `DB_WORLD` | `account-db-world[-stg]` | aktiv (Auffangregion, keine Jurisdiktion) |
| `us` | `DB_US` | `account-db-us[-stg]`, `--jurisdiction=us` | vorbereitet |

Auflösung: `env["DB_" + REGION]`, **ohne** Fallback; fehlt das Binding →
`503 region_unavailable`. Der Code ist für alle Regionen identisch.

### AC-ADR-02 – Regionskatalog im Code, Aktivierung über `REGIONS_ENABLED`

`src/regions.ts` hält `eu` (🇪🇺 Europa), `us` (🇺🇸 USA), `world` (🌍 Welt). Sichtbar und erlaubt
ist nur, was `REGIONS_ENABLED` nennt; Default `eu,world`. Damit startet das Dropdown mit genau
zwei Einträgen, und `us` wird ohne Codeänderung freigeschaltet.

### AC-ADR-03 – Regionsauflösung: drei Stufen, kein Standortbezug

`?region=` (explizit, sonst `403 region_not_enabled`) → Cookie `myqr24_account_region` →
`WORKER_REGION`. Es gibt **keine** geografische Ableitung (`request.cf` wird nicht ausgewertet) und
**keinen** Datenbank-Fallback. `WORKER_REGION` ist Deployment-Konfiguration: die Region, für die
dieses Deployment betrieben wird (z. B. `eu` für `account-eu.myqr24.com`), und zugleich die
Vorauswahl im Dropdown. Damit ist der erste Bildschirm für einen EU-Nutzer ohne Cookie bereits
richtig, ohne dass eine IP- oder Kontinentauswertung nötig ist.

### AC-ADR-16 – Ein Konto je Region, eigenständige Identitäten

Login, Verifikation und Session-Lookup arbeiten ausschließlich in der Datenbank der aufgelösten
Region; es gibt keinen regionsübergreifenden Lookup. Dieselbe E-Mail darf sich in mehreren Regionen
registrieren und erhält dabei **eigenständige Identitäten** (eigene `accounts.id`, Hash, Rollen,
Sperren, Verifikation). Folge: ein Token ist über den `region`-Claim an seine Region gebunden und
wird in einer anderen Region nicht gegen die falsche Datenbank geprüft. Ein Login-Fehler nennt die
durchsuchte Region und den Hinweis `check_region`, ohne die Existenz eines Kontos anderswo zu
bestätigen.

### AC-ADR-04 – Hono für API und UI, Präfix im Dispatch

Zwei Hono-Apps mit typisierten `Bindings`/`Variables`:

- `src/api/app.ts` registriert `/register`, `/login`, `/session`, … **ohne** Präfix.
- `src/ui/app.ts` registriert `/`, `/login`, `/register`, `/verify`, `/account`, `/logout`.
- `src/index.ts` löst Konfiguration/Region/DB auf, entfernt bei Bedarf `API_BASE_PATH` aus dem
  Pfad und delegiert.

So bleibt ein anderer API-Pfad eine reine Konfigurationsfrage, und beide Oberflächen nutzen
dieselben Middleware-Regeln (`no-store`, `nosniff`, Fehlerform).

### AC-ADR-05 – Zwei Auth-Klassen

| Klasse | Prüfung | Endpunkte |
| --- | --- | --- |
| Public | Origin-Allowlist + CSRF-Double-Submit + Rate-Limit | `register`, `verify-email`, `resend-verification`, `login` |
| Session | Cookie oder `Authorization: Bearer <session>` | `logout`, `session` |
| ApiKey | `X-API-Key` oder Bearer, konstantzeitig, mehrere Keys erlaubt | `session/verify` |
| Offen | – | `regions` |

### AC-ADR-06 – Stateless Session-Token

`v1.<base64url(payload)>.<base64url(hmac-sha256)>`, Claims `sub`, `email`, `region`, `iat`, `exp`,
`jti`. Kein `alg`-Feld, keine JWT-Bibliothek. `verifySessionToken()` liegt in einem Modul ohne
D1-Zugriff und ist für andere Worker importierbar. Rotation über
`ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS`. Bewusste Grenze: Logout löscht das Cookie, das Token bleibt
bis `exp` (max. 12 h) kryptografisch gültig.

### AC-ADR-07 – Secrets wie im Repo üblich

Secrets-Store-Bindings mit **umgebungsunabhängigem Binding-Namen**
(`ACCOUNT_SESSION_SIGNING_SECRET`, `ACCOUNT_EMAIL_ACCOUNT_PWD`, `ACCOUNT_FRONTEND_API_KEY`,
optional `ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS`); nur `secret_name` unterscheidet Staging
(`*_S01`) und Production (`*_P01`). Gelesen über `readSecret()` (String aus `.dev.vars` oder
`{ get() }`), identisch zu `apps/edge-router/src/secrets.ts`.

### AC-ADR-08 – Mail gekapselt mit `log`-Fallback

`worker-mailer` 1.3.x, `authType: "plain"`, Port 465, `secure: true`, `nodejs_compat`.
`MAIL_DELIVERY = "log"` versendet nichts und protokolliert die Mail inklusive Link;
`[env.local]` nutzt `log`. Ein harter SMTP-Fehler ergibt `503 mail_unavailable`, der Datensatz
bleibt bestehen.

### AC-ADR-09 – Anti-Enumeration

Registrierung und erneuter Versand antworten immer `202`. Login antwortet bei unbekannter E-Mail
wie bei falschem Passwort (`401 invalid_credentials`) und rechnet in beiden Fällen PBKDF2.

### AC-ADR-10 – Tests gegen echtes SQLite

`test/support/sqlite-d1.ts` bildet `prepare/bind/first/all/run/batch` auf `node:sqlite` ab (im Repo
bereits genutzt in `apps/tag-app/test/database-schema.test.mjs`). Die API-Tests laufen damit
gegen `database/main.sql` statt gegen gemockte SQL-Strings.

### AC-ADR-11 – Hosted Login mit Einmal-Code (Muster B, Hauptweg)

`GET /login` akzeptiert `redirect_uri` (exakt aus `APP_REDIRECT_URIS`) und `state` (opak). Nach
erfolgreichem Login wird **kein Token**, sondern ein Einmal-Code (32 Byte, `SHA-256`-Hash in
`account_auth_codes`, `AUTH_CODE_TTL_SECONDS`, an `redirect_uri` gebunden) per `303` zurückgegeben; die
Zielanwendung tauscht ihn serverseitig über `POST /token` mit API-Key gegen das Session-Token.
Begründung: Credentials bleiben auf der Account-Domain, kein CORS, kein Drittanbieter-Cookie, kein
Token in einer URL.

### AC-ADR-12 – Eingebettetes JSON-Login (Muster A) mit CSRF-Bootstrap

`GET /csrf` liefert Cookie **und** Body-Wert (`csrf_token`), damit ein JSON-Frontend die
Double-Submit-Prüfung erfüllen kann. Das Token kommt im Body von `POST /login` und wird als
`Authorization: Bearer` weiterverwendet. Feldnamen (`csrf_token`, `status`) folgen der bestehenden
Control-Plane-Auth-API.

### AC-ADR-13 – Herkunftsprüfung über `Sec-Fetch-Site`, Muster C nur per Policy

Statt „kein `Origin` ⇒ `403`" gilt eine Matrix (Spezifikation 8.3): `cross-site` erfordert eine
Allowlist-Origin, `same-origin`/`same-site`/`none` sind erlaubt, und Anfragen **ohne** jeden
Browser-Header nur bei `CLIENT_TRANSPORT_POLICY = "browser-and-native"`. Default bleibt
`browser-only`; die Entscheidung liegt in `src/security/client-transport.ts`, sodass Muster C eine
Konfigurationsfrage ist und kein Umbau.

### AC-ADR-14 – Identitätsanbieter vorbereiten, nicht implementieren

`account_identities(provider, subject)` und `account_auth_codes` liegen bereits in
`database/main.sql`, `provider` ist per `CHECK` auf `google` begrenzt, und Konten ohne Passwort
nutzen `password_hash = 'unusable'` (`verifyPassword` lehnt unbekannte Formate fail-closed ab). Kein
`/auth/*`-Endpunkt im MVP: ohne `OAUTH_PROVIDERS` existiert die Fähigkeit nicht – auch nicht als
toter Codepfad.

### AC-ADR-15 – Rollen als Token-Claim, Verwaltung später

`account_roles(account_id, role)` liegt ab Version 1 im Schema, und das Session-Token trägt den
Claim `roles: string[]` (immer vorhanden, regulär leer). Damit muss der Token-Vertrag später nicht
gebrochen werden.

- Rollen sind freie Bezeichner (1 … 32 Zeichen) → keine Migration für neue Rollen.
- Snapshot-Semantik: Rollenänderungen greifen mit dem nächsten Login, spätestens nach
  `SESSION_TTL_SECONDS`. Sofortige Durchsetzung nur über `accounts.status = 'locked'`.
- `roles` ist eine signierte Behauptung, keine Berechtigung: durchsetzende Anwendungen prüfen
  entweder gegen D1 oder akzeptieren die dokumentierte Verzögerung.
- Keine Rollenverwaltung im MVP (offener Punkt 7 der Spezifikation).

---

## 4. Konfigurationsmatrix

Vollständig in Spezifikation 2.2 bis 2.4; hier die für die Umsetzung maßgeblichen Werte.

### 4.1 Variablen (`[env.local]` / `[env.staging]` / `[env.production]`)

| Variable | local | staging/production | Wirkung im Code |
| --- | --- | --- | --- |
| `API_BASE_PATH` | `/api/v1` | `/api/v1` | Präfix im Dispatch (`src/index.ts`) |
| `REGIONS_ENABLED` | `eu,world` | `eu,world` | Dropdown und `?region=`-Validierung |
| `WORKER_REGION` | `eu` | `eu` | Vorauswahl im Dropdown, Stufe 3 der Auflösung |
| `PUBLIC_BASE_URL` | `http://localhost:8787` | `https://account…myqr24.com` | Verify-Link |
| `SESSION_TTL_SECONDS` | `43200` | `43200` | `exp` im Token |
| `VERIFY_TOKEN_TTL_SECONDS` | `172800` | `172800` | `expires_at` |
| `LOGIN_MAX_FAILED_ATTEMPTS` / `LOGIN_LOCK_SECONDS` | `5` / `900` | `5` / `900` | Lockout |
| `REQUEST_THROTTLE_WINDOW_SECONDS` / `_MAX` | `300` / `5` | `300` / `5` | `auth_request_throttles` |
| `PASSWORD_MIN_LENGTH` | `10` | `10` | Registrierungsvalidierung |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:8787` | `https://account…,https://app-staging…` | CORS/Origin |
| `SESSION_COOKIE_SECURE` | `false` | `true` | Cookie-Flag |
| `MAIL_DELIVERY` | `log` | `smtp` | Mailer-Auswahl |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | `web218.dogado.net` / `465` / `true` | identisch | SMTP |
| `SMTP_USER` / `MAIL_FROM` / `MAIL_FROM_NAME` | `no-reply@myqr24.com` / … / `myQR24` | identisch | Absender |
| `SITE_NAME` | `myQR24` | `myQR24` | UI-Titel |
| `APP_REDIRECT_URIS` | `""` | `https://app-staging…/auth/callback,…` | Allowlist für Muster B |
| `AUTH_CODE_TTL_SECONDS` | `60` | `60` | Lebensdauer des Einmal-Codes |
| `CSRF_COOKIE_NAME` | `myqr24_account_csrf` | identisch | CSRF-Cookie |
| `SESSION_COOKIE_SAME_SITE` | `Lax` | `Lax` | SameSite des Session-Cookies |
| `CLIENT_TRANSPORT_POLICY` | `browser-only` | `browser-only` | Muster C bleibt gesperrt |
| `OAUTH_PROVIDERS` | `""` | `""` | bleibt bis zur OAuth-Umsetzung leer |

### 4.2 Bindings und Secrets

| Binding | Typ | local | staging | production |
| --- | --- | --- | --- | --- |
| `DB_EU` | D1 (`eu`) | Miniflare-Platzhalter | `account-db-eu-stg` | `account-db-eu` |
| `DB_WORLD` | D1 (keine Jurisdiktion) | Miniflare-Platzhalter | `account-db-world-stg` | `account-db-world` |
| `DB_US` | D1 (`us`) | – | vorbereitet | vorbereitet |
| `ACCOUNT_SESSION_SIGNING_SECRET` | Secret | `.dev.vars` | `…_S01` | `…_P01` |
| `ACCOUNT_EMAIL_ACCOUNT_PWD` | Secret | `.dev.vars` (leer) | `…_S01` | `…_P01` |
| `ACCOUNT_FRONTEND_API_KEY` | Secret | `.dev.vars` | `…_S01` | `…_P01` |
| `OAUTH_GOOGLE_CLIENT_SECRET` | Secret | – | vorbereitet, nicht aktiv | vorbereitet, nicht aktiv |

---

## 5. Datenmodell und Dateien

### 5.1 Tabellen (kanonisch in `database/main.sql`)

| Tabelle | Zweck | Constraints |
| --- | --- | --- |
| `accounts` | Konto, Region, Status, Hash, Lockout | `email UNIQUE`, `CHECK` auf `region`/`status`, `failed_login_count >= 0` |
| `account_roles` | Rollen je Konto (Claim `roles`) | PK `(account_id, role)`, `role` 1 … 32 Zeichen, FK cascade |
| `account_registrations` | offene Registrierung je Adresse | `email UNIQUE`, `token_hash UNIQUE`, Region-CHECK |
| `auth_request_throttles` | Anfrage-Limits je Aktion und IP-Hash | `request_count >= 0` |
| `account_auth_codes` | Einmal-Codes für Muster B | `code_hash` PK, FK auf `accounts`, `redirect_uri` gebunden |
| `account_identities` | Provider-Verknüpfung (vorbereitet) | `UNIQUE(provider, subject)`, `CHECK` auf `google` |

`main.sql` ist idempotent (`IF NOT EXISTS`) und wird direkt angewendet
(`wrangler d1 execute <db> --file database/main.sql`). Migrationen kommen erst, wenn eine Änderung
nicht idempotent ausdrückbar ist.

### 5.2 Dateien

| Datei | Inhalt |
| --- | --- |
| `package.json` | `@myqr24/account-app`, Deps `hono`, `worker-mailer`; Dev-Deps `wrangler`, `vitest`, `@cloudflare/workers-types` |
| `tsconfig.json` | `ES2022`, `lib: [ES2022, WebWorker]`, `strict`, `types: [@cloudflare/workers-types]` |
| `wrangler.toml` | drei Umgebungen, `DB_WORLD` aktiv, `DB_EU`/`DB_US` als Kommentar, Secrets-Store-Bindings |
| `.dev.vars.example` | synthetische Werte, einfach gequotet |
| `database/main.sql` | kanonisches, idempotentes Schema (einzige Quelle, keine Migrationen im MVP) |
| `src/index.ts` | `fetch`, Config/Region/DB-Auflösung, Präfix-Dispatch |
| `src/config.ts` | Var-Validierung, `API_BASE_PATH`-Normalisierung, Defaults |
| `src/regions.ts` | Katalog, `resolveRegion`, `regionDatabase`, Dropdown-Daten |
| `src/secrets.ts` | `readSecret()` für String und Binding |
| `src/env.ts` | `AccountEnv` (Bindings + Variablen) |
| `src/http.ts` | `json`, `fail`, Header, Cookies, `timingSafeEqual`, `bearerToken` |
| `src/security/*` | `password`, `session-token`, `api-key`, `email`, `csrf`, `client-transport`, `redirect` |
| `src/api/app.ts` | Hono-App der JSON-API (10 Endpunkte, inkl. `/csrf` und `/token`) |
| `src/db/*` | `accounts`, `roles`, `registrations`, `throttle`, `auth-codes`, `identities` (Module; Tabellen heißen `accounts`, `account_roles`, `account_*`, `auth_request_throttles`) |
| `src/mail/*` | `mailer` (`worker-mailer` + `log`), `templates` |
| `src/ui/*` | Hono-App, Layout, Seiten, Dropdown-Baustein, Rückleitung (Muster B) |
| `test/*` | Unit- und Handler-Tests, `support/sqlite-d1.ts` |

---

## 6. Arbeitspakete

Reihenfolge ist verbindlich; jedes Paket endet mit grünen Tests.

| ID | Arbeitspaket | Inhalt | Akzeptanzkriterien |
| --- | --- | --- | --- |
| ACC-WP-01 | Projektgerüst | `package.json`, `tsconfig.json`, `wrangler.toml` (3 Envs, `DB_EU` + `DB_WORLD` aktiv, `DB_US` kommentiert), `.dev.vars.example`, `.gitignore`-Eintrag, Root-Skripte `dev:account` / `test:account` / `build:account`, Deployment-Skript `apps/account-app/scripts/deploy-account-app.ps1` | `wrangler deploy --dry-run --env staging` läuft durch; `npx tsc --noEmit` ohne Fehler; keine Secrets im Repo |
| ACC-WP-02 | Konfiguration | `src/config.ts`, `src/env.ts`, `src/secrets.ts` | ACC-TC-CFG-001…005 grün: Normalisierung von `API_BASE_PATH`, ungültige Werte → `config_invalid`, fehlende Secrets → `""` |
| ACC-WP-03 | Regionen | `src/regions.ts`: Katalog, Aktivierung, 4-stufige Auflösung, DB-Auflösung | ACC-TC-REGION-001…008 grün |
| ACC-WP-04 | Schema | `database/main.sql` mit `accounts`, `account_roles`, `account_registrations`, `auth_request_throttles`, `account_auth_codes`, `account_identities` | ACC-TC-SCHEMA-001…007 grün; `PRAGMA foreign_key_check` leer; zweites Anwenden verlustfrei |
| ACC-WP-05 | Krypto | `src/security/password.ts`, `session-token.ts` | ACC-TC-PWD-001…004, ACC-TC-TOKEN-001…007 grün |
| ACC-WP-06 | CSRF/Origin/API-Key | `src/security/csrf.ts`, `api-key.ts`, `src/http.ts` | ACC-TC-SEC-001…006 grün |
| ACC-WP-07 | Datenzugriff | `src/db/accounts.ts` (inkl. Rollen), `registrations.ts`, `throttle.ts`, `auth-codes.ts` | ACC-TC-DB-001…005, ACC-TC-ROLE-001…003 grün (über `sqlite-d1`) |
| ACC-WP-08 | Mail | `src/mail/mailer.ts`, `templates.ts` | ACC-TC-MAIL-001…004 grün; `log`-Modus ohne Netzwerk |
| ACC-WP-09 | JSON-API | `src/api/app.ts` mit `register`, `verify-email`, `resend-verification`, `login`, `logout`, `session`, `session/verify`, `regions`, `csrf`, `token` | ACC-TC-API-001…016 grün |
| ACC-WP-10 | HTML-UI | `src/ui/app.ts`, `layout.ts`, `pages.ts`, Regions-Dropdown | manueller Smoke aller Routen; kein `<script>`; CSP-Header gesetzt; Formulare nur mit CSRF |
| ACC-WP-11 | Dispatch & Härtung | `src/index.ts`, Security-Header, 404/405-Verhalten, Fehler-Middleware | ACC-TC-DISP-001…004 grün; unbekannte Pfade `404`, falsche Methode `405` |
| ACC-WP-12 | Verifier-Integration | Doku-Beispiel (Spezifikation 10.2) als `docs/`-Auszug, Import-Nachweis | Beispiel kompiliert; Verifier ohne D1-Binding nutzbar |
| ACC-WP-13 | Nachweise | Testlauf, Dry-Runs, Setup-Anleitung, Statusnotiz | Befehle aus Abschnitt 9 dokumentiert ausgeführt |
| ACC-WP-14 | App-Integration (Muster B + A) | `redirect_uri`/`state`, `account_auth_codes`, `POST /token`, `GET /csrf`, UI-Rückleitung 6.4 | ACC-TC-INT-001…010 grün; ein zweiter Client führt den kompletten Weg durch |
| ACC-WP-15 | Muster C vorbereitet | `src/security/client-transport.ts`, `CLIENT_TRANSPORT_POLICY` in allen Envs kommentiert, Runbook in 15.4 | `browser-only` blockt origin-lose Anfragen mit `403 client_transport_forbidden`; Freischaltung nur per Var |
| ACC-WP-16 | OAuth vorbereitet | `account_identities` in `main.sql`, Provider-Contract und Runbook in Abschnitt 16, `password_hash = 'unusable'` in `verifyPassword` abgesichert | Schema-Tests grün; `/auth/*` existiert nicht (kein toter Codepfad); ACC-TC-OAUTH-V-001…003 grün |
| ACC-WP-17 | Rollen im Token | `account_roles` in `main.sql`, `roles`-Claim in `signSessionToken`/`verifySessionToken`, `roles` in `user`-Objekten der API | ACC-TC-ROLE-001…003 grün; Token-Payload enthält `roles` immer (ggf. leer) |

### 6.1 Detaillierte Akzeptanzkriterien je Kernpaket

**ACC-WP-03 (Regionen)**
- `resolveRegion({ query, cookie, config })` liefert `{ code, source, explicit }` – **ohne** `cf`-Eingabe.
- `?region=us` bei `REGIONS_ENABLED = "eu,world"` → Fehlerobjekt, das die API als
  `403 region_not_enabled` ausgibt.
- Ohne Query und ohne Cookie → `WORKER_REGION`.
- Cookie `myqr24_account_region=world` schlägt `WORKER_REGION`; `?region=eu` schlägt das Cookie.
- `regionDatabase(env, "eu")` liefert `DB_EU`; fehlt `DB_EU`, ist das ein Fehler
  (`region_unavailable`) – **kein** Rückgriff auf `DB_WORLD`.

**ACC-WP-05 (Krypto)**
- `hashPassword` erzeugt `pbkdf2-sha256$100000$<digest>` und 16-Byte-Salt.
- `verifyPassword` akzeptiert nur das eigene Format, begrenzt Iterationen, vergleicht konstantzeitig.
- `signSessionToken` / `verifySessionToken` behandeln `expired`, `bad_signature`, `malformed`,
  `wrong_version`, `not_yet_valid`; `previousSecret` wird nur verifiziert.

**ACC-WP-09 (API)**
- Jeder Endpunkt liefert die in Spezifikation 5 dokumentierten Status und Bodies.
- Registrierung legt **kein** Konto an: nur eine Zeile in `account_registrations`. Ein zweiter
  Aufruf erzeugt keine zweite Zeile, sondern rotiert den Token (nur der neueste Link gilt).
- Mit dem Aktivierungslink entsteht das Konto (`status = 'active'`, `email_verified_at`, PBKDF2-Hash);
  vorher antwortet der Login neutral mit `401 invalid_credentials`.
- Login setzt beide Cookies (`SESSION_COOKIE_NAME`, `CSRF_COOKIE_NAME`) mit den korrekten Flags.
- `session/verify` antwortet ohne API-Key `401`, ohne konfigurierten Key `503`.
- Fehlgeschlagener Login liefert `401 invalid_credentials` mit `region`, `hint = "check_region"` und
  `retryWithRegion`; die Antwort ist für unbekannte E-Mail und falsches Passwort **byte-gleich**
  (kein Unterschied in Status, Code, Text oder Feldern).
- Dieselbe E-Mail kann in `eu` und `world` registriert werden; beide Konten haben unterschiedliche
  `id`, und ein Token aus `eu` authentisiert in `world` kein Konto.

**ACC-WP-10 (UI)**
- `/register` fragt **nur die E-Mail** ab; die Region erscheint als Information aus `WORKER_REGION`,
  nicht als Prüfung.
- `/verify?token=…` zeigt die Adresse und verlangt Passwort **und** Passwort-Wiederholung; eine
  Abweichung bleibt auf der Seite, ohne den Token zu verbrauchen.
- „Gesucht in: <Region>“ erscheint ausschließlich in der Login-Fehlermeldung.
- `/login`, `/login`-Fehlerseite und `/account` zeigen das Dropdown; die Flagge steht als
  eingebettete PNG-Data-URI **neben** dem `select` (`<option>` kann nur Text), Regionen werden
  ausgeschrieben und nicht als Code angezeigt (Footer, Meta-Listen, `/account`, „Gesucht in").
- Die Regionsauswahl erscheint nur auf `/`, `/login` und `/register`; auf `/account`, `/verify`
  und Fehlerseiten nicht.
- Kopfzeile: abgemeldet „Anmelden"/„Registrieren"; mit gültigem Session-Cookie die E-Mail als Link
  auf `/account`. `GET /login` leitet mit Session (ohne `redirect_uri`) auf `/account` um.
- Ohne Cookie ist im Dropdown `WORKER_REGION` ausgewählt.
- Auswahl einer Region ändert die Seite über `GET ?region=` und setzt das Cookie.
- Nach fehlgeschlagenem Login: Fehlerbox mit Region, Dropdown auf der durchsuchten Region,
  E-Mail vorbelegt, Passwortfeld leer und fokussiert, Regionswechsel ohne Neutippen möglich (6.5).
- `/account` ohne gültige Session → `303` auf `/login`.
- Alle Formulare tragen `_csrf`; ein manipuliertes Token ergibt `403 csrf_invalid`.

**ACC-WP-14 (App-Integration)**
- `GET /login?redirect_uri=<erlaubt>&state=abc` zeigt das Formular; beide Werte überleben die
  Regionsauswahl als Hidden-Felder.
- `redirect_uri` nicht in `APP_REDIRECT_URIS` → `400 invalid_redirect_uri`, keine Weiterleitung.
- Erfolgreicher Login mit `redirect_uri` → `303` auf diese URL mit genau einem `code` und dem
  unveränderten `state`; **kein** Token in der URL.
- `POST /token` mit gültigem Code → `200` mit Token; zweiter Aufruf → `400 code_used`; nach
  `AUTH_CODE_TTL_SECONDS` → `400 code_expired`; falsche `redirect_uri` → `400 invalid_redirect_uri`.
- `POST /token` ohne API-Key bei konfiguriertem `ACCOUNT_FRONTEND_API_KEY` → `401 unauthorized`.
- `GET /csrf` setzt Cookie und liefert denselben Wert in `csrf_token`; danach ist `POST /login`
  (Muster A) mit `x-csrf-token` erfolgreich.
- `POST /verify` mit `redirect_uri` stellt ebenfalls einen Einmal-Code aus und leitet gemäß 6.4
  zurück; ohne den Parameter bleibt es beim Sprung auf `/login?verified=1`.

**ACC-WP-15 (Muster C vorbereitet)**
- `CLIENT_TRANSPORT_POLICY = "browser-only"`: `POST /login` ohne `Origin`, ohne `Referer`, ohne
  `Sec-Fetch-Site` → `403 client_transport_forbidden`.
- `"browser-and-native"`: derselbe Aufruf ohne CSRF-Cookie ist erlaubt und liefert `200`.
- Die Policy wird an genau einer Stelle ausgewertet (Test mit beiden Werten, keine zweite Prüfung
  im UI-Pfad).

**ACC-WP-16 (OAuth vorbereitet)**
- `account_identities` existiert in `database/main.sql`, `UNIQUE(provider, subject)` greift,
  `provider` außerhalb `('google')` wird von der DB abgewiesen.
- `verifyPassword` liefert für `password_hash = "unusable"` `false` und wirft nicht.
- Ohne `OAUTH_PROVIDERS` antwortet jeder `/auth/*`-Pfad mit `404 not_found`.

**ACC-WP-17 (Rollen im Token)**
- `signSessionToken` schreibt `roles` immer als Array, sortiert und dedupliziert.
- Konto ohne Rollen → `roles: []`; Konto mit `owner` und `support` → `["owner","support"]`.
- `verifySessionToken` akzeptiert Tokens ohne `roles` (Altformat) nicht: `malformed`.
- `GET /session` und `POST /login` liefern `user.roles`; `GET /session/verify` liefert
  `claims.roles`.

**ACC-WP-18 (API-Vertrag)**
- `docs/account-api-v1.md` existiert, trägt `Version: v1` und `Status: implemented-staging` und
  erfüllt die Contract-Regel 1 des Monorepos: Owner, Version, Datenklassifikation,
  Authentisierung, Autorisierung, Fehlerform, Caching, Idempotenz, Testreferenzen.
- § 0 enthält einen Kurzvertrag (alle 10 Endpunkte mit Auth-Klasse, Request, Erfolg, Fehlerauszug).
- § 6 dokumentiert **jeden** der 10 Endpunkte mit Request-Feldern und Erfolgsform; § 7 listet
  **alle** 28 Fehlercodes der Implementierung.
- § 8 stellt je Endpunkt fest, ob er wiederholbar ist; `POST /verify-email` und `POST /token`
  sind ausdrücklich als **nicht** wiederholbar gekennzeichnet.
- Die Datei enthält **keine** relativen Links auf Ziele außerhalb von `apps/account-app/docs/`,
  damit sie bei einem Repository-Split unverändert gilt.
- `docs/10-Architecture/35-Contracts/account-api-v1.md` ist ein **Zeiger** ohne Payloads und
  verlinkt die kanonische Datei; die Tabelle in `…/35-Contracts/README.md` nennt Vertrag, Owner,
  Status und den Hinweis auf die Ablage beim Owner.
- Spezifikation 4 und 5 tragen eine Kopfnotiz zur Normativität, Kapitel 13 und 15 verweisen auf den
  Vertrag. Bei Widerspruch gilt der Vertrag; geändert wird zuerst dort.

---

## 7. Testkatalog

Umgebung: Vitest, kein Netzwerk, D1 über `node:sqlite`. Jeder Testfall ist einer Anforderung
zugeordnet.

| ID | Prüft | Erwartung |
| --- | --- | --- |
| ACC-TC-CFG-001 | `normalizeApiBasePath("api/v1")` | `/api/v1` |
| ACC-TC-CFG-002 | `normalizeApiBasePath("/api/v1/")` | `/api/v1` |
| ACC-TC-CFG-003 | `normalizeApiBasePath("/")`, `""`, `/api/../v1` | Fehler → `config_invalid` |
| ACC-TC-CFG-004 | `REGIONS_ENABLED = "eu,eu,world"` | Duplikat entfernt, Reihenfolge erhalten |
| ACC-TC-CFG-005 | `WORKER_REGION` nicht in `REGIONS_ENABLED` | `config_invalid` |
| ACC-TC-REGION-001 | ohne Query, ohne Cookie | `WORKER_REGION`, `source = worker` |
| ACC-TC-REGION-002 | `?region=world` bei `REGIONS_ENABLED = "eu,world"` | `world`, `source = query` |
| ACC-TC-REGION-003 | Cookie `world` | `world`, `source = cookie`, unabhängig von `request.cf` |
| ACC-TC-REGION-004 | Request mit `cf.continent = "NA"`, kein Cookie | weiterhin `WORKER_REGION` (kein Standortbezug) |
| ACC-TC-REGION-005 | `?region=us` bei deaktiviertem `us` | Fehler `region_not_enabled`, `explicit = true` |
| ACC-TC-REGION-006 | `?region=eu` + Cookie `world` | `eu` (Query schlägt Cookie) |
| ACC-TC-REGION-007 | `regionDatabase(env, "eu")` ohne `DB_EU` | Fehler `region_unavailable`, **kein** `DB_WORLD` |
| ACC-TC-REGION-008 | `regionDatabase(env, "eu")` mit `DB_EU` | `DB_EU` |
| ACC-TC-SCHEMA-001 | `main.sql` zweimal anwenden | keine Fehler, bestehende Daten bleiben, Indizes vorhanden |
| ACC-TC-SCHEMA-002 | Tabellen, Indizes, FK-Verhalten | erwartete Namen und `ON DELETE CASCADE` |
| ACC-TC-SCHEMA-003 | `CHECK` auf `region`/`status` | ungültige Werte werden abgewiesen |
| ACC-TC-SCHEMA-004 | doppelte E-Mail | `UNIQUE`-Verletzung |
| ACC-TC-SCHEMA-005 | `account_auth_codes` | FK auf `accounts` mit `ON DELETE CASCADE`, `redirect_uri` `NOT NULL`, Einmalnutzung über `used_at` |
| ACC-TC-SCHEMA-006 | `account_identities` | `UNIQUE(provider, subject)` greift, `provider = 'github'` wird von `CHECK` abgewiesen |
| ACC-TC-SCHEMA-007 | `account_roles` | PK `(account_id, role)` verhindert Duplikate, `role = ''` und > 32 Zeichen werden abgewiesen, `ON DELETE CASCADE` greift |
| ACC-TC-PWD-001 | Hash/Verify-Roundtrip | `true` |
| ACC-TC-PWD-002 | falsches Passwort | `false` |
| ACC-TC-PWD-003 | manipulierte Iterationen (< 10 000, > 1 000 000) | `false` |
| ACC-TC-PWD-004 | Salt-Länge und Format | 16 Byte, base64url, zwei Hashes unterscheiden sich |
| ACC-TC-TOKEN-001 | Sign/Verify | `valid`, Claims vollständig |
| ACC-TC-TOKEN-002 | `exp` erreicht | `expired` |
| ACC-TC-TOKEN-003 | `iat` in der Zukunft (+5 min) | `not_yet_valid` |
| ACC-TC-TOKEN-004 | Payload manipuliert | `bad_signature` |
| ACC-TC-TOKEN-005 | anderes Secret | `bad_signature`; mit `previousSecret` `valid` |
| ACC-TC-TOKEN-006 | `v2.…`, leere Teile, Nicht-JSON | `wrong_version` / `malformed` |
| ACC-TC-TOKEN-007 | Token > 4096 Zeichen | `malformed` |
| ACC-TC-SEC-001 | POST ohne `Origin`/`Referer` | `403 origin_forbidden` |
| ACC-TC-SEC-002 | POST mit fremdem Origin | `403 origin_forbidden` |
| ACC-TC-SEC-003 | CSRF-Cookie ≠ `_csrf` | `403 csrf_invalid` |
| ACC-TC-SEC-004 | Preflight erlaubter Origin | `204` mit CORS-Headern |
| ACC-TC-SEC-005 | API-Key falsch/fehlend | `401 unauthorized` |
| ACC-TC-SEC-006 | kein `ACCOUNT_FRONTEND_API_KEY` konfiguriert | `503 api_key_disabled` |
| ACC-TC-ROLE-001 | Token ohne Rollen | Payload enthält `roles: []`, `verifySessionToken` liefert `claims.roles` als leeres Array |
| ACC-TC-ROLE-002 | Token mit `support` und `owner` | `claims.roles` = `["owner","support"]` (sortiert), `user.roles` in `/session` identisch |
| ACC-TC-ROLE-003 | Token-Payload ohne `roles` | `malformed` (kein stilles Defaulting) |
| ACC-TC-LOGIN-001 | Login mit falscher Region | `401 invalid_credentials` mit `region`, `hint = "check_region"`, `retryWithRegion` |
| ACC-TC-LOGIN-002 | Login mit falscher Region und unbekannter E-Mail | Antwort ist byte-gleich zu ACC-TC-LOGIN-001 |
| ACC-TC-LOGIN-003 | gleiche E-Mail in `eu` und `world` registriert | zwei verschiedene `accounts.id`, je eigener Hash, Login nur in der passenden Region erfolgreich |
| ACC-TC-LOGIN-004 | Token aus `eu`, Aufruf mit Region `world` | `401 unauthorized`, kein Konto-Lookup in `DB_WORLD` |
| ACC-TC-DB-001 | `createAccount` + `findAccountByEmail` | Konto lesbar, Felder vollständig |
| ACC-TC-DB-002 | doppelte Registrierung | keine zweite Zeile in `account_registrations`, Token rotiert |
| ACC-TC-DB-003 | Aktivierung einlösen | Konto `active`, Hash gesetzt, `used_at` gesetzt |
| ACC-TC-DB-004 | zweite Einlösung | `token_used` |
| ACC-TC-DB-005 | Throttle-Fenster | Zähler steigt, Fensterwechsel setzt zurück |
| ACC-TC-MAIL-001 | `MAIL_DELIVERY = "log"` | Rückgabe `delivery = "log"`, kein Netzwerk |
| ACC-TC-MAIL-002 | fehlendes `ACCOUNT_EMAIL_ACCOUNT_PWD` | `log`-Fallback plus Warnung |
| ACC-TC-MAIL-003 | SMTP wirft | Fehler `mail_unavailable`, Datensatz bleibt |
| ACC-TC-MAIL-004 | Linkaufbau | `PUBLIC_BASE_URL/verify?token=…&region=…` |
| ACC-TC-API-001…003 | `register`: gültig, doppelt, ungültige E-Mail | `202` ohne Konto, `202` mit rotiertem Link, `400` |
| ACC-TC-API-004 | `verify-email` ohne/mit zu kurzem Passwort | `400 weak_password`, kein Konto |
| ACC-TC-API-005…007 | `verify-email`: gültig, abgelaufen, verbraucht | `200` (Konto entsteht), `400 token_expired`, `400 token_used` |
| ACC-TC-API-008 | `login` vor der Aktivierung | `401 invalid_credentials`, kein Konto-Datensatz |
| ACC-TC-API-009 | `login` falsches Passwort / unbekannte E-Mail | identisch `401 invalid_credentials` |
| ACC-TC-API-010 | `login` nach 5 Fehlversuchen | `429 account_locked` |
| ACC-TC-API-011 | `login` erfolgreich | `200`, beide Cookies, `token` prüfbar |
| ACC-TC-API-012 | `session` mit Cookie/Bearer | `200`; manipuliert `401` |
| ACC-TC-API-013 | `session/verify` mit gültigem API-Key | `200 valid = true`; ungültiges Token `200 valid = false` |
| ACC-TC-API-014 | `regions` | Katalog mit Flaggen, `enabled`/`dbAvailable` |
| ACC-TC-UI-001 | Regionsauswahl | `<option>` nur Text, Flagge als `data:image/png;base64` daneben, Footer mit ausgeschriebenem Label |
| ACC-TC-UI-002 | `/account` nach Login | Region ausgeschrieben + Flagge statt Code |
| ACC-TC-UI-003 | Kopfzeile | abgemeldet „Anmelden"/„Registrieren"; mit Session die E-Mail als Link auf `/account`; Startseite ohne Anmelde-Links |
| ACC-TC-UI-004 | `GET /login` mit Session | `303` auf `/account`; mit `redirect_uri` bleibt das Formular (kein stiller Code) |
| ACC-TC-DISP-001 | `API_BASE_PATH = "/auth/v1"` | `/auth/v1/login` funktioniert, `/api/v1/login` `404` |
| ACC-TC-DISP-002 | unbekannter Pfad | `404`, `no-store` |
| ACC-TC-DISP-003 | falsche Methode auf bekannter Route | `405` |
| ACC-TC-DISP-004 | jede Antwort | `no-store`, `nosniff` gesetzt |
| ACC-TC-INT-001 | `redirect_uri` in Allowlist | `GET /login` rendert Formular mit Hidden-Feldern `redirect_uri` und `state` |
| ACC-TC-INT-002 | `redirect_uri` nicht in Allowlist | `400 invalid_redirect_uri`, keine Weiterleitung |
| ACC-TC-INT-003 | Login mit `redirect_uri` | `303 {redirect_uri}?code=…&state=…`, kein Token in der URL |
| ACC-TC-INT-004 | `POST /token` gültig | `200` mit `token`, `expiresAt`, `user`, `region` |
| ACC-TC-INT-005 | zweiter Tausch | `400 code_used` |
| ACC-TC-INT-006 | Code nach TTL | `400 code_expired` |
| ACC-TC-INT-007 | `redirect_uri` beim Tausch abweichend | `400 invalid_redirect_uri` |
| ACC-TC-INT-008 | `POST /token` ohne API-Key | `401 unauthorized`; ohne konfigurierten Key `503 api_key_disabled` |
| ACC-TC-INT-009 | `GET /csrf` | Cookie gesetzt, Body `csrf_token` identisch, `no-store` |
| ACC-TC-INT-010 | Muster A komplett | `/csrf` → `POST /login` mit `x-csrf-token` → `200`, Token per Bearer in `/session` gültig |
| ACC-TC-CLIENT-001 | `browser-only`, origin-los | `403 client_transport_forbidden` |
| ACC-TC-CLIENT-002 | `browser-and-native`, origin-los | `200`, kein CSRF nötig |
| ACC-TC-CLIENT-003 | `cross-site` mit fremdem Origin | `403 origin_forbidden`, unabhängig von der Policy |
| ACC-TC-OAUTH-V-001 | `account_identities`-Constraints | `UNIQUE(provider, subject)` und `CHECK (provider IN ('google'))` wirken |
| ACC-TC-OAUTH-V-002 | `password_hash = "unusable"` | `verifyPassword` → `false`, keine Ausnahme |
| ACC-TC-OAUTH-V-003 | `OAUTH_PROVIDERS` leer | jeder `/auth/*`-Pfad → `404 not_found` |
| ACC-TC-CONTRACT-001 | Vertrag deckt die Implementierung | alle 10 Endpunkte aus `src/api/app.ts` und alle 28 Fehlercodes aus `src/http.ts`/`src/api/app.ts` sind in `docs/account-api-v1.md` genannt |
| ACC-TC-CONTRACT-002 | Keine zweite Wahrheit | der Zeiger in `docs/10-Architecture/35-Contracts/account-api-v1.md` enthält keine Payloads und verweist auf die kanonische Datei |
| ACC-TC-CONTRACT-003 | Split-Festigkeit | `docs/account-api-v1.md` verweist nur auf Ziele innerhalb von `apps/account-app/docs/` |
| ACC-TC-CONTRACT-004 | Normativität | Spezifikation 4/5/13/15 nennen den Vertrag als maßgeblich für Konsumenten |

---

## 8. Reihenfolge und Meilensteine

| Meilenstein | Pakete | Nachweis |
| --- | --- | --- |
| M1 „Gerüst steht“ | ACC-WP-01, -02, -04 | `tsc --noEmit`, Schema-Tests, Dry-Run |
| M2 „Sicherheitskern“ | ACC-WP-03, -05, -06, -07 | Unit-Tests Krypto, Regionen, DB |
| M3 „API vollständig“ | ACC-WP-08, -09 | Handler-Tests aller Endpunkte |
| M3.5 „App-Integration“ | ACC-WP-14 | kompletter Muster-B-Weg mit einem zweiten Client (Redirect → Code → Token) sowie Muster A |
| M4 „UI und Härtung“ | ACC-WP-10, -11 | manueller Smoke, Header-Tests |
| M5 „Abnahme“ | ACC-WP-12, -13 | kompletter Testlauf, Dry-Runs, Doku |

---

## 9. Qualitätsgates

```sh
npm install
npm test --workspace=@myqr24/account-app
npx tsc --noEmit
npx wrangler d1 execute account-db-eu --local --file database/main.sql --env local
npx wrangler d1 execute account-db-world --local --file database/main.sql --env local
npx wrangler deploy --dry-run --env staging
npx wrangler deploy --dry-run --env production
git diff --check
```

Ein Paket gilt erst als abgeschlossen, wenn alle Gates grün sind und die zugehörigen
ACC-TC-Fälle im Testlauf erscheinen.

---

## 10. Risiken und Gegenmaßnahmen

| Risiko | Wirkung | Gegenmaßnahme |
| --- | --- | --- |
| `cloudflare:sockets` im lokalen Dev eingeschränkt oder ohne Postfach | kein echter Mailversand | `MAIL_DELIVERY = "log"` als Default in `[env.local]`; SMTP-Fehler werden nie zu 500 |
| PBKDF2-CPU-Budget auf dem Free-Plan | Timeouts bei Login/Registrierung | 100 000 Iterationen (kalibriert wie `pin-hash.ts`), Iterationszahl im Hash |
| D1-Jurisdiktion ist unveränderlich | falsch angelegte Datenbank nicht korrigierbar | Region **vor** `d1 create` festlegen; Runbook 3.8 |
| Nutzer wählt falsche Region beim Login | „Konto nicht gefunden“ trotz korrekter Daten | neutraler Fehler **mit** Regionshinweis (`check_region`), Regionswechsel direkt im Formular (6.5), `accounts.region` als Heimatregion |
| Mehrfachregistrierung derselben E-Mail | Nutzer verwechselt Konten | Identitäten sind eigenständig (3.7); UI weist auf die Region der Registrierung hin, keine Verknüpfung |
| Rollen im Token sind ein Snapshot | Rollenentzug wirkt erst nach TTL | TTL 12 h, `status = 'locked'` für sofortige Sperre, dokumentiert in 8.2.1 |
| Stateless Token nach Logout | Token bis `exp` weiter gültig | TTL 12 h; `/session` prüft `status` gegen D1 |
| E-Mail-Adresse doppelt über Regionen | Migration blockiert | `UNIQUE` je Datenbank, Vorabprüfung im Runbook |
| `API_BASE_PATH` falsch konfiguriert | alle API-Routen `404` | Validierung mit `503 config_invalid`, ACC-TC-DISP-001 |
| Hono-Routing mit dynamischem Präfix | Routen-Mismatch | Präfix nur im Dispatch, Routen immer relativ, Test ACC-TC-DISP-001 |
| Muster B: Code in fremder Hand | Fremdzugriff | Einmalnutzung, TTL 60 s, Bindung an `redirect_uri`, nur als Hash gespeichert |
| Muster C zu früh freigeschaltet | erhöhte Angriffsfläche ohne Attestierung | Default `browser-only`, Freigabe nur per Runbook 15.4 nach Review |
| OAuth-Schema zu eng (`provider` CHECK) | neuer Anbieter braucht Migration | bewusst akzeptiert: jeder neue Anbieter ist eine dokumentierte, additive Migration |
| `main.sql` ohne Versionsstand | Änderung wirkt sofort auf alle Umgebungen | Schemaänderungen nur additiv/`IF NOT EXISTS`, Review im Diff, `foreign_key_check` nach dem Anwenden |

---

## 11. Definition of Done

1. Alle 17 Arbeitspakete sind abgeschlossen, alle ACC-TC-Fälle laufen grün.
2. `npx tsc --noEmit`, `npm test` und beide `wrangler deploy --dry-run` sind fehlerfrei.
3. Kein `// TODO`, kein Platzhalter, keine ungenutzte Datei.
4. `.dev.vars.example` enthält nur synthetische Werte; `.dev.vars` ist ignoriert.
5. `wrangler.toml` enthält keine Secrets; `DB_EU`/`DB_US` sind als kommentierte Blöcke vorbereitet.
6. Spezifikation und Umsetzungsplan stimmen mit dem Code überein (Konfigurationsnamen,
   Fehlercodes, Endpunkte).
7. Die Setup-Anleitung (Spezifikation 12) funktioniert auf einem frischen Checkout:
   `npm install`, `d1 execute --file database/main.sql`, `wrangler dev`, Registrierung mit `log`-Mail.
8. Ein zweiter Worker kann `verifySessionToken()` ohne D1 nutzen (Beispiel dokumentiert).
9. Muster B ist mit einem zweiten Client durchgespielt: Redirect → Code → `POST /token` → Token,
   ohne dass ein Token in einer URL erscheint (Spezifikation 15.2).
10. Muster A funktioniert für eine fremde Origin: `GET /csrf` → `POST /login` → Bearer-Aufruf.
11. Muster C ist dokumentiert und **deaktiviert**: origin-lose Anfragen erhalten
    `403 client_transport_forbidden`, die Freischaltung ist eine Var-Änderung.
12. `account_identities`, `account_auth_codes` und `account_roles` liegen in `database/main.sql`;
    es existiert kein `/auth/*`-Endpunkt, solange `OAUTH_PROVIDERS` leer ist.
13. Die Kompatibilitätsmatrix zur Control-Plane-Auth-API (Spezifikation 15.5) ist dokumentiert.
14. Das Token trägt `roles` immer (ggf. `[]`), und `main.sql` ist zweimal hintereinander
    anwendbar, ohne Daten zu verlieren.
15. Kein Regionsfallback im Code: eine Region ohne Binding liefert `503 region_unavailable`, und ein
    fehlgeschlagener Login in der falschen Region zeigt Regionshinweis und Wechselmöglichkeit.
16. Dieselbe E-Mail kann in zwei Regionen registriert werden, ohne dass eine Identität, ein Token
    oder eine Sitzung zwischen den Regionen geteilt wird.

---

## 12. Umsetzungsstand

Stand 2026-12-12. Evidenz: `npx vitest run` (99 Tests in 11 Dateien), `npx tsc --noEmit`,
`wrangler deploy --dry-run --env staging` und `--env production` ohne Befund, vollzogenes
Staging-Deployment `myqr24-account-staging` (Route `account-staging.myqr24.com/*`) mit grünem
Smoke-Test: `workerRegion=eu`, Regionen `eu` und `world` mit `dbAvailable: true`. Zusätzlich:
API-Vertrag `docs/account-api-v1.md` mit Abgleich aller 10 Endpunkte und 28 Fehlercodes gegen die
Implementierung.

| Arbeitspaket | Status | Nachweis |
| --- | --- | --- |
| ACC-WP-01 Projektgerüst | umgesetzt | `package.json`, `tsconfig.json`, `wrangler.toml` (drei Envs), Root-Skripte `dev:account` / `test:account` / `build:account` |
| ACC-WP-02 Konfiguration | umgesetzt | `src/config.ts`, `test/config.test.mjs` |
| ACC-WP-03 Regionen | umgesetzt | `src/regions.ts`, `test/regions.test.mjs` |
| ACC-WP-04 Schema | umgesetzt | `database/main.sql`, `test/schema.test.mjs` (Idempotenz, Constraints, Cascade) |
| ACC-WP-05 Krypto | umgesetzt | `src/security/password.ts`, `session-token.ts`, `test/password.test.mjs`, `test/session-token.test.mjs` |
| ACC-WP-06 CSRF/Origin/API-Key | umgesetzt | `src/security/{csrf,client-transport,api-key}.ts`, `test/security.test.mjs` |
| ACC-WP-07 Datenzugriff | umgesetzt | `src/db/{accounts,registrations,throttle,auth-codes}.ts` |
| ACC-WP-08 Mail | umgesetzt | `src/mail/{mailer,templates}.ts`, `log`-Fallback getestet |
| ACC-WP-09 JSON-API | umgesetzt | `src/api/app.ts` (10 Endpunkte), `test/api-*.test.mjs` |
| ACC-WP-10 HTML-UI | umgesetzt | `src/ui/{app,pages,layout}.ts`, `test/ui.test.mjs` |
| ACC-WP-11 Dispatch & Härtung | umgesetzt | `src/index.ts`, Dispatch-Fälle in `test/security.test.mjs` |
| ACC-WP-12 Verifier-Integration | umgesetzt | `verifySessionToken` ohne D1, Beispiel in Spezifikation 10.2 |
| ACC-WP-13 Nachweise | umgesetzt | Tests, Typprüfung, beide Dry-Runs, `apps/account-app/scripts/deploy-account-app.ps1 -Target local` (Gates, Schema, Start-Hinweis) |
| ACC-WP-14 App-Integration (B + A) | umgesetzt | `POST /token`, `GET /csrf`, Rückleitung, `test/integration.test.mjs` |
| ACC-WP-15 Muster C vorbereitet | umgesetzt, deaktiviert | `CLIENT_TRANSPORT_POLICY = "browser-only"`, CLIENT-001/002 |
| ACC-WP-16 OAuth vorbereitet | Schema umgesetzt, Vertrag dokumentiert | `account_identities` in `main.sql`, kein `/auth/*` |
| ACC-WP-17 Rollen im Token | umgesetzt | `roles`-Claim, `account_roles`, ROLE-Tests |
| ACC-WP-18 API-Vertrag | umgesetzt | `docs/account-api-v1.md` (672 Zeilen, § 0 Kurzvertrag), Zeiger `docs/10-Architecture/35-Contracts/account-api-v1.md`, Registerzeile + Regel 7 in `…/35-Contracts/README.md`, Normativitäts-Hinweise in Spezifikation 4/5/13/15, Testfälle CONTRACT-001…004 |

Bewusste Abweichung bei der Umsetzung: `POST /token` verlangt zwingend einen API-Key (kein
Public-Fallback); Spezifikation 5.2 und 5.12 sind entsprechend angepasst.

**Stand des Deployments (2026-12-10):**

| Schritt | Stand |
| --- | --- |
| `database_id` in `wrangler.toml` | Staging gesetzt: `account-db-eu-stg` = `319258ee-8ef7-474f-b54e-89daaa5fab92` (Jurisdiktion `eu`), `account-db-world-stg` = `d91aa615-1ec0-4b55-b9fa-d3ccab23ca13`. Production weiterhin Platzhalter. |
| Secrets im Secrets Store | `ACCOUNT_SESSION_SIGNING_SECRET_S01`, `ACCOUNT_EMAIL_ACCOUNT_PWD_S01`, `ACCOUNT_FRONTEND_API_KEY_S01` angelegt und `active`; Bindings in `wrangler.toml` ohne Umgebungssuffix. |
| Schema `--remote` | `database/main.sql` auf beide Staging-Datenbanken angewendet (je 6 Tabellen, inkl. `account_registrations`). |
| Deployment | `myqr24-account-staging` ausgerollt; Route `account-staging.myqr24.com/*` in Zone `myqr24.com`. |
| Smoke-Test | `GET https://account-staging.myqr24.com/api/v1/regions` → `workerRegion=eu`, `eu`/`world` `dbAvailable: true`. |
| Härtung stichprobenartig geprüft | `GET /` und `/login` → 200 mit CSP/`nosniff`/`X-Frame-Options: DENY`; unbekannte Route → 404; `POST /api/v1/login` ohne CSRF → `403 csrf_invalid`; ohne Browser-Transport → `403 client_transport_forbidden`; falsche Zugangsdaten → `401 invalid_credentials` mit `region`, `hint: "check_region"`, `retryWithRegion`; `POST /api/v1/token` ohne API-Key → `401 unauthorized`. |
| Registrierung/Aktivierung (2026-12-10 nachgezogen) | `POST /register` legt nur `account_registrations` an (kein Konto, kein Passwort-Hash); `POST /verify-email` setzt das Passwort und erzeugt das Konto `active`. Live geprüft: `GET /register` ohne Passwortfeld, `POST /register` mit ausschließlich `Sec-Fetch-Site: same-origin` erreicht die E-Mail-Prüfung (kein `origin_forbidden` mehr), `GET /verify?token=<ungültig>` zeigt Meldung + Resend-Formular, `POST /api/v1/verify-email` mit unbekanntem Token `400 token_invalid` und mit zu kurzem Passwort `400 weak_password`. |

Routing-Entscheidung: **Worker-Route statt Custom Domain.** Unter `myqr24.com` existiert bereits
ein proxied Wildcard-Record, eine Route braucht deshalb keinen DNS-Eingriff
(`docs/10-Architecture/CLOUDFLARE_DNS_AND_TLS_CONFIGURATION.md`, Kapitel 2). Eine Custom Domain
hätte mit dem bestehenden Record kollidiert. Eine frisch ausgerollte Route greift erst nach
wenigen Sekunden; das Deployment-Skript wiederholt den Smoke-Test deshalb bis zu 60 s.

**Offen:**

1. Production: `database_id` für `account-db-eu` / `account-db-world` eintragen, `*_P01`-Secrets
   anlegen, dann `deploy-account-app.ps1 -Target production -AllowProduction`.
2. Staging-Abnahme: Registrierung mit **echter Adresse** → Aktivierungsmail über SMTP → Link →
   Passwort festlegen → Login → `/account` → Logout, dazu Muster B von einem zweiten Client aus.
3. Aufräumen: Im Secrets Store liegt ein ungenutztes `ACCOUNT_PWD_S01` neben dem korrekten
   `ACCOUNT_EMAIL_ACCOUNT_PWD_S01`.
