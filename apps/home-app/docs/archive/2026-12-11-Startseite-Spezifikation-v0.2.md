# Archiv: Startseite-Spezifikation v0.2

> **Archiviert am 2026-12-11.** Vorgängerversion der Startseiten-Spezifikation von myQR24 (Basis: vollständige Referenzanalyse und Repo-Abgleich). **Nicht mehr maßgeblich.** Gültig ist [`../Plattform-Spezifikation.md`](../Plattform-Spezifikation.md) in Version 1.0.

---

# Spezifikation: myQR24 Startseite (home-app)

**Version:** 0.2 – auf verifizierter Referenz
**Stand:** 2026-12-11
**Status:** Entwurf zur Abstimmung
**Geltungsbereich:** Startseite von `www.myqr24.com` **bis einschließlich Anmelden und Registrieren**
**Referenz:** `https://gathmo.com/de` – **alle Seiten gelesen** (Quellen in Kapitel 0.1)
**Technische Basis:** `apps/platform-home` (Cloudflare Worker, serverseitig gerendertes HTML)

> **Korrektur gegenüber Version 0.1:** Die Referenzdomain war falsch (`gathamo.com`). Richtig ist
> **`gathmo.com`**. Version 0.1 beruhte deshalb nur auf zwei Screenshots; **Version 0.2 basiert auf
> den tatsächlich gelesenen Seiten** und ersetzt alle rekonstruierten Annahmen durch belegte Inhalte.

---

## 0. Quellenlage

### 0.1 Gelesene Quellen (2026-12-11)

| Quelle | Status | Ausgewertet für |
| --- | --- | --- |
| `https://gathmo.com/de` | `200`, 255 KB | Navigation, Hero, alle 15 Sektionseinträge, Preise, FAQ, Footer |
| `https://gathmo.com/` (EN) | `200`, 252 KB | Sprachvergleich DE/EN, Default-Sprache |
| `https://gathmo.com/de/so-funktionierts` | `200` | „Wie es funktioniert“: 4 Schritte, Anlass-Sprachen, Preis-Teaser |
| `https://gathmo.com/de/preise` | `200` | 4 Tarife mit Preisen, Vergleichstabelle, FAQ, Extra-Block |
| `https://gathmo.com/de/ueber-uns` | `200` | Mission, Team (2 Personen), 3 Werte |
| `https://gathmo.com/de/fuer-unternehmen` | `200` | 3 Partner-Modelle, Setup 1–4, API, Demo-Formular |
| `https://gathmo.com/de/blog` | `200`, 523 KB | Kategorien, Artikel-Karten, Autoren, Lesezeit |
| `https://gathmo.com/de/tools` | `200` | 14 Gratis-Tools, Zielgruppen-Labels, Einstiegslogik |
| `https://gathmo.com/sitemap.xml` | `200`, 412 KB | vollständige URL-/Sprachstruktur |
| `https://gathmo.com/robots.txt` | `200` | Crawling-Regeln |
| `https://app.gathmo.com/login` | `200` | Login-Maske (EN-Fassung) |
| `https://app.gathmo.com/signup` | `200` | Registrierung (EN-Fassung) |
| Screenshot `apps/home-app/assets/screenshots/Screenshot 2026-12-11 164447.png` | – | Hero-Optik, Navigation, WhatsApp-Button |
| Screenshot `apps/home-app/assets/screenshots/Screenshot 2026-12-11 164409.png` | – | Login-Maske in **deutscher** Fassung |

Zusätzlich lokal per `curl` aus dem HTML extrahiert: `href`-Liste der deutschen Startseite (alle `/de/…`-Ziele), Sprachumschalter-Markup, `link rel="alternate"`-Sprachliste, WhatsApp-Ziel.

### 0.2 Kennzeichnung des Belegniveaus

| Kürzel | Bedeutung |
| --- | --- |
| **[S]** | in der Referenz gelesen (Copy, Struktur, Markup) – wörtlich belegt |
| **[R]** | durch dieses Repository belegt (Domainregeln, Account-API v1, TAG-Features, Produktklassen) |
| **[A]** | Entwurfsvorschlag für myQR24 – vor Umsetzung zu bestätigen |

### 0.3 Nicht gelesen (für v1 nicht benötigt, in Kapitel 14 als Aufgabe)

`/de/hochzeit`, `/de/geburtstag`, `/de/feier`, `/de/firmenevents`, `/de/abschlussfeiern`, `/de/familientreffen`, `/de/gedenkseiten`, `/de/gruppenreisen`, `/de/verlobungsfeiern`, alle `/de/vergleich/*`, `/de/beste/*`, die 14 einzelnen `/de/tools/*`, `/de/hilfe`, `/de/wedding-photo-faq`, `/de/hochzeit-qr-code-faq`, `/album/showcase` (Beispielalbum), `/de/impressum`, `/de/datenschutz`, `/de/agb`, `/de/auftragsverarbeitung`.

---

## 1. Ziel und Geltungsbereich

### 1.1 Zweck der home-app

Öffentlicher Einstieg in myQR24: erklärt das Produkt, führt zu Registrierung oder Anmeldung und übergibt danach an die **tag-app** (TAGs anlegen, verwalten, ansehen).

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
| **home-app** (neu) | Zielgruppe, Positionierung, Menü- und Rechtstexte, Einstieg in Login/Registrierung | keine Fachautorität, keine eigene Session | vollständig bis Login/Registrierung |
| **account-app** (bestehend) | Registrierung, E-Mail-Verifikation, Login, Session | Identitätsautorität | nur als Ziel konsumiert (7.5) |
| **tag-app** (bestehend) | TAG anlegen/verwalten/ansehen, Vault, Features | keine Routing-/Besitzautorität | nur als Nach-Login-Ziel |

**[R]** Die home-app ist kein zweiter Fachspeicher: kein eigenes Konto, keine eigene Session, keine eigene Nutzerverwaltung.

### 1.3 Heutige Trennung, spätere Verschmelzung

- **Heute:** getrennte Deployments (`myqr24-home`, `myqr24-tag-app`).
- **Bedingungen für eine Verschmelzung:** identische Design-Tokens, identische Routing- und Sprachkonventionen, gemeinsame Komponentenbibliothek, keine widersprüchlichen CSP-/Caching-Regeln (9.6).
- Die Verschmelzung ist kein Ziel dieser Fassung; die Struktur wird aber darauf vorbereitet.

### 1.4 In Scope

1. Informationsarchitektur und URL-Map (3)
2. Referenzanalyse der echten Gathmo-Seiten (2)
3. Design-System, Tonalität, Sprachregeln (4)
4. Startseite S1–S14 inklusive Copy (5)
5. Menüpunkte als Zielseiten (6)
6. Login und Registrierung (7)
7. Sprache (8), Technik (9), SEO (10), Recht (11)
8. Akzeptanzkriterien (12), optionale Punkte (13), Entscheidungen (14), Umsetzung (15)

### 1.5 Out of Scope

- Detailtexte der Unterseiten (Preise, Blog, Tools, Für Unternehmen) – dort nur Struktur und Umfang
- Tarif-/Preismodell für myQR24 (Produktentscheidung)
- Zahlung, Warenkorb, TAG-Bestellung, White-Label-Partnerprogramm
- Google-Login, Magic Link, Passwort-Reset (nicht in Account-API v1, Kapitel 13)
- Inhalte der tag-app nach dem Login

---

## 2. Referenzanalyse Gathmo (verifiziert)

### 2.1 Sprachen und Sprachumschalter

**[S]** Die Website existiert in **acht Sprachen**, Deutsch ist **nicht** Standard:

| Code | Startseite | im Umschalter (Eigenname) |
| --- | --- | --- |
| `en` | `https://gathmo.com/` | English (Default, `x-default`) |
| `de` | `https://gathmo.com/de` | Deutsch |
| `fr` | `/fr` | Français |
| `es` | `/es` | Español |
| `it` | `/it` | Italiano |
| `nl` | `/nl` | Nederlands |
| `ja` | `/ja` | 日本語 |
| `nb` | `/nb` | Norsk bokmål |

- `link rel="alternate" hrefLang="…"` für alle acht Sprachen plus `x-default` → `/` **[S]**.
- Auch die **URL-Slugs sind übersetzt** (`/de/preise`, `/fr/tarifs`, `/de/so-funktionierts`, `/de/tools`) – es gibt also eine Slug-Map je Sprache, keine Textersetzung **[S]**.
- Markup des Umschalters **[S]**:

```html
<button type="button" aria-label="Sprache ändern: Deutsch"
        aria-haspopup="menu" aria-expanded="false">
  <svg><!-- Globus, 18×18, stroke 1.5 --></svg>
  <span lang="de">Deutsch</span>
  <svg class="chevron"><!-- Chevron, 14×14 --></svg>
</button>
```

- Der Umschalter ist **kein Link**, sondern ein Button mit Menü; das Menü wird per JavaScript geöffnet (im HTML nicht vorgerendert).
- **Die App ist sprachunabhängig davon:** `app.gathmo.com/login` liefert ohne Sprachpräfix Englisch, mit deutschem Browser Deutsch (Screenshot) – `/de/login` existiert **nicht** (`404`) **[S]**. Die App-Sprache folgt also Client-Einstellung/Browser, nicht der Website-URL.

### 2.2 Hauptnavigation **[S]**

```text
Gathmo | Wie es funktioniert | Preise | Über uns | Für Unternehmen | Blog | Gratis-Tools
                                                     [Globus] Deutsch v     Anmelden   [Registrieren]
```

| Label | Ziel | Anmerkung |
| --- | --- | --- |
| `Gathmo` (Wortmarke) | `/de` | Display-Schrift, `font-weight 700`, 20 px, `letter-spacing -0.02em` |
| `Wie es funktioniert` | `/de/so-funktionierts` | **nicht** `/de/wie-es-funktioniert` (404) |
| `Preise` | `/de/preise` | |
| `Über uns` | `/de/ueber-uns` | |
| `Für Unternehmen` | `/de/fuer-unternehmen` | |
| `Blog` | `/de/blog` | |
| `Gratis-Tools` | `/de/tools` | Label „Gratis-Tools“, Pfad „/tools“ |
| Sprache | Button, Menü | `aria-label="Sprache ändern: …"` |
| `Anmelden` | `https://app.gathmo.com/login` | Textlink (`mk-auth-link`) |
| `Registrieren` | `https://app.gathmo.com/signup` | gefüllter Button |

### 2.3 Header-Geometrie **[S]**

- Höhe **56 px**, `position: sticky`, `backdrop-filter: blur(12px)`, Hintergrund `color-mix(in srgb, var(--surface) 85%, transparent)`, Unterkante `1px var(--border)`.
- Innenbreite `max-width: 1120px`, Seitenabstand 24 px.
- Navigationslinks 14 px, `font-weight 500`, Farbe `var(--text-2)`, `padding: 10px 0`, Hover wechselt die Farbe (0,15 s).
- Alle Bedienelemente mit `min-height: var(--tap-min)` (Touch-Ziel).

### 2.4 Hero **[S]** – Originalwortlaut (DE)

| Element | Text |
| --- | --- |
| `h1` | `Jeder Gast.` / `Jede Erinnerung.` / `Ein Album.` (drei Zeilen, dritte Zeile kursiv) |
| Lead | `Gathmo ist eine QR-Code-App zum Teilen von Eventfotos: Jeder Gast lädt Fotos, Videos und Sprachnachrichten in ein privates Album hoch, ohne App-Download.` |
| Primär-CTA | `Kostenloses Event erstellen` → `https://app.gathmo.com/signup` |
| Sekundär-CTA | `So funktioniert es` → Anker `#how` |
| Häkchen-Zeile | `Kostenlos starten` · `Keine Kreditkarte nötig` · `In 2 Minuten bereit` |
| Karte, Eyebrow | `Die Hochzeit von` |
| Karte, Titel | `Sophie & Daniel` |
| Karte, Nutzenhinweis | `Teilen Sie Ihre Fotos, Videos und Sprachnachrichten mit uns` |
| Karte, QR-Anleitung | `Mit der Handykamera scannen` |
| Karte, Fußzeile | `Keine App · Keine Anmeldung · Tisch 5` |
| Bildunterschrift Desktop | `Diese Karte funktioniert. Scannen Sie sie mit dem Handy, und ein echtes Beispielalbum öffnet sich.` |
| Bildunterschrift Mobil | `Diese Karte funktioniert. Tippen Sie darauf, und ein echtes Beispielalbum öffnet sich.` |
| Karten-Link | `https://gathmo.com/album/showcase` – **echtes, funktionierendes Beispielalbum** |

**Wichtig:** Der Hero-Beweis ist kein Screenshot, sondern ein **klick- und scanbarer Link auf ein echtes Album**. Genau dieses Prinzip übernimmt myQR24 (5.3).

**Beobachtete Anrede in der Referenz:** gemischt – `Kostenlos starten` (neutral), `Teilen **Sie** Ihre Fotos` (Sie), FAQ `Du zahlst nur, wenn …` (du). myQR24 vereinheitlicht das (4.5).

### 2.5 Sektionsfolge der Startseite **[S]**

