# Spezifikation: myQR24 Account-App

**Version:** 2.0 (verfeinert, normativ)
**Stand:** 2026-12-10
**Status:** freigegeben für die Umsetzung
**Vorgänger:** Version 1 (Ausgangsfassung; Abweichungen in Abschnitt 13)
**Umsetzungsplan:** [Umsetzungsplan.md](Umsetzungsplan.md)

---

## 1. Zielbild und Abgrenzung

### 1.1 Zweck

Die Account-App ist ein eigenständiger Cloudflare Worker, der Registrierung, E-Mail-Verifikation
und Login für alle myQR24-Anwendungen bereitstellt. Sie liefert eine schlanke, serverseitig
gerenderte HTML-Oberfläche und eine JSON-API unter einem konfigurierbaren Pfadpräfix.

### 1.2 Fähigkeiten des MVP

| Fähigkeit                | Umfang                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Registrierung             | Nur E-Mail, Aktivierungslink per Mail, Passwort erst bei der Bestätigung (PBKDF2)             |
| E-Mail-Verifikation       | Aktivierungslink per Mail; Konto und Passwort entstehen erst bei der Bestätigung           |
| Erneute Verifikationsmail | neutral, rate-limitiert                                                                                        |
| Login                     | E-Mail + Passwort, Verifikationspflicht, Lockout, signiertes Session-Token                                     |
| Session-Prüfung          | `GET /session` (Cookie/Bearer) und `GET /session/verify` (API-Key, ohne D1)                                |
| Regionen                  | Europa/Welt im Dropdown, eigene D1 je Region, Vorauswahl = `WORKER_REGION`, kein Fallback                    |
| API-Schutz                | CORS-Allowlist, CSRF-Double-Submit, API-Key für Server-zu-Server                                              |
| Mailversand               | `worker-mailer` über SMTP/TLS (Port 465), `log`-Fallback lokal                                            |
| App-Integration           | Hosted Login mit Einmal-Code-Tausch (Muster B) und eingebettetes JSON-Login (Muster A) – siehe Abschnitt 15   |
| Identitätsanbieter       | Schema und Vertrag für Google/OAuth **vorbereitet**, Implementierung nicht im MVP – siehe Abschnitt 16 |
| Rollen                    | im Session-Token als `roles` mitgeführt (vorbereitet, keine Verwaltung im MVP) – siehe 8.2.1               |

### 1.3 Nicht im Scope des MVP

- Passwort-Reset, E-Mail-Änderung, MFA/TOTP.
- Rollen, Organisationen, Einladungen.
- Cloudflare Turnstile (nur als Vorbereitung dokumentiert, keine Implementierung).
- Owner-, Vault- oder TAG-Fachlogik (siehe `docs/10-Architecture/`).
- Admin-Oberfläche, Nutzerverwaltung, Audit-Reports.
- **Muster C (native/origin-lose Clients):** nur vorbereitet und per
  `CLIENT_TRANSPORT_POLICY = "browser-only"` deaktiviert (Abschnitt 15.4).
- **Externe Identitätsanbieter:** nur Schema- und Vertragsvorbereitung (Abschnitt 16).

### 1.4 Verbindliche Grundsätze

1. **Fail-closed:** Jede ungültige oder fehlende Konfiguration führt zu einer neutralen
   Fehlerantwort, nie zu einem stillen Fallback auf unsichere Defaults.
2. **Keine Secrets im Client:** `FRONTEND_API_KEY`, `SESSION_SIGNING_SECRET` und `SMTP_PASSWORD`
   sind reine Server-Werte. Der API-Key wird ausschließlich auf Server-Endpunkten geprüft.
3. **Region ist Deployment-Konfiguration:** Die Datenbankregion wird über Bindings gewählt,
   nicht über Laufzeitdaten in einer Tabelle.
4. **Der Verifier braucht keine Datenbank:** `verifySessionToken()` entscheidet allein über
   Secret und Token-Inhalt.
5. **Datensparsamkeit:** Rohe IP-Adressen und Klartext-Tokens werden nie gespeichert.
6. **Browser- und Server-Clients sind getrennt:** CSRF gilt nur dort, wo der Browser
   Credentials automatisch mitsendet. Origin-lose Clients sind eine bewusst zu
   aktivierende Erweiterung (Muster C), kein Default.
7. **Das Session-Token bleibt der einzige Vertrag:** Hosted Login, eingebettetes Login und
   spätere Identitätsanbieter erzeugen dasselbe Tokenformat.
8. **Ein Konto gehört zu genau einer Region.** Es gibt keinen Regionsfallback und keine
   Verknüpfung zwischen Regionen; Mehrfachregistrierung erzeugt eigenständige Identitäten.

---

## 2. Laufzeitmodell und Konfiguration

### 2.1 Umgebungen

| Umgebung   | Worker                     | Host                           | D1                                                                   | Secrets                 |
| ---------- | -------------------------- | ------------------------------ | -------------------------------------------------------------------- | ----------------------- |
| lokal      | `myqr24-account-local`   | `http://localhost:8787`      | `account-db-eu`, `account-db-world` (Miniflare, Platzhalter-IDs) | `.dev.vars`           |
| staging    | `myqr24-account-staging` | `account-staging.myqr24.com` | `account-db-eu-stg`, `account-db-world-stg`                      | Secrets Store `*_S01` |
| production | `myqr24-account`         | `account.myqr24.com`         | `account-db-eu`, `account-db-world`                              | Secrets Store `*_P01` |

Staging und Production sind vollständig getrennt: eigene Worker, eigene Datenbanken, eigene
Secrets. Ein Secret wird nie zwischen Umgebungen geteilt. Die Hostnamen sind Festlegung dieses
Dokuments und werden als Worker-Route beziehungsweise Custom Domain gebunden.

**Aktueller Stand (2026-12-11):** `account-staging.myqr24.com` ist im Dashboard als
**Custom Domain** des Workers `myqr24-account-staging` eingetragen. Die frühere Route
`account-staging.myqr24.com/*` wurde deshalb aus `wrangler.toml` entfernt; ein Deploy ohne
Route ändert nichts an der Erreichbarkeit. Wird die Domain gelöst, ist die Route wieder
erforderlich (Kommentar in `wrangler.toml`).

`compatibility_date = "2026-10-31"`, `compatibility_flags = ["nodejs_compat"]`.
`nodejs_compat` ist für `worker-mailer` (`cloudflare:sockets`) erforderlich.

### 2.2 Konfigurierbare Variablen (`[vars]`)

Jeder Wert wird pro Request gelesen, validiert und normalisiert (`src/config.ts`).

| Variable                            | Default                    | Regel                                                                     | Bedeutung                                                    |
| ----------------------------------- | -------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `API_BASE_PATH`                   | `/api/v1`                | Pfadpräfix, siehe 4.1                                                    | Präfix aller JSON-API-Routen                                |
| `REGIONS_ENABLED`                 | `eu,world`               | kommaseparierte Codes aus dem Katalog                                     | aktive und sichtbare Regionen                                |
| `WORKER_REGION`                   | `eu`                     | Code aus `REGIONS_ENABLED`                                              | Region dieses Deployments; Vorauswahl im Regionsdialog (3.3) |
| `PUBLIC_BASE_URL`                 | `http://localhost:8787`  | absolute URL ohne Pfadende                                                | Basis für Links in E-Mails                                  |
| `SESSION_TTL_SECONDS`             | `43200`                  | 300 … 604800                                                             | Laufzeit des Session-Tokens (12 h)                           |
| `VERIFY_TOKEN_TTL_SECONDS`        | `172800`                 | 900 … 604800                                                             | Gültigkeit des Verifikationslinks (48 h)                    |
| `LOGIN_MAX_FAILED_ATTEMPTS`       | `5`                      | 1 … 100                                                                  | Fehlversuche bis zur Sperre                                  |
| `LOGIN_LOCK_SECONDS`              | `900`                    | 60 … 86400                                                               | Sperrdauer                                                   |
| `REQUEST_THROTTLE_WINDOW_SECONDS` | `300`                    | 60 … 86400                                                               | Fenster für Anfrage-Limits                                  |
| `REQUEST_THROTTLE_MAX`            | `5`                      | 1 … 1000                                                                 | Anfragen je Fenster und Schlüssel                           |
| `PASSWORD_MIN_LENGTH`             | `10`                     | 8 … 128                                                                  | Mindestlänge des Passworts                                  |
| `CORS_ALLOWED_ORIGINS`            | `""`                     | exakte Origins, kein `*`                                                | erlaubte Browser-Origins                                     |
| `SESSION_COOKIE_NAME`             | `myqr24_account_session` | `[A-Za-z0-9_-]{3,64}`                                                   | Name des Session-Cookies                                     |
| `SESSION_COOKIE_SECURE`           | `true`                   | `true`/`false`, lokal `false`                                       | `Secure`-Flag des Cookies                                  |
| `MAIL_DELIVERY`                   | `smtp`                   | `smtp` oder `log`                                                     | `log` versendet nichts, protokolliert                      |
| `SMTP_HOST`                       | `web218.dogado.net`      | Hostname                                                                  | SMTP-Server                                                  |
| `SMTP_PORT`                       | `465`                    | 1 … 65535, nicht 25                                                      | SMTP-Port (25 ist auf Workers gesperrt)                      |
| `SMTP_SECURE`                     | `true`                   | `true`/`false`                                                        | implizites TLS (Port 465)                                    |
| `SMTP_USER`                       | `no-reply@myqr24.com`    | E-Mail-Adresse                                                            | SMTP-Benutzername                                            |
| `MAIL_FROM`                       | `no-reply@myqr24.com`    | E-Mail-Adresse                                                            | Absenderadresse                                              |
| `MAIL_FROM_NAME`                  | `myQR24`                 | max. 64 Zeichen                                                           | Anzeigename des Absenders                                    |
| `SITE_NAME`                       | `myQR24`                 | max. 64 Zeichen                                                           | Titel der HTML-Oberfläche                                   |
| `APP_REDIRECT_URIS`               | `""`                     | exakte URLs, kommasepariert, kein Muster/Wildcard                         | erlaubte Rücksprungziele für Muster B (15.2); PKCE-Parameter siehe 6.4 |
| `AUTH_CODE_TTL_SECONDS`           | `60`                     | 30 … 300                                                                 | Gültigkeit des Einmal-Codes                                 |
| `CSRF_COOKIE_NAME`                | `myqr24_account_csrf`    | `[A-Za-z0-9_-]{3,64}`                                                   | Name des CSRF-Cookies                                        |
| `SESSION_COOKIE_SAME_SITE`        | `Lax`                    | `Lax` oder `None` (`None` erfordert `SESSION_COOKIE_SECURE=true`) | SameSite des Session-Cookies                                 |
| `CLIENT_TRANSPORT_POLICY`         | `browser-only`           | `browser-only` oder `browser-and-native`                              | gibt origin-lose Clients frei (**Muster C**, 15.4)     |
| `HOME_APP_USER_COUNT`             | `0`                      | `0` … `10000` (`0` = unbegrenzt)                                      | geschlossene Testphase: Anzahl verschiedener Konten, die sich anmelden dürfen. Staging `10`. Gezählt einmalig beim ersten erfolgreichen Login (`access_quota_members`). Geprüft in `/login`, `/register` und `/verify-email` → `403 user_limit_reached` |

Unbekannte oder unplausible Werte führen zu `503 config_invalid` mit neutraler Meldung; die
Ursache steht ausschließlich im Log.

### 2.3 Secrets

Secrets sind Cloudflare-**Secrets-Store**-Bindings mit identischem Binding-Namen in allen
Umgebungen; nur `secret_name` unterscheidet Staging (`*_S01`) und Production (`*_P01`). Gelesen
werden sie über `readSecret()` (`src/secrets.ts`), das sowohl einen String aus `.dev.vars` als auch
ein Binding mit `get(): Promise<string>` akzeptiert – dasselbe Muster wie
`apps/edge-router/src/secrets.ts`. Ein fehlender Wert ergibt `""` und wird von jedem Aufrufer als
„nicht konfiguriert“ behandelt.

| Binding                             | Pflicht | Verhalten, wenn das Secret fehlt                             |
| ----------------------------------- | ------- | ------------------------------------------------------------ |
| `SESSION_SIGNING_SECRET`          | ja      | `/login` und `/session` antworten `503 config_invalid` |
| `SESSION_SIGNING_SECRET_PREVIOUS` | nein    | nur das aktuelle Secret wird akzeptiert (Rotationsfenster)   |
| `FRONTEND_API_KEY`                | nein    | API-Key-Endpunkte antworten `503 api_key_disabled`         |
| `SMTP_PASSWORD`                   | nein    | mit `MAIL_DELIVERY = "log"` wird nicht versendet           |

Secrets stehen nie in `wrangler.toml`, in Git, in Test-Fixtures oder in Logs. Mehrere
API-Keys werden als kommaseparierte Liste im Secret unterstützt (Rotation ohne Ausfall).

### 2.4 D1-Bindings

Die Datenbankregion ist eine Eigenschaft der **Datenbank**, nicht einer Tabelle. Die
Cloudflare-Jurisdiktion (`eu`, `us`, `fedramp`) lässt sich ausschließlich bei der Erstellung
setzen und danach nicht mehr ändern:

```sh
npx wrangler d1 create account-db-world
npx wrangler d1 create account-db-eu --jurisdiction=eu
npx wrangler d1 create account-db-us --jurisdiction=us
```

`jurisdiction` ist in Wrangler 4.144 **kein** Feld von `[[d1_databases]]` (nur R2-Buckets und
Container besitzen es). Die Zuordnung wird deshalb als Kommentar in `wrangler.toml` dokumentiert.

| Binding      | Datenbank (Staging)      | Jurisdiktion   | Status im MVP                        |
| ------------ | ------------------------ | -------------- | ------------------------------------ |
| `DB_WORLD` | `account-db-world-stg` | keine (global) | **aktiv, alleinige Datenbank** |
| `DB_EU`    | `account-db-eu-stg`    | `eu`         | vorbereitet, auskommentiert          |
| `DB_US`    | `account-db-us-stg`    | `us`         | vorbereitet, auskommentiert          |

