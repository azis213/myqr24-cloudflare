# Architektur der `tag-app`

**Status:** Implementierter React-Staging-MVP plus lokaler D1-/Access-v1-Slice
**Stand:** 2026-10-31
**Geltungsbereich:** `apps/tag-app` – öffentliche myQR24 TAG-Ansicht auf Cloudflare Pages
**Ergänzt:** [Cloudflare-native PWA-Komponente](CLOUDFLARE_PWA_COMPONENT.md)

---

## 1. Zweck und Einordnung

Die `tag-app` ist die öffentliche, browserseitige Zielanwendung nach einem erfolgreichen NFC- oder QR-Scan. Sie stellt aktuell einen kleinen **öffentlichen Vault-MVP** bereit und dient zugleich als sichtbare Staging-Testoberfläche für die Edge-Weiterleitung.

Der aktuelle MVP ist bewusst keine vollständige Fachanwendung:

- die React-PWA bleibt die öffentliche `/tag/{tagId}`-Oberfläche; lokale Fixtures sind ein expliziter Testmodus, der normale Browserpfad verwendet den serverseitigen D1-/Access-Vertrag;
- keine Owner-Verwaltung, Anmeldung oder Sessions;
- keine öffentlich zugänglichen R2-Objekte; die Application API gibt nach Tokenprüfung nur autorisierte Content-JSONs und später kurzlebige Medien-URLs aus;
- lokale D1-/privat-R2-/Service-Binding-Verträge, aber kein Deployment und keine realen Ressourcenmutationen;
- keine privaten Inhalte und keine Kundendaten;
- keine Berechtigungsentscheidung im Browser.

Die ausführliche Zielarchitektur für die spätere PWA, die autoritative Application API sowie D1, R2, Durable Objects und weitere Features steht in [`CLOUDFLARE_PWA_COMPONENT.md`](CLOUDFLARE_PWA_COMPONENT.md). Dieses Dokument beschreibt dagegen den **tatsächlich umgesetzten Stand** und die verbindlichen Grenzen für seine Weiterentwicklung.

---

## 2. Verantwortung im Gesamtsystem

```text
NFC-/QR-Scan
    │
    ▼
https://s.qr4.uk/t/{tagId}
    │
    ▼
Cloudflare Edge Router
- Host, Pfad und TAG-ID validieren
- Feistel-/HMAC-Prüfung
- Range- und Feature-Auflösung aus Routing-KV
- signierter Redirect auf feste Zielroute
    │
    ▼
Pages-Fassade · Worker myqr24-tag-app-edge-staging
https://app-staging.myqr24.com/tag/{tagId}
/tag/* → Pages-Production-Deployment, /api/* → Application API
    │
    ▼
React-PWA
- öffentliche Staging-Ansicht laden und darstellen
- keine fachliche Autorisierung
- keine Secrets und keine privaten Inhalte
```

### 2.1 Verantwortungsgrenze zum Edge Router

Der Edge Router bleibt die autoritative Komponente für die öffentliche Scan-Auflösung. Die `tag-app` darf nicht versuchen:

- Feistel- oder HMAC-Prüfungen zu wiederholen oder eigene Tag-IDs zu erzeugen;
- Redirect-Signaturen (`exp`, `sig`) selbst zu prüfen oder auszustellen;
- auf Routing-KV zuzugreifen;
- aktive Ranges, Feature-Zuweisungen oder Scan-Hosts fachlich zu entscheiden;
- Staging-/Production-Separation im Browser durchzusetzen.

Die App erhält eine URL und rendert ausschließlich einen öffentlichen View. Später muss die Application API die öffentliche Tag-ID unabhängig vom Edge Router erneut gegen die autoritativen Anwendungsdaten prüfen.

### 2.2 Verantwortungsgrenze zur späteren Application API

Der Browser ist nie eine Autoritätsinstanz für Sichtbarkeit oder Berechtigung. Die spätere API übernimmt insbesondere:

- Prüfung, ob ein Tag existiert und für die öffentliche Ansicht freigegeben ist;
- Auswahl ausschließlich autorisierter öffentlicher Inhalte;
- Owner-, Besucher- und Empfänger-Sessions;
- private Inhalte, Uploads, Freigaben, Moderation und Audit;
- Lost & Found, Chat, Guestbook, Check-ins, Collections und Campaigns.

Die `tag-app` ist so geschnitten, dass der lokale Datenadapter später ersetzt werden kann, ohne den View-Vertrag und die Darstellungslogik grundlegend umzubauen.

---

## 3. Laufzeit, Deployment und öffentliche URLs