| # | Sektion | Überschrift / Kerninhalt (wörtlich) |
| --- | --- | --- |
| 1 | Header | siehe 2.2/2.3, sticky, 56 px |
| 2 | Hero | `Jeder Gast. Jede Erinnerung. Ein Album.` + Beweis-Karte (2.4) |
| 3 | Vertrauensleiste | `Genutzt von` + Logo-Reihe (monochrom) |
| 4 | Drei Schritte | `Drei Tipps vom QR-Code zur Erinnerung.` / `Was Ihre Gäste am Abend tun, und was Sie am Morgen danach öffnen.` → `Scannen` `Nach 3 Sekunden` `Gäste scannen den QR-Code auf ihrer Tischkarte oder tippen auf Ihren Event-Link. Keine App, kein Konto.` · `Festhalten` `Nach 9 Sekunden` `Sie fügen Fotos, Videos oder eine Sprachnachricht hinzu, direkt von ihrem eigenen Handy.` · `Bewahren` `Am Morgen danach` `Sie öffnen ein privates Album mit allem, was hochgeladen wurde. Die Originale laden Sie mit einem bezahlten Paket herunter.` |
| 5 | Problem-Block mit Chat-Mockup | Mockup: `Hochzeit Sophie & Daniel`, `38 Personen`, `Sonntag, 09:12`, Nachrichten (`Könnt ihr alle eure Fotos hier reinschicken?`, `3 Fotos · komprimiert`, `Ich habe die ganze Rede gefilmt, aber sie ist zu groß für den Chat`, `3 Wochen später`, `sorry, ist noch auf meinem Handy`), Karte `Beim nächsten Mal` mit `gathmo.com/album/showcase`, `Von 38 gelesen`. Headline: `Nie wieder Fotos hinterherlaufen am Morgen danach.` Absatz: `Komprimierte Bilder, eine Rede, die zu groß zum Verschicken ist, das Video vom tanzenden Opa, das niemand findet. Mit Gathmo legt jeder Gast noch während der Feier alles in ein Album.` Drei Punkte: `Keine App nötig` / `Ein Album für alle` / `Originalgröße. Keine Komprimierung.` + CTA |
| 6 | Albumseite (Deep Dive 1) | `Jedes Paket enthält Ihre eigene Albumseite.` + `Eine Seite, auf der Gäste alles ansehen, was geteilt wurde, Fotos, Videos und Sprachnachrichten, und Eigenes hinzufügen.` Mockup mit Browserzeile `9:41 take.gathmo.com`, Adresse `gathmo.com/album/showcase`, Button `Link kopieren`. Caption: `Das Album von Sophie & Daniel, so wie ihre Gäste es sehen: ein echtes Beispiel.` Button `Öffnen`. Bullets: `Öffnet sich in jedem Browser. Keine App, kein Konto, kein Warten.` · `Gäste speichern die Momente, die sie möchten, in voller Qualität.` · `Sie bestimmen, wer Ihr Album sehen kann.` · `Eigene Album-Designs stehen zur Wahl.` |
| 7 | Live-Element (Deep Dive 2) | `Der ganze Saal sieht das Album lebendig werden.` + `Freigegebene Momente erscheinen auf der Leinwand, sobald sie ankommen …` Hinweis: `Die Live-Fotowand ist ab dem Paket Celebrate enthalten.` Beispiel: `Silvester am 31. Dezember: die Mitternachtsfotos aller Gäste live auf den Fernseher bringen`. Live-Mockup mit Badge `Live`, `126`, Gastname, Uhrzeit |
| 8 | Anlässe | `Was auch immer Sie feiern.` + `Bringen Sie die Fotos aller Gäste zusammen: bei Hochzeiten, Geburtstagen, Partys und Firmenevents.` Vier Karten: `Hochzeiten` / `Hochzeitsfotos teilen, ohne App für Gäste.` · `Geburtstage` / `Fotos und Videos vom Geburtstag teilen.` · `Partys` / `Partyfotos teilen per QR-Code.` · `Unternehmen` / `Fotos teilen bei Firmenevents.` |
| 9 | Kundenstimmen | `Kundenstimmen` / `Gastgeber und Gäste, in ihren eigenen Worten` + Hinweis `Aus dem Englischen übersetzt` + **neun** Zitate mit Name, Anlass, Monat/Jahr |
| 10 | Preise | `Kostenlos starten. Einmal zahlen, pro Event.` + `Upgraden Sie nur, wenn Sie mehr brauchen: Bezahltarife ab 29 €, einmal pro Event. Kein Abo.` + vier Tarifkarten (2.7) + Link `Pläne vergleichen` |
| 11 | FAQ | `Fragen, beantwortet` + sechs Fragen (2.7.2) |
| 12 | Abschluss-CTA | `Ihr Event steht in zwei Minuten.` + `Ihr QR-Code ist fertig, bevor der erste Gast ankommt. Kostenlos starten, keine Kreditkarte nötig.` + `Kostenloses Event erstellen` + `Preise ansehen` + Micro-Zeile `Keine App für Gäste · Einmal zahlen, pro Event · Kein Abo` |
| 13 | Sticky-CTA-Leiste | fixiert (`home-f_sticky`), `Kostenlos starten · Keine Kreditkarte nötig` + Button `Kostenloses Event erstellen` |
| 14 | Footer | sieben Spalten + Tagline + `© 2026 Gathmo. gathmo.com` + `Cookie-Einstellungen` (2.8) |
| 15 | WhatsApp-Button | schwebend, `wa.me/61…` mit vorbefülltem Text `Hallo Gathmo, ich habe eine Frage.` (2.9) |

**Beobachteter Übersetzungsfehler der Referenz:** `Drei Tipps vom QR-Code zur Erinnerung.` heißt im Englischen `Three taps from a QR code to a memory.` – „taps“ wurde fälschlich zu „Tipps“. **[S]** myQR24 formuliert hier korrekt („Drei Schritte“).

### 2.6 Login und Registrierung der App **[S]**

`app.gathmo.com/login` (EN-Fassung; der deutsche Screenshot zeigt dieselbe Struktur):

| Bereich | Inhalt |
| --- | --- |
| Linke Spalte | Logo-Kachel `G` + Wortmarke `Gathmo`; Claim `A message from everyone who was there — in one album you keep forever.`; `No app for your guests. Just a QR code, and every angle of the day.`; `© 2026 Gathmo` |
| Rechte Spalte | Eyebrow `Welcome back` → Titel `Sign in to Gathmo` → `Pick up right where you left off.` |
| | Button `Continue with Google` |
| | Trenner `or with email` |
| | Felder `Email address`, `Password` (+ Link `Forgot password?`) |
| | Button `Sign in` |
| | `Email me a sign-in link instead` |
| | `Protected by encrypted sign-in. Privacy Policy.` |
| | `No account? Sign up` |

`app.gathmo.com/signup`:

| Bereich | Inhalt |
| --- | --- |
| Linke Spalte | `Everything your guests capture, in one album.` · `Guests scan the QR code on the table and add photos, videos and voice messages — no app, no account. Everything lands with you, in full resolution.` · `One album for everyone not forty group chats.` · `Photo, video and voice the speech, and the laughter after it.` · `Three steps. None of them for your guests.` → `1 Create your event`, `2 Share your QR code`, `3 Watch the album fill up` · `Already have an account? Sign in` |
| Formular | `Create your account` · `Start free. Your first event's QR code is ready in minutes.` · `Continue with Google` · `or with email` · `Your name` · `Email address` · `Password` mit Hinweis `At least 8 characters` · Button `Create account` · `No credit card needed.` · `By continuing you agree to our Terms and Privacy Policy.` · Marketing-Hinweis mit Abbestellmöglichkeit |

**Erkenntnis für myQR24:** Die Referenz bietet **Google-Login**, **Magic Link** und **Passwort-Reset**. Der Account-API-v1-Vertrag im Repo bietet **nichts davon** und **kein Namensfeld** **[R]**. Diese Lücke wird nicht durch UI-Platzhalter kaschiert, sondern in 7.7 und Kapitel 13 dokumentiert.

### 2.7 Preise und FAQ der Referenz **[S]**

#### 2.7.1 Tarife (einmalig pro Veranstaltung, kein Abo)

| Tarif | Preis | Claim | Kernleistungen |
| --- | --- | --- | --- |
| `Free` | `0 €` / `Für immer kostenlos` | `Teste Gathmo bei einer kleinen Veranstaltung.` | 60 Uploads · 5 GB · unbegrenzte Gäste · 30-Tage-Album · Video/Audio je 30 Sek. · kein Badge · **kein** Original-Download |
| `Essential` | `29 €` einmalig | `Jede Erinnerung, volle Qualität, dir zum Behalten.` | unbegrenzt · 50 GB · Originale als ZIP · 90 Tage · Video 5 Min. · Moderation |
| `Celebrate` („Am beliebtesten“) | `69 €` einmalig | `Das komplette Gästeerlebnis auf dem großen Bildschirm.` | alles aus Essential · 100 GB · Live-Fotowand · 6 Monate · Video 10 Min. · priorisierter Support |
| `Grand` („Alles inklusive“) | `89 €` einmalig | `Für den Tag, den du nur einmal bekommst.` | alles aus Celebrate · 250 GB · Live-Streaming · Sprachtranskripte · Kurzlink · 1 Jahr · Video 15 Min. |

Vergleichstabelle (Auszug der Zeilen): Uploads/Veranstaltung, Gäste, Videolänge, Audiolänge, Speicher, Albumdauer, QR-Code & Gästebereich, Original-Download (ZIP), Badge entfernt, Live-Fotowand, Livestreaming, Transkripte, Kurzlink, Einwilligung/Export/Löschung, Support-Stufe.

#### 2.7.2 FAQ (sechs Fragen, wörtlich)

1. `Gibt es wirklich einen kostenlosen Plan?` → `Ja: ein kostenloses Event mit 60 Foto- und Videouploads und einem 30-tägigen Album, kostenlos für immer. Keine Karte erforderlich. Du zahlst nur, wenn du unbegrenzte Uploads, längere Speicherung oder Live-Funktionen möchtest.`
2. `Müssen meine Gäste eine App herunterladen?` → `Niemals. Gäste scannen einen QR-Code oder tippen auf einen Link, und er öffnet sich direkt im Browser, keine Installation, kein Anmeldevorgang. Genau darum geht es.`
3. `Ist das ein Abonnement?` → `Nein: Gathmo ist einmalig pro Veranstaltung. …`
4. `Kann ich meine Fotos nach der Veranstaltung behalten?` → `Ja. Lade während der Aufbewahrungszeit alle Originale herunter. …`
5. `Wo werden meine Daten gespeichert?` → `Auf Servern in Phoenix, Arizona, die Medien bei Cloudflare. Betreiber ist eine deutsche Gesellschaft, deshalb gilt für die Verarbeitung die DSGVO …`
6. `Was, wenn ein Gast etwas hochlädt, das ich nicht möchte?` → `Du behältst die Kontrolle. Mit aktivierter Moderation erscheint nichts im Album, bevor du es freigegeben hast …`

**Achtung, nicht übernehmen:** Die Antwort auf Frage 5 nennt **Server in Phoenix, Arizona**. myQR24 nutzt Cloudflare mit eigener Regionswahl und darf keine US-Aussage kopieren; die Datenschutzantwort wird neu formuliert (11.3).

#### 2.7.3 Wiederkehrender „Das Extra“-Block

Auf mehreren Seiten identischer Block: `Das Extra` / `Deine Gäste bekommen das ganze Album, und können es herunterladen.` / `Fotos, Videos und Sprachnachrichten, alles auf einer Seite.` / `Gäste öffnen den Link und laden herunter, was sie wollen.` / `Öffentlich oder mit Passwort: du entscheidest.`

### 2.8 Footer der Referenz **[S]**

| Spalte | Inhalt (gekürzt) |
| --- | --- |
| Marke | `Gathmo` + Tagline `Eine Event-Media-Plattform für Fotos, Videos und Stimmen, die einen Moment ausmachen.` |
| `Produkt` | Wie es funktioniert · Preise · Funktionen · Live-Fotowand · Fotoaufgaben · Beste Fotobox-Apps |
| `Vergleichen` | 15 Vergleichsseiten (Guestpix, Kululu, Guestlense, voxu, GuestCam, Wedibox, qrFotos, Dropbox, Easy Wedding Album, Google Fotos, LifeOnRecord, QuickPix, White-Label, Handynachmietung, Fotobox) |
| `Gratis-Tools` | 14 Tools (Hashtag-Generator, Gästebuch-Fragen, Schild-Vorlage, QR-Generator, Fotocollage, Fotobox-Kostenrechner, Hochzeits-Kostenrechner, Tagesablauf, Checkliste, Gästeliste, Vorlagen, Sitzplan, Speicherbedarf, ROI-Rechner) |
| `Veranstaltungen` | Hochzeiten (+ 2 Unterseiten) · Geburtstage · Partys · Unternehmen (+ 2 Unterseiten) · Abschlussfeiern · Familientreffen · Verlobungsfeiern · Gruppenreisen · Gedenkseiten |
| `Unternehmen` | Über uns · Für Unternehmen · Blog · Hilfecenter · Häufige Fragen zu Hochzeitsfotos · Häufige Fragen zum Teilen von Fotos · FAQ: QR-Code zur Hochzeit |
| `Für Unternehmen` | Für Fotografen & Studios · Für kreative Agenturen & Eventagenturen · Für DJs, Planer & Locations · Für Fotoautomaten- & Verleihbetriebe · Für Corporate- & Inhouse-Teams · ROI-Rechner · Demo buchen |
| `Rechtliches` | Impressum · Datenschutz · Nutzungsbedingungen · DPA (AVV) |
| Fußzeile | `© 2026 Gathmo.` `gathmo.com` `Cookie-Einstellungen` |

**Bewertung:** Die Struktur zeigt eine reife SEO-Maschine (Vergleichs- und Anlass-Seiten). Sie ist aber **sehr breit** (über 60 Footer-Links) und sprengt für myQR24 in v1 den Rahmen. Übernommen wird die **Systematik** (Produkt / Zielgruppe / Rechtliches), nicht der Umfang (3.5).

### 2.9 WhatsApp, Cookie-Einstellungen und Sticky-CTA **[S]**

| Element | Beleg |
| --- | --- |
| WhatsApp | Schwebender Link auf `https://wa.me/61489996250?text=Hallo%20Gathmo%2C%20ich%20habe%20eine%20Frage.` – vorbefüllter Text, australische Nummer (`+61`), Label `WhatsApp` |
| Cookie-Einstellungen | Link im Footer (`Cookie-Einstellungen` / `Cookie preferences`) ⇒ es existiert ein Consent-Werkzeug |
| Sticky-CTA | Klasse `home-f_sticky` mit `home-f_stickyText` ⇒ fixierte Leiste mit Kurz-CTA und Button |
| Skip-Link | `Zum Inhalt springen` als erstes Element |

### 2.10 Schwächen der Referenz (bewusst nicht übernommen)

| Beobachtung | Konsequenz für myQR24 |
| --- | --- |
| Gemischte Anrede (`Sie` im Hero-Schild, `du` in FAQ und Preisen) | durchgängig **du** (4.5) |
| Übersetzungsfehler `Drei Tipps` (statt „taps/Schritte“) | korrekte deutsche Formulierung, Redaktionsschritt im Build-Prozess |
| Vergleichstabelle nennt die Spalte `Feiern` statt `Celebrate` | myQR24 nutzt **eigene, konsistente** Tarifnamen |
| Neun Kundenstimmen, alle `August 2026`, mit Hinweis `Aus dem Englischen übersetzt` | myQR24 zeigt **keine** Testimonials, solange keine echten, freigegebenen Zitate existieren (O-11) |
| „Server in Phoenix, Arizona“ plus DSGVO-Claim | myQR24 beschreibt die eigene, belegbare Architektur (11.3) **[R]** |
| Consent-Werkzeug nötig, weil Drittanbieter eingebunden sind | myQR24 bleibt trackerfrei → **kein** Banner nötig (11.1) |
| Website-Sprache ≠ App-Sprache (`app.gathmo.com` ohne Sprachpfad) | myQR24 gibt die Sprache explizit weiter (`?lang=de` bzw. `Accept-Language` auf der account-app) – Entscheidung D-6 |
| Blog-Seite 523 KB HTML | myQR24 rendert Listen serverseitig paginiert und schlank (9.4) |
| Footer mit > 60 Links | myQR24 startet mit 5 Spalten (3.5) |
| Live-Fotowand als Feature, das an einen Tarif gebunden ist | bei myQR24 gibt es kein Live-Feature; „Live“-Versprechen entfallen (5.7) |

---

## 3. Informationsarchitektur und URL-Map

### 3.1 Sprachmodell

- **Deutsch ist Ausgangssprache** für myQR24, liegt aber – wie in der Referenz **[S]** – unter einem Präfix: `/de`.
- Die Anzahl der Sprachen wird **nicht** von Gathmo übernommen (dort acht). myQR24 startet mit **einer** Sprache und hält die Struktur für Englisch offen (Entscheidung D-2/D-7).

```text
https://www.myqr24.com/                 -> 302 auf /de/
https://www.myqr24.com/de/              -> Startseite (kanonisch)
https://www.myqr24.com/de/preise        -> Unterseite
https://www.myqr24.com/en/…             -> vorbereitet, in v1 nicht öffentlich (404)
```

Regeln:

