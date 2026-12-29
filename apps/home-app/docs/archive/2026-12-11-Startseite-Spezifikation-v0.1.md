# Archiv: Startseite-Spezifikation v0.1

> **Archiviert am 2026-12-11.** Vorgängerversion der Startseiten-Spezifikation von myQR24 (Basis: Entwurf aus zwei Screenshots, Kapitel 0.1 nennt die Einschränkung). **Nicht mehr maßgeblich.** Gültig ist [`../Plattform-Spezifikation.md`](../Plattform-Spezifikation.md) in Version 1.0.

---

# Spezifikation: myQR24 Startseite (home-app)

**Version:** 0.1 – erster Wurf
**Stand:** 2026-12-11
**Status:** Entwurf zur Abstimmung (nicht freigegeben)
**Geltungsbereich:** Startseite von `www.myqr24.com` **bis einschließlich Anmelden und Registrieren**
**Vorbild:** Struktur und Gestaltung von `gathamo.com/de` (Referenzanalyse, Kapitel 2)
**Technische Basis:** `apps/platform-home` (Cloudflare Worker, serverseitig gerendertes HTML)

---

## 0. Dokumentstatus, Quellenlage und Kennzeichnung

### 0.1 Quellenlage (wichtig)

Die Referenzseite **war während der Erstellung dieses Dokuments nicht abrufbar**:

| Prüfung | Ergebnis am 2026-12-11, ca. 16:05–16:20 UTC |
| --- | --- |
| `curl https://gathamo.com/de` (lokal) | `curl: (6) Could not resolve host: gathamo.com` |
| Fetch `https://gathamo.com/de` | `fetch failed` |
| Fetch `https://www.gathamo.com/de` | `fetch failed` |
| CORS-Proxy `api.codetabs.com` → `gathamo.com/de` | `HTTP 521` (Cloudflare: Origin nicht erreichbar) |
| CORS-Proxy `api.allorigins.win` → `gathamo.com/de` | `HTTP 522` (Cloudflare: Verbindungs-Timeout) |
| Wayback Machine (`archive.org/wayback/available`) | `archived_snapshots: {}` – kein Snapshot |
| DuckDuckGo-HTML-Suche | Bot-Challenge, keine Snippets |

Die Unterseiten konnten daher **nicht im Wortlaut gelesen** werden. Grundlage sind ausschließlich:

1. **Screenshot 1** – `gathamo.com/de`, oberer Bildschirm (`apps/home-app/assets/screenshots/Screenshot 2026-12-11 164447.png`)
2. **Screenshot 2** – `app.gathamo.com/login` (`apps/home-app/assets/screenshots/Screenshot 2026-12-11 164409.png`)

### 0.2 Kennzeichnung des Belegniveaus

| Kürzel | Bedeutung |
| --- | --- |
| **[S]** | durch Screenshot belegt (Navigation, Hero, Login-Maske) |
| **[R]** | durch dieses Repository belegt (Domainregeln, Account-API, TAG-Features, Produktklassen) |
| **[A]** | Annahme / Entwurfsvorschlag – **vor Umsetzung zu bestätigen** |

### 0.3 Nachzulesen, sobald Gathamo wieder erreichbar ist

Offen und in Kapitel 14 als Aufgabe geführt: `/de/wie-es-funktioniert`, `/de/preise`, `/de/ueber-uns`, `/de/fuer-unternehmen`, `/de/blog`, `/de/gratis-tools`, die Footer-Linkliste, die im Sprachumschalter angebotenen Sprachen sowie Aufbau von Preisen, Blog und Tools.

---

## 1. Ziel und Geltungsbereich

### 1.1 Zweck der home-app

Die **home-app** ist der öffentliche Einstieg in myQR24. Sie erklärt das Produkt, führt zur Registrierung oder Anmeldung und übergibt den Nutzer anschließend an die **tag-app** (TAG-Verwaltung, TAG-Ansicht, Vault, Features).

```text
www.myqr24.com   (home-app)      Marketing, Erklärung, Einstieg
      |  Anmelden / Registrieren
      v
account-app      (account.myqr24.com)      Identität, Session, Einmal-Code
      |  Code-Tausch (Muster B)
      v
app.myqr24.com   (tag-app)      TAGs anlegen, verwalten, ansehen
```

### 1.2 Abgrenzung der drei Apps

| App | Verantwortung | Autorität | In dieser Fassung |
| --- | --- | --- | --- |
| **home-app** (neu) | Zielgruppe, Positionierung, Menü- und Rechtstexte, Einstieg in Login/Registrierung | keine Fachautorität, rein öffentlich, keine eigene Session | **vollständig spezifiziert bis Login/Registrierung** |
| **account-app** (bestehend) | Registrierung, E-Mail-Verifikation, Login, Session | Identitätsautorität | wird nur als Ziel konsumiert (Kapitel 7.4) |
| **tag-app** (bestehend) | TAG anlegen/verwalten/ansehen, Vault, Features | keine Routing- oder Besitzautorität | nur als Nach-Login-Ziel referenziert |

Regel **[R]**: Die home-app ist **kein** zweiter Fachspeicher. Sie führt kein eigenes Konto, keine eigene Nutzerverwaltung und keine eigene Session. Sie stellt nur die Formulare bereit, die technisch gegen die Account-API v1 sprechen.

### 1.3 Heutige Trennung, spätere Verschmelzung

Die Trennung ist **temporär**; die Entscheidung ist als D-1 dokumentiert (Kapitel 14).

- **Heute:** getrennte Deployments (`myqr24-home` und `myqr24-tag-app`), getrennte Verantwortlichkeiten und Freigabezyklen.
- **Bedingung für eine Verschmelzung:** identische Design-Tokens, identische Routing- und Sprachkonventionen, gemeinsame Komponentenbibliothek, keine widersprüchlichen CSP- und Caching-Regeln.
- **Vorbereitung in diesem Dokument:** Abschnitt 9.5 legt fest, dass alle Startseiten-Sektionen als **eigenständige, framework-freie Komponenten** mit isoliertem CSS aufgebaut werden, damit sie später ohne Neuschreiben in die tag-app (React 19 + Vite) übernommen werden können.

### 1.4 In Scope dieser Fassung

1. Informationsarchitektur und URL-Map der öffentlichen Website (Kapitel 3)
2. Design-System, Tonalität, Sprachregeln (Kapitel 4)
3. Vollständiger Sektionsaufbau der Startseite inklusive Copy (Kapitel 5)
4. Kurz-Spezifikation der Menüpunkte als Zielseiten (Kapitel 6)
5. Login- und Registrierungs-Screens inklusive Zustände, Fehler und API-Anbindung (Kapitel 7)
6. Sprachumschaltung (Kapitel 8)
7. Technische Umsetzung der home-app auf Basis von `platform-home` (Kapitel 9)
8. SEO, Recht, Akzeptanzkriterien, optionale Punkte, offene Fragen (Kapitel 10–15)

### 1.5 Out of Scope dieser Fassung

- Ausführliche Spezifikation der Unterseiten-Inhalte (Preise, Blog, Gratis-Tools, Für Unternehmen, Über uns) – nur Ziel, Umfang und Navigationsbezug
- Preis- und Tarifmodell (Produktentscheidung, nicht Website-Entscheidung)
- Zahlungsabwicklung, Warenkorb, TAG-Bestellung
- Passwort-Reset, MFA, Social Login (in Account-API v1 nicht enthalten, Kapitel 13)
- Inhalte der tag-app nach dem Login
- Betriebs- und Deployment-Skripte (folgen im Umsetzungsplan)

---

## 2. Referenzanalyse Gathamo

### 2.1 Obere Navigation **[S]**

```text
Gathmo   Wie es funktioniert   Preise   Über uns   Für Unternehmen   Blog   Gratis-Tools
                                              [ Globus ] Deutsch v      Anmelden   [Registrieren]
```

- Der Sprachumschalter sitzt **rechts vor** `Anmelden` und zeigt Globus-Symbol, Sprachlabel und Chevron.
- `Anmelden` ist ein **unauffälliger Textlink**, `Registrieren` ein **gefüllter, dunkler, abgerundeter Button**.
- Horizontale Navigation ohne Trenner, gleichmäßige Abstände; das Logo ist eine **Wortmarke** (typografisch), kein Bild mit Claim.

### 2.2 Startseiten-Hero **[S]**

- Ein **großer, dünn umrandeter Rahmen** umschließt den gesamten Hero-Bereich („Bühne im Rahmen“), Innenabstand großzügig.
- Links: dreizeilige Display-Headline in Serifenschrift mit **kursivem Schluss** („Jeder Gast. Jede Erinnerung. *Ein Album.*“).
- Darunter ein **fett gesetzter Absatz** (2–3 Zeilen), der das Produkt in einem Satz erklärt.
- Darunter **primärer CTA** als schwarze Pille mit Pfeil-Icon („Kostenloses Event erstellen →“) und **sekundärer CTA** als unterstrichener Textlink („So funktioniert es“).
- Unter den CTAs eine Reihe **Häkchen-Mikrotexte** („Kostenlos starten · Keine Kreditkarte nötig · In 2 Minuten bereit“).
- Rechts ein **überlappendes Kartenmotiv**: leicht gedrehtes Foto hinten, weiße, dünn umrandete Karte vorn. Die Karte ist eine **echte, funktionierende Einladung** – Eyebrow in gesperrten Versalien („DIE HOCHZEIT VON“), Serifennamen, kursiver Nutzenhinweis, echter QR-Code, Scan-Anleitung in Versalien („MIT DER HANDYKAMERA SCANNEN“), Trennlinie, Fußzeile in Versalien („Keine App · Keine Anmeldung · Tisch 5“).
- Unter der Karte eine **kursive, handschriftlich anmutende Bildunterschrift** in Akzentfarbe („Diese Karte funktioniert. Scannen Sie sie mit dem Handy …“).
- Unten rechts ein **schwebender WhatsApp-Button** (dunkle Pille, Icon, Label „WhatsApp“).
- Farbwelt: warmes Creme als Fläche, Schwarz für Text und CTA, ein gedeckter Grünton als Akzent; viel Weißraum, keine Verläufe, flache Optik.

### 2.3 Login-Maske **[S]**

- **Zweigeteiltes Vollbild-Layout.**
- Links (ca. 50 %): dunkles, warmes **Stimmungsfoto**, oben links Logo (Icon-Kachel + Wortmarke), unten links eine große Serifenzeile mit kursivem Schlüsselwort („Eine Nachricht von *alle* wer dabei war – in einem Album, das dir für immer bleibt.“), darunter zwei Zeilen Fließtext, ganz unten `© 2026 Gathmo`.
- Rechts: heller Grund mit dezenten **botanischen Illustrationen** in den Ecken; Inhalt vertikal zentriert, **schmal** (ca. 400–440 px):
  1. Eyebrow in gesperrten Versalien („WILLKOMMEN ZURÜCK“)
  2. Serifen-Headline („Bei Gathmo anmelden“)
  3. Eine Zeile Fließtext („Mach genau dort weiter, wo du aufgehört hast.“)
  4. **Weiter mit Google** (weißer Button mit Google-Logo, volle Breite)
  5. Trennlinie mit zentriertem Text („oder mit E-Mail“)
  6. Label + Feld **E-Mail-Adresse** (Feld mit hellblauem Füllzustand)
  7. Label **Passwort** + rechtsbündiger Link **Passwort vergessen?** + Passwortfeld
  8. **Anmelden** als volle schwarze Pille
  9. **Stattdessen Anmeldelink per E-Mail** (zentrierter, unterstrichener Textlink)
  10. Fußnote „Geschützt durch verschlüsselte Anmeldung. Datenschutzerklärung.“
  11. „Kein Konto? **Registrieren**“