| Bereich | Aktueller Stand |
| --- | --- |
| Framework | React 19 mit TypeScript |
| Build | Vite |
| Deployment | Cloudflare Pages, **Production**-Deployment |
| Staging-Pages-Projekt | `myqr24-staging-test-pwa` |
| Production-Branch | `staging` (Deploy nur mit `--branch staging`) |
| ausliefernde Pages-Domain | `https://myqr24-staging-test-pwa.pages.dev` |
| öffentliche TAG-Route | `/tag/{tagId}` |
| Staging-Fassade (öffentlich) | `https://app-staging.myqr24.com/tag/{tagId}` |
| Preview-Alias (nicht Ziel der Fassade) | `https://main.myqr24-staging-test-pwa.pages.dev` |
| Produktion | separates Pages-Projekt und eigene Custom Domain, noch nicht eingerichtet |

### 3.1 Deployment-Befehl

Der deploybare PWA-Build wird aus `apps/tag-app` erzeugt und als **Production**-Deployment hochgeladen:

```sh
npm run deploy:staging
```

Das Skript führt aus:

```sh
npm run build
wrangler pages deploy dist --project-name myqr24-staging-test-pwa --branch staging --commit-dirty=true
```

> **`--branch` ist Pflicht, nicht Kosmetik.** Ohne `--branch` verwendet
> `wrangler pages deploy` den aktuellen Git-Branch. Der Production-Branch dieses
> Pages-Projekts ist `staging`; ein Deploy aus `main` entsteht deshalb als
> **Preview** unter `https://main.myqr24-staging-test-pwa.pages.dev`, während
> `https://myqr24-staging-test-pwa.pages.dev` unverändert bleibt. Genau das war
> die Ursache von APP-BLK-001: Der Scan-Redirect war korrekt, die Fassade zeigte
> aber weiterhin die alte statische Testseite. Staging braucht kein
> Preview-Deployment. Wie man bewusst auf Preview zurückstellt, steht als
> Kommentar bei `PAGES_ORIGIN` in
> [`apps/tag-app/wrangler.app-edge.toml`](../../apps/tag-app/wrangler.app-edge.toml).
>
> Ein `200` auf `/assets/index-*.js` beweist nichts: Für unbekannte Assets
> antwortet die Pages-Domain mit dem SPA-Fallback (`200 text/html`). Der
> Read-back muss deshalb den `Content-Type` prüfen.

Der kontrollierte Weg mit Read-back ist `test/20-test-staging/deploy-pages-staging.ps1`. Es erzwingt `--branch staging`, prüft nach dem Upload die Production-Domain und die Fassade (`<title>myQR24 TAG</title>`, echtes `/assets/index-*.js` mit `application/javascript`) und bricht ab, wenn noch die alte Shell erscheint.

Die Details zur Scan-Domain, DNS, Worker-Route und der noch kontrolliert ausstehenden Umstellung des KV-Redirect-Ziels stehen in [`CLOUDFLARE_DNS_AND_TLS_CONFIGURATION.md`](CLOUDFLARE_DNS_AND_TLS_CONFIGURATION.md).

### 3.2 React Pages Deep Links und Access-API

`public/_redirects` liefert `/tag/*` als React-App-Shell aus; die übrigen SPA-Routen (`/`, `/tests`) beantwortet Cloudflare Pages für dieses Projekt ohnehin mit der Shell (`200 text/html`, auch beim Direktaufruf und Neuladen). Der Edge Router übergibt bei einem internen Scan kurzlebig signierte Bootstrapparameter (`mode`, Access- und Contentrevision, Nonce, Ablauf). React verwendet sie nur als UI-Hinweis und lässt sie durch die Access-API erneut prüfen, bevor Content geladen wird.

> **Kein `200`-Rewrite für eine exakte Route anlegen** (z. B. `/tests /index.html 200`): Pages normalisiert einen solchen Rewrite auf die Wurzeldatei und antwortet mit `308 Location: /` — der Direktaufruf landet dann auf der Startseite. Belegt am 2026-12-09; `/tag/*` ist als Wildcard nicht betroffen.

Content-JSONs liegen privat unter einem aus dem numerischen TAG-PK abgeleiteten Pfad, z. B. `content/v1/tags/{tagNumericId}/tag-rev{revision}.json` und `content/v1/tags/{tagNumericId}/elements/{contentElementId}/element-rev{revision}.json`. Die Base36-ID ist nur Such-/Anzeigeinformation und nicht Teil des Storage-Keys. Die PWA erhält die Inhalte erst nach einer `HttpOnly`-Session. R2-Keys, PINs, Pepper, Ownerdaten und Presigned URLs erscheinen nicht im App-Bootstrap oder dauerhaftem Browser-Speicher.

---

## 4. Öffentliche Routen und Nutzerfluss

| Route | Komponente | Zweck |
| --- | --- | --- |
| `/` | `HomePage` | Staging-Startseite: Einordnung, Installationshinweis und Verweis auf die Testseite |
| `/tests` | `TestsPage` | Staging-Testfälle als Links auf die Scan-Domain, mit Rückweg zur Startseite |
| `/tag/:tagId` | `TagPage` | Öffentliche Vault-Ansicht eines TAGs |
| jede andere Route | `Navigate` | Weiterleitung auf `/` |

