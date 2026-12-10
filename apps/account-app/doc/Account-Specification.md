
Erstelle eine vollständige, saubere Basisversion einer Cloudflare-Worker-Anwendung (`account-app`) in JavaScript/TypeScript für meine lokale Entwicklungsumgebung (Wrangler), inklusive D1-Datenbank-Schema, schlanker Frontend-UI (Login, Registrierung, E-Mail-Verifikation), JSON-API mit API-Key-Schutz, signiertem Session-Token und SMTP-Versand über Port 465 (`worker-mailer`).

### 1. Kernfunktionen & Architektur

- **Laufzeitumgebung:** Cloudflare Worker mit **D1-Binding** (`DB`), **ohne KV-Mapping** über E-Mail-Hash.
- **UI & API in einem Worker (sauber getrennt):**
  - Schlanke, funktionale HTML/CSS/JS-Seiten direkt vom Worker ausgeliefert (z. B. `/login`, `/register`, `/verify` bzw. eine übersichtliche Account-Seite) für Registrierung, Login und E-Mail-Verifikation.
  - JSON-API-Endpunkte für die Kernprozesse:
    - `POST /api/v1/register`: Legt einen neuen Nutzer mit gehashtem Passwort (`PBKDF2` via Web Crypto API mit zufälligem Salt) und Status `unverified` in D1 an, erzeugt einen Verifikations-Token und sendet eine Bestätigungs-E-Mail über `no-reply@myqr24.com`.
    - `POST /api/v1/verify-email` (und/oder `GET /verify?token=...`): Prüft den Verifikations-Token (inkl. Ablaufzeit und Einmal-Nutzung) und markiert die E-Mail-Adresse in D1 als verifiziert (`email_verified_at` / Status `active`).
    - `POST /api/v1/login`: Prüft E-Mail + Passwort gegen D1 (und ob die E-Mail verifiziert ist), gibt bei Erfolg ein **kryptografisch signiertes Session-Token** (z. B. HMAC-SHA256-signiertes Token / JWT mit `sub`/`user_id`, `email`, `iat`, `exp`) zurück.
- **Unabhängige Token-Prüfung in einem zweiten Worker:**
  - Stelle ein separates, wiederverwendbares Validierungs-Modul (`verifySessionToken(token, secret)`) bereit, das **ohne D1-Zugriff** allein über das geteilte Secret (`SESSION_SIGNING_SECRET`) prüft, ob das Token gültig signiert, nicht abgelaufen (`exp`) und unverfälscht ist – inklusive kurzem Beispiel für einen zweiten Cloudflare Worker.

### 2. API-Key-Schutz für verschiedene Frontends

- Geschützte API-Aufrufe (z. B. von externen/anderen Frontends oder Workers) müssen einen API-Key übergeben (z. B. Header `X-API-Key` oder `Authorization: Bearer ...` – klar dokumentiert und mit zeitkonstantem Vergleich geprüft).
- Der API-Key wird **als Secret direkt in diesem Worker** verwaltet (`env.FRONTEND_API_KEY` – kein globales Account-Secret voraussetzen; ggf. Unterstützung für mehrere Keys über JSON/kommaseparierte Variable optional dokumentieren).
- **Wichtig für Browser-UI vs. API-Key:** Erkläre klar, wie Browser-Frontends und andere Frontends den API-Key nutzen bzw. wie CORS (`Access-Control-Allow-Origin`, Preflight `OPTIONS`) sauber konfiguriert wird, damit Geheimnisse nicht unbedacht im öffentlichen Client-Code landen.

### 3. E-Mail-Verifikation via SMTP (Port 465 / Dogado)

- Nutze für den SMTP-Versand über `cloudflare:sockets` die Bibliothek `worker-mailer` (prüfe die aktuelle Syntax/API in der Dokumentation und halte den Versand in einem eigenen Mail-Helper gekapselt).
- **Konfiguration & Secrets im Worker:**
  - `SMTP_PASSWORD` als **Secret** (`wrangler secret put SMTP_PASSWORD`).
  - Postfach-Einstellungen und Absender **konfigurierbar** über `wrangler.toml` / `[vars]` bzw. `env`:
    - Host: `web218.dogado.net`
    - Port: `465` (`secure: true`)
    - Username / Absender: `no-reply@myqr24.com` (konfigurierbar über `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `MAIL_FROM`)
    - `authType: "plain"` (bzw. wie in `worker-mailer` für Port 465 vorgesehen).
- Baue einen sauberen Fallback bzw. klare Fehlermeldungen ein, falls in der lokalen Entwicklungsumgebung noch kein echtes SMTP-Secret gesetzt ist.

### 4. D1-Datenbank-Schema (`schema.sql`)

Erstelle ein sauberes SQLite/D1-Schema für:

- `users` (`id`, `email` UNIQUE, `password_hash`, `password_salt`, `email_verified_at`, `status`, `created_at`)
- `email_verifications` (`id`, `user_id`, `token_hash` UNIQUE, `expires_at`, `used_at`, `created_at`)

### 5. Ausgabeformat

Bitte liefere:

1. Die komplette Projektstruktur (`wrangler.toml`, `schema.sql`, `package.json` mit `worker-mailer`, Worker-Code, Token-Verifier-Modul, Frontend-UI).
2. Alle Dateien vollständig und ohne Platzhalter-Kommentare wie `// TODO`.
3. Eine kurze Anleitung für das lokale Setup (`npm install`, D1 lokal anlegen/migrieren, `.dev.vars` / Secrets setzen, `wrangler dev`).