### 2.4 Was übernommen wird

| Muster | Übernahme für myQR24 |
| --- | --- |
| Klare Hauptnavigation + Sprachumschalter + Anmelden/Registrieren **[S]** | ja, 1:1 in der Struktur |
| Hero im umrandeten Rahmen, Serif-Headline mit kursivem Schluss **[S]** | ja |
| Primär-CTA als dunkle Pille, Sekundär-CTA als Textlink **[S]** | ja |
| Häkchen-Mikrotextzeile unter den CTAs **[S]** | ja, mit myQR24-Aussagen |
| **Echter, funktionierender Scan-Beweis im Hero** **[S]** | **ja – zentrales Element** (Beispiel-TAG, der wirklich öffnet) |
| Zweigeteilte Login-Maske mit Stimmungsbild **[S]** | ja, mit myQR24-Motiv |
| Google-Button und Anmeldelink per E-Mail **[S]** | **nicht** im MVP → Kapitel 13 |
| Schwebender WhatsApp-Button **[S]** | **nicht** im MVP → Kapitel 13 |
| Zarte botanische Illustrationen **[S]** | myQR24-Variante: dezente QR-/Rastergrafik (Kapitel 4.6) |

### 2.5 Was bewusst nicht übernommen wird

| Muster Gathamo | Grund der Abweichung |
| --- | --- |
| Hochzeits- und Event-Bildsprache | myQR24 adressiert Gegenstände, Orte und Erlebnisse, nicht nur Events **[R]** |
| Durchgehend sehr große „editoriale“ Serifentexte | myQR24 braucht ein technisches, vertrauenswürdiges Profil (Sicherheit, Datenschutz) |
| „Keine Anmeldung“ als Kernversprechen | bei myQR24 gilt „beim **Scan** keine Anmeldung“ – zum Verwalten ist ein Konto nötig **[R]** |
| Gemischte Anrede („Mach …“ vs. „Scannen Sie …“) | myQR24 nutzt durchgängig **du** (Kapitel 4.5) |

### 2.6 Begriffsübersetzung Gathamo → myQR24

| Gathamo | myQR24 | Anmerkung |
| --- | --- | --- |
| Event | **TAG** | physischer QR-/NFC-Träger plus seine digitale Seite |
| Event erstellen | **TAG erstellen / TAG anlegen** | |
| Gäste | **Besucher / Scanner** | Personen, die den TAG scannen |
| Album | **TAG-Vault** | `tag-vault` **[R]** |
| Fotos, Videos, Sprachnachrichten | **Inhalte** (Blöcke, Medien, Links) | `PublicContentBlock` **[R]** |
| Eventfunktionen | **TAG-Eigenschaften / Features** | Feature-Begriff des Edge-Routers **[R]** |
| Eventseite | **Öffentliche TAG-Seite** | `/tag/{tagId}` **[R]** |
| Gratis-Tools | **Gratis-Tools** (QR-Generator, TAG-Vorschau) | Kapitel 6.7 |

---

## 3. Informationsarchitektur und URL-Map

### 3.1 Sprachmodell

- **Deutsch ist die Ausgangssprache**; in v1 existiert ausschließlich `de`.
- Sprachpräfix im Pfad, wie in der Referenz **[S/A]**:

```text
https://www.myqr24.com/          -> 302 auf /de/      (Sprachwurzel)
https://www.myqr24.com/de/       -> Startseite
https://www.myqr24.com/de/preise -> Unterseite
https://www.myqr24.com/en/       -> vorbereitet, in v1 nicht öffentlich (Kapitel 13)
```

Regeln:

1. Genau **eine** Sprache hat je Pfad `200`; alle anderen Präfixe liefern `404` (kein stiller Fallback).
2. `<html lang>` folgt dem Präfix (`de` / `en`).
3. Jede Seite trägt `<link rel="canonical">` auf sich selbst und `hreflang`-Alternates für alle **aktiven** Sprachen plus `x-default` auf `/de/…`.
4. Die Sprache wird **nicht** über Cookie, `Accept-Language` oder Geo umgeschaltet (kein `Vary`, kein Cache-Split). Der Umschalter ist die einzige Steuerung.
5. Die Sprachwahl wird clientseitig in `localStorage` (`myqr24.lang`) nur zur Vorbelegung gemerkt; sie erzwingt keine Weiterleitung.

**Entscheidung D-2 (offen):** `www.myqr24.com/` liefert direkt die deutsche Startseite (kein Redirect, bessere Core Web Vitals) **oder** leitet wie Gathamo auf `/de/` um. Empfehlung: Redirect beibehalten – eine kanonische Variante, konsistent mit späteren Sprachen.

### 3.2 URL-Map der öffentlichen Website

| # | Pfad | Seite | v1 | Quelle |
| --- | --- | --- | --- | --- |
| 1 | `/` | Sprachweiche → `/de/` | ja | **[A]** |
| 2 | `/de/` | **Startseite** (Kapitel 5) | ja | **[S]** |
| 3 | `/de/wie-es-funktioniert` | Ablauf in vier Schritten, Beispielscan | ja (Kurzfassung) | **[S/A]** |
| 4 | `/de/preise` | Pakete und Konditionen | ja (Struktur, Inhalte offen) | **[S/A]** |
| 5 | `/de/ueber-uns` | Herkunft, Haltung, Kontakt | ja (Kurzfassung) | **[S/A]** |
| 6 | `/de/fuer-unternehmen` | Organisationen, Serien-TAGs, Partner | ja (Kurzfassung) | **[S/A]** |
| 7 | `/de/blog` (+ `/de/blog/{slug}`) | Beiträge | nein (v1.1) | **[S/A]** |
| 8 | `/de/gratis-tools` | QR-Generator, Scan-Vorschau | nein (v1.2) | **[S/A]** |
| 9 | `/de/anmelden` | 302 zum Login der account-app | ja | **[A]** |
| 10 | `/de/registrieren` | 302 zur Registrierung der account-app | ja | **[A]** |
| 11 | `/de/impressum` | Impressum | ja (Pflicht) | **[A]** |
| 12 | `/de/datenschutz` | Datenschutzerklaerung | ja (Pflicht) | **[A]** |
| 13 | `/de/agb` | AGB | ja (Pflicht) | **[A]** |
| 14 | `/de/kontakt` | Kontakt (Formular oder Mailto) | optional | **[A]** |
| 15 | `/robots.txt`, `/sitemap.xml` | technisch | ja | **[A]** |
| 16 | `/healthz` | Betriebsprüfung, JSON, `no-store` | ja | **[R]** (Muster `apps/tag-app/workers/app-edge.ts`) |

### 3.3 Anmelde- und Registrierungsziele

Die Authentifizierungsseiten liegen **nicht** in der home-app, sondern bleiben in der **account-app** **[R]**:

| Aktion in der home-app | Ziel |
| --- | --- |
| „Anmelden“ (Header, Hero, Footer) | `{ACCOUNT_BASE_URL}/login?redirect_uri={APP_BASE_URL}/auth/callback&state=<nonce>` |
| „Registrieren“ / „TAG kostenlos erstellen“ | `{ACCOUNT_BASE_URL}/register?redirect_uri={APP_BASE_URL}/auth/callback&state=<nonce>` |
| Nach Login | `app.myqr24.com/auth/callback?code=…&state=…`, die tag-app tauscht den Code (`POST /api/v1/token`) |

- Staging-Pendants: `account-staging.myqr24.com`, `app-staging.myqr24.com` **[R]**.
- Die Basis-URLs sind **Konfiguration** (`ACCOUNT_BASE_URL`, `APP_BASE_URL`), nicht hart im Template **[R]**.
- `redirect_uri` muss in `APP_REDIRECT_URIS` der Account-App exakt allowlisted sein, sonst `invalid_redirect_uri` **[R]**.
- Die home-app setzt **kein** Session-Cookie und liest **keine** Session; sie ist öffentlich und cachebar **[A]**.

### 3.4 Hauptnavigation (Desktop) **[S/A]**

```text
[Logo myQR24]  Wie es funktioniert  Preise  Über uns  Für Unternehmen
                                     [ Globus Deutsch v ]   Anmelden   ( Registrieren )
```

- Reihenfolge und Umfang folgen der Referenz **[S]**.
- `Blog` und `Gratis-Tools` erscheinen erst mit der jeweiligen Seite; in v1 entfallen sie vollständig (kein „bald verfügbar“) **[A]**.
- Sticky-Header mit Creme-/Weißhintergrund und 1 px Unterkante; Höhe 72 px Desktop, 60 px Mobil.
- Mobil: Logo + Sprachumschalter + Burger. Das Panel enthält die Menüpunkte als Liste, darunter `Anmelden` (Textlink) und `Registrieren` (Pille, volle Breite).
- `aria-current="page"` für den aktiven Punkt; Fokusreihenfolge = DOM-Reihenfolge; `Escape` schließt das Panel; Burger mit `aria-expanded`.

### 3.5 Footer-Navigation **[A]**

| Spalte | Links |
| --- | --- |
| Produkt | Wie es funktioniert · Preise · TAG-Typen · Gratis-Tools (ab v1.2) |
| Für wen | Für Unternehmen · Öffentliche Orte (POI) · Organisationen |
| Unternehmen | Über uns · Blog (ab v1.1) · Kontakt |
| Rechtliches | Impressum · Datenschutz · AGB |
| Konto | Anmelden · Registrieren |

- Fußzeile unten: `© 2026 myQR24`, ein Positionierungssatz, Sprachumschalter (Duplikat).
- Keine Social-Media-Icons in v1 (keine belegte Notwendigkeit) **[A]**.

---

## 4. Design-System, Tonalität und Sprachregeln

### 4.1 Marken- und Farbtokens

Basis sind die bereits im Repository verwendeten Werte **[R]** (`apps/tag-app/src/styles.css`, `apps/tag-app/src/rendering/theme.ts`, `apps/platform-home/src/index.ts`):

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-green-900` | `#12372a` | Wortmarke, Headlines, Ticker, Links |
| `--mq-green-700` | `#24543e` | Akzentflächen (Sekundärbutton, Icons) |
| `--mq-green-600` | `#087a69` | Akzent (Badges, „Brand“-Eyebrow, wie in `platform-home`) |
| `--mq-bg` | `#eef1eb` | Seitenhintergrund (kühles Off-White) |
| `--mq-bg-warm` | `#f7f3ec` | Alternative warme Creme-Fläche für den Startseiten-Rahmen **[A]** |
| `--mq-surface` | `#ffffff` | Karten, Formularfelder, Login-Rechtsseite |
| `--mq-text` | `#18221d` | Fließtext |
| `--mq-muted` | `#59675f` | Sekundärtext, Bildunterschriften |
| `--mq-border` | `#dbe1da` | 1-px-Rahmen (Hero-Rahmen, Karten) |
| `--mq-gold` | `rgba(245, 200, 91, 0.18)` | dezenter Wärmeakzent (bereits in `styles.css` als Radialverlauf) |
| `--mq-cta` | `#000000` | Primärbutton (dunkle Pille, wie Referenz **[S]**) |
| `--mq-focus` | `#0b6bcb` | Fokusring, `outline-offset: 2px` |

Regel: **Keine neuen Farben ohne Token.** Ein Farbwert darf nur in `tokens.css` stehen.

### 4.2 Typografie