1. Genau eine Sprache hat je Pfad `200`; alle anderen Präfixe liefern `404`.
2. `<html lang>` folgt dem Präfix.
3. Selbstreferenzielles `canonical` plus `hreflang`-Alternates **nur für aktive** Sprachen und `x-default` auf `/de/…`.
4. Keine automatische Sprachweiche über Cookie, `Accept-Language` oder Geo (kein `Vary`, kein Cache-Split).
5. Sprache wird an die **account-app** weitergegeben (`?lang=de`), damit Anmelde- und Registrierungsseite nicht in einer anderen Sprache erscheinen als die Website (Fehler der Referenz, 2.10) – Entscheidung D-6.

### 3.2 URL-Map der öffentlichen Website

Die Slugs folgen der Logik der Referenz **[S]** (übersetzte deutsche Pfade, „Gratis-Tools“ heißt `/de/tools`):

| # | Pfad | Seite | v1 | Quelle |
| --- | --- | --- | --- | --- |
| 1 | `/` | Sprachweiche → `/de/` | ja | **[S/A]** |
| 2 | `/de/` | **Startseite** (Kapitel 5) | ja | **[S]** |
| 3 | `/de/so-funktionierts` | Ablauf in vier Schritten | ja | **[S]** |
| 4 | `/de/preise` | Pakete, Vergleich, FAQ | ja (Struktur) | **[S]** |
| 5 | `/de/tag-typen` | TAG-Typen/Produktklassen im Detail | ja | **[R/A]** |
| 6 | `/de/ueber-uns` | Mission, Team, Haltung | ja | **[S]** |
| 7 | `/de/fuer-unternehmen` | Organisationen, Partner, Demo | ja | **[S]** |
| 8 | `/de/fuer-unternehmen/demo-buchen` | Demo-Formular | ja | **[S]** |
| 9 | `/de/fuer-unternehmen/orte` | POI-/Community-TAGs (Pendant zu „Fotografen/DJs/Locations“) | v1.1 | **[S/A]** |
| 10 | `/de/blog` (+ `/de/blog/{slug}`) | Beiträge | v1.1 | **[S]** |
| 11 | `/de/tools` (+ `/de/tools/{slug}`) | Gratis-Tools | v1.2 | **[S]** |
| 12 | `/de/hilfe` | Hilfecenter/FAQ | v1.1 | **[S]** |
| 13 | `/de/gegenstaende`, `/de/orte`, `/de/organisationen`, `/de/erinnerungen` | Zielgruppen-/Anlass-Seiten (Pendant zu „Hochzeiten/Geburtstage/Partys/Unternehmen“) | v2 (SEO) | **[S/A]** |
| 14 | `/de/impressum` | Impressum | ja (Pflicht) | **[S]** |
| 15 | `/de/datenschutz` | Datenschutz | ja (Pflicht) | **[S]** |
| 16 | `/de/agb` | Nutzungsbedingungen/AGB | ja (Pflicht) | **[S]** |
| 17 | `/de/avv` | Auftragsverarbeitungsvertrag (DPA) | v1.1 (B2B) | **[S]** |
| 18 | `/de/kontakt` | Kontakt (Mailto oder Formular) | ja | **[A]** |
| 19 | `/robots.txt`, `/sitemap.xml` | technisch | ja | **[S]** |
| 20 | `/healthz` | Betriebsprüfung, JSON, `no-store` | ja | **[R]** |

**Nicht übernommen:** `/de/vergleich/*` (15 Seiten), `/de/beste/*`, Anlass-Seiten für Events. Für myQR24 sind das spätere SEO-Flächen, keine v1-Bausteine.

### 3.3 Anmelde- und Registrierungsziele **[R]**

| Aktion | Ziel |
| --- | --- |
| `Anmelden` (Header, Hero, Footer) | `{ACCOUNT_BASE_URL}/login?redirect_uri={APP_BASE_URL}/auth/callback&state=<nonce>&lang=de` |
| `Registrieren` / `TAG kostenlos erstellen` | `{ACCOUNT_BASE_URL}/register?redirect_uri={APP_BASE_URL}/auth/callback&state=<nonce>&lang=de` |
| Nach Login | `app.myqr24.com/auth/callback?code=…&state=…` → tag-app tauscht Code (`POST /api/v1/token`) |

- Staging: `account-staging.myqr24.com`, `app-staging.myqr24.com` **[R]**.
- Basis-URLs sind Konfiguration (`ACCOUNT_BASE_URL`, `APP_BASE_URL`), nicht im Template verdrahtet.
- `redirect_uri` muss in `APP_REDIRECT_URIS` der Account-App exakt allowlisted sein **[R]**.
- Die home-app setzt kein Cookie und liest keine Session.

### 3.4 Hauptnavigation (Desktop) **[S/A]**

```text
[myQR24]  Wie es funktioniert  Preise  Über uns  Für Unternehmen
                                     [Globus] Deutsch v   Anmelden   ( Registrieren )
```

| Label | Ziel | v1 |
| --- | --- | --- |
| `myQR24` | `/de` | ja |
| `Wie es funktioniert` | `/de/so-funktionierts` | ja |
| `Preise` | `/de/preise` | ja |
| `Über uns` | `/de/ueber-uns` | ja |
| `Für Unternehmen` | `/de/fuer-unternehmen` | ja |
| `Blog` | `/de/blog` | erst ab v1.1 sichtbar |
| `Gratis-Tools` | `/de/tools` | erst ab v1.2 sichtbar |
| Sprache | Button + Menü | ja (in v1 nur ein Eintrag → unsichtbar, 8.1) |
| `Anmelden` | account-app Login | ja |
| `Registrieren` | account-app Registrierung | ja |

- Layout wie Referenz: links Wortmarke, Mitte Menü, rechts Sprache + `Anmelden` (Textlink) + `Registrieren` (gefüllter Button) **[S]**.
- Sticky, 56 px, Blur-Hintergrund, `max-width: 1120px` (2.3) **[S]**.
- Mobil: Wortmarke + Sprache + Burger; Panel mit Menüpunkten und den beiden Auth-Aktionen.

### 3.5 Footer (myQR24, v1) **[A]**

| Spalte | Links |
| --- | --- |
| Marke | `myQR24` + Tagline `TAGs, die mit ihren Inhalten wachsen.` |
| Produkt | Wie es funktioniert · Preise · TAG-Typen · Hilfe (ab v1.1) |
| Zielgruppen | Gegenstände · Orte · Organisationen (ab v2) · Für Unternehmen |
| Unternehmen | Über uns · Blog (ab v1.1) · Kontakt |
| Rechtliches | Impressum · Datenschutz · AGB · AVV (ab v1.1) |
| Fußzeile | `© 2026 myQR24` · Sprachumschalter · **keine** Cookie-Einstellungen nötig (11.1) |

### 3.6 Anker-Konventionen

- Sekundär-CTA im Hero führt auf einen **Seiten-Anker** (`#so-funktionierts`), wie in der Referenz (`#how`) **[S]**.
- Weitere Anker: `#tag-vault`, `#lost-found`, `#chat`, `#gaestebuch`, `#check-in`, `#poi`, `#preise`, `#faq`.
- Anker-IDs sind stabil und werden in Tests geprüft (12.1).

---

## 4. Design-System, Tonalität und Sprachregeln

### 4.1 Farbtokens

Basis sind die im Repository bereits verwendeten Werte **[R]** (`apps/tag-app/src/styles.css`, `apps/tag-app/src/rendering/theme.ts`, `apps/platform-home/src/index.ts`):

| Token | Wert | Verwendung |
| --- | --- | --- |
| `--mq-green-900` | `#12372a` | Wortmarke, Headlines, aktive Links |
| `--mq-green-700` | `#24543e` | Akzentflächen, Icons |
| `--mq-green-600` | `#087a69` | Badges, Eyebrow |
| `--mq-bg` | `#eef1eb` | Seitenhintergrund |
| `--mq-bg-warm` | `#f7f3ec` | Rahmenflächen (Hero, Abschluss-CTA) |
| `--mq-surface` | `#ffffff` | Karten, Formularfelder |
| `--mq-text` | `#18221d` | Fließtext |
| `--mq-text-2` | `#59675f` | Sekundärtext, Navigationslinks (Referenz nutzt `var(--text-2)` **[S]**) |
| `--mq-border` | `#dbe1da` | 1-px-Rahmen |
| `--mq-cta` | `#000000` | Primärbutton (dunkle Pille, wie Referenz **[S]**) |
| `--mq-focus` | `#0b6bcb` | Fokusring |
| `--mq-tap-min` | `44px` | Mindesthöhe aller Bedienelemente (Referenz: `var(--tap-min)` **[S]**) |

Regel: Farbwerte stehen ausschließlich in `tokens.css`. Keine neuen Farben ohne Token.

### 4.2 Typografie

| Rolle | Schrift | Desktop / Mobil | Besonderheit |
| --- | --- | --- | --- |
| Display (Hero, Login) | Serifenschrift, z. B. `Fraunces` (SIL OFL) **[A]** | 64–76 / 36–40 px, `line-height 1.05` | letzte Zeile **kursiv**, wie Referenz **[S]** |
| Abschnitts-Headline | dieselbe Serifenschrift | 36–44 / 28–30 px | |
| Fließtext | `Inter` (im Repo **[R]**), Fallback `system-ui` | 16–18 / 16 px, `line-height 1.6` | max. 68 Zeichen |
| UI/Navigation | `Inter` | 14 px, `font-weight 500` (Referenz **[S]**) | |
| Wortmarke | Display-Serif, `700`, `20px`, `letter-spacing -0.02em` (Referenz **[S]**) | | |
| Eyebrow | `Inter` | 12–13 px | `letter-spacing .12em`, uppercase |

Schriften **self-hosted** (`/assets/fonts`, `woff2`, `font-display: swap`), kein Google-Fonts-CDN (11.1).

### 4.3 Komponenten

| Komponente | Regeln |
| --- | --- |
| `.btn-primary` | schwarze Pille (`border-radius 999px`), weiße Schrift, `height 52px`, Hover `#1a1a1a`, `:focus-visible`-Ring |
| `.btn-secondary` | Textlink, `text-decoration: underline`, `text-underline-offset: 4px` |
| `.frame` | 1 px `--mq-border`, `border-radius 4px`, Innenabstand 56/24 px – umschließt Hero und Abschluss-CTA **[S]** |
| `.card` | weiß, 1 px Rahmen, `border-radius 16px`, Schatten `0 4px 18px rgb(23 33 43 / 6%)` **[R]** |
| `.feature-card` | Icon 24 px, `h3`, zwei Sätze, optional Badge |
| `.step` | Nummer `01`–`04`, Titel, Zeitangabe (z. B. `Nach 3 Sekunden`), ein Satz **[S]** |
| `.checkline` | `✓ Text` in 14 px, `--mq-text-2`, Abstand 24 px, bricht auf Mobil um **[S]** |
| `.tag-proof` | Hero-Beweis-Karte mit QR (5.2.1) |
| `.mock` | Telefon-/Browser-Mockup (4.8) |
| `.logo-strip` | Logo-Reihe (S3, in v1 nicht belegt) |
| `.sticky-cta` | fixierte Leiste unten (S14) **[S]** |
| `.lang-switch` | Button + Menü, `aria-label="Sprache ändern: Deutsch"`, `aria-haspopup="menu"` **[S]** |
| `.accordion` | `<details>/<summary>`, Frage 600, Antwort 16 px, Trennlinie 1 px |
| `.note` | kursive Serifen-Bildunterschrift, `--mq-green-700` **[S]** |

### 4.4 Bildsprache

- **Echte Fotos** statt Stockpathos: Koffer mit TAG, Fahrradschloss, Schlüsselbund, Gipfelkreuz, Museumsschild, Hände beim Scannen.
- Formate: `avif` + `webp` + `jpg` über `<picture>`, `width`/`height` gesetzt, `loading="lazy"` außer Hero.
- Keine Text-im-Bild-Inhalte; alle Aussagen stehen im HTML.

### 4.5 Tonalität und Sprachregeln

1. **Anrede durchgängig „du“** – Abweichung zur Referenz, die `Sie` und `du` mischt (2.4) **[A]**.
2. Kurz, konkret, ohne Superlative („revolutionär“, „einzigartig“ sind untersagt).
3. Jede Aussage muss durch Architektur oder Domainregeln gedeckt sein **[R]**; keine Reichweiten-, Garantie- oder Verschlüsselungsversprechen ohne Beleg.
4. Keine Werbe-Aussage über Server-Standorte, außer sie ist für die Umgebung belegbar (11.3).
5. Deutsche Fachbegriffe: „TAG“, „TAG-Vault“ (bei erster Nennung erklärt), „Eigenschaften/Features“.
6. Zahlen als Ziffern, Währung `5,00 €`, Zeit „2 Minuten“.
7. Keine Ausrufezeichen außer in Zitaten.

### 4.6 Grafisches Leitmotiv

- Statt botanischer Illustrationen (Referenz **[S]**) nutzt myQR24 ein **QR-Raster-Motiv**: 1-px-Pixelblöcke in `--mq-border`, nur in Rahmenecken und auf der Login-Rechtsseite **[A]**.
- Inline-SVG, `aria-hidden="true"`, nie hinter Fließtext.

### 4.7 Responsive und Barrierefreiheit

- Breakpoints: `<= 640` (Mobil), `641–1024` (Tablet), `> 1024` (Desktop). Layout funktioniert **ohne JavaScript**.
- Header 56 px, Innenbreite `1120px` **[S]**; Touch-Ziele `>= 44px`.
- Kontrast min. 4.5:1; `prefers-reduced-motion` deaktiviert Bewegung.
- Semantik: `<header>`, `<nav>`, `<main>`, `<section aria-labelledby>`, `<footer>`; ein `<h1>` pro Seite; Skip-Link `Zum Inhalt springen` als erstes fokussierbares Element **[S]**.

### 4.8 Mockup-Komponenten (Chat, Album, TAG-Seite)

Die Referenz arbeitet mit **echten Mockups im HTML** (Chatverlauf, Browserfenster, Live-Wand) **[S]**. Regeln für myQR24:

| Regel | Begründung |
| --- | --- |
| Mockups sind **Illustration**, nie Beweis | Keine erfundenen Personen-, Orts- oder Zeitangaben, die wie echte Daten wirken |
| Personen in Mockups sind **fiktiv und gekennzeichnet** (z. B. Avatar-Initialen, kein Foto einer echten Person) | Datenschutz, Kennzeichnungspflicht |
| `aria-hidden="true"` für rein dekorative Mockups, aber ein **Textäquivalent** im Fließtext daneben | Screenreader-Nutzen |
| Kein `Live`-Badge, keine Zähler, keine Uhrzeiten, die Echtzeit suggerieren | Es gibt kein Live-Feature **[R]** |
| Mockup-Inhalte kommen aus einer Datenquelle im Build (JSON), nicht aus dem Template | spätere Übersetzbarkeit (8.2) |

---

## 5. Aufbau der Startseite (`/de/`)

Sektionsfolge. Sie **spiegelt die Reihenfolge der Referenz** (2.5), übersetzt auf TAG-Semantik. Nummern und `id`s sind normativ.