Der Header trägt den Linkbutton „Tests“ (`NavLink` auf `/tests`, aktiv markiert), der Footer den Installationsstatus. Beides liegt in der Shell, also außerhalb der `<Routes>`: Der Status ist damit auf Startseite, Testseite und jeder TAG-Ansicht sichtbar.

### 4.1 Erfolgreicher Staging-Flow

```text
1. Scanner öffnet https://s.qr4.uk/t/{tagId}
2. Edge Router validiert den Scan, liest die minimale D1-Routingprojektion und folgt externem Ziel oder internem React-Bootstrap.
3. Browser folgt dem Redirect auf /tag/{tagId} der Pages-App.
4. React prüft den Bootstrap serverseitig über die Access-API und erhält eine kurzlebige Access-Session oder ausschließlich den PIN-/Login-Dialog.
5. Erst mit gültiger Session lädt React die serverseitig gefilterte Content-View aus privatem R2.
6. React fordert Medien-URLs nur für autorisierte anonyme Content-IDs über die API an.
```

Aktuell verweist die aktive Scan-Konfiguration möglicherweise noch auf die frühere, statische Test-PWA. Die Umstellung auf die React-App darf ausschließlich nach Identifikation des tatsächlich aktiven Workers und dessen KV-Namespace erfolgen. Keine KV-Konfiguration blind überschreiben.

### 4.2 Fehlerfluss

`TagPage` unterscheidet zwischen Ladephase und nicht verfügbarer Ansicht:

1. Beim Routenwechsel wird ein neuer View geladen.
2. Fehlerhafte oder nicht veröffentlichte IDs führen zu `UnknownPublicTagError`.
3. Die UI zeigt keine Ersatzdaten an, sondern die Seite „TAG nicht verfügbar“.
4. Unerwartete Fehler werden mit einer neutralen öffentlichen Fehlermeldung behandelt.

Das ist für den Fixture-MVP ein Fail-closed-Verhalten auf UI-Ebene. Es ersetzt nicht die spätere serverseitige Autorisierung.

### 4.3 Scan-Einstieg der Testfälle

Die Testfälle auf `/tests` sind **externe** Links auf die Scan-Domain, keine Router-Links:

| App-Host | Linkziel |
| --- | --- |
| `app-staging.myqr24.com` | `https://s.myqr24.com/t/<tagId>` |
| `app.myqr24.com` | `https://p.myqr24.com/t/<tagId>` |
| `*.pages.dev` (Vorschau) | `https://s.myqr24.com/t/<tagId>` |
| `localhost`, Loopback, private IPv4 | `http://<host>:8786/t/<tagId>` (Edge-Container) |
| unbekannter Host | `https://s.myqr24.com/t/<tagId>` |

Die Zuordnung steckt in `src/config/scanOrigin.ts` (`resolveScanOrigin`, `scanTagUrl`) und wird über den **Hostnamen** entschieden, nicht über ein Build-Flag: dasselbe Artefakt läuft damit auf Staging und später auf Production. `VITE_SCAN_ORIGIN` überschreibt alles (Tunnel, Sonder-Deployment).

Warum der Umweg zwingend ist: Die Signatur (`mode`, `av`, `rv`, `nonce`, `exp`, `sig`) stellt ausschließlich der Edge Router unter `/t/<tagId>` aus. Sie ist einmalig (Nonce) und an den Scan-Pfad gebunden — die App hat bewusst keinen Endpunkt, der sie nachträglich ausstellt. Ein interner Link auf `/tag/<tagId>` ließe die Signatur weg und landete zuverlässig in der Ansicht „Diese Ansicht kann nicht geladen werden.“ Jede Karte zeigt deshalb ihr Ziel sichtbar (`s.myqr24.com/t/…`), damit der Domainwechsel beim Klick keine Überraschung ist.

Zwei Folgen, die bewusst in Kauf genommen werden:

- In der installierten App verlässt der Klick kurz den PWA-Scope. Der `302` führt zurück auf `app-staging.myqr24.com` und Chrome holt die Ansicht wieder in das App-Fenster.
- Die Liste enthält je Testfall eine feste ID. Ändert sich die Staging-D1, muss `src/data/testTags.ts` nachgezogen werden (`22-TEST-DATA.md`).

### 4.4 Sitzungsschutz der Verwaltung (`/accounts`)

Alle Verwaltungsrouten liegen unter `/accounts`. Der Schutz ist **eine einzige Layout-Route**,
nicht eine Prüfung je Seite (`apps/tag-app/src/App.tsx`):

```tsx
<Route
  path="/accounts"
  element={
    <RequireSession>
      <Outlet />
    </RequireSession>
  }
>
  <Route index element={<Navigate replace to="/accounts/tags" />} />
  <Route path="tags" element={<AdminPage title="Meine Tags">…</AdminPage>} />
  <Route path="tags/:tagId" element={<TagLayout />}>…</Route>
  …
</Route>
```