| Rolle | Schrift | Größe Desktop / Mobil | Besonderheit |
| --- | --- | --- | --- |
| Display (Hero, Login-Headline) | **Serifenschrift** analog Referenz **[S]**, z. B. `Fraunces` oder `Playfair Display` (SIL OFL) **[A]** | 64–76 px / 36–40 px, `line-height 1.05` | letzte Zeile eines Satzes **kursiv** |
| Abschnitts-Headline | dieselbe Serifenschrift | 36–44 px / 28–30 px | |
| Fließtext | `Inter` (bereits im Repo **[R]**), Fallback `system-ui` | 16–18 px / 16 px | `line-height 1.6`, max. 68 Zeichen |
| UI/Bedienelemente | `Inter` | 14–16 px, `font-weight 600` | |
| Eyebrow/Label | `Inter` | 12–13 px | `letter-spacing .12em`, `text-transform: uppercase` |

- Schriften **self-hosted** aus dem eigenen Origin (`/assets/fonts`), `font-display: swap`, `preload` nur für die Display-Schrift (eine Datei, `woff2`). **Kein Google-Fonts-CDN** (Datenschutz, Kapitel 11).
- Fließtextfarbe immer `--mq-text`, Headlines `--mq-green-900`.

### 4.3 Komponenten

| Komponente | Regeln |
| --- | --- |
| `.btn-primary` | schwarze Pille (`border-radius 999px`), weiße Schrift, Höhe 52 px, Innenabstand 28 px, Pfeil-Icon rechts optional; Hover: `#1a1a1a`; `:focus-visible` Ring |
| `.btn-secondary` | Textlink, `text-decoration: underline`, `text-underline-offset: 4px`, Farbe `--mq-green-900` |
| `.frame` | 1 px `--mq-border`, `border-radius 4px` (Referenz wirkt fast eckig), Innenabstand 56 px / 24 px; **nur** im Hero verwendet **[S]** |
| `.card` | weiß, 1 px Rahmen, `border-radius 16px`, kein Schatten außer `0 4px 18px rgb(23 33 43 / 6%)` (bestehendes Muster **[R]**) |
| `.feature-card` | Icon 32 px, Titel `h3`, Text max. 15 Zeilen, ganzer Block klickbar wenn verlinkt |
| `.checkline` | Reihe aus `✓ Text`, 14 px, `--mq-muted`, Abstand 24 px; bricht auf Mobil in zwei Zeilen |
| `.lang-switch` | Button mit Globus-Icon + Label + Chevron; Menü als `<details>`/`role=menu`, `de`/`en` als Links |
| `.accordion` | `<details>/<summary>`, Frage 600, Antwort 16 px, Trennlinie 1 px |
| `.tag-proof` | Hero-Karte mit QR (siehe 5.3) |
| `.note` | kursive Bildunterschrift, Serifenschrift, `--mq-green-700` |

### 4.4 Bildsprache

- **Echte Fotos** statt Stockpathos: Gegenstände mit TAG (Koffer, Fahrrad, Schlüsselbund), Orte (Gipfelkreuz, Museumssaal), Hände mit Handy beim Scan.
- Bildformate: `avif` + `webp` + `jpg`-Fallback über `<picture>`, `width`/`height` gesetzt (kein Layoutsprung), `loading="lazy"` außer Hero.
- Keine Text-im-Bild-Inhalte; alle Aussagen stehen im HTML.
- Alt-Texte sind Pflicht und beschreiben den Nutzen, nicht das Bild.

### 4.5 Tonalität und Sprachregeln

1. **Anrede: durchgängig „du“** (Abweichung zur Referenz, die zwischen „du“ und „Sie“ wechselt) **[A]**.
2. **Kurz, konkret, ohne Superlative.** Keine „revolutionär“, „einzigartig“, „100 % sicher“.
3. Jede Aussage muss durch die Architektur oder Domainregeln gedeckt sein **[R]**; keine Versprechen zu Reichweite, Garantien oder Verschlüsselung, die nicht belegt sind.
4. Sicherheits- und Datenschutzaussagen immer mit Bezug: „Inhalte liegen in der EU-Region“ ist **nur** zulässig, wenn die D1-Region der Umgebung tatsächlich `eu` ist – sonst neutral formulieren („deine Inhalte bleiben unter deiner Kontrolle“) **[R]**.
5. Keine Anglizismen, wo ein deutsches Wort existiert: „TAG“ bleibt (Produktbegriff), „Vault“ nur mit Erklärung bei erster Nennung („TAG-Vault (deine Inhalte am TAG)“).
6. Zahlen als Ziffern, Währungen als `5,00 €`, Zeitangaben als „2 Minuten“.
7. Satzzeichen sparsam: Gedankenstrich `–`, kein Ausrufezeichen außer in Zitaten.

### 4.6 Grafisches Leitmotiv (Ersatz der botanischen Referenz-Illustrationen)

- Dezente, 1 px starke **Raster-/QR-Anmutung**: angedeutete Pixelblöcke in `--mq-border`, ausschließlich in Rahmenecken und in der Login-Rechtsseite **[A]**.
- Als Inline-SVG (kein zusätzliches Asset), `aria-hidden="true"`, `pointer-events: none`.
- Nie hinter Fließtext legen (Kontrast), nur in freien Ecken.

### 4.7 Responsive und Barrierefreiheit

- Breakpoints: `<= 640 px` (Mobil), `641–1024 px` (Tablet), `> 1024 px` (Desktop). Layout bricht **ohne** JavaScript.
- Touch-Ziele min. 44 × 44 px, Abstand min. 8 px.
- Kontrast mind. 4.5:1 für Text, 3:1 für große Schrift; `prefers-reduced-motion` deaktiviert Bewegung (Karten-Tilt, FAQ-Animation).
- `<header>`, `<nav>`, `<main>`, `<section aria-labelledby>`, `<footer>`; genau ein `<h1>` pro Seite; Sprunglink „Zum Inhalt springen“ als erstes fokussierbares Element.
- Formulare: jedes Feld mit `<label for>`, Fehler über `aria-describedby` + `aria-invalid`, Fehlermeldung zusätzlich als Text (nicht nur Farbe).

---

## 5. Aufbau der Startseite (`/de/`)

Sektionsfolge. Reihenfolge und Nummern sind normativ; jede Sektion ist eine eigenständige Komponente (Kapitel 9.5).

```text
S1  Header (sticky)
S2  Hero  (Rahmen, Headline, CTAs, Beweis-Karte, Fußnote)
S3  Vertrauensleiste (drei Aussagen)
S4  Wie es funktioniert (4 Schritte)
S5  TAG-Eigenschaften (Feature-Grid, 6 Karten)
S6  TAG-Typen / Produktklassen
S7  Anwendungsfälle (3 Beispiele)
S8  Sicherheit und Datenschutz
S9  Preis-Teaser
S10 Häufige Fragen (FAQ, 6 Einträge)
S11 Abschluss-CTA
S12 Footer
S13 (optional) WhatsApp-Schaltfläche  -> Kapitel 13
```

### S1 – Header

| Aspekt | Festlegung |
| --- | --- |
| Inhalt | Wortmarke `myQR24`, Navigationspunkte (3.4), Sprachumschalter, `Anmelden` (Textlink), `Registrieren` (Pille) |
| Verhalten | sticky ab 8 px Scroll mit Unterkante; bleibt bei 100 % sichtbar; kein Auto-Hide |
| Mobil | Logo + Sprachumschalter + Burger; Panel von oben, scrollbar, `Escape` schließt |
| A11y | `aria-label="Hauptnavigation"`, `aria-current="page"`, Skip-Link davor |
| Quelle | **[S]** |

### S2 – Hero

**Aufbau** (Desktop zweispaltig, 55 / 45):

```text
+-----------------------------------------------------------------------+
|  Jeder TAG.                                                           |
|  Jede Information.          [ leicht gedrehtes Foto ]                 |
|  Ein Scan.                  +-----------------------------+           |
|                             | DEIN TAG                    |           |
|  myQR24 verbindet QR- und   | Mein Reisekoffer            |           |
|  NFC-TAGs mit den Inhal-    | Was der TAG zeigen soll,    |           |
|  ten, die gerade gelten -   | bestimmst du.               |           |
|  ohne App beim Scan.        |      [ QR-CODE ]            |           |
|                             | MIT DER HANDYKAMERA SCANNEN |           |
|  ( TAG kostenlos erstellen )| Keine App · TAG 4f7k2m      |           |
|  So funktioniert's          +-----------------------------+           |
|                             Diese Karte funktioniert. Scanne sie ...  |
|  v Kostenlos starten  v Keine Kreditkarte  v In 2 Minuten bereit      |
+-----------------------------------------------------------------------+
```

**Copy (verbindlich für v1) [A]:**

| Element | Text |
| --- | --- |
| `h1` | `Jeder TAG. Jede Information. *Ein Scan.*` (letzte Zeile kursiv) |
| Lead-Absatz (fett) | `myQR24 verbindet QR- und NFC-TAGs mit den Inhalten, die gerade gelten. Du legst einmal fest, was der TAG zeigen soll – und änderst es jederzeit, ohne den TAG auszutauschen.` |
| Primär-CTA | `TAG kostenlos erstellen →` → `{ACCOUNT_BASE_URL}/register?redirect_uri=…` |
| Sekundär-CTA | `So funktioniert's` → `#wie-es-funktioniert` (Anker S4) |
| Häkchen-Zeile | `✓ Kostenlos starten` `✓ Keine Kreditkarte nötig` `✓ In 2 Minuten bereit` |
| Eyebrow der Beweis-Karte | `BEISPIEL-TAG` |
| Titel der Beweis-Karte | `Mein Reisekoffer` (Serifenschrift) |
| Nutzenhinweis (kursiv) | `Scanne den Code und sieh, was dieser TAG zeigt.` |
| Scan-Anleitung | `MIT DER HANDYKAMERA SCANNEN` |
| Fußzeile der Karte | `Keine App · Keine Anmeldung beim Scan · TAG 4f7k2m` |
| Bildunterschrift (kursiv) | `Diese Karte funktioniert. Scanne sie mit dem Handy – und eine echte Beispielseite öffnet sich.` |
| `alt` des Fotos | `Ein Koffer mit einem myQR24-TAG am Griff` |

**Beweis-Karte (verbindlich):**

- Der QR-Code kodiert eine **echte, funktionierende** Ziel-URL: `https://p.myqr24.com/t/{beispielTagId}` (Production) bzw. `https://s.myqr24.com/t/{beispielTagId}` (Staging). Der Scan muss zum Beispiel-TAG führen, **nicht** auf eine Attrappen-Seite **[S/A]**.
- Die `beispielTagId` wird als Konfiguration gepflegt (`EXAMPLE_TAG_ID`), nicht im HTML verdrahtet; fehlt sie, wird die Karte **ohne** QR-Code und ohne „funktioniert“-Behauptung gerendert (fail-closed, keine Falschaussage).
- QR-Größe: 200 × 200 px Desktop, 160 × 160 px Mobil; Kontrastmodul min. 4 px; Ruhezone min. 4 Module; als **SVG** ausgeliefert (kein Bitmap), `role="img"` mit `aria-label="QR-Code zum Beispiel-TAG"`.
- Rendered als Inline-SVG zur Build-Zeit, damit kein Client-JS nötig ist.

**Verhalten:** keine Animation außer einem 2-Grad-Tilt des Fotos (statisch, nicht animiert). Scrollt man, bleibt der Text stehen; die Karte ist nicht sticky.

**Quelle:** Struktur **[S]**, Texte **[A]**.

### S3 – Vertrauensleiste

Drei gleichrangige Aussagen, 1 px Trennlinien, ohne Icons:

| # | Aussage | Beleg |
| --- | --- | --- |
| 1 | `Ein Scan – keine App für Besucher.` | **[R]** (Scan führt zur Web-TAG-Seite) |
| 2 | `Inhalte jederzeit änderbar, ohne neuen TAG.` | **[R]** (`tag-vault`, Runtime-Revisionen) |
| 3 | `Zugriff optional geschützt (PIN oder geschlossene Seite).` | **[R]** (`accessMode: public / pin-required / closed`) |