```text
S1  Header (sticky, 56 px)
S2  Hero im Rahmen + Beweis-Karte mit echtem TAG-QR
S3  Vertrauensleiste ("Genutzt von")            -> in v1 nicht belegt, D-9
S4  Drei Schritte                                (#so-funktionierts)
S5  Problem-Block mit Chat-Mockup
S6  Deep Dive 1: Deine TAG-Seite (TAG-Vault)     (#tag-vault)
S7  Deep Dive 2: Fund und Rückmeldung           (#lost-found)
S8  Was auch immer du taggst (vier Karten)
S9  TAG-Eigenschaften (sechs Karten)
S10 Sicherheit und Datenschutz (statt Kundenstimmen, O-11)
S11 Preis-Teaser
S12 FAQ                                          (#faq)
S13 Abschluss-CTA im Rahmen
S14 Sticky-CTA-Leiste
S15 Footer
S16 WhatsApp-Schaltfläche -> optional, Kapitel 13 (O-1)
```

### S1 – Header

| Aspekt | Festlegung | Quelle |
| --- | --- | --- |
| Inhalt | Wortmarke `myQR24`, Menüpunkte (3.4), Sprachumschalter, `Anmelden` (Textlink), `Registrieren` (Pille) | **[S]** |
| Höhe / Verhalten | 56 px, sticky, Blur-Hintergrund, Unterkante 1 px | **[S]** |
| Mobil | Wortmarke + Sprache + Burger; Panel mit Menü und Auth-Aktionen | **[S/A]** |
| A11y | `aria-label="Hauptnavigation"`, `aria-current="page"`, Skip-Link davor | **[S]** |

### S2 – Hero

```text
+----------------------------------------------------------------------+
| Jeder TAG.                                                           |
| Jede Information.        [ leicht gedrehtes Foto ]                   |
| Ein Scan.               +-----------------------------+              |
|                         | BEISPIEL-TAG                |              |
| myQR24 verbindet QR-    | Mein Reisekoffer            |              |
| und NFC-TAGs mit den    | Scanne den Code und sieh,   |              |
| Inhalten, die gerade    | was dieser TAG zeigt.       |              |
| gelten - ohne App.      |        [ QR-CODE ]          |              |
|                         | Mit der Handykamera scannen |              |
| ( TAG kostenlos erstellen ) | Keine App · TAG 4f7k2m  |              |
| So funktioniert es      +-----------------------------+              |
|                         Diese Karte funktioniert. Scanne sie ...     |
| v Kostenlos starten  v Keine Kreditkarte  v In 2 Minuten bereit      |
+----------------------------------------------------------------------+
```

**Copy [A]** (Struktur und Tonalität der Referenz **[S]**):

| Element | Text |
| --- | --- |
| `h1` | `Jeder TAG.` / `Jede Information.` / `Ein Scan.` (dritte Zeile kursiv) |
| Lead | `myQR24 verbindet QR- und NFC-TAGs mit den Inhalten, die gerade gelten: Du legst einmal fest, was der TAG zeigt – und änderst es jederzeit, ohne den TAG auszutauschen.` |
| Primär-CTA | `TAG kostenlos erstellen` → `{ACCOUNT_BASE_URL}/register…` |
| Sekundär-CTA | `So funktioniert es` → `#so-funktionierts` |
| Häkchen-Zeile | `Kostenlos starten` · `Keine Kreditkarte nötig` · `In 2 Minuten bereit` |
| Karte, Eyebrow | `BEISPIEL-TAG` |
| Karte, Titel | `Mein Reisekoffer` |
| Karte, Nutzenhinweis | `Scanne den Code und sieh, was dieser TAG zeigt.` |
| Karte, QR-Anleitung | `Mit der Handykamera scannen` |
| Karte, Fußzeile | `Keine App · Keine Anmeldung · TAG 4f7k2m` |
| Bildunterschrift Desktop | `Diese Karte funktioniert. Scanne sie mit dem Handy – und eine echte Beispielseite öffnet sich.` |
| Bildunterschrift Mobil | `Diese Karte funktioniert. Tippe darauf – und eine echte Beispielseite öffnet sich.` |
| `alt` des Fotos | `Ein Koffer mit einem myQR24-TAG am Griff` |

#### 5.2.1 Beweis-Karte (verbindlich)

- Der QR kodiert eine **echte, funktionierende** URL: `https://p.myqr24.com/t/{EXAMPLE_TAG_ID}` (Production) bzw. `https://s.myqr24.com/t/{EXAMPLE_TAG_ID}` (Staging) – Vorbild: `gathmo.com/album/showcase` **[S]**.
- `EXAMPLE_TAG_ID` ist Konfiguration, nicht im HTML. Fehlt sie, wird die Karte **ohne** QR und **ohne** „funktioniert“-Aussage gerendert.
- Zusätzlich ist der **Kartentitel ein Link** auf dieselbe URL (Mobil-Tipp, wie Referenz „Tippen Sie darauf“) **[S]**.
- QR: SVG, 200 × 200 px (Desktop) / 160 × 160 px (Mobil), Kontrastmodul min. 4 px, Ruhezone 4 Module, `role="img"` + `aria-label`.

#### 5.2.2 Rahmen

Der Hero liegt in `.frame` (1 px, 4 px Radius, 56/24 px Innenabstand) wie in der Referenz **[S]**; auf Mobil entfällt der Rahmen (Innenabstand 20 px).

### S3 – Vertrauensleiste (in v1 offen)

Die Referenz zeigt `Genutzt von` mit einer Logo-Reihe **[S]**. myQR24 hat **keine belegbaren Kundenlogos**; erfundene oder „Symbol“-Logos sind untersagt (4.5).

| Option | Bewertung |
| --- | --- |
| A – Sektion in v1 **weglassen** (Empfehlung) | keine unbelegte Aussage, kürzere Seite |
| B – Faktische Leiste statt Logos: `QR & NFC` · `Ohne Besucher-App` · `Inhalte jederzeit änderbar` · `PIN-Schutz möglich` | belegbar **[R]**, aber inhaltlich redundant zu S9 |
| C – Später echte Referenzen einsetzen | braucht Freigaben (O-11) |

Entscheidung: **A in v1**, Komponente wird vorbereitet (D-9).

### S4 – Drei Schritte (`#so-funktionierts`)

Vorbild: drei Schritte mit Zeitangabe **[S]**. Hier **drei** Schritte; die lange Fassung mit vier Schritten steht auf `/de/so-funktionierts` (6.1).

| # | Titel | Zeit | Text |
| --- | --- | --- | --- |
| 01 | `TAG anlegen` | `Nach 2 Minuten` | `Konto erstellen, TAG anlegen, Inhalte hinterlegen. Du entscheidest, ob der TAG öffentlich, PIN-geschützt oder geschlossen ist.` |
| 02 | `TAG anbringen` | `Nach 5 Minuten` | `Drucke den QR-Code oder nutze einen NFC-TAG und bringe ihn an Koffer, Fahrrad, Werkzeug oder Türschild an.` |
| 03 | `Scannen` | `Sofort` | `Wer scannt, sieht die aktuelle Seite: ohne App, ohne Konto. Was du danach änderst, gilt beim nächsten Scan.` |

- Unterzeile über den Schritten: `Was du am TAG zeigst, bestimmst du – heute und in einem Jahr.`
- Abschluss der Sektion: Textlink `Alle Schritte im Detail` → `/de/so-funktionierts`.

### S5 – Problem-Block mit Chat-Mockup

Vorbild: Der Chat-Verlauf, der die Nachfragerei zeigt **[S]**. Übertragung auf myQR24: **veraltete Informationen und verlorene Gegenstände**, nicht Eventfotos.

**Mockup (dekorativ, fiktiv, 4.8):** Telefon mit Nachrichtenverlauf

```text
[ Telefon-Mockup, fiktive Namen ]
  Fundmeldung · Koffer 4f7k2m
  D  Dienstag, 08:14
     Hallo, ich habe deinen Koffer am Gleis gefunden.
     Der TAG an der Schlaufe führt hierher.
  Ich 08:20
     Danke! Bitte am Schalter 2 abgeben.
  D 08:22
     Mache ich.
```

| Element | Text |
| --- | --- |
| `h2` | `Nie wieder Zettel, die niemand mehr liest.` |
| Absatz | `Ausgedruckte Telefonnummern am Koffer, ein Aufkleber mit einer Adresse von 2019, ein Türschild mit einer Nummer, die nicht mehr stimmt. Mit myQR24 trägt der TAG eine Seite, die du ändern kannst – ohne neuen Aufkleber, ohne neuen Druck.` |
| Punkt 1 | `Keine App beim Scan` – `Wer scannt, öffnet eine normale Webseite. Kein Download, kein Konto.` |
| Punkt 2 | `Inhalte jederzeit ändern` – `Der TAG bleibt, die Seite nicht: Du änderst Texte, Bilder und Hinweise, wann du willst.` |
| Punkt 3 | `Zugriff mit Bedacht` – `Öffentlich, PIN-geschützt oder geschlossen – du entscheidest pro TAG.` |
| CTA | `TAG kostenlos erstellen` |

### S6 – Deep Dive 1: Deine TAG-Seite (`#tag-vault`)

Vorbild: „Jedes Paket enthält Ihre eigene Albumseite“ mit Browser-Mockup und Caption **[S]**.

| Element | Text |
| --- | --- |
| `h2` | `Jeder TAG hat seine eigene Seite.` |
| Absatz | `Eine Seite, auf der alles steht, was der TAG zeigen soll: Texte, Bilder, Dokumente, Links. Besucher sehen sie im Browser, ohne App und ohne Konto.` |
| Mockup | Browserfenster, Adresszeile `p.myqr24.com/t/4f7k2m`, Button `Link kopieren` (dekorativ) |
| Caption | `Die Seite dieses TAGs, so wie sie beim Scan erscheint: ein echtes Beispiel.` |
| Button | `Beispiel öffnen` → `https://p.myqr24.com/t/{EXAMPLE_TAG_ID}` |
| Bullet 1 | `Öffnet sich in jedem Browser. Keine App, kein Konto.` |
| Bullet 2 | `Mehrere Blöcke: Text, Bilder, Links, Hinweise – in deiner Reihenfolge.` **[R]** |
| Bullet 3 | `Du bestimmst, wer die Seite sehen kann.` **[R]** |
| Bullet 4 | `Änderungen sind beim nächsten Scan sichtbar, ohne neuen TAG.` **[R]** |
| CTA | `TAG kostenlos erstellen` |

**Hinweis:** Die Referenz verspricht „Eigene Album-Designs“ **[S]**. Für myQR24 ist ein TAG-Theme-System vorhanden **[R]** (`theme.ts`), aber der Umfang (wie viele Designs, wer darf sie nutzen) ist nicht spezifiziert → in v1 **ohne** Design-Aussage.

### S7 – Deep Dive 2: Fund und Rückmeldung (`#lost-found`)

Vorbild: zweiter Deep Dive mit Gerät-Mockup und Tarif-Hinweis **[S]**. Bei myQR24 ersetzt **Lost & Found mit Chat** die Live-Fotowand – es gibt kein Live-Feature **[R]**.

| Element | Text |
| --- | --- |
| `h2` | `Der TAG meldet sich zurück.` |
| Absatz | `Wer deinen Gegenstand findet, scannt den TAG und schreibt dir über die TAG-Seite. Deine Telefonnummer bleibt verborgen – der Kontakt läuft über den TAG.` |
| Mockup | Fundmeldung wie in S5, hier größer und mit Antwort-Sprechblase |
| Bullet 1 | `Fund melden ohne Konto des Finders.` **[R]** |
| Bullet 2 | `Chat zwischen Finder und Besitzer, solange der TAG es erlaubt.` **[R]** |
| Bullet 3 | `Du kannst die Funktion pro TAG abschalten.` **[R]** |
| CTA | `TAG kostenlos erstellen` |

**Nicht zulässig:** Aussagen zu Erfolgsquoten („80 % kommen zurück“), zu Versicherungsschutz oder zu Polizeimeldungen. Es gibt dafür keine Belege.

### S8 – Was auch immer du taggst

Vorbild: vier Anlass-Karten mit einem Satz **[S]**. Übersetzung auf TAG-Träger:

| Karte | Titel | Text | Ziel (v2) |
| --- | --- | --- | --- |
| 1 | `Gegenstände` | `Koffer, Schlüssel, Fahrrad, Werkzeug: Der TAG sagt, wem es gehört und wie es zurückkommt.` | `/de/gegenstaende` |
| 2 | `Orte` | `Gipfel, Hütte, Museum, Türschild: Besucher lesen und hören, was den Ort besonders macht.` **[R]** | `/de/orte` |
| 3 | `Organisationen` | `Vereine, Schulen, Tourismus: viele TAGs, klare Rollen, ein Ansprechpartner.` **[R]** | `/de/organisationen` |
| 4 | `Erinnerungen` | `Gästebuch und Erinnerungen: Besucher hinterlassen etwas, das bleibt.` **[R]** | `/de/erinnerungen` |

- Überschrift: `Was auch immer du taggst.`
- Unterzeile: `Ein TAG, viele Möglichkeiten – du entscheidest, was er zeigt.`
- Bis v2 sind die Karten **nicht** verlinkt (kein 404 im Menü, 6.8).

### S9 – TAG-Eigenschaften (sechs Karten)

Das ist die myQR24-Entsprechung zu den Feature-Blöcken der Referenz. Alle Einträge sind im Repo spezifiziert **[R]**.

| # | Titel | Text | Badge | Anker |
| --- | --- | --- | --- | --- |
| 1 | `TAG-Vault` | `Deine Inhalte am TAG: Texte, Bilder, Dokumente, Links – als klare Seite für alle, die scannen.` | `Basis` | `#tag-vault` |
| 2 | `Lost & Found` | `Wer deinen Gegenstand findet, meldet sich über den TAG – ohne deine Telefonnummer zu sehen.` | `Gegenstände` | `#lost-found` |
| 3 | `TAG-Chat` | `Direkter Austausch zwischen Finder und Besitzer, solange der TAG es erlaubt.` | `Gegenstände` | `#chat` |
| 4 | `Gästebuch` | `Besucher hinterlassen Grüße und Erinnerungen; du entscheidest, was sichtbar wird.` | `Orte` | `#gaestebuch` |
| 5 | `Check-in & Sammlungen` | `Besuche werden zu Sammlungen: Gipfel, Hütten, Museen – ein Fortschritt, der bleibt.` | `Orte` | `#check-in` |
| 6 | `Öffentliche Orte` | `Autorisierte POI-TAGs für Gipfel, Hütten und Museen – mit Betreiber und Moderation.` | `POI` | `#poi` |

Regeln:

- Kein Feature wird über die Spezifikation hinaus versprochen (keine Verfügbarkeits- oder Preisaussage).
- Jede Karte verlinkt in v1 auf `/de/so-funktionierts#<anker>`, ab v1.1 auf eigene Feature-Seiten.
- Badges sind Zielgruppen-Marker, keine Statusanzeige.

### S10 – Sicherheit und Datenschutz (Position der Kundenstimmen)

Die Referenz hat an dieser Stelle **Kundenstimmen** **[S]**. Da für myQR24 keine echten, freigegebenen Zitate existieren, steht hier **Sicherheit und Datenschutz** – belegbar und für ein TAG-Produkt verkaufsrelevant.

