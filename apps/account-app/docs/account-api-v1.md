# Vertrag: myQR24 Account API v1

**Version:** `v1`
**Status:** `implemented-staging`
**Owner:** myQR24 Account Worker (dieses Repository; im Monorepo vormals `apps/account-app`)
**Consumer:** TAG Control Plane, TAG App, TAG Control Center, Platform Home, künftige Clients
**Hosts:** `account.myqr24.com` (Production, geplant) · `account-staging.myqr24.com` (Staging, live) · `http://localhost:8787` (lokal)
**Basis-Pfad:** `{API_BASE_PATH}` = `/api/v1` — reine Konfiguration, wird nie aus einer Anfrage gelesen
**Gegenstück:** [`Account-Specification.md`](Account-Specification.md) (Innensicht: Bauplan, Datenmodell, Betrieb)

> **Verbindlichkeit.** Für Konsumenten ist **dieses** Dokument maßgeblich. Für die Implementierung
> ist die Spezifikation maßgeblich. Bei Konflikt gilt dieser Vertrag — geändert wird zuerst hier,
> dann Spezifikation und Code im selben Commit. Die Markdown-Form ist die Lesequelle für Menschen
> und Agenten; eine maschinenlesbare OpenAPI-Datei ist bewusst nicht Teil von v1 (siehe 15).
>
> **Kein Zugriff auf die Account-Datenbank.** Eine konsumierende App braucht weder die D1-Datenbank
> noch deren Schema zu kennen. Alles, was sie wissen muss, steht in diesem Dokument.

---

## 0. Kurzvertrag

Einstieg für die tägliche Arbeit. Für Details gilt das jeweilige Kapitel in § 6.

| # | Methode + Pfad | Auth | Request | Erfolg | Fehler (Auszug) |
| --- | --- | --- | --- | --- | --- |
| 1 | `POST /register` | Public | `email`, `region?`, `redirect_uri?`, `state?` | `202 pending_verification` | `invalid_email` · `invalid_redirect_uri` · `region_not_enabled` · `rate_limited` · `user_limit_reached` |
| 2 | `POST /verify-email` | Public | `token`, `password`, `region?` | `200 verified` | `token_invalid` · `token_expired` · `token_used` · `weak_password` · `account_exists` · `user_limit_reached` |
| 3 | `POST /resend-verification` | Public | `email`, `region?` | `202 pending_verification` | `rate_limited` |
| 4 | `POST /login` | Public | `email`, `password`, `region?`, `code_challenge?`, `code_challenge_method?` | `200 authenticated` + Token | `invalid_credentials` · `account_locked` · `rate_limited` · `user_limit_reached` |
| 5 | `POST /logout` | Session | — | `200 logged_out` | — (immer 200) |
| 6 | `GET /session` | Session | — (Cookie **oder** `Authorization: Bearer`) | `200 authenticated` + `user` | `unauthorized` · `region_unavailable` |
| 7 | `GET /session/verify` | ApiKey | `?token=` | `200 { valid }` | `unauthorized` · `api_key_disabled` |
| 8 | `GET /regions` | Offen | — | `200 workerRegion` + `regions` | — |
| 9 | `GET /csrf` | Offen | — | `200 csrf_token` + Cookie | — |
| 10 | `POST /token` | Server **oder** PKCE | `code`, `redirect_uri`, `code_verifier?` | `200 authenticated` + Token | `code_invalid` · `code_expired` · `code_used` · `invalid_redirect_uri` · `invalid_grant` |

Alle Antworten tragen `cache-control: no-store` und `x-content-type-options: nosniff`.
Erfolgsantworten sind flache JSON-Objekte; Fehler haben immer die Form
`{ "error": { "code": "…", "message": "…" } }`.

---

## 1. Zweck, Geltungsbereich, Abgrenzung

Dieser Vertrag beschreibt die HTTP-Schnittstelle des Account-Workers: Registrierung, Aktivierung,
Anmeldung, Sitzungsprüfung und die Rückleitung in eine aufrufende Anwendung.

**Im Geltungsbereich:** Authentisierung von Personen (E-Mail + Passwort), Ausgabe und Prüfung von
Session-Tokens, Regionszuordnung einer Identität, Einmal-Codes für die Rückleitung.

**Nicht im Geltungsbereich:**

- Fachdaten und deren Autorisierung. Der Account-Worker kennt nur *wer* jemand ist, nicht *was*
  jemand darf. Fachliche Rollen- und Rechteprüfung bleibt in der konsumierenden Anwendung.
- Zwei-Faktor-Authentisierung, externe Identitätsanbieter (OIDC/SAML) und Social Login.
- Passwort-zurücksetzen: in `v1` **nicht** enthalten.
- Profilpflege (Name, Adresse, Avatar) — es gibt kein solches Feld.
- Administrationsoberflächen, Kontolöschung und Datenexport.

**Grundsatz:** Die API liefert keine Auskunft darüber, ob eine E-Mail-Adresse irgendwo registriert
ist. Antworten sind neutral und für existierende wie nicht existierende Konten identisch.

---

## 2. Umgebungen und Hosts