Optional vierte Aussage nur mit Beleg: Betreiber-/POI-Prüfung **[R]** – dann aber als 4. Spalte und nicht als Werbeversprechen.

**Quelle:** **[A]** (die Referenz-Screenshot zeigt keine entsprechende Leiste im sichtbaren Bereich).

### S4 – Wie es funktioniert (`#wie-es-funktioniert`)

Vier Schritte, horizontal auf Desktop, vertikal mit Verbindungslinie auf Mobil. Jeder Schritt: Nummer `01`–`04`, Titel, ein Satz.

| # | Titel | Text | Beleg |
| --- | --- | --- | --- |
| 01 | `TAG anlegen` | `Erstelle ein Konto, lege einen TAG an und wähle, was er zeigen soll.` | **[R]** |
| 02 | `Inhalte hinterlegen` | `Fülle deinen TAG-Vault: Texte, Bilder, Links, Hinweise – so viel, wie du brauchst.` | **[R]** |
| 03 | `TAG anbringen` | `Klebe den QR-Code auf oder nutze einen physischen NFC-TAG. Der TAG bleibt gleich, der Inhalt nicht.` | **[R]** |
| 04 | `Scannen – fertig` | `Wer scannt, sieht die aktuelle Seite. Ohne App, ohne Konto. Auf Wunsch nur mit PIN.` | **[R]** |

Fußzeile der Sektion: Textlink `Alle Schritte im Detail` → `/de/wie-es-funktioniert`.

**Quelle:** **[A]** (die Referenz enthält einen Menüpunkt „Wie es funktioniert“, dessen Inhalt nicht gelesen werden konnte).

### S5 – TAG-Eigenschaften (Feature-Grid)

Sechs Karten, 3 × 2 auf Desktop, 1 × 6 auf Mobil. Jede Karte: Icon (24 px, `--mq-green-700`), Titel, zwei Sätze, optional Tag-Badge.

| # | Titel | Text | Badge | Beleg |
| --- | --- | --- | --- | --- |
| 1 | `TAG-Vault` | `Deine Inhalte am TAG: Texte, Bilder, Dokumente, Links – als klare Seite für alle, die scannen.` | `Basis` | **[R]** |
| 2 | `Lost & Found` | `Wer deinen Gegenstand findet, meldet sich über den TAG – ohne deine Telefonnummer zu sehen.` | `Gegenstände` | **[R]** |
| 3 | `Gästebuch` | `Besucher hinterlassen Grüße und Erinnerungen; du entscheidest, was sichtbar wird.` | `Orte` | **[R]** |
| 4 | `Check-in & Sammlungen` | `Besuche werden zu Sammlungen: Gipfel, Hütten, Museen – ein Fortschritt, der bleibt.` | `Orte` | **[R]** |
| 5 | `TAG-Chat` | `Direkter Austausch zwischen Finder und Besitzer, solange der TAG es erlaubt.` | `Gegenstände` | **[R]** |
| 6 | `Öffentliche Orte` | `Autorisierte POI-TAGs für Gipfel, Hütten und Museen – mit Betreiber und Moderation.` | `POI` | **[R]** |

Regeln:

- Kein Feature wird mit Details versprochen, die nicht spezifiziert sind (z. B. keine Garantie auf Chat-Verfügbarkeit). Die Karten nennen **Eigenschaften**, keine Preise.
- Jede Karte ist ein Link auf den passenden Erklärtext: v1 verlinkt auf `/de/wie-es-funktioniert#<feature>`, ab v1.1 auf eigene Feature-Seiten.
- Badges dürfen nicht wie Verfügbarkeitsstatus wirken; sie sind Zielgruppen-Marker.

**Begründung der Auswahl:** Statt „Events“ nennt die Startseite die TAG-Eigenschaften (Features). Die sechs Einträge entsprechen den im Repository spezifizierten TAG-Features **[R]** (`docs/20-Special-Specifications/*`, `docs/DOMAIN_RULES.md`).

### S6 – TAG-Typen (Produktklassen)

Kompakte Tabelle/Kartenreihe, die zeigt, dass myQR24 nicht nur ein Produkt ist. Werte aus der Produktklassen-Spezifikation **[R]**:

| Typ | Für wen | Kern | Laufzeit |
| --- | --- | --- | --- |
| `Demo-TAG` | Ausprobieren ohne Konto | minimale öffentliche Seite, kein Upload | 30 Tage |
| `Selbstprint-TAG` | private Nutzung mit Konto | öffentliche Seite, begrenztes Lost & Found | 6 Monate |
| `Standard-TAG` | Koffer, Schlüssel, Fahrrad, Haustier | Lost & Found, stabile Seite | bis 5 Jahre |
| `Premium-/Content-TAG` | umfangreiche Inhalte | größerer Vault, private Freigaben | tarifabhängig |
| `POI-/Community-TAG` | Gipfel, Hütten, Museen, Vereine | POI-Seite, optional Check-in und Gästebuch | 12 Monate |
| `Partner-/Serien-TAG` | Organisationen, Kampagnen | Bulk-Verwaltung, Rollen | vertraglich |

- **Keine Preise** in dieser Sektion; nur `Pakete und Preise ansehen` → `/de/preise` **[A]**.
- Laufzeiten sind Produktdefaults **[R]** und müssen aus der Konfiguration kommen, nicht aus dem Template.

### S7 – Anwendungsfälle

Drei Blöcke mit Bild links/rechts alternierend, je: Eyebrow, `h3`, zwei Sätze, ein Beispiellink auf den Beispiel-TAG.

| Block | Eyebrow | Titel | Text |
| --- | --- | --- | --- |
| 1 | `Für Gegenstände` | `Was du verlierst, findet zurück` | `Koffer, Schlüssel, Fahrrad oder Kamera: Der TAG trägt eine Seite mit Hinweisen und einem Fundmelder – ohne dass deine Nummer sichtbar wird.` |
| 2 | `Für Orte` | `Geschichten an dem Ort, an dem sie passieren` | `Gipfelkreuz, Berghütte, Museumssaal: Besucher lesen, hören und sehen, was den Ort besonders macht – und tragen sich ins Gästebuch ein.` |
| 3 | `Für Organisationen` | `Viele TAGs, eine Verwaltung` | `Vereine, Schulen, Tourismus und Betriebe verwalten Serien von TAGs mit klaren Rollen, Kontingenten und einem festen Ansprechpartner.` |

### S8 – Sicherheit und Datenschutz

Zweispaltig: links Text, rechts eine Liste mit Belegen. **Keine** Zertifizierungs- oder Garantieaussagen.

| Aussage | Beleg im Repo |
| --- | --- |
| `Der Scan-Pfad kennt keine persönlichen Daten.` | Edge Router arbeitet nur mit minimaler Routing-Projektion **[R]** |
| `Fehlerhafte Zustände liefern neutrale Antworten – kein Datenleck bei Konfigurationsfehlern.` | fail-closed-Regel **[R]** |
| `Du entscheidest, ob dein TAG öffentlich, PIN-geschützt oder geschlossen ist.` | `accessMode` **[R]** |
| `Keine Werbe-Tracker, keine Marketing-Cookies auf dieser Seite.` | Kapitel 11 **[A]** |
| `Konto und Anmeldung laufen getrennt von den TAG-Inhalten.` | eigene account-app **[R]** |

Abschlusslink: `Datenschutzerklärung` → `/de/datenschutz`.

### S9 – Preis-Teaser

Drei kompakte Paketkarten (Inhalte sind Platzhalter bis zum Preismodell, Kapitel 14 D-4):

| Karte | Titel | Preiszeile | Zwei Stichpunkte | CTA |
| --- | --- | --- | --- | --- |
| 1 | `Kostenlos starten` | `0 €` | `Demo-TAG zum Testen` · `Selbstprint mit Konto` | `Kostenlos starten` |
| 2 | `Standard-TAG` | `ab 5,00 € einmalig` **[A]** | `Lost & Found` · `bis 5 Jahre` | `Mehr erfahren` |
| 3 | `Für Organisationen` | `auf Anfrage` | `Serien-TAGs` · `Rollen und Kontingente` | `Kontakt aufnehmen` |

- Einordnung unter der Reihe: `Preise gelten für physische TAGs; die Nutzung der TAG-Seite ist im Paket enthalten.` (nur wenn fachlich bestätigt, sonst Satz streichen) **[A]**.
- Link `Alle Preise im Detail` → `/de/preise`.
- Empfohlenes Paket mit dezenter Markierung (`--mq-gold`-Hintergrund + Label `Empfohlen`), nicht mit „beliebt“-Behauptungen.

### S10 – Häufige Fragen (FAQ)

`<details>`-Akkordeon, 6 Einträge, ohne Client-JS. Reihenfolge = Erwartung der Zielgruppe.

| # | Frage | Antwortkern |
| --- | --- | --- |
| 1 | `Brauche ich eine App?` | `Nein. Wer scannt, öffnet eine normale Webseite. Zum Anlegen und Verwalten brauchst du nur ein Konto.` **[R]** |
| 2 | `Kann ich den Inhalt später ändern?` | `Ja. Der TAG bleibt derselbe, du änderst nur, was er zeigt.` **[R]** |
| 3 | `Kann ich einen TAG wieder löschen?` | `Ja. Danach liefert der TAG eine neutrale Meldung statt Inhalten.` **[A]** (Rückfrage: Lifecycle-Regeln) |
| 4 | `Sind meine Daten öffentlich?` | `Nur das, was du veröffentlichst. Du entscheidest zwischen öffentlich, PIN-geschützt und geschlossen.` **[R]** |
| 5 | `Funktioniert das mit jedem QR-Code?` | `Ein TAG braucht eine von myQR24 erzeugte TAG-ID. Fremde QR-Codes funktionieren nicht.` **[R]** |
| 6 | `Was passiert, wenn jemand meinen Gegenstand findet?` | `Ein Scan zeigt deine Freigabetexte und optional einen Fundmelder – deine persönliche Nummer wird nicht angezeigt.` **[R]** |

Strukturierte Daten `FAQPage` (Schema.org) passend zum sichtbaren Text (Kapitel 10).

### S11 – Abschluss-CTA

Ein Rahmen (`.frame`) mit zentriertem Inhalt:

| Element | Text |
| --- | --- |
| `h2` | `Bereit für deinen ersten TAG?` |
| Absatz | `Konto anlegen, TAG einrichten, Anbringen – in wenigen Minuten erledigt.` |
| Primär-CTA | `TAG kostenlos erstellen →` |
| Sekundär-CTA | `Anmelden` (falls schon Konto) |
| Häkchen-Zeile | `✓ Kostenlos starten` `✓ Keine Kreditkarte nötig` `✓ Jederzeit kündbar` **[A]** („kündbar“ nur bestätigen, wenn es ein Abo gibt) |

### S12 – Footer

Vier Spalten (Tabelle in 3.5), darunter eine Zeile mit `© 2026 myQR24`, dem Positionierungssatz `myQR24 – TAGs, die mit ihren Inhalten wachsen.` und dem Sprachumschalter.

- Der Footer ist **eine** Komponente und wird auf allen Seiten identisch verwendet.
- Rechtliche Links sind Pflicht und dürfen nicht versteckt werden (gleiche Schriftgröße wie die übrigen Footer-Links).

### S13 – Schwebender WhatsApp-Button (optional)

**Nicht Teil von v1.** Spezifikation, Risiken und Bedingungen stehen in Kapitel 13, Punkt O-1.

### 5.1 Sektionsmatrix für die Umsetzung

