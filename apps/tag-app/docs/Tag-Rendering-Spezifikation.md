# Spezifikation: TAG-Rendering in der TAG-App

**Version:** 1.2
**Stand:** 2026-12-17
**Status:** Konzept zur Abstimmung
**Gilt für:** die TAG-Ansicht in `apps/tag-app` – Scan-Ziel `https://app.myqr24.com/tag/{tagId}` **und** Besitzer-Vorschau `https://app.myqr24.com/tags/{tagId}/preview`
**Nicht Gegenstand:** TAG-Verwaltung, Assistent, Tarife, Checkout – siehe
[`Tag-App-Spezifikation.md`](Tag-App-Spezifikation.md)
**Bezug:** [`docs/10-Architecture/TAG_APP_ARCHITECTURE.md`](../../../docs/10-Architecture/TAG_APP_ARCHITECTURE.md)
(Kapitel 6–8), [`docs/40-Implementation/tag-app/`](../../../docs/40-Implementation/tag-app/README.md)

---

## 1. Zweck und Abgrenzung

### 1.1 Was hier spezifiziert wird

| Bereich | Ergebnis |
| --- | --- |
| Zugangswege | **Zwei** Wege zur selben Ansicht: Scan (Edge-Router + Signatur) und Besitz (Benutzer-Session, ohne Signatur) |
| Weg vom Scan zur Ansicht | Signierter Bootstrap, Zugang, Sitzung, ein Inhaltsaufruf, Aufräumen der URL |
| Datenvertrag | Wie die App aus `GET /api/v1/tags/{tagId}/content` ein Dokument baut und was sie ignorieren muss |
| Sichtbarkeit | Wer `public`, `shared`, `private`, `ownerOnly` sieht – und wer das entscheidet (nicht der Client) |
| Sicherheit | Kein HTML von außen, URL- und Style-Allowlists, Cookies, PIN, `no-store` |
| Darstellung | Raster, Breakpoints, Theme-Variablen, Leerzustände, Mobil |
| Elemente | Katalog der Blocktypen mit ihren Renderern und Besonderheiten |
| RichText | Marks, Überschriften, Listen, Tabellen, Grenzen, Klartext-Fallback |
| Medien | Items, Varianten, signierte URLs, Alt-Texte, Download-Regel |
| Zustände | Laden, PIN, gesperrt, abgelaufen, offline, Fehler |
| PWA/Cache | Was gecacht werden darf und was nie |
| Qualität | Barrierefreiheit, Performance-Budgets, Akzeptanzkriterien |

### 1.2 Nicht Teil dieser Spezifikation

- **Verwaltung, Editor, Sichtbarkeitspflege, Veröffentlichen** – das ist die
  [TAG-App-Spezifikation (Verwaltung)](Tag-App-Spezifikation.md) und der Content-Designer
  (`tools/tag-content-designer`).
- **Ausgabe und Validierung des Dokuments** (`PUT /content`, `validate.ts`, Projektion) – das ist
  der Publish-Vertrag des API-Workers; hier wird nur die **Leseseite** beschrieben.
- **Edge-Router, Range-Gate, Signaturerzeugung** – `apps/edge-router`, siehe
  [`docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md`](../../../docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md).
- **Gestaltung der Startseite** (Preisleiter, Marketing) – `apps/home-app`.

### 1.3 Grundsätze

1. **Der Client entscheidet nichts über Sichtbarkeit.** Er rendert die Blöcke, die die API liefert;
   fehlt ein Block, ist er nicht sichtbar – nicht „ausgeblendet" und schon gar nicht „nachgeladen".
2. **Zwei Wege, eine Ansicht.** Scannen (Edge-Router + Signatur) und Besitzen (Benutzer-Session)
   führen zum selben Rendering; welcher Weg gilt, entscheidet der Server (Kapitel 2).
2. **Kein HTML, kein CSS, kein JavaScript aus Nutzdaten.** Inhalte werden ausschließlich als
   React-Knoten mit festen Komponenten gerendert.
3. **Eine Ansicht, ein Aufruf.** Alle Elemente und ihre Items kommen aus **einer** Antwort
   (`?elements=true&items=true`); die Seite stellt keine sieben Anfragen.
4. **Unbekanntes wird weggelassen, nicht geraten.** Neue Blocktypen, Marks oder Felder dürfen eine
   bestehende Ansicht nie brechen.
5. **Öffentliche Ansicht heißt: keine Personendaten.** Keine Kontaktdaten, keine Besucher-IDs,
   keine Tracker, kein `localStorage` mit TAG-Inhalten.

---

## 2. Zwei Zugangswege zur Ansicht

Die Ansicht ist **eine** Komponente (`TagContentRenderer`), aber es gibt **zwei** Wege zu ihr. Welcher
gilt, entscheidet der **Server** anhand der vorhandenen Credentials – nicht der Client anhand eines
Flags.

| Weg | Wer | Credential | Edge-Router nötig | Sicht |
| --- | --- | --- | --- | --- |
| **S – Scan-Weg** | nicht angemeldet, oder der TAG gehört jemand anderem | signierter Bootstrap (`mode`, `av`, `rv`, `nonce`, `exp`, `sig`) | **ja** | `scope=public` bzw. `pin` → `public` (nach PIN zusätzlich `shared`) |
| **O – Besitzer-Weg** | angemeldet **und** Eigentümer des TAGs | Benutzer-Session (Bearer aus PKCE, Verwaltung §3.4) | **nein** | `principal=owner` → `public`, `shared`, `private`, `ownerOnly` |

Beide Wege liefern dasselbe Dokument (Kapitel 3) und enden im selben Rendering (Kapitel 5–8).
Unterschiedlich sind nur Credential, Prüfung und erlaubte Sicht.

### 2.1 Scan-Weg (Edge-Router + Signatur)

```text
QR / NFC
  -> GET https://p.myqr24.com/t/{tagId}          Edge Router: Range-Gate, Signatur
  -> 302 https://app.myqr24.com/tag/{tagId}
         ?mode=public|pin_required|login_required|closed
         &av=<accessVersion>&rv=<contentRevision>
         &nonce=<…>&exp=<unix>&sig=<hmac>
  -> App (React) liest den Bootstrap NUR aus der Query und prüft das Format
     ├─ mode=public        -> POST /api/v1/tags/{tagId}/access/public  -> 200 + Set-Cookie
     ├─ mode=pin_required   -> PIN-Maske -> POST /api/verify-pin       -> 200 + Set-Cookie
     ├─ mode=login_required -> neutrale Meldung (die App bietet bewusst nur PIN an)
     └─ mode=closed         -> neutrale Meldung
  -> GET /api/v1/tags/{tagId}/content?elements=true&items=true   (credentials: include)
  -> Rendering (Abschnitt 5–8)
  -> Bootstrap-Parameter aus der URL entfernen (history.replaceState)
```

| Schritt | Verantwortlich | Fehlerfall |
| --- | --- | --- |
| Range, Signatur, `302` | Edge Router | `404`/neutral, App sieht den TAG nie |
| Bootstrap prüfen | App (`tagAccessService`) | fehlend/ungültig → neutrale Meldung, **kein** Inhaltsaufruf |
| Zugang bestätigen | API (`/access/public`, `/verify-pin`) | `404` neutral (kein Unterschied zwischen „falsch" und „gesperrt") |
| Inhalt lesen | API (`/content`) | `404` neutral, bei fehlender Sitzung ebenfalls `404` |
| Darstellen | App | Leerzustand oder neutrale Fehlermeldung |

Der Scan-Weg ist der **einzige** Weg für Besucher, Finder, Gäste und für jedes TAG, das dem
angemeldeten Benutzer **nicht** gehört. Ohne gültigen Bootstrap gibt es keinen Inhalt – auch nicht
„teilweise" und auch nicht, wenn eine Benutzer-Session existiert, aber kein Eigentum besteht.

### 2.2 Besitzer-Weg (Benutzer-Session, ohne Edge-Router)

Ein angemeldeter Eigentümer braucht keinen Scan: er hat den TAG nicht gescannt, sondern besitzt ihn.
Der Weg ist kürzer und kommt ohne Signatur aus.

```text
/tags/{tagId}/preview                  (aus „Meine Tags" → „Vorschau")
  -> App: Benutzer-Session vorhanden?  (GET /api/v1/session)
     ├─ nein  -> /auth/start?returnTo=/tags/{tagId}/preview      (Verwaltung §3.4)
     └─ ja
  -> GET /api/v1/tags/{tagId}/content?elements=true&items=true&viewAs=owner
         Authorization: Bearer <Benutzer-Session>
  -> API: Session gültig? UND tag_ownership.account_sub == sub(tagId)?
     ├─ Eigentümer      -> principal=owner, vollständige Sicht
     └─ nicht Eigentümer -> 404 (neutral, kein Existenzhinweis)
  -> Rendering (identisch zum Scan-Weg)
```

| # | Regel |
| --- | --- |
| 1 | **Eigentum wird bei jeder Anfrage serverseitig geprüft** (`tag_ownership.account_sub`). Ein Client-Flag (`owner=true`) existiert nicht. |
| 2 | Kein Bootstrap, keine Scan-Signatur, keine `access_version`-Bindung: die Benutzer-Session ist der Nachweis. |
| 3 | Der Weg funktioniert auch für **nicht öffentliche** TAGs (`draft`, `dormant`, `limited`, `expired`, `deletion_pending`): der Besitzer sieht seinen Inhalt lesbar, die Öffentlichkeit bleibt ausgeschlossen. |
| 4 | `suspended` bleibt auch für den Besitzer gesperrt (kein Inhalt, Support-Hinweis). |
| 5 | Fremdes TAG → `404` neutral (keine Enumeration). Nicht angemeldet → Anmeldung, danach zurück auf die Vorschau. |
| 6 | Die Vorschau ist **keine** öffentliche Seite: `Cache-Control: no-store`, kein Indexieren, keine Freigabe, kein `localStorage`. |
| 7 | `/tag/{tagId}` bleibt das Scan-Ziel. Zusätzlich darf ein **angemeldeter Eigentümer** dort ohne Bootstrap bedient werden (Kapitel 2.3, Fall 3) – nie aber ein fremder Besucher. |
| 8 | Ein Besitzer erhält über die Konto-Session **keinen** Zugriff auf fremde TAGs – auch nicht lesend, auch nicht mit `viewAs`. |