`AdminPage` ist nur noch der Rahmen (`AppShell`), nicht der Schutz. Neue Seiten unter `/accounts`
erben die Prüfung automatisch.

Der Rahmen (`apps/tag-app/src/app/AppShell.tsx`, `src/styles/shell.css`) hat eine **Kopfzeile über
die volle Breite** mit Marke `myQR24` und Seitentitel (`--admin-topbar-h`, sticky). Darunter liegt
links die Seitenleiste als Fläche (`--admin-sidebar-w`) und rechts die Arbeitsfläche mit
zentriertem Inhalt; Konto und `Abmelden` stehen nur in der Seitenleiste. `.admin-page` bringt keinen
eigenen Rahmen mehr mit – Karten bleiben den Inhalten vorbehalten. `AppShell`/`AdminPage` nehmen
optional eine rechte Spalte auf (`aside`, `asideLabel`); ab 1280 px steht sie neben dem Inhalt,
darunter rutscht sie unter den Inhalt. Auf dem Gerät bleibt die Kopfzeile gleich; die Seitenleiste
öffnet als Panel von rechts (X, Schleier, `Esc`, Wisch nach rechts).

**Entscheidung im Render** (`apps/tag-app/src/app/RequireSession.tsx`): `useSession()` liefert
`authenticated`, `anonymous` oder `expired`. Nur `authenticated` rendert die Kinder; sonst wird
`<Navigate replace>` auf `/auth/start?returnTo=…` gerendert. `sanitizeReturnTo` lässt ausschließlich
eigene, erlaubte Pfade zu (Allowlist `/accounts`, `/tarife`, `/scanlist`, `/scanner`; Default
`/accounts/tags`).

**Woher der Status kommt** (`apps/tag-app/src/session/session.ts`, `useSession.ts`):

- Der Store liegt in `sessionStorage` (`myqr24.session`) und wird beim ersten Zugriff synchron
  gelesen; ohne Storage arbeitet er rein im Speicher.
- `setSession()`/`clearSession()` benachrichtigen alle Abonnenten; `useSession` liest ihn über
  `useSyncExternalStore`.
- Die Guard prüft **lokal** (Token vorhanden, nicht abgelaufen) – ohne Netzaufruf und ohne
  Ladezustand. Deshalb greift sie sofort beim Direktaufruf und bei jedem Session-Reset.
- `expired` wird wie „nicht angemeldet" behandelt; fehlendes `expiresAt` gilt als gültig, das
  endgültige Urteil fällt serverseitig (`401`).

**Login:** Guard → `/auth/start` → PKCE vorbereiten → `window.location.replace(<Account-Login>)`
(`AuthStartPage`) → `/auth/callback` → `setSession()` → Rücksprung auf `returnTo`.
**Logout:** Der Klick (`useRequestSignOutHome`) navigiert **nur** nach `/` und markiert die Absicht
im Router-State (`SIGN_OUT_STATE`). Die Sitzung bleibt dabei bestehen, damit die Guard-Route ruhig
bleibt und `/` normal committet. Auf der Startseite führt `SignOutOnHome` das `signOut()` in einem
`useLayoutEffect` aus (also nach dem Commit, aber vor dem Paint): Die Kopfzeile wird sofort mit
„Anmelden" gezeichnet. Ohne diese Reihenfolge leert `signOut` die Sitzung, während noch eine
`/accounts`-Route aktiv ist; die Guard rendert `/auth/start`, und die IdP-Weiterleitung überschreibt
den SPA-Wechsel.

**Sicherheit:** Die Guard ist Komfort, keine Autorisierung. Die API antwortet ohne gültigen
Bearer mit `401`, `apiFetch` meldet dann ab. Ein manipulierter Client gewinnt dadurch nichts.

| Datei | Rolle |
| --- | --- |
| `src/App.tsx` | Layout-Route `/accounts` mit `RequireSession` um `<Outlet/>`; mountet `SignOutOnHome` |
| `src/routes.ts` | Zentrale Pfade (`HOME`, `ACCOUNTS_HOME`, `AUTH_START`) |
| `src/app/RequireSession.tsx` | Inhalt oder `<Navigate>` inklusive `returnTo` |
| `src/session/useSession.ts` | Status und `signOut` für die Oberfläche |
| `src/session/useRequestSignOutHome.ts` | Klick: nur nach `/` navigieren, Absicht im State setzen |
| `src/app/SignOutOnHome.tsx` | führt `signOut()` auf `/` aus (Layout-Effekt, vor dem Paint) |
| `src/session/signOut.ts` | `SIGN_OUT_STATE` und `isSignOutRequest()` |
| `src/session/session.ts` | Store, `emit()`, `isExpired()` |
| `src/session/pkce.ts` | `sanitizeReturnTo`, Allowlist, Default-Ziel |
| `src/app/AuthStartPage.tsx` | PKCE-Start und IdP-Weiterleitung |