| Sektion | Inhaltstyp | Assets | Interaktion | Bemerkung |
| --- | --- | --- | --- | --- |
| S1 Header | Navigation | Wortmarke (SVG) | Burger, Sprachmenü | sticky |
| S2 Hero | Text + QR | 1 Foto, QR-SVG | Links | QR abhängig von `EXAMPLE_TAG_ID` |
| S3 Vertrauensleiste | Text | – | – | statisch |
| S4 Wie es funktioniert | 4 Schritte | – | Ankerlink | |
| S5 Features | 6 Karten | 6 Icons (Inline-SVG) | Links | |
| S6 TAG-Typen | 6 Zeilen | – | Karten/Links | Laufzeiten aus Konfiguration |
| S7 Anwendungsfälle | 3 Blöcke | 3 Fotos | Links | |
| S8 Sicherheit | 2 Spalten | – | Link Datenschutz | keine Zertifikatsaussagen |
| S9 Preise | 3 Karten | – | Links | Preise offen |
| S10 FAQ | 6 Akkordeons | – | `<details>` | + JSON-LD |
| S11 Abschluss-CTA | Rahmen | – | Links | |
| S12 Footer | 4 Spalten | – | Links | identisch auf allen Seiten |

### 5.2 Reihenfolge und Scroll-Länge

- Zielwert: Startseite ≤ **7 Bildschirmhöhen** auf Mobil bis zum Footer (ohne FAQ aufgeklappt).
- Kein Auto-Play, kein Karussell, keine Pop-ups (auch kein Newsletter-Overlay) – Entscheidung D-6.

---

## 6. Die Menüpunkte im Detail

Jeder Punkt erhält eine eigene Seite mit identischem Header/Footer. In v1 sind Umfang und Kernaussage festgelegt, die Detailtexte folgen je Seite (jeweils eigener Spec-Abschnitt in v1.1).

### 6.1 Wie es funktioniert — `/de/wie-es-funktioniert`

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Ablauf erklären, Unsicherheit nehmen |
| Umfang v1 | 4 Schritte aus S4 (ausführlicher Text), ein Beispiel-TAG zum Scannen, Hinweis „keine App nötig“ |
| Anker | `#tag-anlegen`, `#inhalte`, `#anbringen`, `#scannen`, `#vault`, `#lost-found`, `#gaestebuch`, `#check-in`, `#chat`, `#poi` (aus S5 verlinkt) |
| CTA | `TAG kostenlos erstellen` |

### 6.2 Preise — `/de/preise`

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Kosten transparent machen, Einstieg erleichtern |
| Umfang v1 | Struktur: Paketvergleich (6 Produktklassen), Spalte „enthalten“, FAQ zu Laufzeit und Verlängerung |
| Offen | Preiswerte, Währung, Steuerhinweis, Verlängerungslogik → Kapitel 14, D-4 |
| CTA | `Kostenlos starten`, `Angebot anfragen` |
| Regel | Keine „ab“-Preise ohne bestätigte Zahlen; solange offen: „Preis folgt“ ist **nicht** zulässig – Seite erst veröffentlichen, wenn Preise stehen **[A]** |

### 6.3 Über uns — `/de/ueber-uns`

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Vertrauen, Betreiberklarheit (wichtig für Impressum/POI-Geschäft) |
| Umfang v1 | Wer hinter myQR24 steht, warum es TAGs statt Apps gibt, Haltung zu Datenschutz, Kontaktweg |
| Pflicht | Vollständige Anbieterkennzeichnung im Impressum, verlinkt aus dieser Seite |

### 6.4 Für Unternehmen — `/de/fuer-unternehmen`

| Aspekt | Festlegung |
| --- | --- |
| Zweck | B2B-Einstieg: Organisationen, Tourismus, Vereine, Partner |
| Umfang v1 | Serien-TAGs, Rollen/Kontingente, Bulk-Anlage, Ansprechpartner, Beispiel-POI |
| Beleg | Produktklassen `Partner-/Serien-TAG`, `POI-/Community-TAG` **[R]** |
| CTA | `Kontakt aufnehmen` (Mailto oder Formular), kein Selbstbedienungs-Checkout in v1 |
| Bildsprache | Orte und Menschen, keine generischen Büro-Stockfotos |

### 6.5 Blog — `/de/blog` (v1.1)

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Sichtbarkeit, Erklärcontent, SEO |
| Umfang | Liste mit Titel, Datum, Teaser, Lesezeit; Detailseite `/de/blog/{slug}` |
| Technik | Markdown-Dateien zur Build-Zeit gerendert (kein CMS-Zwang, Kapitel 13 O-5) |
| v1 | Menüpunkt erscheint **nicht**, solange keine Beiträge existieren |

### 6.6 Gratis-Tools — `/de/gratis-tools` (v1.2)

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Akquise ohne Konto (vgl. Produktstrategie Demo-TAG **[R]**) |
| Kandidaten | QR-Generator für eigene URL, TAG-ID-Prüfer („ist das eine myQR24-TAG-ID?“), Scan-Vorschau |
| Regel | Keine Tools, die TAG-IDs erzeugen oder Ranges offenlegen; keine Client-seitige Validierung von Feistel-Werten **[R]** |
| v1 | Menüpunkt erscheint **nicht** |

### 6.7 Navigations-Zustände

| Zustand | Verhalten |
| --- | --- |
| Seite existiert nicht (v1) | Punkt fehlt im Menü und im Footer; `/de/blog` liefert `404` |
| Aktive Seite | `aria-current="page"`, Unterstrich 2 px `--mq-green-900` |
| Hover | Unterstrich 1 px, keine Farbänderung des Textes |
| Fokus | Fokusring sichtbar, kein `outline: none` |

---

## 7. Anmelden und Registrieren (Ende des Scopes)

### 7.1 Aufteilung und Eigentümerschaft

Das **Aussehen** der Anmelde- und Registrierungsseite ist hier verbindlich spezifiziert. **Wer sie technisch ausliefert**, ist Entscheidung D-3 (Kapitel 14). Es gibt zwei Varianten:

| Variante | Beschreibung | Vorteil | Nachteil |
| --- | --- | --- | --- |
| **V1 (empfohlen, MVP)** | Die Seiten bleiben in der **account-app** (`account.myqr24.com/login`, `/register`, `/verify`); die home-app verlinkt nur. Das Gathamo-nahe Layout wird in der account-app-HTML-Oberfläche umgesetzt. | CSRF, Region, Cookies, Throttle und Mailversand sind bereits korrekt implementiert **[R]** | Gestaltung liegt in einem anderen Deployment |
| **V2 (später)** | Ein eigener Screen unter `app.myqr24.com/login` (gleiche Origin wie die tag-app) spricht die Account-JSON-API an. | Eine Bildsprache für alles nach dem Klick; ein Origin, ein Cookie | Braucht Fassade/Proxy, damit das Session-Cookie same-site bleibt |

**Nicht zulässig:** Ein Login-Formular auf `www.myqr24.com`, das direkt `account.myqr24.com` mit `credentials: include` aufruft. Das Session-Cookie wäre ein Drittanbieter-Cookie und würde von Browsern blockiert; ein API-Key oder Session-Token im Client ist ebenfalls ausgeschlossen **[R]**.

### 7.2 Layout (beide Screens)

```text
+------------------------------------+---------------------------------------+
|  [Logo myQR24]                     |   ( dezente QR-/Rastergrafik in Ecken)|
|                                    |                                       |
|                                    |        WILLKOMMEN ZURÜCK              |
|                                    |        Bei myQR24 anmelden            |
|     ( Stimmungsfoto, dunkel )      |        Mach genau dort weiter, ...    |
|                                    |                                       |
|     Ein TAG für alle Infos -      |        [ E-Mail-Adresse            ]   |
|     an einem Ort, der bleibt.      |        [ Passwort            (o)   ]  |
|                                    |                                       |
|     Keine App für Besucher.       |        (        Anmelden          )    |
|     Nur ein Scan - und alles       |                                       |
|     Wichtige ist sofort sichtbar.  |        Geschützt ... Datenschutz      |
|                                    |        Kein Konto? Registrieren       |
|  (c) 2026 myQR24                   |                                       |
+------------------------------------+--------------------------------------+
             50 %                                 50 %
```

| Aspekt | Festlegung |
| --- | --- |
| Spalten | 50 / 50 auf Desktop; ab `<= 900 px` entfällt die linke Spalte, das Formular nutzt die volle Breite mit max. 420 px Inhaltsbreite und bleibt vertikal zentriert |
| Linke Spalte | Foto `cover`, dunkler Verlauf von unten (`rgba(0,0,0,.55)`), Logo oben links (verlinkt auf `/de/`), Claim unten links, `© 2026 myQR24` ganz unten |
| Rechte Spalte | `--mq-surface`, Inhalt max. 420 px, vertikal zentriert, Innenabstand 32 px |
| Kopfzeile | Kein Header, keine Hauptnavigation – nur Logo (links), optional Sprachumschalter (rechts) |
| `noindex` | `<meta name="robots" content="noindex,nofollow">` auf Login, Registrieren und Verify |
| Rücksprung | Logo führt auf `www.myqr24.com/de/`; Browser-Zurück bleibt funktionsfähig (echte Links) |

Die linke Spalte ist **dekorativ** (Foto `aria-hidden`, Text bleibt lesbar) und darf auf Mobil nicht als reines Bild ohne Text erscheinen.

### 7.3 Login-Screen

**Copy [A]:**

| Element | Text |
| --- | --- |
| Eyebrow | `WILLKOMMEN ZURÜCK` |
| `h1` | `Bei myQR24 anmelden` |
| Lead | `Mach genau dort weiter, wo du aufgehört hast.` |
| Feld 1 | Label `E-Mail-Adresse`, `type="email"`, `autocomplete="username"`, `inputmode="email"`, `required` |
| Feld 2 | Label `Passwort`, `type="password"`, `autocomplete="current-password"`, `required`; optional Schalter `Passwort anzeigen` (`aria-pressed`) |
| Primärbutton | `Anmelden` (volle Breite, schwarze Pille) |
| Fußnote | `Geschützt durch verschlüsselte Anmeldung.` + Link `Datenschutzerklärung` |
| Abschluss | `Kein Konto?` + Link `Registrieren` |
| „Passwort vergessen?“ | **entfällt in v1** (in Account-API v1 nicht enthalten) **[R]** – nicht als toter Link anzeigen |

**Zustände:**

| Zustand | Darstellung |
| --- | --- |
| Leer | Button aktiv; die Entscheidung trifft die Servervalidierung |
| Fokus | Fokusring 2 px `--mq-focus` |
| Ausgefüllt | Feld hinterlegt (helles Blau-Grau, wie Referenz **[S]**) |
| Wird gesendet | Button `Anmelden …`, `aria-busy="true"`, Felder `readonly`, Doppelklick blockiert |
| Fehler | Feld `aria-invalid="true"`, Meldung **unter** dem Formular in `role="alert"`, Fokus auf die Meldung |
| Erfolg | Weiterleitung auf die `redirect_uri` mit Einmal-Code (7.7) |

**Fehlerabbildung (Account-API v1 → UI) [R]:**

| API-Code | Anzeige |
| --- | --- |
| `invalid_credentials` | `E-Mail-Adresse oder Passwort stimmt nicht.` (neutral, kein Hinweis auf Kontobestand) |
| `account_locked` | `Zu viele Versuche. Bitte warte einige Minuten und versuche es erneut.` |
| `rate_limited` | `Zu viele Anfragen. Bitte versuche es in ein paar Minuten erneut.` |
| `region_not_enabled` | `Diese Region ist derzeit nicht verfügbar. Bitte wähle eine andere.` |
| `origin_forbidden` | `Diese Seite darf sich hier nicht anmelden. Bitte öffne die Anmeldung über myQR24.` |
| `config_invalid` / `503` | `Die Anmeldung ist gerade nicht verfügbar. Bitte versuche es später erneut.` |
| Netzwerkfehler | wie `503` |