| Aussage | Beleg |
| --- | --- |
| `Der Scan-Pfad kennt keine persönlichen Daten.` | Edge Router arbeitet mit minimaler Routing-Projektion **[R]** |
| `Fehlkonfigurationen liefern neutrale Antworten statt Daten.` | fail-closed-Regel **[R]** |
| `Öffentlich, PIN-geschützt oder geschlossen – pro TAG entschieden.` | `accessMode` **[R]** |
| `Konto und TAG-Inhalte liegen in getrennten Systemen.` | eigene account-app **[R]** |
| `Keine Werbe-Tracker, keine Marketing-Cookies auf dieser Seite.` | 11.1 **[A]** |

- `h2`: `Deine Daten, deine Entscheidung.`
- Abschlusslink: `Datenschutzerklärung` → `/de/datenschutz`.
- **Nicht zulässig:** Zertifikate, „DSGVO-garantiert“, Serverstandort-Aussagen ohne Beleg (4.5).

### S11 – Preis-Teaser

Vorbild: vier Tarifkarten mit Claim und Stichpunkten, ein „beliebt“-Marker **[S]**. myQR24 hat **noch kein Preismodell** (D-4), deshalb gilt:

- **Keine Zahlen** in v1, solange das Modell nicht entschieden ist (keine „ab“-Preise, keine Platzhalterpreise).
- Struktur: drei Karten für die Produktlogik, Preise erst mit D-4.

| Karte | Titel | Preiszeile (v1) | Stichpunkte | CTA |
| --- | --- | --- | --- | --- |
| 1 | `Kostenlos starten` | `0 €` | `Demo-TAG zum Testen` · `Selbstprint mit Konto` | `Kostenlos starten` |
| 2 | `Physischer TAG` | `Preis folgt` (bis D-4) | `Standard oder Premium` · `Lost & Found inklusive` | `Mehr erfahren` → `/de/preise` |
| 3 | `Für Organisationen` | `auf Anfrage` | `Serien-TAGs` · `Rollen und Kontingente` | `Kontakt aufnehmen` |

- Marker `Empfohlen` nur mit fachlicher Begründung, nicht als Marketingfloskel.
- Link `Alle Pakete ansehen` → `/de/preise`.
- Der Teaser darf **nicht** suggerieren, es gäbe ein Abo (Referenz: „einmalig, kein Abo“ **[S]**).

### S12 – FAQ (`#faq`)

Sechs Einträge, Struktur wie Referenz **[S]**, Inhalte auf myQR24 übertragen.

| # | Frage | Antwort |
| --- | --- | --- |
| 1 | `Brauche ich für den Scan eine App?` | `Nein. Wer scannt, öffnet eine normale Webseite im Browser – ohne App, ohne Konto.` **[R]** |
| 2 | `Kann ich den Inhalt später ändern?` | `Ja. Der TAG bleibt derselbe, du änderst nur, was er zeigt. Beim nächsten Scan ist die neue Fassung zu sehen.` **[R]** |
| 3 | `Ist das ein Abo?` | `Nein. Ein TAG wird einmal bezahlt; es gibt nichts wiederkehrend zu kündigen.` **[R/A]** (mit D-4 abgleichen) |
| 4 | `Können Fremde meine Daten sehen?` | `Nur, was du veröffentlichst. Du entscheidest je TAG zwischen öffentlich, PIN-geschützt und geschlossen.` **[R]** |
| 5 | `Wo liegen meine Daten?` | `Bei Cloudflare in der Region, die für dein Konto gilt; Kontodaten in der Datenbank deiner Region. Details in der Datenschutzerklärung.` **[R]** |
| 6 | `Was passiert, wenn jemand meinen Gegenstand findet?` | `Ein Scan zeigt deine Hinweise und optional den Fundmelder. Deine Telefonnummer wird nicht angezeigt.` **[R]** |

- Technik: `<details>/<summary>`, funktioniert ohne JS.
- Zusätzlich `FAQPage`-JSON-LD, deckungsgleich mit dem sichtbaren Text (10).

### S13 – Abschluss-CTA im Rahmen

| Element | Text |
| --- | --- |
| `h2` | `Dein TAG steht in zwei Minuten.` |
| Absatz | `Konto anlegen, TAG einrichten, anbringen – der QR-Code ist fertig, bevor du ihn brauchst. Kostenlos starten, keine Kreditkarte nötig.` |
| Primär-CTA | `TAG kostenlos erstellen` |
| Sekundär-CTA | `Preise ansehen` → `/de/preise` |
| Micro-Zeile | `Keine App für Besucher · Einmal zahlen, kein Abo` **[A]** (nur mit D-4 bestätigen) |

### S14 – Sticky-CTA-Leiste

Vorbild: fixierte Leiste am unteren Rand **[S]**.

| Aspekt | Festlegung |
| --- | --- |
| Inhalt | Kurztext `Kostenlos starten · Keine Kreditkarte nötig` + Button `TAG kostenlos erstellen` |
| Sichtbarkeit | ab 600 px Scroll, verschwindet, sobald S13 sichtbar ist (IntersectionObserver) |
| Ohne JS | Leiste bleibt unsichtbar (`display: none` im Grundzustand) – kein Layoutsprung |
| Mobil | Höhe 64 px, `bottom: max(0px, env(safe-area-inset-bottom))`, verdeckt S16 nicht (S16 ist mobil aus) |
| A11y | `role="region"` + `aria-label="Schnelleinstieg"`, Fokusreihenfolge nach dem Hauptinhalt |

### S15 – Footer

Vier Spalten (3.5), darunter `© 2026 myQR24` und der Sprachumschalter. Rechtliche Links in derselben Schriftgröße wie alle anderen Links.

### S16 – WhatsApp (optional)

Nicht in v1. Spezifikation und Bedingungen: Kapitel 13, O-1.

### 5.1 Sektionsmatrix

| Sektion | Inhaltstyp | Assets | Interaktion | Abhängig von |
| --- | --- | --- | --- | --- |
| S1 Header | Navigation | Wortmarke (SVG) | Burger, Sprachmenü | – |
| S2 Hero | Text + QR | 1 Foto, QR-SVG | Links | `EXAMPLE_TAG_ID` (D-10) |
| S3 Vertrauensleiste | – | – | – | **entfällt in v1** |
| S4 Drei Schritte | 3 Schritte | – | Anker | – |
| S5 Problem-Block | Text + Mockup | Mockup-Grafik | CTA | – |
| S6 TAG-Seite | Text + Mockup | Browser-Mockup | Link Beispiel-TAG | `EXAMPLE_TAG_ID` |
| S7 Lost & Found | Text + Mockup | Mockup-Grafik | CTA | – |
| S8 Was du taggst | 4 Karten | 4 Bilder (ab v2) | Links ab v2 | – |
| S9 Eigenschaften | 6 Karten | 6 Icons | Ankerlinks | – |
| S10 Sicherheit | 2 Spalten | – | Link Datenschutz | – |
| S11 Preise | 3 Karten | – | Links | D-4 |
| S12 FAQ | 6 Akkordeons | – | `<details>` | – |
| S13 Abschluss-CTA | Rahmen | – | Links | D-4 (Micro-Zeile) |
| S14 Sticky-CTA | Leiste | – | 1 Button | JS optional |
| S15 Footer | 4 Spalten | – | Links | – |

### 5.2 Länge und Scroll-Verhalten

- Ziel: Startseite bis zum Footer **≤ 8 Bildschirmhöhen** mobil (ohne aufgeklappte FAQ).
- Kein Karussell, kein Auto-Play, keine Pop-ups, kein Newsletter-Overlay (D-8).
- Genau **eine** fixierte Leiste (S14) plus Header (S1) – nicht mehr.

---

## 6. Die Menüpunkte im Detail

Die Struktur folgt den gelesenen Referenzseiten **[S]**. Für myQR24 wird jeweils der Umfang für v1 festgelegt; Detailtexte folgen je Seite.

### 6.1 Wie es funktioniert — `/de/so-funktionierts`

Referenz **[S]**: H1 `Wie Gathmo funktioniert`, Intro `Gästefotos per QR-Code sammeln geht in vier einfachen Schritten, vom leeren Event bis zum fertigen Album. Deine Gäste brauchen keine App, und du installierst nichts.` Danach vier nummerierte Schritte `01`–`04`.

| # | Referenztitel | Referenztext (Kern) | myQR24-Übertragung |
| --- | --- | --- | --- |
| 01 | `Erstelle dein Event` | `Vergib einen Namen, wähle Datum und Typ und den passenden Akzent für den Tag. Dein privates Dashboard ist in unter zwei Minuten fertig.` | `Lege deinen TAG an` – `Vergib einen Namen, wähle den TAG-Typ und die Zugriffsart. Deine TAG-Seite ist in unter zwei Minuten bereit.` |
| 02 | `Drucke deinen QR-Code aus` | `Lade druckfertige Tischkarten, ein A4-Schild oder ein Poster herunter. Der Code ist dynamisch …` | `Bring deinen TAG an` – `Drucke den QR-Code in der benötigten Größe oder nutze einen NFC-TAG. Der Code bleibt gültig, auch wenn sich der Inhalt ändert.` |
| 03 | `Gäste scannen und hochladen` | `Sie tippen auf den Code und es öffnet sich direkt im Browser …` | `Besucher scannen` – `Ein Scan öffnet die TAG-Seite im Browser: ohne App, ohne Konto. Bei PIN-Schutz fragt die Seite nach der PIN.` |
| 04 | `Moderieren & teilen` | `Du hast die letzte Kontrolle über jeden Upload. Kuratiere das Album …` | `Aktuell halten` – `Du änderst Inhalte, blendest Blöcke aus oder schaltest den TAG ab. Die Änderung gilt beim nächsten Scan.` |

Weitere Blöcke der Referenzseite:

- `Für jeden Anlass` / `Eine Plattform, fünf visuelle Sprachen` mit Deskriptoren (`Zeitlos, warm, golden.` …) → myQR24: **entfällt** (keine Event-Anlässe; Verweis auf S8).
- `Das Extra` → myQR24-Pendant: `Besucher sehen die TAG-Seite ohne Konto` · `Öffentlich, PIN-geschützt oder geschlossen – du entscheidest` · `Inhalte bleiben änderbar`.
- Preise-Teaser + `In zwei Minuten fertig.` als Abschluss-CTA.

### 6.2 Preise — `/de/preise`

Referenz **[S]**: H1 `Einfach, transparent Preisgestaltung`, Intro `Starte kostenlos und teile weiter. … ohne Abo, ohne versteckte Gebühren.` Danach vier Tarifkarten, die Tabelle `Alle Pläne im Vergleich` (16 Zeilen), sechs FAQ, der „Das Extra“-Block und ein Abschluss-CTA.

| Element | myQR24-Festlegung |
| --- | --- |
| H1 | `Einfach, transparent` / zweite Zeile kursiv `Preisgestaltung` **[A]** |
| Intro | `Starte kostenlos und entscheide später, ob du einen physischen TAG brauchst. Alles Wichtige steht vorher hier – ohne Abo, ohne versteckte Gebühren.` **[A]** |
| Karten | vier Karten wie Referenz, mit myQR24-Produktklassen, sobald D-4 entschieden ist |
| Vergleichstabelle | Zeilen: TAGs pro Konto · Inhalte/Blöcke · Medien je TAG · Laufzeit · Öffentliche Seite · PIN-Schutz · Lost & Found · Chat · Gästebuch · Check-in · POI-Status · Support |
| FAQ | sechs Fragen analog 2.7.2, TAG-spezifisch |
| „Das Extra“ | `Besucher sehen alles ohne Konto. Öffentlich oder mit PIN: du entscheidest.` |
| Abschluss | `Dein TAG ist in zwei Minuten fertig.` + `TAG kostenlos erstellen` + `Wie es funktioniert` |

**Regel:** Die Seite geht erst live, wenn alle Preiswerte belegt sind (D-4). Bis dahin ist der Menüpunkt nicht verlinkt (6.8) – kein „Preis folgt“ auf einer Preisseite.

### 6.3 Über uns — `/de/ueber-uns`

Referenz **[S]**:

| Block | Inhalt (wörtlich) |
| --- | --- |
| H1 | `Für die Momente, die bleiben sollen.` |
| Intro | `Gathmo ist eine QR-Code-App zum Teilen von Eventfotos: …` |
| Abschnitt 1 | `Die kleinen Dinge. Eure Lieblingsmenschen. Der Teil des Abends, den ihr verpasst habt.` + `Wir haben Gathmo entwickelt, um diese Erinnerungen aus Sicht eurer Gäste zusammenzubringen.` |
| Abschnitt 2 | `Ein kleines Team. Eine persönliche Idee. Ein Anlass. So viele Blickwinkel.` + `Die Fotos sind da. Bringen wir sie zusammen.` |
| Team | `Das Team` – zwei Personen mit Foto, Rolle, Bio |
| Werte | `Das, woran wir glauben` – `Einfach für eure Gäste.` / `Platz für jeden Blickwinkel.` / `Eure Feier, euer Album.` |
| Abschluss | `Eure nächste Feier. Alle Blickwinkel.` + `Starte dein kostenloses Event` |

**myQR24-Pflicht:** Team- und Firmenangaben (Namen, Rollen, Fotos) müssen vom Betreiber geliefert werden. Platzhalter oder erfundene Personen sind untersagt.

### 6.4 Für Unternehmen — `/de/fuer-unternehmen`

Referenz **[S]** mit drei Modellen:

| Modell | Preis | Zielgruppe | Leistungen |
| --- | --- | --- | --- |
| `Partner-Pakete` | `ab 29 € / Event` – 5 Events `195 €`, 10 `350 €`, 25 `725 €`, Einmalzahlung, Guthaben verfällt nie | `Fotografen & kleine Locations` | Album mit eigenem Logo, Live-Fotowand, kein Anbieter-Branding, 12 Monate online |
| `Agency` („Am beliebtesten“) | `199 € / Monat` bzw. `1.194 € / 6 Monate` oder `1.990 € / 12 Monate` | `Locations, Fotoboxen & Agenturen` | 100 % White-Label, 15 neue Events/Monat, 5 Teamplätze, getrennte Kundenmarken, 24 Monate |
| `Enterprise` | `Auf Anfrage` | `Agenturen & Großkonzerne` | unbegrenzt, unterzeichnete DPA, SLA, dedizierter Manager |

Weitere Blöcke: `Jedes neue Business-Konto startet mit einem kostenlosen Test-Event` · `Einrichtung` in vier Schritten (`1 · Marke etablieren`, `2 · Lade dein Team ein`, `3 · Events starten`, `4 · Rechnungen stellen & wachsen`) · `Eigene Marke` (WCAG-AA) · `API und Webhooks` · `DSGVO-native` · `Im Inhalt` (Leistungsumfang eines Events) · FAQ (sechs Fragen) · Demo-Formular mit `Vollständiger Name`, `Unternehmen`, `Dienst-E-Mail`, `Rolle` (Dropdown: Gründer/Inhaber, Produzent, Fotograf, Marketing, Betrieb, Sonstiges), `Nachricht`.

**myQR24-Übertragung (v1):**

| Modell | Preis | Zielgruppe | Leistungen | Status |
| --- | --- | --- | --- | --- |
| `Serien-Paket` | offen (D-4) | Vereine, kleine Betreiber | mehrere TAGs, eigene Verwaltung, kein Fremdbranding auf der TAG-Seite | geplant |
| `Organisation` | offen (D-4) | Tourismus, Museen, Kommunen | Rollen, Kontingente, POI-Betreiberstatus, Moderation | geplant |
| `Partner` | auf Anfrage | Agenturen, Verleih, Fotobox-Anbieter | White-Label-Prüfung, API-Zugang, AVV | später |