| Umgebung | Host | Status | Daten |
| --- | --- | --- | --- |
| Lokal | `http://localhost:8787` | Entwicklungsbetrieb | synthetisch, wegwerfbar |
| Staging | `https://account-staging.myqr24.com` | **live** (Custom Domain des Workers) | Testdaten, keine echten Nutzer |
| Production | `https://account.myqr24.com` | geplant | echte Nutzer |

Regeln:

- Jede Umgebung hat eigene Secrets (`…_S01` Staging, `…_P01` Production) und eigene Datenbanken je
  Region. Es gibt **keine** Datenübernahme zwischen Umgebungen.
- Der Staging-Host ist seit 2026-12-11 als **Custom Domain** am Worker gebunden (Dashboard). Eine
  zusätzliche Worker-Route für denselben Host ist dadurch überflüssig; `wrangler.toml` enthält sie
  nicht mehr. Wird die Domain gelöst, muss die Route wieder eingetragen werden.
- Clients dürfen keine Staging-Hosts in Produktionskonfigurationen übernehmen. Ein Origin, der
  nicht in der Allowlist der Zielumgebung steht, erhält `403 origin_forbidden`.
- Der Basis-Pfad ist in allen Umgebungen `/api/v1`, aber **konfigurierbar**. Clients sollen ihn
  konfigurieren, nicht hart kodieren.

---

## 3. Datenklassifikation

Welche Daten über diese Schnittstelle laufen — und welche bewusst nicht.

| Datum | Klasse | Verarbeitung | Sichtbar in Antworten |
| --- | --- | --- | --- |
| E-Mail-Adresse | personenbezogen | gespeichert (Konto, Registrierung) | nur in Antworten an die eigene Sitzung |
| Passwort | Geheimnis | **nie** gespeichert; nur Ergebnis eines langsamen Hashes mit serverseitigem Pepper | **nie** |
| Session-Token | Geheimnis (Bearer) | nicht gespeichert; nur Signatur wird geprüft | an den Aussteller (`/login`, `/token`) |
| CSRF-Token | Sitzungsgeheimnis | Double-Submit-Cookie, kein Serverzustand | an den Client |
| Region | Zuordnungsschlüssel, kein Personenbezug | gespeichert am Konto | ja (`region`) |
| Rollen | Autorisierungsdaten | im Token, immer als Array | ja (`roles`, ggf. `[]`) |
| Konto-ID (`sub`) | Pseudonym | gespeichert | nur an die eigene Sitzung |
| Client-IP | personenbezogen | **nie** roh gespeichert; nur `SHA-256(ip + ":" + UTC-Tag)` als Throttle-Schlüssel | **nie** |

**Nicht erhoben:** Name, Anschrift, Telefon, Geburtsdatum, Zahlungsdaten, Geräte-Fingerprint,
Standort/Geo-Koordinaten, Referrer-Profile, Verhaltensdaten.

**Antworten an Dritte:** `GET /session/verify` liefert Claims an einen Aufrufer mit gültigem
API-Key. Ein API-Key gehört ausschließlich in serverseitige Komponenten und **nie** in einen
Browser, eine App, ein Repository oder ein Log.

**Logs:** Fehlerantworten enthalten keine internen Details, keine Stacktraces, keine Datenbank-IDs.
Details stehen ausschließlich im Serverlog.

---

## 4. Region-Modell aus API-Sicht

Eine Identität gehört zu **genau einer** Region. Dieselbe E-Mail-Adresse kann in mehreren Regionen
registriert sein und erhält dabei **eigenständige** Konten ohne Verknüpfung.

### 4.1 Auflösung der Region

Ein Request wird in dieser Reihenfolge einer Region zugeordnet:

1. **explizit** im Body-Feld `region` oder als Query-Parameter `?region=`
2. **Cookie** `myqr24_account_region`
3. **`WORKER_REGION`** des Deployments (Vorauswahl)

Es gibt **keine** geografische Ableitung und **keinen** Rücksprung zwischen Regionen.

### 4.2 Fehlerfälle

| Fall | Antwort |
| --- | --- |
| Code unbekannt oder nicht aktiviert (**explizit** angefragt) | `403 region_not_enabled` |
| Cookie mit unbekanntem/deaktiviertem Code | wird ignoriert, nächste Stufe greift |
| Region aktiviert, aber ohne Datenbank-Binding | `503 region_unavailable` |

`region_unavailable` ist ein **Deployment-Fehler**, kein Nutzerfehler. Clients dürfen daraus nicht
ableiten, dass ein Konto nicht existiert, und sollen den Aufruf nach Behebung wiederholen.

### 4.3 Konsequenz für Konsumenten

- Ein Login muss die Region mitschicken, wenn die App sie kennt. Sonst gilt die Region des Workers,
  der den Request bedient.
- Nach `401 invalid_credentials` enthält die Antwort `region` (durchsuchte Region),
  `hint = "check_region"` und `retryWithRegion` (die übrigen aktivierten Regionen). Das ist eine
  **Anzeigehilfe** und kein Existenznachweis — der Hinweis erscheint auch bei unbekannter Adresse.
- Es gibt **keinen** automatischen Zweitversuch in einer anderen Region. Die Entscheidung liegt
  beim Nutzer.
- Die Claims eines Session-Tokens enthalten `region`. Eine App muss das Token bei der Region
  verwenden, die im Token steht.