Regeln: Meldungen nennen **nie** interne Details, Stacktraces oder Datenbank-IDs **[R]**. Ein unbekannter `error.code` wird auf den generischen Text abgebildet und ohne personenbezogene Daten geloggt.

### 7.4 Registrieren — Ablauf

Die Registrierung ist **zweistufig**, weil das Passwort erst mit der E-Mail-Bestätigung entsteht **[R]**:

```text
Schritt 1  /register   ->  nur E-Mail-Adresse (+ Region, Zustimmung)
                          POST /register  ->  202 pending_verification
Schritt 2  E-Mail        ->  Aktivierungslink mit Token (48 h)
Schritt 3  /verify       ->  Passwort setzen (min. 10 Zeichen) + Bestätigung
                          POST /verify-email -> 200 verified
Schritt 4  /login        ->  Hinweis "Dein Konto ist aktiv." und Anmeldung
```

**Copy Registrieren [A]:**

| Element | Text |
| --- | --- |
| Eyebrow | `NEU BEI MYQR24` |
| `h1` | `Konto erstellen` |
| Lead | `Ein Konto, ein TAG, alles Weitere später. Wir schicken dir einen Link, mit dem du dein Passwort festlegst.` |
| Feld | Label `E-Mail-Adresse` |
| Auswahl | `Region` (siehe 7.5) |
| Zustimmung | Checkbox `Ich akzeptiere die AGB und die Datenschutzerklärung.` (beide verlinkt), Pflicht |
| Primärbutton | `Registrieren` |
| Abschluss | `Du hast schon ein Konto?` + Link `Anmelden` |
| Erfolgsseite | `Fast geschafft.` / `Wir haben dir eine E-Mail an {email} geschickt. Öffne den Link, um dein Konto zu aktivieren.` + Link `E-Mail erneut senden` (Rate-Limit, neutral) |

**Copy Passwort setzen (`/verify`) [A]:**

| Element | Text |
| --- | --- |
| Eyebrow | `KONTO AKTIVIEREN` |
| `h1` | `Passwort festlegen` |
| Lead | `Wähle ein Passwort mit mindestens 10 Zeichen.` (Wert aus `PASSWORD_MIN_LENGTH`) **[R]** |
| Felder | `Passwort`, `Passwort wiederholen` |
| Regelanzeige | Live-Hinweis auf Mindestlänge, **keine** Stärke-Bewertung mit Prozentbalken |
| Primärbutton | `Konto aktivieren` |
| Fehler | `token_invalid` → `Dieser Link ist ungültig.` · `token_expired` → `Dieser Link ist abgelaufen. Fordere einen neuen an.` · `token_used` → `Dieser Link wurde bereits verwendet. Melde dich an.` · `weak_password` → `Das Passwort ist zu kurz.` · `account_exists` → `Für diese Adresse gibt es bereits ein Konto.` **[R]** |

**Regeln:**

- Die Antwort auf `/register` ist **immer neutral** (keine Auskunft, ob die Adresse existiert) **[R]**.
- Nach erfolgreicher Aktivierung führt der Link auf `/login?activated=1` mit der Meldung `Dein Konto ist aktiv. Du kannst dich jetzt anmelden.` **[R]**.
- Ein zweiter Klick auf einen verbrauchten Link erzeugt keinen Fehlerzustand ohne Ausweg: immer mit Link `Anmelden` bzw. `Neuen Link anfordern`.

### 7.5 Region-Auswahl

- Ein Konto gehört zu **genau einer** Region; es gibt keinen Regionsfallback **[R]**.
- Die Auswahl ist ein `<select>` mit den Regionen aus `GET /regions` (Flagge als Text + ausgeschriebener Name); Vorauswahl = `workerRegion` der Umgebung **[R]**.
- Bei nur einer aktiven Region wird die Auswahl **nicht** angezeigt; die Region ist dann fest und unsichtbar im Formular enthalten (`hidden`-Feld) **[A]**.
- Wechselt die Region nach einer Fehlermeldung, wird das Formular erneut gesendet – die Fehlermeldung wird zurückgesetzt.
- Die gewählte Sprache (Kapitel 8) und die Region sind **unabhängig**; die Sprache beeinflusst nie die Region.

### 7.6 Anbindung an die Account-API v1

Alle Aufrufe gehen an `{ACCOUNT_BASE_URL}{API_BASE_PATH}` mit `content-type: application/json`, `cache-control: no-store` und, bei Browser-Aufrufen, dem CSRF-Double-Submit (`GET /csrf` → Header `x-csrf-token` + Cookie) **[R]**.

| UI-Aktion | Endpunkt | Request | Erfolg | Fehler |
| --- | --- | --- | --- | --- |
| Regionen laden | `GET /regions` | – | `200 { workerRegion, regions }` | – |
| CSRF holen | `GET /csrf` | – | `200 { csrf_token }` + Cookie | `503 config_invalid` |
| Registrieren | `POST /register` | `email`, `region`, `redirect_uri`, `state` | `202 pending_verification` | `invalid_email`, `invalid_redirect_uri`, `region_not_enabled`, `rate_limited` |
| Aktivierungsmail erneut | `POST /resend-verification` | `email`, `region` | `202 pending_verification` | `rate_limited` |
| Passwort setzen | `POST /verify-email` | `token`, `password`, `region` | `200 verified` | `token_invalid`, `token_expired`, `token_used`, `weak_password`, `account_exists` |
| Anmelden | `POST /login` | `email`, `password`, `region` | `200 authenticated` + Token | `invalid_credentials`, `account_locked`, `rate_limited` |
| Code tauschen (Ziel-App) | `POST /token` | `code`, `redirect_uri` | `200 authenticated` + Token | `code_invalid`, `code_expired`, `code_used`, `invalid_redirect_uri` |
| Session prüfen | `GET /session` | – | `200 authenticated` + `user` | `unauthorized`, `region_unavailable` |

Quelle: `apps/account-app/docs/account-api-v1.md` § 0 und § 6 **[R]**.

**Pflichten der home-app (Variante V1, nur Verlinkung):**

1. `redirect_uri` und `state` werden **beim Klick** erzeugt (nicht im statischen HTML eingefroren), damit jedes Deployment seine eigenen Werte nutzt.
2. `state` ist ein Zufallswert, wird im `sessionStorage` abgelegt und von der Ziel-App beim Rückruf geprüft (CSRF-Schutz des Redirect-Flusses) **[A]**.
3. Kein Formular-POST der home-app an die Account-API in v1.

### 7.7 Übergabe an die tag-app nach der Anmeldung

```text
home-app  ->  account.myqr24.com/login?redirect_uri=https://app.myqr24.com/auth/callback&state=<nonce>
account-app -> app.myqr24.com/auth/callback?code=<einmalcode>&state=<nonce>
tag-app   ->  POST {ACCOUNT_BASE_URL}/api/v1/token  { code, redirect_uri }
tag-app   ->  Session, dann Weiterleitung auf /tags oder /start
```

- Der Einmal-Code lebt standardmäßig 60 s (`AUTH_CODE_TTL_SECONDS`) **[R]** – die Übergabe darf nicht durch Zwischenseiten oder Werbe-Interstitials verzögert werden.
- Die home-app ist am Rückweg **nicht** beteiligt. Es gibt keinen Zustand, den sie nach dem Login halten müsste.
- Schlägt der Tausch fehl (`code_expired`, `code_used`), zeigt die tag-app `Die Anmeldung ist abgelaufen. Bitte melde dich erneut an.` mit Link auf `/de/anmelden` **[A]**.

### 7.8 Nicht im MVP der Anmeldung

| Element der Referenz **[S]** | Status | Begründung |
| --- | --- | --- |
| `Weiter mit Google` | **nicht in v1** | In Account-API v1 nicht implementiert, nur Schema vorbereitet **[R]** → O-2 |
| `Stattdessen Anmeldelink per E-Mail` | **nicht in v1** | Kein Magic-Link im Vertrag **[R]** → O-3 |
| `Passwort vergessen?` | **nicht in v1** | Kein Passwort-Reset im Vertrag **[R]** → O-4 |
| „Angemeldet bleiben“-Checkbox | **nicht in v1** | Session-TTL ist Serverkonfiguration (`SESSION_TTL_SECONDS`), kein Client-Schalter **[R]** |
| Region im Login sichtbar als Dropdown | **ja, wenn mehr als eine Region aktiv** | **[R]** |

**Wichtig:** Fehlt ein Element, wird es **nicht** als Platzhalter angezeigt. Ein sichtbarer, nicht funktionierender „Google“-Button wäre ein Vertrauensschaden und ist untersagt.

---

## 8. Sprache und Spracheinstellung

### 8.1 Sprachumschalter (UI)

| Aspekt | Festlegung |
| --- | --- |
| Position | Desktop rechts vor `Anmelden`; Mobil im Burger-Panel oben; Footer als Duplikat |
| Beschriftung | Globus-Icon (Inline-SVG, `aria-hidden`) + aktuelles Sprachlabel (`Deutsch`) + Chevron |
| Menü | `<details>`-basiert (kein JS nötig); Einträge zeigen **Eigennamen** (`Deutsch`, `English`) |
| Zustand | Aktive Sprache mit `aria-current="true"` und Häkchen |
| Wechsel | Klick navigiert auf denselben Pfad mit anderem Präfix (`/de/preise` → `/en/pricing`); Zuordnung über eine Slug-Map, nicht über Textersetzung |
| Fallback | Existiert die Zielseite nicht, wird der Eintrag **nicht** angeboten (kein `404`-Erlebnis) |
| Sichtbarkeit | Der Umschalter erscheint erst, wenn **mindestens zwei** Sprachen aktiv sind. In v1 (nur `de`) bleibt die Komponente unsichtbar, ist aber eingebaut **[A]** |

### 8.2 Sprachdateien und Schlüssel

```text
apps/home-app/content/de/…        Inhalte je Sprache (Markdown + Frontmatter)
apps/home-app/content/en/…        vorbereitet, in v1 leer
```

- Textschlüssel in Punktnotation: `home.hero.title`, `home.hero.cta.primary`, `auth.login.title`, `nav.pricing`.
- Werte liegen je Sprache in einer JSON-Datei; fehlt ein Schlüssel, **bricht der Build ab** (kein stiller Fallback auf Deutsch).
- Zahlen, Daten und Währungen über `Intl` mit `de-DE`, nicht händisch.
- Inhaltstexte (Absätze, FAQs) liegen in Markdown, nicht im Code.

### 8.3 SEO-Sprachsignale

```html
<html lang="de">
<link rel="alternate" hreflang="de" href="https://www.myqr24.com/de/preise">
<link rel="alternate" hreflang="x-default" href="https://www.myqr24.com/de/preise">
```

- `hreflang` **nur** für aktive Sprachen; keine `en`-Alternates, solange `/en/` `404` liefert.
- Keine automatische Weiterleitung nach `Accept-Language` (Kapitel 3.1) – bewusste Entscheidung gegen Sprach-Roulette und zusätzliche Cache-Varianten.

---

## 9. Technische Umsetzung der home-app

### 9.1 Ausgangslage

`apps/platform-home` ist heute ein **einzelner Cloudflare Worker** (`src/index.ts`): liefert HTML für `www.myqr24.com/`, erlaubt nur `GET`/`HEAD`, antwortet sonst `404`, setzt eine feste CSP und `cache-control: public, max-age=300, s-maxage=3600` und ist über die Worker-Route `www.myqr24.com/*` gebunden **[R]**.