- v1-Seite enthält: H1, Intro, drei Karten **ohne Preise**, `Einrichtung` in vier Schritten (Marke → Team → TAGs → Abrechnung, soweit zutreffend), `Demo buchen` mit demselben Feld-Set, FAQ.
- Kein Self-Service-Checkout in v1.

### 6.5 Blog — `/de/blog` (v1.1)

Referenz **[S]**: Kategorien `Alle`, `Hochzeiten`, `Geburtstage`, `Partys`, `Unternehmen`, `Anleitungen`, `Für Unternehmen`, `Ratgeber`, `Vergleich`, `Geschichte`. Artikelkarten mit Titel, Teaser, Autor (`Martin Freiwald`), Datum und `6 Min. Lesezeit`.

| Aspekt | myQR24-Festlegung |
| --- | --- |
| Kategorien | `Alle`, `Gegenstände`, `Orte`, `Organisationen`, `Anleitungen`, `Ratgeber` |
| Karte | Titel, zwei Zeilen Teaser, Kategorie-Badge, Autor, Datum, Lesezeit |
| Technik | Markdown im Repo, Build-Zeit-Rendering, Paginierung ab 12 Beiträgen |
| Menüpunkt | erscheint erst ab dem ersten veröffentlichten Beitrag |

### 6.6 Gratis-Tools — `/de/tools` (v1.2)

Referenz **[S]**: H1 `Kostenlose Tools für alle, die ein Event planen`, Intro `Kleine, kostenlose Tools … Kein Konto, keine E-Mail, nichts zu installieren.`, Filter `Tool auswählen`, 14 Tools mit Zielgruppen-Label (`Für Paare`, `Für Gastgeber`, `Für Profis`) und ein Block `Hier anfangen`, der nach der Frage sortiert.

| myQR24-Tool (Vorschlag) | Zielgruppe | Nutzen | Belegbarkeit |
| --- | --- | --- | --- |
| `QR-Generator für eigene Links` | alle | QR als SVG/PNG in eigener Farbe herunterladen | unkritisch (keine TAG-IDs) |
| `TAG-ID-Prüfer` | alle | prüft, ob eine ID dem myQR24-Format entspricht (nur Format: Base36, Länge 6/8/10) | **[R]** |
| `Speicherbedarf-Rechner` | Organisationen | Medienmenge je TAG abschätzen | **[R]** |
| `Fundmeldungs-Textgenerator` | Gegenstände | Formulierung für die TAG-Seite | **[A]** |

**Verboten:** Werkzeuge, die TAG-IDs erzeugen, Ranges offenlegen oder Feistel-Werte clientseitig berechnen **[R]**. Kein Tool darf ein Konto voraussetzen.

### 6.7 Hilfe und FAQ-Seiten — `/de/hilfe` (v1.1)

Referenz **[S]** hat ein Hilfecenter plus drei FAQ-Sammlungen (`Häufige Fragen zu Hochzeitsfotos`, `Häufige Fragen zum Teilen von Fotos`, `FAQ: QR-Code zur Hochzeit`).

myQR24 v1: **eine** Seite `/de/hilfe` mit denselben sechs Fragen wie S12 plus Kontaktweg. Erst ab v1.1 eigene FAQ-Sammlungen je Zielgruppe.

### 6.8 Navigations-Zustände

| Zustand | Verhalten |
| --- | --- |
| Seite existiert noch nicht (v1) | Punkt fehlt in Navigation **und** Footer; der Pfad liefert `404` mit eigener Fehlerseite |
| Aktive Seite | `aria-current="page"`, Unterstrich 2 px |
| Hover | Farbe `--mq-green-900`, Unterstrich 1 px |
| Fokus | sichtbarer Fokusring, kein `outline: none` |
| Ankerlink aus S9 | springt auf `/de/so-funktionierts#<anker>`, Ziel muss existieren (Test, 12.1) |

---

## 7. Anmelden und Registrieren (Ende des Scopes)

### 7.1 Eigentümerschaft und Varianten

Das **Aussehen** ist hier verbindlich spezifiziert; über die **Auslieferung** entscheidet D-3.

| Variante | Beschreibung | Vorteil | Nachteil |
| --- | --- | --- | --- |
| **V1 (empfohlen, MVP)** | Seiten bleiben in der **account-app** (`account.myqr24.com/login`, `/register`, `/verify`); die home-app verlinkt nur. Das Layout aus 7.2 wird in der account-app-HTML-Oberfläche umgesetzt. | CSRF, Region, Cookies, Throttle, Mailversand sind bereits korrekt implementiert **[R]** | Gestaltung liegt in einem anderen Deployment |
| **V2 (später)** | Eigener Screen unter `app.myqr24.com/login` (gleiche Origin wie die tag-app) gegen die Account-JSON-API. | Ein Origin, ein Cookie, eine Bildsprache | Braucht Fassade/Proxy für das same-site-Cookie |

**Nicht zulässig:** Login-Formular auf `www.myqr24.com`, das `account.myqr24.com` mit `credentials: include` aufruft (Drittanbieter-Cookie). Ebenso unzulässig: API-Key oder Session-Token im Client **[R]**.

### 7.2 Layout (beide Screens)

Vorbild: die zweigeteilte Maske der Referenz **[S]** (Screenshot).

```text
+------------------------------------+--------------------------------------+
| [Logo] myQR24                      |   ( QR-Rastermotiv in den Ecken )    |
|                                    |                                      |
|                                    |        WILLKOMMEN ZURÜCK             |
|     ( Stimmungsfoto, dunkel )      |        Bei myQR24 anmelden           |
|                                    |        Mach genau dort weiter, ...   |
|     Ein TAG für alles, was         |                                      |
|     bleibt - an einem Ort,         |        [ E-Mail-Adresse           ]  |
|     der sich ändern darf.          |        [ Passwort            (o)  ]  |
|                                    |        (       Anmelden          )   |
|     Keine App für Besucher.        |        Geschützt ... Datenschutz     |
|     Nur ein Scan.                  |        Kein Konto? Registrieren      |
|                                    |                                      |
|  © 2026 myQR24                     |                                      |
+------------------------------------+--------------------------------------+
              50 %                                 50 %
```

| Aspekt | Festlegung |
| --- | --- |
| Spalten | 50/50 Desktop; ab `<= 900 px` entfällt die Bildspalte, Formular max. 420 px, vertikal zentriert |
| Links | Foto `cover` mit dunklem Verlauf, Logo oben links (Link auf `/de/`), Claim unten links, `© 2026 myQR24` |
| Rechts | `--mq-surface`, Innenabstand 32 px, Inhalt max. 420 px |
| Kopfzeile | keine Hauptnavigation, nur Logo und optionaler Sprachumschalter |
| `noindex` | `<meta name="robots" content="noindex,nofollow">` auf Login, Registrieren, Verify |
| Sprache | kommt aus `?lang=de` der Website (3.1, 2.10), nicht aus der URL der account-app |

### 7.3 Login-Screen

**Copy [A]** (Struktur wie Referenz **[S]**):

| Element | Text |
| --- | --- |
| Eyebrow | `WILLKOMMEN ZURÜCK` |
| `h1` | `Bei myQR24 anmelden` |
| Lead | `Mach genau dort weiter, wo du aufgehört hast.` |
| Region | Auswahl, nur wenn mehr als eine Region aktiv ist (7.5) |
| Feld 1 | Label `E-Mail-Adresse`, `type="email"`, `autocomplete="username"`, `inputmode="email"`, `required` |
| Feld 2 | Label `Passwort`, `type="password"`, `autocomplete="current-password"`, `required`; optional Schalter `Passwort anzeigen` (`aria-pressed`) |
| Primärbutton | `Anmelden` (volle Breite, schwarze Pille) |
| Fußnote | `Geschützt durch verschlüsselte Anmeldung.` + Link `Datenschutzerklärung` |
| Abschluss | `Kein Konto?` + Link `Registrieren` |
| **nicht** vorhanden | `Weiter mit Google`, `Passwort vergessen?`, `Stattdessen Anmeldelink per E-Mail` (7.8) – **keine** Platzhalter |

**Zustände:**

| Zustand | Darstellung |
| --- | --- |
| Leer | Button aktiv, Entscheidung fällt serverseitig |
| Fokus | 2 px `--mq-focus` |
| Ausgefüllt | Feld leicht hinterlegt (wie Referenz **[S]**) |
| Sendet | `Anmelden …`, `aria-busy="true"`, Felder `readonly`, Doppelklick blockiert |
| Fehler | Feld `aria-invalid="true"`, Meldung unter dem Formular in `role="alert"`, Fokus auf die Meldung |
| Erfolg | Weiterleitung auf `redirect_uri` mit Einmal-Code (7.7) |

**Fehlerabbildung (Account-API v1 → UI) [R]:**

| API-Code | Anzeige |
| --- | --- |
| `invalid_credentials` | `E-Mail-Adresse oder Passwort stimmt nicht.` (neutral) |
| `account_locked` | `Zu viele Versuche. Bitte warte einige Minuten und versuche es erneut.` |
| `rate_limited` | `Zu viele Anfragen. Bitte versuche es in ein paar Minuten erneut.` |
| `region_not_enabled` | `Diese Region ist derzeit nicht verfügbar. Bitte wähle eine andere.` |
| `origin_forbidden` | `Diese Seite darf sich hier nicht anmelden. Bitte öffne die Anmeldung über myQR24.` |
| `config_invalid` / `503` | `Die Anmeldung ist gerade nicht verfügbar. Bitte versuche es später erneut.` |
| Netzwerkfehler | wie `503` |

Meldungen nennen nie interne Details oder Datenbank-IDs **[R]**.

### 7.4 Registrieren

Die Referenz erfasst **Name, E-Mail und Passwort in einem Schritt** (Mindestlänge 8 Zeichen) **[S]**. Der Account-API-v1-Vertrag von myQR24 legt dagegen fest: **E-Mail → Aktivierungslink → Passwort** (Mindestlänge 10) **[R]**. Die Abweichung ist bewusst und wird nicht versteckt.

```text
Schritt 1  /register      nur E-Mail-Adresse (+ Region, Zustimmung)
                          POST /register        -> 202 pending_verification
Schritt 2  E-Mail         Aktivierungslink (48 h)
Schritt 3  /verify        Passwort setzen (min. 10 Zeichen) + Wiederholung
                          POST /verify-email    -> 200 verified
Schritt 4  /login         Hinweis "Dein Konto ist aktiv." und Anmeldung
```

**Copy Registrieren [A]:**

| Element | Text |
| --- | --- |
| Eyebrow | `NEU BEI MYQR24` |
| `h1` | `Konto erstellen` |
| Lead | `Ein Konto, ein TAG, alles Weitere später. Wir schicken dir einen Link, mit dem du dein Passwort festlegst.` |
| Feld | Label `E-Mail-Adresse` |
| Region | `Region` (7.5) |
| Zustimmung | Checkbox `Ich akzeptiere die AGB und die Datenschutzerklärung.` (beide verlinkt), Pflicht |
| Primärbutton | `Registrieren` |
| Abschluss | `Du hast schon ein Konto?` + Link `Anmelden` |
| Erfolgsseite | `Fast geschafft.` / `Wir haben dir eine E-Mail an {email} geschickt. Öffne den Link, um dein Konto zu aktivieren.` + Link `E-Mail erneut senden` |
| **nicht** vorhanden | `Weiter mit Google`, `Name`, `Passwort` im ersten Schritt, Marketing-Opt-in (7.8) |

**Copy Passwort setzen (`/verify`) [A]:**

| Element | Text |
| --- | --- |
| Eyebrow | `KONTO AKTIVIEREN` |
| `h1` | `Passwort festlegen` |
| Lead | `Wähle ein Passwort mit mindestens 10 Zeichen.` (Wert aus `PASSWORD_MIN_LENGTH`) **[R]** |
| Felder | `Passwort`, `Passwort wiederholen` |
| Regelanzeige | Hinweis auf Mindestlänge, keine Stärke-Prozentanzeige |
| Primärbutton | `Konto aktivieren` |
| Fehler | `token_invalid` → `Dieser Link ist ungültig.` · `token_expired` → `Dieser Link ist abgelaufen. Fordere einen neuen an.` · `token_used` → `Dieser Link wurde bereits verwendet. Melde dich an.` · `weak_password` → `Das Passwort ist zu kurz.` · `account_exists` → `Für diese Adresse gibt es bereits ein Konto.` **[R]** |

Regeln: Die Antwort auf `/register` ist **immer neutral**; nach Aktivierung führt der Link auf `/login?activated=1` mit `Dein Konto ist aktiv. Du kannst dich jetzt anmelden.` **[R]**

### 7.5 Region-Auswahl

- Ein Konto gehört zu **genau einer** Region, kein Fallback **[R]**.
- `<select>` mit Regionen aus `GET /regions`, Vorauswahl `workerRegion` **[R]**.
- Bei nur einer aktiven Region wird die Auswahl **nicht** angezeigt (hidden-Feld) **[A]**.
- Sprache und Region sind unabhängig.

### 7.6 Anbindung an die Account-API v1 **[R]**

Alle Aufrufe an `{ACCOUNT_BASE_URL}{API_BASE_PATH}`, `content-type: application/json`, `cache-control: no-store`, CSRF-Double-Submit (`GET /csrf` → Header `x-csrf-token` + Cookie).

| UI-Aktion | Endpunkt | Request | Erfolg | Fehler |
| --- | --- | --- | --- | --- |
| Regionen | `GET /regions` | – | `200 { workerRegion, regions }` | – |
| CSRF | `GET /csrf` | – | `200 { csrf_token }` | `503 config_invalid` |
| Registrieren | `POST /register` | `email`, `region`, `redirect_uri`, `state` | `202 pending_verification` | `invalid_email`, `invalid_redirect_uri`, `region_not_enabled`, `rate_limited` |
| Mail erneut | `POST /resend-verification` | `email`, `region` | `202 pending_verification` | `rate_limited` |
| Passwort setzen | `POST /verify-email` | `token`, `password`, `region` | `200 verified` | `token_invalid`, `token_expired`, `token_used`, `weak_password`, `account_exists` |
| Anmelden | `POST /login` | `email`, `password`, `region` | `200 authenticated` | `invalid_credentials`, `account_locked`, `rate_limited` |
| Code tauschen | `POST /token` | `code`, `redirect_uri` | `200 authenticated` | `code_invalid`, `code_expired`, `code_used`, `invalid_redirect_uri` |
| Session | `GET /session` | – | `200 authenticated` + `user` | `unauthorized`, `region_unavailable` |

Pflichten der home-app (Variante V1): `redirect_uri` und `state` werden **beim Klick** erzeugt, `state` im `sessionStorage` gespeichert und von der Ziel-App geprüft **[A]**.

### 7.7 Übergabe an die tag-app

```text
home-app  ->  account.myqr24.com/login?redirect_uri=https://app.myqr24.com/auth/callback&state=<nonce>&lang=de
account   ->  app.myqr24.com/auth/callback?code=<einmalcode>&state=<nonce>
tag-app   ->  POST {ACCOUNT_BASE_URL}/api/v1/token  { code, redirect_uri }
tag-app   ->  Session, dann Weiterleitung in die TAG-Verwaltung
```

