# Spezifikation: myQR24 TAG-App – TAG-Verwaltung

**Version:** 1.22
**Stand:** 2026-12-28
**Status:** Konzept zur Abstimmung (Struktur verbindlich, Preise und Grenzen sind Konfiguration)
**Gilt für:** `apps/tag-app` – TAG-Erstellung, TAG-Verwaltung, Tarifdarstellung, Checkout-Vorbereitung
**Vorgänger:** [`Plattform-Spezifikation.md`](../../home-app/doc/Plattform-Spezifikation.md) Kapitel 12
(dort ersetzt durch eine Kurzfassung mit Verweis hierher)
**Umsetzungsplan:** [`Umsetzungsplan.md`](Umsetzungsplan.md)
**Führende Tarif-Quelle:** [`Preis-und-Feature-Matrix.md`](../../home-app/doc/Preis-und-Feature-Matrix.md)

---

## 1. Zielbild und Abgrenzung

### 1.1 Zweck

Die TAG-App ist die **zentrale Anwendung** für alles, was ein Besitzer mit seinen TAGs tut:
anzeigen, scannen, anlegen, verwalten, bezahlen. Dieses Dokument beschreibt ausschließlich den
**Verwaltungsteil**: „Meine Tags", die TAG-Erstellung, die TAG-Details, Tarife und den
Checkout-Einstieg.