---

## 5. Authentisierung, Transport, CORS

### 5.1 Auth-Klassen

| Klasse | Prüfung | Endpunkte |
| --- | --- | --- |
| **Public** | Origin/Referer-Allowlist + CSRF-Double-Submit + Rate-Limit | `POST /register`, `POST /verify-email`, `POST /resend-verification`, `POST /login` |
| **Session** | Session-Cookie **oder** `Authorization: Bearer <session-token>` | `POST /logout`, `GET /session` |
| **ApiKey** | `X-API-Key` **oder** `Authorization: Bearer <api-key>`, konstantzeitverglichen | `GET /session/verify` |
| **Server** | ApiKey **oder** Public-Klasse (Origin-Allowlist) | `POST /token` |
| **Offen** | keine Authentisierung | `GET /regions`, `GET /csrf` |

Für Server-zu-Server-Aufrufe entfallen Origin- und CSRF-Prüfung. Ein API-Key wird **nie** von
Browser-Endpunkten verlangt.

### 5.2 Transport und Body

- `content-type: application/json` ist Pflicht bei jedem Request mit Body → sonst
  `415 unsupported_content_type`.
- Maximale Body-Größe **8 KiB** → darüber `413 payload_too_large`.
- Unbekannte Felder im Body werden ignoriert (vorwärtskompatibel).
- Nur `POST` verändert Zustand. `GET`-Endpunkte sind bis auf das Setzen von Cookies seiteneffektfrei.

### 5.3 CORS

- Erlaubte Origins stehen in der Allowlist der Umgebung. Ein nicht gelisteter Origin erhält
  `403 origin_forbidden`.
- Für gelistete Origins wird `Access-Control-Allow-Credentials: true` gesetzt (Cookie-Transport).
- Wildcard-Origins sind nicht zulässig.

### 5.4 Clients ohne Browser-Kontext

Origin-lose Clients (mobile App, CLI) sind in `v1` **deaktiviert** und erhalten
`403 client_transport_forbidden`. Eine Freigabe wäre eine Betriebsentscheidung mit eigenem
Sicherheitsreview und würde eine neue Vertragsversion ergeben.

---

## 6. Endpunkte

Alle Pfade relativ zu `{API_BASE_PATH}`. Die Beispiele verwenden `/api/v1`.

### 6.1 `POST /register` — Auth: Public

Legt eine **offene Registrierung** an und verschickt einen Aktivierungslink. Es entsteht **kein**
Konto und **kein** Passwort-Hash.

| Feld | Typ | Pflicht | Regel |
| --- | --- | --- | --- |
| `email` | string | ja | getrimmt, kleingeschrieben, 3…254 Zeichen, genau ein `@`, Domain mit Punkt, ASCII |
| `region` | string | nein | Katalogcode; fehlt er, gilt die aufgelöste Region (4.1) |
| `redirect_uri` | string | nein | exakt registriert (10.1); wird in den Mail-Link übernommen |
| `state` | string | nein | 1…128 Zeichen `[A-Za-z0-9._~-]`, wird unverändert zurückgegeben |

```http
202 Accepted
{ "status": "pending_verification", "region": "eu" }
```

**Antwort ist immer `202`** — auch wenn die Adresse bereits ein Konto hat. In diesem Fall wird eine
„Konto existiert bereits"-Mail gesendet und **kein** neuer Token erzeugt. Damit ist die Antwort
kein Existenznachweis.

Fehler: `400 invalid_email` · `400 invalid_redirect_uri` · `403 region_not_enabled` ·
`403 origin_forbidden` · `403 csrf_invalid` · `413 payload_too_large` · `415 unsupported_content_type` ·
`429 rate_limited` · `503 mail_unavailable` (die Registrierung bleibt bestehen und kann über
`/resend-verification` erneut angestoßen werden).

### 6.2 `POST /verify-email` — Auth: Public

Löst den Aktivierungslink ein **und legt dabei das Konto an** — in einem Schritt, mit `status = active`.

| Feld | Typ | Pflicht | Regel |
| --- | --- | --- | --- |
| `token` | string | ja | 43 Zeichen base64url aus dem Mail-Link |
| `password` | string | ja | ≥ konfigurierte Mindestlänge, ≤ 200 Zeichen |
| `region` | string | nein | wie 6.1 |

```http
200 OK
{ "status": "verified", "email": "anna@example.com", "region": "eu" }
```

Der Klartext-Token wird nie gespeichert; verglichen wird `SHA-256(token)`.

Fehler: `400 token_invalid` (unbekannt oder durch einen neueren Link ersetzt) ·
`400 token_expired` · `400 token_used` · `400 weak_password` · `409 account_exists` (parallel
angelegtes Konto) · `403 region_not_enabled` · `429 rate_limited`.

> **Wichtig für Clients:** Der Endpunkt ist **nicht wiederholbar**. Ein zweiter Aufruf mit demselben
> Token liefert `400 token_used`. Ein automatischer Retry nach einem Netzwerkfehler ist deshalb
> **nicht** zulässig; stattdessen muss der Nutzer den Link erneut anfordern (6.3) oder sich
> anmelden.

### 6.3 `POST /resend-verification` — Auth: Public