Das trägt keine Startseite mit Bildern, Schriften, Unterseiten und Sitemap. Die home-app beerbt diesen Worker.

### 9.2 Zielbild (Vorschlag)

| Aspekt | Festlegung |
| --- | --- |
| Auslieferung | **Cloudflare Pages**-Projekt `myqr24-home` mit zur Build-Zeit vorgerendertem HTML (analog zum bestehenden Pages-Deployment der tag-app) **[R]** |
| Rendering | Node-Build-Skript (`scripts/build.mjs`) rendert Markdown + Layout-Templates nach `dist/*.html` |
| Client-JS | **optional und minimal** (Burger-Menü, Sprach-Vorbelegung); die Seite funktioniert vollständig ohne JS |
| Redirects | `dist/_redirects`: `/  /de/  302` sowie die Weiterleitungen aus 3.3 |
| Header | `dist/_headers`: CSP, `referrer-policy`, `x-content-type-options`, `permissions-policy`, Cache-Regeln |
| Domains | Production `www.myqr24.com`, Staging über Pages-Preview bzw. `www-staging.myqr24.com` |
| Alternative | Bleibt es bei einem Worker, wird `platform-home/src/index.ts` zum Router mit mehreren Templates ausgebaut (kein Build-Schritt, Inhalte im Code). Empfehlung: **Pages** – Entscheidung D-5 |

### 9.3 Repo-Struktur

```text
apps/home-app/
  docs/Startseite-Spezifikation.md      <- dieses Dokument
  assets/screenshots/                  <- Referenz-Screenshots (nicht deployen)
  content/de/                          <- Seiteninhalte (Markdown + Frontmatter)
  content/en/                          <- vorbereitet
  public/                              <- fonts/, img/, favicon, robots.txt, sitemap.xml
  src/layout/                          <- Header, Footer, Frame, Cards (Komponenten)
  src/pages/                           <- je Seite ein Template
  src/styles/                          <- tokens.css, base.css, components.css
  scripts/build.mjs                    <- erzeugt dist/
  test/                                <- HTML-, Link- und A11y-Tests
  wrangler.toml
  package.json                         <- @myqr24/home-app
```

- Der npm-Workspace `apps/*` deckt die neue App automatisch ab **[R]**.
- Im Wurzel-`package.json` ergänzen: `dev:home`, `build:home`, `test:home`, `deploy:home:staging`, `deploy:home`.

### 9.4 Header, Security und Caching

| Regel | Wert |
| --- | --- |
| CSP | `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` |
| HTML-Cache | `public, max-age=0, must-revalidate` |
| Asset-Cache | `public, max-age=31536000, immutable` für Dateien mit Hash im Namen |
| `x-content-type-options` | `nosniff` |
| `referrer-policy` | `strict-origin-when-cross-origin` |
| `permissions-policy` | `camera=(), microphone=(), geolocation=()` |
| Methoden | `GET`/`HEAD`; alles andere `405` mit `allow: GET, HEAD` **[R]** (bestehendes Muster) |
| `/healthz` | `200 {"status":"ok"}`, `no-store` |

**Migration:** Mit dem Pages-Deployment muss die Worker-Route `www.myqr24.com/*` aus `apps/platform-home/wrangler.toml` entfernt bzw. auf `myqr24-home` umgebogen werden, sonst gewinnt der alte Worker. Der alte Worker bleibt bis zur Abnahme unter einer anderen Route erreichbar.

### 9.5 Vorbereitung der späteren Verschmelzung

1. **Ein Token-Satz:** `tokens.css` der home-app enthält dieselben Variablen wie `apps/tag-app/src/styles.css` (Kapitel 4.1); abweichende Werte gelten als Fehler.
2. **Komponenten ohne Framework:** Jede Sektion ist eine Funktion, die ein HTML-Fragment liefert (`renderHero(data)`) – ohne globalen Zustand und mechanisch nach React/TSX übertragbar.
3. **Keine app-spezifischen URLs im Markup:** Alle Ziele kommen aus Konfiguration oder sind relativ.
4. **Gleiche Header-Regeln:** CSP und Caching werden bei der Verschmelzung nicht neu verhandelt.
5. **Gleiche Testform:** HTML-Struktur-Tests (Sektion vorhanden, Linkziel korrekt) laufen nach dem Umzug unverändert weiter.

---

## 10. SEO, Metadaten und Social-Vorschau

| Element | Festlegung |
| --- | --- |
| `<title>` Startseite | `myQR24 – QR- und NFC-TAGs mit Inhalten, die mitwachsen` **[A]** (≤ 60 Zeichen prüfen) |
| `meta description` Startseite | `Ein TAG für alles, was ein Gegenstand, ein Ort oder ein Projekt zeigen soll: Inhalte jederzeit ändern, ohne App beim Scan, Zugriff optional mit PIN.` **[A]** (≤ 160 Zeichen) |
| `canonical` | je Seite selbstreferenziell, absolute URL mit `https://www.myqr24.com` |
| Open Graph | `og:title`, `og:description`, `og:image` (1200 × 630 px), `og:type=website`, `og:locale=de_DE` |
| Twitter/X | `summary_large_image` |
| Strukturierte Daten | `Organization` (Name, Logo, URL), `WebSite` (+ `potentialAction` nur wenn Suche existiert – hier **nicht**), `FAQPage` für S10 |
| Sitemap | `/sitemap.xml`, nur `200`-Seiten, `lastmod` aus der Build-Zeit |
| `robots.txt` | `User-agent: *` / `Allow: /` / `Sitemap: https://www.myqr24.com/sitemap.xml`; Auth-Seiten zusätzlich per `<meta name="robots">` auf `noindex` |
| Sprache | `lang="de"`, `hreflang` siehe 8.3 |
| Bilder | sprechende Dateinamen (`tag-am-koffer.avif`), `alt` vorhanden |
| Überschriften | genau ein `h1`, danach `h2` für Sektionen, `h3` innerhalb – keine Sprünge |
| Links | interne Links relativ (`/de/preise`), externe mit `rel="noopener"` |
| Ladezeit | LCP ≤ 2,5 s (mobil), CLS ≤ 0,1, totales JS ≤ 20 KB gzip |

Regel: **Kein Text, der nur in einem Bild steht** – weder Headline noch Preis noch CTA.

---

## 11. Datenschutz und rechtliche Anforderungen

### 11.1 Grundsätze für die Seite

1. **Keine Marketing-Cookies, keine Tracker, kein Pixel** auf der Startseite **[A]**.
2. **Keine eingebetteten Drittanbieter-Ressourcen** (Fonts, Icons, Karten, Videos). Schriften und Icons liegen im eigenen Origin (Kapitel 4.2).
3. Damit ist **kein Cookie-Banner** erforderlich. Sobald etwas Drittes eingebettet wird (z. B. WhatsApp-Widget, O-1), ändert sich diese Aussage und es braucht eine Einwilligungslösung **[A]**.
4. Formulardaten werden **nur** an die account-app übertragen; die home-app speichert sie nicht und schreibt keine Server-Logs mit Formularinhalten **[A]**.
5. Server-Logs (Cloudflare) werden datensparsam konfiguriert; keine Verknüpfung mit Konten.

### 11.2 Pflichtseiten

| Seite | Pflicht | Inhalt (mindestens) |
| --- | --- | --- |
| `/de/impressum` | ja | Anbieter, Anschrift, Vertretung, Kontakt, Umsatzsteuer-ID falls vorhanden, Verantwortlicher für Inhalte |
| `/de/datenschutz` | ja | Verantwortlicher, Zwecke, Rechtsgrundlagen, Empfänger (Cloudflare, Mailversand), Speicherdauer, Rechte, Beschwerderecht, Hosting-Hinweis |
| `/de/agb` | ja (bei Verkauf) | Vertragsschluss, Preise, Lieferung, Widerruf, Laufzeiten, Haftung |

- Alle drei sind aus **jedem** Footer erreichbar, ohne Scrollen zu müssen.
- Die Datenschutzerklärung verlinkt auf die Abschnitte „Konto und Anmeldung“ (account-app) und „TAG-Inhalte“ (tag-app), damit ein Dokument die ganze Kette abdeckt.
- Texte sind juristisch zu prüfen; dieses Dokument liefert nur die Struktur **[A]**.

### 11.3 Barrierefreiheitserklärung

- Ziel: WCAG 2.2 AA, geprüft mit Tastatur, Screenreader (VoiceOver/NVDA) und Achromatopsie-Simulation.
- Eine öffentliche Erklärung zur Barrierefreiheit ist für rein kommerzielle Angebote nicht zwingend (BFSG ab 06/2025 prüfen) – **juristisch klären** **[A]**.

---

## 12. Akzeptanzkriterien

Abnahmefähig ist die Startseite (v1), wenn alle Punkte erfüllt und nachgewiesen sind.

### 12.1 Struktur und Inhalte

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-01 | `/de/` liefert `200` und enthält genau ein `h1` mit „Jeder TAG. Jede Information. Ein Scan.“ | HTML-Test |
| AC-02 | Sektionen S1–S12 sind in der festgelegten Reihenfolge vorhanden | HTML-Test |
| AC-03 | Alle sechs TAG-Eigenschaften aus S5 (Kapitel 5) sind vorhanden und verlinkt | HTML-Test |
| AC-04 | Primär-CTA führt auf `{ACCOUNT_BASE_URL}/register` **mit** `redirect_uri` und `state` | Klick-Test |
| AC-05 | „Anmelden“ führt auf `{ACCOUNT_BASE_URL}/login` mit denselben Parametern | Klick-Test |
| AC-06 | Kein Menüpunkt und kein Footer-Link führt auf `404` | Link-Crawler im Test |
| AC-07 | Kein Preis, keine Laufzeit und keine Feature-Aussage widerspricht den Repo-Spezifikationen | Review |

### 12.2 Hero-Beweis

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-08 | Der QR-Code im Hero öffnet auf einem echten Gerät die Beispiel-TAG-Seite | manueller Scan (Staging + Production) |
| AC-09 | Fehlt `EXAMPLE_TAG_ID`, wird **kein** QR-Code und **keine** „funktioniert“-Aussage gerendert | Konfigurationstest |
| AC-10 | Der QR-Code ist ein SVG mit `role="img"` und `aria-label` | HTML-Test |

### 12.3 Sprache

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-11 | `/` antwortet `302` auf `/de/`; `/de/` ist kanonisch | HTTP-Test |
| AC-12 | `/en/` liefert `404`, solange Englisch nicht aktiv ist | HTTP-Test |
| AC-13 | Der Sprachumschalter ist bei nur einer aktiven Sprache unsichtbar | HTML-Test |
| AC-14 | `<html lang="de">` und `hreflang`-Paar vorhanden | HTML-Test |

### 12.4 Anmeldung und Registrierung

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-15 | Registrierung mit gültiger Adresse führt zu `202` und einer Mail innerhalb von 60 s (Staging) | E2E-Test |
| AC-16 | Registrierung mit vorhandener Adresse zeigt **dieselbe** neutrale Antwort | E2E-Test |
| AC-17 | Aktivierungslink führt auf die Passwortseite; Passwort unter 10 Zeichen wird abgelehnt | E2E-Test |
| AC-18 | Nach Aktivierung erscheint am Login „Dein Konto ist aktiv.“ | E2E-Test |
| AC-19 | Falsches Passwort zeigt die neutrale Meldung, ohne Kontobestand zu offenbaren | E2E-Test |
| AC-20 | 5 Fehlversuche führen zu `account_locked` mit verständlicher Meldung | E2E-Test |
| AC-21 | Nach Login landet der Nutzer in der tag-app, ohne Zwischenseite mit Timer | E2E-Test |
| AC-22 | Alle Auth-Seiten sind `noindex` | HTML-Test |