Das **öffentliche Rendern** von TAG-Inhalten (Scan-Ziel `/tag/{tagId}`, Blöcke, Galerie,
Dokumente, PIN, Freigaben, Lost-&-Found-Meldung, Gästebuch) ist Teil derselben Anwendung, aber
**nicht Teil dieser Spezifikation**. Es ist in
[`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md) beschrieben; Architektur und
Implementierungsnachweis stehen in
[`docs/10-Architecture/TAG_APP_ARCHITECTURE.md`](../../../docs/10-Architecture/TAG_APP_ARCHITECTURE.md)
und [`docs/40-Implementation/tag-app/`](../../../docs/40-Implementation/tag-app/README.md), der Code
unter `apps/tag-app/src/rendering/`.

### 1.2 Was hier spezifiziert wird

| Bereich                | Ergebnis                                                                                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zugang                 | Wer darf was ohne Anmeldung sehen; wie führt der Weg in die angemeldete App (PKCE-Handoff, Rückweg nach der Anmeldung)                                                                        |
| Scanlist               | Geräteseitige Liste der gespeicherten Scans (`/scanlist`): Sortierung nach Datum, optionale Gruppierung nach Features, Öffnen nur mit gültigem Token, PIN-Reentry ohne neuen Scan          |
| Navigation             | Feste Seitenleiste links auf dem Desktop, Drawer auf dem Gerät; Gruppen `Tags verwalten` (`Meine Tags`, `+ TAG hinzufügen`), `Sammlungen & Scans` (`Meine Scans`, `+ Scan hinzufügen`), `Abrechnung` (`Tarife`, `Zahlungen`), `Konto` (`Einstellungen`, `Benachrichtigungen`, `Hilfe`) |
| Meine Tags             | Gruppen nach Zustand, Suche, Sortierung, Filter, Kachel, Zustände, Mobilverhalten                                                                                                              |
| TAG hinzufügen         | Einstieg `/accounts/tags/new` (Assistent oder Claim); Vier-Schritt-Assistent: **Typ → Details → Tarif → Prüfen**, je TAG-Art unterschiedliche Detailfelder                                                                                  |
| TAG-Detail             | Gemeinsamer Kopf, Unter-Navigation, Kennzahlen je TAG-Art inklusive **TAG-Speicher**                                                                                                      |
| Tarife                 | Eine Datenquelle und eine Darstellung für Startseite **und** TAG-App, Kauf-Einstieg per Klick auf einen Tarif                                                                            |
| Checkout               | Erstellen ohne Zahlung, Bezahlvorgang in Staging simuliert, Free sofort aktiv                                                                                                                   |
| Laufzeit und Löschung | Free-Deaktivierung, Kulanz, bezahlte TAGs werden nie wegen Speicher gelöscht (Details in der Matrix)                                                                                           |

### 1.3 Abgrenzung zu den anderen Anwendungen

| Anwendung                                                 | Verantwortung                                                            | Nicht hier                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `home-app` (`www.myqr24.com`)                         | Öffentliche Website, Preisleiter, Erklärungen, Einstieg „TAG anlegen" | Keine TAG-Verwaltung, keine Anmeldung, keine Sitzung           |
| `account-app` (`account.myqr24.com`)                  | Registrierung, Login, Session, Region des Kontos                         | Keine TAG-Fachlogik                                            |
| `tag-app` (**hier**)                              | Verwaltung **und** öffentliche TAG-Ansicht                        | Keine Konto-, Passwort- oder Regionenverwaltung                |
| `edge-router`                                           | Scan-URL auflösen, `tagId` prüfen, sicher weiterleiten               | Keine Inhalte, keine Stufen, keine Sitzungen                   |
| TAG Application API (`apps/tag-app/workers/app-api.ts`) | Autorisierung, Inhalte, Quoten, Entitlements, Belege                     | Keine UI-Entscheidungen                                        |
| TCP/TCC                                                   | Registry, Vorfertigung, Vorratsblöcke                                   | Keine Personendaten, keine Inhalte (siehe Plattform-Spez 19.8) |

### 1.4 Grundsätze

1. **Ein TAG, ein Besitzer, eine Stufe.** Der Preis gilt pro TAG (Plattform-Spez 4.8).
2. **KV = Konfiguration, D1 = Zustand** (ADR-003). Preise, Grenzen und Laufzeiten werden nie im
   Code gepflegt.
3. **Die Anwendung gated, nie der Router.** Der Router kennt keine Stufen.
4. **Alles Serverseitige entscheidet der Server.** Quoten, Stufen, Eigentum und Preise werden bei
   jeder schreibenden Aktion geprüft – der Client sendet Wünsche, keine Werte.
5. **Kein Secret im Browser.** Die TAG-App hält kein API-Key und kein Zahlungsgeheimnis
   (ADR-004); Browser-Clients nutzen Authorization Code + PKCE.

---

## 2. Begriffe (verbindlich)

| Begriff                                | Bedeutung                                                                                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **TAG**                          | Ein physischer oder gedruckter Code mit `tagId`; technisch ein Datensatz in D1 plus Inhalte in R2                                       |
| **TAG-Art** (Preset)             | Startkonfiguration: `dynamic-link`, `lost-found`, `content-vault`, `event` („Veranstaltung")                                     |
| **Feature**                      | Additive Fähigkeit am TAG (`tag-vault`, `tag-guestbook`, `release`, `tag-chat`, `redirect`)                                    |
| **Stufe** (Tier)                 | `free`, `starter`, `standard`, `comfort`, `premium`, `all` – Preis und Grenzen je TAG                                        |
| **Entitlement**                  | Der bezahlte oder befristete Anspruch eines TAGs: Stufe, `config_version`, `valid_until`                                              |
| **TAG-Speicher**                 | Belegter Speicher des TAGs (Medien in R2) gegen die Grenze der Stufe plus Erweiterungen                                                   |
| **Test-Slot**                    | Genau ein Free-TAG pro Konto darf gleichzeitig `active` sein                                                                            |
| **Entwurf** (`draft`)          | TAG-Datensatz ohne abgeschlossene Zahlung; nicht öffentlich, jederzeit löschbar                                                         |
| **Scanlist**                     | Geräteseitige Liste der gespeicherten Scans (`/scanlist`, 3.6) – nur Metadaten, keine Inhalte, keine Tokens                           |
| **Cache-TAG / Scanlist-Eintrag** | Ein im Browser des Geräts gescannter TAG, der (noch) keinem Konto gehört; in v1 in der Scanlist sichtbar, Übernahme (G2) folgt Phase 2 |
| **Übernahme**                   | Ein Scanlist-Eintrag wird in das Konto übertragen (Claim/Transfer), Phase 2                                                              |
| **Beleg**                        | `payment_intents` + `payment_events` eines Kaufs, in Staging mit Kennzeichen `SIMULATION`                                           |

---

## 3. Zugang: angemeldet, Gast und der Weg dazwischen

### 3.1 Angemeldet (v1, Kern)

Die Verwaltung ist **vollständig** angemeldet. Ein TAG entsteht nur im Konto, weil Ausgabe
(Vorratsblock, Zähler), Region, Quote und Entitlement Zustand sind – also D1-Zustand, der einen
Besitzer braucht.

| Element             | Festlegung                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sitzung             | Bearer-Token aus `POST /api/v1/token` (PKCE), Aufbewahrung in `sessionStorage` je Tab                                                                                                        |
| Prüfung            | `GET /api/v1/session` vor jedem Verwaltungsaufruf; `401` → neue Anmeldung                                                                                                                   |
| Region              | Aus dem Konto, **nicht** frei wählbar; Abweichung → `region_mismatch`                                                                                                                  |
| Eigene TAGs ansehen | **Benutzer-Session genügt** – ohne Scan-Signatur und ohne Edge-Router über `/accounts/tags/{tagId}/preview` (Rendering-Spez §2.2). Fremde TAGs brauchen den Scan-Weg; ohne beides kein Inhalt |
| Abmelden            | Token löschen **und** IdP-Session löschen (`POST /api/v1/logout`), dann `/`                                                                                                          |
| Kontowechsel        | neuer PKCE-Durchlauf, alter Tab verliert die Sitzung                                                                                                                                             |

### 3.2 Ohne Anmeldung (Gast) – Stufenplan

Der Gast-Modus ist bewusst **gestuft**: v1 enthält G0 (keine Verwaltung ohne Anmeldung) und die
Scanlist G1; Übernahme (G2) und lokale TAG-Erstellung (G3) folgen später.

| Stufe                         | Umfang                                                                                                                                                                                                                                                                                                                                       | Status          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **G0 (v1)**             | Keine Verwaltung ohne Anmeldung. Der gesamte Bereich `/accounts/*` ist über **eine** Guard-Route geschützt und leitet auf die Anmeldung um; danach geht es an die gewünschte Stelle zurück. Öffentliche TAG-Ansicht `/tag/{tagId}` funktioniert ohne Konto (bestehendes Rendering). **Eigene TAGs** sieht der Besitzer angemeldet ohne Scan über `/accounts/tags/{tagId}/preview` (Rendering-Spez §2.2). | **v1**    |
| **G1 (v1) – Scanlist** | Geräteseitige Liste **aller gespeicherten Scans** unter `/scanlist` (3.6): Metadaten je Scan, sortierbar nach Datum, optional gruppiert nach Features. Öffnen nur mit gültigem Access-Token; für PIN-TAGs nach PIN-Eingabe ohne neuen Scan. Kein Erstellen, kein Bearbeiten, kein Bezahlen.                                      | **v1**    |
| **G2 (Phase 2)**        | **Übernahme** einzelner Scanlist-Einträge in das angemeldete Konto (explizit per Knopfdruck, mit Bestätigung und Ergebnisliste)                                                                                                                                                                                                     | geplant         |
| **G3 (Phase 3)**        | „Meine TAGs" aus lokal gespeicherten, selbst erstellten TAGs ohne Konto                                                                                                                                                                                                                                                                     | zurückgestellt |

**Verbindliche Regeln für G1/G2 (schon jetzt festgelegt, damit nichts falsch wächst):**

1. Ein Scanlist-Eintrag (Cache-TAG) liegt in **IndexedDB** (`myqr24.tags`), nie in einem Cookie und
   nie im Service-Worker-Cache; er verschwindet mit „Gerät vergessen" restlos.
2. Ein Scanlist-Eintrag ist **kein** TAG im Sinne der Verwaltung: keine Stufe, keine Quote. Erlaubte
   Aktionen im Gast-Modus sind ausschließlich `ansehen`, `PIN erneut eingeben`, `aus Liste entfernen` und `in Konto übernehmen` (G2) – kein Erstellen, Bearbeiten, Bezahlen.
3. Ein Gerät kann nur TAGs anbieten, deren Sichtbarkeit es beim Scan erhalten hat. Verweigert der
   Server den Zugang (`404`, PIN gewechselt, TAG gesperrt oder deaktiviert), bleibt der Eintrag
   sichtbar, ist aber nicht öffenbar und wird als „Zugang beendet" gekennzeichnet.
4. **Erstellen ist ohne Anmeldung nie möglich.** Der Eintrag `TAG hinzufügen` ist im Gast-Modus
   sichtbar, führt aber immer zuerst zur Anmeldung (3.4).
5. Die Übernahme (G2) ist ein **Claim**: sie braucht die Berechtigung des Besitzers (Claim-PIN
   oder bestehender Login am Zielkonto) und ist damit serverseitig entscheidbar, nicht im Client.
6. Nach erfolgreicher Übernahme wird der Scanlist-Eintrag gelöscht; ein zweiter Übernahmeversuch
   liefert `already_owned`.

### 3.3 Was ohne Anmeldung auf keinen Fall passiert

| Aktion                            | Ohne Anmeldung                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Eigene TAGs listen (`/accounts/tags`)    | nein – Anmeldung                                                                               |
| TAG hinzufügen (`/accounts/tags/new`)     | nein – Anmeldung, auch nicht als Entwurf                                                       |
| Tarife ansehen                    | **ja** – öffentlich, cachebar (gleiche Daten wie `home-app`)                          |
| Öffentliche TAG-Seite ansehen    | ja – bestehendes Rendering                                                                     |
| Konto, Zahlungen, Belege          | nein                                                                                            |
| Scanlist anzeigen (`/scanlist`) | **ja** – nur geräteseitige Metadaten, ohne Anmeldung                                    |
| TAG aus der Scanlist öffnen      | ja – **nur** mit gültigem Access-Token; PIN-TAGs nach PIN-Eingabe ohne neuen Scan (3.6) |
| Scanlist-Eintrag übernehmen (G2) | ja, aber die Übernahme verlangt Anmeldung (G2)                                                 |

Begründung: Erstellen ist ein **Ausgabevorgang** (Vorratsblock, `tag_issuance_counter`,
`tag_ownership`) und damit ein schreibender, quotengebundener Akt. Ein anonymer Ausgabepfad wäre
Missbrauchsfläche ohne Besitzer – deshalb ausgeschlossen, nicht nur „ausgeblendet".

### 3.4 Anmelde-Handoff (PKCE) mit Rückweg

Der Weg ist derselbe wie in der Startseite (ADR-004), ergänzt um ein **Rücksprungziel**:

```text
/tags/new?art=event          (oder /tags, /tags/{id}, /tarife)
  -> /auth/start?returnTo=/tags/new?art=event
     |  Client erzeugt code_verifier (48 Byte), state (16 Byte), S256-Challenge
     |  sessionStorage: { verifier, state, returnTo }
     +-> 302  account-staging.myqr24.com/login
                ?redirect_uri=https://app-staging.myqr24.com/auth/callback
                &state=<nonce>
                &code_challenge=<S256>
                &code_challenge_method=S256
  -> Login / Registrierung in der account-app
  -> 303 /auth/callback?code=…&state=…
     |  state prüfen, POST /api/v1/token {code, redirect_uri, code_verifier}
     |  token in sessionStorage, verifier löschen
     +-> 302 returnTo (nur relative Pfade der eigenen Origin)
```

| Regel              | Festlegung                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `returnTo`       | **nur** Pfade der eigenen Origin (`/…`), nie absolute URLs; Allowlist-Präfixe `/accounts/tags`, `/tarife`, `/accounts/payments`, `/accounts/configurations`, `/accounts/messages`, `/scanlist` |
| Gültigkeit        | `state` einmalig, 10 Minuten; Mismatch → `invalid_state`, kein Login                                                                                                                  |
| Verifier           | 43–128 Zeichen `[A-Za-z0-9-._~]`, nur im `sessionStorage`, nach dem Tausch gelöscht                                                                                                  |
| Fehler             | `invalid_grant`, `invalid_state`, `token_unavailable` → neutrale Meldung + `Erneut anmelden`                                                                                      |
| Kein Redirect-Loop | schlägt der Tausch fehl, zeigt `/auth/callback` die Meldung statt erneut umzuleiten                                                                                                     |
| Deep-Link-Erhalt   | `art` (TAG-Art) und `tier` (Stufe) werden über die Anmeldung hinweg mitgeführt                                                                                                       |

**Deep-Link vom Tarifklick der Startseite:** `GET /tags/new?art=event&tier=comfort&step=details`.
Nach der Anmeldung steht der Assistent **direkt auf Schritt 2** mit vorbelegter Art und
vorbelegtem Tarif; Schritt 1 bleibt über den Schrittweg erreichbar.

### 3.5 Sitzung und Zustand im Client

| Speicher                                | Inhalt                                                | Lebensdauer                                   |
| --------------------------------------- | ----------------------------------------------------- | --------------------------------------------- |
| `sessionStorage` `myqr24.session`   | Bearer-Token, `expiresAt`                           | Tab-Sitzung                                   |
| `sessionStorage` `myqr24.pkce`      | `verifier`, `state`, `returnTo`                 | bis zum Tausch                                |
| `localStorage` `myqr24.draft.<art>` | Assistent-Entwurf (Schritt, Felder)                   | 7 Tage, „Entwurf verwerfen" löscht          |
| `localStorage` `myqr24.ui.tags`     | Gruppen auf/zu, Sortierung, Ansicht                   | bis zum Zurücksetzen                         |
| IndexedDB `myqr24.tags` (Store `scans`) | **Scanlist**-Einträge je myQR24-TAG (Metadaten, 3.6) | bis Eintrag entfernt oder „Gerät vergessen" |
| IndexedDB `myqr24.tags` (Store `captures`) | weitere Scans: fremder Link, Text, WLAN (3.6/3.9) | bis Eintrag entfernt oder „Gerät vergessen" |

**Nichts davon** enthält Preise, Stufen, Quoten oder Berechtigungen als Entscheidungsgrundlage –
nur Anzeigezustand. Die Scanlist enthält **keine** Inhalte, **keine** Tokens und **keine** PIN-Werte;
Tokens liegen ausschließlich in `HttpOnly`-Cookies.

### 3.6 Scanlist `/scanlist` (G1)

Die Scanlist ist die **geräteseitige Übersicht aller gespeicherten Scans**. Sie ist keine
Verwaltung und keine Zugriffsberechtigung: Sie zeigt nur TAGs, die dieses Gerät bereits geöffnet
hat, und jede Ansicht prüft weiterhin serverseitig das Access-Token.

**Speicher (verbindlich):** IndexedDB `myqr24.tags`, **ein Eintrag je `tagId`** im Store `scans` (ein erneuter Scan
aktualisiert den Eintrag, er dupliziert ihn nicht). Gespeichert werden ausschließlich Metadaten:

| Feld                              | Bedeutung                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tagId`                         | gescannter TAG                                                                                                                                                      |
| `scanUrl`                       | **kanonischer Scan-Link** (`https://s.myqr24.com/t/<tagId>`, in Produktion `https://p.myqr24.com/t/<tagId>`) – erneut aufrufbar, enthält kein Geheimnis |
| `displayName`, `presentation` | Anzeige aus `view.tag`                                                                                                                                            |
| `enabledFeatures[]`             | Feature-Gruppierung (`vault`, `lost-found`, `guestbook`, `check-in`)                                                                                        |
| `art`                           | TAG-Art, nur wenn die API sie liefert                                                                                                                               |
| `mode`                          | `pin` (nach PIN bestätigt) oder `public`; **fehlt**, solange der TAG nur gescannt wurde (Kamera-Scanner, Anzeige „unbekannt")                                        |
| `addedAt`                       | Zeitpunkt der **Aufnahme in die Scanlist**; wird nie überschrieben (Altbestand übernimmt den ersten Scan-Zeitpunkt)                                         |
| `scannedAt`, `lastOpenedAt`   | ISO-Zeitpunkte für Sortierung und Anzeige                                                                                                                          |
| `sessionExpiresAt`              | Ende der Access-Session (Anzeige, keine Entscheidung)                                                                                                               |
| `scanStored`                    | `true`, wenn das Gerät eine Scan-Quittung für den PIN-Reentry besitzt                                                                                           |
| `location?`                     | optional: Position (`latitude`, `longitude`, `accuracyMeters?`, `capturedAt`) – nur nach Opt-in, nur lokal, nie serverseitig (3.9)                               |

**Nicht gespeichert:** Blockinhalte, Items, Medien, Theme, RichText, PIN-Werte und **keine**
Tokens. Tokens liegen ausschließlich in `HttpOnly`-Cookies (`myqr24_tag_access_<tagId>`,
`myqr24_tag_scan_<tagId>`); die Scanlist enthält nur Verweise.

**Weitere Scans (`captures`, 3.9):** Fremde Links, Text und WLAN-Codes liegen im selben IndexedDB
unter `captures` (Schlüssel `id`, Dedupe über URL/Text/SSID). Sie erscheinen unter der TAG-Liste als
Abschnitt **„Weitere Scans"** mit Chip (`Link`/`Text`/`WLAN`), Zeiten, optionaler Position und den
Aktionen `Öffnen` (nur `http(s)`, **neuer Tab**), `TAG speichern` (Sammlung) und `Entfernen`.
WLAN-Passwörter werden nie gespeichert.

**Sortierung und Gruppierung** (URL-Zustand `?sort=&group=`, teilbar und mit funktionierendem
Zurück-Button):

| Wert                     | Wirkung                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sort=date` (Default)  | `lastOpenedAt` absteigend, Fallback `scannedAt`                                                                                                                                                        |
| `sort=scanned`         | `scannedAt` absteigend                                                                                                                                                                                   |
| `group=feature`        | Gruppen in fester Reihenfolge `vault` → `lost-found` → `guestbook` → `check-in`; ein TAG mit mehreren Features erscheint in der Gruppe seines **ersten** Features, die weiteren als Chips |
| `group=none` (Default) | flache Liste                                                                                                                                                                                               |

**Scan-Link:** Jeder Eintrag speichert den kanonischen Scan-Link des TAGs. Er wird als **aktiver
Link** angezeigt (`s.myqr24.com/t/<tagId>`). Der Link enthält kein Geheimnis (die TAG-ID steht auf
dem TAG); gespeichert werden nur Links der konfigurierten Scan-Origins (Staging/Production/lokaler
Edge), fremde Hosts oder Pfade werden verworfen.

**Öffnen (Reihenfolge, verbindlich):**

1. **Gültige Access-Session** (`sessionExpiresAt > jetzt`): `Öffnen` nutzt den internen Weg
   `/tag/<tagId>` mit dem vorhandenen Cookie – **kein erneuter PIN**.
2. **Scan-Quittung** (`mode = "pin"` und `scanStored = true`): PIN-Maske „Zugangscode erneut
   eingeben" (Rendering-Spez §2.6); nach gültiger PIN neues Token – **ohne** neuen Scan.
3. **Scan-Link**: `Öffnen` startet den Link; der Edge-Router stellt eine **frische** Signatur aus.
   Ein PIN-TAG verlangt danach weiterhin den Zugangscode.
4. Andernfalls ist der Eintrag nicht öffenbar („TAG erneut scannen").

Andernfalls ist `Öffnen` deaktiviert und der Eintrag zeigt „Der Zugang ist abgelaufen – TAG erneut
scannen". Ein Eintrag ohne Zugang wird **nicht** automatisch gelöscht; er bleibt als Erinnerung,
bis der Nutzer ihn entfernt.

**Aktionen je Eintrag:** `Öffnen` (Session ohne PIN oder Scan-Link) · `PIN eingeben` (nur bei
vorhandener Scan-Quittung) · `Aus Liste entfernen`. Die Übernahme in die Sammlung findet **nicht**
hier statt, sondern unter „Meine Sammlung" (3.7).

**Zeitangaben je Karte:** `Hinzugefügt` (addedAt, unveränderlich), `Zuletzt gescannt` (scannedAt)
und `Zuletzt geöffnet` (lastOpenedAt) – jeweils in der Locale der App (`de-DE`), umbruchfähig.
`Aus Liste entfernen` löscht den lokalen Eintrag und widerruft Session **und** Scan-Quittung
serverseitig (`POST /api/v1/tags/{tagId}/access/revoke`). Am Seitenfuß steht
`Alle Scans von diesem Gerät entfernen` (= „Gerät vergessen", löscht IndexedDB `myqr24.tags` restlos).

**Zustände:**

| Zustand                        | Anzeige                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Laden                          | Skeletons in Listenform, kein Vollbild-Spinner                                                                   |
| Leer                           | „Noch kein TAG gescannt" + Hinweis, wie ein TAG gescannt wird                                                   |
| Zugang beendet                 | Eintrag bleibt, Badge „Zugang beendet", `Öffnen` deaktiviert, `PIN erneut eingeben` nur bei `scanStored` |
| TAG gesperrt (`suspended`)   | Eintrag bleibt, Badge „gesperrt", kein Inhalt, kein Support-Detail                                              |
| Offline / API nicht erreichbar | Liste bleibt lesbar (Metadaten), alle `Öffnen`-Aktionen deaktiviert                                           |
| Gerät vergessen               | Liste leer, IndexedDB `myqr24.tags` gelöscht                                                                  |

**Abgrenzung:** keine Empfehlung, kein Ranking, keine Zählung im Client, kein Export der Liste.
Die Scanlist selbst braucht **keine** Anmeldung und bleibt ohne Sitzung lesbar. Wer die Scanlist
sieht, sieht **keine** Inhalte – nur Namen und Zeitpunkte. Das ist Absicht (Rendering-Spez §4.5).
Über der Liste steht ausschließlich die Zeile **„Scans verwalten: `Login`"** (ohne Sitzung) bzw.
**„Scans verwalten: `Meine Sammlung`"** (angemeldet) – kein Konto-Schalter je Eintrag und kein
Account-API-Aufruf auf dieser Seite. Die Sammlung selbst liegt unter 3.7. Die optionale Position
(3.9) wird nur lokal gespeichert und mit einem externen Kartenlink angezeigt.

### 3.7 Sammlung „Meine Scans" `/accounts/collections/scans` (G1)

Die Sammlung ist eine **Favoritenliste**. Sie liegt im **Verwaltungsrahmen** (Seitenleiste, Gruppe
SAMMLUNGEN & SCANS) und ist **keine** TAG-Verwaltung: Gespeichert wird jede URL bzw. jeder Scan-Text bis
**255 Zeichen** – ohne Domain-, Schema- oder Erreichbarkeitsprüfung. Fremde QR-Codes liefern damit
nur URL + Zeitpunkt. Alte Pfade (`/account/scans`, `/tags/scans`) sind ersatzlos entfernt und fallen
auf die Startseite zurück.

**Anmeldung:** Der gesamte Baum `/accounts` ist über eine **einzige** Guard-Route geschützt
(`RequireSession` in der Layout-Route, `returnTo=/accounts/collections/scans`); `/accounts` steht in
der Allowlist (3.4).

**Was gespeichert wird (verbindlich):** `id`, `url`, `added_at`. Keine TAG-ID-Spalte, keine Scan-/
Öffnungszeiten, keine Inhalte, kein Fremdschlüssel. Nur bei **Plattform-URLs**
(`https://p.|s.myqr24.com/t/<tagId>`, lokal Loopback) wird die TAG-ID abgeleitet und `reachable`
berechnet; für alle anderen Einträge fehlen beide Felder.

| Fall | Anzeige | Öffnen |
| --- | --- | --- |
| Plattform-TAG **und** Cache | Name, Features, `Zuletzt gescannt`/`Zuletzt geöffnet` aus dem Cache | Session → Quittung → Scan-Link |
| nur Plattform-TAG | `TAG <tagId>`, Zeiten „–", Hinweis „Nicht im Cache dieses Geräts" | Scan-Link |
| fremde URL / Text | Hostname bzw. Rohtext, Zeiten „–" | `http(s)` als Link, sonst nur Anzeige |
| TAG gelöscht/deaktiviert | Badge **„Nicht erreichbar"** + Hinweis, Eintrag **bleibt** | Scan-Link (Edge-Router antwortet selbst) |
| nur Cache | Badge „Nur im Cache", Übernahme über den Schalter | wie 3.6 |
| fremder Link/Text/WLAN (nur Cache) | Chip `Link`/`Text`/`WLAN`, Label, Zeiten, `Position` (falls Opt-in) | Link im neuen Tab; WLAN/Text nur Anzeige |

**Grundsatz:** Das Löschen oder Deaktivieren eines TAGs berührt **keine** Sammlung. Fehlt die
`tag_routing`-Zeile (Hard-Delete) oder ist der Status `deactivated`/`deletion_pending`, wird der
Eintrag nur als nicht erreichbar markiert – nichts wird automatisch entfernt.

**Limit:** 500 Einträge je Konto; die API liefert `used` und `limit`, die Ansicht zeigt „N von 500".
Eine spätere tarifabhängige Erhöhung ändert nur den Serverwert.

**Filter/Sortierung:** `?scope=all|account|cache`, `?sort=added|scanned|opened` (Default `added`,
absteigend, fehlende Werte am Ende). Kopf zählt „N von 500 Einträgen · A im Konto · M nur im Cache".

**Aktionen je Zeile:** `Öffnen` · `Link öffnen`/`Über Scan-Link öffnen` · Schalter **`In Sammlung`**
(aus = entfernen, ein = Cache-Eintrag übernehmen) · bei Cache-Treffern `Aus Cache entfernen`.
Die Entfernungen sind unabhängig.

**Abgrenzung:** keine Besitzübernahme (G2, `tag_ownership`), keine Check-in-Collection
(`docs/20-Special-Specifications/TAG_CHECKIN_COLLECTIONS_CAMPAIGNS.md`), keine Inhalte, keine
Berechtigung. Fremde URLs werden **nicht** abgerufen (kein SSRF); sie sind reine Merkzettel.

### 3.8 Scan hinzufügen `/accounts/collections/scans/new` (G1)

Ein Feld (Textarea, `maxlength=255`), Placeholder „URL oder Scan-Text einfügen". **Keine
Validierung**: getrimmt, nicht leer, höchstens 255 Zeichen – alles andere speichert der Server.
Steuerzeichen werden serverseitig entfernt.

| Eingabe | Ergebnis |
| --- | --- |
| `https://example.com/…`, `http://…` | gespeichert und als Link geöffnet |
| `javascript:…`, reiner Text | gespeichert, **nie** als Link gerendert |
| leer / nur Leerzeichen | Button deaktiviert, Hinweis „Maximal 255 Zeichen" |
| > 255 Zeichen | Feldfehler (Client) bzw. `400 invalid_entry` (Server) |
| bereits vorhanden (gleiche URL, gleiches Konto) | idempotent: `created:false`, vorhandener Eintrag bleibt |
| Limit erreicht | `409 limit_reached`, Hinweis „Sammlung ist voll" |

Nach Erfolg: zurück zur Liste mit Hinweis; `401` führt über das Gate zur Anmeldung.
Der Kamera-Scanner (3.9) kann denselben Text direkt liefern.

### 3.9 Kamera-Scanner `/scanner` (G1)

Der Scanner ist **kein Teil des Start-Bundles**: Route, Kamera-Code und Decoder liegen in eigenen
Chunks (`ScannerPage`, `jsQR`) und werden erst beim Aufruf geladen. Der Einstieg ist der große
Button **„QR-TAG scannen"** auf der Startseite; **„NFC-TAG scannen"** ist bis Phase 2 deaktiviert.

**Ablauf:** `Kamera starten` (User-Gesture) → `getUserMedia` (`facingMode: environment`) → Decode
alle 250 ms (nativer `BarcodeDetector`, sonst `jsQR`) → Treffer → **Cache schreiben** → Ergebnis
zeigen → erst dann öffnen. Ohne Kamera/Erlaubnis: klare Fehlermeldung + **„Foto aufnehmen"**
(`input capture`, Auswertung ausschließlich lokal).

**Cache zuerst (verbindlich):** Jeder Scan wird **vor** jeder Aktion lokal gespeichert – auch ohne
Anmeldung und auch dann, wenn der Nutzer danach nicht öffnet.

| Inhalt | Ablage | Zusatz |
| --- | --- | --- |
| myQR24-TAG (`p./s.myqr24.com/t/<id>`, Loopback) | `scans` (`tagId`) | `mode` bleibt offen („unbekannt"), bis die TAG-Ansicht ihn kennt; `scanUrl` kanonisch ohne Query |
| fremder Link (`http(s)`) | `captures` (`id`) | `url`, `host`; Öffnen nur in neuem Tab |
| Text (kein Link) | `captures` | Rohtext (max. 2048 Zeichen), keine Öffnen-Aktion |
| WLAN (`WIFI:…`) | `captures` | `ssid`, `security`, `hidden`, `hasPassword` – **kein Passwort** |

**Ergebnis-Aktionen:**

| Typ | Primär | Sekundär |
| --- | --- | --- |
| myQR24-TAG | `TAG öffnen` (gleicher Tab, signierter Bootstrap) | `TAG speichern` (Sammlung) |
| fremder Link | `Öffnen` (**neuer Tab**, `noopener,noreferrer`) | `TAG speichern` |
| WLAN | `WLAN-Details` (SSID, Sicherheit, Passwort kopieren) | `TAG speichern` (`WLAN: <ssid>`) |
| Text | – | `TAG speichern` (Rohtext ≤ 255) |

`TAG speichern` ohne Sitzung legt genau diesen Treffer in `sessionStorage`
(`myqr24.scanner.pending`, 15 Minuten) und leitet zu `/auth/start?returnTo=/scanner`; nach der
Rückkehr wird er einmalig übernommen. `http(s)` ist die einzige öffnungsfähige Form;
`javascript:`/`data:`/Text werden nie geöffnet. WLAN-Passwörter werden nie in die Sammlung
übernommen und nie an die API gesendet.

**Optionen (Geräte-Opt-ins, Standard aus):**

| Opt-in | Wirkt nur, wenn | Ohne Voraussetzung |
| --- | --- | --- |
| Scans automatisch in meine Sammlung übernehmen | `status = authenticated`; gilt für TAGs und fremde Links | Schalter grau + „Nur mit Anmeldung" + Login-Link |
| Position beim Scannen merken | `navigator.geolocation` vorhanden | Schalter grau + „Dieses Gerät unterstützt keine Position" |

- **Position:** einmal pro Scan (`latitude`, `longitude`, optional `accuracyMeters`, `capturedAt`), gespeichert **nur** in `ScanEntry.location` bzw. `ScanCapture.location`; Anzeige in Scanlist und Sammlung mit externem OSM-Link. Keine Übertragung an die API, keine Auswertung im Server, Löschen mit dem Eintrag oder „Gerät vergessen".
- **WLAN:** Der QR-Code wird erkannt, angezeigt und gespeichert (SSID, Sicherheit, versteckt, `hasPassword`). Browser dürfen **kein** WLAN beitreten – der Screen nennt den Weg über das System-WLAN-Menü und bietet Kopieren für SSID/Passwort. Passwörter bleiben aus Cache und Sammlung heraus.
- **Grenzen:** `captures` maximal 500 Einträge (ältester `lastOpenedAt` fällt heraus), Rohinhalt maximal 2048 Zeichen; kein Server-Aufruf außer `POST /api/v1/me/collections/scans` beim Speichern.
- **NFC (Phase 2):** `NDEFReader` mit Feature-Detection, gleicher Ergebnis-View; auf iOS nicht verfügbar, Button bleibt deaktiviert.



---


## 4. Informationsarchitektur und Navigation

### 4.1 Seitenleiste (Desktop fix, Gerät als Drawer)

Die App bekommt eine **feste Seitenleiste links** (Vorlage:
[`assets/Screenshot 2026-12-11 215459.png`](<assets/Screenshot%202026-12-11%20215459.png>)).
Inhaltsspalte rechts, maximal 84 rem, linksbündig.

Seit 1.19 liegt die **Kopfzeile über die volle Breite** (Marke `myQR24` + Titel) und klebt beim
Scrollen oben; darunter beginnt links die Seitenleiste (`17rem`, Trennlinie, ohne eigenen Rahmen)
und rechts die Arbeitsfläche. Konto und `Abmelden` stehen ausschließlich im Konto-Bereich der
Seitenleiste. Beide Bereiche sind **Flächen statt Karten**; `.admin-page` bringt keinen Rahmen und
kein Padding mehr mit. Karten bleiben TAG-Zeilen, Struktur-Panels und Formularen vorbehalten. Ab
1280 px kann die Arbeitsfläche eine **rechte Spalte** (`aside`, z. B. TAG-Konfiguration) aufnehmen;
darunter rutscht sie unter den Inhalt.

Auf dem Gerät bleibt die Kopfzeile identisch (Marke, Titel, Burger **rechts**). Die Seitenleiste ist
standardmäßig ausgeblendet und öffnet als **Panel von rechts**; es ist scrollbar und schließt über
das **X** oben rechts, den Schleier, `Esc` oder einen **Wisch nach rechts**.

```text
+----------------------+----------------------------------------------------------------+
| [Logo] myQR24        |  Meine Tags                          [ + TAG hinzufügen ]     |
|                      |  Jeder TAG, seine Inhalte, sein Status.                       |
| TAGS VERWALTEN       |                                                               |
|  * Meine Tags        |  [ Suche: Name oder TAG-ID ]  Sortierung [Zuletzt v]          |
|  + TAG hinzufügen    |  Filter: [Art v] [Aktiv] [Free-Test] [Limit]                  |
| SAMMLUNGEN & SCANS   |                                                               |
|  Meine Scans         |  AKTIV - 2                                                    |
|  + Scan hinzufuegen  |  +-------------------------------------------------------+    |
| ABRECHNUNG           |  | [Bild][Bild][Bild]  Sylvester 2026          [QR][Rad] |    |
|  Tarife              |  |                    Veranstaltung - t/4f7k2m           |    |
|  Zahlungen           |  |                    12.03.2026 - 25 Fotos - 9 MB       |    |
| KONTO                |  |                    gueltig bis 11.03.2028 - 812 Tage  |    |
|  Einstellungen       |  |                    [======------] TAG-Speicher        |    |
|  Benachrichtigungen  |  |                    [ Oeffnen -> ]                     |    |
|  Hilfe               |  +-------------------------------------------------------+    |
| [Avatar] Name        |                                                               |
|         Konto        |                                                               |
+----------------------+----------------------------------------------------------------+
```

| Gruppe               | Einträge                                                                                  | Regel                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **TAGS VERWALTEN** | `Meine Tags` (aktiv), `+ TAG hinzufügen` | Immer sichtbar; `+ TAG hinzufügen` ist auch im Gast-Modus sichtbar und führt zur Anmeldung |
| **SAMMLUNGEN & SCANS** | `Meine Scans`, `+ Scan hinzufügen` | Favoritenliste (3.7/3.8); `Meine Scans` öffnet `/accounts/collections/scans`, `+ Scan hinzufügen` das Formular |
| **ABRECHNUNG** | `Tarife`, `Zahlungen`                                                                  | `Tarife` auch ohne Anmeldung nutzbar (öffentlich); `Zahlungen` nur angemeldet                                                              |
| **KONTO**      | `Einstellungen`, `Benachrichtigungen`, `Hilfe`                                       | `Hilfe` öffnet `https://www.myqr24.com/de/hilfe` in einem neuen Tab                                                                        |
| **Fuß**       | Nutzerkarte: Avatar (Initialen), Anzeigename, `Persönliches Konto` → `Einstellungen` | Ohne Anmeldung stattdessen `Anmelden` / `Registrieren`                                                                                      |

- Der aktive Eintrag ist **immer** markiert (`aria-current="page"`), zusätzlich zur Farbe.
- Die Seitenleiste enthält **keine** Rendering-Einträge (Galerie, Gästebuch, Live-Wand): das ist
  die öffentliche Sicht und gehört nicht zur Verwaltung.
- Zähler nur dort, wo sie eine Handlung auslösen (`Zahlungen` mit offenem Intent → Punkt).
- Das **Gruppenlabel** ist eine Überschrift, das **Eintragslabel** die Aktion; sie dürfen sich
  unterscheiden (`Tags verwalten` → `Meine Tags`). `hinzufügen` bezeichnet den Einstieg,
  `erstellen` die abschließende Aktion (Knopf in Schritt 4 des Assistenten, §6).

### 4.2 Kopfzeile

| Element         | Inhalt                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| Links           | Marke `myQR24` (Icon + Wortmarke) → `/accounts/tags`; daneben der Seitentitel |
| Rechts          | Burger **nur auf dem Gerät** (3 Striche) → öffnet das Menü-Panel von rechts |
| Konto           | ausschließlich unten in der Seitenleiste (E-Mail + `Abmelden`), nicht in der Kopfzeile |
| Abmelden        | Beendet die Sitzung und wechselt zur **öffentlichen Startseite `/`** (nicht in die Anmeldung) |
| Nicht vorhanden | globale Suche, Benachrichtigungsglocke (beides später; kein Platzhalter)                             |

#### 4.2.1 Öffentliche Kopfzeile (`PublicHeader`)

Startseite, Testfälle, Scanlist, Scanner und TAG-Ansicht nutzen eine eigene, schlanke Kopfzeile
(ohne Seitenleiste):

| Element | Inhalt |
| --- | --- |
| Links | Brand (Icon + Wortmarke) → `/` |
| Rechts | `Scanlist` → `/scanlist`; **`Meine Tags` → `/accounts/tags`**, außer in der TAG-Ansicht `/tag/{tagId}` (E-01: beim Scan keine Verwaltungsnavigation) |
| Konto | ohne Sitzung `Anmelden` (mit `returnTo`), mit Sitzung E-Mail als **Text** und `Abmelden` |
| Umgebung | `Staging · TAG-App` (mobil ausgeblendet) |

`Meine Tags` ist immer sichtbar, auch ohne Sitzung: Der Klick landet auf `/accounts/tags`, die
Guard-Route leitet auf `/auth/start?returnTo=%2Faccounts%2Ftags` und führt nach der Anmeldung
zurück. Die E-Mail selbst ist kein Link – die Aktion hängt ausschließlich am Button.

### 4.3 Routen

| Route                               | Seite                                                                                                                        | Auth | Quelle                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------- |
| `/`                               | öffentliche Startseite der App (bestehend: PWA-Installation, Testfälle)                                                    | nein | bestehend                        |
| `/scanlist`                       | **Scanlist** (3.6): gespeicherte Scans, sortier- und gruppierbar (`?sort=&group=`), Zeile „Scans verwalten: Login/Meine Sammlung", Abschnitt „Weitere Scans" | nein | neu                              |
| `/scanner`                        | **Kamera-Scanner** (3.9): eigener Lazy-Chunk, QR/WLAN/Link/Text, Cache zuerst                                      | nein | neu                              |
| `/accounts/collections/scans`     | **Meine Scans** (3.7): Favoritenliste + Cache, `?scope=&sort=` – Seitenleiste SAMMLUNGEN & SCANS                                | ja   | neu                              |
| `/accounts/collections/scans/new` | **Scan hinzufügen** (3.8): URL oder Scan-Text, ohne Prüfung, max. 255 Zeichen                                              | ja   | neu                              |
| `/accounts/tags`                           | **Meine Tags** (5)                                                                                                     | ja   | neu                              |
| `/accounts/tags/new`                       | **TAG hinzufügen**, Assistent (6); `?art=&tier=&step=`                                                               | ja   | neu                              |
| `/accounts/tags/{tagId}`                   | TAG-Übersicht (7.3–7.7)                                                                                                    | ja   | neu                              |
| `/accounts/tags/{tagId}/preview`           | **Vorschau als Besitzer**: dieselbe Ansicht wie `/tag/{tagId}`, aber ohne Scan-Signatur (Rendering-Spez §2.2)       | ja   | neu                              |
| `/accounts/tags/{tagId}/content`           | Inhalte (7.8) – **Platzhalter** (Vorschau)                                                                                   | ja   | neu (Rendering-Editor bestehend) |
| `/accounts/tags/{tagId}/access`            | Zugriff und Freigaben (7.8)                                                                                                  | ja   | neu                              |
| `/accounts/tags/{tagId}/ownership`         | Besitz und Übergabe (7.8) – **Platzhalter** (Vorschau)                                                                      | ja   | neu                              |
| `/accounts/tags/{tagId}/settings`          | Einstellungen des TAGs (7.8) – **Platzhalter** (Vorschau)                                                                    | ja   | neu                              |
| `/accounts/tags/{tagId}/dashboard`         | Kennzahlen-Dashboard (Alias auf die Übersicht) – **Platzhalter** (Vorschau)                                                  | ja   | neu                              |
| `/tarife`                         | **Tarife** (8) – ohne Anmeldung sichtbar                                                                              | nein | neu                              |
| `/accounts/payments`                      | Zahlungen und Belege (9.6)                                                                                                   | ja   | neu                              |
| `/accounts/configurations`                  | Konto-Einstellungen (Region, Profil, Geräte)                                                                                | ja   | neu                              |
| `/accounts/messages`             | Kanäle und Verlauf (10.5)                                                                                                   | ja   | neu                              |
| `/auth/start`, `/auth/callback` | Anmelde-Handoff (3.4)                                                                                                        | nein | neu                              |
| `/tag/{tagId}`                    | öffentliche TAG-Seite (Rendering)                                                                                           | nein | bestehend                        |
| `/claim`                          | Claim-PIN eingeben                                                                                                           | nein | neu                              |

Regeln: Alle Verwaltungsrouten sind **SPA-Routen** mit Pages-Fallback (`_redirects`), teilen sich
die Seitenleiste und tragen den URL-Zustand (`?q=&sort=&status=&art=&region=&free=`).
**Jede** Route unter `/accounts` erfordert eine Sitzung – die Prüfung liegt einmal in der
Layout-Route (`RequireSession`), nicht je Seite. Nicht angemeldet → `302 /auth/start?returnTo=<aktueller Pfad inkl. Query>`.
Alte Routen (`/tags*`, `/zahlungen`, `/einstellungen`, `/benachrichtigungen`) sind entfernt und
fallen über den Wildcard-Fallback auf `/`.
**Ausnahme:** `/scanlist` ist **öffentlich** und gehört **nicht** zur Verwaltung – sie zeigt
ausschließlich geräteseitige Metadaten (3.6) und keine Inhalte.

### 4.4 Zustände, die jede Seite kennt

| Zustand       | Anzeige                                                                           |
| ------------- | --------------------------------------------------------------------------------- |
| Laden         | Skeletons in der Form des späteren Inhalts (kein Spinner über der ganzen Seite) |
| Leer          | Erklärung + eine Handlung (`Ersten TAG anlegen`)                               |
| Fehler        | `Das hat nicht geklappt.` + Grund in einem Satz + `Erneut versuchen`          |
| Keine Sitzung | `Deine Sitzung ist abgelaufen.` + `Erneut anmelden` (mit `returnTo`)        |
| Kein Zugriff  | `Dieses TAG gehört zu einem anderen Konto.` (kein Hinweis auf den Besitzer)    |
| Gesperrt      | Inhalt lesbar, alle Schreibaktionen deaktiviert, Grund + Support-Link             |

### 4.5 Barrierefreiheit und Gerät

- Seitenleiste: `<nav aria-label="Hauptnavigation">` mit `<ul>`; Drawer als `<dialog>` mit
  Fokusfalle, `Esc` schließt, Fokus kehrt zum Burger zurück.
- Kennzahlen als Text („20 Tage bis zur Veranstaltung"), nicht als Farbe allein.
- Touch-Ziele ≥ 44 px, keine horizontal scrollenden Tabellen.
- Der Assistent ist ohne Maus bedienbar (Schrittleiste als Linkliste, `Weiter`/`Zurück` als
  echte Buttons, Fehler am Feld mit `aria-describedby`).

---

## 5. Meine Tags `/accounts/tags`

Erste Seite nach der Anmeldung. Der Besitzer sieht **alle** TAGs seines Kontos, gruppiert nach
Zustand, und kommt von hier in jede Detailansicht.

### 5.1 Gruppen (in dieser Reihenfolge, leere Gruppen ausgeblendet)

| Gruppe         | Enthält                                       | Kopfzeile               | Besonderheit                                  |
| -------------- | ---------------------------------------------- | ----------------------- | --------------------------------------------- |
| Limit erreicht | `active`, Quote ≥ 80 %                      | `LIMIT ERREICHT · n` | roter Hinweis + `+10 GB`                    |
| Free-Test      | `active` + `tier=free`                     | `FREE-TEST · n`      | Countdown + `Aktivieren ab 5 €`            |
| Aktiv          | `active` (bezahlt)                           | `AKTIV · n`          | Restlaufzeit + TAG-Speicher-Balken            |
| Entwurf        | `draft`, `dormant`                         | `ENTWURF · n`        | `Zahlung offen` bzw. `Test-Slot belegt`   |
| Abgelaufen     | `limited`, `expired`, `deletion_pending` | `ABGELAUFEN · n`     | Löschhinweis, `Aktivieren`/`Verlängern` |
| Gesperrt       | `suspended`                                  | `GESPERRT · n`       | nur lesen, Support-Link                       |

- Gruppen sind auf-/zuklappbar (`<section aria-labelledby>`), Zustand in `localStorage`
  (`myqr24.ui.tags`).
- Die Zähler kommen aus derselben Listen-Antwort (`counts`), nicht aus einer zweiten Anfrage.
- Sortierung gilt **innerhalb** der Gruppen; die Gruppenzugehörigkeit ist immer die primäre Ordnung.
- **`draft` ist neu** gegenüber Kapitel 12: ein TAG, der erstellt aber nicht bezahlt wurde, steht
  unter `ENTWURF` mit `Zahlung abschließen` – nicht unter `AKTIV`.

### 5.2 Suche, Sortierung, Filter

| Funktion     | Festlegung                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Suche        | Name und `tagId` (Teilstring, Groß/Klein egal), serverseitig, 300 ms entprellt                                                     |
| Sortierung   | `Zuletzt geändert` (Standard), `Erstellt`, `Ablauf`, `Name`, `Speicher`                                                    |
| Filter       | TAG-Art (Dynamic Link, Lost & Found, Content Vault, Veranstaltung), Status (Mehrfachauswahl), Region (`eu`/`world`), `nur Free` |
| Anzeige      | aktive Filter als entfernbare Chips + `Zurücksetzen`                                                                               |
| URL-Zustand  | `?q=&sort=&status=&art=&region=&free=` (teilbar, Back-Button-fähig)                                                                |
| Pagination   | 20 Einträge, `Mehr laden` mit Cursor – kein Endlos-Scroll                                                                         |
| Kein Treffer | `Keine TAGs für diese Auswahl.` + `Filter zurücksetzen`                                                                         |

### 5.3 Kachel (eine Zeile)

| # | Element        | Inhalt                                                                                                  |
| - | -------------- | ------------------------------------------------------------------------------------------------------- |
| 1 | Bildstreifen   | bis zu 3 signierte Thumbnails (Vault-Medien, Event-Collage); sonst Icon der TAG-Art                     |
| 2 | Titel          | `displayName` + Chip mit der TAG-Art                                                                  |
| 3 | Meta           | `tagId` (Monospace) · erstellt am · Anzahl Inhalte · TAG-Speicher                                  |
| 4 | Status         | Stufe + `gültig bis` + Restlaufzeit · Free-Countdown · `Test beendet am …` · `Zahlung offen` |
| 5 | Speicherbalken | nur bei Content/Event; Farbe ab 80 % und bei 100 %                                                      |
| 6 | Aktionen       | `QR` (Download), `Einstellungen`, Hauptbutton `Öffnen →` bzw. `Zahlung abschließen`          |

- Die ganze Zeile ist ein Link (`<a href="/tags/{tagId}">`); die Aktionen liegen als eigene
  Buttons darin (Fokusreihenfolge: Link → QR → Einstellungen → Öffnen).
- Status wird immer **als Text** angezeigt, nie nur über Farbe.
- Ein TAG im Zustand `draft` zeigt als Hauptaktion `Zahlung abschließen` und **kein** `Öffnen`.

### 5.4 Zustände der Liste

| Zustand                                        | Anzeige                                                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Kein TAG im Konto                              | vier Karten der TAG-Arten + `Ersten TAG anlegen`                                                       |
| Laden                                          | 3 Skeleton-Zeilen                                                                                        |
| Fehler                                         | `Liste konnte nicht geladen werden.` + `Erneut versuchen`                                            |
| Gesperrt (`suspended`)                       | Zeile sichtbar, Hauptbutton wird `Details`                                                             |
| Free-Slot belegt                               | bei `dormant`: `Test-Slot belegt – Aktivieren, sobald frei`                                         |
| Keine TAGs im Konto, aber Scans auf dem Gerät | Hinweisleiste `Auf diesem Gerät liegen Scans.` + Link zu `/scanlist` (3.6); Übernahme folgt mit G2 |

### 5.5 Mobil

- Seitenleiste wird Drawer (Burger in der Kopfzeile), Filter als Bottom-Sheet, Kachel wird Karte
  (Bild oben, Meta, Status, Aktionen).
- Gruppen als `<section aria-labelledby>` mit `aria-expanded`; Zähler im zugänglichen Namen
  (`Aktiv, 3 TAGs`).
- Keine horizontal scrollenden Tabellen; Touch-Ziele ≥ 44 px.

---

## 6. TAG erstellen `/accounts/tags/new`

Die Seite heißt in Navigation und Kopf `TAG hinzufügen` (§4.1) und führt entweder in den Assistenten
oder in das Claim-Formular (§5.6). Der abschließende Knopf in Schritt 4 heißt weiterhin
`TAG erstellen`.

### 6.1 Ablauf

Vier Schritte, immer gleich – unabhängig von der TAG-Art. Die Schrittleiste bleibt sichtbar und
klickbar, sobald ein Schritt gültig abgeschlossen ist.

```text
1 Typ        2 Details        3 Tarif            4 Prüfen
   |            |                 |                  |
   v            v                 v                  v
 TAG-Art      Felder je Art    Free-Test oder     Zusammenfassung
 wählen       ausfüllen        Stufe wählen       + Erstellen
                                                     |
                                    Free -----------> sofort aktiv
                                    bezahlt --------> Entwurf + Checkout
```

| Schritt       | Inhalt                                                                              | Pflicht   | Vorlage                                                                                     |
| ------------- | ----------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------- |
| 1 `Typ`     | Vier Karten der TAG-Arten mit Bild, Titel, Untertitel, Preis-Hinweis                | ja        | [`assets/Screenshot 2026-12-12 012259.png`](<assets/Screenshot%202026-12-12%20012259.png>) |
| 2 `Details` | Name, Untertitel, Art-Felder, optional Owner-PIN                                    | ja (Name) | –                                                                                          |
| 3 `Tarif`   | Free-Test oder Stufe, passend zur TAG-Art; Feature-Liste je Karte                   | ja        | [`assets/Screenshot 2026-12-12 011027.png`](<assets/Screenshot%202026-12-12%20011027.png>) |
| 4 `Prüfen` | Zusammenfassung aller Angaben, Hinweis zu Laufzeit und Löschung, `TAG erstellen` | –        | [`assets/Screenshot 2026-12-12 011050.png`](<assets/Screenshot%202026-12-12%20011050.png>) |
| Ergebnis      | `tagId`, QR (SVG/PNG), Anleitung, `Bezahlen` oder `Öffnen`                   | –        | [`assets/Screenshot 2026-12-12 011235.png`](<assets/Screenshot%202026-12-12%20011235.png>) |

**Regeln**

1. Die Region wird **nicht** gewählt, sondern aus dem Konto übernommen und im Schritt 4 angezeigt.
2. Kein Schritt sendet Daten an den Server; erst `TAG erstellen` in Schritt 4 erzeugt den TAG
   (`POST /api/v1/tags`). Ausnahme: Verfügbarkeitsprüfungen (`GET /api/v1/tags/issuance`) sind
   lesend und ohne Nebenwirkung.
3. Schritt 2 und 3 sind wechselseitig erreichbar: die gewählte Stufe darf die Detailfelder nicht
   verändern und umgekehrt.
4. Nach `TAG erstellen` gibt es **kein** „Zurück" mehr; der Assistent ist beendet, die Seite wird
   zur Ergebnis-/Detailansicht.

### 6.2 Schritt 1 – TAG-Art wählen

Vier Karten im Raster (2 Spalten Desktop, 1 Spalte Gerät), jede mit Bild, Titel, einem Satz
Untertitel und Statuszeile:

| TAG-Art (Preset)  | Titel                   | Untertitel                                               | Preishinweis                  |
| ----------------- | ----------------------- | -------------------------------------------------------- | ----------------------------- |
| `event`         | **Veranstaltung** | Fotos, Videos und Grüße von deinen Gästen             | Free-Test 30 Tage · ab 10 € |
| `content-vault` | **Content Vault** | Alles, was bleiben soll: Anleitungen, Wartung, Dokumente | Free-Test 14 Tage · ab 10 € |
| `lost-found`    | **Lost & Found**  | Finder meldet sich, ohne deine Nummer zu sehen           | Free-Test 3 Tage · ab 5 €   |
| `dynamic-link`  | **Dynamic Link**  | Ein Link, der sich ändern darf                          | Free-Test 7 Tage · ab 5 €   |

- Ausgewählte Karte: Rahmen + Häkchen **und** `aria-checked="true"` in einer Radiogruppe.
- Der Preishinweis wird aus der Tarif-Konfiguration erzeugt (8), nicht getippt.
- Wird die Art gewechselt, bleiben Name und Untertitel erhalten; die Art-Felder aus Schritt 2
  werden zurückgesetzt (mit Hinweis, wenn sie befüllt waren).

### 6.3 Schritt 2 – Details je TAG-Art

Gemeinsame Felder: **Name** (Pflicht, 3–60 Zeichen), **Untertitel** (optional, 0–80), **Owner-PIN**
(optional, 4–8 Ziffern, doppelt einzugeben). Danach je Art:

| Feld                                               | `event`                                 | `content-vault` | `lost-found`                          | `dynamic-link`  |
| -------------------------------------------------- | ----------------------------------------- | ----------------- | --------------------------------------- | ----------------- |
| Datum                                              | **Pflicht** (Beginn; Ende optional) | –                | –                                      | –                |
| Ort / Ortstext                                     | optional                                  | optional          | –                                      | –                |
| Galerie-Freigabe (sofort / nach dem Fest)          | Pflicht                                   | –                | –                                      | –                |
| Gästebuch aktivieren                              | optional (ab Premium)                     | –                | –                                      | –                |
| Ziel-URL (HTTPS)                                   | –                                        | –                | –                                      | **Pflicht** |
| Rückgabehinweis an Finder                         | –                                        | –                | **Pflicht**                       | –                |
| Kontaktweg (nur intern, nie öffentlich)           | –                                        | –                | **Pflicht** (E-Mail oder Telefon) | –                |
| Kategorie (Wartung, Garantie, Sammlung, Sonstiges) | –                                        | optional          | –                                      | –                |
| Startblock „Kopfbereich" vorbereiten              | automatisch                               | automatisch       | automatisch                             | entfällt         |
| Weitere Sichtbarkeit                               | –                                        | –                | `öffentlich` / `PIN`               | –                |

**Prüfungen, die schon hier greifen (Client, wiederholt auf dem Server):**

| Regel                              | Fehlertext am Feld                                                |
| ---------------------------------- | ----------------------------------------------------------------- |
| Name leer                          | `Bitte gib dem TAG einen Namen.`                                |
| Name zu lang                       | `Höchstens 60 Zeichen.`                                        |
| Ziel-URL kein HTTPS                | `Nur HTTPS-Adressen sind erlaubt.`                              |
| Ziel-URL intern/Loop               | `Diese Adresse kann nicht verwendet werden.`                    |
| Datum in der Vergangenheit (Event) | `Das Datum liegt in der Vergangenheit.`                         |
| Kontaktweg fehlt (Lost & Found)    | `Ohne Kontaktweg kann dich niemand erreichen.`                  |
| PIN zu kurz/ungleich               | `Die PIN braucht 4 bis 8 Ziffern und muss zweimal gleich sein.` |

Alle Felder sind auch nach dem Anlegen im TAG-Detail (`/accounts/tags/{tagId}`) und in den
TAG-Einstellungen änderbar – der Assistent ist nur der Einstieg.

### 6.4 Schritt 3 – Tarif wählen

Die Karten kommen aus derselben Komponente wie die öffentliche Preisleiter (Abschnitt 8), nur
**gefiltert nach TAG-Art und Mindeststufe**.

| Regel                  | Festlegung                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Sichtbare Karten       | Stufen mit `tier >= minTier` der TAG-Art **plus** immer `Free`                                                |
| Free-Karte             | zeigt Testdauer der Art (`3/14/30/7` Tage), Grenzen des Free-Modus, `Kostenlos testen`                              |
| Bezahlte Karte         | Preis einmalig, Laufzeit 24 Monate, Verlängerung +36 Monate, Grenzen der Stufe                                         |
| Empfohlen              | genau eine Karte (`recommended: true` aus der Konfiguration) mit Label `EMPFOHLEN`                                  |
| „All Inclusive"       | Label `ALLES INKLUSIVE`                                                                                               |
| Nicht wählbar         | `Gestrichen`/`nicht verfügbar` erscheint **nicht** – fehlende Karten sind weggelassen, nicht deaktiviert    |
| Auswahl                | Karte anklicken wählt sie; Button **in** der Karte heißt bei Auswahl `Ausgewählt`, sonst `Nimm <Stufe>`    |
| Free bei belegtem Slot | Karte bleibt sichtbar, Hinweis `Test-Slot belegt – TAG wird als Entwurf angelegt` und Aktion `Als Entwurf anlegen` |
| Preisfortschreibung    | Fußnote `Zahlung einmalig · keine Abo · Steuern siehst du beim Bezahlen`                                           |
| Feature-Vergleich      | aufklappbar `Alle Funktionen vergleichen` → Matrix (8.2), gleiche Daten                                              |
| Bestandsschutz         | Hinweis `Für diesen TAG gilt die Konfiguration vom <Datum>` nur bei Abweichung                                       |

Der Schritt zeigt zusätzlich den **TAG-Speicher** als Erwartungswert: `bis zu 5 GB` (bzw.
`100 MB` im Free) – damit ist die Verbindung zwischen Tarif und Detailseite (7) sichtbar.

### 6.5 Schritt 4 – Prüfen und erstellen

Zusammenfassung als Definitionsliste (`<dl>`), nicht als Formular:

| Zeile      | Inhalt                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| TAG-ART    | Titel der Art                                                                                                |
| NAME       | Name (+ Untertitel)                                                                                          |
| Art-Felder | z. B. `VERANSTALTUNGSDATUM 17. Dezember 2026`, `ZIEL-URL https://…`                                     |
| TARIF      | `Free · 0 €` oder `Comfort · 15 €`                                                                   |
| REGION     | `Europa` (aus dem Konto)                                                                                   |
| LAUFZEIT   | `Test bis 11.01.2027` bzw. `24 Monate ab Bezahlung`                                                      |
| DANACH     | bei Free: `14 Tage kulant, dann Inhalte gelöscht` · bei bezahlt: `Daten bleiben 12 Monate nach Ablauf` |
| LINK       | `app.myqr24.com/t/{tagId}` als Vorschau (noch nicht aktiv)                                                 |
| HINWEIS    | was der TAG nach dem Erstellen kann und was nicht                                                            |
| Owner-PIN  | `gesetzt` / `nicht gesetzt`                                                                              |

Aktionen: `← Zurück`, `TAG erstellen` (primär). Nach Erfolg:

| Ergebnis          | Anzeige                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Free aktiv        | `Dein TAG ist aktiv.` + QR (SVG/PNG in drei Größen) + `Anleitung zum Anbringen` + `TAG öffnen`            |
| Free, Slot belegt | `Dein TAG ist angelegt und wartet auf den Test-Slot.` + `Als Entwurf gespeichert`                              |
| Bezahlt           | `Dein TAG ist fertig – bezahle, damit er live geht.` + `Bezahlen <Preis> & live gehen` + `Später bezahlen` |
| Fehler            | Grund aus 6.7, **nichts** angelegt (kein halber TAG)                                                         |

### 6.6 Entwurf und Wiederaufnahme

| Situation                   | Verhalten                                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Tab geschlossen             | Entwurf liegt in `localStorage` (`myqr24.draft.<art>`), 7 Tage; `/accounts/tags/new` bietet `Entwurf fortsetzen`         |
| Entwurf gespeichert         | Schritt, Art, Felder, gewählte Stufe; **keine** Preise (immer frisch aus 8)                                      |
| `Entwurf verwerfen`       | löscht den Eintrag; fragt nach, wenn Felder befüllt sind                                                              |
| TAG angelegt, Zahlung offen | TAG existiert in D1 als `draft` – **das ist kein lokaler Entwurf**, sondern ein echter Datensatz mit `tagId` |
| Zahlung abgebrochen         | `draft` bleibt, Hinweis in Meine Tags (`ENTWURF · Zahlung offen`), jederzeit löschbar                             |

### 6.7 Fehlerfälle beim Erstellen

| Code                     | Auslöser                             | Anzeige                                                           | Handlung                             |
| ------------------------ | ------------------------------------- | ----------------------------------------------------------------- | ------------------------------------ |
| `validation_failed`    | Feld ungültig (Server)               | Feldfehler wie 6.3                                                | Feld korrigieren                     |
| `preset_not_allowed`   | Art im Vorratsblock nicht erlaubt     | `Diese TAG-Art ist gerade nicht verfügbar.`                    | andere Art                           |
| `tier_too_low`         | Stufe unter `minTier`               | `Diese Stufe passt nicht zu dieser TAG-Art.`                    | Karte wechseln                       |
| `region_mismatch`      | Client schickt andere Region          | `Die Region kommt aus deinem Konto.`                            | neu laden                            |
| `issuance_unavailable` | Vorratsblock leer/gesperrt            | `Zurzeit können keine neuen TAGs ausgegeben werden.`           | später, Support-Link                |
| `test_slot_busy`       | zweiter Free-Test                     | `Dein Test-Slot ist belegt.` + `Als Entwurf anlegen`          | Entwurf oder kaufen                  |
| `quota_exceeded`       | TAG-Kontingent der Stufe erreicht     | `Dein Kontingent ist ausgeschöpft.`                            | höhere Stufe (8.5)                  |
| `unauthenticated`      | Sitzung abgelaufen                    | `Deine Sitzung ist abgelaufen.`                                 | `Erneut anmelden` mit `returnTo` |
| `codec_unavailable`    | `tagId` konnte nicht erzeugt werden | wie `issuance_unavailable`, reservierter Wert bleibt verbraucht | Support                              |

Grundsatz: **jeder** Fehler lässt den Assistenten auf dem betroffenen Schritt stehen, mit
unveränderten Eingaben.

---

## 7. TAG-Detail `/accounts/tags/{tagId}`

### 7.1 Gemeinsamer Kopf

| Kopf-Element  | Inhalt                                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brotkrumen    | `← Meine Tags`                                                                                                                                                                                  |
| Eyebrow       | `Veranstaltung · erstellt am 12.03.2026`                                                                                                                                                        |
| `h1`        | `displayName` (+ Untertitel als `p`)                                                                                                                                                           |
| Kennung       | `tagId` in Monospace mit `Kopieren`                                                                                                                                                            |
| Chips         | Status (`active`, `draft`, `limited`, `dormant`, `expired`, `suspended`), Region (`Europa`/`Global`), Stufe (`Free` … `All Inclusive`), optional `Freigabe aktiv bis HH:MM` |
| Laufzeit      | `gültig bis 11.03.2028` · Restlaufzeit in Tagen · bei Free der Countdown                                                                                                                      |
| Aktionen      | `Vorschau` (öffnet `/accounts/tags/{tagId}/preview` – Besitzer-Weg ohne Scan-Signatur), `QR`, `Übergeben`, `Einstellungen`                                                                     |
| Hinweisbalken | bei `draft`: `Zahlung offen` + `Bezahlen` · bei Free/Limit: Freischalten · bei Ablauf: Löschfrist · bei Sperre: Support                                                                  |

### 7.2 Unter-Navigation (links; nicht zutreffende Punkte werden ausgeblendet)

| Eintrag           | Route                             | Sichtbar bei                                                                     |
| ----------------- | --------------------------------- | -------------------------------------------------------------------------------- |
| `Übersicht`    | `/accounts/tags/{tagId}`                 | immer                                                                            |
| `Inhalte`       | `/accounts/tags/{tagId}/content`         | Arten mit Blöcken (Content Vault, Veranstaltung; bei Lost & Found die Hinweise) |
| `Zugriff`       | `/accounts/tags/{tagId}/access`          | immer                                                                            |
| `Freigaben`     | `/accounts/tags/{tagId}/access#freigabe` | ab Premium                                                                       |
| `Besitz`        | `/accounts/tags/{tagId}/ownership`       | immer                                                                            |
| `Einstellungen` | `/accounts/tags/{tagId}/settings`        | immer                                                                            |

Die `Übersicht` nutzt für **alle** Arten dasselbe Raster: **Kennzahlblock links**,
**Medien-/Statusblock rechts**, darunter Karten für Aktionen, Checkliste, Aktivität und Speicher
(Vorlage: [`assets/Screenshot 2026-12-11 215919.png`](<assets/Screenshot%202026-12-11%20215919.png>)).

**Dauerhafter Rahmen:** Kopf (7.1) und Tab-Leiste werden von **einem** Layout gerendert und bleiben
auf allen Bereichen sichtbar – auch auf `Zugriff`, `Inhalte`, `Besitz`, `Einstellungen` und
`Dashboard`. Die Tab-Leiste klebt beim Scrollen oben (`position: sticky`), der große Kopf scrollt
darüber weg. Die Einträge sind **Links mit `aria-current="page"`** (keine ARIA-`tablist`), damit
Deep-Links, Reload und der Zurück-Button des Browsers unverändert funktionieren. `Vorschau` liegt
außerhalb dieses Rahmens und zeigt keine Verwaltungs-Tabs.

### 7.3 Raster der Übersicht

| Bereich                | Inhalt                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Kennzahl links         | große Zahl + Label (je Art, 7.4–7.7), darunter die Metrikliste                                      |
| Medienblock rechts     | Collage/Streifen (3–4 Thumbnails) mit `Automatisch: die neuesten Inhalte` / `Inhalte auswählen` |
| Aktionskarte           | `Für deine Gäste` / `QR & Link`: Link kopieren, QR herunterladen, Vorschau                      |
| Checkliste             | `Vor dem Einsatz`, 3–4 Punkte, jeder mit `Einrichten`-Aktion                                     |
| Aktivität             | Zeitverlauf (Balken je Stunde/Tag, umschaltbar) – nur wenn Daten vorhanden                           |
| Teilnahme              | Punkteraster `n von m haben etwas geteilt` (Veranstaltung), bei Lost & Found Meldungen              |
| **TAG-Speicher** | `9 MB von 5 GB` mit Balken, `+10 GB` buchen, Warnung ab 80 %                                      |

### 7.4 Übersicht `event` (Veranstaltung)

| Bereich     | Inhalt                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Kennzahl    | große Zahl = **Tage bis zur Veranstaltung** (negativ = `Tage seit dem Fest`), Badge `Fotos werden gesammelt`       |
| Metriken    | Fotos, Videos, Sprachnachrichten, `Tage noch online`; Platzanzeige `25 von 60 Plätzen`                                   |
| Zeitfenster | `Ablauf vor dem Fest` / `Galerie nach dem Fest` mit Status                                                                |
| Aktionen    | `Galerie ansehen`, `Originale herunterladen` (nicht im Free), `Gästebuch moderieren`, `Event-Boost`                  |
| Free        | `20 Bilder / 100 MB`, Video ≤ 30 s, **kein Download**, kein Gästebuch; Kauf während des Fests schaltet sofort frei |

### 7.5 Übersicht `content-vault`

| Bereich  | Inhalt                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------ |
| Kennzahl | große Zahl = **Inhalte** (Blöcke + Medien), darunter `8 Blöcke · 25 Bilder · 2 Dokumente` |
| Speicher | Balken `1,2 GB von 5 GB`, Warnung ab 80 %, `+10 GB` buchen                                         |
| Verlauf  | letzte 3 Einträge + `nächste Fälligkeit 11.09.2026` (nur wenn Verlauf genutzt)                    |
| Aktionen | `Inhalte bearbeiten`, `Vorschau`, `Erweiterung buchen`, `Übergeben`                           |
| Free     | `30 Bilder / 100 MB`, **kein Download**, keine Dokumente, Löschhinweis nach Testende          |

### 7.6 Übersicht `lost-found`

| Bereich  | Inhalt                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Kennzahl | große Zahl = **offene Fundmeldungen**, darunter `Meldungen insgesamt`, `letzte Meldung vor 2 Stunden` |
| Liste    | letzte 5 Meldungen: Zeitpunkt, Kurztext, Status (`neu`, `beantwortet`, `erledigt`)                         |
| Rechts   | Karte `Was Finder sehen`: Vorschau der öffentlichen Seite (ohne Telefonnummer)                                |
| Aktionen | `Meldungen ansehen`, `Vorschau`, `Verlängern`, `Upgrade`                                                |
| Free     | `Test endet in 2 Tagen`, danach `limited` + Löschhinweis; Chat erst ab Premium                              |

### 7.7 Übersicht `dynamic-link`

| Bereich  | Inhalt                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------- |
| Kennzahl | große Zahl = **Tage bis Ablauf** (bzw. Countdown im Free), darunter Stufe + `gültig bis` |
| Ziel-URL | Feld mit aktueller URL, `Ändern`, `zuletzt geändert am … · 2 von 30 Änderungen heute`     |
| Prüfung | Hinweis bei ungültigem Ziel (kein HTTPS, intern, eigener Host) mit Grund                          |
| Rechts   | Vorschau-Karte: Zielhost, Favicon-Platzhalter, `Vorschau öffnen`                                |
| Aktionen | `Ziel ändern`, `Vorschau`, `Verlängern`, `Upgrade`                                       |
| Free     | `Kein Download, Zielwechsel 3/Tag` + `Aktivieren ab 5 €`                                      |

### 7.8 Weitere Detailseiten

| Seite             | Inhalt (aus Kapitel 12 übernommen, unverändert gültig)                                                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Inhalte`       | Blöcke (`Kopfbereich`, `Text`, `Galerie`, `Dokumente`, `Link`, `Verlauf`, `Hinweis`, `Kontakt`), Sichtbarkeit, Reihenfolge, Verlauf unveränderlich, Veröffentlichen als neue Revision                                                                              |
| `Zugriff`       | Owner-PIN setzen/ändern; **Gastzugang (PIN)** mit **Sessiondauer** (1 h / 6 h / 24 h / 7 d / 30 d / 90 d, Default 30 d), Aktionen `Speichern & Gäste abmelden`, `PIN entfernen`; Freigabe (`Nur geteilte`/`Auch private`, 15 Min.), Liste der letzten Freigaben |
| `Besitz`        | `Du besitzt diesen TAG.` + `TAG übergeben`, erzeugte Übergabe-PIN, angenommene Übergabe, Claim ausstehend                                                                                                                                                                      |
| `Einstellungen` | Name, Untertitel, Art-Felder, Benachrichtigungen je Ereignis, Gefahrenzone (`TAG löschen` bei `draft` sofort)                                                                                                                                                                    |
| `Dashboard`     | Kennzahlen als eigenes Deep-Link-Ziel (Alias auf die Übersicht, kein eigener Tab)                                                                                                                                                                                                |

`Inhalte`, `Besitz`, `Einstellungen` und `Dashboard` zeigen bis zur Umsetzung eine
**Platzhalter-Vorschau** mit TAG-ID, geplantem Umfang und Rückweg (`← Zum TAG`). Der Rahmen
(Kopf, Hinweisbalken, Tabs) bleibt dabei sichtbar.

### 7.9 Kennzahlen: Definition und Herkunft

Alle Kennzahlen kommen aus **einer** Antwort `GET /api/v1/tags/{tagId}/dashboard`, damit die Seite
nicht sieben Anfragen stellt. Fehlt ein Wert (z. B. Verlauf nicht genutzt), wird die Karte
**ausgeblendet**, nicht leer angezeigt.

| Kennzahl                                           | Bedeutung                                               | Quelle                              |
| -------------------------------------------------- | ------------------------------------------------------- | ----------------------------------- |
| `days_to_expiry`                                 | Tage bis `valid_until` (negativ nach Ablauf)          | `tag_entitlements`                |
| `days_to_event`                                  | Tage bis zum Veranstaltungsdatum                        | `tag_stats`                       |
| `open_reports` / `reports_total`               | offene bzw. alle Fundmeldungen                          | `lost_found_reports`              |
| `media_count`, `photos`, `videos`, `audio` | Inhalte nach Typ                                        | `tag_content_items`               |
| `storage_bytes`                                  | **TAG-Speicher** belegt                           | `tag_quota_usage`                 |
| `storage_limit_bytes`                            | Grenze der Stufe + aktive Erweiterungen                 | `feature-config` + `tag_addons` |
| `views_7d`                                       | Zugriffe der letzten 7 Tage, datensparsam               | `tag_views_daily`                 |
| `participants`                                   | Geräte/Personen, die etwas beigetragen haben           | `tag_stats`                       |
| `quota`                                          | je Feature `used`/`limit` (`120 von 200 Bildern`) | `tag_quota_usage`                 |

---

## 8. Tarife – eine Datenquelle, eine Optik, mehrere Orte

Tarife erscheinen an **vier** Stellen: Startseite (`/de/`, Preisleiter S12), Unterseite
`/de/preise`, TAG-App `/tarife` und TAG-App Assistent Schritt 3. Dazu kommen Upgrade- und
Verlängerungsdialoge. Diese Vielfalt ist der Grund für eine gemeinsame, testbare Lösung statt
kopierter Tabellen.

### 8.1 Führende Quelle und Datenvertrag

Führend bleibt [`Preis-und-Feature-Matrix.md`](../../home-app/doc/Preis-und-Feature-Matrix.md)
(Inhalt) und KV `TAG_CONFIG` (Werte). Die TAG-App liest ausschließlich projizierte Daten:

```http
GET /api/v1/tariffs?art=event&schema=2
cache-control: public, max-age=300, stale-while-revalidate=3600
```

```json
{
  "configVersion": 4,
  "currency": "EUR",
  "updatedAt": "2026-12-12T09:00:00Z",
  "tiers": [
    { "id": "free", "label": "Free", "priceCents": 0, "order": 1,
      "termMonths": null, "renewalMonths": 0, "freeOnly": true,
      "term": { "unit": "days", "value": 30, "label": "30 Tage Test" },
      "limits": [{ "label": "20 Bilder / 100 MB" }, { "label": "Video bis 30 s" }],
      "unavailable": ["Download", "Gästebuch"] },
    { "id": "comfort", "label": "Comfort", "priceCents": 1500, "order": 4,
      "termMonths": 24, "renewalMonths": 36, "recommended": true,
      "term": { "unit": "months", "value": 24, "label": "24 Monate" },
      "limits": [{ "label": "500 Bilder / 20 GB" }, { "label": "Gästebuch" }],
      "unavailable": [] }
  ],
  "addons": [
    { "id": "storage_pack_10gb", "label": "+10 GB", "priceCents": 300 },
    { "id": "duration_36m", "label": "+36 Monate", "priceCents": 300 },
    { "id": "event_boost", "label": "Event-Boost (7 Tage)", "priceCents": 200 }
  ],
  "matrix": { "groups": [ { "label": "UPLOADS & GÄSTE", "rows": [
    { "feature": "Bilder", "values": { "free": "20", "standard": "200", "comfort": "500" } }
  ] } ] }
}
```

- `art` filtert bereits **serverseitig** auf die Mindeststufe der TAG-Art; der Client kennt keine
  Stufenregeln.
- Die Antwort enthält **keine** personenbezogenen Daten und ist cachebar – auch für die statische
  Startseite nutzbar.
- Fehlt ein KV-Dokument oder ist es ungültig: `503 config_invalid`. Es gibt **keine**
  Default-Preise, weder in der API noch im Build (Matrix 5.5).

### 8.2 Drei Darstellungen, ein Modell

| Darstellung                  | Ort                                             | Form                                             | Daten                 |
| ---------------------------- | ----------------------------------------------- | ------------------------------------------------ | --------------------- |
| **Leiste**             | Startseite S12                                  | sechs Karten nebeneinander, kompakt, ohne Matrix | `tiers`             |
| **Karten mit Auswahl** | Assistent Schritt 3, `/tarife`                | Karten mit Feature-Liste und Auswahlzustand      | `tiers` (gefiltert) |
| **Matrix**             | `/de/preise`, `Alle Funktionen vergleichen` | Tabelle Feature × Stufe, horizontal scrollbar   | `matrix`            |

Alle drei zeigen **denselben** Inhalt: gleiche Stufen, gleiche Preise, gleiche Feature-Texte. Das
ist keine Designfrage, sondern eine Konsistenzanforderung (AC-TAG-30).

### 8.3 Lösungsentscheidung für die Wiederverwendung

Randbedingungen, die die Lösung bestimmen:

1. `home-app` ist ein **statischer Generator** (Node-Skript erzeugt HTML, Assets mit Content-Hash).
   Die Preisleiter muss **ohne JavaScript** lesbar sein (SEO, noscript).
2. `tag-app` ist eine **React-SPA** (Vite, React 19, React Router).
3. Ein React-Baum ist in der Startseite nicht ohne Hydration-Aufwand nutzbar; ein `<iframe>` wäre
   ein SEO- und Layoutproblem; kopierte Tabellen driften bei jeder Preisänderung.

**Entscheidung: drei Schichten, zwei dünne Renderer.**

| Schicht    | Ort                                                  | Inhalt                                                                                                                                                | Abhängigkeiten |
| ---------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Modell     | `packages/tariff-model` (`@myqr24/tariff-model`) | Typen, `parseTariffs()`, `formatPrice()`, `applicableTiers(art)`, `diffPrice()`, `termLabel()`, `matrixRows()` – **pur, ohne DOM** | keine           |
| Optik      | `packages/tariff-model/styles/tariff.css`          | Klassen, Raster, Karten, Chips, Matrix; nutzt die Farbtokens der Plattform                                                                            | keine           |
| Renderer A | `apps/home-app/src/tariff.mjs`                     | `renderTariffLeiter(model)`, `renderTariffMatrix(model)` → **HTML-String** zur Build-Zeit                                                  | Modell          |
| Renderer B | `apps/tag-app/src/components/TariffGrid.tsx`       | React-Komponenten (`<TariffGrid model selected onSelect />`)                                                                                        | Modell + CSS    |

Damit gilt:

- **Eine** Preislogik (`@myqr24/tariff-model`), von beiden Apps getestet.
- **Ein** Stylesheet, von beiden Apps ausgeliefert (Startseite hasht es in ihre Assetkette, die
  TAG-App importiert es).
- **Zwei** dünne Markup-Renderer, die den **gleichen Markup-Vertrag** erfüllen (8.5).
- Kein React in der Startseite, kein HTML-String-Basteln in React, kein `<iframe>`.

**Verworfene Alternativen**

| Alternative                          | Warum nicht                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------- |
| Eine React-Komponente in beiden Apps | Startseite müsste hydratisieren; Preisleiter wäre ohne JS leer            |
| Web Component in beiden Apps         | setzt JS oder Declarative Shadow DOM voraus – mehr Komplexität als Nutzen |
| `<iframe>` auf `/tarife`         | SEO, Höhe, Fokusführung, zusätzlicher Netzaufruf                         |
| Kopierte Tabellen je App             | genau der Fehler, den wir vermeiden: Preise driften, Tests doppelt          |
| Screenshots der Preisleiter          | nicht bedienbar, nicht übersetzbar, nicht testbar                          |

### 8.4 Paket- und Buildfluss

```text
KV TAG_CONFIG ──(API)──> GET /api/v1/tariffs ──> apps/home-app/src/data/tariffs.lock.json
                                                     |  (eingecheckt, mit configVersion)
                                                     v
                                   packages/tariff-model
                                        ├──> home-app Build ──> HTML + tariff.<hash>.css
                                        └──> tag-app (Laufzeit) ──> React + tariff.css
```

| Schritt                  | Regel                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run tariffs:pull` | holt `GET /api/v1/tariffs`, schreibt `tariffs.lock.json` (Staging/Production getrennt)                                                                |
| Build der Startseite     | nutzt **nur** die Lock-Datei (deterministisch, offline baubar)                                                                                      |
| Deploy-Gate              | vergleicht `configVersion` der Lock-Datei mit der Live-Antwort; Abweichung → Abbruch (`tariff_config_drift`), Override nur mit `-AllowTariffDrift` |
| TAG-App                  | liest zur Laufzeit `GET /api/v1/tariffs`; weicht `configVersion` von der Build-Version ab, erscheint ein Hinweis                                      |
| Workspace                | Root-`package.json` erhält `workspaces: ["apps/*", "packages/*"]`                                                                                    |

### 8.5 Markup-Vertrag (damit beide Renderer gleich aussehen)

| Element       | Klassen / Attribute                                                                    | Pflicht    |
| ------------- | -------------------------------------------------------------------------------------- | ---------- |
| Raster        | `tariff-grid`, `data-layout="bar\|cards\|matrix"`                                    | ja         |
| Karte         | `tariff-card`, `data-tier="comfort"`, `data-selected`, `data-recommended`      | ja         |
| Preis         | `tariff-price` mit `<data value="1500">15 €</data>`                               | ja         |
| Laufzeit      | `tariff-term`                                                                        | ja         |
| Feature-Liste | `tariff-features`, `tariff-feature`, `tariff-feature--off` für nicht enthaltene | ja         |
| Aktion        | `tariff-action` (`<button>` in der TAG-App, `<a>` auf der Startseite)            | ja         |
| Matrix        | `tariff-matrix`, `tariff-matrix-group`, `tariff-matrix-row`                      | nur Matrix |

**Vertragstest:** beide Renderer werden mit demselben Fixture-Modell
(`apps/tag-app/test/fixtures/tariffs.event.json`) gerendert. Der Test prüft Stufenreihenfolge,
Preistexte, Laufzeitlabels, Feature-Texte, `data-tier`-Werte und jede Pflichtklasse. Weicht ein
Renderer ab, schlägt der Test in **beiden** Apps fehl.

### 8.6 Kauf-Einstieg aus jedem Tarif

| Ausgangspunkt                          | Klick auf einen Tarif        | Ergebnis                                                                                                  |
| -------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Startseite `/de/` (nicht angemeldet) | `TAG anlegen` in der Karte | `/auth/start?returnTo=/tags/new?art=<art>&tier=<tier>&step=details` → Anmeldung → Assistent Schritt 2 |
| Unterseite `/de/preise`              | `TAG anlegen`              | derselbe Weg                                                                                              |
| TAG-App `/tarife` (angemeldet)       | `Nimm <Stufe>`             | `/accounts/tags/new?tier=<tier>`, Schritt 1 mit vorbelegter Stufe                                                |
| Assistent Schritt 3                    | Karte wählen                | weiter zu Schritt 4                                                                                       |
| TAG-Detail (Upgrade)                   | `Upgrade`                  | `/accounts/tags/{tagId}/settings#tarif` mit Differenzpreis                                                       |
| TAG-Detail (Verlängerung)             | `Verlängern`              | Dialog `+36 Monate` mit Kulanzhinweis                                                                   |

Die Kette ist damit geschlossen: **Tarif ansehen → anmelden → im Assistenten an der richtigen
Stelle stehen → TAG erstellen → bezahlen.** Es gibt keinen Tarif-Klick, der „nur" eine Info-Seite
öffnet.

### 8.7 Preise pflegen

| Vorgang              | Wer                                                      | Wirkung                                                                                                |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Preis ändern        | Konfiguration (`price-tiers`, neues `configVersion`) | gilt für Neuabschlüsse und Verlängerungen außerhalb der Kulanz; Bestand behält `config_version` |
| Feature-Text ändern | Matrix + `feature-config`                              | beide Apps zeigen den neuen Text nach dem Pull                                                         |
| Neue Stufe           | Konfiguration                                            | erscheint in beiden Apps ohne Codeänderung (nur Lock-Datei/Build)                                     |
| Stufe entfernen      | Konfiguration                                            | verschwindet; bestehende Entitlements bleiben gültig                                                  |

Die Startseite bleibt **statisch**: nur die Lock-Datei (und damit ein neuer Build) ändert den
angezeigten Preis. Deshalb ist das Deploy-Gate aus 8.4 Pflicht, nicht Komfort.

---

## 9. Checkout und Bezahlung (Staging simuliert)

### 9.1 Ablauf nach `TAG erstellen`

```text
Schritt 4  "TAG erstellen"
  -> POST /api/v1/tags            { art, name, region?, details }   -> 201 { tagId, status }
     |  status = draft (bezahlt) | active (Free, Slot frei) | dormant (Slot belegt)
     +-> Free aktiv:        Ergebnis "Dein TAG ist aktiv" + QR
     +-> Free Slot belegt:  Ergebnis "wartet auf Test-Slot" (dormant)
     +-> bezahlt:           POST /api/v1/tags/{tagId}/purchase { product: "tier", tier }
                              -> 201 { intentId, redirectUrl: "/staging/checkout?intent=…", amountCents }
                            -> Checkout (simuliert)
                            -> Fulfillment: Entitlement + Status active
                            -> Ergebnis "bezahlt, TAG ist live" + QR + Beleg
```

Es gelten **unverändert** die Regeln des Umsetzungsplans der Startseite, Kapitel 12
(`PAYMENT_MODE`, `payment_intents`, `payment_events`, `/staging/checkout`). Dieses Kapitel
beschreibt nur, was die TAG-App davon zeigt.

### 9.2 Sicht der TAG-App

| Zustand                     | Anzeige                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------ |
| `draft` (Zahlung offen)   | Meine Tags: Gruppe `ENTWURF`, Aktion `Zahlung abschließen`; Detail: Banner + `Bezahlen`         |
| `pending`                 | Banner `Zahlung wird geprüft.` + `Status aktualisieren`; Button deaktiviert (keine Doppelzahlung) |
| `declined` / `canceled` | `Zahlung nicht abgeschlossen.` + `Erneut versuchen` (neuer Intent, gleicher TAG)                   |
| `succeeded`               | TAG `active`, Laufzeit sichtbar, Beleg in `/accounts/payments` mit Kennzeichen `SIMULATION`              |
| `refunded`                | TAG zurück auf `draft` (Staging-Sonderfall), Hinweis im Beleg                                       |

- Der Client sendet **nur** `{product, tier}` – nie einen Preis (Umsetzungsplan 12.4).
- Bei `PAYMENT_MODE=manual` heißt der Button `Freischaltung anfragen`; es gibt keinen
  Simulator-Link.
- Der Hinweis „keine echte Zahlung" steht sichtbar über dem Checkout, nicht in einer Fußnote.

### 9.3 Regeln, die für TAG-App und Startseite gleich sind

1. Ein `draft` ist **nicht öffentlich**: `/tag/{tagId}` antwortet neutral, der QR-Code ist druckbar,
   führt aber noch nirgendwohin.
2. `tagId` und Inhalte überleben die Zahlung; es wird kein zweiter TAG angelegt.
3. Free-TAGs haben **keinen** Checkout; sie werden nicht „nachträglich aktiviert", sondern
   upgegradet.
4. Abbrechen ist immer erlaubt; der Entwurf bleibt erhalten und ist in Meine Tags sichtbar.
5. Belege sind unveränderlich; `amount_cents` und `config_version` werden im Intent eingefroren.

---

## 10. Laufzeit, Free-Modus und Löschung

Die **führende** Quelle für Preise, Laufzeiten, Grenzen und Fristen ist die
[`Preis-und-Feature-Matrix.md`](../../home-app/doc/Preis-und-Feature-Matrix.md). Dieses Kapitel
sagt nur, wie die TAG-App damit umgeht – es erfindet keine Zahlen. Die folgenden Werte sind der
aktuelle Arbeitsstand der Matrix und ausdrücklich **Konfiguration**.

### 10.1 Übersicht je TAG-Art (Arbeitsstand)

| TAG-Art           | Free-Test                  | Bezahlt ab     | Free-Grenzen                                       | Nach dem Test                             |
| ----------------- | -------------------------- | -------------- | -------------------------------------------------- | ----------------------------------------- |
| `dynamic-link`  | 14 Tage (Vorschlag 7 Tage) | Starter 5 €   | 1 Ziel, 3 Wechsel/Tag, kein Download               | `limited` → Deaktivierung → Löschung |
| `lost-found`    | 3 Tage                     | Starter 5 €   | 5 Meldungen/Tag, kein Chat                         | `limited` → Deaktivierung → Löschung |
| `content-vault` | 14 Tage                    | Standard 10 € | 3 Blöcke, 30 Bilder / 100 MB, keine Dokumente     | `limited` → Löschung nach Frist       |
| `event`         | 30 Tage                    | Standard 10 € | 20 Bilder / 100 MB, Video ≤ 30 s, kein Gästebuch | `limited` → Löschung nach Frist       |

### 10.2 Zustände und was die App zeigt

| Zustand              | Bedeutung                                | Anzeige                                                          | Öffentlich              |
| -------------------- | ---------------------------------------- | ---------------------------------------------------------------- | ------------------------ |
| `draft`            | erstellt, Zahlung offen oder abgebrochen | `Zahlung offen` + `Bezahlen`                                 | nein                     |
| `active`           | Free-Test läuft oder bezahlt            | Stufe, `gültig bis`, Restlaufzeit                             | ja (Free eingeschränkt) |
| `dormant`          | Free angelegt, Test-Slot belegt          | `Test-Slot belegt – Aktivieren, sobald frei`                  | nein                     |
| `limited`          | Test/Ablauf vorbei, Kulanz läuft        | `Test beendet am …` + `Inhalte werden in X Tagen gelöscht` | nein                     |
| `deletion_pending` | Frist abgelaufen, Löschung läuft       | `Löschung läuft`                                             | nein                     |
| `expired`          | bezahlte Laufzeit vorbei                 | `Abgelaufen am …` + `Verlängern`/`Upgrade`, Daten lesbar | nein                     |
| `suspended`        | gesperrt (Missbrauch, Support)           | nur lesen + Support-Link                                         | nein                     |

### 10.3 Löschregeln (verbindlich, aus der Matrix abgeleitet)

1. **Free-TAGs** werden nach Testende **deaktiviert** (`limited`) und nach **14 Tagen** ohne
   Verlängerung gelöscht (`deletion_pending` → Medienlöschung). Bei sehr geringem
   Speicherverbrauch bleibt der Datensatz bis zu **60 Tage** erhalten (Konfiguration
   `free.retentionDays`).
2. **Bezahlte TAGs** werden **nie wegen Speicherverbrauchs gelöscht**. Nach Ablauf bleiben Inhalte
   **12 Monate** lesbar, danach greift die Löschroutine (`expired` → Löschung).
3. **Verlängerung** ist jederzeit möglich, auch nach Ablauf (Kulanz **90 Tage** zum alten Preis).
4. Vor jeder Löschung gibt es **zwei** Benachrichtigungen (E-Mail und, wenn erlaubt, Push):
   `content.deletion_warning` (14 Tage vorher) und `content.deleted` (danach).
5. Eine gelöschte `tagId` wird **nicht wiederverwendet** – die Ausgabe ist monoton
   (Plattform-Spezifikation 4.6).
6. Alles davon läuft **serverseitig** (Cron im TAG-API-Worker); die App zeigt nur den Zustand.
   Kein Client-Timer und kein `localStorage`-Countdown als Entscheidungsgrundlage.

### 10.4 Benachrichtigungen im Verwaltungsbereich

| Anlass                        | Kanal         | Einstellung              |
| ----------------------------- | ------------- | ------------------------ |
| Fundmeldung eingegangen       | E-Mail + Push | je TAG, je Ereignis      |
| Test endet in 3 Tagen         | E-Mail + Push | Konto                    |
| Löschhinweis (14 Tage)       | E-Mail + Push | Konto                    |
| Quote 80 % / 100 %            | E-Mail + Push | je TAG                   |
| Zahlung erfolgreich/abgelehnt | E-Mail        | Konto, nicht abschaltbar |
| Verlängerung fällig         | E-Mail        | Konto                    |

Die Seite `/accounts/messages` zeigt Kanäle je Ereignistyp, registrierte Geräte mit `entfernen`,
`Push aktivieren`, `Testbenachrichtigung senden` und den Verlauf der letzten 20 Benachrichtigungen
(aus Kapitel 12.13 übernommen).

---

## 11. API-Verträge (Ergänzungen zur bestehenden Application API)

Bestehend und unverändert: `POST /api/v1/tags/{tagId}/access/public`, `POST /api/verify-pin`,
`PUT /api/v1/tags/{tagId}/content`, `GET /api/v1/tags/{tagId}/content…`,
`POST /api/v1/tags/{tagId}/elements/{elementId}/items`, `DELETE /api/v1/tags/{tagId}/items/{contentId}`.
Neu für die Verwaltung:

| Methode + Pfad                              | Zweck                                                                                                                                              | Auth                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `GET /api/v1/tags`                        | eigene TAGs: `?q=&sort=&status=&art=&region=&free=&cursor=&limit=`; Antwort `{ items[], counts{}, nextCursor }`                                | Bearer                        |
| `POST /api/v1/tags`                       | TAG anlegen: `{ art, name, subtitle?, details{}, ownerPin? }`                                                                                    | Bearer                        |
| `GET /api/v1/tags/issuance`               | Verfügbarkeit prüfen (Art, Block, Test-Slot, Kontingent) – ohne Nebenwirkung                                                                    | Bearer                        |
| `GET /api/v1/tags/{tagId}`                | Kopf und Eckdaten eines TAGs                                                                                                                       | Bearer                        |
| `PATCH /api/v1/tags/{tagId}`              | Name, Untertitel, Art-Felder ändern                                                                                                               | Bearer                        |
| `GET /api/v1/tags/{tagId}/dashboard`      | Kennzahlen der Übersicht (7.9)                                                                                                                    | Bearer                        |
| `DELETE /api/v1/tags/{tagId}`             | nur `draft` sofort; sonst `409 tag_not_deletable`                                                                                              | Bearer                        |
| `GET /api/v1/tariffs`                     | Tarifprojektion aus KV (`?art=&schema=`)                                                                                                         | öffentlich, cachebar         |
| `POST /api/v1/tags/{tagId}/purchase`      | Intent anlegen (`tier`, `upgrade`, `renewal`, `addon`)                                                                                     | Bearer                        |
| `GET /api/v1/payments`                    | Belege (`SIMULATION`-Kennzeichen)                                                                                                                | Bearer                        |
| `POST /api/v1/claim`                      | Claim-PIN einlösen (Besitz übernehmen)                                                                                                           | Bearer                        |
| `POST /api/v1/logout`                     | IdP-Session und Token beenden                                                                                                                      | Bearer                        |
| `GET /api/v1/tags/{tagId}/access`         | Gastzugang lesen: `{ protectionMode, pinConfigured, sessionTtlSeconds }` – **nie** Hash, **nie** PIN                                | Bearer                        |
| `PUT /api/v1/tags/{tagId}/access/pin`     | Gast-PIN setzen/ändern **und Sessiondauer** festlegen (`{ pin?, sessionTtlSeconds? }`); PIN-Wechsel widerruft alle PIN-Sessions           | Bearer                        |
| `DELETE /api/v1/tags/{tagId}/access/pin`  | PIN entfernen; widerruft PIN-Sessions **und** Scan-Quittungen                                                                                | Bearer                        |
| `POST /api/v1/tags/{tagId}/access/reauth` | PIN-Reentry aus der Scanlist (`{ pin }`, Scan-Quittung als Cookie) → **neues** Session-Token, kein neuer Scan                             | Scan-Quittung                 |
| `POST /api/v1/tags/{tagId}/access/revoke` | Session und Scan-Quittung dieses Geräts widerrufen (`204`)                                                                                      | Access-Cookie                 |
| `GET /api/v1/tags/{tagId}/access/session` | Status der Geräte-Session: `{ authenticated, scope, expiresAt, scanStored }` – Grundlage für „Öffnen ohne PIN"                              | Access-Cookie / Scan-Quittung |
| `GET /api/v1/me/collections/scans` | Sammlung des Kontos: `{ items: [{ id, url, addedAt, tagId?, reachable? }], used, limit }`, `addedAt DESC` (3.7) | Bearer |
| `POST /api/v1/me/collections/scans` | `{ url, addedAt? }` → `{ id, url, addedAt, created }`; **keine URL-Prüfung**, 1…255 Zeichen, idempotent je `(Konto, URL)`, `400 invalid_entry`, `409 limit_reached` ab 500 | Bearer |
| `DELETE /api/v1/me/collections/scans/{id}` | Eintrag entfernen (`{ id, removed }`, idempotent, nur eigenes Konto) | Bearer |

**Sitzungen des Gastzugangs (verbindlich):**

- Cookie **je TAG**: `myqr24_tag_access_<tagId>` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api`);
  Laufzeit aus `tag_pin_credentials.session_ttl_seconds` (5 min … 90 Tage, Default 30 Tage). Mehrere
  Gäste-TAGs auf einem Gerät überschreiben sich dadurch nicht.
- **PIN-Wechsel** erhöht `pin_version`: alle PIN-Sessions werden sofort ungültig (`404`) und bleiben
  es – ein **neuer Scan ist nicht nötig**, der Reentry über die Scanlist stellt ein neues Token aus.
- **Scan-Quittung** `myqr24_tag_scan_<tagId>` (`HttpOnly`, 180 Tage, in D1 nur als Hash) erlaubt den
  Reentry; sie wird bei PIN-Entfernung, Wechsel des Schutzmodus, `access_version`-Reset und
  TAG-Löschung widerrufen. Ohne Quittung bleibt der Scan-Weg der einzige Zugang.
- **Sperre:** 5 Fehlversuche je TAG und Client → 15 Minuten; gilt für den Scan-Weg **und** den Reentry.
- **Neutralität:** falscher PIN, Sperre, fehlende Quittung und unbekannte `tagId` antworten identisch
  `404` ohne Body.

**Format (Auszug `GET /api/v1/tags`):**

```json
{
  "items": [{
    "tagId": "4f7k2m", "art": "event", "displayName": "Sylvester 2026",
    "status": "active", "tier": "free", "region": "eu",
    "createdAt": "2026-12-12T10:00:00Z", "validUntil": "2027-01-11T10:00:00Z",
    "daysToExpiry": 30, "mediaCount": 25, "storageBytes": 9437184,
    "thumbs": ["https://…/1.jpg", "…"], "actions": ["open", "qr", "settings"]
  }],
  "counts": { "limit": 0, "freeTest": 1, "active": 2, "draft": 1, "expired": 0, "suspended": 0 },
  "nextCursor": null
}
```

**Fehlerformat** wie bisher `{ "error": { "code": "…", "message": "…", "field": "…" } }`, immer
`cache-control: no-store` (außer `/api/v1/tariffs`). Codes: `validation_failed`,
`preset_not_allowed`, `tier_too_low`, `region_mismatch`, `issuance_unavailable`,
`test_slot_busy`, `quota_exceeded`, `unauthenticated`, `forbidden`, `tag_not_found`,
`tag_not_deletable`, `payment_unavailable`, `already_owned`, `codec_unavailable`,
`invalid_entry`, `limit_reached`.

**Sammlung (3.7/3.8):** Es findet **keine** URL-Prüfung statt. Serverseitig wird nur getrimmt,
Steuerzeichen entfernt und die Länge (1…255) geprüft; gespeichert wird `(id, account_sub, url,
added_at)`. `tagId` und `reachable` werden ausschließlich für Plattform-URLs abgeleitet
(`p.`/`s.myqr24.com/t/<id>`, Loopback außerhalb Production); `reachable=false` bei fehlender
`tag_routing`-Zeile oder Status `deactivated`/`deletion_pending`. **Nichts wird beim Lesen
gelöscht** – TAG-Löschung berührt die Sammlung nicht.

---

## 12. Datenmodell (Ist und Ergänzung)

Grundsatz bleibt: **KV = Konfiguration, D1 = Zustand.** Die Verwaltung führt **kein** neues
System of Record ein – sie nutzt die Tabellen aus dem Anhang der Plattform-Spezifikation.

| Tabelle                                         | Verwendung hier                                                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tag_routing`                                 | `tagId`, Art/Preset, Region, Status – Grundlage jeder Liste                                                                                                                               |
| `tag_issuance`, `tag_issuance_counter`      | Ausgabequelle, Blockzähler                                                                                                                                                                  |
| `tag_ownership`, `ownership_events`         | Besitzer, Übergabe, Claim                                                                                                                                                                   |
| `tag_entitlements`                            | Stufe, `valid_from`, `valid_until`, `config_version`, `renewal_count`                                                                                                                |
| `tag_addons`                                  | Erweiterungen (`+10 GB`, `+36 Monate`, `Event-Boost`)                                                                                                                                  |
| `tag_quota_usage`                             | Zähler und Bytes je Feature (**TAG-Speicher**)                                                                                                                                        |
| `tag_test_slots`                              | der eine aktive Free-Slot je Konto                                                                                                                                                           |
| `tag_stats`, `tag_views_daily`              | Kennzahlen der Übersicht                                                                                                                                                                    |
| `payment_intents`, `payment_events`         | Belege, Simulation, Idempotenz                                                                                                                                                               |
| `tag_content`, `tag_content_items`          | Inhalte (bestehend)                                                                                                                                                                          |
| `tag_content_element_items`                   | Zuordnung Item ↔ Element **mit Beitragenden** (`contributor_kind`, `contributor_session_id`, `contributor_label`) und `moderation_state` (bestehend, erweitert)               |
| `tag_pin_credentials`                         | Gast-PIN (`pin_hash`, `pin_version`) **und** `session_ttl_seconds` (vom Owner bestimmt)                                                                                          |
| `tag_access_sessions`                         | Access-Sessions je TAG (`scope`, `access_version`, `pin_version`, `expires_at`, `revoked_at`)                                                                                      |
| `tag_scan_receipts`                           | Scan-Quittungen für den PIN-Reentry (`token_hash`, `access_version`, `expires_at`, `revoked_at`, `last_used_at`)                                                                  |
| `account_collection_entries`                  | Sammlung (Favoritenliste): `id`, `(account_sub, url)` eindeutig, `added_at`; `CHECK length(url) BETWEEN 1 AND 255`. **Keine** TAG-ID-Spalte (nur für Plattform-URLs abgeleitet), keine Scan-/Öffnungszeiten, kein Fremdschlüssel |
| `lost_found_reports`                          | Meldungen (bestehend)                                                                                                                                                                        |
| `notification_outbox`, `push_subscriptions` | Benachrichtigungen (bestehend)                                                                                                                                                               |

Neue KV-Dokumente (Konfiguration, keine Zustände): `price-tiers`, `feature-config`, `addons`,
`issuance-blocks` – alle bereits in der Matrix definiert. **Kein** KV-Eintrag pro TAG.

Clientseitig (nur Anzeigezustand): `myqr24.session`, `myqr24.pkce`, `myqr24.draft.<art>`,
`myqr24.ui.tags`, `myqr24.scanner.prefs.v1`, `myqr24.scanner.pending` (nur während eines Logins),
IndexedDB `myqr24.tags` mit den Stores `scans` (Scanlist, 3.6) und `captures` (Link/Text/WLAN, 3.9) –
**nur Metadaten**, keine Inhalte, keine Tokens, keine WLAN-Passwörter. Die Account-Sammlung (3.7) wird
**serverseitig** gehalten und im Client nur im Speicher (`collectionStore`), nie in
`localStorage`/IndexedDB kopiert.

---

## 13. Sicherheit

| Thema                | Festlegung                                                                                                                                                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Authentisierung      | Bearer-Token aus PKCE; kein API-Key im Browser (ADR-004)                                                                                                                                                                                                                             |
| Autorisierung        | Jeder Aufruf prüft Eigentum über `account_sub` **und** `tagId`; fremde TAGs antworten `404` (kein Existenzhinweis)                                                                                                                                                     |
| Preise               | Immer serverseitig aus KV; der Client sendet nur Produkt und Stufe                                                                                                                                                                                                                   |
| Quoten               | Serverseitig bei jeder schreibenden Aktion („wirksame Grenze = Stufe + Add-ons")                                                                                                                                                                                                    |
| Region               | Aus dem Konto; `region_mismatch` bei Abweichung, keine freie Wahl                                                                                                                                                                                                                  |
| CSRF                 | Bearer-Token statt Cookie für die API; Formulare in der App laufen über `fetch` mit `Authorization`                                                                                                                                                                            |
| Offene Weiterleitung | `returnTo` nur relative Pfade der eigenen Origin (Allowlist)                                                                                                                                                                                                                       |
| XSS                  | Inhalte werden im Rendering-Teil escaped (bestehende Renderer); die Verwaltung gibt keine Nutzereingabe als HTML aus                                                                                                                                                                 |
| Caching              | `no-store` für alle Verwaltungsantworten; Tarife öffentlich mit kurzer TTL                                                                                                                                                                                                       |
| Audit                | `ownership_events`, `payment_events`, `management_outbox` – keine Inhalte, keine Preise im Audit                                                                                                                                                                              |
| Datensparsamkeit     | `tag_views_daily` zählt Zugriffe, keine Personen; Push-Subscriptions bleiben in der Edge                                                                                                                                                                                          |
| Scanlist             | Nur Metadaten in IndexedDB `myqr24.tags` (`scans`/`captures`); **keine** Inhalte, Tokens, PINs oder WLAN-Passwörter; keine Berechtigung, kein Export; `Gerät vergessen` löscht restlos                                                                                                                         |
| Kamera               | `getUserMedia` ausschließlich nach Klick auf „Kamera starten"; Stream wird nach Treffer/Verlassen gestoppt; keine Aufzeichnung, kein Upload von Bildern; Foto-Fallback wird nur lokal decodiert                                                                                                  |
| Position             | Nur nach Opt-in und ausschließlich lokal (`scans.location`/`captures.location`); keine Übertragung an die API, kein Server-Log; Anzeige mit externem Kartenlink; Löschen mit Eintrag/„Gerät vergessen"                                                                                   |
| QR-Inhalte           | Nur `http(s)` wird geöffnet (fremder Link in neuem Tab mit `noopener,noreferrer`); `javascript:`/`data:`/Text nie; fremde URLs werden nicht abgerufen; WLAN-Passwörter nur im Ergebnis-Screen kopierbar                                                                                  |
| Sammlung             | `account_collection_entries` gehört dem Konto (`account_sub` aus der verifizierten Session); gespeichert werden nur URL/Scan-Text (1…255) und `added_at` – **keine** Prüfung, keine Inhalte; fremde Konten sind unerreichbar (`401`, kein Existenzhinweis). Fremde URLs werden **nicht** abgerufen (kein SSRF) und nur `http(s)` als Link gerendert; TAG-Löschung entfernt nichts, sie markiert `reachable=false` |
| PIN-Sessions         | Cookie **je TAG** (`HttpOnly`), `pin_version` und `access_version` im Datensatz; PIN-Wechsel entwertet alle PIN-Sessions sofort; Sperre 5 Versuche / 15 Minuten gilt auch beim Reentry                                                                                   |
| Scan-Quittung        | Zufallstoken nur im `HttpOnly`-Cookie, in D1 nur `token_hash`; Widerruf bei PIN-Entfernung, Wechsel des Schutzmodus, `access_version`-Reset und TAG-Löschung                                                                                                                  |
| Reentry-Neutralität | Falscher PIN, Sperre, fehlende Quittung und unbekannte `tagId` sind ununterscheidbar `404`                                                                                                                                                                                       |

---

## 14. Nicht-funktionale Anforderungen

| Bereich       | Anforderung                                                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Ladezeit      | `/accounts/tags` interactive < 1,5 s (4G, kalt), Liste p95 < 300 ms bei 1.000 TAGs                                                                  |
| Bundlegröße | Verwaltungsteil ≤ 120 KB gzip zusätzlich zum bestehenden Rendering                                                                         |
| Offline       | Verwaltung ist **online-pflichtig**; offline zeigt die Shell einen Hinweis. Der Rendering-Teil behält seinen Service-Worker-Cache     |
| PWA           | Installationsangebot bleibt (bestehend); nach Installation startet `/` weiterhin auf die öffentliche Ansicht, `/accounts/tags` ist ein Deep-Link |
| i18n          | Deutsch; Texte zentral, Preise/Feature-Texte ausschließlich aus `/api/v1/tariffs`                                                         |
| Browser       | letzte zwei Versionen Chromium/Firefox/Safari; iOS Safari nur installiert für Push                                                          |
| Fehlerkultur  | jede Fehlermeldung nennt eine Handlung; keine rohen API-Codes in der Oberfläche                                                             |

### 14.1 PWA-Icons und Marken-Assets

Die TAG-App enthält ausschließlich die **generierten PNGs** in `public/`. Design-Vorlagen,
Generierung und Verteilung liegen zentral in `docs/50-Design/app-icons` (Master,
`make-icons.mjs`, `gen-icons/`, `sync-icons.mjs`). Die App kennt keine Design-Quelle und
hat keinen Generierungsschritt; übernommen wird mit `npm run icons:sync`, geprüft mit
`npm run icons:check`.

| Datei | Verwendung |
| --- | --- |
| `qr-icon-192.png` | Favicon, Manifest `purpose: "any"` |
| `qr-icon-512.png` | Manifest `purpose: "any"` |
| `qr-icon-1024.png` | Quelle/Pressemappe, **nicht** im Precache |
| `apple-touch-icon-180.png` | iOS-Homescreen, deckend |
| `maskable-512.png` | Manifest `purpose: "maskable"`, randlos (Motiv 100 %), deckend |

Die Dateinamen sind mit der home-app identisch (`apps/home-app/public/brand/`). Icon-
Änderungen sind immer ein Deploy; liegen Icons im `APP_SHELL` des Service Workers, wird
dabei der `CACHE_NAME` erhöht.

### 14.2 Gestaltung: Farben, Schriften, Form

Die TAG-App nutzt seit 2026-12-18 dieselbe Marke wie die home-app. Verbindliche Quelle
ist [`docs/50-Design/app-design/tokens.md`](../../../docs/50-Design/app-design/tokens.md);
die Designbeschreibung der App liegt in
[`docs/50-Design/app-design/tag-app.md`](../../../docs/50-Design/app-design/tag-app.md).

- **Farben:** Deep Navy `#0A2540`, Cyber Blue `#0066FF`/`#0052CC`, Blue 050 `#EAF2FF`,
  Scan Cyan `#00F2FE` (nur dekorativ), Digital Purple `#7B2CBF`, Paper `#F4F7FC`,
  Text `#0F1B2D`, Sekundärtext `#5A6B84`, Rahmen `#DCE4F0`; Semantik `ok/warn/info/danger`
  mit `-050`-Flächen. Gold und Grün der ersten Fassung entfallen.
- **Schriften:** `Inter` für Text und Überschriften, `JetBrains Mono` für Kennungen,
  URLs und Codes. Beide Apps nutzen denselben Stack ohne Webfont-Download.
- **Form:** Radien 14 px (Karten) und 10 px (Buttons/Eingaben), Chips als Pille,
  Kanten statt Schatten, Blueprint-Raster auf dunklen Markenflächen.
- **Wortmarke:** Icon (`/qr-icon-192.png`) plus `my`/`QR24` im Verlauf Blau → Violett,
  mit einfarbigem Fallback und `forced-colors`-Regel.
- **TAG-Themes behalten Vorrang:** `--mq-*` (App) → `BRAND_PALETTE` (Standard) →
  `RenderTheme.colors` (Nutzdaten) → Element-Overrides. Eigene TAG-Paletten folgen
  später (`docs/50-Design/app-design/palettes/`).
- **Absicherung:** `test/design-tokens.test.ts` prüft Token-Werte, Font-Stack,
  TS-Palette und das Fehlen der Altfarben.

---

## 15. Umsetzungsetappen

**Ist-Stand (2026-12-12):** Die TAG-App hat heute nur `/`, `/tests` und `/tag/{tagId}`
(`apps/tag-app/src/App.tsx`) sowie die Inhalts-API unter `/api/v1/tags/{tagId}/content…`. Es gibt
weder eine Seitenleiste noch `/accounts/tags`, `/tarife` oder eine Sitzung im Client – T1 legt diesen
Rahmen an. Die Seite `/tests` (interne Testfälle) bleibt erreichbar, steht aber **nicht** in der
Seitenleiste; sie wandert in die Fußzeile.

| Etappe                      | Inhalt                                                                                                                                | Ergebnis                                                     | Abhängigkeit                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------ |
| **T1 – Rahmen**      | Seitenleiste (Desktop + Drawer), Routen, Auth-Gate, PKCE-Handoff mit `returnTo`, Sitzungsspeicher                                   | Navigation und Anmeldung stehen; alle Menüpunkte erreichbar | account-app (vorhanden)        |
| **T2 – Tarife**      | `GET /api/v1/tariffs`, `@myqr24/tariff-model`, `tariff.css`, Renderer A (Startseite) und B (TAG-App), Vertragstest, Deploy-Gate | eine Preisquelle, zwei Apps, gleiche Optik                   | T1                             |
| **T3 – Meine Tags**  | `GET /api/v1/tags`, Gruppen, Suche/Sortierung/Filter, Kachel, Zustände                                                             | `/accounts/tags` vollständig                                       | T1                             |
| **T4 – Assistent**   | `/accounts/tags/new` mit vier Schritten je TAG-Art, `POST /api/v1/tags`, Entwurf                                                           | TAG anlegen inklusive Fehlerfällen                          | T2, T3                         |
| **T5 – Detail**      | Kopf, Unter-Navigation, Übersichten je Art, `GET /api/v1/tags/{id}/dashboard`                                                      | TAG-Detail vollständig                                      | T3, T4                         |
| **T6 – Checkout**    | `purchase`, `/staging/checkout`, Zustände `draft`/`pending`, `/accounts/payments`                                                  | kostenpflichtiger TAG live                                   | T4, Zahlungsmodell (vorhanden) |
| **T7 – Feinschliff** | Benachrichtigungen, `/accounts/configurations`, Barrierefreiheit, Lasttest, Doku                                                              | abnahmefähig                                                | T1–T6                         |
| **T8 – Gast**        | Scanlist (G1, **v1**) und Übernahme (G2, Phase 2)                                                                              | ohne Konto sehen, mit Konto übernehmen                      | T3, T6                         |

Reihenfolge: T1 → T2 parallel zu T3 → T4 → T5 → T6 → T7; T8 nur nach T7.

---

## 16. Akzeptanzkriterien

| ID        | Kriterium                                                                                                                                                                                                                                                                                   | Prüfung        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| AC-TAG-01 | Desktop zeigt eine feste Seitenleiste mit den Gruppen `TAGS VERWALTEN`, `SAMMLUNGEN & SCANS`, `ABRECHNUNG`, `KONTO` und aktiver Markierung                                                                                                                                                                      | UI-Test         |
| AC-TAG-02 | Auf dem Gerät wird die Seitenleiste zum Drawer (`<dialog>`, `Esc`, Fokusfalle)                                                                                                                                                                                                         | manuell + a11y  |
| AC-TAG-03 | `/accounts/tags` ohne Sitzung leitet auf die Anmeldung um und kehrt danach **an dieselbe Stelle** zurück                                                                                                                                                                                    | E2E             |
| AC-TAG-04 | `returnTo` mit absoluter URL oder fremdem Host wird abgewiesen (`invalid_return_to`)                                                                                                                                                                                                    | Unit + E2E      |
| AC-TAG-05 | `TAG erstellen` führt ohne Anmeldung **nie** zur Ausgabe; jeder Weg endet in der Anmeldung                                                                                                                                                                                         | E2E             |
| AC-TAG-06 | Nach der Anmeldung aus `?art=event&tier=comfort` steht der Assistent auf Schritt 2 mit vorbelegter Art und Stufe                                                                                                                                                                          | E2E             |
| AC-TAG-07 | Gruppen sind nach Zustand geordnet; Zähler stimmen mit den Zeilen überein; leere Gruppen fehlen                                                                                                                                                                                           | E2E             |
| AC-TAG-08 | Suche nach Name und `tagId` filtert serverseitig, 300 ms entprellt, im URL-Zustand sichtbar                                                                                                                                                                                               | E2E             |
| AC-TAG-09 | Sortierung wirkt innerhalb der Gruppen, nie über sie hinweg                                                                                                                                                                                                                                | E2E             |
| AC-TAG-10 | Kachel zeigt 3 Thumbnails oder das Art-Icon; Status ist Text, nicht nur Farbe                                                                                                                                                                                                               | UI-Test         |
| AC-TAG-11 | Ein TAG mit `draft` erscheint unter `ENTWURF` und zeigt `Zahlung abschließen` statt `Öffnen`                                                                                                                                                                                      | UI-Test         |
| AC-TAG-12 | Der Assistent hat immer vier Schritte in der Reihenfolge Typ → Details → Tarif → Prüfen                                                                                                                                                                                                 | UI-Test         |
| AC-TAG-13 | Schritt 1 zeigt genau die vier TAG-Arten mit Bild, Titel, Untertitel und Preishinweis aus der Konfiguration                                                                                                                                                                                 | UI-Test         |
| AC-TAG-14 | Schritt 2 verlangt je Art die Pflichtfelder aus 6.3 und blockiert `Weiter` mit Feldfehler                                                                                                                                                                                                 | Unit + UI       |
| AC-TAG-15 | Schritt 3 zeigt nur Stufen `>= minTier` der Art plus Free; die empfohlene Karte ist markiert                                                                                                                                                                                              | UI-Test         |
| AC-TAG-16 | Schritt 4 zeigt Zusammenfassung inklusive Region, Laufzeit, Danach-Regel und `tagId`-Vorschau                                                                                                                                                                                             | UI-Test         |
| AC-TAG-17 | `TAG erstellen` ohne Zahlung erzeugt `draft` (nicht öffentlich), Free erzeugt `active` oder `dormant`                                                                                                                                                                              | E2E             |
| AC-TAG-18 | Jeder Fehler aus 6.7 lässt den Assistenten auf dem betroffenen Schritt mit unveränderten Eingaben                                                                                                                                                                                         | E2E             |
| AC-TAG-19 | Entwurf überlebt ein Neuladen (`localStorage`) und ist verwerfbar                                                                                                                                                                                                                        | UI-Test         |
| AC-TAG-20 | TAG-Detail zeigt Kennzahl, Metriken, Medienblock, Checkliste und **TAG-Speicher** je Art                                                                                                                                                                                              | UI-Test         |
| AC-TAG-21 | Unter-Navigation blendet nicht zutreffende Punkte aus (`Freigaben` unter Premium)                                                                                                                                                                                                         | UI-Test         |
| AC-TAG-22 | Alle Kennzahlen kommen aus **einer** Dashboard-Antwort                                                                                                                                                                                                                                | Netzwerk-Test   |
| AC-TAG-23 | Speicherbalken färbt ab 80 % und markiert 100 %, Zahl immer als Text                                                                                                                                                                                                                       | UI-Test         |
| AC-TAG-24 | Klick auf einen Tarif in `/tarife` führt angemeldet zu `/accounts/tags/new` mit vorbelegter Stufe                                                                                                                                                                                               | E2E             |
| AC-TAG-25 | Klick auf einen Tarif auf der Startseite (nicht angemeldet) führt nach der Anmeldung auf Schritt 2 des Assistenten                                                                                                                                                                         | E2E             |
| AC-TAG-26 | Startseite und TAG-App zeigen für dasselbe `configVersion` identische Stufen, Preise, Laufzeiten und Feature-Texte                                                                                                                                                                       | Vertragstest    |
| AC-TAG-27 | Die Preisleiter der Startseite ist **ohne JavaScript** vollständig lesbar                                                                                                                                                                                                            | noscript-Test   |
| AC-TAG-28 | Fehlt die Tarif-Konfiguration, bricht der Build ab bzw. antwortet die API `503 config_invalid` – keine Default-Preise                                                                                                                                                                    | Build-Test      |
| AC-TAG-29 | Deploy-Gate erkennt `configVersion`-Drift zwischen Lock-Datei und Live-Konfiguration                                                                                                                                                                                                      | Skript-Test     |
| AC-TAG-30 | Der Client sendet beim Kauf nie einen Preis (nur `product` und `tier`/`addon_id`)                                                                                                                                                                                                     | Unit + Netzwerk |
| AC-TAG-31 | `pending` deaktiviert den Bezahl-Button; `declined` erlaubt einen neuen Versuch mit gleicher `tagId`                                                                                                                                                                                  | E2E             |
| AC-TAG-32 | Free-TAGs zeigen keinen Checkout; nach Ablauf erscheint `Verlängern`/`Upgrade` mit Kulanzhinweis                                                                                                                                                                                       | E2E             |
| AC-TAG-33 | Löschhinweise erscheinen 14 Tage vorher und sind nicht clientseitig abgeleitet (Serverzustand)                                                                                                                                                                                             | API-Test        |
| AC-TAG-34 | Fremdes TAG liefert `404` ohne Existenzhinweis; `GET /api/v1/tags` filtert strikt auf `account_sub`                                                                                                                                                                                   | API-Test        |
| AC-TAG-35 | Verwaltungsantworten tragen `cache-control: no-store`, `/api/v1/tariffs` ist cachebar                                                                                                                                                                                                   | API-Test        |
| AC-TAG-36 | Sitzung abgelaufen mitten im Assistenten: Hinweis, `Erneut anmelden`, Rückkehr mit erhaltenen Eingaben                                                                                                                                                                                   | E2E             |
| AC-TAG-37 | 1.000 TAGs im Konto: Liste p95 < 300 ms, Pagination 20                                                                                                                                                                                                                                      | Lasttest        |
| AC-TAG-38 | Tastaturbedienung: Seitenleiste, Assistent, Filter und Gruppen ohne Maus                                                                                                                                                                                                                    | manuell + a11y  |
| AC-TAG-39 | Mobile Ansicht ohne horizontales Scrollen, Touch-Ziele ≥ 44 px                                                                                                                                                                                                                             | manuell         |
| AC-TAG-40 | Gespeicherte Scans erscheinen unter `/scanlist` als „nur auf diesem Gerät", ohne Inhalte und ohne Tokens, und sind nicht bearbeitbar                                                                                                                                                    | E2E             |
| AC-TAG-41 | `/scanlist` sortiert nach Datum (`lastOpenedAt` absteigend, Fallback `scannedAt`) und gruppiert nach Features in fester Reihenfolge (`vault` → `lost-found` → `guestbook` → `check-in`; erstes Feature gewinnt)                                                            | UI-Test         |
| AC-TAG-42 | Ein Scan ohne gültiges Token ist nicht öffenbar und zeigt „Zugang abgelaufen"; der Eintrag bleibt sichtbar                                                                                                                                                                               | UI-Test         |
| AC-TAG-43 | Nach PIN-Wechsel führt `PIN erneut eingeben` aus `/scanlist` **ohne neuen Scan** zu einem neuen Token und zur Ansicht                                                                                                                                                            | E2E             |
| AC-TAG-44 | 5 falsche PIN-Eingaben sperren den Zugang 15 Minuten – auch beim Reentry – mit neutraler Meldung                                                                                                                                                                                          | API + E2E       |
| AC-TAG-45 | `Aus Liste entfernen` löscht den Eintrag lokal und widerruft Session **und** Scan-Quittung serverseitig                                                                                                                                                                            | E2E             |
| AC-TAG-46 | Die Scanlist enthält ausschließlich Metadaten (keine Blockinhalte, Medien, PINs oder Tokens); `Gerät vergessen` leert IndexedDB `myqr24.tags` restlos                                                                                                                                | Unit + manuell  |
| AC-TAG-47 | Jeder Eintrag speichert den Scan-Link und zeigt ihn als aktiven Link; `Öffnen` ruft ihn auf und der Edge-Router stellt eine frische Signatur aus (PIN-TAGs verlangen danach weiterhin den Code)                                                                                          | E2E             |
| AC-TAG-48 | Bei gültiger Session öffnet die Scanlist den TAG **ohne erneuten PIN** (interner Weg, vorhandenes Cookie); der Status zeigt „Öffnen ohne PIN"                                                                                                                                     | E2E             |
| AC-TAG-49 | Jede Karte zeigt `Hinzugefügt`, `Zuletzt gescannt` und `Zuletzt geöffnet`; `addedAt` bleibt bei erneutem Öffnen unverändert                                                                                                                                                     | UI-Test         |
| AC-TAG-50 | Die Scanlist zeigt über der Liste nur „Scans verwalten: Login“ (ohne Sitzung) bzw. „Scans verwalten: Meine Sammlung“ (angemeldet); je Eintrag gibt es **keinen** Konto-Schalter, und `/scanlist` ruft keine Konto-API auf | UI-Test |
| AC-TAG-51 | Seitenleiste enthält die Gruppe **SAMMLUNGEN & SCANS** mit `Meine Scans` und `+ Scan hinzufügen`; `/accounts/collections/scans` liegt im sessiongeschützten `/accounts`-Baum | UI-Test |
| AC-TAG-52 | `POST /api/v1/me/collections/scans` speichert **jede** Eingabe mit 1…255 Zeichen (auch `javascript:`) idempotent je `(Konto, URL)`; 256 Zeichen → `400 invalid_entry`; ab 500 Einträgen → `409 limit_reached`; Antwort liefert `used`/`limit` | API-Test |
| AC-TAG-53 | Wird ein TAG gelöscht (Hard-Delete) oder auf `deactivated` gesetzt, bleibt der Sammlungseintrag bestehen und wird mit `reachable:false` sowie Badge „Nicht erreichbar“ ausgeliefert – nichts wird automatisch entfernt | API + UI-Test |
| AC-TAG-54 | Fremde URLs erscheinen nur mit URL und Zeitpunkt (kein `tagId`/`reachable`); `http(s)` wird als Link geöffnet, jeder andere Text nur angezeigt | UI-Test |
| AC-TAG-55 | Der Scanner lädt erst beim Aufruf von `/scanner`: Start-Bundle enthält keinen Kamera-/Decoder-Code, `ScannerPage` und `jsQR` sind eigene Chunks; die Startseite bietet den großen Button „QR-TAG scannen" und den deaktivierten NFC-Button | Build + UI-Test |
| AC-TAG-56 | Jeder Scan wird **vor** dem Öffnen lokal gespeichert: myQR24-TAGs in `scans` (ohne `mode`, Anzeige „unbekannt"), fremde Links/Texte/WLAN in `captures` (max. 500, Dedupe) | Unit-Test |
| AC-TAG-57 | Die Kamera startet ausschließlich auf Klick; ohne Erlaubnis erscheint eine Erklärung mit Foto-Fallback; der Stream wird nach Treffer und beim Verlassen gestoppt | UI-Test + manuell |
| AC-TAG-58 | Zwei Opt-ins (Auto-Übernahme nur angemeldet, Position nur mit Geolocation) sind standardmäßig aus; ohne Voraussetzung sind sie grau mit Hinweis; die Position wird nie an die API gesendet | UI-/Unit-Test |
| AC-TAG-59 | Fremde Links öffnen in einem **neuen Tab** (`noopener,noreferrer`), `javascript:`/`data:`/Text nie; „TAG speichern" legt Link, `WLAN: <ssid>` oder Text (≤ 255) in der Sammlung ab, ohne Login über den Pending-Weg mit `returnTo=/scanner` | UI-/API-Test |
| AC-TAG-60 | WLAN-QR-Codes werden als eigener Typ erkannt (SSID, Sicherheit, versteckt, `hasPassword`); das Passwort wird **nicht** gespeichert, nur im Ergebnis-Screen kopierbar; kein Auto-Connect | Unit-Test + manuell |
| AC-TAG-61 | Die App enthält genau fünf Icon-Dateien mit den zentralen Namen (`qr-icon-192.png`, `qr-icon-512.png`, `qr-icon-1024.png`, `apple-touch-icon-180.png`, `maskable-512.png`); Manifest deklariert 192/512 als `any` und `maskable` als `maskable`, Favicon ist `qr-icon-192.png` | Unit-Test (`test/pwa-manifest.test.ts`) |
| AC-TAG-62 | Im App-Verzeichnis liegen **keine** Design-Vorlagen und **kein** Icon-Generierungsskript; `npm run icons:check` meldet die App als aktuell | Repo-Prüfung |
| AC-TAG-63 | Farben und Schriften entsprechen der Marke der home-app: `test/design-tokens.test.ts` bestätigt die Token-Werte, den Font-Stack, die Gleichheit mit `BRAND_PALETTE` und das Fehlen von Grün/Gold; Wortmarke zeigt Icon + Verlauf | Unit-Test + Sichtprüfung |
| AC-TAG-64 | Alle Routen unter `/accounts` liegen hinter **einer** Guard-Route; ohne Sitzung erscheint keine Verwaltung, sondern die Anmeldung mit `returnTo`. Entfernte Alt-Pfade (`/tags*`, `/zahlungen`, `/einstellungen`, `/benachrichtigungen`) fallen auf `/`; die TAG-Bereiche `settings`, `content`, `ownership` und `dashboard` zeigen eine Platzhalter-Vorschau mit TAG-ID und Rückweg | Unit-Test + Sichtprüfung |
| AC-TAG-65 | TAG-Kopf (Name, Kennung, Status, Region, Stufe), Status-Hinweis und Tab-Leiste bleiben auf **allen** TAG-Bereichen sichtbar; die Tabs sind Links mit `aria-current="page"`, die Leiste ist sticky, `/preview` zeigt keine Tabs. Die Übersicht enthält nur die Struktur-Panels | Unit-Test (`TagLayout`, `TagOverview`) + Sichtprüfung |
| AC-TAG-66 | Die öffentliche Kopfzeile zeigt `Meine Tags` (Link auf `/accounts/tags`) auf allen öffentlichen Seiten **außer** `/tag/{tagId}`; ohne Sitzung führt der Klick über die Guard-Route in die Anmeldung mit `returnTo`, mit Sitzung direkt in die Verwaltung. Die E-Mail bleibt Text, `Abmelden` bleibt | Unit-Test (`PublicHeader`) + Sichtprüfung |
| AC-TAG-67 | `Abmelden` aus der Verwaltung navigiert **zuerst** mit `SIGN_OUT_STATE` auf `/`; dort führt `SignOutOnHome` das `signOut()` in einem Layout-Effekt aus (vor dem Paint), sodass die Kopfzeile sofort „Anmelden" zeigt und die `/accounts`-Guard-Route nie `/auth/start` mit IdP-Weiterleitung rendert | Unit-Test (`signOut`) + Sichtprüfung |


---

## 17. Offene Entscheidungen

| ID             | Entscheidung                            | Optionen                                                                         | Vorschlag                                                                                                                                                                                                     | Blockiert       |
| -------------- | --------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **D-50** | Ort der Verwaltungs-Spezifikation       | in der Startseiten-Spezifikation / eigene TAG-App-Spezifikation                  | **eigene Spezifikation** (`apps/tag-app/doc/`), Startseite verweist                                                                                                                                   | dieses Dokument |
| **D-51** | Gemeinsame Tarifdarstellung             | React in beiden / Web Component / **Modell + CSS + zwei Renderer** / Kopie | **Modell + CSS + zwei Renderer** (8.3)                                                                                                                                                                  | T2              |
| **D-52** | Preisquelle der Startseite              | Live-API zur Laufzeit / **Lock-Datei im Build**                            | **Lock-Datei + Deploy-Gate** (8.4)                                                                                                                                                                      | T2              |
| **D-53** | Assistent-Zustand                       | nur Client / Server-Draft                                                        | **Client** (7 Tage), Server erst ab `POST /tags`                                                                                                                                                      | T4              |
| **D-54** | Free-Test Dynamic Link                  | 14 Tage / **7 Tage**                                                       | **7 Tage** (Vorschlag, Konfiguration)                                                                                                                                                                   | Matrix          |
| **D-55** | Free-Aufbewahrung bei geringem Speicher | 14 / 30 / **60 Tage**                                                      | **60 Tage** als Obergrenze, 14 Tage Standard                                                                                                                                                            | Matrix          |
| **D-56** | TAG löschen                            | sofort / nur `draft` sofort, sonst Frist                                       | **nur `draft` sofort**, sonst 14 Tage Frist mit Bestätigung                                                                                                                                          | T5              |
| **D-57** | Seitenleiste im Gast-Modus              | ausblenden / sichtbar mit Anmelde-Redirect                                       | **sichtbar** (Orientierung), Aktionen führen zur Anmeldung                                                                                                                                             | T1              |
| **D-58** | Scanlist (G1)                           | v1 / Phase 2                                                                     | **v1**: `/scanlist` mit Metadaten, Sortierung nach Datum, optionaler Feature-Gruppierung; Öffnen nur mit gültigem Token                                                                             | 3.6             |
| **D-68** | Gruppierung der Scanlist                | Datum / Feature / TAG-Art                                                        | **Datum als Default, Feature-Gruppen optional** (`?group=feature`), TAG-Art nur als Chip                                                                                                              | 3.6             |
| **D-73** | Sammlung im Konto | TAG-Scan-Liste / Favoritenliste | **Favoritenliste**: beliebige URL/Scan-Text 1…255 Zeichen in `account_collection_entries` mit stabiler `id`; **keine** URL-Prüfung; 500 Einträge (später tarifabhängig); Fremd-QR nur URL + Zeitpunkt | 3.7, 3.8 |
| **D-74** | Verhalten bei TAG-Löschung | Eintrag entfernen / markieren | **markieren**: `reachable=false` bei fehlender `tag_routing`-Zeile oder `deactivated`/`deletion_pending`; nichts wird automatisch gelöscht; Reachability nur für Plattform-URLs | 3.7 |
| **D-75** | Scanner-Technik | nur native API / jsQR-Fallback / ZXing | **`BarcodeDetector` + Lazy-`jsQR`**: iOS-tauglich, kleiner Chunk (kein Kamera-Code im Start-Bundle) | 3.9 |
| **D-76** | Fremde QR-Inhalte | nur anzeigen / **alle cachen** | **alle cachen**: Links/Text/WLAN in `captures`; Öffnen nur `http(s)`, fremde Links im neuen Tab | 3.9 |
| **D-77** | WLAN-Passwort | mitspeichern / **nie speichern** | **nie speichern**: nur SSID/Sicherheit/`hasPassword`; Passwort nur im Ergebnis-Screen kopierbar (später optionaler Opt-in) | 3.9 |


---

## 18. Änderungshistorie

| Version | Datum      | Änderung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | 2026-12-12 | Erste Fassung: Kapitel 12 der Startseiten-Spezifikation übernommen und auf die TAG-App übertragen; Seitenleiste, Gast-Stufenplan (G0–G3), Vier-Schritt-Assistent je TAG-Art, TAG-Detail mit **TAG-Speicher**, gemeinsame Tarifdarstellung (Modell + CSS + zwei Renderer), Checkout-Sicht, Laufzeit-/Löschregeln, API- und Datenmodell, Akzeptanzkriterien AC-TAG-01…40, Entscheidungen D-50…D-58                                                                                                              |
| 1.1     | 2026-12-12 | **Besitzer-Vorschau ohne Scan:** eigene TAGs dürfen mit der Benutzer-Session über `/tags/{tagId}/preview` angezeigt werden (Route 4.3, Aktion 7.1, Zugang 3.1); fremde TAGs und nicht angemeldete Besucher brauchen weiterhin den Scan-Weg über den Edge-Router (Rendering-Spez §2)                                                                                                                                                                                                                           |
| 1.2     | 2026-12-17 | **Scanlist statt Cache-TAGs (Phase 2):** `/scanlist` als v1-Übersicht aller gespeicherten Scans (nur Metadaten in IndexedDB `myqr24.tags`), Sortierung nach Datum, optionale Gruppierung nach Features; Öffnen nur mit gültigem Access-Token, PIN-Reentry **ohne neuen Scan** (3.6, 3.2, 3.3, 3.5, 4.2, 4.3, 7.8, 11, 12); Gastzugang mit owner-definierter Sessiondauer und sofortigem Session-Widerruf bei PIN-Wechsel; AC-TAG-40 neu gefasst, AC-TAG-41…46 ergänzt; D-58 revidiert, D-68 ergänzt |
| 1.3     | 2026-12-17 | **Scan-Link in der Scanlist:** Jeder Eintrag speichert den kanonischen Scan-Link (`https://…/t/<tagId>`); `Öffnen` ruft ihn auf und der Edge-Router stellt eine frische Signatur aus (kein Ersatz für die PIN; nur konfigurierte Scan-Origins werden gespeichert). 3.6, AC-TAG-47                                                                                                                                                                                                                            |
| 1.4     | 2026-12-17 | **Scan-Link aktiv und Öffnen ohne PIN:** Der Link wird als aktiver Link angezeigt; `Öffnen` nutzt bei gültiger Session den internen Weg (kein erneuter PIN), sonst Scan-Quittung oder Scan-Link. Neuer Status-Endpunkt `GET …/access/session` (3.6, 11, AC-TAG-47/48)                                                                                                                                                                                                                                       |
| 1.5     | 2026-12-17 | **Aufnahmezeitpunkt in der Scanlist:** Neues Feld `addedAt` (unveränderlich; Altbestand aus `scannedAt`); jede Karte zeigt Hinzugefügt-, Scan- und Öffnungszeitpunkt (3.6, AC-TAG-49)                                                                                                                                                                                                                                                                                                                        |
| 1.6     | 2026-12-17 | **Merkliste „Meine Scans" im Konto:** Anmeldung in der TAG-App (Header, `returnTo`-Allowlist `/scanlist`, `/account/scans`); Schalter in der Scanlist; neue Seite `/account/scans` mit Account als führender Quelle (`scan_url` + `added_at`, keine TAG-ID-Spalte) und Cache als Ergänzung für Scan-/Öffnungszeit; Filter/Sortierung; API `GET/PUT/DELETE /api/v1/me/tag-scans`; Migration 0005 (3.4, 3.6, 3.7, 11, 13, AC-TAG-50…54, D-73)                                                     |
| 1.7     | 2026-12-17 | **„Meine Scans" gehört zur Verwaltung:** Eintrag in der Seitenleiste unter MEINE TAGS, Route `/tags/scans` (vor `/tags/{tagId}`), kein eigener Menüpunkt mehr im öffentlichen Header; `/account/scans` leitet weiter, Allowlist bereinigt; Ansicht ohne eigenes `<h1>` (Titel in der Topbar) (3.7, 4.1, 4.2, 4.3, AC-TAG-51)                                                                                                                                                                            |
| 1.8     | 2026-12-17 | **Sammlung als Favoritenliste:** neue Gruppe MEINE SAMMLUNG (`Meine Scans`, `Scan hinzufügen`), Pfade `/accounts/collections/scans(/new)`; beliebige URL/Scan-Text 1…255 Zeichen ohne Prüfung, stabile `id`, Limit 500 mit `used`/`limit`; Übernahme aus dem Cache nur noch in der Sammlung (Scanlist zeigt „Scans verwalten: Login/Meine Sammlung“); TAG-Löschung entfernt nichts mehr, sondern markiert `reachable=false`; Migration 0006 `account_collection_entries` (3.6–3.8, 4.1, 4.3, 11, 13, AC-TAG-50…54, D-73/D-74) |
| 1.9     | 2026-12-17 | **Kamera-Scanner:** `/scanner` als Lazy-Chunk (Scanner + `jsQR` erst beim Aufruf), großer Startseiten-Button „QR-TAG scannen", NFC deaktiviert; **jeder** Scan landet zuerst im Cache (`scans` für TAGs ohne Modus, neuer Store `captures` für fremde Links/Text/WLAN), Optionen „automatisch in Sammlung" (grau ohne Login) und „Position merken" (lokal, nie API), WLAN-QR als eigener Typ ohne Passwort-Speicherung, „TAG speichern" inkl. Login-Rückweg, fremde Links im neuen Tab (3.6, 3.9, 4.1, 4.3, 11, 13, AC-TAG-55…60, D-75…77) |
| 1.10    | 2026-12-18 | **Icons zentralisiert und umbenannt:** Design-Master, `make-icons.mjs` (Erzeugung) und `sync-icons.mjs` (Verteilung + `--check`) liegen in `docs/50-Design/app-icons`; die App enthält nur die generierten PNGs. `qr-icon.png` → `qr-icon-1024.png`, Dateinamen identisch zur home-app, Manifest mit `maskable`, Service-Worker-Cache `v7` (14.1, AC-TAG-61/62) |
| 1.11    | 2026-12-18 | **Marke der home-app übernommen:** Farben (Deep Navy/Cyber Blue/Scan Cyan/Digital Purple), Font-Stack und Formregeln identisch; Gold und Grün entfallen, semantische Tokens `ok/warn/info/danger` ergänzt; Wortmarke mit Icon und Verlauf; `rendering/palette.ts` als Standardpalette und Andockpunkt für spätere TAG-Paletten; Design-Doku in `docs/50-Design/app-design` (14.2, AC-TAG-63) |
| 1.12    | 2026-12-18 | **Verwaltung unter `/accounts`:** `/accounts/tags(/new/{tagId}/preview/access)` sowie `/accounts/configurations`, `/accounts/messages` und `/accounts/payments`; eine Guard-Route schützt den gesamten `/accounts`-Baum. Alte Routen (`/tags*`, `/einstellungen`, `/benachrichtigungen`, `/zahlungen`, `/account/scans`, `/tags/scans`) sind ersatzlos entfernt. Neu: Platzhalter-Vorschauen für `content`, `ownership`, `settings` und `dashboard`; `_redirects` mit `/accounts/*` (4.3, AC-TAG-51/64) |
| 1.13    | 2026-12-18 | **TAG-Layout mit dauerhaftem Kopf und Tabs:** `TagLayout` lädt den TAG einmal und zeigt Kopf, Status-Hinweis und Tab-Leiste auf allen Bereichen; Tabs sind Links mit `aria-current`, die Leiste ist sticky. `TagOverview` enthält nur noch die Struktur-Panels; `TagAccessPage` und die Platzhalter liefern nur ihren Inhalt. `/preview` bleibt ohne Tabs (7.1–7.3, 7.8, AC-TAG-65) |
| 1.14    | 2026-12-18 | **Einstieg in die Verwaltung aus der öffentlichen Kopfzeile:** `PublicHeader` (aus `App.tsx` ausgelagert) zeigt `Meine Tags` → `/accounts/tags` auf allen öffentlichen Seiten außer `/tag/{tagId}` (E-01); ohne Sitzung übernimmt die Guard-Route die Anmeldung mit `returnTo`. Die E-Mail bleibt Text, `Abmelden` bleibt; Kopfzeile bricht mobil um (4.2.1, AC-TAG-66) |
| 1.15    | 2026-12-18 | **Abmelden führt zur Startseite:** `signOutToHome` committet den Wechsel auf `/` synchron (`flushSync`) und beendet **danach** die Sitzung. Ohne den synchronen Commit rendert die `/accounts`-Guard-Route bei React Router 7 zuerst `/auth/start`, und die IdP-Weiterleitung überschreibt den SPA-Wechsel. Verwendet in Verwaltungs-Kopfzeile, Seitenleiste und Konto-Einstellungen; ein IdP-Fehler blockiert den Wechsel nicht (4.2, AC-TAG-67) |
| 1.16    | 2026-12-18 | **Abmelde- und Pfadlogik gebündelt:** neuer Hook `useSignOutHome()` kapselt `flushSync` + `signOutToHome` (eine API für Kopfzeile, Seitenleiste, Konto-Einstellungen); zentrale Pfadkonstanten in `src/routes.ts` (`HOME`, `ACCOUNTS_HOME`, `AUTH_START`) ersetzen verstreute Literale. Kein Verhaltenswechsel (4.2, AC-TAG-67) |
| 1.17    | 2026-12-18 | **Abmelden auf der Startseite statt `flushSync`:** `flushSync` kann Router-Transitions (React Router 7) nicht flushen. Neuer Ablauf: Klick setzt `SIGN_OUT_STATE` und navigiert nach `/`; `SignOutOnHome` ruft dort `signOut()` im Layout-Effekt auf. Damit ist `/` garantiert zuerst gerendert, die Kopfzeile zeigt sofort „Anmelden", die Guard-Route bleibt außen vor. `useSignOutHome`/`signOutToHome` entfallen (4.2, AC-TAG-67) |
| 1.18    | 2026-12-18 | **Verwaltungs-Layout entkoppelt:** Seitenleiste (volle Höhe, `--admin-sidebar-w`) und Arbeitsfläche (sticky Kopfzeile `--admin-topbar-h`, scrollender Inhalt) sind **Flächen statt Karten**; `.admin-page` bringt keinen Rahmen und kein Padding mehr mit. `AppShell`/`AdminPage` nehmen optional eine rechte Spalte (`aside`, `asideLabel`) auf, ab 1280 px neben dem Inhalt. Mobil bleibt die Seitenleiste ein Drawer (4.1, 4.2) |
| 1.19    | 2026-12-18 | **Kopfzeile mit Marke, mobiles Menü von rechts:** Die Kopfzeile liegt wieder über die volle Breite (Marke `myQR24` + Titel); Konto/`Abmelden` nur noch im Konto-Bereich der Seitenleiste. Auf dem Gerät ist das Menü standardmäßig ausgeblendet und öffnet per Burger **rechts** als scrollbares Panel **von rechts** (X, Schleier, `Esc`, Wisch nach rechts). Die Notiz `doc/refinements/app-design.md` ist damit umgesetzt und entfernt (4.1, 4.2) |
| 1.20    | 2026-12-21 | **Diagnose für den PWA-Compositor-Effekt:** Build-Stempel (JS + CSS) und Monitoring (Boot/Shell, Heap, Long Tasks) im Verwaltungs-Footer. Die temporäre Overlay-Testseite `/overlay-test.html` ist nach der Ursachenfindung (modaler Dialog, 1.21) wieder entfernt; das Monitoring bleibt (4.1). **Vor Production entfernen** (O-7 im Umsetzungsplan); der Deploy prüft das automatisch |
| 1.21    | 2026-12-21 | **Mobiles Menü als modaler Dialog:** Das fixierte `div`-Menü blieb im WebAPK im Hit-Test hinter der Seite; der statische `showModal()`-Test (D) war stabil. `AppShell` rendert mobil ein natives `<dialog class="admin-drawer">` (Top Layer, Seite inert) und öffnet es mit `showModal()`; X, `Esc`, Schleier und Wisch schließen, der Fokus kehrt zum Burger zurück. Desktop behält die sticky Seitenleiste; der 1-px-Scroll- und der Hit-Test-Refresh-Ansatz entfallen (4.1) |
| 1.22    | 2026-12-28 | **Seitenleiste und Einstieg umbenannt:** Gruppen `Tags verwalten` und `Sammlungen & Scans`, Eintrag `+ TAG hinzufügen`; Seite und Wizard-Eyebrow heißen `TAG hinzufügen`, der abschließende Knopf bleibt `TAG erstellen`. `TagsView` behält eine (visuell versteckte) `<h1>`; Konvention „Gruppenlabel ≠ Eintragslabel“ in 4.1, Routen/AC-TAG-01/51 nachgezogen (4.1, 5, 6) |



---

## Anhang A – Vorlagen (Screenshots)

| Datei                                                                                       | Inhalt                                                                     | Verwendung                              |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| [`assets/Screenshot 2026-12-11 215459.png`](<assets/Screenshot%202026-12-11%20215459.png>) | Übersicht mit Seitenleiste („Deine Events")                              | 4.1, 5                                  |
| [`assets/Screenshot 2026-12-11 215919.png`](<assets/Screenshot%202026-12-11%20215919.png>) | Detailseite mit Kennzahl, Metriken, Collage, Checkliste, „Album-Speicher" | 7.3–7.7 (hier: **TAG-Speicher**) |
| [`assets/Screenshot 2026-12-12 012259.png`](<assets/Screenshot%202026-12-12%20012259.png>) | Schritt 1: Art wählen (Kartenraster)                                      | 6.2                                     |
| [`assets/Screenshot 2026-12-12 011027.png`](<assets/Screenshot%202026-12-12%20011027.png>) | Schritt 3: Tarif wählen (Karten mit Auswahl)                              | 6.4                                     |
| [`assets/Screenshot 2026-12-12 011040.png`](<assets/Screenshot%202026-12-12%20011040.png>) | Schritt 3: Free ausgewählt (Zustandswechsel der Karte)                    | 6.4                                     |
| [`assets/Screenshot 2026-12-12 011050.png`](<assets/Screenshot%202026-12-12%20011050.png>) | Schritt 4: Prüfen und erstellen                                           | 6.5                                     |
| [`assets/Screenshot 2026-12-12 011235.png`](<assets/Screenshot%202026-12-12%20011235.png>) | Ergebnis: QR, Tarif, `Bezahlen … & live gehen`                          | 6.5, 9.2                                |
| [`assets/Screenshot 2026-12-12 010817.png`](<assets/Screenshot%202026-12-12%20010817.png>) | Tarifseite mit Preisleiter und Feature-Matrix                              | 8.2                                     |

## Anhang B – Übernahme aus Kapitel 12 (Zuordnung)

| Kapitel 12 (Startseite)                   | Hier                                                   |
| ----------------------------------------- | ------------------------------------------------------ |
| 12.1 Meine Tags                           | 5 (ergänzt: `draft`, Cache-Hinweis)                 |
| 12.2 Neuer TAG                            | 6 (vier Schritte, Art-Felder, Tarif, Prüfen, Entwurf) |
| 12.3 TAG-Detail                           | 7.1, 7.2                                               |
| 12.4–12.7 Übersichten je Preset         | 7.4–7.7                                               |
| 12.8 Editor                               | 7.8                                                    |
| 12.9 Schutz und Freigabe                  | 7.8                                                    |
| 12.10 Besitz und Übergabe                | 7.8                                                    |
| 12.11 Ansichten für Besucher             | **nicht hier** – Rendering (siehe 1.1)          |
| 12.12 Tarif, Erweiterungen, Verlängerung | 8, 9, 10                                               |
| 12.13 Benachrichtigungen                  | 10.4                                                   |

## Anhang C – Nicht Teil dieser Spezifikation

- Öffentliches Rendering (`/tag/{tagId}`, Blöcke, Galerie, Dokumente, PIN, Freigaben, Gästebuch,
  Live-Wand, Lost-&-Found-Meldung).
- Konto, Passwort, Regionenverwaltung (account-app).
- Preisleiter-Optik der Startseite als Design (hier nur Daten- und Markup-Vertrag).
- Zahlungsanbieter, Steuern, Rechnungsstellung (Umsetzungsplan Kapitel 12, späterer Anbieter).