### 2.3 Welcher Weg gilt? (Auswahlregeln)

| # | Situation | Weg | Sicht | Hinweis in der App |
| --- | --- | --- | --- | --- |
| 1 | nicht angemeldet, **ohne** Bootstrap | – | – | „Bitte den TAG scannen." |
| 2 | nicht angemeldet, **mit** Bootstrap | S | `public` / `pin` | – |
| 3 | angemeldet, **ohne** Bootstrap, **eigenes** TAG | O | `owner` | „Vorschau als Besitzer" |
| 4 | angemeldet, **ohne** Bootstrap, fremdes/unbekanntes TAG | – | – | neutrale Meldung + Hinweis auf Scan |
| 5 | angemeldet, **mit** Bootstrap, eigenes TAG | **S** (Scan-Absicht gewinnt) | `public` / `pin` | „Du besitzt dieses TAG – in der Verwaltung öffnen" |
| 6 | angemeldet, **mit** Bootstrap, fremdes TAG | S | `public` / `pin` | – |
| 7 | angemeldet, Route `/tags/{tagId}/preview` | O (Anmeldung erzwungen) | `owner` | – |
| 8 | nicht angemeldet, **ohne** Bootstrap, **mit** gespeichertem Scan (Access-Cookie) | **S (gespeichert)** | `public` / `pin` | Öffnen aus der Scanlist (§ 2.6) |
| 9 | wie 8, aber PIN gewechselt oder Session abgelaufen, **Scan-Quittung vorhanden** | **PIN-Reentry**, danach S | `pin` | Maske „Zugangscode erneut eingeben" |