- Der Einmal-Code lebt 60 s (`AUTH_CODE_TTL_SECONDS`) **[R]** – keine Zwischenseiten dazwischen.
- Die home-app ist am Rückweg nicht beteiligt und hält keinen Zustand.
- Fehlgeschlagener Tausch (`code_expired`, `code_used`): `Die Anmeldung ist abgelaufen. Bitte melde dich erneut an.` mit Link auf `/de/anmelden` **[A]**.

### 7.8 Nicht im MVP – mit Begründung

| Element der Referenz **[S]** | Status myQR24 | Begründung / Bedingung |
| --- | --- | --- |
| `Weiter mit Google` | **nicht in v1** | In Account-API v1 nicht implementiert, nur Schema vorbereitet **[R]** → O-2 |
| `Stattdessen Anmeldelink per E-Mail` (Magic Link) | **nicht in v1** | Kein Magic-Link im Vertrag **[R]** → O-3 |
| `Passwort vergessen?` | **nicht in v1** | Kein Passwort-Reset im Vertrag **[R]** → O-4 |
| `Your name` im Formular | **nicht in v1** | Es gibt kein Namensfeld im Konto **[R]** → O-12 |
| Passwort sofort bei Registrierung | **nein** | myQR24 setzt das Passwort erst über den Aktivierungslink **[R]** |
| Marketing-Hinweis (`occasional tips … unsubscribe`) | **nein** | myQR24 versendet keine Marketingmails; der Hinweis wäre irreführend |
| „Angemeldet bleiben“ | **nein** | Session-TTL ist Serverkonfiguration (`SESSION_TTL_SECONDS`) **[R]** |

**Regel:** Fehlt ein Element, wird es **nicht** als Platzhalter gezeigt. Ein sichtbarer, nicht funktionierender Google-Button ist untersagt (4.5).

---

## 8. Sprache und Spracheinstellung

### 8.1 Umfang

| Aspekt | Referenz **[S]** | myQR24 v1 |
| --- | --- | --- |
| Sprachen | 8 (`en`, `de`, `fr`, `es`, `it`, `nl`, `ja`, `nb`) | **1** (`de`) |
| Default | `en` unter `/`, `x-default` → `/` | `/` → `302 /de/` |
| Slugs | übersetzt (`/de/preise`, `/fr/tarifs`) | übersetzt, aber nur `de` aktiv |
| Umschalter | Button + Menü, `aria-label="Sprache ändern: Deutsch"` | eingebaut, aber **unsichtbar**, solange nur eine Sprache aktiv ist |

Regel: Der Umschalter erscheint ab **zwei** aktiven Sprachen. Ein Menü mit einem einzigen Eintrag ist ein UX-Fehler und wird nicht ausgeliefert.

### 8.2 Markup (übernommen)

```html
<button type="button" aria-label="Sprache ändern: Deutsch"
        aria-haspopup="menu" aria-expanded="false">
  <svg aria-hidden="true"><!-- Globus --></svg>
  <span lang="de">Deutsch</span>
  <svg aria-hidden="true"><!-- Chevron --></svg>
</button>
```

Ergänzend für myQR24 (Barrierefreiheit und Funktion ohne JS):

- Das Menü ist ein `<details>`-Element mit Linkliste – im Gegensatz zur Referenz, die JavaScript benötigt **[S]**.
- Aktive Sprache: `aria-current="true"` plus Häkchen.
- Einträge zeigen **Eigennamen** (`Deutsch`, `English`).
- Wechsel führt auf denselben Pfad in der Zielsprache über eine **Slug-Map** (`de.preise` → `en.pricing`), nicht über Textersetzung.
- Fehlt die Zielseite in der Zielsprache, wird der Eintrag nicht angeboten.

### 8.3 Sprache an die App weitergeben

Fehler der Referenz, den myQR24 vermeidet: `app.gathmo.com/login` ignoriert die Website-Sprache (2.1). myQR24 gibt `?lang=de` an Login und Registrierung weiter (3.3); die account-app nutzt diesen Parameter, sonst `Accept-Language`, sonst Deutsch.

### 8.4 Schlüssel und Inhalte

```text
apps/home-app/content/de/…      Inhalte je Sprache (Markdown + Frontmatter)
apps/home-app/content/en/…      vorbereitet, in v1 leer
```

- Textschlüssel in Punktnotation (`home.hero.title`, `auth.login.title`, `nav.pricing`).
- Fehlt ein Schlüssel, **bricht der Build ab** (kein stiller Fallback).
- Zahlen/Daten/Währung über `Intl` mit `de-DE`.

### 8.5 SEO-Sprachsignale

```html
<html lang="de">
<link rel="alternate" hreflang="de" href="https://www.myqr24.com/de/preise" />
<link rel="alternate" hreflang="x-default" href="https://www.myqr24.com/de/preise" />
```

- `hreflang` nur für aktive Sprachen; keine `en`-Alternates, solange `/en/…` `404` liefert.
- Keine Sprachweiche per `Accept-Language` (kein `Vary`, kein Cache-Split).

---

## 9. Technische Umsetzung der home-app

### 9.1 Ausgangslage

`apps/platform-home` ist ein einzelner Cloudflare Worker (`src/index.ts`): liefert HTML für `www.myqr24.com/`, erlaubt nur `GET`/`HEAD`, sonst `404`, setzt eine feste CSP und `cache-control: public, max-age=300, s-maxage=3600`, gebunden über die Route `www.myqr24.com/*` **[R]**.

Das trägt keine Startseite mit Bildern, Schriften, Unterseiten, `sitemap.xml` und 14 Sektionen. Die home-app beerbt diesen Worker.

### 9.2 Zielbild

| Aspekt | Festlegung |
| --- | --- |
| Auslieferung | **Cloudflare Pages**-Projekt `myqr24-home` mit zur Build-Zeit vorgerendertem HTML (analog zum Pages-Deployment der tag-app) **[R]** |
| Rendering | Node-Build-Skript (`scripts/build.mjs`) rendert Markdown + Layout-Templates nach `dist/` |
| Client-JS | minimal und optional (Burger, Sprachmenü-Vorbelegung, Sticky-CTA per IntersectionObserver); Seite funktioniert ohne JS |
| Redirects | `dist/_redirects`: `/ /de/ 302`, `/de/anmelden`, `/de/registrieren` |
| Header | `dist/_headers`: CSP, `referrer-policy`, `x-content-type-options`, `permissions-policy`, Cache-Regeln |
| Domains | Production `www.myqr24.com`, Staging Pages-Preview bzw. `www-staging.myqr24.com` |
| Alternative | Bleibt es beim Worker, wird `platform-home/src/index.ts` zum Router mit Templates ausgebaut (kein Build-Schritt, Inhalte im Code) – Entscheidung D-5 |

### 9.3 Repo-Struktur

```text
apps/home-app/
  docs/Startseite-Spezifikation.md      <- dieses Dokument
  assets/screenshots/                  <- Referenz-Screenshots (nicht deployen)
  content/de/                          <- Seiteninhalte (Markdown + Frontmatter)
  content/en/                          <- vorbereitet
  public/                              <- fonts/, img/, favicon, robots.txt
  src/layout/                          <- Header, Footer, Frame, Cards, Mockups
  src/pages/                           <- je Seite ein Template
  src/styles/                          <- tokens.css, base.css, components.css
  scripts/build.mjs                    <- erzeugt dist/ inkl. sitemap.xml
  test/                                <- HTML-, Link- und A11y-Tests
  wrangler.toml
  package.json                         <- @myqr24/home-app
```

- npm-Workspace `apps/*` deckt die App automatisch ab **[R]**.
- Wurzel-Skripte ergänzen: `dev:home`, `build:home`, `test:home`, `deploy:home:staging`, `deploy:home`.

### 9.4 Header, Security, Caching

| Regel | Wert |
| --- | --- |
| CSP | `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` |
| HTML-Cache | `public, max-age=0, must-revalidate` |
| Asset-Cache | `public, max-age=31536000, immutable` (Dateiname mit Hash) |
| `x-content-type-options` | `nosniff` |
| `referrer-policy` | `strict-origin-when-cross-origin` |
| `permissions-policy` | `camera=(), microphone=(), geolocation=()` |
| Methoden | `GET`/`HEAD`, sonst `405` mit `allow: GET, HEAD` **[R]** |
| `/healthz` | `200 {"status":"ok"}`, `no-store` |

**Performance-Ziel** (Referenzblog mit 523 KB HTML zeigt, wie es nicht laufen soll **[S]**): Startseite ≤ 120 KB HTML gzip, ≤ 20 KB JS gzip, LCP ≤ 2,5 s mobil (12.5).

### 9.5 Migration von `platform-home`

1. Pages-Projekt `myqr24-home` anlegen, `www.myqr24.com` als Custom Domain binden.
2. Route `www.myqr24.com/*` in `apps/platform-home/wrangler.toml` **entfernen**, sonst gewinnt der alte Worker.
3. Alten Worker bis zur Abnahme unter einer internen Route (`platform-home-preview.…`) erreichbar lassen.
4. `www` → `myqr24.com`-Weiterleitung (Apex) bei Cloudflare konfigurieren; Zertifikate prüfen.
5. Nach Abnahme `apps/platform-home` als veraltet markieren (nicht löschen, bis die Startseite produktiv abgenommen ist).

### 9.6 Vorbereitung der späteren Verschmelzung mit der tag-app

1. **Ein Token-Satz:** `tokens.css` enthält dieselben Variablen wie `apps/tag-app/src/styles.css` (4.1); Abweichungen sind ein Fehler.
2. **Komponenten ohne Framework:** jede Sektion ist eine Funktion, die ein HTML-Fragment liefert (`renderHero(data)`), ohne globalen Zustand – mechanisch nach React/TSX übertragbar.
3. **Keine absoluten App-URLs im Markup:** Ziele kommen aus Konfiguration.
4. **Gleiche Header-Regeln:** CSP, Caching und Methoden werden bei der Verschmelzung nicht neu verhandelt.
5. **Gleiche Testform:** HTML-Struktur-Tests laufen nach dem Umzug unverändert weiter.
6. **Mockups als Daten:** Mockup-Inhalte liegen in JSON, damit sie in React ohne Copy-Paste übernommen werden können (4.8).

---

## 10. SEO, Metadaten, Social-Vorschau

Die Titel der Referenz folgen klaren Mustern **[S]**, die myQR24 übernimmt:

| Referenzmuster | Beispiel **[S]** |
| --- | --- |
| Marke + Nutzen + Zielgruppe | `Gathmo: QR-Event-Foto-Sharing-App für jeden Gast` |
| Seite: Untertitel | `Über Gathmo: Die Menschen hinter euren Erinnerungen` |
| Marke + Leistungsversprechen | `Gathmo-Preise: einfache, transparente Tarife` |
| Tool-Liste + Marke | `Kostenlose Tools für Hochzeit & Event \| Gathmo` |
| Blog: Thema + Nutzen | `Event Photo Sharing Blog: QR-Alben & Gästefotos \| Gathmo` |

| Element | Festlegung myQR24 |
| --- | --- |
| `<title>` Startseite | `myQR24: QR- und NFC-TAGs mit Inhalten, die mitwachsen` **[A]** (≤ 60 Zeichen prüfen) |
| `meta description` | `Ein TAG für alles, was ein Gegenstand, ein Ort oder ein Projekt zeigen soll: Inhalte jederzeit ändern, ohne App beim Scan, Zugriff optional mit PIN.` **[A]** (≤ 160 Zeichen) |
| `canonical` | selbstreferenziell, absolute URL |
| Open Graph | `og:title`, `og:description`, `og:image` (1200 × 630), `og:type=website`, `og:locale=de_DE` |
| Twitter/X | `summary_large_image` |
| Strukturierte Daten | `Organization`, `WebSite`, `FAQPage` (S12), `BreadcrumbList` auf Unterseiten |
| `sitemap.xml` | nur `200`-Seiten, `lastmod` aus dem Build |
| `robots.txt` | `User-agent: *` / `Allow: /` / `Sitemap: …`; Auth-Seiten zusätzlich `noindex` |
| Überschriften | genau ein `h1`, dann `h2` je Sektion, `h3` innerhalb |
| Bilder | sprechende Dateinamen, `alt` vorhanden |
| Links | intern relativ, extern `rel="noopener"` |

**Regel:** Kein Text ausschließlich im Bild – weder Headline noch CTA noch Preis.

---

## 11. Datenschutz und rechtliche Anforderungen

### 11.1 Trackerfreie Grundentscheidung

1. Keine Marketing-Cookies, keine Tracker, kein Pixel auf der Startseite **[A]**.
2. Keine eingebetteten Drittanbieter-Ressourcen (Fonts, Icons, Karten, Videos) – alles aus dem eigenen Origin (4.2).
3. Damit **kein Cookie-Banner** nötig. Die Referenz hat `Cookie-Einstellungen` im Footer **[S]**; myQR24 dokumentiert im Footer stattdessen, dass keine Cookies gesetzt werden.
4. Formulardaten gehen ausschließlich an die account-app; die home-app speichert sie nicht **[A]**.
5. Server-Logs datensparsam, keine Verknüpfung mit Konten.

### 11.2 Pflichtseiten (aus der Referenz übernommen) **[S]**

| Seite | Inhalt (mindestens) |
| --- | --- |
| `/de/impressum` | Anbieter, Anschrift, Vertretung, Kontakt, Umsatzsteuer-ID falls vorhanden, Verantwortlicher für Inhalte |
| `/de/datenschutz` | Verantwortlicher, Zwecke, Rechtsgrundlagen, Empfänger (Cloudflare, Mailversand), Speicherdauer, Rechte, Beschwerderecht, Hosting |
| `/de/agb` | Vertragsschluss, Preise, Lieferung, Widerruf, Laufzeiten, Haftung |
| `/de/avv` (ab v1.1) | Auftragsverarbeitung für B2B-Kunden (Referenz: „DPA“) **[S]** |

Alle aus jedem Footer erreichbar. Texte sind juristisch zu prüfen; dieses Dokument liefert die Struktur.

### 11.3 Daten- und Hosting-Aussagen

- Die Referenz schreibt `Auf Servern in Phoenix, Arizona, die Medien bei Cloudflare` **[S]**. **Diese Aussage darf nicht übernommen werden.**
- myQR24 formuliert belegbar **[R]**: `TAG-Inhalte werden über Cloudflare ausgeliefert; Kontodaten liegen in der Datenbank der Region, die du bei der Registrierung wählst.`
- Keine Aussage zu Jurisdiktionen, Zertifizierungen oder „DSGVO-Garantie“.

### 11.4 Barrierefreiheit

- Ziel: WCAG 2.2 AA; geprüft mit Tastatur, Screenreader (VoiceOver/NVDA), `prefers-reduced-motion`, Zoom 200 %.
- Erklärung zur Barrierefreiheit: juristisch klären (BFSG), nicht Teil von v1 **[A]**.

---

## 12. Akzeptanzkriterien