| Feld | Typ | Pflicht | Regel |
| --- | --- | --- | --- |
| `email` | string | ja | wie 6.1 |
| `region` | string | nein | wie 6.1 |

```http
202 Accepted
{ "status": "pending_verification" }
```

Antwort immer `202`, unabhängig davon, ob eine offene Registrierung oder ein Konto existiert.
Existiert eine offene Registrierung, wird ihr Token **ersetzt** — es gilt immer nur der zuletzt
versendete Link. Limit: ein Versand je Adresse und Zeitfenster → `429 rate_limited`.

### 6.4 `POST /login` — Auth: Public

| Feld | Typ | Pflicht | Regel |
| --- | --- | --- | --- |
| `email` | string | ja | wie 6.1 |
| `password` | string | ja | unverändert, keine Trimmung |
| `region` | string | nein | wie 6.1 |

```http
200 OK
{
  "status": "authenticated",
  "token": "v1.<payload>.<signatur>",
  "expiresAt": "2026-12-10T21:15:00Z",
  "region": "eu",
  "user": { "id": "…", "email": "anna@example.com", "region": "eu", "roles": [], "emailVerifiedAt": "…" }
}
```

Antwortfelder folgen der bestehenden Control-Plane-Auth-API (`status`, `csrf_token`), damit ein
Frontend nur die Basis-URL tauschen muss.

**Cookies:** `Set-Cookie: <SESSION_COOKIE_NAME>=<token>; HttpOnly; Path=/; SameSite=…[; Secure]`
und `Set-Cookie: <CSRF_COOKIE_NAME>=<csrf>; Path=/; SameSite=…[; Secure]` (CSRF-Cookie bewusst
**nicht** `HttpOnly`, weil der Client ihn lesen muss).

**Prüfreihenfolge (verbindlich, weil für Clients beobachtbar):** Rate-Limit → Kontosuche
ausschließlich in der aufgelösten Region → bei unbekannter Adresse Dummy-Hash (Timing-Angleich) →
Sperrprüfung → Hash-Vergleich → Statusprüfung → Erfolg.

Fehler `401 invalid_credentials` enthält immer `region`, `hint: "check_region"` und
`retryWithRegion: string[]`:

```json
{ "error": { "code": "invalid_credentials", "message": "Anmeldung nicht möglich. …",
  "region": "eu", "hint": "check_region", "retryWithRegion": ["world"] } }
```

Weitere Fehler: `403 region_not_enabled` · `403 origin_forbidden` · `403 csrf_invalid` ·
`429 rate_limited` · `429 account_locked` (mit `retryAfterSeconds`) · `503 config_invalid` ·
`403 user_limit_reached` (geschlossene Testphase, `HOME_APP_USER_COUNT`).

**Hosted Login (Muster B), zwei Client-Klassen.** Wer über die HTML-Oberfläche `/login`
mit `redirect_uri` anmeldet, erhält die Session- und CSRF-Cookies der Account-Domain (SSO)
**und** den `303` auf das Rücksprungziel mit `code` und `state`.

- **Server-Client:** tauscht den Code mit `POST /token` und `X-API-Key` (unverändert).
- **Öffentlicher Client (SPA, statische Seite):** schickt beim Login zusätzlich
  `code_challenge` + `code_challenge_method=S256` (PKCE, RFC 7636). Der Code wird dann
  **ohne API-Key** mit `code_verifier` getauscht; ohne passenden Verifier ist er wertlos.
  Fehlt beim Tausch der Verifier, antwortet der Dienst `400 invalid_grant`.

**CSP: `form-action` muss die Rücksprung-Origins enthalten.** Browser prüfen `form-action`
auch für die **Weiterleitung nach einem Formular-POST**. Fehlt die Ziel-Origin, blockieren
sie den Sprung zurück in die aufrufende Anwendung stillschweigend – der Login gelingt
(Cookies gesetzt), die Seite bleibt aber stehen. Die HTML-CSP wird daher zur Laufzeit aus
`APP_REDIRECT_URIS` gebaut:

```text
form-action 'self' https://app-staging.myqr24.com https://www-staging.myqr24.com
```

**CSRF-Renewal.** Wird ein POST wegen fehlendem oder falschem `_csrf` abgelehnt, rendert die
Oberfläche das Formular mit **neuem Token und neuem Cookie** (HTTP 200). Ein zweiter Klick
ist damit sofort möglich; der Client muss nichts weiter tun.




### 6.5 `POST /logout` — Auth: Session

Löscht Session- und CSRF-Cookie (`Max-Age=0`). Kein Body erforderlich.

```http
200 OK
{ "status": "logged_out" }
```

Antwortet **immer** `200`, auch ohne gültige Session — Logout ist damit idempotent und kann
gefahrlos wiederholt werden.

### 6.6 `GET /session` — Auth: Session

Prüft das Token (Cookie oder `Authorization: Bearer`) und lädt den Nutzer aus der Datenbank der
Token-Region.

```http
200 OK
{ "authenticated": true,
  "user": { "id": "…", "email": "…", "region": "eu", "roles": [], "emailVerifiedAt": "…", "status": "active" },
  "expiresAt": "2026-12-10T21:15:00Z" }
```