Nachweise: `src/app/RequireSession.test.tsx` (anonym, angemeldet, abgelaufen),
`src/session/signOut.test.ts` (State-Erkennung), `src/app/PublicHeader.test.tsx`
(Einstieg in die Verwaltung).

---

## 5. Code-Struktur und Verantwortlichkeiten

```text
apps/tag-app/
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── styles.css
│   ├── features/
│   │   └── vault/
│   │       └── types.ts
│   ├── services/
│   │   ├── publicTagViewService.ts
│   │   └── publicTagViewService.test.ts
│   └── mocks/
│       └── publicTagViews.ts
├── public/
│   ├── _headers
│   ├── _redirects
│   ├── manifest.webmanifest
│   ├── service-worker.js
│   ├── qr-icon-1024.png
│   ├── qr-icon-192.png
│   ├── qr-icon-512.png
│   ├── maskable-512.png
│   └── apple-touch-icon-180.png
├── vite.config.ts
├── package.json
└── wrangler.toml
```

| Datei/Bereich | Verantwortung |
| --- | --- |
| `src/main.tsx` | React-Bootstrap und Einbindung des Browser-Routers |
| `src/App.tsx` | App-Shell (Header, Footer, Routen), Lade-/Fehlerzustände der TAG-Ansicht |
| `src/pages/HomePage.tsx` | Startseite: Einordnung, Installationshinweis, Fixture-Vorschau (nur im Fixture-Modus) |
| `src/pages/TestsPage.tsx` | Staging-Testfälle als externe Scan-Links, Rückweg zur Startseite |
| `src/config/scanOrigin.ts` | Reine Auflösung der Scan-Origin je Hostname; `scanTagUrl` baut die `/t/<id>`-URL |
| `src/data/testTags.ts` | Staging-Testfälle (IDs, Erwartung) und der berechnete Scan-Hinweis |
| `src/pwa/installState.ts` | Installationszustand, Plattform und alle Texte (reine Funktionen, ohne DOM) |
| `src/pwa/install.ts` | Browser-Anbindung: `matchMedia`, User-Agent, `beforeinstallprompt`, `appinstalled` |
| `src/components/InstallPrompt.tsx` | Ausführlicher Installationshinweis auf der Startseite |
| `src/components/InstallStatus.tsx` | Kompakter Installationsstatus im Footer, auf jeder Seite |
| `src/rendering/**` | Rendering-Modul für TAG-Dokumente (Layout, Elemente, Galerie, Dokumente) |
| `src/services/tagContentView.ts` | Datenzugriff auf die Application API mit Contract-Prüfung |
| `src/services/publicTagViewService.ts` | Austauschbare Datenzugriffsgrenze für eine öffentliche Tag-Ansicht |
| `src/mocks/publicTagViews.ts` | Lokale, öffentliche Staging-Fixtures – niemals als Produktivdatenquelle verwenden |
| `src/styles.css` | Darstellung der öffentlichen Staging-Oberfläche |
| `public/_redirects` | Cloudflare-Pages-Fallback für den Deep-Link `/tag/*` (SPA-Routen beantwortet Pages ohnehin mit der Shell) |
| `public/manifest.webmanifest` | Installationsmetadaten für die PWA |
| `public/service-worker.js` | Offline-/App-Shell-Support ohne API- oder Inhaltscache |
| `wrangler.toml` | Pages-Projekt, Build-Ausgabe und Betriebsnotizen |

---

## 6. Öffentlicher View-Vertrag und Datenadapter

### 6.1 Öffentlicher Vertrag

Der Typ `PublicTagView` beschreibt exakt die Daten, die die UI darstellen darf:

```text
PublicTagView
├── tag
│   ├── id
│   ├── displayName
│   └── presentation
├── vault.blocks
└── enabledFeatures
```

Unterstützte Blocktypen sind aktuell:

| Blocktyp | Zweck |
| --- | --- |
| `hero` | Titel, optionaler Untertitel und öffentliches Header-Bild |
| `text` | Öffentlicher Textabschnitt |
| `callout` | Hinweis mit definiertem Tonfall |
| `gallery` | Öffentliche Galerie mit Alt-Text und optionaler Beschriftung |
| `external-link` | Expliziter externer Link mit `rel="noreferrer"` |

Der Renderer verarbeitet nur diese diskriminierten, typisierten Blockformen. Es werden keine HTML-Fragmente aus den Fixture-Daten injiziert und keine frei ausführbaren Inhalte akzeptiert.

### 6.2 Aktueller Adapter

`getPublicTagView(tagId)` bildet die klare Grenze zwischen Darstellung und Datenquelle:

1. Normalisiert die ID in Kleinschreibung.
2. Akzeptiert nur kanonische 6- oder 8-stellige Base36-Formen.
3. Liest ausschließlich aus `publicTagViews`.
4. Wirft `UnknownPublicTagError`, wenn die ID ungültig oder nicht veröffentlicht ist.

Der Adapter enthält keine geheimen Werte und keinen Zugriff auf Cloudflare-Ressourcen.

### 6.3 D1-Routing, Access-API und private R2-Inhalte

Die verbindlichen lokalen Verträge sind [`tag-edge-d1-routing-v1`](35-Contracts/tag-edge-d1-routing-v1.md) und [`tag-app-access-v1`](35-Contracts/tag-app-access-v1.md). Die React-PWA erhält keinen direkten R2-Zugriff. Die Access-API prüft Bootstrap, PIN-/Login-Status, Access-Version und Sichtbarkeit erneut, bevor sie die View ausliefert oder den serverseitigen Media-Signer anspricht.

Für PIN-geschützte Tags erscheint vor erfolgreicher API-Prüfung ausschließlich ein PIN-Dialog. Owner-, Gast- und Empfänger-/Scanner-Sessions sind getrennt. Die lokale Medien-Signer-Implementierung bleibt bis zum W3D-Credential-Gate fail-closed; Fixtures bleiben ausschließlich explizite Demo-/Testdaten.

Der PIN wird mit **PBKDF2-HMAC-SHA-256** über Web Crypto geprüft (`apps/tag-app/workers/pin-hash.ts`): 100 000 Iterationen, 16-Byte-Salt, 32-Byte-Ausgabe, Passwortmaterial `Pepper ␀ TAG-ID ␀ PIN`, gespeichert als `pbkdf2-sha256$<iterationen>$<salt-base64url>$<hash-base64url>` in `tag_pin_credentials`. Der Pepper liegt ausschließlich als Worker-Secret `APP_PIN_PEPPER_S01`. Argon2id ist verworfen, weil die Worker-Runtime WebAssembly nicht zur Laufzeit kompiliert (`hash-wasm` scheitert mit `Wasm code generation disallowed by embedder`); jede Fehlprüfung antwortet neutral mit `404`, fünf Fehlversuche je TAG/Client sperren 15 Minuten.

Öffentliche Origin der Staging-App ist `https://app-staging.myqr24.com` (Worker `myqr24-app-edge-staging` als Custom Domain, `/api/*` per Service Binding `APP_API` an `myqr24-tag-app-api-staging`, sonst Pages). Der Host gehört seit 2026-12-09 Cloudflare; ein Dogado-Record existiert nicht mehr.

---

## 7. Sicherheit und Datenschutz

### 7.1 Was nicht in der PWA liegt

Die öffentliche `tag-app` darf niemals enthalten:

- Worker-Secrets, Feistel- oder HMAC-Schlüssel;
- Redirect-Signing-Secrets;
- Cloudflare-API-Tokens;
- KV-, D1-, R2- oder Durable-Object-Bindings;
- Session-Tokens, Owner-PINs oder PIN-Hashes;
- private Medien-URLs, R2-Keys oder private Vault-Inhalte;
- fachliche Freigaben, Moderationsentscheidungen oder Besitzerinformationen.

`wrangler.toml` besitzt deshalb bewusst keine Daten- oder Secret-Bindings.

### 7.2 Sichtbarkeit und Eingaben

Die App zeigt nur Inhalte, die durch den gegenwärtigen Fixture-Adapter oder später durch die autoritative API als öffentlich geliefert werden. UI-Ausblendungen oder lokale Feature-Flags gelten nicht als Sicherheitsmechanismus.

Die aktuelle App besitzt keine schreibenden Formulare. Bei späteren schreibenden API-Funktionen sind mindestens serverseitige Validierung, Authentisierung, Autorisierung, CSRF-Schutz bei Cookie-Sessions, Rate Limits und eine passende Content-Security-Policy erforderlich.

### 7.3 Externe Inhalte

Bilder und externe Links werden nur aus kontrollierten öffentlichen Datenquellen bezogen. Externe Links öffnen in einem neuen Kontext und verwenden `rel="noreferrer"`.

Die spätere API muss erlaubte Protokolle, öffentliche URLs, Medien-MIME-Typen und Sichtbarkeitsstatus serverseitig validieren.

---

## 8. PWA-, Offline- und Caching-Verhalten

### 8.1 Installierbarkeit