### 12.1 Struktur und Inhalte

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-01 | `/de/` liefert `200` mit genau einem `h1`: „Jeder TAG. Jede Information. Ein Scan.“ | HTML-Test |
| AC-02 | Sektionen S1–S15 erscheinen in der festgelegten Reihenfolge (S3 darf fehlen) | HTML-Test |
| AC-03 | Alle sechs TAG-Eigenschaften (S9) sind vorhanden und ihre Anker existieren | HTML-Test |
| AC-04 | Primär-CTA führt auf `{ACCOUNT_BASE_URL}/register` mit `redirect_uri`, `state`, `lang=de` | Klick-Test |
| AC-05 | „Anmelden“ führt auf `{ACCOUNT_BASE_URL}/login` mit denselben Parametern | Klick-Test |
| AC-06 | Kein Menü- oder Footer-Link führt auf `404` | Link-Crawler |
| AC-07 | Keine Aussage widerspricht den Repo-Spezifikationen (Preise, Laufzeiten, Features) | Review |
| AC-08 | Alle Anker aus S9 existieren auf `/de/so-funktionierts` | Test |
| AC-09 | Kein Platzhalter-Button (`Google`, `Passwort vergessen?`, `Anmeldelink`) im Login | HTML-Test |

### 12.2 Hero-Beweis

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-10 | Der QR im Hero öffnet auf einem echten Gerät die Beispiel-TAG-Seite | manueller Scan (Staging + Production) |
| AC-11 | Ohne `EXAMPLE_TAG_ID` erscheint **kein** QR-Code und **keine** „funktioniert“-Aussage | Konfigurationstest |
| AC-12 | QR ist SVG mit `role="img"` und `aria-label`; Kartentitel verlinkt dieselbe URL | HTML-Test |

### 12.3 Sprache

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-13 | `/` antwortet `302` auf `/de/`; `/de/` ist kanonisch | HTTP-Test |
| AC-14 | `/en/…` liefert `404`, solange Englisch nicht aktiv ist | HTTP-Test |
| AC-15 | Der Sprachumschalter ist bei einer aktiven Sprache unsichtbar | HTML-Test |
| AC-16 | `<html lang="de">` und `hreflang`-Paar vorhanden | HTML-Test |

### 12.4 Anmeldung und Registrierung

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-17 | Registrierung mit gültiger Adresse → `202` und Mail innerhalb 60 s (Staging) | E2E |
| AC-18 | Registrierung mit vorhandener Adresse zeigt **dieselbe** neutrale Antwort | E2E |
| AC-19 | Aktivierungslink führt zur Passwortseite; Passwort unter 10 Zeichen wird abgelehnt | E2E |
| AC-20 | Nach Aktivierung erscheint am Login „Dein Konto ist aktiv.“ | E2E |
| AC-21 | Falsches Passwort: neutrale Meldung, kein Hinweis auf Kontobestand | E2E |
| AC-22 | Fünf Fehlversuche → `account_locked` mit verständlicher Meldung | E2E |
| AC-23 | Nach Login landet der Nutzer in der tag-app, ohne Zwischenseite | E2E |
| AC-24 | Login, Registrieren und Verify tragen `noindex` | HTML-Test |

### 12.5 Qualität und Recht

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-25 | Lighthouse mobil: Performance ≥ 95, Accessibility 100, SEO ≥ 95 | Lighthouse-CI |
| AC-26 | Startseite ohne JavaScript bedienbar (Navigation, FAQ, Sprachmenü, Links) | Test mit deaktiviertem JS |
| AC-27 | Sticky-CTA erscheint erst ab 600 px Scroll und verschwindet bei S13 | manueller Test |
| AC-28 | Kein Request an einen Drittanbieter-Host beim Laden | Netzwerkprotokoll |
| AC-29 | CSP ohne `unsafe-inline` für Skripte, keine Inline-Handler | Header-Test |
| AC-30 | HTML ≤ 120 KB gzip, JS ≤ 20 KB gzip | Build-Report |
| AC-31 | Impressum, Datenschutz, AGB aus jedem Footer erreichbar | Link-Test |
| AC-32 | Keine Konsolenfehler, keine `404`-Assets | Browser-Test |

---

## 13. Optionale Punkte

### O-1 – WhatsApp-Schaltfläche (Referenz vorhanden, in v1 nicht aktiv)

Beleg **[S]**: schwebender Link `WhatsApp` auf `https://wa.me/61489996250?text=Hallo%20Gathmo%2C%20ich%20habe%20eine%20Frage.` – vorbefüllter Text, `+61`-Nummer.

**Warum in v1 nicht:**

1. Datenübermittlung an Meta widerspricht der trackerfreien Entscheidung (11.1).
2. Ein Widget lädt fremdes JavaScript; die CSP (`script-src 'self'`) verbietet das.
3. Ein Supportkanal verpflichtet zu Reaktionszeiten und Datenschutzhinweisen, die es nicht gibt.
4. Mobil konkurriert der Button mit S14 (Sticky-CTA).

**Wenn WhatsApp kommt:**

| Form | Technik | Datenschutz | Aufwand |
| --- | --- | --- | --- |
| **A – Link** (Empfehlung) | `<a href="https://wa.me/<nummer>?text=<vorbefüllt>">`, kein Skript, `rel="noopener"` | Seite verlässt erst nach Klick die Domain, kein Drittinhalt beim Laden | klein |
| B – Widget | offizielles Widget | CSP-Erweiterung, Einwilligung, Datenschutz-Anpassung | mittel |
| C – Eigener Kontaktweg | Mailto oder Formular | kein Drittanbieter | klein |

Regeln: Nummer als Konfiguration (`WHATSAPP_NUMBER`); Label `WhatsApp-Support`; `aria-label="Support über WhatsApp öffnen"`; unten rechts, `bottom: max(16px, env(safe-area-inset-bottom))`; auf `<= 640 px` aus; Datenschutzerklärung ergänzt Empfänger, Zweck, Rechtsgrundlage und Meta-Hinweis.

### O-2 – Anmeldung mit Google

- Referenz bietet `Continue with Google` **[S]**; Account-API v1 nur vorbereitet **[R]**.
- Reihenfolge: Vertragserweiterung → Implementierung → UI. Bis dahin kein Button (7.8).

### O-3 – Anmeldelink per E-Mail (Magic Link)

- Referenz: `Email me a sign-in link instead` **[S]**; im Vertrag nicht enthalten **[R]**.
- Wäre ein eigener Einmal-Token-Fluss mit eigenen Missbrauchsgrenzen.

### O-4 – Passwort zurücksetzen

- Referenz: `Forgot password?` **[S]**; im Vertrag nicht enthalten **[R]**.

### O-5 – Blog mit CMS

- v1.1: Markdown im Repo, Build-Zeit-Rendering. Später optional Headless-CMS.

### O-6 – Gratis-Tools

- v1.2: vier Tools (6.6). Verboten: TAG-ID-Erzeugung, Offenlegung von Ranges oder Feistel-Werten **[R]**.

### O-7 – Hilfecenter mit FAQ-Sammlungen

- Referenz hat Hilfecenter plus drei FAQ-Sammlungen **[S]**. myQR24 v1: eine Hilfe-Seite.

### O-8 – Englische Sprachversion

- Struktur vorbereitet (8). Nötig: `content/en/`, Slug-Map, `hreflang`, Prüfung der Rechtstexte.

### O-9 – Reichweitenmessung

- Wenn überhaupt: cookiefrei, ohne Cross-Site-Tracking. Kein Google Analytics, kein Meta-Pixel, kein Session-Recording.

### O-10 – Newsletter / Warteliste

- Nur mit Double-Opt-in und eigenem Datenschutzhinweis; nicht Teil von v1 (die Referenz hat einen Marketing-Hinweis im Signup **[S]**, myQR24 nicht).

### O-11 – Kundenstimmen

- Referenz zeigt neun Zitate mit Hinweis `Aus dem Englischen übersetzt` **[S]**. Für myQR24 erst mit echten, freigegebenen Zitaten; bis dahin steht an dieser Stelle S10.

### O-12 – Namensfeld / Profil

- Referenz erfasst `Your name` **[S]**; Account-API v1 hat kein Namensfeld **[R]**.
- Bedingung: Schema- und Vertragserweiterung, dann UI. Bis dahin kein Namensfeld (7.8).

---

## 14. Offene Entscheidungen

| ID | Entscheidung | Optionen | Empfehlung | Blockiert |
| --- | --- | --- | --- | --- |
| **D-1** | Trennung oder Verschmelzung home-app / tag-app | getrennt / zusammen | getrennt starten, Verschmelzung nach 9.6 vorbereiten | – |
| **D-2** | Sprachwurzel | `/` liefert `de` / `/` → `302 /de/` | `302` auf `/de/` (wie Referenz) | AC-13 |
| **D-3** | Ort der Login-Masken | V1 in der account-app / V2 unter `app.myqr24.com` | **V1 im MVP** | Kapitel 7, AC-17…AC-24 |
| **D-4** | Preismodell und Preiswerte | sofort / nach Produktentscheidung | S11 ohne Zahlen, `/de/preise` erst mit Werten | S11, S13, 6.2 |
| **D-5** | Auslieferung | Cloudflare Pages (SSG) / Worker mit Templates | Pages | Kapitel 9 |
| **D-6** | Sprache an die App | `?lang=de` / nur `Accept-Language` | Parameter plus Fallback | 3.1, 8.3 |
| **D-7** | Sprachenumfang v1 | nur `de` / `de` + `en` | nur `de`, Struktur für `en` | 8.1, AC-14 |
| **D-8** | Overlays/Pop-ups | zulassen / verbieten | **verbieten** | 5.2, O-1 |
| **D-9** | Vertrauensleiste (S3) | weglassen / faktische Leiste / später Logos | weglassen in v1 | S3 |
| **D-10** | Beispiel-TAG für den Hero | nur Staging / Production-TAG | eigenes, dauerhaftes Production-Beispiel-TAG | S2, AC-10 |
| **D-11** | Display-Schrift | `Fraunces` / `Playfair Display` / andere Serif | `Fraunces` | 4.2 |
| **D-12** | Region im Formular | immer / nur bei mehreren Regionen | nur bei mehreren | 7.5 |

---

## 15. Nächste Schritte

| Schritt | Inhalt | Ergebnis |
| --- | --- | --- |
| **W1 – Gerüst** | `apps/home-app` als Workspace (`package.json`, `wrangler.toml`, `tsconfig`), `tokens.css`, Layout mit Header (S1) und Footer (S15), Build-Skript, `/healthz` | deploybares Gerüst |
| **W2 – Hero** | S2 mit Rahmen, echtem QR aus `EXAMPLE_TAG_ID`, Häkchen-Zeile, mobilen Bildunterschriften | AC-01, AC-10…AC-12 |
| **W3 – S4–S12** | Schritte, Problem-Block, zwei Deep Dives, „Was du taggst“, Eigenschaften, Sicherheit, Preis-Teaser, FAQ | AC-02, AC-03, AC-07, AC-08 |
| **W4 – Unterseiten v1** | `/de/so-funktionierts`, `/de/preise` (Struktur), `/de/tag-typen`, `/de/ueber-uns`, `/de/fuer-unternehmen` (+ Demo), Impressum, Datenschutz, AGB, Kontakt, Hilfe | AC-06, AC-31 |
| **W5 – Auth-Anbindung** | `redirect_uri`/`state`/`lang` beim Klick, Sticky-CTA, ggf. Umsetzung der Masken in der account-app (D-3) | AC-04, AC-05, AC-17…AC-24 |
| **W6 – Abnahme** | Lighthouse, Tastatur/Screenreader, Link-Crawl, Scan-Test am Gerät, Header-Prüfung, Sprachumschalter-Test | AC-25…AC-32 |

Reihenfolge ist bindend: W1 vor W2, W5 erst nach D-3.

### 15.1 Offene Punkte vor W1

1. **D-5 entscheiden** (Pages oder Worker) – bestimmt Struktur und Skripte.
2. **Beispiel-TAG festlegen** (D-10), damit der Hero nicht mit Platzhalter gebaut wird.
3. **Preismodell anstoßen** (D-4) – sonst bleibt S11 bei „Preis folgt“.
4. **Bildmaterial und Mockups** beschaffen (Hero-Foto, Fundmeldung, TAG-Seite) inklusive Nutzungsrechten.
5. **Team- und Firmenangaben** für `/de/ueber-uns` und Impressum klären.
6. **Rechtstexte** (Impressum, Datenschutz, AGB) juristisch prüfen lassen.

---

## Anhang A – Mapping Gathmo → myQR24

| Gathmo | myQR24 | Anmerkung |
| --- | --- | --- |
| Event | **TAG** | physischer QR-/NFC-Träger plus digitale Seite |
| Album | **TAG-Seite / TAG-Vault** | `tag-vault` **[R]** |
| Gäste | **Besucher / Scanner** | ohne Konto |
| Upload (Foto/Video/Stimme) | **Inhalt / Block** | `PublicContentBlock` **[R]** |
| Live-Fotowand | **entfällt** | kein Live-Feature **[R]** |
| Moderation | **Freigabe/Moderation** | beim Gästebuch relevant **[R]** |
| Tarife `Free/Essential/Celebrate/Grand` | **Demo / Selbstprint / Standard / Premium** | Produktklassen **[R]**, Preise offen (D-4) |
| White-Label (`Agency`) | **Partner-Modell** | später (6.4) |
| Gratis-Tools | **Gratis-Tools** | 6.6 |
| Blog | **Blog** | 6.5 |
| WhatsApp-Support | **optional** | O-1 |
| Cookie-Einstellungen | **nicht nötig** | trackerfrei (11.1) |
| Sprachen (8) | **de** (Struktur für en) | D-7 |

## Anhang B – Quellen und Screenshots

| Quelle | Verwendung |
| --- | --- |
| `gathmo.com/de` | Startseite: Sektionen, Hero, Preise-Teaser, FAQ, Footer |
| `gathmo.com/de/so-funktionierts` | 4 Schritte, Anlass-Sprachen, „Das Extra“ |
| `gathmo.com/de/preise` | Tarife, Vergleichstabelle, FAQ |
| `gathmo.com/de/ueber-uns` | Mission, Team, Werte |
| `gathmo.com/de/fuer-unternehmen` | Partner-Modelle, Setup, Demo-Formular |
| `gathmo.com/de/blog`, `gathmo.com/de/tools` | Kategorien, Karten-Anatomie, Tool-Systematik |
| `gathmo.com/sitemap.xml`, `robots.txt` | Sprach- und URL-Struktur |
| `app.gathmo.com/login`, `app.gathmo.com/signup` | Login-/Registrierungs-Elemente (EN) |
| Screenshot `...164447.png` | Hero, Navigation, WhatsApp-Button (DE) |
| Screenshot `...164409.png` | Login-Maske (DE) |

## Anhang C – Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 0.1 | 2026-12-11 | Erster Wurf auf Basis von zwei Screenshots (Referenzdomain fälschlich `gathamo.com`, nicht erreichbar) |
| 0.2 | 2026-12-11 | **Korrektur der Referenzdomain auf `gathmo.com`.** Alle Seiten gelesen. Neu: verifizierte Sektionsfolge (S1–S16), echte Copy der Referenz, Tarif- und FAQ-Belege, Footer-Struktur (7 Spalten), Sprachmodell (8 Sprachen, hreflang, Slugs), WhatsApp- und Consent-Belege, Schwächenliste, Abweichungen zu Account-API v1 (Google, Magic Link, Reset, Namensfeld), überarbeitete URL-Map (u. a. `/de/so-funktionierts`, `/de/tools`), 12 Entscheidungen (D-1…D-12), 12 optionale Punkte (O-1…O-12), 32 Akzeptanzkriterien |