Fehler: `401 unauthorized` (kein, ungültiges oder abgelaufenes Token — **auch** bei
`status != "active"`) · `503 region_unavailable`.

### 6.7 `GET /session/verify` — Auth: ApiKey

Prüft ein **übergebenes** Token ohne Datenbankzugriff und liefert die Claims. Gedacht für andere
Worker und serverseitige Komponenten.

```http
GET {API_BASE_PATH}/session/verify?token=<session-token>
X-API-Key: <api-key>

200 OK
{ "valid": true, "claims": { "sub": "…", "email": "…", "region": "eu", "roles": [], "iat": 1765…, "exp": 1765…, "jti": "…" } }
```

Ein **ungültiges** Token ist **kein** HTTP-Fehler, sondern:

```json
{ "valid": false, "reason": "expired" | "bad_signature" | "malformed" | "wrong_version" | "not_yet_valid" }
```

Damit kann der Aufrufer „Token ungültig" von „API-Key falsch" unterscheiden.

Fehler: `401 unauthorized` (API-Key fehlt/falsch) · `503 api_key_disabled` (kein Key konfiguriert).

### 6.8 `GET /regions` — Auth: Offen

Katalog für externe Frontends. Ohne Authentisierung, ohne Personenbezug.

```http
200 OK
{ "workerRegion": "eu",
  "regions": [
    { "code": "eu", "label": "Europa", "flag": "🇪🇺", "enabled": true, "dbAvailable": true, "isWorkerRegion": true },
    { "code": "world", "label": "Welt (übrige Regionen)", "flag": "🌍", "enabled": true, "dbAvailable": true, "isWorkerRegion": false }
  ] }
```

`workerRegion` ist die Vorauswahl; `dbAvailable` zeigt, ob die Region aktuell bedienbar ist
(bei `false` antworten ihre Endpunkte `503 region_unavailable`).

### 6.9 `GET /csrf` — Auth: Offen

Bootstrap für Muster A (JSON-Frontend ohne HTML-Seite): setzt das CSRF-Cookie und gibt den Wert im
Body zurück.

```http
200 OK
Set-Cookie: <CSRF_COOKIE_NAME>=<32 Byte base64url>; Path=/; SameSite=…[; Secure]

{ "csrf_token": "…" }
```

Ein vorhandener Wert wird wiederverwendet, solange das Cookie gültig ist. `no-store`, kein
Rate-Limit. Der Endpunkt verändert keinen fachlichen Zustand.

### 6.10 `POST /token` — Auth: Server

Tauscht den Einmal-Code aus der Rückleitung gegen ein Session-Token. Zwei zulässige
Client-Klassen:

| Klasse | Authentisierung | Wann |
| --- | --- | --- |
| Server-Client | `X-API-Key` | Anwendung mit Backend (z. B. TAG-App) |
| Öffentlicher Client | **PKCE** (`code_verifier`) | SPA/statische Seite, kein Secret im Browser |

| Feld | Typ | Pflicht | Regel |
| --- | --- | --- | --- |
| `code` | string | ja | 43 Zeichen base64url aus `?code=` |
| `redirect_uri` | string | ja | muss dem bei der Ausstellung gespeicherten Wert **exakt** entsprechen |
| `code_verifier` | string | bei PKCE | 43…128 Zeichen aus `[A-Za-z0-9-._~]`; `BASE64URL(SHA-256(verifier))` muss der gespeicherten `code_challenge` entsprechen |

```http
POST {API_BASE_PATH}/token
X-API-Key: <api-key>            # Server-Client
{ "code": "…", "redirect_uri": "https://app.myqr24.com/auth/callback" }

POST {API_BASE_PATH}/token
{ "code": "…", "redirect_uri": "https://www.myqr24.com/auth/callback",
  "code_verifier": "<43…128 Zeichen>" }        # PKCE, kein API-Key

200 OK
{ "status": "authenticated", "token": "v1.<payload>.<signatur>", "expiresAt": "…",
  "region": "eu", "user": { "id": "…", "email": "…", "region": "eu", "roles": [], "emailVerifiedAt": "…" } }
```

Prüfreihenfolge: Auth-Klasse (API-Key **oder** PKCE) → `redirect_uri` exakt →
`SHA-256(code)` gegen den gespeicherten Hash (konstantzeitig) → PKCE-Vergleich →
Verbrauch/Ablauf → Code als verbraucht markieren (Challenge löschen) und Token ausstellen.

Fehler: `400 invalid_grant` (PKCE fehlt/falsch) · `400 invalid_redirect_uri` ·
`400 code_invalid` · `400 code_expired` · `400 code_used` · `401 unauthorized` ·
`503 api_key_disabled` · `503 config_invalid`.

> Der Code ist **einmalig**. Ein zweiter Tausch — auch nach einem Timeout — wird abgelehnt
> (mit PKCE `400 invalid_grant`, weil die Challenge mit dem ersten Tausch gelöscht wurde).
> Die App muss dann eine neue Rückleitung anstoßen.

---

## 7. Fehlerform und Fehlercode-Katalog

```json
{ "error": { "code": "invalid_credentials", "message": "E-Mail oder Passwort ist nicht korrekt." } }
```