### 12.5 Qualität

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-23 | Lighthouse mobil: Performance ≥ 95, Accessibility = 100, SEO ≥ 95 | Lighthouse-CI |
| AC-24 | Bedienbar ohne JavaScript (Navigation, FAQ, Sprachmenü, Links) | manueller Test mit deaktiviertem JS |
| AC-25 | Tastaturbedienung vollständig, Fokus immer sichtbar | manueller Test |
| AC-26 | Kein Request an einen Drittanbieter-Host beim Laden der Startseite | Netzwerkprotokoll |
| AC-27 | CSP ohne `unsafe-inline` für Skripte; keine Inline-Handler | Header-Test |
| AC-28 | Keine Konsolenfehler, keine `404`-Assets | Browser-Test |

---

## 13. Optionale Punkte (bewusst zurückgestellt)

### O-1 – WhatsApp-Schaltfläche (aus der Referenz übernommen, aber offengehalten) **[S]**

Das ist der ausdrücklich offen gehaltene Punkt: **WhatsApp bleibt eine Option, ist aber nicht Teil von v1.**

**Warum zurückgestellt:**

1. Jede WhatsApp-Einbindung bedeutet eine **Datenübermittlung an Meta** (IP-Adresse, Gerätedaten, Verlauf) und steht damit im Widerspruch zur trackerfreien Grundentscheidung (Kapitel 11).
2. Ein echtes Widget lädt fremdes JavaScript; die CSP (`script-src 'self'`) verbietet das.
3. Ein Supportkanal verpflichtet zu Reaktionszeiten und Datenschutzhinweisen, die es heute nicht gibt.
4. Auf Mobil konkurriert der schwebende Button mit den Haupt-CTAs.

**Wenn WhatsApp kommt, dann in einer dieser Formen:**

| Form | Technik | Datenschutz | Aufwand |
| --- | --- | --- | --- |
| **A – Nur Link** (Empfehlung) | `<a href="https://wa.me/<nummer>">` ohne Skript, `rel="noopener"` | Erst nach Klick verlässt der Nutzer die Seite, kein Drittinhalt beim Laden | klein |
| B – Widget | offizielles Widget-Skript | erfordert CSP-Erweiterung, Einwilligung, Anpassung der Datenschutzerklärung | mittel |
| C – Eigener Kontaktweg | Mailto oder Formular statt Messenger | kein Drittanbieter | klein |

**Umsetzungsregeln, falls A oder B kommt:**

- Nummer als Konfiguration (`WHATSAPP_NUMBER`), nie im HTML.
- Label `WhatsApp-Support` (nicht nur „WhatsApp“), `aria-label="Support über WhatsApp öffnen"`.
- Position unten rechts, 16 px Randabstand, `bottom: max(16px, env(safe-area-inset-bottom))`.
- Auf `<= 640 px` standardmäßig ausgeblendet, damit er die CTAs nicht überdeckt.
- Datenschutzerklärung ergänzt Empfänger, Zweck, Rechtsgrundlage und Meta-Hinweis.
- Bei Form B zusätzlich Einwilligungselement und Anpassung von CSP (§ 11.1).

### O-2 – Anmeldung mit Google / externer Identitätsanbieter

- In Account-API v1 nur **vorbereitet**, nicht implementiert **[R]**.
- Reihenfolge: Vertragserweiterung (`Account-Specification.md` § 16) → Implementierung → UI.
- Bis dahin kein Button und keine Aussage auf der Website.

### O-3 – Anmeldelink per E-Mail (Magic Link)

- Nicht im Vertrag **[R]**. Wäre ein eigener Einmal-Token-Fluss mit eigenen Missbrauchsgrenzen.
- Nutzen: kein Passwort nötig. Risiko: Mail-Zustellbarkeit wird zum Login-Faktor.

### O-4 – Passwort zurücksetzen

- Nicht im Vertrag **[R]**, deshalb entfällt der Link „Passwort vergessen?“ in v1 (7.3).

### O-5 – Blog mit CMS

- v1.1: Markdown im Repo, Rendering zur Build-Zeit.
- Später optional Headless-CMS; dann CSP- und Asset-Regeln prüfen.

### O-6 – Gratis-Tools

- v1.2: QR-Generator (nur eigene URL), TAG-ID-Prüfer, Scan-Vorschau.
- Verboten: Werkzeuge, die TAG-IDs **erzeugen** oder Ranges/Feistel-Werte offenlegen **[R]**.

### O-7 – Reichweitenmessung

- Wenn überhaupt: **cookiefreie** Messung ohne Cross-Site-Tracking.
- Kein Google Analytics, kein Meta-Pixel, kein Session-Recording.

### O-8 – Newsletter / Warteliste

- Nur mit Double-Opt-in, eigenem Datenschutzhinweis und Speicherung außerhalb der Account-DB.

### O-9 – Englische Sprachversion

- Struktur ist vorbereitet (Kapitel 8). Nötig: vollständiges `content/en/`, Slug-Map, `hreflang`-Aktivierung, Prüfung der Rechtstexte.

### O-10 – Live-Chat / Support-Postfach

- Alternative zu O-1; braucht Datenschutz- und Prozessentscheidung.

### O-11 – Referenzen und Kundenstimmen

- Erst aufnehmen, wenn echte, freigegebene Zitate vorliegen – keine erfundenen Testimonials.

---

## 14. Offene Entscheidungen

| ID | Entscheidung | Optionen | Empfehlung | Blockiert |
| --- | --- | --- | --- | --- |
| **D-1** | Trennung oder Verschmelzung von home-app und tag-app | getrennt bleiben / zusammenführen | getrennt starten, Verschmelzung nach Kapitel 9.5 vorbereiten | nichts (heute entschieden: getrennt) |
| **D-2** | Sprachwurzel | `/` liefert `de` direkt / `/` → `302 /de/` | `302` auf `/de/` (wie Referenz) | AC-11 |
| **D-3** | Ort der Login-Masken | V1 in der account-app / V2 unter `app.myqr24.com` | **V1 im MVP** | Kapitel 7, AC-15…AC-22 |
| **D-4** | Preise und Paketlogik | Preise auf der Startseite / nur auf `/de/preise` | nur Teaser, echte Zahlen erst mit Preismodell | S9, `/de/preise` |
| **D-5** | Auslieferung der home-app | Cloudflare Pages (SSG) / Worker mit Templates | Pages (Build-Zeit-Rendering) | Kapitel 9 |
| **D-6** | Overlays und Pop-ups | zulassen / verbieten | **verbieten** (kein Newsletter-Overlay, kein Chat-Bubble in v1) | 5.2, O-1 |
| **D-7** | Beispiel-TAG für den Hero | nur Staging / Production-Beispiel-TAG | eigenes, dauerhaftes Beispiel-TAG in Production | AC-08 |
| **D-8** | Display-Schrift | `Fraunces` / `Playfair Display` / andere Serif | `Fraunces` (variable Achsen, gute Lesbarkeit klein) | Kapitel 4.2 |
| **D-9** | Region-Sichtbarkeit im Formular | immer anzeigen / nur bei mehreren Regionen | nur bei mehreren aktiven Regionen | 7.5 |
| **D-10** | Kontaktweg für Unternehmen | Formular mit Mailversand / Mailto | Mailto in v1, Formular später | 6.4 |

---

## 15. Nächste Schritte

| Schritt | Inhalt | Ergebnis |
| --- | --- | --- |
| **W1 – Gerüst** | `apps/home-app` als Workspace anlegen (`package.json`, `wrangler.toml`, `tsconfig`), `tokens.css`, Layout mit Header/Footer, Build-Skript, `/healthz` | Startseite mit Gerüst und einer Sektion deploybar |
| **W2 – Hero und S1–S3** | Hero im Rahmen, Beweis-Karte mit QR aus `EXAMPLE_TAG_ID`, Vertrauensleiste, responsive Navigation | AC-01, AC-02, AC-08…AC-10 erfüllbar |
| **W3 – S4–S12** | Features, TAG-Typen, Anwendungsfälle, Sicherheit, Preis-Teaser, FAQ, Abschluss-CTA, Footer | AC-03, AC-06, AC-07 |
| **W4 – Unterseiten** | `/de/wie-es-funktioniert`, `/de/preise`, `/de/ueber-uns`, `/de/fuer-unternehmen`, Impressum, Datenschutz, AGB | AC-06 vollständig |
| **W5 – Auth-Anbindung** | `redirect_uri`/`state` beim Klick, Login-/Registrierungsziel, ggf. Umsetzung des Layouts in der account-app (D-3) | AC-04, AC-05, AC-15…AC-22 |
| **W6 – Abnahme** | Lighthouse, Tastatur/Screenreader, Link-Crawl, Scan-Test am echten Gerät, Header-Prüfung | AC-23…AC-28 |

Reihenfolge ist bindend: W1 vor W2, W5 erst nach Entscheidung D-3.

### 15.1 Offene Punkte vor W1

1. **Gathamo-Seiten erneut lesen** (Kapitel 0.3) und Abweichungen in dieses Dokument einarbeiten – insbesondere Preise, FAQ-Stil und Footer-Struktur.
2. **D-5 entscheiden** (Pages oder Worker), weil sie Struktur und Skripte bestimmt.
3. **Beispiel-TAG** festlegen (D-7), damit der Hero nicht mit Platzhalter gebaut wird.
4. **Bildmaterial** beschaffen (Hero-Foto, drei Anwendungsfälle, Login-Motiv) inklusive Nutzungsrechten.

---

## Anhang A – Glossar

| Begriff | Bedeutung |
| --- | --- |
| **TAG** | Physischer QR-/NFC-Träger mit einer myQR24-TAG-ID und einer digitalen Seite |
| **TAG-ID** | Öffentliche ID, Base36, Länge 6/8/10, `[36^(L-2), 36^L)` **[R]** |
| **TAG-Vault** | Sammlung der Inhalte eines TAGs (Blöcke, Medien, Links) **[R]** |
| **Feature / Eigenschaft** | Vom Edge-Router aufgelöste Funktion eines TAGs (z. B. `lost-found`, `tag-checkin`) **[R]** |
| **POI-TAG** | Autorisierter TAG an einem öffentlichen Ort (Gipfel, Hütte, Museum) **[R]** |
| **PublicTagView** | Bereinigte, öffentliche Sicht auf einen TAG für die tag-app **[R]** |
| **accessMode** | `public` / `pin-required` / `closed` / `redirect` **[R]** |
| **Muster B** | Hosted Login mit Einmal-Code-Tausch zwischen account-app und Ziel-App **[R]** |
| **Region** | Zuordnung eines Kontos (`eu`, `world`); genau eine je Konto **[R]** |
| **SSG** | Statisches Vorrendern zur Build-Zeit (kein Rendering im Request) |

## Anhang B – Referenz-Screenshots

| Datei | Inhalt | Verwendung in diesem Dokument |
| --- | --- | --- |
| `apps/home-app/assets/screenshots/Screenshot 2026-12-11 164447.png` | `gathamo.com/de`, oberer Bildschirm | Navigation (2.1), Hero (2.2), WhatsApp-Button (O-1) |
| `apps/home-app/assets/screenshots/Screenshot 2026-12-11 164409.png` | `app.gathamo.com/login` | Login-Layout und -Elemente (2.3, 7.2, 7.3) |

## Anhang C – Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 0.1 | 2026-12-11 | Erster Wurf: IA, Design-System, Sektionen S1–S12 mit Copy, Menüpunkte, Login/Registrierung, Sprache, Technik, SEO/Recht, Akzeptanzkriterien, optionale Punkte inkl. WhatsApp |