- `manifest.webmanifest` beschreibt Name, Standalone-Anzeigeart, Scope und Icons in 192×192 und 512×512 (`purpose: "any"`) sowie eine `maskable`-Fassung (512×512).
- **`id` ist explizit auf `/` gesetzt und darf sich nie ändern.** Ohne `id` leitet Chrome die App-Identität aus `start_url` ab; jede Änderung von `start_url` würde dann eine *neue* App erzeugen (doppeltes Icon, kein Update für bestehende Installationen). Mit `id` ist `start_url` frei wählbar — aktuell `/?source=pwa`, damit ein Start aus der installierten App erkennbar ist.
- `index.html` verweist auf das Manifest und stellt iOS-Web-App-Metadaten sowie ein Apple-Touch-Icon (`apple-touch-icon-180.png`, ohne Alpha) bereit. Das Favicon ist `qr-icon-192.png`; `qr-icon-1024.png` (~332 KB) bleibt als Quelldatei abrufbar, wird aber nicht bei jedem Erstaufruf geladen.
- `main.tsx` registriert den Service Worker.
- Die Installationsicons werden **außerhalb der App** erzeugt und zentral in `docs/50-Design/app-icons` verwaltet (Master, `make-icons.mjs`, `gen-icons/`, `sync-icons.mjs`). Die Kachelgrenzen werden dort im Alpha-Kanal gemessen. Das `maskable`-Icon ist **randlos** (Motiv 100 %): Die Launcher-Maske schneidet die Kachelränder und damit auf runden Masken auch die Klammernspitzen ab (bewusst akzeptiert); per `--maskable-scale` verkleinerbar. `maskable` und Apple-Touch sind deckend, die übrigen Icons transparent (Palette mit `tRNS`). In dieser App liegen nur die fünf übernommenen PNGs.
- `public/_headers` setzt für Pages `application/manifest+json` und `Cache-Control: no-cache` (Manifest, Service Worker) sowie eine Woche Cache für die Icons.
- `useInstallPrompt` (`src/pwa/install.ts`) leitet aus `display-mode`, User-Agent und `beforeinstallprompt` ab, ob die App installierbar, installiert oder in einem WebView läuft; `InstallPrompt` zeigt nur dann einen Hinweis. Der Betriebsfall „WebAPK registriert, Icon gelöscht" ist in [`CLOUDFLARE_PWA_COMPONENT.md`](CLOUDFLARE_PWA_COMPONENT.md) beschrieben.
- Der Installationsstatus steht zusätzlich als kompakte Zeile im Footer (`InstallStatus`) und ist damit auf **jeder** Seite sichtbar — auch auf einer TAG-Ansicht, die über einen Scan geöffnet wurde. `installed` wird dort bewusst angezeigt (grün) statt ausgeblendet: „schon installiert“ ist eine Information, kein Grund zu schweigen. Die Anleitung liegt in einem `<details>` und ist plattformspezifisch: Desktop → Installations-Symbol in der Adressleiste bzw. Menü „App installieren“; Android → WebAPK-Reste, App-Übersicht, `chrome://webapks`; iOS → nur Safari über das Teilen-Menü.
- `useInstallPrompt` wird genau einmal in `App` aufgerufen und an Startseite und Footer weitergereicht. Zwei Instanzen würden `beforeinstallprompt` doppelt abfangen, und das Ereignis ist nur einmal verwendbar.

### 8.2 Aktueller Service Worker

Der Service Worker verwendet den Cache `myqr24-tag-app-shell-v7` und legt diese App-Shell-Ressourcen ab:

```text
/
 /manifest.webmanifest
 /qr-icon-192.png
 /qr-icon-512.png
```

`/qr-icon-1024.png` ist bewusst nicht mehr Teil der Shell: ~332 KB auf mobiler Verbindung gefährden die Installation des Service Workers, und Favicons hält der Browser in seinem eigenen Icon-Cache. Jede Ressource wird einzeln über `cache.add` abgelegt (Fehler werden ignoriert), weil `cache.addAll` alles-oder-nichts ist und eine einzige fehlende Datei die komplette Installation scheitern ließe — eine PWA ohne aktiven Service Worker gilt in Chrome als nicht installierbar.

`/manifest.webmanifest` liegt zwar im Precache, wird im `fetch`-Handler aber **nicht** cache-first bedient: Es entscheidet über die Installierbarkeit und muss nach einem Deploy sofort die neue Fassung liefern. Ergänzend setzt `public/_headers` dort `Cache-Control: no-cache`.

Bei Aktivierung entfernt er ältere Shell-Caches. Für Navigationen versucht er zuerst das Netzwerk und liefert bei einem Netzwerkfehler `/` als Fallback aus. Gebaute, versionierte `/assets/*`-Dateien werden beim ersten Abruf gecacht und offline wiederverwendet.

### 8.3 Bewusste Cache-Grenzen

Der Service Worker greift nicht ein bei:

- Requests außer `GET`;
- Requests zu anderen Origins;
- `/api/*`-Requests;
- zukünftigen privaten Inhalten, Session-Antworten oder signierten URLs.

Spätere Implementierungen dürfen weder Owner-Dashboard-Antworten, private Medien, Chat-Nachrichten, Freigaben, Standortdaten noch private API-Responses im Cache Storage speichern. Die weitergehenden Regeln stehen in der Zielarchitektur.

---

## 9. Tests und Qualitätsgrenzen