`code` ist der stabile Teil des Vertrags; `message` ist eine deutschsprachige, neutrale Meldung für
Endnutzer und **darf sich jederzeit ändern**. Clients werten ausschließlich `code` (und die
Zusatzfelder `region`, `hint`, `retryWithRegion`, `retryAfterSeconds`) aus.

| Code | HTTP | Bedeutung |
| --- | --- | --- |
| `invalid_request` | 400 | Body fehlt, ist kein JSON oder hat falsche Typen |
| `invalid_email` | 400 | E-Mail nicht verwertbar |
| `weak_password` | 400 | Passwort zu kurz oder zu lang |
| `token_invalid` | 400 | Aktivierungslink unbekannt oder ersetzt |
| `token_expired` | 400 | Aktivierungslink abgelaufen |
| `token_used` | 400 | Aktivierungslink bereits eingelöst |
| `invalid_redirect_uri` | 400 | `redirect_uri` fehlt, nicht registriert oder abweichend |
| `code_invalid` | 400 | Einmal-Code unbekannt |
| `invalid_grant` | 400 | PKCE-Prüfung fehlgeschlagen (Verifier fehlt/falsch, Challenge verbraucht) |
| `code_expired` | 400 | Einmal-Code abgelaufen |
| `code_used` | 400 | Einmal-Code bereits getauscht |
| `unauthorized` | 401 | fehlende/ungültige Session oder API-Key |
| `invalid_credentials` | 401 | Login fehlgeschlagen (neutral, mit `region` + `hint` + `retryWithRegion`) |
| `region_not_enabled` | 403 | Region nicht im Katalog oder deaktiviert |
| `origin_forbidden` | 403 | Origin/Referer nicht in der Allowlist |
| `csrf_invalid` | 403 | CSRF-Token fehlt oder passt nicht |
| `client_transport_forbidden` | 403 | origin-loser Client bei `browser-only` |
| `user_limit_reached` | 403 | geschlossene Testphase voll (`HOME_APP_USER_COUNT`), Feld `limit` |
| `not_found` | 404 | unbekannte Route |
| `method_not_allowed` | 405 | Methode auf bekannter Route nicht erlaubt |
| `account_exists` | 409 | Aktivierung trifft auf ein bestehendes Konto |
| `payload_too_large` | 413 | Body > 8 KiB |
| `unsupported_content_type` | 415 | kein `application/json` |
| `rate_limited` | 429 | Anfrage-Limit überschritten (mit `Retry-After`) |
| `account_locked` | 429 | Konto temporär gesperrt (mit `retryAfterSeconds`) |
| `internal_error` | 500 | unerwarteter Fehler (Details nur im Log) |
| `config_invalid` | 503 | Konfiguration oder Secret ungültig |
| `mail_unavailable` | 503 | Mailversand fehlgeschlagen |
| `region_unavailable` | 503 | keine Datenbank für die Region (kein Fallback) |
| `api_key_disabled` | 503 | API-Key nicht konfiguriert |

**Neue Codes** können jederzeit hinzukommen. Clients müssen unbekannte Codes als generischen Fehler
behandeln (Anzeige von `message`), nicht als Absturz.

---

## 8. Rate-Limits und Idempotenz

### 8.1 Rate-Limits

- Begrenzt wird je Aktion und Client: `register`, `login`, `verify`, `resend`.
- Überschreitung → `429 rate_limited` mit `Retry-After` (Sekunden bis Fensterende).
- Für `resend-verification` gilt zusätzlich ein Versandlimit je E-Mail-Adresse und Zeitfenster.
- Zusätzlich existiert eine Kontosperre nach mehreren Fehlversuchen: `429 account_locked` mit
  `retryAfterSeconds`. Sie ist **unabhängig** vom IP-Limit und betrifft nur ein Konto.

Clients sollen `Retry-After` auswerten statt in festen Intervallen erneut zu senden.

### 8.2 Idempotenz — verbindlich für Client-Implementierungen

| Endpunkt | Wiederholbar? | Verhalten |
| --- | --- | --- |
| `POST /register` | **ja**, zustandskonvergent | Antwort immer `202`; ein erneuter Aufruf rotiert den Token der offenen Registrierung, sodass nur der zuletzt versendete Link gilt |
| `POST /resend-verification` | **ja**, zustandskonvergent | Antwort immer `202`; jeder Aufruf entwertet den vorherigen Link |
| `POST /verify-email` | **nein** | zweiter Aufruf mit demselben Token → `400 token_used`; **kein** automatischer Retry |
| `POST /login` | **ja** | bei Erfolg neues Token (neue `jti`), keine fachliche Zustandsänderung außer Zählern |
| `POST /logout` | **ja** | immer `200`, auch ohne Session |
| `GET /session`, `/regions`, `/csrf` | **ja** | seiteneffektfrei (`/csrf` setzt lediglich ein Cookie) |
| `GET /session/verify` | **ja** | reine Prüfung |
| `POST /token` | **nein** | Code wird verbraucht; zweiter Tausch → `400 code_used` |

**Konsequenz für Apps:** Retry-Logik ist nur bei `5xx`, `429` und Netzwerkfehlern **vor** dem
Absenden zulässig — nicht nach einem `POST /verify-email` oder `POST /token`, deren Antwort
verloren gehen kann. Für diese beiden Endpunkte gilt: Ergebnis prüfen, sonst Nutzer informieren.