Alle Bindings verwenden dieselbe Schemaquelle `database/main.sql` (7.1). Es gibt **kein**
`migrations_dir`: das Schema wird idempotent per `d1 execute --file` angewendet, solange keine
Migration nötig ist. Ein zusätzliches Binding ist damit eine reine Konfigurationsänderung; der Code
bleibt unverändert.

### 2.5 Beispiel `wrangler.toml` (Staging)

```toml
name = "myqr24-account"
main = "src/index.ts"
compatibility_date = "2026-10-31"
compatibility_flags = ["nodejs_compat"]

[env.staging]
name = "myqr24-account-staging"

[env.staging.vars]
API_BASE_PATH = "/api/v1"
REGIONS_ENABLED = "eu,world"
WORKER_REGION = "eu"
PUBLIC_BASE_URL = "https://account-staging.myqr24.com"
SESSION_COOKIE_SECURE = "true"
MAIL_DELIVERY = "smtp"
CORS_ALLOWED_ORIGINS = "https://account-staging.myqr24.com,https://app-staging.myqr24.com"
SMTP_HOST = "web218.dogado.net"
SMTP_PORT = "465"
SMTP_SECURE = "true"
SMTP_USER = "no-reply@myqr24.com"
MAIL_FROM = "no-reply@myqr24.com"
MAIL_FROM_NAME = "myQR24"

# App-Integration (Muster B). Exakte Rücksprungziele, kein Wildcard.
APP_REDIRECT_URIS = "https://app-staging.myqr24.com/auth/callback,https://tcc-staging.myqr24.com/auth/callback"
AUTH_CODE_TTL_SECONDS = "60"
SESSION_COOKIE_SAME_SITE = "Lax"

# Muster C (native/origin-lose Clients) ist im MVP bewusst deaktiviert.
# Freigabe = Betriebsentscheidung mit eigenem Sicherheitsreview, siehe Abschnitt 15.4.
CLIENT_TRANSPORT_POLICY = "browser-only"

# Region `eu`: eigene Datenbank, erstellt mit `wrangler d1 create account-db-eu-stg
# --jurisdiction=eu`. Jurisdiktion ist nur bei der Erstellung setzbar.
# Kein migrations_dir: das Schema kommt idempotent aus `database/main.sql`
# (`wrangler d1 execute <db> --file database/main.sql`).
[[env.staging.d1_databases]]
binding = "DB_EU"
database_name = "account-db-eu-stg"
database_id = "<uuid>"

# Region `world`: Auffangregion ohne Jurisdiktion. Muss vorhanden sein, solange
# `world` in REGIONS_ENABLED steht – es gibt keinen Fallback zwischen Regionen.
[[env.staging.d1_databases]]
binding = "DB_WORLD"
database_name = "account-db-world-stg"
database_id = "<uuid>"

# Region `us`: vorbereitet. Datenbank anlegen, `database_id` einsetzen, Block
# einkommentieren und `REGIONS_ENABLED` erweitern.
# [[env.staging.d1_databases]]
# binding = "DB_US"        # erstellt mit --jurisdiction=us
# database_name = "account-db-us-stg"
# database_id = "<uuid>"

[[env.staging.secrets_store_secrets]]
binding = "SESSION_SIGNING_SECRET"
store_id = "<store-id>"
secret_name = "ACCOUNT_SESSION_SIGNING_SECRET_S01"

[[env.staging.secrets_store_secrets]]
binding = "SMTP_PASSWORD"
store_id = "<store-id>"
secret_name = "ACCOUNT_SMTP_PASSWORD_S01"

[[env.staging.secrets_store_secrets]]
binding = "FRONTEND_API_KEY"
store_id = "<store-id>"
secret_name = "ACCOUNT_FRONTEND_API_KEY_S01"
```

`[env.local]` nutzt dieselben Vars mit `PUBLIC_BASE_URL = "http://localhost:8787"`,
`SESSION_COOKIE_SECURE = "false"`, `MAIL_DELIVERY = "log"` und einem Platzhalter-`database_id`
für `DB_WORLD` (Miniflare speichert lokal und kontaktiert die Cloudflare-API nicht).

---

## 3. Regionen

### 3.1 Regionskatalog

Der Katalog steht im Code (`src/regions.ts`) und ist die einzige Quelle für Codes, Anzeigenamen
und Flaggen. Er ist unabhängig davon, welche Regionen aktiviert sind.

| Code      | Label                   | Flagge | D1-Binding   | Rolle im Modell                             |
| --------- | ----------------------- | ------ | ------------ | ------------------------------------------- |
| `eu`    | Europa                  | 🇪🇺   | `DB_EU`    | eigenständige Region mit eigener Datenbank |
| `us`    | USA                     | 🇺🇸   | `DB_US`    | eigenständige Region mit eigener Datenbank |
| `world` | Welt (übrige Regionen) | 🌍     | `DB_WORLD` | Auffangregion ohne Jurisdiktion             |

Es gibt **keine** geografische Ableitung: die Region wird ausschließlich aus Auswahl, Cookie oder
`WORKER_REGION` bestimmt. Land und Kontinent des Requests werden nicht ausgewertet.

### 3.2 Aktivierung

`REGIONS_ENABLED` bestimmt, welche Regionen **erlaubt** und im Dropdown **sichtbar** sind.
Die Reihenfolge der Liste ist die Anzeigereihenfolge. Eine Region darf nur aktiviert werden, wenn
ihre Datenbank existiert und das Binding gesetzt ist (3.4).

Regeln:

- Ein Code außerhalb des Katalogs macht die Konfiguration ungültig (`503 config_invalid`).
- Duplikate werden entfernt, leere Einträge ignoriert, Codes sind kleingeschrieben.
- Ist `REGIONS_ENABLED` leer, ist die Konfiguration ungültig.
- `WORKER_REGION` muss ein gültiger Katalogcode **und** in `REGIONS_ENABLED` enthalten sein,
  sonst `503 config_invalid`.

### 3.3 Auflösung der angefragten Region

Die Auflösung ist deterministisch, hat **drei** Stufen und keinen Standortbezug:

1. **Explizite Auswahl** `?region=<code>` (Query-Parameter, auch im Formular).
   Ist der Code unbekannt oder nicht aktiviert → `403 region_not_enabled`. Eine explizite
   Auswahl wird niemals stillschweigend ersetzt.
2. **Cookie** `myqr24_account_region` (`Path=/`, `SameSite=Lax`, `Max-Age=31536000`, kein Secret).
   Ungültige oder inzwischen deaktivierte Werte werden ignoriert (kein Fehler).
3. **`WORKER_REGION`** – die Region, für die dieses Deployment betrieben wird.

Ergebnis ist ein `RegionSelection` mit `code`, `source` (`query` | `cookie` | `worker`) und
`explicit` (Boolean). Die Quelle wird nur geloggt, nie ausgeliefert.

`WORKER_REGION` ist **Deployment-Konfiguration, keine Laufzeiteigenschaft:** ein Cloudflare Worker
läuft an vielen Standorten gleichzeitig. Gemeint ist die Region, der dieses Deployment zugeordnet
ist (z. B. `eu` für `account-eu.myqr24.com`, `us` für `account-us.myqr24.com`). Sie ist zugleich die
Vorauswahl im Regionsdialog (3.5).

### 3.4 Auflösung der Datenbank

```
binding = "DB_" + region.code.toUpperCase()
db      = env[binding]        // kein Fallback
```

- Jede Region hat **genau eine** Datenbank; es gibt **keinen** Fallback auf eine andere Region.
- Fehlt das Binding der gewählten Region → `503 region_unavailable` (fail-closed). Das ist ein
  Deployment-Fehler, kein Nutzerfehler: `REGIONS_ENABLED` darf die Region dann nicht nennen.
- Der effektive Bindungsname wird pro Request im Kontext abgelegt (`c.get("dbBinding")`) und in
  jede Logzeile aufgenommen.

Folge für den Betrieb: Jede im Dropdown angebotene Region braucht ihre eigene Datenbank. Für
`REGIONS_ENABLED = "eu,world"` sind das `account-db-eu-*` **und** `account-db-world-*`.

### 3.5 Regionsauswahl im Frontend (Dropdown mit Flagge und Region)

Die Auswahl ist ein serverseitig gerendertes `<select name="region">` innerhalb eines
`<form method="get">`. Es benötigt kein JavaScript.

Anforderungen:

- Das `<option>`-Label enthält **nur Text** (`Europa`, `Welt (übrige Regionen)`). In `<option>` ist
  kein Bild möglich; ein Emoji ist dort ebenfalls unbrauchbar, weil Windows keine Flaggen-Glyphen
  kennt und `🇪🇺` als „EU" anzeigt.
- Die Flagge steht deshalb **neben** der Auswahl als `<img>` mit eingebettetem PNG
  (`data:image/png;base64,…`), erzeugt von `src/ui/flags.ts`. Kein Icon-Font, kein externes CDN:
  die CSP erlaubt `img-src 'self' data:`, es gibt keinen Dritten und keinen zusätzlichen Request.
- Quelle der Bilder: `https://flagcdn.com/40x30/<code>.png` (gemeinfrei). Die Region „Welt" hat
  keinen ISO-3166-Code; dort wird `un.png` (Vereinte Nationen) verwendet.
- Die Flagge ist dekorativ: `alt=""`, `aria-hidden="true"`, die Bedeutung trägt immer der Text.
- Regionen werden in der Oberfläche **ausgeschrieben** (Label), nie als Code: Footer
  (`myQR24 · Region Welt (übrige Regionen)`), Meta-Listen, `/account` und der „Gesucht in"-Hinweis
  zeigen Flagge + Label.
- `<option value="eu" selected>` entspricht der aufgelösten Region; ohne Auswahl und ohne Cookie
  ist das **`WORKER_REGION`** (die Region, für die dieses Deployment läuft).
- Ein `label`-Element ist mit `for`/`id` verbunden; das Formular hat `action` auf den aktuellen Pfad.
- Absenden der Auswahl (`?region=xx`) setzt das Cookie `myqr24_account_region` in derselben
  Antwort (`Set-Cookie`), damit die Wahl auf allen Seiten gilt.
- Unter dem Dropdown steht der Hinweis „Wähle die Region deiner Registrierung" – ein Konto existiert
  immer nur in einer Region (3.7).
- Ist nur eine Region aktiviert, wird das Dropdown als statischer Text mit Flagge gerendert.
- Das Dropdown erscheint nur dort, wo die Region gewählt wird: `/`, `/login`, `/register`.
  Auf `/account` (angemeldet), `/verify` (Aktivierung) und Fehlerseiten erscheint es **nicht**;
  dort wird die Region nur angezeigt (Flagge + Label in Meta-Liste, Lead und Footer).
- Das Region-Cookie ist kein Authentisierungsmerkmal und enthält keine personenbezogenen Daten.
- Nach einem fehlgeschlagenen Login bleibt die Seite stehen, die gewählte Region ist im Dropdown
  gesetzt, und die E-Mail ist im Formular vorbelegt (Passwort nie). So ist der Regionswechsel ein
  einziger Klick (6.5).
- Das JSON-Feld `flag` in `GET /regions` (5.10) bleibt unverändert das Emoji; die Bildlösung gilt
  nur für die HTML-Oberfläche.

### 3.6 Fehlerverhalten

| Situation                                 | Antwort                                                       |
| ----------------------------------------- | ------------------------------------------------------------- |
| `?region=` unbekannt oder deaktiviert   | `403 region_not_enabled` (JSON) bzw. Fehlerseite (HTML)     |
| Cookie mit unbekanntem/deaktiviertem Code | ignoriert, nächste Stufe der Auflösung                      |
| Region ohne Binding                       | `503 region_unavailable` (Deployment-Fehler, kein Fallback) |

### 3.7 Heimatregion und eigenständige Identitäten

`accounts.region` speichert die Region, in der das Konto angelegt wurde (= Region der Datenbank,
nur Katalogcodes). Login und Verifikation suchen **ausschließlich** in der Datenbank der
aufgelösten Region; ein Konto ist immer genau einer Region zugeordnet.

Daraus folgt als ausdrückliche Eigenschaft:

- **Mehrfachregistrierung ist erlaubt.** Dieselbe E-Mail kann sich in mehreren Regionen registrieren.
- Es entstehen dabei **eigenständige Identitäten**: unterschiedliche `accounts.id`, eigener
  Passwort-Hash, eigener Verifikationsstatus, eigene Rollen, eigene Sperren und eigene Sitzungen.
- Es gibt **keine** Verknüpfung, keine Synchronisierung und keinen Hinweis auf die Existenz eines
  Kontos in einer anderen Region. Ein Login in der falschen Region schlägt fehl (5.6) und nennt die
  mögliche Ursache, ohne zu bestätigen, ob das Konto anderswo existiert.
- Ein Session-Token ist an die Region gebunden (`region`-Claim, 8.2). Ein Token aus `eu` wird in
  `us` nicht akzeptiert, weil die Signaturprüfung zwar gelingt, der Account-Lookup aber in der
  falschen Datenbank liefe – deshalb prüft `GET /session` gegen die Region des Tokens, nicht gegen
  die des Cookies.
- Änderungen (Rolle, Sperre, Verifikation) gelten je Region. Wer in zwei Regionen registriert ist,
  muss beide Konten getrennt pflegen.

### 3.8 Runbook: zusätzliche Region aktivieren

1. `npx wrangler d1 create account-db-eu-stg --jurisdiction=eu`.
2. `[[env.staging.d1_databases]] binding = "DB_EU"` einkommentieren, `database_id` einsetzen.
3. Schema anwenden: `npx wrangler d1 execute account-db-eu-stg --remote --file database/main.sql --env staging`.
4. `REGIONS_ENABLED` um `eu` erweitern (bzw. `us` für die USA) und deployen. Erst ab hier darf die
   Region im Dropdown erscheinen – vorher würde sie `503 region_unavailable` liefern.
5. `WORKER_REGION` prüfen: zeigt das Deployment auf `account-eu.myqr24.com`, gehört dort
   `WORKER_REGION = "eu"` hin; für die bisherige Instanz bleibt `eu` eine wählbare Region.
