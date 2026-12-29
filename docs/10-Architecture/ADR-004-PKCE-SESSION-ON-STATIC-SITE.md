# ADR-004: PKCE statt Cookie-Übernahme für die statische Startseite

**Status:** Accepted
**Datum:** 2026-12-11
**Entscheidung:** Die Startseite (`myqr24-home`, Cloudflare Pages) meldet Nutzer über
**Authorization Code + PKCE (S256)** an. Sie hält kein Secret, setzt keine eigenen Cookies und
liest den Konto-Zustand mit einem Bearer-Token aus der account-app.
**Betroffene Dokumente:** `apps/account-app/docs/Account-Specification.md` (§6.4, §15.2),
`apps/account-app/docs/account-api-v1.md` (§6.10), `apps/home-app/docs/Plattform-Spezifikation.md`
(Kapitel 5), `apps/home-app/docs/Umsetzungsplan.md`, `apps/home-app/README.md`

## Kontext

Die Startseite ist ein rein statisches Pages-Projekt: keine Bindings, keine Secrets, kein
Server-Code. Gleichzeitig soll sie nach dem Login den angemeldeten Zustand zeigen (Konto-Chip,
„Meine Tags", „Abmelden").

Zwei Wege standen zur Debatte:

1. **Cookie-Übernahme:** Die account-app setzt beim gehosteten Login ihre Cookies, die
   Startseite liest `GET /session` mit `credentials: include`.
2. **PKCE:** Die Startseite schickt eine `code_challenge`, bekommt einen Einmal-Code zurück und
   tauscht ihn im Browser gegen ein Token.

Weg 1 funktioniert nur, wenn beide Hosts **dieselbe Site** sind (`myqr24.com`). Auf
`<projekt>.pages.dev` oder einer fremden Domain werden `SameSite=Lax`-Cookies nicht gesendet –
der Konto-Zustand bleibt dort unsichtbar, ohne Fehlermeldung. Zusätzlich wäre die Anzeige an
ein Cookie gebunden, das die Startseite selbst nie kontrolliert.

## Entscheidung

1. **PKCE (RFC 7636, S256)** ist der Weg für Browser-Clients. Der Verifier entsteht im Browser
   (`crypto.getRandomValues`, 32 Byte), die Challenge ist `base64url(SHA-256(verifier))`.
2. Die account-app speichert die Challenge zum Einmal-Code (`account_pkce_challenges`) und
   verlangt beim Tausch `POST /token` den Verifier. **Kein API-Key im Browser.**
3. Das Token liegt im `sessionStorage` (Tab-Lebensdauer), nicht im `localStorage`.
4. Die account-app führt weiterhin ihre eigene Session (Cookies) – das ist SSO für
   `account.myqr24.com`, nicht Voraussetzung für die Startseite.
5. `GET /api/v1/session` akzeptiert Cookie **oder** `Authorization: Bearer`.

## Konsequenzen

**Positiv**

- Funktioniert unabhängig von der Site-Grenze (auch auf `pages.dev`), keine Cookie-Abhängigkeit.
- Kein Secret in einem statischen Projekt; der API-Key bleibt Server-Clients vorbehalten.
- Ein abgefangener Code ist ohne Verifier wertlos; der Code bleibt an `redirect_uri` gebunden.
- Standardverfahren, in der Spezifikation und im API-Vertrag dokumentiert.

**Negativ / Risiken**

- Das Token ist für JavaScript lesbar. Schutz: strikte CSP (`script-src 'self'`, kein Inline-JS),
  keine Drittanbieter-Skripte, kurze Laufzeit (12 h) und Ablage nur im `sessionStorage`.
- „Abmelden" muss zwei Dinge tun: Token löschen **und** die IdP-Session beenden
  (`/api/v1/logout`).
- Ohne JavaScript ist keine Anmeldung möglich (die Seite selbst bleibt vollständig lesbar).
- Der Rücksprung braucht die Seite `/auth/callback`; ein serverseitiger Redirect würde den
  Code-Tausch unmöglich machen.

**Verworfene Alternativen**

| Alternative | Warum nicht |
| --- | --- |
| Cookie-Übernahme (Weg 1) | bricht auf `pages.dev`/Cross-Site still; Konto-Chip bliebe unsichtbar |
| BFF/Pages Function mit API-Key | mehr Infrastruktur und Secret-Handling; für eine reine Anzeige nicht nötig |
| Kein Konto-Zustand auf der Startseite | Nutzer erwartet nach dem Login eine sichtbare Bestätigung |

**Verwandte Entscheidungen:** ADR-003 (Edge-first), `D-1` (Pages), `D-44` (Staging-Domain).