### 9.1 Aktueller automatisierter Nachweis

`src/services/publicTagViewService.test.ts` prüft:

- erfolgreiche Auflösung einer veröffentlichten Fixture;
- Zurückweisung einer syntaktisch ungültigen ID;
- Zurückweisung einer formal gültigen, aber nicht veröffentlichten ID.

Workspace-Kommandos:

```sh
npm test
npm run build
```

Der Workspace testet sowohl den Edge Router als auch die Tag-App. Der Build führt den Worker-Staging-Dry-Run sowie den TypeScript-/Vite-Build der Tag-App aus.

### 9.2 Manuelle Staging-Prüfung

Für die bereitgestellte PWA (Fassade mit `/api`-Pfad, echter Scan-Zustand):

```text
https://app-staging.myqr24.com/tag/rsq45q
```

Für die reine Shell-Prüfung ohne API (SSR-frei, nur statisches Deployment): `https://myqr24-staging-test-pwa.pages.dev/tag/rsq45q`. Der signierte Bootstrap kommt aus dem Scan-Host: `curl.exe -sI https://s.myqr24.com/t/rsq45q` zeigt den `302` mit `mode`/`av`/`rv`/`nonce`/`exp`/`sig`.

Die Testseite ist ohne Signatur erreichbar und ist der vorgesehene Einstieg für alle Staging-Testfälle:

```text
https://app-staging.myqr24.com/tests
```

Jede Karte zeigt dort ihr Ziel (`s.myqr24.com/t/<tagId>`) und öffnet es als externen Link; der Header-Link „Tests“ führt von jeder Seite dorthin, der Brand-Link und der Button „Zur Startseite“ wieder zurück. Direktaufruf und Neuladen von `/tests` müssen `200` mit der App-Shell liefern — das prüft `deploy-pages-staging.ps1` nach jedem Deploy auf beiden Origins, bewusst **ohne** Redirect zu folgen (siehe Hinweis in §3.2 zur `_redirects`-Falle).

Sie muss die öffentliche Staging-Vault-Ansicht zeigen. Der zugehörige End-to-End-Nachweis und aktuelle Status der Scan-Weiterleitung sind in [`../40-Implementation/evidence/README.md`](../40-Implementation/evidence/README.md) dokumentiert.

### 9.3 Spätere Testausbauten

Mit Einführung der Application API sind zusätzlich erforderlich:

- Contract-Tests zwischen API und `PublicTagView`;
- Tests für öffentliche/gesperrte/nicht vorhandene Tags;
- Cache-Control- und Offline-Tests;
- Sicherheits- und Autorisierungstests;
- Browser-Integrationstests für die Scan-Weiterleitung;
- Accessibility-Tests für blockbasierte öffentliche Ansichten.

---

## 10. Entwicklungsregeln

1. Öffentliche Routen müssen in React Router **und** in der Pages-Fallback-Konfiguration berücksichtigt werden.
2. Neue Inhaltstypen werden zuerst als typisierter `VaultBlock`-Vertrag eingeführt, dann sicher gerendert.
3. Kein HTML aus CMS-/API-/Fixture-Daten über `dangerouslySetInnerHTML` ausgeben.
4. Der öffentliche Adapter bleibt der einzige Einstieg der UI in Tag-View-Daten.
5. Fixtures enthalten nur nicht sensible Demonstrations- und Staging-Daten.
6. Neue Features dürfen erst nach einer API-Autoritätsentscheidung private Daten oder schreibende Aktionen erhalten.
7. Service-Worker-Caches für dynamische oder private Antworten nur nach expliziter Sicherheits- und Datenschutzentscheidung erweitern.
8. Staging und Production verwenden getrennte Pages-Projekte, Custom Domains und gegebenenfalls spätere API-Ressourcen.
9. Die temporäre `pages.dev`-Adresse ist kein langfristiges Produktivziel; Ziel ist die dokumentierte Custom Domain.
10. Jede Änderung an der Scan-Weiterleitung erfolgt ausschließlich über den identifizierten aktiven Worker und dessen zugehörige KV-Konfiguration.

---

## 11. Verweise

- [Cloudflare-native PWA-Komponente](CLOUDFLARE_PWA_COMPONENT.md) – Zielarchitektur für PWA und Application API
- [Cloudflare DNS- und TLS-Konfiguration](CLOUDFLARE_DNS_AND_TLS_CONFIGURATION.md) – Domains, Worker-Routen und Staging-Betrieb
- [Tag Control Plane und Basis Vault](PWA-PHP-Applications/TAG_CONTROL_PLANE_AND_BASIS_VAULT.md) – fachliche Produktgrenzen
- [TAG Vault Feature](../20-Special-Specifications/TAG_VAULT_FEATURE.md) – Vault-Fachmodell
- [Implementation Evidence](../40-Implementation/evidence/README.md) – Test- und Deployment-Nachweise