6. Kein Code-Deployment für die Regionallogik nötig – der Worker liest die Bindings zur Laufzeit.
7. Bestehende Konten werden **nicht** übernommen: Identitäten sind je Region eigenständig (3.7).

---

## 4. API-Pfad

> **Außensicht:** Maßgeblich für Konsumenten ist [`account-api-v1.md`](account-api-v1.md). Dieses
> Kapitel beschreibt die Innensicht (Normalisierung, Dispatch, Header), die der Vertrag nicht
> wiederholt.

### 4.1 Normalisierung von `API_BASE_PATH`

| Eingabe                                        | Ergebnis                            |
| ---------------------------------------------- | ----------------------------------- |
| `api/v1`                                     | `/api/v1`                         |
| `/api/v1/`                                   | `/api/v1`                         |
| `/api/v1`                                    | `/api/v1`                         |
| `` (leer), `/`, `//`                       | ungültig → `503 config_invalid` |
| `/api/v1?x=1`, `/api/../v1`, `/api/v1#a` | ungültig → `503 config_invalid` |

Regeln: führender `/` wird ergänzt, abschließende `/` werden entfernt, erlaubt sind nur
`A-Z a-z 0-9 . _ ~ - /`, verboten sind `?`, `#`, `..`, Leerraum und Steuerzeichen. Die Länge ist
auf 64 Zeichen begrenzt. Der Wert ist reine Konfiguration und wird nie aus einer Anfrage gelesen.

### 4.2 Dispatch

`src/index.ts` exportiert `fetch` und arbeitet in drei Schritten:

1. Konfiguration, Region und Datenbank auflösen (`src/config.ts`, `src/regions.ts`).
2. Beginnt der Pfad mit `API_BASE_PATH` **und** folgt ein `/` oder das Ende, wird das Präfix
   entfernt und die Anfrage an die **Hono**-API-App übergeben (`src/api/app.ts`).
3. Andernfalls wird sie an die **Hono**-UI-App übergeben (`src/ui/app.ts`).

Die API-App registriert ihre Routen ohne Präfix (`/register`, `/login`, …); der Präfix lebt
ausschließlich im Dispatch. Dadurch ist ein anderer `API_BASE_PATH` eine reine Konfigurationsfrage.
Beide Hono-Apps erhalten `Bindings` (`AccountEnv`) und `Variables` (Region, Datenbank,
Konfiguration, Session) typisiert.

### 4.3 Antwort-Header

Alle Antworten beider Apps tragen:

```
cache-control: no-store
x-content-type-options: nosniff
referrer-policy: no-referrer
x-frame-options: DENY
cross-origin-opener-policy: same-origin
```

HTML-Antworten zusätzlich eine CSP ohne Inline-Skripte:

```
content-security-policy: default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'
```

`style-src 'unsafe-inline'` ist zulässig, weil das gesamte CSS in einem `<style>`-Block der Seite
liegt und keine externen Ressourcen geladen werden. Es gibt kein `<script>`-Element im MVP.

### 4.4 Pfadübersicht

| Pfad                                                                     | Zuständig     | Beispiel             |
| ------------------------------------------------------------------------ | -------------- | -------------------- |
| `{API_BASE_PATH}/*`                                                    | API-App (JSON) | `/api/v1/login`    |
| `/`, `/login`, `/register`, `/verify`, `/account`, `/logout` | UI-App (HTML)  | `/login?region=eu` |
| alles andere                                                             | `404`        | `/foo`             |

---

## 5. JSON-API

> **Außensicht:** Maßgeblich für Konsumenten ist [`account-api-v1.md`](account-api-v1.md)
> (§ 6 Endpunkte, § 7 Fehlercodes, § 8 Idempotenz). Dieses Kapitel bleibt die vollständige
> Innensicht — inklusive Prüfreihenfolgen, Dummy-Hash und Regionssuche — und ist die Grundlage der
> Implementierung. Widersprechen sich beide, gilt der Vertrag; geändert wird zuerst dort.

### 5.1 Konventionen

- Transport: `application/json; charset=utf-8`. Anfragen mit Body müssen
  `content-type: application/json` senden, sonst `415 unsupported_content_type`.
- Maximale Body-Größe: 8 KiB; darüber `413 payload_too_large`.
- Erfolgsantworten sind flache JSON-Objekte ohne Hülle.
- Fehlerantworten haben immer die Form:

  ```json
  { "error": { "code": "invalid_credentials", "message": "E-Mail oder Passwort ist nicht korrekt." } }
  ```
- Meldungen sind deutsch, neutral und enthalten keine internen Details, keine IDs und keine
  Hinweise auf Existenz oder Nichtexistenz eines Kontos.
- Nur `POST` verändert Zustand. `GET`-Endpunkte sind seiteneffektfrei.
- Unbekannte Felder im Body werden ignoriert, unbekannte Routen liefern `404 not_found`,
  eine falsche Methode auf einer bekannten Route `405 method_not_allowed`.

### 5.2 Auth-Klassen

| Klasse            | Prüfung                                                                                 | Endpunkte                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Public**  | `Origin`/`Referer`-Allowlist + CSRF-Double-Submit + Rate-Limit                       | `POST /register`, `POST /verify-email`, `POST /resend-verification`, `POST /login` |
| **Session** | Session-Cookie **oder** `Authorization: Bearer <session-token>`                  | `POST /logout`, `GET /session`                                                         |
| **ApiKey**  | `X-API-Key` **oder** `Authorization: Bearer <api-key>`, konstantzeitverglichen | `GET /session/verify`                                                                    |
| **Server**  | ApiKey **oder** Public-Klasse (Origin-Allowlist)                                   | `POST /token` (Code-Tausch, 15.2)                                                        |
| **Offen**   | keine Authentisierung                                                                    | `GET /regions`, `GET /csrf`                                                            |

CSRF-Details: siehe 8.3. Ein API-Key wird **nie** von Browser-Endpunkten verlangt und **nie** an
den Browser ausgeliefert. Für Server-zu-Server-Aufrufe entfallen Origin- und CSRF-Prüfung.
Origin-lose Clients ohne jeden Browser-Kontext sind nur bei
`CLIENT_TRANSPORT_POLICY = "browser-and-native"` zugelassen (Muster C, 15.4).

### 5.3 `POST /register`

Body: `{ "email": "anna@example.com", "region": "eu", "redirect_uri": "…", "state": "…" }`

- **Kein Passwort.** Das Passwort wird erst beim Einlösen des Aktivierungslink gesetzt (5.4).
- **Kein Konto-Datensatz.** Der Aufruf legt ausschließlich eine Zeile in
  `account_registrations` an (E-Mail, Region, `SHA-256(token)`); `accounts` bleibt unberührt.
  Damit existiert kein Konto und kein Passwort-Hash, bevor die Adresse bestätigt ist.
- `region` ist optional; ohne Angabe gilt die aufgelöste Region (3.3) – im Regelfall
  `WORKER_REGION`, also die Region des Workers. Es findet **keine** Kontoprüfung statt; es gibt
  beim Anlegen nichts nachzuschlagen. Bei expliziter Angabe gelten die Regeln aus 3.3
  (deaktiviert → `403 region_not_enabled`).
- `redirect_uri` und `state` sind optional. Sind sie gesetzt, werden sie gegen `APP_REDIRECT_URIS`
  geprüft (6.4) und in den Aktivierungslink aufgenommen, damit die App nach der Bestätigung
  angemeldet zurückerhält (9.3).
- E-Mail wird getrimmt und kleingeschrieben; Länge 3 … 254, genau ein `@`, Domain mit Punkt,
  keine Leerzeichen, nur ASCII nach der Normalisierung. Sonst `400 invalid_email`.
- Rate-Limit je IP-Hash (`register`), Überschreitung → `429 rate_limited`.

Ablauf: offene Registrierung für `region = <aufgelöst>` anlegen bzw. den Token einer
bestehenden rotieren (`UNIQUE(email)`), Aktivierungslink erzeugen, Mail senden. Existiert für die
Adresse bereits ein **Konto**, wird kein neuer Token erzeugt; stattdessen wird eine
„Konto existiert bereits“-Mail gesendet.

Antwort in **allen** Fällen:

```
202 Accepted
{ "status": "pending_verification", "region": "eu" }
```

Fehler: `400 invalid_email`, `400 invalid_redirect_uri`, `403 region_not_enabled`,
`413 payload_too_large`, `415 unsupported_content_type`, `429 rate_limited`,
`503 mail_unavailable` (nur wenn `MAIL_DELIVERY = "smtp"` und der Versand hart fehlschlägt –
die Registrierung bleibt bestehen und kann per `resend-verification` erneut angestoßen werden).

### 5.4 `POST /verify-email`

Body: `{ "token": "<43 Zeichen, base64url>", "password": "…", "region": "eu" }`

- Der Klartext-Token wird nie gespeichert; verglichen wird `SHA-256(token)` gegen
  `account_registrations.token_hash`.
- Gültig, wenn eine offene Registrierung mit `used_at IS NULL` und `expires_at > now` existiert.
- Passwort: Länge ≥ `PASSWORD_MIN_LENGTH` und ≤ 200 Zeichen, sonst `400 weak_password`.
  Die Wiederholung (`password_confirm`) prüft die Oberfläche (6.2); die API erwartet ein Passwort.
- Erfolg in dieser Reihenfolge: Konto mit `status = 'active'`, `email_verified_at = now`,
  PBKDF2-Hash anlegen; danach `used_at = now` auf der Registrierung. Erst jetzt ist eine
  Anmeldung möglich.
- Existiert für die Adresse inzwischen ein Konto (parallele Registrierung), wird nichts
  überschrieben: `409 account_exists`.

Antwort:

```
200 OK
{ "status": "verified", "email": "anna@example.com", "region": "eu" }
```

Fehler: `400 token_invalid`, `400 token_expired`, `400 token_used`, `400 weak_password`,
`409 account_exists`, `429 rate_limited`.

### 5.5 `POST /resend-verification`

Body: `{ "email": "anna@example.com", "region": "eu" }`

Antwort immer `202 Accepted` mit `{ "status": "pending_verification" }`, unabhängig davon, ob eine
offene Registrierung existiert oder bereits ein Konto. Existiert eine offene Registrierung, wird
ihr Token ersetzt (`token_hash`, `expires_at`, `created_at`), sodass immer nur der zuletzt
versendete Link gilt. Rate-Limit: ein Versand je E-Mail-Adresse und
`REQUEST_THROTTLE_WINDOW_SECONDS`.

### 5.6 `POST /login`

Body: `{ "email": "anna@example.com", "password": "…", "region": "eu" }`

Prüfreihenfolge:

1. Rate-Limit (IP-Hash `login`) → `429 rate_limited`.
2. Konto **ausschließlich** in der Datenbank der aufgelösten Region suchen. Kein regionsübergreifender
   Lookup, kein Fallback.
3. Bei unbekannter E-Mail: Dummy-PBKDF2 mit dem mitgelieferten Passwort rechnen und
   `401 invalid_credentials` mit `region` und `hint = "check_region"` liefern (Timing-Angleich).
4. `locked_until > now` → `429 account_locked` mit `retryAfterSeconds`.
5. Hash vergleichen; bei Fehler `failed_login_count` erhöhen (bei Erreichen von
   `LOGIN_MAX_FAILED_ATTEMPTS` zusätzlich `locked_until = now + LOGIN_LOCK_SECONDS`),
   Antwort `401 invalid_credentials` mit `region` und `hint = "check_region"`.
6. `status <> 'active'` (etwa `disabled` oder eine manuell gesetzte Sperre) → `401 invalid_credentials`
   ohne Zählererhöhung. Ein „noch nicht verifiziert“ gibt es nicht mehr: Konten entstehen erst
   mit der Aktivierung (5.4).
7. Erfolg: Zähler zurücksetzen, `last_login_at` setzen, Session-Token signieren,
   Session-Cookie und CSRF-Cookie setzen.

**Fehlerdarstellung bei falscher Region.** Schritte 3 und 5 liefern bewusst **denselben** Fehler,
egal ob die E-Mail existiert oder das Passwort falsch ist – aber mit einem Regionshinweis:

```json
{
  "error": {
    "code": "invalid_credentials",
    "message": "Anmeldung nicht möglich. Prüfe E-Mail und Passwort – oder ob du die richtige Region gewählt hast.",
    "region": "eu",
    "hint": "check_region",
    "retryWithRegion": ["world"]
  }
}
```

- `region` nennt die tatsächlich durchsuchte Region, `retryWithRegion` die **übrigen** aktivierten
  Regionen (reine Anzeigehilfe, keine Aussage über Konten). Sind keine weiteren Regionen aktiviert,
  ist das Feld leer.
- Der Hinweis ist **kein** Existenznachweis: er erscheint auch dann, wenn die E-Mail in keiner
  Region registriert ist.
- Die HTML-UI rendert dazu eine Fehlerbox mit Regionswechsel direkt im Loginformular (6.5).
- Es gibt **keinen** automatischen Zweitversuch in einer anderen Region. Der Nutzer entscheidet.

Antwort:

```
200 OK
{
  "status": "authenticated",
  "token": "v1.<payload>.<signatur>",
  "expiresAt": "2026-12-10T21:15:00Z",
  "region": "eu",
  "user": { "id": "…", "email": "anna@example.com", "region": "eu", "roles": [], "emailVerifiedAt": "2026-12-10T08:00:00Z" }
}
```

`status` und `csrf_token` folgen der Feldbenennung der bestehenden Control-Plane-Auth-API
(`apps/tag-control-plane`, `routes/api.php` → `v1/auth/*`), damit ein Frontend nur die Basis-URL
tauschen muss.

`Set-Cookie`: `SESSION_COOKIE_NAME=<token>; HttpOnly; Path=/; SameSite=<SESSION_COOKIE_SAME_SITE>[; Secure]`
sowie `CSRF_COOKIE_NAME=<csrf>; Path=/; SameSite=<SESSION_COOKIE_SAME_SITE>[; Secure]`
(nicht `HttpOnly`, siehe 8.3).