### 8.3 Kein Idempotenzschlüssel

`v1` unterstützt keinen `Idempotency-Key`-Header. Die oben genannten Endpunkte sind durch ihre
Semantik abgesichert (Konvergenz bzw. Einmaligkeit), nicht durch Client-Keys.

---

## 9. Caching und Antwort-Header

Alle Antworten tragen:

```text
cache-control: no-store
x-content-type-options: nosniff
referrer-policy: no-referrer
x-frame-options: DENY
cross-origin-opener-policy: same-origin
```

- **Kein** Response-Caching. Clients und Zwischenschichten dürfen Antworten nicht speichern; die
  Header verbieten es bereits.
- Der regionale Zuordnungscookie (`myqr24_account_region`) ist kein Geheimnis und enthält keinen
  Personenbezug.
- Session- und CSRF-Cookies sind **keine** API-Antwortfelder, außer bei `/login`, `/csrf` und
  `/logout` (dort als `Set-Cookie`).

---

## 10. Rückleitung in die aufrufende App (Muster B)

Der Hauptweg für Apps mit eigenem Backend. Der Nutzer meldet sich auf der Account-Domain an; die App
erhält **nie** das Passwort, sondern einen kurzlebigen Einmal-Code.

### 10.1 Registrierte Rücksprungziele

| Parameter | Regel |
| --- | --- |
| `redirect_uri` | muss **exakt** (Zeichen für Zeichen, inklusive Schema, Host, Pfad) in der Allowlist der Umgebung stehen. Kein Präfix-, Suffix- oder Wildcard-Vergleich. Unbekannt → `400 invalid_redirect_uri` |
| `state` | opak, 1…128 Zeichen `[A-Za-z0-9._~-]`, wird unverändert zurückgegeben. Prüfung des Werts ist Aufgabe der aufrufenden App |

Beide Werte werden über alle Formulare hinweg mitgeführt und in den Aktivierungslink aufgenommen.
Eine leere Allowlist deaktiviert Muster B vollständig.

### 10.2 Ablauf

```text
1. App    → GET  https://account…/login?redirect_uri=https://app…/auth/callback&state=<opaque>
2. Nutzer meldet sich an (HTML) oder registriert sich
3. Account → 303  https://app…/auth/callback?code=<43 Zeichen>&state=<unverändert>
4. App-Backend → POST {API_BASE_PATH}/token   (X-API-Key, code, redirect_uri)
5. Account → 200  { token, expiresAt, region, user }
```

Regeln:

- **Das Session-Token erscheint nie in einer URL** — nur der kurzlebige, einmalige Code.
- Der Code ist an die `redirect_uri` gebunden, mit der er ausgestellt wurde.
- Der Code wird beim Tausch verbraucht, auch wenn die Antwort die App nicht erreicht
  (siehe 8.2 — kein automatischer Retry).
- Der Tausch erfolgt serverseitig. Ein API-Key im Browser ist ein Vertragsbruch.
- Derselbe Mechanismus gilt für die Aktivierung: `GET /verify?token=…&redirect_uri=…&state=…`
  liefert nach erfolgreicher Passwortvergabe direkt einen Code an die App.

### 10.3 Muster A (JSON-Frontend ohne Rückleitung)

Für SPAs im gleichen CORS-Kontext: `GET /csrf` → `POST /login` mit `x-csrf-token` und
`credentials: "include"` → Bearer-Token im Speicher der App halten und bei eigenen Aufrufen
mitsenden. Das Token gehört nicht in `localStorage`, wenn es vermeidbar ist.

---

## 11. Browserseitige Einstiegspunkte

Diese HTML-Routen gehören zum Vertrag, weil Konsumenten dorthin **redirecten** — nicht, weil ihre
Gestaltung zugesichert wäre. Markup, CSS und Texte dürfen sich ändern.

| Route | Zweck | Parameter |
| --- | --- | --- |
| `GET /login` | Anmeldeformular; leitet mit gültiger Sitzung nach `/account` um | `redirect_uri`, `state`, `region`, `activated=1` |
| `GET /register` | Registrierung (nur E-Mail) | `redirect_uri`, `state`, `region` |
| `GET /verify` | ohne `token`: Hinweis + Formular für neuen Link; mit `token`: Passwortformular | `token`, `pending=1`, `redirect_uri`, `state`, `region` |
| `GET /account` | Kontodarstellung (nur direkter Login) | `region` |

Zusicherungen: kein JavaScript erforderlich, keine externen Ressourcen, `Cache-Control: no-store`,
`X-Frame-Options: DENY`. Ein `303` nach erfolgreichem POST verhindert doppelte Absendung.

---

## 12. Session-Token

### 12.1 Format

```text
v1.<payload-base64url>.<hmac-signatur-base64url>
```

`payload` ist JSON mit den Claims:

| Claim | Typ | Bedeutung |
| --- | --- | --- |
| `sub` | string | Konto-ID (Pseudonym) |
| `email` | string | Adresse zum Zeitpunkt der Ausstellung |
| `region` | string | Region, in der das Konto liegt — **verbindlich** für alle Folgeaufrufe |
| `roles` | string[] | immer vorhanden, bei regulären Konten `[]` |
| `iat` / `exp` | number | Ausstellung / Ablauf (Sekunden) |
| `jti` | string | Eindeutigkeit der Ausstellung |