- **Beide Credentials gleichzeitig** (Access-Cookie und Benutzer-Session): Der Server wertet den
  **Bootstrap** aus, wenn dessen Felder vorhanden und gültig sind; sonst die Benutzer-Session. Die
  beiden Sichten werden **nie** gemischt (kein „owner, weil eingeloggt" auf dem Scan-Weg).
- Ein Access-Cookie allein öffnet **keinen** Besitzer-Weg; eine Benutzer-Session allein öffnet
  **keinen** Scan-Weg.
- **Gespeicherter Scan (Fall 8/9):** Ein auf dem Gerät hinterlegter Scan ersetzt den Bootstrap
  **nicht** – er ersetzt nur den erneuten Scan-Vorgang. Der Server prüft weiterhin das Access-Cookie
  (und beim Reentry die Scan-Quittung); die Scanlist selbst ist **keine** Berechtigung.
- **Gültige Session gewinnt:** Liegt für den TAG ein gültiges Access-Cookie vor, wird der Inhalt
  **ohne PIN-Maske** geladen – auch wenn der Bootstrap `pin_required` meldet. Die PIN-Maske erscheint
  nur, wenn der Inhaltsaufruf `404` liefert (Rendering-Spez §2.6 Regel 10).
- Fall 5 ist Absicht: Wer scannt, will die Ansicht sehen, die ein Besucher sieht – der Besitzer
  bekommt zusätzlich den Weg in die Verwaltung angeboten.

### 2.4 Warum kein interner Scan-Link auf `/tag/{tagId}`

Die Signatur ist **einmalig** (`nonce`) und an `accessVersion`, `contentRevision`, Modus und
Ablaufzeit gebunden. Ein Link, der einen **Scan** auslösen soll, muss deshalb immer über die
Scan-Domain laufen (`scanTagUrl()`), sonst fehlt die Signatur und die App landet im Fehlerpfad.

Das gilt für alles, was einen öffentlichen Scan simulieren soll (QR-Download, „Link teilen",
Gästelinks). **Nicht** dafür: die Besitzer-Vorschau – sie läuft über `/tags/{tagId}/preview` mit
Benutzer-Session (2.2) und braucht keine Signatur.

| App-Host | Scan-Origin |
| --- | --- |
| `app.myqr24.com` | `https://p.myqr24.com` |
| `app-staging.myqr24.com` | `https://s.myqr24.com` |
| `*.pages.dev` | `https://s.myqr24.com` (Staging-Fassade) |
| `localhost`/Loopback | lokaler Edge-Container (`:8786`, nur HTTP) |
| unbekannt | Staging (bewusst kein relativer Pfad) |

### 2.5 Sitzungen und Bootstrap

**Zwei verschiedene Dinge, die nicht verwechselt werden dürfen:**

| | Access-Session (Scan) | Benutzer-Session (Besitz) |
| --- | --- | --- |
| Nachweis | Cookie `myqr24_tag_access_<tagId>` nach Bootstrap-Prüfung **oder** nach PIN-Reentry mit Scan-Quittung | Bearer-Token aus `POST /api/v1/token` (PKCE) |
| Gültig für | **genau einen** TAG, dessen `access_version` **und** (bei PIN) dessen `pin_version` | das **Konto** (alle TAGs des Besitzers) |
| Aufbewahrung | `HttpOnly`-Cookie, `Path=/api`, **kein** JavaScript-Zugriff | `sessionStorage` je Tab (Verwaltung §3.5) |
| Laufzeit | **owner-definiert je TAG** (5 min … 90 Tage, Default 30 Tage aus `tag_pin_credentials.session_ttl_seconds`); entwertet bei `access_version`- oder `pin_version`-Wechsel | Laufzeit des Tokens, Verlängerung durch neue Anmeldung |
| Erlaubte Sicht | `public` (Scan), `shared` (nach PIN) | `owner` (nur bei Eigentum) |
| Wird geprüft | `/access/public`, `/verify-pin`, `/access/reauth`, `/content`, Medien | `/content`, Medien, Verwaltungs-API |

| Element | Festlegung |
| --- | --- |
| Cookie (Session) | `myqr24_tag_access_<tagId>`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`, `Max-Age` = TTL des TAGs |
| Cookie (Scan-Quittung) | `myqr24_tag_scan_<tagId>`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`, 180 Tage; in D1 nur `token_hash` |
| Bindung (Scan) | Session gilt nur für **diesen** TAG und diese `access_version`; bei `scope=pin` zusätzlich für diese `pin_version` |
| PIN-Wechsel | `pin_version + 1` entwertet **alle PIN-Sessions sofort**; die Scan-Quittung bleibt gültig (Reentry, 2.6) |
| Mehrere TAGs | Ein Cookie je TAG – parallele Gastzugänge auf einem Gerät überschreiben sich nicht |
| Bootstrap-TTL | 60 Sekunden; abgelaufen → neu scannen (kein automatisches Nachsignieren) |
| URL-Hygiene | `mode`, `av`, `rv`, `nonce`, `exp`, `sig` werden nach Erfolg aus der Adresszeile entfernt |
| PIN-Sperre | 5 Fehlversuche je TAG und Client, dann 15 Minuten Sperre – gilt für Scan-Weg **und** Reentry |
| Konto-Prüfung | Die Benutzer-Session wird **serverseitig** gegen die account-app validiert (kein Vertrauen in Client-Angaben); Ergebnis darf ≤ 60 s zwischengespeichert werden |
| Kein Token in URLs | Weder Access- noch Benutzer-Token dürfen in einer URL, einem Log oder einem `Referer` auftauchen |

### 2.6 Gespeicherter Scan und PIN-Reentry

Ein Gerät kann einen Scan **lokal** behalten (Scanlist, Verwaltungs-Spez §3.6). Der Nachweis liegt
serverseitig: ein `HttpOnly`-Cookie `myqr24_tag_scan_<tagId>` mit einem Zufallstoken, in D1 nur als
Hash (`tag_scan_receipts`). Er entsteht **nur** beim ersten erfolgreichen PIN-Abschluss über den
Scan-Weg und ist damit an die Vorbedingung geknüpft: *Dieses Gerät hat diesen TAG gescannt und die
PIN einmal korrekt eingegeben.*

| # | Regel |
| --- | --- |
| 1 | `POST /api/v1/tags/{tagId}/access/reauth` `{ pin }` **ohne** Bootstrap; Credential ist allein die Scan-Quittung. |
| 2 | Erfolg → **neues** Session-Cookie mit aktueller owner-definierter TTL und aktuellem `pin_version`; die Quittung wird rotiert (gleiche Restlaufzeit). |
| 3 | Die Quittung ersetzt keine Sitzung: Ist die Sitzung gültig, wird sie weiterverwendet (kein unnötiger Reentry). |
| 4 | PIN-Wechsel (`pin_version + 1`) entwertet **Sessions**, nicht die Quittung – genau deshalb ist der Reentry ohne neuen Scan möglich. |
| 5 | Widerruf der Quittung bei PIN-Entfernung, Wechsel des Schutzmodus, `access_version`-Reset und TAG-Löschung. Danach nur noch Scan-Weg. |
| 6 | Sperre wie im Scan-Weg: 5 Fehlversuche je TAG und Client → 15 Minuten (`tag_pin_throttles`); der Reentry umgeht die Sperre nicht. |
| 7 | Antworten bleiben neutral: falscher PIN, Sperre, fehlende/abgelaufene Quittung und unbekannte `tagId` sind identisch `404` ohne Body. |
| 8 | Kein Token in JavaScript: Die Quittung liegt ausschließlich im `HttpOnly`-Cookie; die Scanlist speichert nur `tagId`, Zeitpunkte und ein `scanStored`-Flag. |
| 9 | **Scan-Link:** Die Scanlist speichert zusätzlich den kanonischen Scan-Link (`https://<scan>/t/<tagId>`) und zeigt ihn als aktiven Link. `Öffnen` startet damit einen **neuen Scan-Vorgang** (frische Signatur, aktuelles `av`/`rv`); bei PIN-TAGs bleibt der Zugangscode erforderlich. Ist für den TAG noch eine gültige Session vorhanden, wird **sie** verwendet (kein erneuter PIN, Regel 10). Der Link ist kein Geheimnis und ersetzt weder PIN noch Quittung. |
| 10 | **Session vor PIN-Maske:** Meldet der Bootstrap `pin_required`, versucht die App zuerst den Inhaltsaufruf mit dem vorhandenen Access-Cookie. Erfolg → Ansicht ohne PIN-Dialog; `404` → PIN-Maske. Der Status-Endpunkt `GET /api/v1/tags/{tagId}/access/session` liefert dafür `{ authenticated, scope, expiresAt, scanStored }` ohne Signatur. |


---

## 3. Datenvertrag des Renderings

### 3.1 Antwortform

```json
{
  "schema": "myqr24-tag-content-v2",
  "tagId": "4f7k2m",
  "revision": 7,
  "view": {
    "tag": { "id": "4f7k2m", "displayName": "Heizung Keller", "presentation": "standard" },
    "vault": { "blocks": [ { "type": "hero", "elementId": "cel_…", "visibility": "public", "title": "…" } ] },
    "enabledFeatures": ["vault"],
    "theme": { "colorMode": "light", "colors": { "accent": "#24543e" } },
    "layout": { "columns": 12, "gap": "md", "responsive": { "preferredColumns": { "mobile": 1 } } }
  },
  "elements": [
    { "id": "cel_…", "type": "gallery", "displayOrder": 2, "visibility": "public",
      "displayMode": "all", "payload": { "options": {}, "items": { "mode": "dynamic" } },
      "items": [ { "contentId": "17", "type": "image", "title": "Keller", "altText": "Rohrleitung",
                   "displayOrder": 0, "createdAt": "2026-12-12T09:00:00Z", "visibility": "public",
                   "mediaUrl": "/api/v1/tags/4f7k2m/items/17/media" } ] }
  ]
}
```

| Feld | Pflicht | Bedeutung für das Rendering |
| --- | --- | --- |
| `schema` | ja | `myqr24-tag-content-v2`; unbekanntes Schema → Dokument ablehnen |
| `tagId` | ja | muss der URL-ID entsprechen, sonst ablehnen |
| `revision` | ja | Anzeige/Diagnose, ETag-Grundlage, kein Cache-Schlüssel im Client |
| `view.tag` | ja | `displayName`, `presentation` (Badge) |
| `view.vault.blocks` | ja | **die Sichtbarkeitsentscheidung der API**: nur diese Blöcke werden gerendert |
| `view.enabledFeatures` | nein | Funktionsleiste (Labels siehe 5.4) |
| `view.theme`, `view.layout` | nein | Darstellung (Abschnitt 5) |
| `elements[]` | nein | Typ, `displayMode` und Items je Element-ID |
| `elements[].payload` | nein | Optionen, Style, Slots, RichText |

### 3.2 Verbindungsregel Blöcke ↔ Elemente

1. Gerendert wird **ausschließlich** aus `view.vault.blocks`, in deren Reihenfolge.
2. Ein Block wird über `elementId` mit `elements[]` verbunden; fehlt das Element, wird der Block
   mit seinen Klartextfeldern (`paragraphs`, `title`, `text`) gerendert – nicht verworfen.
3. Ein Element **ohne** Block wird **nicht** gerendert (die API hat es ausgefiltert oder der Block
   wurde entfernt).
4. Sortierung ist `displayOrder`, danach `elementId` (stabil bei gleichem Wert).
5. Unbekannter `type`/Blocktyp → Block bleibt leer, es wird **kein** Fallback-Markup geraten.

### 3.3 Sichtbarkeit

| `visibility` | `scanner` (öffentlich) | `guest` (PIN) | `owner` (API-Key) |
| --- | --- | --- | --- |
| `public` | ja | ja | ja |
| `shared` | nein | ja | ja |
| `private` | nein | nein | ja |
| `ownerOnly` | nein | nein | ja |

- Die Prüfung passiert **serverseitig** an zwei Stellen: `view.vault.blocks` (Blockfilter) und
  `elements[]` (Elementzeilen mit eigener `visibility`). Items haben zusätzlich eine eigene
  `visibility`; Medien-Endpunkte prüfen Element **und** Zuordnung.
- **Eigene ausstehende Beiträge:** Ein `pending`-Item ist für die **erzeugende PIN-Session** sichtbar
  (Badge „Wartet auf Freigabe"), auch wenn seine Zuordnung `ownerOnly` ist. Für alle anderen
  Prinzipale bleibt `ownerOnly` unsichtbar. Die Ausnahme ist an `contributor_session_id` gebunden und
  wird ausschließlich serverseitig ausgewertet (Gästebeiträge, 8.4).
- **Welche Sicht ein Credential anfordern darf:**
  - Access-Cookie `public` → nur `scanner`
  - Access-Cookie `pin` → `scanner`, `guest`
  - **Benutzer-Session + Eigentum** → `owner` (und nach unten `guest`, `scanner` für eine Vorschau „wie Besucher")
  - API-Key (Server-zu-Server) → `scanner`, `guest`, `owner`
- `?viewAs=scanner|guest|owner` darf die Sicht nur **verengen**; eine Anfrage außerhalb des
  Erlaubten antwortet `403 view_as_not_allowed`.
- Fehlt `visibility` an einem älteren Block, gilt er als `public` (Kompatibilität).
- **Der Client darf Sichtbarkeit nicht nachbauen.** Kein `if (block.visibility === …)` im
  Rendering; ein solcher Filter gehört ausschließlich in die API.

### 3.4 Items

| Aspekt | Festlegung |
| --- | --- |
| Fähigkeit | Nur Elemente mit `items.mode = "dynamic"` haben Items (Bild, Dokument, Galerie, Dokumente, Fundformular, Wartung) |
| Anzeigemodus | `single` = genau ein Item, `all` = alle (`ELEMENT_DISPLAY_MODE` je Typ, serverseitig gesetzt) |
| Auswahl `single` | erstes nach `displayOrder` aufsteigend, bei Gleichstand **neuestes** `createdAt` |
| Auswahl `all` | `displayOrder` aufsteigend, dann `createdAt` absteigend |
| Leere Slots | Slot-Kapazität aus `element.slots[].max` (gedeckelt), sonst Standard (Bild 6, Dokument 3) |
| Falscher Typ | Ein `document`-Item in einer Galerie wird ignoriert, nicht „irgendwie" angezeigt |
| Media-URL | **nur** die von der API gelieferte `mediaUrl` (same-origin Pfad) oder eine absolute HTTPS-URL |
| Gefährliche URLs | `//host`, `javascript:`, `data:`, `blob:` werden verworfen (kein `<img src>`) |

### 3.5 Grenzen (Publish-Vertrag, für die Anzeige verbindlich)

| Grenze | Wert (aktuell) | Wirkung im Rendering |
| --- | --- | --- |
| Elemente je TAG | 24 | Raster muss 24 Elemente ohne Layoutsprung vertragen |
| Slots je Element | 16 | Leerzustand zeigt höchstens 6 Platzhalter |
| Items je Slot | 64 | Galerie paginiert **nicht** – mehr als 64 sind vertragswidrig |
| Absätze je RichText | 16 | längere Inhalte sind ein Publish-Fehler, nicht ein UI-Problem |
| Textlänge | 2048 Zeichen | Zeilenumbruch statt Abschneiden |
| Überschrift | 120 Zeichen | `h1`–`h5` |
| Tabellen | 2 je Dokument, 6 Spalten, 20 Zeilen | horizontal scrollbarer Container |
| `MAX_TEMPLATE_BYTES` | 128 KB | Dokumentgröße; Budget für „ein Aufruf" |

### 3.6 Kompatibilität

- Schemaversion steht im Dokument (`myqr24-tag-content-v2`, `SCHEMA_VERSION 5`). Die App prüft
  `schema` und `tagId`, **nicht** die Version im Detail: neue Felder werden ignoriert.
- Ältere Dokumente ohne `elements[]` rendern die Blöcke mit Klartext (Abschnitt 3.2 Punkt 2).
- Der Designer darf neue Elementtypen einführen; die App lässt sie aus, bis ein Renderer existiert.
  **Kein** „bald verfügbar"-Platzhalter.


---

## 4. Sicherheit (die wichtigsten Punkte)

### 4.1 Kein HTML von außen

| Regel | Umsetzung |
| --- | --- |
| Kein `dangerouslySetInnerHTML` | nirgends im Rendering-Modul, auch nicht für RichText |
| Kein `eval`, `new Function`, `innerHTML` | verboten |
| RichText → React-Knoten | Marks werden zu `<strong>`, `<em>`, `<u>`, `<s>`, `<mark>`, `<code>`, `<a>`, `<span>` |
| Unbekannte Marks | werden ignoriert, der Text bleibt erhalten |
| Kein SVG/Canvas aus Nutzdaten | Bilder nur als `<img>` mit `src` aus der Allowlist |
| Keine Event-Handler | `on*`-Attribute entstehen nie aus Inhalten |

### 4.2 URL-Allowlist

| Ziel | erlaubt | verworfen |
| --- | --- | --- |
| Externer Link (`external-link`, Dokument) | `https://…`, `mailto:` | `http:`, `javascript:`, `data:`, `file:`, relative Pfade |
| Medien (Bild, Dokument) | `https://…` **oder** same-origin `/…` (nicht `//…`) | alles andere |
| RichText-Link | `https:`, `mailto:` | Protokoll-Relatives, `http:` |
| Öffnen externer Ziele | `target="_blank"` + `rel="noreferrer"` | Öffnen im selben Tab |

`http:` ist bewusst **nicht** erlaubt (Mixed Content, Sicherheit). Eine Ausnahme für lokale
Entwicklung gibt es nicht: dort läuft der Edge auf Loopback, die App bleibt bei HTTPS-Zielen.

### 4.3 Styles nur aus Tokens

| Erlaubt | Prüfung |
| --- | --- |
| Farben | `#rrggbb` (kein `rgb()`, kein Farbname, kein `var()` aus Nutzdaten) |
| Abstände | feste Stufen `none` / `sm` / `md` / `lg` |
| Schriftgröße | Zahl mit `px`/`rem`/`em`; Body 12–24 px, Skala 0.8–1.5 |
| Zeilenhöhe | 1.0–2.0 |
| Ausrichtung | `start` / `center` / `end` |
| Verworfen | `url()`, `@import`, `expression()`, CSS-Variablen aus Inhalten |

Theme-Werte werden als **CSS-Variablen** (`--tag-*`) am Panel gesetzt, nicht als Inline-Styles je
Element. Ein TAG-Theme überschreibt damit die App-Optik, ohne das Stylesheet zu ändern.

### 4.4 Sitzung, PIN, Antworten

| Punkt | Festlegung |
| --- | --- |
| Cookies | `myqr24_tag_access_<tagId>` (Session) und `myqr24_tag_scan_<tagId>` (Scan-Quittung); `HttpOnly; Secure; SameSite=Strict; Path=/api` – kein Zugriff aus JavaScript, **ein Cookie je TAG** |
| Sessionbindung (Scan) | `tag_id` + `access_version`; bei PIN zusätzlich `pin_version` – ein PIN-Wechsel entwertet alle PIN-Sessions sofort |
| Benutzer-Session | Bearer-Token im `Authorization`-Header; **serverseitig** gegen die account-app geprüft, Ergebnis höchstens 60 s zwischengespeichert |
| Eigentumsprüfung | `tag_ownership.account_sub == sub(token)` bei **jeder** Anfrage; kein Client-Flag, keine Ableitung aus der URL |
| Fehlerantworten | fremdes TAG, fehlende Sitzung, falscher PIN: **alle** `404` ohne Body (keine Enumeration) |
| PIN | PBKDF2-HMAC-SHA-256 mit Pepper (`APP_PIN_PEPPER_S01`); Klartext wird nie gespeichert oder geloggt |
| PIN-Sperre | 5 Fehlversuche je TAG und Client, 15 Minuten (`tag_pin_throttles`); gilt für Scan-Weg **und** PIN-Reentry |
| PIN-Reentry | Nur mit gültiger Scan-Quittung; stellt ein **neues** Token aus, ohne neuen Scan (2.6) |
| Neutralität | Falscher PIN, Sperre, fehlende Quittung und fremde/unbekannte `tagId` sind ununterscheidbar `404` |
| Antwortheader | `cache-control: no-store`, `x-content-type-options: nosniff` für **alle** API-Antworten |
| ETag | `GET /content` und `/elements/{id}/items` antworten `304` bei unverändertem Stand; der ETag enthält Prinzipal **und** Weg, damit eine Scanner-Antwort nie als Besitzer-Antwort gilt |
| Speicher-Keys | `object_key`, `r2_key`, `bucket`, `presigned_url` dürfen nie im Dokument stehen; die API lehnt solche Dokumente ab |
| Signierte Medien-URLs | entstehen serverseitig (Media-Signer), kurzlebig (~60 s), nie im Client |

### 4.5 Datenschutz

1. **Keine Kontaktdaten** in der öffentlichen Ansicht: Telefon, E-Mail, Anschrift sind
   ausgeschlossen; der Kontaktweg läuft über den Dienst (`contact`, `finder-form`).
2. **Keine Besucher-Identität**: kein Fingerprinting, kein Pixel, keine Zählung im Client;
   Zugriffe zählt die API datensparsam (`tag_views_daily`).
3. **Keine TAG-Inhalte im Browser-Speicher**: kein `localStorage`, kein `sessionStorage`, keine
   IndexedDB-Kopie der Inhalte.
4. **`no-referrer`** beim Öffnen externer Ziele, damit die `tagId` nicht in fremden Logs landet.
5. Die Ansicht verrät die Region des TAGs nicht.

### 4.6 Prüfmatrix (Auszug) für Tests

| Eingabe | Erwartung |
| --- | --- |
| `<script>alert(1)</script>` als Text | erscheint als Text |
| `href="javascript:alert(1)"` | kein Link, nur Text |
| `src="data:image/svg+xml,…"` | kein Bild |
| `style.color = "red; background:url(…)"` | verworfen, Standardfarbe |
| 5 × falsche PIN | 15 Minuten gesperrt, neutrale Antwort |
| Sitzung nach `access_version`-Wechsel | `404`, erneuter Scan nötig |
| Block ohne `visibility` | wird als `public` gerendert |
| `?viewAs=owner` mit PIN-Session | `403 view_as_not_allowed` |


---

## 5. Darstellung und Layout

### 5.1 Raster

| Parameter | Werte | Regel |
| --- | --- | --- |
| `layout.columns` | 1–12 (Standard 12) | Grundraster des Panels |
| `layout.gap` | `sm` 8 px, `md` 16 px, `lg` 24 px | Rasterabstand |
| `layout.container.maxWidth` | `narrow` 48 rem, `wide` 80 rem, sonst 100 % | Panelbreite, zentriert |
| `responsive.preferredColumns` | je Breakpoint | Obergrenze der Spalten |
| `responsive.minColumnWidth` | `rem`-Wert (Standard 18 rem) | automatischer Umbruch |
| `responsive.autoReflow` | `true` (Standard) | Spalten passen sich der Breite an |
| `placement.span` | 1–12 | Spaltenbreite, umgerechnet auf sichtbare Spalten |
| `placement.order` | Zahl | Reihenfolge je Breakpoint |
| `placement.minWidth` | `rem` (max. 3 Stellen) | verhindert zu schmale Karten |
| `placement.align` | `start`, `center`, `stretch` | vertikale Ausrichtung in der Zelle |

Breakpoints: **mobil < 640 px**, **Tablet < 1024 px**, **Desktop ≥ 1024 px**. Gemessen wird die
**Containerbreite** (`ResizeObserver`), nicht nur das Fenster – ein Panel in einer schmalen Spalte
reagiert dadurch korrekt. Ohne `ResizeObserver` bleibt die Startbreite stehen.

### 5.2 Theme-Variablen

| Variable | Quelle | Standard hell / dunkel |
| --- | --- | --- |
| `--tag-bg` | `colors.background` | `#f5f7f3` / `#17211b` |
| `--tag-surface` | `colors.surface` | `#ffffff` / `#222e26` |
| `--tag-text` | `colors.text` | `#1c2820` / `#edf4ee` |
| `--tag-muted` | `colors.mutedText` | `#59675f` / `#bac8bd` |
| `--tag-heading` | `colors.heading` | `#12372a` / `#ffffff` |
| `--tag-accent`, `--tag-accent-text` | `colors.accent`, `colors.accentText` | `#24543e` / `#ffffff` |
| `--tag-border` | `colors.border` | `#dbe1da` / `#49594d` |
| `--tag-heading-scale` | `typography.headingScale` | `1` (0.8–1.5) |
| `--tag-body-size` | `typography.bodySize` | `1rem` (12–24 px) |
| `--tag-line-height` | `typography.lineHeight` | `1.6` (1.0–2.0) |

`colorMode` (`light`/`dark`) bestimmt die Vorgaben, ein gesetzter Farbwert gewinnt. `fontFamily`
nur aus einer engen Allowlist (Inter, System-Sans, Serif-/Mono-Familien), nie eine `url()`-Schrift.
**Kontrast:** Text auf Fläche mindestens 4.5:1, große Überschriften 3:1 – unterschreitet ein Theme
das, ist es ein Inhaltsfehler, vor dem der Editor warnen muss.

### 5.3 Grundgerüst der Ansicht

```text
<main class="tag-panel" data-theme="light|dark">
  <section class="tag-context">      TAG · {tagId} · Badge (presentation)
  <header class="tag-panel-header">  h1 displayName + Metazeile
  <div class="tag-panel-body">
    <div class="tag-panel-grid" data-breakpoint data-columns
         style="grid-template-columns:repeat(n,minmax(0,1fr)); gap:…">
      je Element: <div class="tag-panel-grid-item" data-element-id data-element-type
                        style="grid-column:span S">
  <section class="feature-bar">      aktive Funktionen
  <p class="public-notice">          Hinweis „öffentliche Ansicht"
```

### 5.4 Funktionsleiste und Präsentation

| `enabledFeatures` | Anzeige |
| --- | --- |
| `vault` | „Archiv" |
| `lost-found` | „Fund melden" |
| `guestbook` | „Gästebuch" |
| `check-in` | „Check-in" |
| unbekannt | **nicht** anzeigen (kein Rohwert in der Oberfläche) |

`presentation` (`standard`, `gallery`, `public-page`, `museum-exhibit`, `summit-guide`, `wedding`)
erscheint als Badge im TAG-Kontext; unbekannte Werte fallen auf „Standard" zurück.

### 5.5 Leerzustände

| Situation | Anzeige |
| --- | --- |
| Keine sichtbaren Blöcke | „Für dieses TAG sind noch keine öffentlichen Inhalte veröffentlicht." |
| Galerie ohne Bilder | Platzhalter mit Slot-Kapazität (max. 6 Symbole), „Inhalt folgt" |
| Dokumente ohne Einträge | „Noch keine Dokumente (max. n)" |
| Einzelbild ohne Item | „Bild folgt (Bild: max. 1)" |
| Wartung ohne Einträge | „Es sind noch keine öffentlichen Wartungseinträge verfügbar." |
| Block ohne Renderer | **nichts** – kein leerer Kasten, kein Platzhalter |

Leerzustände sind **keine Fehler**: sie erklären den nächsten Schritt und verschwinden, sobald
Inhalt da ist.

### 5.6 Mobil und Gerät

- Eine Spalte unter 640 px; Bilder `loading="lazy"`, `decoding="async"`.
- Feste Seitenverhältnisse für Bildkacheln (`aspect-ratio`), damit nichts springt.
- Tabellen nur im scrollbaren `.rich-table-wrap`; **nie** die ganze Seite horizontal scrollbar.
- Touch-Ziele ≥ 44 px, Abstände ≥ 8 px; Aktionen als echte Links mit Text.


---

## 6. Elemente (Katalog)

Jeder Blocktyp der Projektion hat genau einen Renderer. Die Zuordnung ist eine **Tabelle plus
Registry**; ein unbekannter Typ bleibt unsichtbar.

| Blocktyp | Renderer | Items | Besonderheiten |
| --- | --- | --- | --- |
| `hero` | `HeroElement` | nein (Bild aus `imageUrl` bzw. erstem Item) | großes Bild mit Überlagerung, Titel aktuell als `h1` (**Ziel `h2`**, D-62), Untertitel aus dem ersten Absatz |
| `text` | `TextElement` | nein | RichText, optionaler Titel |
| `callout` | `CalloutElement` | nein | `tone` = `info`, `notice`, `safety` (Farbe + Symbol, immer mit Text) |
| `gallery` | `GalleryElement` → `MediaGallery` | ja (`image`, `all`) | Raster, Alt-Text, optional Download-Link |
| `documents` | `DocumentsElement` → `DocumentList` | ja (`document`, `all`) | Karten mit Art-Label, Dateiname, Öffnen |
| `external-link` | `ExternalLinkElement` | nein | nur `https:`/`mailto:`, `rel="noreferrer"` |
| `image` | `ImageElement` | ja (`image`, `single`) | genau ein Bild (neuestes), Bildunterschrift |
| `document` | `DocumentElement` | ja (`document`, `single`) | genau ein Dokument |
| `divider` | `DividerElement` | nein | `<hr>` mit `aria-label` |
| `notice` | `NoticeElement` | nein | `options.urgency`, eigener Hinweis-Stil |
| `finder-form` | `FinderFormElement` | ja (nur Owner-Sicht) | öffentlich **nur** ein Hinweis, dass die Meldung über den Dienst läuft |
| `contact` | `ContactElement` | nein | Kontaktweg (`form`, sonst Bezeichnung) – **nie** die Daten selbst |
| `maintenance` | `MaintenanceElement` | ja (`entries`) | Liste mit Datum, Techniker, Zusammenfassung, Status; `dateFormat` |
| `theme-assets` | – | nein | wird **nie** gerendert (kein Block in der Projektion) |

### 6.1 Regeln für alle Elemente

1. **Ein Renderer je Typ**, kein `switch` über Nutzdaten außerhalb der Registry.
2. **Kein Element entscheidet über Sichtbarkeit** – es bekommt nur, was die API freigegeben hat.
3. Jedes Element setzt `data-element-id` (Diagnose, Tests, Anker) und trägt die Klassen
   `tag-element tag-element-<blockType>`.
4. Überschriften innerhalb eines Elements sind `h2` (das Dokument hat genau **ein** `h1`).
5. Elemente ohne Inhalt zeigen den Leerzustand aus 5.5 – nicht „nichts" und nicht „Fehler".
6. Ein Element darf niemals eine eigene Anfrage auslösen (Ausnahme: Nachladen von Items nach einem
   Upload im Owner-Bereich).

---

## 7. RichText

| Aspekt | Festlegung |
| --- | --- |
| Struktur | `content.paragraphs[]` mit `runs[]` (Text + `marks[]`), optional `type: "table"` |
| Marks (Allowlist) | `bold`, `italic`, `underline`, `strike`, `highlight`, `code`, `link`, `textStyle` |
| Unbekannte Marks | ignorieren, Text bleibt |
| Links | nur `https:`/`mailto:`; extern `target="_blank"` + `rel="noreferrer"` |
| `textStyle` | `color` als `#rrggbb`, `fontSize` als `px`/`rem`/`em` |
| Überschriften | `heading` 1–5 → `h1`–`h5`; im Elementkontext als `h2`–`h5` gerendert |
| Listen | `list.kind` `bullet`/`ordered`, `level` ≤ 3; aufeinanderfolgende Punkte werden **eine** Liste |
| Tabellen | `type: "table"`, erste Zeile optional `header`, Zellhintergrund als Hex, Ausrichtung je Spalte |
| Absatz-Style | `align` (`start`/`center`/`end`), `indent` ≤ 3 rem, `lineHeight` 1–3 |
| Klartext-Fallback | fehlt `content`, werden `paragraphs`, `text`, `description` oder `subtitle` verwendet |
| Ein Zeilenumbruch | `run.type = "hardBreak"` → `<br>` |
| Grenzen | 16 Absätze, 2048 Zeichen, 2 Tabellen à 6 Spalten × 20 Zeilen (Publish-Grenzen) |

**Warum Klartext-Fallback:** Die Projektion erzeugt zusätzlich `paragraphs` (Titel = erste
Überschrift, Tabellen zeilenweise abgeflacht). Ältere Dokumente ohne `content` bleiben damit
lesbar, und Suchmaschinen/Vorschauen sehen Text statt nichts.

**Verboten:** HTML-Strings im Text, `style`-Attribute aus Nutzdaten außerhalb der Allowlist,
verschachtelte Tabellen, Bilder innerhalb von RichText.


---

## 8. Medien

### 8.1 Bezug

| Punkt | Festlegung |
| --- | --- |
| Quelle | `items[].mediaUrl` aus der API; der Client baut die Adresse **nicht** selbst |
| Pfad | `/api/v1/tags/{tagId}/items/{contentId}/media` (same origin), Variante über `?variant=small` oder `?variant=medium` |
| Credential | **Access-Cookie** (Scan-Weg) **oder** Benutzer-Session + Eigentum (Besitzer-Weg); ohne Credential `404` |
| Signatur | Der Endpunkt prüft das Credential und antwortet entweder mit dem Objekt oder einer kurzlebigen signierten URL (Media-Signer, ~60 s) |
| Altbestand | `POST /api/get-image-url` liefert signierte Varianten-URLs; nur für Altcode, nicht für neue Renderer |
| Varianten | `small` (Kachel, 480 px lange Kante), `medium` (Großansicht/Hero, 1600 px), `original` (Download); welche Variante existiert, entscheidet die API; unbekannte Varianten → `404` (kein stiller Fallback) |
| Kein Bucket-Wissen | R2-Keys, Buckets und Presign-Secrets sind im Client unbekannt und bleiben es |

### 8.2 Darstellung

| Aspekt | Festlegung |
| --- | --- |
| Alt-Text | `altText` → `title` → „Bild aus diesem TAG"; **nie** leer bei inhaltstragenden Bildern |
| Dekorative Bilder | `alt=""` nur, wenn das Element ausschließlich schmückt (z. B. Hero-Hintergrund) |
| Laden | `loading="lazy"`, `decoding="async"`, `sizes` passend zum Raster |
| Layoutsprung | feste `aspect-ratio` je Kachel; Platzhalter in gleicher Größe |
| Fehler | Bild lädt nicht → Platzhalter bleibt sichtbar, kein „kaputtes Bild"-Symbol |
| Zähler | „1 von 12" nur, wenn es eine Navigation gibt (Großansicht) |

### 8.3 Download-Regel (verbindlich)

**Solange ein TAG im Free-Modus ist, gibt es keinen Download** – weder für Besitzer noch für
Gäste (Plattform-Spezifikation D-32). Das gilt auch für Bilder in der öffentlichen Ansicht.

| Zustand | Anzeige |
| --- | --- |
| Free (`tier=free`) | kein Download-Link, kein `download`-Attribut, Hinweis „Download ist ab Standard enthalten" |
| bezahlt | Download erlaubt, in den Grenzen der Stufe |
| `limited`/`expired` | kein Download |

Der Client entscheidet das **nicht** selbst: Die API liefert die Fähigkeit
(`capabilities.download: false`) bzw. lässt das Feld weg. Der Server blockiert zusätzlich
(`403 download_not_allowed`), damit ein manipulierter Client nichts gewinnt.

### 8.4 Bilder hinzufügen (Galerie)

Galerien dürfen Bilder aufnehmen. Der Button ist **kein** freies UI-Recht: Die API liefert je Element
und Prinzipal die Fähigkeit, der Client zeigt oder versteckt sie nur.

| Aspekt | Festlegung |
| --- | --- |
| Auswahl | `<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple>` – **ein** Codepfad für Gerät (Fotoauswahl/Kamera-Sheet) und Desktop (Dateidialog) |
| Varianten | Der Client erzeugt **`small`** (480 px lange Kante, JPEG q≈0.72) und **`medium`** (1600 px, q≈0.82) aus dem Original und lädt alle drei als Multipart-Felder `original`, `small`, `medium` |
| Original | bleibt unverändert; nicht unterstützte Formate (z. B. HEIC) werden als JPEG (max. 2560 px) hochgeladen, weil die API nur `jpg/jpeg/png/gif/webp` + `pdf/txt` annimmt |
| Rechte | `element.actions.upload.allowed`, `.delete.allowed`, `.moderate.allowed` kommen **ausschließlich** aus der API (Template-Regel × Prinzipal × Restkapazität); fehlt die Regel, gilt fail-closed |
| Gäste | Upload nur mit PIN-Session; `afterUpload: "quarantine"` → `ownerOnly` + `pending` (nur der Owner sieht den Beitrag, der Gast sieht „Wartet auf Freigabe"), `afterUpload: "ready"` → `shared` |
| Eigene Beiträge | Die erzeugende Session sieht ihre ausstehenden Beiträge samt Status; andere Gäste sehen sie nicht (serverseitige Ausnahme, dokumentiert in 3.3) |
| Moderation | Freigeben/Ablehnen nur mit `actions.moderate.allowed` (Owner): Freigabe → `approved` + `shared`, Ablehnung → `rejected` + `ownerOnly` |
| Grenzen | Original ≤ 25 MiB, `small` ≤ 512 KB, `medium` ≤ 3 MB, Gesamt ≤ 32 MiB; Überschreitung → `413`, voller Slot → `409 slot_full` |
| Nach dem Upload | Nur das betroffene Element lädt seine Items neu (`GET …/elements/{id}/items`); kein Voll-Reload, kein Polling |
| Barrierefreiheit | Button mit Textlabel, Fortschritt in `role="status"`, Fokus nach Erfolg auf die neue Kachel, Abbruch möglich |

---

## 9. Zustände der Ansicht

| Zustand | Auslöser | Anzeige |
| --- | --- | --- |
| Laden | Bootstrap/Zugang/Inhalt läuft | „TAG-Ansicht wird geladen …", ruhiges Skelett, kein Vollbild-Spinner |
| `pin_required` | Bootstrap-Modus | Maske „Zugangscode erforderlich", Feld + `Freischalten`, Hinweis „kein Login nötig" |
| PIN falsch/gesperrt | `verify-pin` → 404 | „Der Zugangscode ist ungültig, gesperrt oder das TAG nicht verfügbar." |
| `login_required` | Bootstrap-Modus | neutraler Hinweis, dass dieses TAG eine Anmeldung verlangt |
| `closed` | Bootstrap-Modus | „Dieses TAG ist deaktiviert." |
| Kein Inhalt | `view.vault.blocks` leer | Leerzustand 5.5 |
| Sitzung abgelaufen (Scan) | `/content` → 404 | „Bitte den TAG erneut scannen." (kein automatischer Retry) |
| Sitzung abgelaufen (Besitz) | `/content` → 401/404 mit Benutzer-Session | „Deine Sitzung ist abgelaufen." + `Erneut anmelden` mit `returnTo` |
| Nicht angemeldet, kein Bootstrap | Aufruf von `/tag/{tagId}` ohne alles | „Bitte den TAG scannen." (kein Anmelde-Angebot, keine Existenz-Aussage) |
| Fremdes TAG (angemeldet) | Besitzer-Weg → 404 | neutrale Meldung, **kein** Hinweis auf den Besitzer |
| Eigenes TAG, nicht öffentlich | Besitzer-Weg, Status `draft`/`dormant`/`limited`/`expired` | Inhalt lesbar + Banner „Vorschau · nicht öffentlich" + Weg in die Verwaltung |
| Vorschau angemeldet | Route `/tags/{tagId}/preview` | Banner „Vorschau als Besitzer", Inhalte inkl. `private`/`ownerOnly` |
| Vertragsfehler | Dokument ungültig | „Diese TAG-Ansicht ist derzeit nicht verfügbar." (ohne Details) |
| Netzfehler/offline | `fetch` schlägt fehl | Hinweis + `Erneut versuchen`, App-Shell bleibt sichtbar |
| Gesperrt (`suspended`) | Routing-Status | neutrale Meldung, keine Inhalte, kein Hinweis auf den Besitzer – auch für den Besitzer |
| Zugang aus der Scanlist | gecachter Scan, Session gültig | Ansicht direkt, Badge „Zugang auf diesem Gerät" |
| PIN gewechselt | Reentry nötig | Maske „Zugangscode erneut eingeben", kein Hinweis auf den Grund, **kein** neuer Scan |
| Scan-Quittung fehlt/abgelaufen | Reentry → `404` | „Bitte den TAG erneut scannen." |
| Zugang beendet | Session **und** Quittung widerrufen | neutrale Meldung; der Eintrag in der Scanlist bleibt, `Öffnen` deaktiviert |

**Grundsatz:** Jede Fehlermeldung ist neutral und nennt **eine** Handlung (neu scannen, Code
prüfen, erneut versuchen). Keine technischen Codes in der Oberfläche.

---

## 10. Caching, Offline und PWA

| Objekt | Regel |
| --- | --- |
| Service Worker | cached **nur** App-Shell (`/`, Icons), `assets/` cache-first; Navigation network-first mit Shell-Fallback |
| `/api/*` | **nie** cachen (weder im SW noch im HTTP-Cache) – Antworten sind `no-store` |
| TAG-Inhalte | nie in `localStorage`/`sessionStorage`/IndexedDB ablegen |
| Manifest | `Cache-Control: no-cache` (Installierbarkeit), `Content-Type: application/manifest+json` |
| Service Worker selbst | `Cache-Control: no-cache` (sonst bleibt eine alte Fassung aktiv) |
| Icons | `public, max-age=604800` |
| Offline | Die App startet offline (Shell), zeigt aber **keine** TAG-Inhalte; kein „letzter Stand" aus dem Cache |
| BFCache | Beim Zurückkehren wird der Inhalt neu geladen, wenn die Sitzung abgelaufen ist |

**Warum so streng:** TAG-Inhalte können sich mit jeder Veröffentlichung ändern, freigabebefristet
oder PIN-geschützt sein. Ein zwischengespeicherter Stand würde Freigaben aushebeln und private
Inhalte auf fremden Geräten hinterlassen.

---

## 11. Barrierefreiheit

| Anforderung | Umsetzung |
| --- | --- |
| Sprache | `<html lang="de">`, keine fremdsprachigen Passagen ohne `lang` |
| Überschriftenfolge | genau ein `h1` (TAG-Name), Elemente `h2`, RichText `h2`–`h5` ohne Sprünge |
| Kontrast | 4.5:1 für Text, 3:1 für große Überschriften und Bedienelemente |
| Fokus | sichtbarer Fokusring, PIN-Maske setzt den Fokus ins Feld, Fehler mit `aria-live="polite"` |
| Bilder | Alt-Texte (8.2), keine Information nur über Farbe |
| Links | beschreibender Text („Bild öffnen", nicht „hier") |
| Tabellen | `<th>` in Kopfzeilen, keine Layout-Tabellen |
| Bewegung | `prefers-reduced-motion` respektieren, keine Autoplay-Medien |
| Zoom | 200 % ohne horizontales Scrollen (außer Tabellen im eigenen Container) |


---

## 12. Performance-Budgets

| Größe | Budget | Prüfung |
| --- | --- | --- |
| `LCP` Erstaufruf | < 2,5 s bei 4G, kalt | Lighthouse, Staging |
| `INP` | < 200 ms | Feldmessung, 10 Scans |
| Dokument-Antwort | < 128 KB JSON (Publish-Grenze) | API-Test |
| Zusätzliches JS (Rendering) | ≤ 60 KB gzip | Build-Report |
| Anfragen je Ansicht | **1** Inhaltsaufruf (+ Bilder) | Netzwerkprotokoll |
| `304` bei unverändertem Stand | vorhanden | API-Test mit `if-none-match` |
| Bilder | `lazy`, `aspect-ratio`, keine Vorabladung | manuell + Lighthouse |

Regeln: kein Renderblocking, keine Web-Fonts aus Nutzdaten, Bilder erst beim Scrollen, Diagnose-
daten nicht in der Produktionsansicht (Abschnitt 13).

---

## 13. Diagnose und Betrieb

| Element | Staging | Produktion |
| --- | --- | --- |
| TAG-Kontext (`tagId`, Präsentations-Badge) | sichtbar | sichtbar (die ID steht auf dem TAG) |
| Metazeile (`Revision`, `Elemente`, `Dateien`) | sichtbar | **ausgeblendet** (D-61) |
| Funktionsleiste | sichtbar | sichtbar, nur bekannte Labels |
| Log-Panel (`TagStatusPanel`, Requests, Fehler) | sichtbar | **ausgeblendet** |
| Öffentlicher Hinweis („Private Inhalte …") | sichtbar | sichtbar |
| `data-element-id`, `data-element-type` | vorhanden | vorhanden (Tests, Support) |

Zugriffe zählt ausschließlich der Server (`tag_views_daily`: Tag, Tagessumme, keine Person). Kein
Zähler im Client.

---

## 14. Akzeptanzkriterien

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-RND-01 | Ein Scan über die Scan-Domain führt nach `302` und Zugang zu genau **einem** Inhaltsaufruf und dann zur Ansicht | E2E |
| AC-RND-02 | Nach Erfolg enthält die Adresszeile keine Bootstrap-Parameter mehr | E2E |
| AC-RND-03 | Ein direkter Aufruf von `/tag/{tagId}` **ohne Bootstrap und ohne gültige Access-Session/Scan-Quittung** endet in einer neutralen Meldung, ohne Inhaltsaufruf | Unit + E2E |
| AC-RND-04 | Fehlt die Sitzung, antwortet die API `404`; die App zeigt keine Inhalte | API + E2E |
| AC-RND-05 | `view.vault.blocks` ist die einzige Quelle der Auswahl; Element ohne Block wird nicht gerendert | Unit |
| AC-RND-06 | Block ohne `elements[]`-Eintrag rendert Klartext (`paragraphs`, `title`) | Unit |
| AC-RND-07 | `shared`/`private`/`ownerOnly` erreichen den Scanner nie; `viewAs` verengt nur (`403` sonst) | API |
| AC-RND-08 | Jeder Blocktyp aus Abschnitt 6 hat einen Renderer; unbekannte Typen erzeugen kein Markup | Unit |
| AC-RND-09 | RichText gibt nur erlaubte Marks aus; `javascript:`-Links erscheinen als Text | Unit |
| AC-RND-10 | Kein `dangerouslySetInnerHTML` im Rendering-Modul | Review |
| AC-RND-11 | Themes setzen nur `--tag-*`; Farben `#rrggbb`, Schriftgrößen im erlaubten Bereich | Unit |
| AC-RND-12 | Raster: 12 Spalten, Spans/Order je Breakpoint, `minColumnWidth` bricht automatisch um | Unit |
| AC-RND-13 | Mobil < 640 px: eine Spalte, kein horizontales Scrollen der Seite | manuell |
| AC-RND-14 | `single` zeigt genau ein Item (neuestes), `all` zeigt alle sortiert | Unit |
| AC-RND-15 | Leerzustände erscheinen mit Slot-Kapazität und verschwinden bei Inhalt | UI-Test |
| AC-RND-16 | Medien nutzen nur `mediaUrl`; fremde/unbrauchbare URLs werden verworfen | Unit |
| AC-RND-17 | Im Free-Modus existiert kein Download-Link; der Server blockiert zusätzlich | E2E |
| AC-RND-18 | PIN: 5 Fehlversuche sperren 15 Minuten, Meldung neutral | API + E2E |
| AC-RND-19 | `access_version`-Wechsel entwertet bestehende Sessions (`404`) | API |
| AC-RND-20 | Alle API-Antworten `no-store` + `nosniff`; `304` bei unverändertem Stand | API |
| AC-RND-21 | Service Worker cached kein `/api/*` und keine TAG-Inhalte | Unit (SW-Test) |
| AC-RND-22 | Genau ein `h1` je Seite, Fokus sichtbar, Fehler über `aria-live` | manuell + a11y |
| AC-RND-23 | Kontrast ≥ 4.5:1 auch bei eigenem TAG-Theme | manuell |
| AC-RND-24 | Erstaufruf: LCP < 2,5 s (4G, kalt), ≤ 60 KB zusätzliches JS | Lighthouse |
| AC-RND-25 | Diagnose-Metazeile und Log-Panel sind in Produktion nicht sichtbar | Review + E2E |
| AC-RND-26 | Kein TAG-**Inhalt** in `localStorage`, `sessionStorage` oder IndexedDB. Zulässig sind ausschließlich die Scanlist-Metadaten nach Verwaltungs-Spez §3.6 (`tagId`, Name, Features, Zeitpunkte, `scanStored`) – keine Blöcke, Items, Medien, PINs oder Tokens | Unit + manuell |
| AC-RND-27 | Neuer Designer-Elementtyp bricht keine bestehende Ansicht (wird ausgelassen) | Unit |
| AC-RND-28 | Öffentliche Scan-Links (QR, „Link teilen", Gästelink) nutzen die Scan-Domain, nie einen relativen Pfad; die Besitzer-Vorschau nutzt `/tags/{tagId}/preview` | Unit |
| AC-RND-29 | Ältere Dokumente ohne `elements[]` bleiben lesbar (Klartext-Fallback) | Unit |
| AC-RND-30 | Vertragsverletzung (falsches Schema, fremde `tagId`) führt zu einer neutralen Meldung, nie zu Teilinhalten | Unit |
| AC-RND-31 | Ein angemeldeter Eigentümer sieht seine TAGs unter `/tags/{tagId}/preview` **ohne** Bootstrap und **ohne** Edge-Router-Aufruf | E2E |
| AC-RND-32 | Der Besitzer-Weg funktioniert auch für `draft`/`dormant`/`limited`/`expired` – mit Banner „nicht öffentlich" | E2E |
| AC-RND-33 | Ein angemeldeter **Nicht**-Eigentümer erhält `404` und keinen Inhalt – auch nicht mit `viewAs=owner` | API |
| AC-RND-34 | Ohne Benutzer-Session und ohne Bootstrap liefert `/tag/{tagId}` keinen Inhalt und keine Existenz-Aussage | Unit + E2E |
| AC-RND-35 | Liegen Bootstrap **und** Benutzer-Session vor, gilt der Scan-Weg (`scope=public`/`pin`), nicht `owner` | API |
| AC-RND-36 | Ein Access-Cookie allein öffnet keinen Besitzer-Weg; eine Benutzer-Session allein keinen Scan-Weg | API |
| AC-RND-37 | `GET /tags/{tagId}/content` und der Medien-Endpunkt akzeptieren Benutzer-Session **und** Access-Cookie, nie gemischt | API |
| AC-RND-38 | Der ETag unterscheidet Prinzipal und Weg; eine Scanner-Antwort wird nie als `304` für eine Besitzer-Anfrage verwendet | API |
| AC-RND-39 | Ein gespeicherter Scan öffnet `/tag/{tagId}` **ohne** Bootstrap, solange die Access-Session gültig ist | E2E |
| AC-RND-40 | Ein PIN-Wechsel entwertet bestehende Sessions sofort (`404`), lässt die Scan-Quittung aber gültig | API |
| AC-RND-41 | `POST …/access/reauth` stellt mit gültiger Quittung und richtiger PIN ein **neues** Token mit der owner-definierten TTL aus | API |
| AC-RND-42 | Reentry ohne gültige Quittung → `404`, kein Inhaltsaufruf, kein Existenzhinweis | API |
| AC-RND-43 | 5 Fehlversuche sperren 15 Minuten – auch beim Reentry; die Meldung bleibt neutral | API |
| AC-RND-44 | Die Galerie lädt `small` in der Kachel, `medium` in der Großansicht; das Original wird nur für den Download verwendet | UI-Test |
| AC-RND-45 | Der Upload-Button erscheint nur bei servergelieferter Capability; Gäste-Uploads respektieren `afterUpload` (quarantine/ready) | Unit + API |
| AC-RND-46 | Unbekannte Varianten (`?variant=gross`) antworten `404`; es gibt keinen stillen Fallback auf das Original | API |
| AC-RND-47 | `Öffnen` aus der Scanlist nutzt bei gültiger Session den internen Weg; sonst den gespeicherten Scan-Link, der eine frische Signatur liefert – ohne Session gibt es keinen Inhalt | E2E |
| AC-RND-48 | Meldet der Bootstrap `pin_required` und liegt ein gültiges Access-Cookie vor, erscheint **kein** PIN-Dialog; ohne gültige Session erscheint die Maske | E2E |


---

## 15. Offene Entscheidungen

| ID | Entscheidung | Optionen | Vorschlag | Blockiert |
| --- | --- | --- | --- | --- |
| **D-59** | Ort der Rendering-Spezifikation | in der Verwaltungs-Spez? / eigene Datei | **eigene Datei** (`Tag-Rendering-Spezifikation.md`), Verwaltung verweist hierher | dieses Dokument |
| **D-60** | Download im Free-Modus im UI | Client prüft `tier` / **API liefert `capabilities`** | **API liefert die Fähigkeit**, Client zeigt oder versteckt nur | Abschnitt 8.3 |
| **D-61** | Diagnose-Metazeile (Revision/Elemente/Dateien) in Produktion | sichtbar / **ausgeblendet** | **ausgeblendet**, nur Staging | Abschnitt 13 |
| **D-62** | Hero-Titel als `h1` vs. Panel-`h1` | zwei `h1` / **ein `h1`** | **ein `h1`** (Panel), Hero-Titel wird `h2` | Abschnitt 6 |
| **D-63** | Bildvarianten | eine Größe / **`small`/`medium`/original** | **drei Varianten**: `small` 480 px (Kachel), `medium` 1600 px (Hero/Großansicht), `original`; `srcset` in der Galerie | Abschnitt 8.1 |
| **D-64** | Offline-Verhalten der TAG-Ansicht | letzter Stand aus Cache / **nichts** | **nichts** (nur App-Shell) | Abschnitt 10 |
| **D-65** | `get-image-url` (Legacy) | beibehalten / ablösen | **ablösen** durch `items/{contentId}/media`, Legacy nur für Altcode | Abschnitt 8.1 |
| **D-66** | Route der Besitzer-Vorschau | nur `/tag/{tagId}` mit Session / **eigene Route `/tags/{tagId}/preview`** | **eigene Route** für die Verwaltung; `/tag/{tagId}` bedient den Besitzer zusätzlich ohne Bootstrap (2.3, Fall 3) | Abschnitt 2.2 |
| **D-67** | Vorrang bei Bootstrap **und** Session | Besitzer gewinnt / **Scan gewinnt** | **Scan gewinnt** (explizite Scan-Absicht), Besitzer bekommt einen Hinweis in die Verwaltung | Abschnitt 2.3 |
| **D-69** | Cookie-Namensschema | ein Cookie für alle TAGs / **ein Cookie je TAG** | **ein Cookie je TAG** (`myqr24_tag_access_<tagId>`); der Legacy-Name `myqr24_tag_access` wird weiter gelesen | Abschnitt 2.5 |
| **D-70** | PIN-Eingabe ohne neuen Scan | nur mit Bootstrap / **Scan-Quittung** | **Scan-Quittung** (`myqr24_tag_scan_<tagId>`, 180 Tage, `HttpOnly`, in D1 nur Hash), Reentry über `POST …/access/reauth`; **kein** Reentry allein über die `tagId` | Abschnitt 2.6 |
| **D-71** | Sessiondauer des Gastzugangs | fest 30 Tage / **owner-definiert** | **owner-definiert je TAG** (`tag_pin_credentials.session_ttl_seconds`, 5 min … 90 Tage, Default 30 Tage) | Abschnitt 2.5 |
| **D-72** | Upload-Fähigkeit in der Galerie | Client entscheidet / **API liefert `actions`** | **API liefert `actions.upload/delete/moderate`** je Prinzipal; Gäste-Uploads folgen `afterUpload` (`quarantine`/`ready`) | Abschnitt 8.4 |

---

## 16. Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 1.0 | 2026-12-12 | Erste Fassung: Weg vom Scan zur Ansicht, Datenvertrag und Sichtbarkeit, Sicherheit (HTML/URL/Style/PIN/`no-store`), Raster und Theme, Elementkatalog, RichText, Medien inklusive Download-Regel, Zustände, PWA-Cache-Grenzen, Barrierefreiheit, Performance-Budgets, Akzeptanzkriterien AC-RND-01…30, Entscheidungen D-59…D-65 |
| 1.1 | 2026-12-12 | **Zweiter Zugangsweg:** Kapitel 2 unterscheidet jetzt **Scan-Weg** (Edge-Router + Signatur, unverändert) und **Besitzer-Weg** (Benutzer-Session, ohne Signatur, Eigentumsprüfung serverseitig); Auswahlregeln (2.3), Vorrang des Scan-Wegs, Vorschau-Route `/tags/{tagId}/preview`, erweiterte Sichtbarkeitsregeln (3.3), Sitzungsvergleich (2.5), Medien-Credential (8.1), neue Zustände (9), AC-RND-31…38, D-66/D-67 |
| 1.2 | 2026-12-17 | **Gespeicherter Scan, Pin-Reentry und Medienvarianten:** Cookie je TAG (`myqr24_tag_access_<tagId>`), owner-definierte Sessiondauer, sofortiger Widerruf aller PIN-Sessions bei PIN-Wechsel (`pin_version`); neue **Scan-Quittung** (`myqr24_tag_scan_<tagId>`) und `POST …/access/reauth` für die PIN-Eingabe ohne neuen Scan (2.3 Fall 8/9, 2.5, **2.6**, 4.4, 9); Bildvarianten `small`/`medium`/`original` (8.1), Galerie-Upload über servergelieferte `actions` inkl. Gäste-Moderation (**8.4**); AC-RND-03/26 präzisiert, AC-RND-39…46 ergänzt; D-63 revidiert, D-69…D-72 ergänzt |
| 1.3 | 2026-12-17 | **Scan-Link als zweiter Weg aus der Scanlist:** Die Scanlist speichert den kanonischen Scan-Link; `Öffnen` startet einen neuen Scan-Vorgang (frische Signatur, PIN bleibt Pflicht) – 2.6 Regel 9, AC-RND-47 |
| 1.4 | 2026-12-17 | **Session vor PIN-Maske:** Bei gültigem Access-Cookie lädt die Ansicht ohne PIN-Dialog, auch bei `pin_required`-Bootstrap (2.3, Regel 10); die Scanlist zeigt den Scan-Link als aktiven Link und öffnet ohne PIN, solange die Session gilt (AC-RND-47/48) |

---

## Anhang A – Befunde im Ist-Code (Stand 2026-12-12)

Beim Abgleich dieser Spezifikation mit dem Ist-Code der TAG-App (Rendering, API-Credentials,
Zugangswege) aufgefallen. **Nicht umgesetzt**, hier festgehalten, damit es nicht verloren geht.

| # | Befund | Ort | Wirkung | Vorschlag |
| --- | --- | --- | --- | --- |
| 1 | `import type { RenderMaintenanceEntry }` steht **mitten** in der Datei (direkt an das schließende `}` von `ExternalLinkElement` angeschlossen) | `src/rendering/elements.tsx`, Zeile 103 | funktioniert (Imports werden hochgezogen), ist aber irreführend und bricht Sortier-/Lint-Regeln | Import an den Kopf ziehen |
| 2 | Zwei `h1` je Seite: `TagRenderFrame` rendert den TAG-Namen als `h1`, `HeroElement` seinen Titel ebenfalls | `TagRenderFrame.tsx` Zeile 63, `elements.tsx` Zeile 49 | Verstoß gegen die Überschriftenfolge (AC-RND-22, D-62) | Hero-Titel als `h2` |
| 3 | Download-Link für hochgeladene Bilder wird **immer** gesetzt (`downloadable: true`) | `MediaGallery.tsx` Zeile 23 | widerspricht D-32 (kein Download im Free) | Fähigkeit aus der API, sonst kein Link |
| 4 | Metazeile (Revision/Elemente/Dateien) und Funktionsleiste sind immer sichtbar | `TagRenderFrame.tsx` Zeilen 64–80 | interne Zahlen in der öffentlichen Ansicht (D-61) | auf Staging begrenzen |
| 5 | `AccessSession["scope"]` kennt `"login"`, `principalFromScope` bildet es auf `guest` ab | `app-api.ts` Zeile 60, `principal.ts` Zeile 24 | Login-Scope wäre heute nicht stärker als PIN; kein Fehler, aber undokumentiert | in der API-Doku festhalten oder Scope entfernen |
| 6 | `slotCapacity` deckelt auf 24, Leerzustand zeigt höchstens 6 Platzhalter | `items.ts`, `MediaGallery.tsx` | konsistent, aber die Zahl 24 ist nirgends begründet | in Abschnitt 3.5 verweisen (erledigt) |
| 7 | **Kein Besitzer-Weg vorhanden:** `readCredential` akzeptiert nur API-Key und Access-Cookie; der Medien-Endpunkt (`/items/{contentId}/media`) prüft ausschließlich das Access-Cookie; `TagPage` verlangt immer einen Bootstrap | `app-api.ts` Zeilen 324–339 und 565–571, `src/App.tsx` | Kapitel 2.2/2.3 sind heute **nicht** umsetzbar; eine Benutzer-Session führt zu `404` | Konto-Session als drittes Credential (Eigentumsprüfung), Medien-Endpunkt erweitern, `/tags/{tagId}/preview` in der App |
| 8 | `principalFromScope` kennt nur `public`/`pin`; es gibt keinen `owner`-Pfad aus einer Benutzer-Session | `workers/tag-content/principal.ts` | `allowedPrincipalsForScope` kann für Konto-Sessions nichts liefern | Konto-Session → `owner` (und verengend `guest`/`scanner`) ergänzen |

## Anhang B – Zuordnung Code ↔ Kapitel

| Datei | Aufgabe | Kapitel |
| --- | --- | --- |
| `src/App.tsx` (`TagPage`) | Bootstrap, PIN-Maske, Fehlerzustände; **neu:** Besitzer-Weg ohne Bootstrap | 2.1–2.3, 9 |
| `src/services/tagAccessService.ts` | Scan-Zugang, PIN, Access-Session, URL-Hygiene | 2.1, 2.5 |
| `src/services/tagContentView.ts` | Dokument laden und Vertrag prüfen (Credential je Weg) | 3.1, 3.6 |
| `src/config/scanOrigin.ts` | Scan-Domain für Scan-Links (nicht für die Vorschau) | 2.4 |
| `src/rendering/document.ts` | Blöcke ↔ Elemente, Sortierung, Kennzahlen | 3.2 |
| `src/rendering/layout.ts` | Spalten, Spans, Breakpoints | 5.1 |
| `src/rendering/theme.ts` | CSS-Variablen, Stil-Allowlist | 4.3, 5.2 |
| `src/rendering/elements.tsx`, `TagElementRenderer.tsx` | Elementkatalog | 6 |
| `src/rendering/RichText.tsx` | RichText-Regeln | 7 |
| `src/rendering/MediaGallery.tsx`, `DocumentList.tsx`, `items.ts` | Medien und Auswahl | 3.4, 8 |
| `src/rendering/values.ts` | URL- und Typ-Normalisierung | 4.2 |
| `workers/app-api.ts` | Credentials, Sichtbarkeit, ETag, `no-store`, Medien | 2.2, 2.3, 3.3, 4.4, 8.1 |
| `workers/tag-content/project.ts` | Projektion (`view` + `elements`) | 3.1, 3.2 |
| `workers/tag-content/principal.ts` | Sichtbarkeitsregeln (inkl. `owner` aus Konto-Session) | 3.3 |
| `public/service-worker.js`, `public/_headers` | Cache-Grenzen | 10 |

## Anhang C – Nicht Teil dieser Spezifikation

- Verwaltung, Editor, Tarife, Checkout: [`Tag-App-Spezifikation.md`](Tag-App-Spezifikation.md).
- Veröffentlichen und Validieren von Dokumenten (`PUT /content`, `validate.ts`).
- Verhalten des Edge-Routers (Range-Gate, Signatur, `302`).
- Gestaltung von `apps/home-app` und der account-app.