Fehler: `401 invalid_credentials`, `403 region_not_enabled`,
`429 account_locked`, `429 rate_limited`, `503 config_invalid` (kein Signing-Secret).

### 5.7 `POST /logout`

Löscht Session- und CSRF-Cookie (`Max-Age=0`) und antwortet `200` mit `{ "status": "logged_out" }`,
auch ohne gültige Session. Ein Body wird nicht benötigt.

### 5.8 `GET /session`

Liest das Session-Token aus dem Cookie oder `Authorization: Bearer`, prüft Signatur und Ablauf
**ohne D1** und lädt anschließend den Nutzer aus der Datenbank der Token-Region.

```
200 OK
{ "authenticated": true,
  "user": { "id": "…", "email": "…", "region": "eu", "roles": [], "emailVerifiedAt": "…", "status": "active" },
  "expiresAt": "2026-12-10T21:15:00Z" }
```

Fehler: `401 unauthorized` (kein, ungültiges oder abgelaufenes Token), `401 unauthorized` auch bei
`status != 'active'`, `503 region_unavailable`.

### 5.9 `GET /session/verify` (API-Key)

Prüft ein übergebenes Token **ohne D1** und liefert die Claims. Gedacht für andere Worker.

```
GET {API_BASE_PATH}/session/verify?token=<session-token>
X-API-Key: <FRONTEND_API_KEY>

200 OK
{ "valid": true, "claims": { "sub": "…", "email": "…", "region": "eu", "roles": [], "iat": 1765…, "exp": 1765…, "jti": "…" } }
```

Ungültiges Token: `200 OK` mit
`{ "valid": false, "reason": "expired" | "bad_signature" | "malformed" | "wrong_version" }` –
kein Fehlerstatus, damit Aufrufer zwischen „Token ungültig“ und „API-Key falsch“ unterscheiden
können. Fehlt der API-Key oder passt er nicht → `401 unauthorized`; ist keiner konfiguriert →
`503 api_key_disabled`.

### 5.10 `GET /regions`

Liefert den Katalog für externe Frontends; ohne Authentisierung, ohne Personenbezug.

```
200 OK
{ "workerRegion": "eu",
  "regions": [
    { "code": "eu", "label": "Europa", "flag": "🇪🇺", "enabled": true, "dbAvailable": true, "isWorkerRegion": true },
    { "code": "world", "label": "Welt (übrige Regionen)", "flag": "🌍", "enabled": true, "dbAvailable": true, "isWorkerRegion": false }
  ] }
```

`dbAvailable` zeigt, ob das D1-Binding der Region existiert. `workerRegion` ist die Vorauswahl im
Dropdown; `isWorkerRegion` markiert denselben Eintrag in der Liste.

### 5.11 `GET /csrf` (CSRF-Bootstrap für Muster A)

Setzt das CSRF-Cookie und gibt den Wert im Body zurück, damit ein JSON-Frontend ohne HTML-Seite
(zum Beispiel eine SPA) die Double-Submit-Prüfung erfüllen kann. Der Endpunkt ist ohne
Authentisierung erreichbar und verändert keinen fachlichen Zustand.

```
200 OK
Set-Cookie: CSRF_COOKIE_NAME=<32 Byte base64url>; Path=/; SameSite=<SESSION_COOKIE_SAME_SITE>[; Secure]

{ "csrf_token": "…" }
```

- Der Feldname `csrf_token` entspricht der bestehenden Control-Plane-Auth-API.
- Für Origins aus `CORS_ALLOWED_ORIGINS` wird `Access-Control-Allow-Credentials: true` gesetzt.
- Ein vorhandener Wert wird wiederverwendet, solange das Cookie gültig ist; sonst wird ein neuer
  Wert gesetzt.
- `no-store`, kein Rate-Limit.

### 5.12 `POST /token` (Code-Tausch, Muster B)

Tauscht den Einmal-Code aus der Rückleitung gegen ein Session-Token. Der Aufruf erfolgt
serverseitig durch die Zielanwendung.

```
POST {API_BASE_PATH}/token
X-API-Key: <FRONTEND_API_KEY>

{ "code": "<43 Zeichen base64url>", "redirect_uri": "https://app.myqr24.com/auth/callback" }

200 OK
{ "status": "authenticated",
  "token": "v1.<payload>.<signatur>",
  "expiresAt": "2026-12-10T21:15:00Z",
  "region": "eu",
  "user": { "id": "…", "email": "…", "region": "eu", "roles": [], "emailVerifiedAt": "…" } }
```

Prüfreihenfolge:

1. Auth-Klasse **Server** (ApiKey, sonst Public-Klasse mit Origin-Allowlist).
2. `redirect_uri` muss exakt dem bei der Ausstellung gespeicherten Wert entsprechen, sonst
   `400 invalid_redirect_uri`.
3. `SHA-256(code)` gegen `account_auth_codes.code_hash` (konstantzeitig), sonst `400 code_invalid`.
4. `used_at IS NOT NULL` → `400 code_used`; `expires_at <= now` → `400 code_expired`.
5. Gültig: `used_at = now` setzen, Session-Token für den Konto-Region-Code signieren und
   zurückgeben. Der Code ist damit verbraucht.

Fehler: `400 code_invalid`, `400 code_expired`, `400 code_used`, `400 invalid_redirect_uri`,
`401 unauthorized`, `503 api_key_disabled`, `503 config_invalid`.

### 5.13 Fehlercodes

| Code                           | HTTP | Bedeutung                                                                    |
| ------------------------------ | ---- | ---------------------------------------------------------------------------- |
| `invalid_request`            | 400  | Body fehlt, ist kein JSON oder hat falsche Typen                             |
| `invalid_email`              | 400  | E-Mail nicht verwertbar                                                      |
| `weak_password`              | 400  | Passwort zu kurz oder zu lang                                                |
| `token_invalid`              | 400  | Aktivierungslink unbekannt oder bereits ersetzt                              |
| `token_expired`              | 400  | Aktivierungslink abgelaufen                                                  |
| `token_used`                 | 400  | Aktivierungslink bereits eingelöst                                          |
| `invalid_redirect_uri`       | 400  | `redirect_uri` fehlt, ist nicht registriert oder weicht ab                 |
| `code_invalid`               | 400  | Einmal-Code unbekannt                                                        |
| `code_expired`               | 400  | Einmal-Code abgelaufen (`AUTH_CODE_TTL_SECONDS`)                           |
| `code_used`                  | 400  | Einmal-Code bereits getauscht                                                |
| `unauthorized`               | 401  | fehlende/ungültige Session oder API-Key                                     |
| `invalid_credentials`        | 401  | Login fehlgeschlagen (neutral, mit `region` und `hint = "check_region"`) |
| `region_not_enabled`         | 403  | Region nicht im Katalog oder deaktiviert                                     |
| `origin_forbidden`           | 403  | Origin/Referer nicht in der Allowlist                                        |
| `csrf_invalid`               | 403  | CSRF-Token fehlt oder passt nicht                                            |
| `client_transport_forbidden` | 403  | origin-loser Client bei `CLIENT_TRANSPORT_POLICY = "browser-only"`         |
| `not_found`                  | 404  | unbekannte Route                                                             |
| `method_not_allowed`         | 405  | Methode auf bekannter Route nicht erlaubt                                    |
| `account_exists`             | 409  | Aktivierung trifft auf ein bereits bestehendes Konto                        |
| `payload_too_large`          | 413  | Body > 8 KiB                                                                 |
| `unsupported_content_type`   | 415  | kein `application/json`                                                    |
| `rate_limited`               | 429  | Anfrage-Limit überschritten                                                 |
| `account_locked`             | 429  | Konto temporär gesperrt                                                     |
| `internal_error`             | 500  | unerwarteter Fehler (Details nur im Log)                                     |
| `config_invalid`             | 503  | Konfiguration oder Secret ungültig                                          |
| `mail_unavailable`           | 503  | SMTP-Versand fehlgeschlagen                                                  |
| `region_unavailable`         | 503  | keine Datenbank für die gewählte Region (kein Fallback)                    |
| `api_key_disabled`           | 503  | `FRONTEND_API_KEY` nicht konfiguriert                                      |

### 5.14 Rate-Limits

Gespeichert in `auth_request_throttles` (`throttle_key`, `window_start`, `request_count`), damit keine
zusätzliche Infrastruktur nötig ist. Der Schlüssel ist
`"<action>:<SHA-256(ip + ':' + UTC-Tag)>"`; die rohe IP wird nie gespeichert und der Tagesbezug
verhindert Langzeitprofile. Aktionen: `register`, `login`, `verify`, `resend`.

Überschreitung liefert `429 rate_limited` mit `Retry-After` (Sekunden bis Fensterende).

---

## 6. HTML-Oberfläche

### 6.1 Routen

| Route              | Inhalt                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /`          | Startseite: Erklärung, Links zu Login/Registrierung, Regionsauswahl                                                                                         |
| `GET /login`     | Loginformular (E-Mail, Passwort, Regionsauswahl, CSRF); optional `redirect_uri` und `state` (6.4)                                                        |
| `POST /login`    | Erfolg → `303` auf `/account`; mit `redirect_uri` → `303 {redirect_uri}?code=…&state=…` (6.4); Fehler → Seite mit Meldung                       |
| `GET /register`  | Formular **nur mit E-Mail**; die Region wird aus `WORKER_REGION` angezeigt, nicht abgefragt (optional `redirect_uri`/`state`, 6.4) |
| `POST /register` | Erfolg → `303` auf `/verify?pending=1`; `redirect_uri`/`state` wandern in den Mail-Link; es entsteht noch **kein** Konto |
| `GET /verify`    | ohne `token`: Hinweis „Postfach prüfen“ + Formular für einen neuen Link; mit gültigem `token`: Formular **Passwort + Passwort bestätigen** (optional `redirect_uri`/`state`, 6.4); mit ungültigem `token`: Meldung + Formular für einen neuen Link |
| `POST /verify`   | löst den Token ein **und legt das Konto an**; Erfolg → `303` auf `/login?activated=1`, mit `redirect_uri` → `303 {redirect_uri}?code=…&state=…` |
| `GET /account`   | geschützte Seite: E-Mail, Region (ausgeschrieben + Flagge), Status, Verifikationsstand, Logout-Formular; **ohne** Regionsauswahl |
| `POST /logout`   | löscht Cookies, `303` auf `/`                                                                                                                           |

HTML-Formulare nutzen `POST` mit `application/x-www-form-urlencoded`; die JSON-API bleibt davon
unberührt. Ein `303`-Redirect nach erfolgreichem POST verhindert doppelte Absendung.

### 6.2 Formular- und Sicherheitsregeln

- Jedes Formular enthält `<input type="hidden" name="_csrf" value="…">` aus dem CSRF-Cookie.
- Serverseitig wird die Herkunft **und** das CSRF-Token geprüft (Abschnitt 8.3). `Sec-Fetch-Site`
  = `same-origin` genügt als Herkunftsnachweis; `Origin`/`Referer` dürfen dann fehlen.
- Ein Body, der kein Formular ist (`application/json`, fehlender Content-Type), ergibt `415`
  als HTML-Fehlerseite – kein `500`.
- Auf `/verify` werden **Passwort** und **Passwort bestätigen** verglichen, bevor die API
  aufgerufen wird; Abweichung → Meldung „Die beiden Passwörter stimmen nicht überein.“,
  der Token bleibt dabei unverbraucht.
- Fehlermeldungen werden serverseitig gerendert. Die E-Mail darf im eigenen Formular als `value`
  vorbelegt werden (HTML-escaped), damit der Nutzer nach einem Regionswechsel nicht neu tippen muss;
  **Passwörter** werden nie reflektiert.
- Der Zusatz „Gesucht in: <Region>" erscheint **nur** in der Login-Fehlermeldung (6.5). Auf
  Registrierungs-, Aktivierungs- und Fehlerseiten gibt es keine Suche, dort wäre er irreführend.
- **Kopfzeile:** abgemeldet „Anmelden" und „Registrieren"; mit gültigem Session-Cookie stattdessen
  die E-Mail-Adresse als Link auf `/account` — „Anmelden"/„Registrieren" verschwinden dann auch auf
  der Startseite. Die Prüfung dafür ist eine reine Signaturprüfung des Session-Cookies ohne
  D1-Zugriff; `/account` selbst prüft weiterhin strikt gegen die Datenbank.
- **Bereits angemeldet:** `GET /login` ohne `redirect_uri` leitet mit `303` auf `/account` um, statt
  ein Loginformular zu zeigen. Mit `redirect_uri` (Muster B) bleibt das Formular stehen — ohne
  Zustimmung des Nutzers wird kein Einmal-Code ausgestellt.
- Alle Ausgaben werden HTML-escaped (`&`, `<`, `>`, `"`, `'`).
- Kein `<script>`-Element, kein externes CSS, kein externes Font, kein externes Bild; ein
  `<style>`-Block pro Seite. Flaggen sind eingebettete PNG-Data-URIs (`img-src 'self' data:`).
- Seiten sind `no-store`; nach dem Logout ist `/account` sofort wieder gesperrt.
- Barrierefreiheit: `<label for>`, `aria-live="polite"` für Statusmeldungen, sichtbarer Fokus,
  `lang="de"`.

### 6.3 Regionsauswahl

Siehe 3.5. Die Flagge steht als eingebettetes PNG **neben** dem `select` — in `<option>` ist nur
Text möglich. Das `select` liegt in einem eigenen `GET`-Formular (`<form method="get">`), das nur das
Feld `region` enthält, damit die Auswahl sofort und ohne JavaScript wirkt. Die gewählte Region wird
in allen folgenden Formularen als Hidden-Feld `region` mitgesendet, damit sie auch ohne Cookie
gilt.

### 6.4 Rückleitung in die aufrufende App (Muster B)

`GET /login` akzeptiert vier optionale Parameter:

| Parameter        | Regel                                                                                                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `redirect_uri` | muss **exakt** (Zeichen für Zeichen, inklusive Schema und abschließendem Pfad) in `APP_REDIRECT_URIS` stehen. Kein Präfix-, Suffix- oder Wildcard-Vergleich. Unbekannt → `400 invalid_redirect_uri` als HTML-Fehlerseite |
| `state`        | opak, 1 … 128 Zeichen aus `[A-Za-z0-9._~-]`; wird unverändert zurückgegeben. Die Prüfung des Werts ist Aufgabe der aufrufenden App                                                                                               |
| `code_challenge` | PKCE (RFC 7636), base64url(SHA-256(verifier)), 43 … 128 Zeichen. Wird als Hidden-Feld durch alle Formulare getragen und mit dem Code gespeichert |
| `code_challenge_method` | nur `S256`; jeder andere Wert führt dazu, dass die Challenge ignoriert wird (der Client braucht dann einen API-Key)                                                                                                  |

Regeln:

- Alle Werte werden in allen Formularen als Hidden-Felder mitgeführt (also auch über die
  Regionsauswahl und über `/register` → `/verify` hinweg).
- **Jeder GET-Navigationsschritt trägt sie weiter:** das Regionsformular (`Wechseln`) und die
  Links `Anmelden`/`Registrieren`/`Zur Anmeldung` übernehmen `redirect_uri`, `state`,
  `code_challenge` und `code_challenge_method` als Query-Parameter. `_csrf` gehört **nicht** in
  eine URL und wird dort weggelassen. Ohne diese Weitergabe ginge das Rücksprungziel bei einem
  Regionswechsel verloren und der Login endete auf `/account`.
- Ohne `redirect_uri` bleibt das Verhalten unverändert: Erfolg führt auf `/account`.
- Mit `redirect_uri` erzeugt `POST /login` einen Einmal-Code (32 Byte Zufall, base64url, nur als
  `SHA-256`-Hash in `account_auth_codes` gespeichert, `AUTH_CODE_TTL_SECONDS` gültig, an `redirect_uri`
  gebunden) und antwortet mit
  `303 {redirect_uri}?code=<code>&state=<state>`.
- **Das Session-Token erscheint nie in einer URL** – nur der kurzlebige, einmalige Code.
- Ist `APP_REDIRECT_URIS` leer, ist Muster B deaktiviert; `redirect_uri` wird dann immer abgelehnt.
- Der Code wird beim Tausch (`POST /token`, 5.12) verbraucht, auch wenn die Antwort die App nicht
  erreicht.
- Derselbe Mechanismus gilt für die Aktivierung: `GET /verify?token=…&redirect_uri=…&state=…`
  trägt beide Werte als Hidden-Felder in das Formular, und `POST /verify` stellt nach erfolgreicher
  Verifikation ebenfalls einen Einmal-Code aus (`303 {redirect_uri}?code=…&state=…`). Der Nutzer
  landet damit direkt angemeldet in der App; das Schema braucht dafür keine zusätzliche Spalte,
  weil `redirect_uri` und `state` mit dem Formular mitgeführt werden.

**PKCE für öffentliche Clients (verbindlich für Browser-Anwendungen).** Eine statische Seite
oder SPA hat kein Secret und darf keinen API-Key erhalten. Sie schickt `code_challenge`
(S256) mit und tauscht den Code auf `POST /token` **nur** mit `code_verifier`; der Dienst
vergleicht `base64url(SHA-256(verifier))` konstantzeitig gegen die gespeicherte Challenge
(`account_pkce_challenges`). Fehlt der Verifier oder passt er nicht, antwortet der Dienst
`400 invalid_grant`; der Code bleibt dabei unverbraucht. Nach erfolgreichem Tausch wird die
Challenge gelöscht.

**`/account` ist nicht der Zielschirm von Muster B.** Wer sich aus einer anderen Anwendung heraus
anmeldet, wird unmittelbar in diese App zurückgeleitet; die Kontodarstellung auf der
Account-Domain ist für den **direkten** Login gedacht. Die eigentliche Kontoverwaltung gehört
später in die aufrufende App (typisches Account-Menü oben rechts bzw. unten links), das die
Sitzung über `GET /session` prüft. Ein Aufruf von `GET /account` mit vorhandener Sitzung bleibt
technisch möglich, wird aber nicht beworben und ist kein Teil des Muster-B-Flusses.

### 6.5 Login-Fehlermeldung und Regionswechsel

Der häufigste Fehlbedienungsfall ist die falsche Region. Die Seite muss das erkennen und den Wechsel
in einem Schritt erlauben.

Aufbau der Fehlerseite (`POST /login`, kein Erfolg):

1. **Fehlerbox** direkt über dem Formular, `role="alert"`, Text wie in 5.6:
   „Anmeldung nicht möglich. Prüfe E-Mail und Passwort – oder ob du die richtige Region gewählt
   hast.“ Darunter die durchsuchte Region mit Flaggen-PNG und ausgeschriebenem Namen, z. B.
   „Gesucht in: [Flagge] Europa“ (3.5).
2. **Regionsauswahl bleibt im Formular** und ist auf die durchsuchte Region gesetzt. Der Wechsel
   erfolgt über das `GET`-Formular (3.5) oder direkt über die Select-Box im Loginformular; beides
   führt zum selben Formular zurück.
3. **E-Mail bleibt vorbelegt**, das Passwortfeld ist leer und fokussiert
   (`autofocus`), damit der Zweitversuch ein Tastendruck ist.
4. **Hinweiszeile**: „Noch keine Anmeldung in dieser Region? Konto in einer anderen Region
   registriert oder neu registrieren“ mit Links auf `/register` (Region bleibt erhalten).
5. Die Seite ist `no-store`; es findet **kein** automatischer Zweitversuch in einer anderen Region
   statt (5.6).

Für Muster A (JSON) liefert denselben Sachverhalt der Fehlerkörper mit `region`,
`hint = "check_region"` und `retryWithRegion`; die SPA rendert daraus denselben Hinweis.

Bewusste Grenze: Der Hinweis ist kein Existenznachweis. Er wird für unbekannte E-Mail und falsches
Passwort **identisch** ausgegeben (8.6).

---

## 7. D1-Datenmodell

### 7.1 Kanonisches Schema (`database/main.sql`)