Es gibt **kein** `alg`-Feld und keine wählbare Signaturfamilie: Das Verfahren ist fest.

### 12.2 Prüfung durch andere Apps

Zwei zulässige Wege:

1. **Ohne Netzwerk**: dasselbe Prüfmodul (`verifySessionToken`) mit demselben Secret verwenden. Es
   benötigt **keine** Datenbank. Fehlerfälle: `malformed`, `wrong_version`, `bad_signature`,
   `expired`, `not_yet_valid`; die Funktion wirft nie.
2. **Mit Netzwerk**: `GET /session/verify?token=…` mit API-Key (6.7). Liefert `{ valid, claims }`
   oder `{ valid: false, reason }`.

Beide prüfen identisch, weil das Secret die einzige Vertrauensquelle ist.

### 12.3 Grenzen

Ein Token bestätigt **Identität und Region**, nicht Berechtigungen für Fachdaten. `roles` ist eine
Transportform für spätere Modelle; `v1` kennt keine Rollenverwaltung, und ein leeres Array ist der
Normalfall. Ein Token bleibt nach einem Logout bis zum Ablauf kryptografisch gültig — Apps, die
sofortige Sperrwirkung brauchen, prüfen zusätzlich `GET /session` (dort wird der Kontostatus
gegen die Datenbank geprüft).

---

## 13. Testreferenzen

Der Vertrag ist durch die Testsuite des Repos abgedeckt (`npx vitest run`, 11 Dateien):

| Kapitel | Testdatei |
| --- | --- |
| § 6.1–6.3 Registrierung, Aktivierung, Resend | `test/api-register.test.mjs` (ACC-TC-API-001…010) |
| § 6.4–6.6 Login, Logout, Session | `test/api-login.test.mjs` (ACC-TC-API-008…014, LOGIN-001/002/004) |
| § 6.10, § 10 Code-Tausch Muster B | `test/integration.test.mjs` (ACC-TC-INT-001…010) |
| § 4 Regionen | `test/regions.test.mjs` (ACC-TC-REGION-001…008) |
| § 2 Basis-Pfad und Konfiguration | `test/config.test.mjs` (ACC-TC-CFG-001…005) |
| § 5.1–5.4, § 7 Herkunft, CSRF, Dispatch | `test/security.test.mjs` (ACC-TC-SEC-001…003, DISP-001…004) |
| § 12 Session-Token | `test/session-token.test.mjs` (ACC-TC-TOKEN) |
| § 6.2 Passwortregeln | `test/password.test.mjs` (ACC-TC-PWD) |
| § 8.2 Idempotenz auf Schemaebene | `test/schema.test.mjs` (ACC-TC-SCHEMA-001…007) |
| § 2 Secrets und Bindungen | `test/secrets.test.mjs` |
| § 11 Browserseitige Einstiegspunkte | `test/ui.test.mjs` (ACC-WP-10) |

---

## 14. Offene Punkte und reservierte Namensräume

| Punkt | Stand |
| --- | --- |
| Production-Host `account.myqr24.com` | vertraglich vorgesehen, Deployment noch nicht erfolgt |
| `/api/v1/account/...` auf dem TAG-Host | im Routing-Vertrag der TAG-Edge-APIs als Account-Namensraum reserviert. Dieser Vertrag liefert `/api/v1/...` auf der Account-Domain. Wie der TAG-Host dorthin auflöst (eigener Host, Proxy, Service-Binding), ist **nicht** Teil von v1 und dort zu regeln |
| Rollenverwaltung | `roles` ist immer vorhanden, aber es gibt keine API zum Setzen |
| Passwort zurücksetzen | nicht in v1 |
| Muster C (origin-lose Clients) | deaktiviert (5.4) |
| OpenAPI-Datei | bewusst nicht in v1 — die Markdown-Form ist die Lesequelle; eine maschinenlesbare Datei wäre ein abgeleitetes Artefakt und müsste gegen diesen Vertrag geprüft werden |
| Kontolöschung, Datenexport | nicht in v1 |

---

## 15. Kompatibilität und Versionierung

- Die Version steht im Dateinamen (`account-api-v1.md`). Eine neue Version entsteht bei
  **breaking changes**: Entfernen oder Umbenennen von Feldern, Änderung des Statuscodes je Code,
  neue Pflichtfelder, geänderte Auth-Klassen.
- **Nicht** breaking und ohne neue Version zulässig: neue Endpunkte, neue Fehlercodes, neue
  optionale Felder, zusätzliche Felder in Antworten, geänderte `message`-Texte.
- Clients müssen unbekannte Felder ignorieren und unbekannte Fehlercodes generisch behandeln
  (Anzeige von `message`), nicht als Absturz.
- Dieses Dokument wird **vor** der Implementierung geändert; die Änderung von Spezifikation und
  Code erfolgt im selben Commit.

### Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| `v1` | 2026-12-12 | Erste Fassung: 10 Endpunkte, 28 Fehlercodes, Muster A und B, Session-Token, Region-Modell |