`database/main.sql` ist die **einzige** Schemaquelle und wird direkt auf die Datenbank angewendet.
Es ist idempotent (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`), sodass ein erneutes
Anwenden keine Daten verliert. Migrationen werden erst eingeführt, wenn eine Änderung nicht
idempotent ausdrückbar ist (z. B. `NOT NULL` nachrüsten, Tabellenumbau). Bis dahin gilt: `main.sql`
ändern, Datei anwenden, fertig.

```sql
-- Canonical D1 schema of the myQR24 Account-App (single source of truth).
-- Idempotent: applied with `wrangler d1 execute --file database/main.sql`.
-- Migrations are introduced only when a change cannot be expressed idempotently.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id                 TEXT PRIMARY KEY,
  email              TEXT NOT NULL UNIQUE,
  region             TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  status             TEXT NOT NULL CHECK (status IN ('unverified', 'active', 'locked', 'disabled')),
  password_hash      TEXT NOT NULL,
  password_salt      TEXT NOT NULL,
  email_verified_at  TEXT NULL,
  failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until       TEXT NULL,
  last_login_at      TEXT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS accounts_status_idx ON accounts(status);
CREATE INDEX IF NOT EXISTS accounts_region_idx ON accounts(region);

-- Offene Registrierungen (5.3): Der Konto-Datensatz entsteht erst mit der
-- Aktivierung; bis dahin nur Adresse, Region und Token-Hash.
CREATE TABLE IF NOT EXISTS account_registrations (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  region     TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at    TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS account_registrations_token_idx
  ON account_registrations(token_hash, used_at);

-- Abloesung der frueheren E-Mail-Verifikation an einem bereits angelegten Konto.
DROP TABLE IF EXISTS account_email_verifications;

-- Rollen werden im Session-Token als `roles` mitgeführt (Abschnitt 8.2).
-- Bewusst ohne feste Werteliste im CHECK, damit neue Rollen keine Migration brauchen.
CREATE TABLE IF NOT EXISTS account_roles (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role <> '' AND length(role) <= 32),
  granted_at TEXT NOT NULL,
  granted_by TEXT NULL,
  PRIMARY KEY (account_id, role)
);

-- Einmal-Codes für den Rücksprung in eine aufrufende App (Muster B, Abschnitt 15.2).
CREATE TABLE IF NOT EXISTS account_auth_codes (
  code_hash    TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  region       TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  redirect_uri TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  used_at      TEXT NULL,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS account_auth_codes_account_idx
  ON account_auth_codes(account_id, used_at);

-- Vorbereitung für externe Identitätsanbieter (Abschnitt 16). Im MVP ungenutzt.
CREATE TABLE IF NOT EXISTS account_identities (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider   TEXT NOT NULL CHECK (provider IN ('google')),
  subject    TEXT NOT NULL,
  email      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (provider, subject)
);

CREATE INDEX IF NOT EXISTS account_identities_account_idx
  ON account_identities(account_id);

CREATE TABLE IF NOT EXISTS auth_request_throttles (
  throttle_key  TEXT PRIMARY KEY,
  window_start  TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  updated_at    TEXT NOT NULL
);
```

### 7.2 Spalten- und Constraint-Regeln

| Tabelle.Spalte                              | Regel                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `accounts.id`                             | UUIDv4, serverseitig erzeugt, nie aus Nutzereingaben                                                         |
| `accounts.email`                          | normalisiert (getrimmt, kleingeschrieben), `UNIQUE` **je Datenbank**                                 |
| `accounts.region`                         | Heimatregion, nur Katalogcodes                                                                               |
| `accounts.status`                         | entsteht als `active` (Aktivierung, 5.4); `locked`/`disabled` nur durch Betrieb |
| `accounts.password_hash`                  | `pbkdf2-sha256$<iterationen>$<digest-base64url>`, immer gesetzt (kein Konto ohne Passwort) |
| `accounts.password_salt`                  | 16 Byte Zufall, base64url                                                                                    |
| `accounts.failed_login_count`             | wird bei Erfolg auf `0` zurückgesetzt                                                                     |
| `account_roles.role`                      | freier Bezeichner (1 … 32 Zeichen), keine feste Werteliste im Schema                                        |
| `account_roles.(account_id, role)`        | `PRIMARY KEY`, `ON DELETE CASCADE`; Rollen werden im Token mitgeführt                                   |
| `account_registrations.email`             | normalisiert, `UNIQUE` **je Datenbank**: genau eine offene Registrierung pro Adresse |
| `account_registrations.token_hash`        | `SHA-256(token)` als Hex, `UNIQUE`, Klartext nie gespeichert                       |
| `account_registrations.expires_at`        | ISO-8601 UTC, `created_at + VERIFY_TOKEN_TTL_SECONDS`                             |
| `account_registrations.used_at`           | gesetzt = Link eingelöst oder ersetzt; ein erneutes Senden rotiert den Token       |
| `auth_request_throttles.throttle_key`     | `"<action>:<ip-hash>"`, Fenster wird beim ersten Treffer gesetzt                                           |
| `account_auth_codes.code_hash`            | `SHA-256(code)` als Hex, Klartext nie gespeichert, Einmalnutzung über `used_at`                         |
| `account_auth_codes.redirect_uri`         | exakter Wert aus `APP_REDIRECT_URIS`; der Tausch prüft Identität                                         |
| `account_identities.provider`/`subject` | `UNIQUE(provider, subject)`; `subject` ist die stabile Provider-ID (`sub`), **nicht** die E-Mail |
| `account_identities.email`                | Kopie der Provider-E-Mail zum Zeitpunkt der Verknüpfung, nur informativ                                     |

Zeitstempel sind ISO-8601 in UTC mit `Z` (`new Date().toISOString()`), damit Textvergleiche
lexikografisch der Zeit entsprechen.

### 7.3 Schema anwenden

```sh
npx wrangler d1 execute account-db-eu --local --file database/main.sql --env local
npx wrangler d1 execute account-db-world --local --file database/main.sql --env local
npx wrangler d1 execute account-db-eu-stg --remote --file database/main.sql --env staging
npx wrangler d1 execute account-db-world-stg --remote --file database/main.sql --env staging
```

- `main.sql` wird bei jeder Umstellung vollständig angewendet; wegen `IF NOT EXISTS` ist das
  wiederholbar und verlustfrei.
- Jede Datenbank (Welt, EU, US) erhält dieselbe Datei.
- Ein Versionsstand wird **nicht** geführt: der Inhalt von `main.sql` in Git ist der Stand.
- Migrationen (`database/migrations/`) kommen erst, wenn eine Änderung nicht idempotent ausdrückbar
  ist; ab dann gilt: `main.sql` bleibt die Wahrheit, die Migration überführt bestehende Daten.
- Prüfung nach dem Anwenden: `npx wrangler d1 execute account-db-world-stg --remote --command "PRAGMA foreign_key_check"` muss leer bleiben.

### 7.4 Aufbewahrung und Datensparsamkeit

| Daten                           | Aufbewahrung                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `accounts`                    | bis zur Kontolöschung (MVP: keine Löschfunktion, Betrieb entscheidet)      |
| `account_roles`               | mit dem Konto (`ON DELETE CASCADE`)                                        |
| `account_registrations` | offene Registrierungen; eingelöste/abgelaufene Zeilen dürfen nach 30 Tagen entfernt werden |
| `auth_request_throttles`      | Fenster älter als 24 h werden entfernt                                      |
| `account_auth_codes`          | abgelaufene/genutzte Codes werden nach 24 h entfernt                         |
| `account_identities`          | nur Providerverschlüsselung, keine Provider-Tokens; Löschung mit dem Konto |
| IP-Adressen                     | nie gespeichert, nur Tages-Hash für Limits                                  |
| Session-Tokens                  | nur im Cookie/Body, nie in D1                                                |

---

## 8. Sicherheit

### 8.1 Passwort-Hashing

- PBKDF2-HMAC-SHA-256 über Web Crypto, 100 000 Iterationen, 16-Byte-Salt, 256-Bit-Digest.
  Die Iterationszahl richtet sich nach dem CPU-Budget eines Workers und entspricht der
  Kalibrierung von `apps/tag-app/workers/pin-hash.ts`.
- Format: `password_hash = "pbkdf2-sha256$<iterationen>$<digest-base64url>"`, Salt separat in
  `password_salt`. Die Iterationszahl steht im Hash und ist damit ohne Migration erhöhbar.
- Beim Login werden Iterationen aus dem Hash gelesen und auf 10 000 … 1 000 000 begrenzt;
  unbekannte Formate ergeben `false` (fail-closed).
- Vergleich konstantzeitig (`crypto.subtle.verify` bzw. Byte-Vergleich ohne frühen Abbruch).
- Nie geloggt: Passwort, Hash, Salt.

### 8.2 Session-Token

Format:

```
v1.<base64url(payload)>.<base64url(HMAC-SHA-256(secret, "v1." + base64url(payload)))>
```

Payload (JSON, kompakt, feste Schlüsselreihenfolge):

| Claim      | Typ      | Bedeutung                                                       |
| ---------- | -------- | --------------------------------------------------------------- |
| `sub`    | string   | `accounts.id`                                                 |
| `email`  | string   | normalisierte E-Mail                                            |
| `region` | string   | Heimatregion zur Ausstellungszeit                               |
| `roles`  | string[] | Rollen des Kontos (Abschnitt 8.2.1), immer vorhanden, ggf. leer |
| `iat`    | number   | Ausstellung (Sekunden seit Epoche)                              |
| `exp`    | number   | Ablauf (Sekunden seit Epoche)                                   |
| `jti`    | string   | Zufalls-ID (32 Hex) für spätere Revocation                    |

#### 8.2.1 Rollen im Token

- Quelle ist `account_roles` (`account_id`, `role`); beim Ausstellen wird sortiert und dedupliziert.
- Der Claim ist **immer** vorhanden. Reguläre Konten haben `roles: []`; Rollen sind additiv.
- Rollennamen sind freie Bezeichner (1 … 32 Zeichen), damit neue Rollen keine Migration brauchen.
  Empfohlene Werte: `owner`, `admin`, `support`; `user` ist der implizite Normalfall und wird
  **nicht** als Rolle gespeichert.
- **Snapshot-Semantik:** Das Token transportiert die Rollen zum Zeitpunkt der Ausstellung. Änderungen
  wirken daher erst mit dem nächsten Login, spätestens nach `SESSION_TTL_SECONDS`. Wer eine
  Änderung sofort durchsetzen muss, sperrt das Konto (`status = 'locked'`) oder verkürzt die TTL.
- **Autorisierung bleibt serverseitig:** Ein `roles`-Claim ist eine Behauptung mit Signatur, keine
  Berechtigungsentscheidung. Jede empfangende Anwendung, die eine Rolle durchsetzt, prüft
  entweder gegen D1 (Account-App) oder akzeptiert die dokumentierte Verzögerung.
- Rollen werden **nicht** an Browser-Endpunkten verwaltet; es gibt im MVP keine Rollenverwaltung.

Regeln:

- base64url ohne Padding (`+`→`-`, `/`→`_`, `=` entfernt).
- Es gibt kein `alg`-Feld und keine JWT-Bibliothek; die Version steht fest im Präfix.
  Unbekanntes Präfix → `wrong_version`.
- `exp > now` ist Pflicht; `iat > now + 60` wird als ungültig abgewiesen (Clock-Skew 60 s).
- Signaturvergleich konstantzeitig; Länge des Tokens ist auf 4096 Zeichen begrenzt.
- Rotation: `SESSION_SIGNING_SECRET` signiert, `SESSION_SIGNING_SECRET_PREVIOUS` wird nur
  verifiziert. Nach Ablauf aller alten Tokens (`SESSION_TTL_SECONDS`) wird das Vorgänger-Secret
  entfernt.
- Das Token enthält keine Rollen und keine Berechtigungen; Autorisierung entscheidet immer die
  empfangende Anwendung.
- Logout löscht das Cookie, entwertet das Token aber nicht kryptografisch. Die Laufzeit ist
  deshalb auf 12 h begrenzt, und `/session` prüft `accounts.status` gegen D1.

### 8.3 CSRF und Herkunftsprüfung

CSRF ist nur dort möglich, wo der Browser Credentials **automatisch** mitsendet. Die Prüfung
richtet sich deshalb nach dem Transportweg, nicht pauschal nach dem Vorhandensein eines
`Origin`-Headers.

Für jede zustandsändernde Anfrage (`POST`) der Klassen Public, Session und Server gilt:

| `Sec-Fetch-Site`                       | `Origin`/`Referer`                                              | Bewertung                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `cross-site`                           | vorhanden, **nicht** in `CORS_ALLOWED_ORIGINS`              | `403 origin_forbidden`                                                                                               |
| `cross-site`                           | vorhanden, in `CORS_ALLOWED_ORIGINS`                              | erlaubt, Double-Submit erforderlich                                                                                    |
| `same-origin`, `same-site`, `none` | beliebig                                                            | erlaubt, Double-Submit erforderlich, wenn ein Session-Cookie mitgeht                                                   |
| Header fehlt                             | `Origin`/`Referer` vorhanden                                    | wie `cross-site` behandelt                                                                                           |
| Header fehlt                             | weder `Origin` noch `Referer` (Worker, Backend, mobiler Client) | erlaubt **nur** bei `CLIENT_TRANSPORT_POLICY = "browser-and-native"`; sonst `403 client_transport_forbidden` |

Umsetzungsverbindlich: `Sec-Fetch-Site` wird **zuerst** ausgewertet. Steht dort
`same-origin`, `same-site` oder `none`, entfällt die `Origin`/`Referer`-Prüfung – der
Double-Submit entscheidet allein. Das ist kein Schlupfloch, sondern notwendig: Browser und
Datenschutz-Setups senden beim Same-Origin-POST teils keinen `Origin`, und die eigene
`Referrer-Policy: no-referrer` entfernt den `Referer` (8.4). `origin_forbidden` entsteht
deshalb nur bei `cross-site` oder bei fehlendem `Sec-Fetch-Site` **mit** fremdem
`Origin`/`Referer`. Für den internen Aufruf der Oberfläche an die eigene API (6.2) gilt
derselbe Weg: die Oberfläche prüft die Browser-Anfrage und reicht deren Origin weiter;
fehlt er, wird der eigene Origin gesetzt.

Zusätzlich gilt für alle Anfragen, die ein Session-Cookie tragen:

- Double-Submit: Cookie `CSRF_COOKIE_NAME` (Zufallswert, 32 Byte base64url, **nicht** `HttpOnly`)
  muss dem Feld `_csrf` (Formular) beziehungsweise dem Header `X-CSRF-Token` (JSON) entsprechen;
  Vergleich konstantzeitig. Sonst `403 csrf_invalid`.
- Das CSRF-Cookie wird auf jeder HTML-Seite **und** von `GET /csrf` (5.11) gesetzt, wenn es fehlt.
- Anfragen der Klasse **ApiKey** benötigen keine CSRF-Prüfung: ein API-Key wird nie automatisch
  vom Browser mitgesendet.

Damit sind Formularweg, JSON-Weg und Server-zu-Server-Weg abgedeckt, ohne dass ein API-Key im
Browser nötig wäre. Muster C bleibt eine ausdrücklich zu aktivierende Erweiterung (15.4).

### 8.4 CORS

- `Access-Control-Allow-Origin` wird nur für Origins aus `CORS_ALLOWED_ORIGINS` gesetzt
  (exakter Wert aus der Liste, kein `*`, kein Mustervergleich, kein Suffix-Matching).
- `Access-Control-Allow-Credentials: true` nur zusammen mit einem konkreten Origin.
- Preflight `OPTIONS`: `Access-Control-Allow-Methods: GET, POST, OPTIONS`,
  `Access-Control-Allow-Headers: content-type, x-csrf-token, x-api-key, authorization`,
  `Access-Control-Max-Age: 600`. Nicht erlaubter Origin → `403 origin_forbidden` ohne
  CORS-Header.
- Same-Origin-Aufrufe der eigenen HTML-UI brauchen kein CORS und erhalten keine CORS-Header.
- Cross-Origin-Cookies (`SameSite=None; Secure`) sind **nicht** der Standardweg. Für SPAs gilt der
  Bearer-Weg (Muster A): `GET /csrf` mit `credentials: "include"`, danach `POST /login` und das
  Token ausschließlich im `Authorization`-Header. Der Cookie-Weg bleibt der eigenen HTML-UI
  vorbehalten (`SESSION_COOKIE_SAME_SITE = "Lax"`).
- Der API-Key gehört **nie** in Browser-Code: Browser-Frontends nutzen ausschließlich die
  Public-/Session-Klasse mit Origin-Allowlist. Für Server-zu-Server-Aufrufe ist CORS irrelevant.

### 8.5 API-Key

- Header `X-API-Key: <key>` oder `Authorization: Bearer <key>`.
- Das Secret darf mehrere Schlüssel enthalten (kommasepariert) – Rotation ohne Ausfall.
- Vergleich konstantzeitig gegen jeden Eintrag; der erste Treffer autorisiert.
- Kein Key konfiguriert → `503 api_key_disabled` (fail-closed statt offen).
- Fehlender/falscher Key → `401 unauthorized` ohne Hinweis auf die Anzahl gültiger Keys.

### 8.6 Anti-Enumeration und Timing

- Registrierung antwortet immer `202 pending_verification` – auch wenn die E-Mail in dieser Region
  bereits existiert oder in einer anderen Region registriert ist.
- `resend-verification` antwortet immer `202`.
- Login antwortet bei unbekannter E-Mail und falschem Passwort **identisch**
  (`401 invalid_credentials`, gleicher Text, gleiche Felder, PBKDF2 in beiden Fällen).
- Der Regionshinweis (`hint = "check_region"`, `region`, `retryWithRegion`) ist bewusst erlaubt und
  verrät nichts: er nennt nur die durchsuchte Region und die übrigen aktivierten Regionen, nie ob
  dort ein Konto existiert. Ein Angreifer erfährt damit nur, was er aus `GET /regions` ohnehin sieht.
- Abweichende Fehlercodes gibt es nur dort, wo der Aufrufer den Token bereits besitzt
  (`token_invalid`, `token_expired`, `token_used`, `account_exists`). Die verraten nichts: ohne den
  Link ist keiner dieser Zustände erreichbar.
- Regionsübergreifend wird **nicht** gesucht: Fehlversuche in `eu` erzeugen nie eine Antwort, die auf
  ein Konto in `us` schließen lässt (3.7).

### 8.7 Lockout und Limits

- Login: `LOGIN_MAX_FAILED_ATTEMPTS` Fehlversuche je Konto, danach `locked_until` für
  `LOGIN_LOCK_SECONDS` → `429 account_locked`.
- Anfrage-Limits je Aktion und IP-Hash (`auth_request_throttles`, Abschnitt 5.14).
- Cloudflare Rate Limiting und Turnstile sind als spätere Härtung vorgesehen und im MVP nicht
  aktiv.

### 8.8 Security-Header und Content Security Policy

Siehe 4.3. Zusätzlich: keine `Server`-Angabe, keine Fehler-Stacks in Antworten, alle
unerwarteten Ausnahmen werden zu `500 internal_error` mit Log-Eintrag (ohne PII).

---

## 9. E-Mail-Versand

### 9.1 Bibliothek und Verbindung

`worker-mailer` (Version 1.3.x) über `cloudflare:sockets`:

```ts
await WorkerMailer.send(
  {
    host: config.smtpHost,
    port: config.smtpPort,        // 465
    secure: config.smtpSecure,    // true
    authType: "plain",
    credentials: { username: config.smtpUser, password: smtpPassword },
  },
  {
    from: { name: config.mailFromName, email: config.mailFrom },
    to: { email: recipient },
    subject,
    text,
    html,
  },
);
```

- Port 25 ist auf Workers gesperrt; der Standard ist 465 mit implizitem TLS.
- `compatibility_flags = ["nodejs_compat"]` ist erforderlich.
- Absender: `no-reply@myqr24.com` (`MAIL_FROM`, `MAIL_FROM_NAME` konfigurierbar).
- Der Versand ist in `src/mail/mailer.ts` gekapselt; die API kennt nur
  `sendVerificationMail()` und `sendAccountExistsMail()`.

### 9.2 Fallback ohne SMTP

| Zustand                                             | Verhalten                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_DELIVERY = "log"`                           | keine Netzwerkverbindung; die komplette Mail inklusive Link wird per `console.log` protokolliert; Rückgabe `{ delivery: "log" }` |
| `MAIL_DELIVERY = "smtp"`, `SMTP_PASSWORD` fehlt | ebenfalls `log`-Verhalten, plus Warnung im Log                                                                                      |
| `MAIL_DELIVERY = "smtp"`, Versand wirft           | Log ohne PII (`code`, `host`, `port`), API antwortet `503 mail_unavailable`                                                   |

Der `log`-Modus ist die Voreinstellung für `[env.local]`, damit lokale Tests ohne Postfach
funktionieren. In Staging und Production ist `smtp` gesetzt.

### 9.3 Inhalte und Links

- Aktivierungslink: `{PUBLIC_BASE_URL}/verify?token=<token>&region=<code>`.
  Bei Muster B werden `redirect_uri` und `state` zusätzlich durchgereicht:
  `&redirect_uri=<url>&state=<state>`, damit der Nutzer nach der Bestätigung direkt in die App
  zurückkehrt. Beide Werte werden beim Erzeugen des Links gegen `APP_REDIRECT_URIS` geprüft.
- Betreff: „Aktiviere dein myQR24-Konto“.
- Text- und HTML-Variante, deutsch, ohne Tracking-Pixel und ohne externes CSS. Pflichtinhalte:
  1. Anlass: „Du hast für myQR24 ein Konto mit dieser E-Mail-Adresse angelegt.“
  2. Handlung: „Bitte bestätige deine E-Mail-Adresse und lege dabei dein Passwort fest.“
  3. Gültigkeit: „Der Link ist 48 Stunden gültig und kann nur einmal verwendet werden.“
  4. Wirkung: „Erst nach dem Absenden des Formulars ist dein Konto aktiv und für die Anmeldung
     freigeschaltet.“
  5. **Nicht angefordert:** „Wenn du diese Registrierung nicht angefordert hast, ignoriere diese
     E-Mail. Es wird dann kein Konto aktiviert. Sollte sich jemand mit deiner Adresse angemeldet
     haben, ist keine weitere Aktion nötig – der Zugang bleibt gesperrt.“
  6. Herkunft: „Du erhältst diese Nachricht, weil diese Adresse für ein Konto bei myQR24 eingetragen
     wurde.“
- Der Link steht zusätzlich als reiner Text in der Mail (kopierbar, auch wenn der Button fehlt).
- „Konto existiert bereits“-Mail enthält **keinen** Token, sondern nur den Hinweis auf Login und
  Passwort-Reset (letzterer ist nicht Teil des MVP – der Text verweist auf den Support).
- Der Token ist 48 h gültig und einmal verwendbar; ein erneuter Versand ersetzt ihn.

### 9.4 Fehlerverhalten in der API

| Fall                                           | Antwort                                                         |
| ---------------------------------------------- | --------------------------------------------------------------- |
| Registrierung erfolgreich, Mail versendet      | `202 pending_verification`                                    |
| Registrierung gespeichert, Mail fehlgeschlagen | `503 mail_unavailable`; Registrierung und Token bleiben        |
| E-Mail bereits vorhanden (Konto)               | `202 pending_verification` (Mail „Konto existiert bereits“) |
| Adresse hat bereits eine offene Registrierung  | `202 pending_verification`, alter Link wird ersetzt            |

---

## 10. Session-Prüfung in anderen Workern

### 10.1 Contract des Moduls

`src/security/session-token.ts` ist frei von D1- und Bindings-Zugriffen und besteht nur aus
Web-Crypto-Aufrufen.

```ts
export type SessionFailureReason =
  | "malformed" | "wrong_version" | "bad_signature" | "expired" | "not_yet_valid";

export interface SessionClaims {
  sub: string;
  email: string;
  region: string;
  /** Immer vorhanden; reguläre Konten haben ein leeres Array (Abschnitt 8.2.1). */
  roles: string[];
  iat: number;
  exp: number;
  jti: string;
}

export type SessionVerification =
  | { valid: true; claims: SessionClaims }
  | { valid: false; reason: SessionFailureReason };

export async function verifySessionToken(
  token: string,
  secret: string,
  options?: { previousSecret?: string; now?: number; clockSkewSeconds?: number },
): Promise<SessionVerification>;
```

Regeln: unbekanntes Präfix → `wrong_version`; kaputte Struktur oder Nicht-JSON → `malformed`;
Signatur falsch (auch bei `previousSecret`) → `bad_signature`; `exp <= now` → `expired`;
`iat > now + skew` → `not_yet_valid`. Die Funktion wirft nie.

### 10.2 Beispiel: zweiter Worker

```ts
import { verifySessionToken } from "../account-app/src/security/session-token";

export interface Env {
  SESSION_SIGNING_SECRET: { get(): Promise<string> }; // Secrets Store
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const header = request.headers.get("authorization") ?? "";
    const token = header.replace(/^Bearer\s+/i, "").trim();
    const result = await verifySessionToken(token, await env.SESSION_SIGNING_SECRET.get());

    if (!result.valid) {
      return Response.json({ error: { code: "unauthorized" } }, { status: 401 });
    }

    // `result.claims.sub`, `.email`, `.region` und `.roles` sind vertrauenswürdig, weil die Signatur
    // mit demselben Secret geprüft wurde.
    return Response.json({ userId: result.claims.sub, region: result.claims.region });
  },
};
```

Der zweite Worker benötigt **keine** D1-Verbindung. Er darf das Modul kopieren oder als
Workspace-Import nutzen; beide Wege prüfen identisch, weil das Secret die einzige Vertrauensquelle
ist.

---

## 11. Projektstruktur

```
apps/account-app/
  docs/Account-Specification.md
  docs/Umsetzungsplan.md
  package.json                       # @myqr24/account-app
  tsconfig.json                      # ES2022, WebWorker, strict
  wrangler.toml                      # [env.local] [env.staging] [env.production]
  .dev.vars.example
  database/main.sql                  # kanonisches D1-Schema (idempotent, einzige Quelle)
  src/index.ts                       # fetch: Config, Region, Dispatch
  src/config.ts                      # Var-Validierung und Normalisierung
  src/regions.ts                     # Katalog, Auflösung, Dropdown-Daten
  src/secrets.ts                     # readSecret() für String und Secrets-Store-Binding
  src/env.ts                         # AccountEnv-Typ
  src/http.ts                        # json/fail/Header/Cookies/timingSafeEqual
  src/security/password.ts           # PBKDF2
  src/security/session-token.ts      # sign/verify
  src/security/api-key.ts            # X-API-Key / Bearer
  src/security/email.ts              # Normalisierung und Validierung
  src/security/csrf.ts               # Herkunftsprüfung (Sec-Fetch-Site) + Double-Submit
  src/security/client-transport.ts   # Transport-Policy (Muster C, Default browser-only)
  src/security/redirect.ts           # APP_REDIRECT_URIS-Allowlist für Muster B
  src/db/auth-codes.ts               # Einmal-Codes (Muster B)
  src/db/identities.ts               # Provider-Verknüpfungen (vorbereitet, Abschnitt 16)
  src/db/accounts.ts                 # Konten, Rollen
  src/db/registrations.ts
  src/db/throttle.ts
  src/mail/mailer.ts
  src/mail/templates.ts
  src/api/app.ts                     # Hono-App der JSON-API (Routen ohne Präfix)
  src/ui/app.ts                      # Hono-App der HTML-Seiten
  src/ui/layout.ts
  src/ui/pages.ts
  test/support/sqlite-d1.ts          # D1-Teilmenge über node:sqlite
  test/*.test.ts
```

---

## 12. Lokales Setup und Betrieb

### 12.1 Einrichtung

```sh
npm install
cd apps/account-app
cp .dev.vars.example .dev.vars
npx wrangler d1 execute account-db-eu --local --file database/main.sql --env local
npx wrangler d1 execute account-db-world --local --file database/main.sql --env local
npx wrangler dev --env local
```

Danach: `http://localhost:8787` (UI) und `http://localhost:8787/api/v1/regions` (API).
`main.sql` kann jederzeit erneut angewendet werden (idempotent, verlustfrei). Jede aktivierte Region
braucht ihre eigene Datenbank – es gibt keinen Fallback (3.4).

### 12.2 `.dev.vars`

```
SESSION_SIGNING_SECRET='local-session-signing-secret-change-me-000001'
FRONTEND_API_KEY='local-frontend-api-key-change-me-0000000002'
SMTP_PASSWORD=''
```

Alle Werte sind synthetisch, einfach gequotet (dotenv-sicher) und niemals produktiv.
`.dev.vars` steht in `.gitignore`.

### 12.3 Tests

```sh
npm test --workspace=@myqr24/account-app
```

Getestet werden reine Funktionen und HTTP-Handler gegen eine echte SQLite-Datenbank
(`node:sqlite` hinter einer D1-Teilmenge), nicht gegen gemockte SQL-Strings.

### 12.4 Qualitätsgates

```sh
npx tsc --noEmit
npx wrangler deploy --dry-run --env staging
npx wrangler deploy --dry-run --env production
git diff --check
```

---

## 13. Abweichungen zur Ausgangsfassung

> **Dokumentstruktur (neu):** Die Außensicht der API liegt seit dieser Fassung in
> [`account-api-v1.md`](account-api-v1.md) (versionierter Vertrag für Konsumenten, im Monorepo
> zusätzlich als Zeiger unter `docs/10-Architecture/35-Contracts/`). Kapitel 4 und 5 bleiben als
> Innensicht vollständig erhalten. Bei Widersprüchen gilt der Vertrag; geändert wird zuerst dort,
> dann Spezifikation und Code im selben Commit.

| Thema                 | Ausgangsfassung                   | Diese Fassung                                                                                                                                                 | Begründung                                                            |
| --------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| API-Pfad              | fest `/api/v1`                  | `API_BASE_PATH` konfigurierbar                                                                                                                              | Pfad je Umgebung/Frontend anpassbar                                    |
| Datenbank             | ein Binding `DB`                | `DB_WORLD` aktiv, `DB_EU`/`DB_US` vorbereitet                                                                                                           | regionale Datenbanken gefordert                                        |
| Region                | nicht vorhanden                   | Katalog, Dropdown mit Flagge, Vorauswahl = `WORKER_REGION`                                                                                                  | Regionswahl ohne Standortbezug                                         |
| Regionsfallback       | nicht vorhanden                   | **keiner**: Region ohne Binding → `503 region_unavailable`                                                                                           | ein Konto gehört zu genau einer Region                                |
| Mehrfachregistrierung | nicht betrachtet                  | erlaubt, eigenständige Identitäten je Region                                                                                                                | Nutzerwunsch, keine Verknüpfung                                       |
| Login-Fehler          | neutral                           | neutral **plus** Regionshinweis (`region`, `hint`, `retryWithRegion`)                                                                             | falsche Region ist der häufigste Fehlbedarf                           |
| Secrets               | `wrangler secret put`           | Secrets-Store-Bindings + `readSecret()`                                                                                                                     | Repo-Konvention, kein Secret in `.toml`                              |
| `password_hash`     | Hash/Salt unbestimmt              | `pbkdf2-sha256$<iter>$<digest>` + `password_salt`                                                                                                         | wie `pin-hash.ts`, upgradbar                                         |
| Session-Token         | „z. B. JWT“                     | `v1.<payload>.<sig>`, kein `alg`                                                                                                                          | keine Algorithmus-Verwirrung                                           |
| API-Key               | „Header dokumentiert“           | nur Server-Endpunkte; Browser nutzt Origin/CSRF                                                                                                               | Key darf nicht in den Browser                                          |
| Registrierung         | nicht festgelegt                  | immer `202 pending_verification`                                                                                                                            | keine E-Mail-Enumeration                                               |
| CORS                  | „sauber konfigurieren“          | exakte Allowlist, fail-closed                                                                                                                                 | keine Wildcards                                                        |
| Mail-Fallback         | nur Fehlermeldung                 | `MAIL_DELIVERY = smtp \| log`                                                                                                                                | lokale Entwicklung ohne Postfach                                       |
| Schema                | zwei Tabellen                     | sechs Tabellen (`accounts`, `account_roles`, `account_registrations`, `account_auth_codes`, `account_identities`, `auth_request_throttles`) | Limits, Datenintegrität, Rollen, Integrations- und OAuth-Vorbereitung |
| App-Integration       | nicht vorhanden                   | Muster B (Hosted Login + Einmal-Code) und A (JSON-Login), Muster C vorbereitet                                                                                | Login in fremden Apps ohne Secrets im Client                           |
| CSRF-Bootstrap        | nur auf HTML-Seiten               | `GET /csrf` zusätzlich für JSON-Frontends                                                                                                                 | SPA kann Double-Submit erfüllen                                       |
| Herkunftsprüfung     | `Origin`-Pflicht, sonst `403` | `Sec-Fetch-Site`-Matrix, CSRF nur mit Cookie                                                                                                                | native Clients bleiben erweiterbar, Browser bleibt geschützt          |
| Identitätsanbieter   | nicht vorgesehen                  | Schema `account_identities` + Vertrag vorbereitet                                                                                                           | Google/OAuth später ohne Bruch und ohne Schema-Umbau                  |
| Rollen                | nicht vorgesehen                  | `account_roles` + `roles`-Claim im Token                                                                                                                  | Rollen ohne Schemamigration erweiterbar                                |
| Schema-Workflow       | Migrationen ab Tag 1              | `database/main.sql` idempotent, Migrationen erst bei Bedarf                                                                                                 | ein Schritt weniger im Staging-Ablauf                                  |
| Worker-Framework      | nicht festgelegt                  | **Hono** für API und UI                                                                                                                                | Auftragsvorgabe, im Repo etabliert                                     |

---

## 14. Offene Punkte (nicht blockierend)

1. **Passwort-Reset** und **E-Mail-Änderung** sind nicht im MVP und erfordern neue Tabellen,
   Tokens und Mail-Templates.
2. **Kontolöschung** (DSGVO) braucht einen Betriebsprozess und eine Löschfunktion.
3. **Cloudflare Turnstile** als Schutz gegen automatische Registrierung.
4. **Cloudflare Rate Limiting** als Ergänzung zu `auth_request_throttles`.
5. **Serverseitige Token-Revocation** (Logout) benötigt eine Sperrliste; heute ist das Token
   maximal 12 h gültig.
6. **Bestandsmigration** zwischen regionalen Datenbanken (Runbook 3.8).
7. **Rollenverwaltung**: Zuweisung und Entzug von Rollen (Betriebs-UI oder CLI) sowie die Frage, ob
   privilegierte Konten eine kürzere `SESSION_TTL_SECONDS` erhalten. Das Schema (`account_roles`)
   und der `roles`-Claim sind bereits vorhanden.
8. **Regionsübergreifende Identitätsverknüpfung** (Single-Sign-on über Regionen) ist bewusst **nicht**
   Teil des Modells: Identitäten sind je Region eigenständig (3.7). Eine spätere Zusammenführung wäre
   ein eigenes Feature mit eigener Tabelle und eigener Sicherheitsbetrachtung.

---

## 15. Integration in andere Apps

> **Verbindlich für Konsumenten:** [`account-api-v1.md`](account-api-v1.md) — § 10 (Muster B inkl.
> `redirect_uri`-Regeln und Code-Tausch), § 11 (browserseitige Einstiegspunkte) und § 12
> (Session-Token und Prüfung durch andere Apps). Dieses Kapitel begründet die Muster und zeigt
> Beispielcode; es wiederholt die Payloads nicht.

### 15.1 Übersicht

| Muster                                    | Status                                 | Transport                                  | Credential                    | Typischer Aufrufer                                                    |
| ----------------------------------------- | -------------------------------------- | ------------------------------------------ | ----------------------------- | --------------------------------------------------------------------- |
| **B – Hosted Login + Einmal-Code** | **Hauptweg (MVP)**               | Browser-Redirect, Code-Tausch serverseitig | `POST /token` mit API-Key   | App mit Backend (z. B. `apps/tag-control-plane`), PHP, Node, Worker |
| **A – Eingebettetes JSON-Login**   | **MVP, zusätzlich**             | `fetch` cross-origin                     | CSRF-Bootstrap + Bearer-Token | SPA, JSON-Frontend                                                    |
| **C – Native/origin-loser Client** | **nur vorbereitet, Default aus** | `fetch` ohne Browser-Kontext             | Bearer-Token                  | mobile App, CLI                                                       |

Alle drei Muster erzeugen **dasselbe** Session-Token (`v1.<payload>.<sig>`). Die Zielanwendung muss
die Account-Datenbank nie kennen.

### 15.2 Muster B – Hosted Login mit Rückleitung

Ablauf:

1. Die App erzeugt einen eigenen `state` (CSRF-Schutz auf ihrem Rückweg) und leitet auf
   `https://account.myqr24.com/login?redirect_uri=https://app.myqr24.com/auth/callback&state=<state>`
   weiter.
2. Der Nutzer meldet sich auf der Account-Oberfläche an (Region wird nach 3.3 aufgelöst, das
   Region-Cookie gesetzt).
3. `POST /login` erzeugt einen Einmal-Code und antwortet mit
   `303 https://app.myqr24.com/auth/callback?code=<code>&state=<state>`.
4. Die App prüft `state` und tauscht den Code gegen ein Token (`POST /token`). Zwei Varianten:

   | Client | Zusätzlicher Parameter | Authentisierung beim Tausch |
   | --- | --- | --- |
   | Server (Backend vorhanden) | — | `X-API-Key` |
   | Öffentlich (SPA, statische Seite) | `code_challenge` (S256) | `code_verifier`, **kein** API-Key |

5. Die App setzt ihre eigene Session (z. B. HttpOnly-Cookie) oder hält das Token im Browser
   (PKCE-Variante: `sessionStorage`, siehe ADR-004).

Eigenschaften: kein Token in einer URL, Credentials bleiben auf der Account-Domain, kein Secret
im Browser. Für serverseitige Apps ist der API-Key-Weg der robusteste; für Browser-Anwendungen
ist **PKCE** der Standardweg (RFC 7636) – ein abgefangener Code ist ohne Verifier wertlos.

Prüfung in der Zielanwendung (Beispiel Worker):

```ts
import { verifySessionToken } from "@myqr24/account-app/security/session-token";

const result = await verifySessionToken(token, await env.ACCOUNT_SESSION_SECRET.get());
if (!result.valid) return new Response("Unauthorized", { status: 401 });
const userId = result.claims.sub;   // vertrauenswürdig, ohne D1-Zugriff
```

`redirect_uri` muss exakt in `APP_REDIRECT_URIS` stehen (6.4); die Liste wird ausschließlich per
Deployment gepflegt, nie aus einer Anfrage erweitert.

### 15.3 Muster A – Eingebettetes JSON-Login

```ts
// 1. CSRF-Cookie und -Wert besorgen (Cookie gehört zur Account-Domain)
const csrfResponse = await fetch("https://account.myqr24.com/api/v1/csrf", {
  credentials: "include",
});
const { csrf_token } = await csrfResponse.json();

// 2. Login
const response = await fetch("https://account.myqr24.com/api/v1/login", {
  method: "POST",
  credentials: "include",
  headers: { "content-type": "application/json", "x-csrf-token": csrf_token },
  body: JSON.stringify({ email, password, region }),
});
const { status, token, expiresAt, user } = await response.json();

// 3. Eigene API mit Bearer-Token aufrufen
await fetch("/api/v1/meine-daten", { headers: { authorization: `Bearer ${token}` } });
```

- Der Origin der App muss in `CORS_ALLOWED_ORIGINS` stehen (8.4), sonst `403 origin_forbidden`.
- Das Token gehört in den Speicher der App, nicht in `localStorage`, wenn es sich vermeiden lässt;
  die eigene Session der App ist der bevorzugte Speicherort.
- Die eigene API prüft entweder selbst mit `verifySessionToken()` oder fragt
  `GET /api/v1/session` mit Bearer ab.
- `GET /csrf` ersetzt die HTML-Seite als Cookie-Quelle und macht Muster A für SPAs benutzbar.

### 15.4 Muster C – Native/origin-lose Clients (vorbereitet, nicht aktiv)

Native Apps, CLIs und Server senden weder `Origin` noch `Sec-Fetch-Site`. Solche Anfragen sind
**nicht** CSRF-fähig, weil kein Browser Credentials automatisch anhängt. Im MVP bleiben sie
gesperrt, damit die Freigabe eine bewusste Entscheidung bleibt.

Vorbereitung im Code:

- `src/security/client-transport.ts` kapselt die Entscheidung an **einer** Stelle und wird von
  `csrf.ts` aufgerufen.
- `CLIENT_TRANSPORT_POLICY = "browser-only"` (Default) ⇒ Anfragen ohne `Origin`, ohne `Referer` und
  ohne `Sec-Fetch-Site` erhalten `403 client_transport_forbidden`.
- `CLIENT_TRANSPORT_POLICY = "browser-and-native"` ⇒ dieselben Anfragen sind erlaubt; der
  Double-Submit entfällt, weil kein Cookie mitgeht. Der Bearer-Weg (Muster A) funktioniert
  unverändert.
- Die Policy ist in `wrangler.toml` für alle Umgebungen kommentiert dokumentiert; Staging und
  Production bleiben auf `browser-only`, bis ein Sicherheitsreview die Freischaltung freigibt.

Aktivierungs-Runbook (später):

1. Sicherheitsreview: Rate-Limits je Client-Typ prüfen, `auth_request_throttles` um eine Client-Kennung
   erweitern.
2. `CLIENT_TRANSPORT_POLICY = "browser-and-native"` in Staging setzen, ACC-TC-CLIENT-* ausführen.
3. Erst danach Production; die Rücknahme ist eine Var-Änderung, kein Rollback.

Bewusste Grenze: es gibt **keine** gerätegebundene Attestierung (App Attest / Play Integrity). Wer
die Policy freischaltet, akzeptiert, dass jeder Client mit gültigen Zugangsdaten ein Token erhält.

### 15.5 Kompatibilität mit der Control-Plane-Auth-API

| Control Plane (`apps/tag-control-plane`, `v1/auth/*`)             | Account-App                                                                                     |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET v1/auth/csrf` → `{ csrf_token }`                            | `GET {API_BASE_PATH}/csrf` → `{ csrf_token }`                                              |
| `POST v1/auth/login` → `{ result, correlation_id }`              | `POST {API_BASE_PATH}/login` → `{ status, token, expiresAt, user, region }`                |
| `GET v1/auth/session` → `{ authenticated, user }`, immer `200` | `GET {API_BASE_PATH}/session` → `{ authenticated, user, expiresAt }`, `401` ohne Session |
| `POST v1/auth/logout`                                               | `POST {API_BASE_PATH}/logout`                                                                 |
| Cookie-Session (`same_site=lax`)                                    | Cookie-Session (`SameSite` per Var) **oder** Bearer                                     |
| kein Token im Body                                                    | Token im Body **und** als Cookie                                                          |

Bewusster Unterschied: die Account-App ist API-first und liefert das Token zusätzlich im Body, weil
andere Worker und native Clients es brauchen. `correlation_id` wird nicht eingeführt.

---

## 16. Externe Identitätsanbieter (vorbereitet, nicht im MVP)

### 16.1 Status

Google (und später weitere Anbieter) sind **nicht implementiert**. Vorbereitet sind:

- die Tabelle `account_identities` in `database/main.sql` (7.1),
- der Vertrag in diesem Abschnitt,
- die Regel „OAuth-Konten sind ohne Passwort gültig“ (16.4),
- die Fehlercodes in 16.6.

Richtig ist: nach der Aktivierung entsteht **kein** neues Tokenformat. `verifySessionToken()` und
`GET /session/verify` bleiben unverändert – andere Worker und Apps müssen nichts anpassen.

### 16.2 Provider-Contract

Ein Provider ist ein Objekt mit:

| Feld                      | Bedeutung                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `code`                  | `google` (einziger Wert im Schema `CHECK`)                                            |
| `authorizationEndpoint` | Start-URL des Providers                                                                   |
| `tokenEndpoint`         | Tausch von `code` gegen `id_token`                                                    |
| `issuer`                | erlaubte `iss`-Werte (Google: `accounts.google.com`, `https://accounts.google.com`) |
| `jwksUri`               | Quelle der Signaturschlüssel                                                             |
| `scope`                 | `openid email profile`                                                                  |

### 16.3 Endpunkte (nach Aktivierung)

| Endpunkt                                                               | Zweck                                                                                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET {API_BASE_PATH}/auth/{provider}/start?redirect_uri=…&state=…` | erzeugt `state` + PKCE, leitet zum Provider                                                                                  |
| `GET {API_BASE_PATH}/auth/{provider}/callback?code=…&state=…`      | tauscht Code, prüft `id_token`, verknüpft Konto und stellt die Session aus                                                 |
| `POST {API_BASE_PATH}/auth/{provider}/id-token`                      | In-App-Variante: die App sendet ein `id_token` (Google Identity Services) und erhält `{ status, token, expiresAt, user }` |

Prüfungen sind für alle drei Wege identisch: Signatur gegen `jwksUri`, `iss` in der Allowlist,
`aud` gleich der konfigurierten Client-ID, `exp`/`iat` im Toleranzfenster, `state` einmalig und
maximal `AUTH_CODE_TTL_SECONDS` gültig.

Die Callback-URL beim Anbieter ist fest aus der Konfiguration abgeleitet:
`{PUBLIC_BASE_URL}{API_BASE_PATH}/auth/{provider}/callback`. Ein optionales `redirect_uri` in
`/start` ist dagegen das Rücksprungziel in die **aufrufende App**; es wird gegen
`APP_REDIRECT_URIS` geprüft und nutzt nach dem Callback denselben Einmal-Code-Mechanismus wie 15.2.

### 16.4 Verknüpfungsregeln

1. Provider-Konto wird über `account_identities(provider, subject)` gesucht → gefunden: dieses Konto.
2. Nicht gefunden, **aber** Provider-E-Mail ist verifiziert und existiert als `accounts.email` →
   Identität wird verknüpft (das Konto ist bereits `active`, weil es nur nach Aktivierung entsteht).
3. Nicht gefunden, Provider-E-Mail nicht verifiziert → **kein** automatisches Verknüpfen; es
   entsteht eine offene Registrierung in `account_registrations`, und die Aktivierung läuft über
   den bestehenden Mailweg (5.3/5.4). Erst danach existiert ein Konto.
4. Ein Konto darf mehrere Provider haben; ein Provider-Subject gehört genau zu einem Konto
   (`UNIQUE(provider, subject)`).
5. Konten ohne Passwort: `password_hash = 'unusable'` und ein Zufalls-Salt. `verifyPassword()`
   lehnt unbekannte Formate fail-closed ab (8.1), ein Passwort-Login ist damit unmöglich, bis ein
   Passwort gesetzt wird. Das hält `NOT NULL` und alle Constraints intakt – kein Tabellenumbau.
6. Provider-Tokens (Access-/Refresh-Tokens) werden **nicht** gespeichert.

### 16.5 Konfiguration (vorbereitet)

| Name                           | Typ    | Wert                                                                                                           |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------- |
| `OAUTH_PROVIDERS`            | Var    | `""` (deaktiviert) oder `google`                                                                           |
| `OAUTH_GOOGLE_CLIENT_ID`     | Var    | Client-ID der Google-Cloud-Konsole                                                                             |
| `OAUTH_GOOGLE_CLIENT_SECRET` | Secret | `ACCOUNT_OAUTH_GOOGLE_CLIENT_SECRET_S01` / `_P01`                                                          |
| `APP_REDIRECT_URIS`          | Var    | Rücksprungziele der aufrufenden Apps (15.2); die Provider-Callback-URL wird daraus **nicht** abgeleitet |

Ohne `OAUTH_PROVIDERS` antworten alle `/auth/*`-Pfade mit `404 not_found`; die Fähigkeit ist dann
vollständig abwesend statt halb aktiv.

### 16.6 Fehlercodes (vorbereitet)

| Code                          | HTTP | Bedeutung                                               |
| ----------------------------- | ---- | ------------------------------------------------------- |
| `provider_disabled`         | 404  | `OAUTH_PROVIDERS` enthält den Anbieter nicht         |
| `provider_denied`           | 403  | Nutzer hat beim Anbieter abgelehnt                      |
| `provider_error`            | 502  | Tausch oder Signaturprüfung fehlgeschlagen             |
| `provider_email_unverified` | 403  | Provider meldet keine verifizierte E-Mail               |
| `state_invalid`             | 400  | `state` unbekannt, abgelaufen oder bereits verbraucht |

### 16.7 Aktivierungs-Runbook

1. Google-Client in der Cloud-Konsole anlegen, Callback-URL `…/api/v1/auth/google/callback`
   eintragen.
2. Secret im Secrets Store anlegen (`ACCOUNT_OAUTH_GOOGLE_CLIENT_SECRET_S01`).
3. `OAUTH_PROVIDERS = "google"` und `OAUTH_GOOGLE_CLIENT_ID` in Staging setzen.
4. Tabellen sind bereits vorhanden (Migration 0001), keine Schemamigration nötig.
5. Tests ACC-TC-OAUTH-001…008 ausführen, dann Production.

### 16.8 Was sich durch OAuth nicht ändert

- Tokenformat, Claims und TTL.
- `verifySessionToken()` und `GET /session/verify`.
- Die drei Integrationsmuster aus Abschnitt 15 – ein per OAuth angemeldeter Nutzer erhält in
  Muster B genauso einen Einmal-Code wie ein per Passwort angemeldeter Nutzer.
- `GET /regions` und das Regionsmodell.
