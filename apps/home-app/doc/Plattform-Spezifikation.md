# Spezifikation: myQR24 Plattform & Startseite

**Version:** 1.0 (abgeleitet, eigenständig)
**Stand:** 2026-12-11
**Status:** Entwurf zur Abstimmung
**Umfang:** Öffentliche Startseite `www.myqr24.com` **und** TAG-Verwaltung in der tag-app – vom ersten Klick bis zum angelegten, geclaimten und verwalteten TAG
**Technische Basis:** `apps/platform-home` (Worker) für die Startseite, `apps/tag-app` + `apps/account-app` für Konto und Verwaltung

---

## 1. Zielbild

### 1.1 Was myQR24 ist

myQR24 verbindet **physische QR-/NFC-TAGs** mit **digitalen Inhalten, die sich ändern dürfen**. Ein TAG ist kein Aufkleber mit gedrucktem Text, sondern ein dauerhafter Zeiger auf eine Seite, die der Besitzer jederzeit anpassen kann.

Drei Eigenschaften bestimmen das Produkt:

1. **Ein TAG, viele Zwecke.** Der Inhalt entscheidet, was der TAG ist: Wartungsnachweis an der Heizung, Fundmeldung am Koffer, Veranstaltungsseite, Sammel-Rally eines Tourismusverbands, Gutschein-Aktion einer Eisdiele.
2. **Der Besitzer bleibt handlungsfähig.** Inhalte ändern, Zugriff befristet freigeben, TAG an eine andere Person übergeben – ohne neuen TAG, ohne neuen Druck.
3. **Daten bleiben dort, wo sie hingehören.** TAG-Inhalte, Konten und Medien liegen in der **Cloudflare-Region**, die bei der Anlage gewählt wurde (Kapitel 3).

### 1.2 Positionierung der Startseite

Die Startseite wirkt **klar und technisch**. QR-TAGs sind Infrastruktur: Man klebt sie auf Maschinen, hängt sie an Türen, verteilt sie an Gäste. Die Seite zeigt deshalb:

- was ein TAG kann (Presets und Fähigkeiten),
- wie man ihn anlegt, anbringt und aktuell hält,
- wie man ihn schützt, freigibt, claimt und übergibt,
- wo die Daten liegen.

Keine Event-Romantik, keine Stockfoto-Gesichter, keine Superlative. Stattdessen: Raster, Kanten, IDs in Monospace, echte Beispiel-TAGs.

### 1.3 Zielgruppen

| Zielgruppe | Bedarf | Passendes Preset (Kapitel 4) |
| --- | --- | --- |
| Privatperson | Koffer, Schlüssel, Fahrrad wiederbekommen | `lost-found` |
| Hausbesitzer / Vermieter | Wartungshistorie von Heizung, PV, Aufzug | `content-vault` mit Blocktyp „Verlauf“ |
| Handwerks- und Produktionsbetrieb | Maschinenwartung, Prüffristen, Ersatzteile | `content-vault` (Verlauf + Dokumente) |
| Veranstalter | Gäste teilen Fotos, Zugang zur Veranstaltungsseite | `event` |
| Tourismusverband | Rally über POIs, Sammeln, Rangliste | `collection` (Roadmap) |
| Einzelhandel / Eisdiele | Sammel-Aktion über mehrere Läden, Gutscheine | `collection` + `voucher` (Roadmap) |
| Kommune / Museum | Öffentliche Ortsseite mit Führung, Mehrsprachigkeit | `poi-guide` (Roadmap) |

### 1.4 Abgrenzung der Anwendungen

```text
www.myqr24.com            Marketing, Erklärung, Einstieg            (home-app)
        |  Anmelden / Registrieren
        v
account.myqr24.com        Konto, Session, Region                   (account-app)
        |  Einmal-Code (Muster B)
        v
app.myqr24.com            TAG anlegen, verwalten, ansehen          (tag-app)
        |
        +-- p.myqr24.com/t/{tagId}       öffentliche Scan-Ansicht (edge-router)
```

| Anwendung | Verantwortung | Autorität |
| --- | --- | --- |
| **home-app** | Positionierung, Presets erklären, Einstieg | keine Fachautorität, keine Session |
| **account-app** | Identität, Session, Region des Kontos | Identitätsautorität |
| **tag-app** | TAG-Verwaltung, Inhalte, Freigaben, Claim/Übergabe | nutzt die TAG-Datenbank, entscheidet nicht über Routing |
| **edge-router** | Scan auflösen, minimales Routing | technische Scan-Autorität |

---

## 2. Begriffe (verbindlich)

| Begriff | Bedeutung |
| --- | --- |
| **TAG** | Physischer QR-/NFC-Träger mit einer `tagId` und einer digitalen Seite |
| **tagId** | Öffentliche ID, Base36, Länge 6/8/10, kanonischer Raum `[36^(L-2), 36^L)` |
| **Preset** | Vorgefertigte Kombination aus Fähigkeiten und Startinhalten (z. B. `event`, `lost-found`) |
| **Feature / Fähigkeit** | Vom System unterstützte Funktion eines TAGs (`tag-vault`, `lost-found`, `tag-guestbook`, `tag-checkin`, `tag-chat`, `redirect`) |
| **Block** | Ein Inhaltsbaustein der TAG-Seite: Text, Bild, Galerie, Dokument, Link, Verlauf, Hinweis, Kontakt |
| **Vault** | Gesamtheit der Blöcke eines TAGs (`tag-vault`) |
| **Sichtbarkeit** | `public`, `shared`, `private`, `ownerOnly` je Block oder Element |
| **Freigabe** | Zeitlich befristete Erlaubnis, `shared`/`private` Inhalte zu sehen |
| **Owner-PIN** | Geheimnis des Besitzers zum Öffnen der Verwaltung |
| **Besucher-PIN** | Optionales Geheimnis, das Besucher kennen müssen, bevor sie die Seite sehen |
| **Claim-PIN** | Einmal-Geheimnis, mit dem ein vorproduzierter TAG übernommen wird |
| **Übergabe-PIN** | Vom Besitzer erzeugtes Einmal-Geheimnis, das den TAG an eine andere Person überträgt |
| **Ownership Anchor** | Dauerhafte Zuordnung TAG → Konto (oder Organisation) |
| **Region** | Datenhaltungsregion eines TAGs (`eu`, `world`), bei Anlage festgelegt |

---

## 3. Regionale Datenhaltung in Cloudflare

### 3.1 Grundsatz

Jeder TAG gehört zu **genau einer Region**. Die Region wird bei der Anlage festgelegt und bestimmt, in welcher Datenbank und in welchem Speicher seine Daten liegen. Es gibt **keinen** automatischen Fallback und keine stille Kopie in eine andere Region.

| Region | Bedeutung | D1 | R2 |
| --- | --- | --- | --- |
| `eu` (**Default**) | Datenhaltung in der EU-Jurisdiktion | `tag-db-eu` (`APP_DB_EU`) | `myqr24-content-eu` (`PRIVATE_CONTENT_EU`, Jurisdiktion `eu`) |
| `world` | globale Datenhaltung ohne Jurisdiktionsbindung | `tag-db-world` (`APP_DB_WORLD`) | `myqr24-content-world` (`PRIVATE_CONTENT_WORLD`) |

- Die Jurisdiktion von D1 und R2 ist **nur bei der Erstellung** setzbar (`wrangler d1 create … --jurisdiction=eu`; R2-Bucket mit `jurisdiction: eu`). Sie ist danach nicht änderbar – deshalb ist die Regionswahl eine Entscheidung mit Konsequenz und wird im UI erklärt.
- Das Konto kennt dieselbe Einteilung (`DB_EU`, `DB_WORLD`). **Ein TAG liegt immer in der Region seines Besitzers**; ein Konto kann keine TAGs in einer anderen als seiner Konto-Region anlegen.
- Staging nutzt eigene Ressourcen (`tag-db-eu-stg`, `myqr24-stg-content-eu`, …). Staging und Produktion teilen niemals eine Datenbank oder einen Bucket.

### 3.2 Residenzmatrix

| Datenklasse | Speicherort | Region | Personenbezug |
| --- | --- | --- | --- |
| Konto, Session, Rollen | account-D1 | Konto-Region | ja |
| TAG-Metadaten, Inhalte, Verlauf | tag-D1 | TAG-Region | teils |
| PIN-Hashes, Claim-Hashes, Freigaben | tag-D1 | TAG-Region | nein (nur Hashes) |
| Medien (Bilder, Dokumente, Audio) | R2 | TAG-Region | teils |
| Routing-Projektion (`TAG_CONFIG`) | KV | global, repliziert | **nein** – nur `tagId`, Status, Regel, Feature, Region |
| Audit (Zugriffe, Freigaben, Übergaben) | tag-D1 | TAG-Region | nein (Ereignis + Zeitpunkt) |
| Technische Logs | Cloudflare | global, datensparsam | keine Roh-IP |

### 3.3 Regeln

1. **Kein Regionswechsel im Betrieb.** Ein Umzug ist ein beauftragter Export/Import mit Prüfsumme, Audit und neuem Claim (Roadmap `region-transfer`, Kapitel 15).
2. **KV enthält keine personenbezogenen Daten.** Die Projektion trägt nur, was der Scan braucht: `tagId`, Status, Zieltyp, Feature-IDs, Region.
3. **Fehlende oder falsche Region = Fehler.** Fehlt die Regionsangabe oder passt sie nicht zum TAG, antwortet die API `409 region_mismatch` – fail-closed, kein Default.
4. **Region ist nicht Sprache.** Sprache (`de`) und Region (`eu`) sind unabhängige Einstellungen.
5. **Sichtbarkeit im Produkt.** Das TAG-Dashboard zeigt „Region: Europa“; ein Wechsel ist nur über einen beauftragten Support-Prozess möglich.

### 3.4 Sichtbare Formulierung auf der Website

Belegbar und ohne Übertreibung:

> **Daten bleiben in deiner Region.** Bei der Anlage wählst du, wo dein TAG liegt: Europa (EU-Jurisdiktion) oder global. Inhalte und Medien liegen in dieser Region; im Routing-Cache für den Scan stehen nur technische Kennungen, keine personenbezogenen Daten.

Untersagt: Angaben zu konkreten Rechenzentren, „DSGVO-garantiert“, „100 % sicher“, „Server in …“.

---

## 4. Feature-Modell: Presets, Fähigkeiten, Erweiterbarkeit

### 4.1 Aufbau

Ein TAG besteht aus **einem Preset** (Startkonfiguration) und **null oder mehr Fähigkeiten** (Features). Presets sind keine eigenen Edge-Feature-Typen: Sie setzen vorhandene Fähigkeiten und Startinhalte zusammen.

```text
TAG
 |- Preset        (einmalig, beim Anlegen gewählt)
 |    content-vault | event | lost-found | (später: collection, poi-guide, ...)
 |- Fähigkeiten  (additiv, durch Besitzer ergänzbar)
 |    tag-vault | lost-found | tag-guestbook | tag-checkin | tag-chat | redirect
 |- Blöcke        (Inhalte der TAG-Seite)
 +- Schutz        (public | pin | login | closed + Freigaben)
```

### 4.2 MVP-Presets (v1)

Drei Presets decken den Start ab. Weitere Presets folgen, sobald die Basis steht.

#### 4.2.1 `content-vault` – der Allzweck-TAG

| Aspekt | Festlegung |
| --- | --- |
| Für wen | alles, was kein Sonderfall ist: Wartung, Anleitungen, Garantien, Sammlungen, Hinweise |
| Fähigkeiten | `tag-vault` |
| Startblöcke | Kopfbereich (Titel, Untertitel), Textblock, **Verlauf** (leer), Dokumente (leer) |
| Besonderheit | Der Blocktyp **Verlauf** (Datum + Ereignis + Notiz + optional Dokument) macht ihn zur Wartungs- und Betriebshistorie |
| Beispiel | „Heizung Keller – letzte Wartung 12.03.2026, nächste 11.09.2026, Rechnung als PDF“ |
| Reifegrad | v1 |

#### 4.2.2 `event` – der Veranstaltungs-TAG

| Aspekt | Festlegung |
| --- | --- |
| Für wen | Feiern, Feste, Firmenevents, Kurse, Vereinsabende |
| Fähigkeiten | `tag-vault`, optional `tag-guestbook` |
| Startblöcke | Kopfbereich mit Datum/Ort, Ablauf, Galerie (leer), Gästebuch (falls aktiviert), Kontakt |
| Besonderheit | Zeitfenster: die Seite zeigt vor, während und nach der Veranstaltung einen passenden Hinweis |
| Beispiel | „Sommerfest 2026 – Ablauf, Anfahrt, Fotos im Anschluss“ |
| Reifegrad | v1 |

#### 4.2.3 `lost-found` – der Fund-TAG

| Aspekt | Festlegung |
| --- | --- |
| Für wen | Koffer, Schlüssel, Fahrrad, Werkzeug, Haustier |
| Fähigkeiten | `lost-found` (+ `tag-vault` für Hinweise) |
| Startblöcke | Kopfbereich („Wenn du das gefunden hast …“), Fundmelde-Button, Rückgabehinweise, optional Chat |
| Besonderheit | Der Finder braucht **kein Konto**; die Telefonnummer des Besitzers wird nie angezeigt |
| Beispiel | „Koffer – bitte über den Button melden, Übergabe am Schalter 2“ |
| Reifegrad | v1 |

### 4.3 Fähigkeiten im Detail

| Feature-ID | Funktion | Daten | v1 |
| --- | --- | --- | --- |
| `tag-vault` | TAG-Seite mit Blöcken, Galerie, Dokumenten, Verlauf | tag-D1 + R2 | **ja** |
| `lost-found` | Fundmeldung, Rückgabestatus, optional Chat | tag-D1 | **ja** |
| `tag-guestbook` | moderierte Beiträge (Text, Foto) | tag-D1 + R2 | **ja** (im Preset `event`) |
| `tag-chat` | 1:1-Thread zwischen Besitzer und Finder/Gast | tag-D1 | nein (v1.1) |
| `tag-checkin` | Besuche, Sammlungen, Kampagnen | tag-D1 | nein (v1.2) |
| `redirect` | Scan leitet auf feste URL um | KV-Projektion | nein (bestehend, nicht beworben) |

### 4.4 Erweiterbarkeit durch den Besitzer

- Neue Fähigkeiten werden im TAG-Dashboard **additiv** ergänzt („Fähigkeit hinzufügen“); das Preset bleibt unverändert.
- Jede Fähigkeit hat **Voraussetzungen** (z. B. Gästebuch braucht Moderation) und **Quoten** (in v1: max. 3 aktive Fähigkeiten je TAG).
- Wird eine Fähigkeit entfernt, bleiben ihre Daten 30 Tage wiederherstellbar, danach greift die Löschroutine.
- Nicht verfügbare Fähigkeiten erscheinen **nicht** als „bald verfügbar“, sondern fehlen (keine leeren Versprechen).

---

## 5. Claim, Besitz und Übergabe

### 5.1 Claim-PIN: vorproduzierten TAG übernehmen

Ein vorproduzierter TAG (Druckcharge, Messe-Material, Partner-Ausgabe) liegt zunächst **ohne Besitzer** in der Datenbank. Er wird über eine geheime Claim-PIN übernommen.

```text
Scan des TAGs
   -> Seite zeigt: "Dieser TAG ist noch nicht zugeordnet."
   -> Aktion: TAG übernehmen
   -> Anmeldung / Registrierung (account-app)
   -> Eingabe der Claim-PIN (8 Ziffern, von der Karte/Verpackung)
   -> Erfolg: Ownership Anchor gesetzt, Owner-PIN wird gesetzt
   -> Seite zeigt: "Dein TAG ist bereit. Jetzt Inhalte hinzufügen."
```

| Regel | Festlegung |
| --- | --- |
| Format | 8 Ziffern, gruppiert dargestellt (`1234 5678`), Eingabe ohne Leerzeichen |
| Speicherung | nur `hash(pin + pepper)` + `pin_version`; niemals Klartext, niemals loggen |
| Gültigkeit | 24 Monate ab Produktion, danach `claim_expired` |
| Verbrauch | **einmalig** – erfolgreicher Claim löscht den Hash |
| Fehlversuche | 5 je TAG und Client-Schlüssel, danach Sperre 30 Minuten (`claim_locked`) |
| Antworten | immer neutral: kein Hinweis, ob der TAG existiert, bereits geclaimt ist oder die PIN falsch war |
| Zustand | nach erfolgreichem Claim `pending_setup`, bis der Besitzer eine Owner-PIN gesetzt hat |
| Region | Der Claim übernimmt die Region des Kontos; passt sie nicht zur TAG-Region, wird abgebrochen (`region_mismatch`) |

**Was der Claim nicht ist:** kein dauerhafter Besitznachweis. Erst der Ownership Anchor (Konto-Zuordnung + Owner-PIN) begründet Besitz. Ein Claim ohne abgeschlossene Einrichtung verfällt nach 7 Tagen und der TAG wird wieder claimbar (PIN bleibt verbraucht – Neuausgabe nur über Support).

### 5.2 Übergabe an eine andere Person

Der Besitzer kann einen TAG **einmalig und kontrolliert** übertragen. Der Empfänger braucht ein Konto; die Übergabe läuft über eine vom Besitzer erzeugte **Übergabe-PIN**.

```text
Besitzer:  TAG -> Verwaltung -> "TAG übergeben"
           - erneute Bestätigung (Passwort)
           - Hinweis: alter Inhalt bleibt, alter Zugriff endet
           - System erzeugt Übergabe-PIN (12 Zeichen, 7 Tage gültig, einmalig)
           - Anzeige: PIN + Kopierfunktion + optional E-Mail an Empfänger

Empfänger: Anmeldung -> "TAG übernehmen" -> Übergabe-PIN eingeben
           -> Prüfung: Region, Konto, PIN
           -> atomarer Wechsel des Ownership Anchor
           -> neuer Besitzer setzt eigene Owner-PIN
```

| Regel | Festlegung |
| --- | --- |
| Voraussetzung | aktive Owner-Session + erneute Passwortbestätigung |
| Gültigkeit | 7 Tage, maximal 3 Versuche, dann verfällt die PIN |
| Widerruf | Besitzer kann die Übergabe-PIN jederzeit löschen; danach ist sie ungültig |
| Wirkung | alter Besitz endet sofort; alle alten Owner-Sessions und alten PINs werden ungültig |
| Inhalt | Blöcke und Medien bleiben beim TAG (sie gehören dem TAG, nicht dem Konto) |
| Freigaben | laufende Freigaben werden beendet |
| Audit | `ownership_events`: `transfer_created`, `transfer_revoked`, `transfer_completed` mit Zeitpunkt, alten/neuen Konto-IDs |
| Sperrfälle | keine Übergabe bei `suspended`, laufender Meldung/Dispute oder offener Rechnung |
| Region | Empfänger muss in derselben Region wie der TAG liegen; sonst `region_mismatch` |
| Nach Übergabe | 24 Stunden Karenzzeit, in der der alte Besitzer nichts mehr ändern kann (nur Support kann eingreifen) |

**Sichtbare Copy (Dashboard) [A]:**

> **TAG übergeben.** Du erzeugst eine PIN, die 7 Tage gilt. Wer sie eingibt, übernimmt den TAG vollständig: Inhalte, Verlauf und Einstellungen. Dein Zugriff endet mit der Übergabe. Du kannst die PIN jederzeit widerrufen.

### 5.3 Owner-PIN und Owner-Session

| Aspekt | Festlegung |
| --- | --- |
| Format | 6–12 Ziffern, keine trivialen Folgen (`000000`, `123456`) |
| Hash | `hash(pin + APP_PIN_PEPPER)` mit eigener `pin_version` |
| Session | kurzlebig (30 Minuten Inaktivität), serverseitig gespeichert, an TAG gebunden |
| Fehlversuche | 5, dann 15 Minuten Sperre je TAG und Client-Schlüssel |
| Wechsel | jederzeit möglich; beendet alle anderen Sessions |
| Wiederherstellung | nur über Konto-Session (nicht über PIN) – die PIN ist kein Recovery-Weg |

---

## 6. Zeitlich begrenzte Freigabe von Inhalten

### 6.1 Sichtbarkeiten

Jeder Block und jedes Medienelement hat eine Sichtbarkeit:

| Sichtbarkeit | Ohne Freigabe | Freigabe `shared` | Freigabe `private` | Mit Owner-PIN |
| --- | --- | --- | --- | --- |
| `public` | sichtbar | sichtbar | sichtbar | sichtbar |
| `shared` | **nicht sichtbar** | sichtbar | sichtbar | sichtbar |
| `private` | **nicht sichtbar** | **nicht sichtbar** | sichtbar | sichtbar |
| `ownerOnly` | **nie** | **nie** | **nie** | sichtbar |

`ownerOnly` ist niemals Teil einer Besucher-Freigabe. Das ist die Grenze des Modells.

### 6.2 Freigabe starten

Auslöser ist **immer der Besitzer** nach erfolgreicher Owner-PIN-Prüfung:

```text
Verwaltung -> "Inhalte freigeben"
   Umfang:  [ Nur geteilte Inhalte ]  oder  [ Auch private Inhalte ]
   Dauer:   [ 5 | 15 | 30 | 60 Minuten ]  (maximal 24 Stunden)
   Aktion:  [ Freigabe starten ]

Danach sichtbar: "Freigabe aktiv bis 14:35"
```

| Regel | Festlegung |
| --- | --- |
| Dauer | 5, 15, 30, 60 Minuten; benutzerdefiniert bis max. 24 Stunden |
| Beginn | sofort (kein Vorausplanen in v1) |
| Ende | serverseitig erzwungen; kein Client kann die Frist verlängern |
| Anzahl | **eine** aktive Freigabe je TAG; eine neue ersetzt die laufende |
| Widerruf | jederzeit durch Besitzer, wirkt sofort für neue Anfragen |
| Umfang | `shared` oder `shared + private`; `ownerOnly` nie |
| Kombination | wirkt zusätzlich zu einer Besucher-PIN, ersetzt sie nicht |
| Kennzeichnung | Besucher sehen „Freigabe aktiv bis HH:MM“ deutlich, aber unaufdringlich |
| Audit | `release_started`, `release_revoked`, `release_expired` mit Umfang und Dauer |
| Missbrauchsschutz | max. 20 Freigaben pro TAG und Tag; danach `rate_limited` |

### 6.3 Sitzungsbindung

- Ein aktiver Freigabe-Zugriff wird als **kurzlebige Session** (Token + Ablaufzeit) ausgestellt und an genau diese Freigabe gebunden.
- Widerruf beendet bestehende Sessions sofort (`409 release_revoked`).
- Nach Ablauf zeigt die Seite `Die Freigabe ist abgelaufen.` mit Aktion „Neue Freigabe anfordern“ (falls erlaubt).
- Kein Download von `ownerOnly`-Inhalten über eine Freigabe-Session.

### 6.4 Anfrage durch Besucher (v1.1)

| Aspekt | Festlegung |
| --- | --- |
| Zweck | Besucher ohne Freigabe fragen eine Freigabe an (z. B. Handwerker vor Ort) |
| Weg | „Zugriff anfragen“ → kurze Nachricht → offene Anfrage im Dashboard |
| Wirkung | Besitzer startet die Freigabe manuell; keine automatische Freigabe |
| Missbrauch | max. 3 Anfragen je TAG und Tag, Rate-Limit pro Client-Schlüssel |

### 6.5 Geplante Veröffentlichung (v1.1)

Blöcke können ein **Veröffentlichungsfenster** erhalten (`publish_from`, `publish_until`) – gedacht für Veranstaltungs-TAGs (Ablauf vor dem Fest, Fotos erst danach). Serverseitig geprüft, gleiche Audit-Regeln.

---

## 7. Informationsarchitektur und URL-Map

### 7.1 Sprachmodell

- Deutsch ist Ausgangssprache, Pfadpräfix `/de`; `/` leitet mit `302` auf `/de/` um.
- Weitere Sprachen werden vorbereitet, aber **erst veröffentlicht, wenn die Inhalte vollständig sind** (`/en/…` liefert bis dahin `404`).
- Keine automatische Sprachweiche (kein `Vary`, kein Cache-Split). Die Sprache wird an die account-app weitergegeben (`?lang=de`).

### 7.2 Öffentliche Website

| Pfad | Seite | v1 |
| --- | --- | --- |
| `/` | Sprachweiche → `/de/` | ja |
| `/de/` | Startseite (Kapitel 9) | ja |
| `/de/funktionen` | Presets und Fähigkeiten im Detail | ja |
| `/de/funktionen/claim-uebergabe` | Claim-PIN und Übergabe erklärt | ja |
| `/de/funktionen/freigabe` | Zeitlich begrenzte Freigabe erklärt | ja |
| `/de/regionen` | Datenhaltung und Regionen | ja |
| `/de/preise` | Pakete (Struktur, Preise nach Entscheidung D-4) | ja |
| `/de/fuer-organisationen` | Tourismus, Handel, Kommunen, Betriebe (+ Demo) | ja |
| `/de/ueber-uns` | Betreiber, Haltung | ja |
| `/de/hilfe` | Hilfe und FAQ | ja |
| `/de/kontakt` | Kontakt | ja |
| `/de/blog` (+ `/de/blog/{slug}`) | Beiträge | v1.1 |
| `/de/tools` | Gratis-Tools (TAG-ID-Prüfer, QR-Generator) | v1.2 |
| `/de/impressum`, `/de/datenschutz`, `/de/agb` | Pflichtseiten | ja |
| `/de/avv` | Auftragsverarbeitung (B2B) | v1.1 |
| `/robots.txt`, `/sitemap.xml`, `/healthz` | technisch | ja |

### 7.3 Anwendung (tag-app)

| Route | Zweck |
| --- | --- |
| `/tags` | Übersicht aller TAGs des Kontos (Preset, Region, Status) |
| `/tags/new` | Neuer TAG: Preset wählen, Name, Region bestätigen |
| `/tags/{tagId}` | TAG-Detail: Status, Fähigkeiten, Sichtbarkeit |
| `/tags/{tagId}/content` | Editor: Blöcke, Verlauf, Medien, Reihenfolge |
| `/tags/{tagId}/access` | Schutz: Owner-PIN, Besucher-PIN, Freigaben |
| `/tags/{tagId}/ownership` | Übergabe und Besitzverlauf |
| `/claim` | Claim-PIN eingeben (auch direkt nach einem Scan erreichbar) |
| `/join` | Übergabe-PIN eingeben |
| `/tag/{tagId}` | öffentliche TAG-Seite (Scan-Ziel) |
| `/lost-found/{tagId}` | Fundmeldung (Preset `lost-found`) |

### 7.4 API (Ergänzungen zur bestehenden Application API)

| Methode + Pfad | Zweck | Auth | v1 |
| --- | --- | --- | --- |
| `POST /api/v1/tags` | TAG anlegen (Preset, Name, Region) | Konto-Session | ja |
| `GET /api/v1/tags` | eigene TAGs listen | Konto-Session | ja |
| `POST /api/v1/tags/{tagId}/features` | Fähigkeit hinzufügen | Konto + Owner-PIN | ja |
| `POST /api/v1/tags/{tagId}/claim` | Claim-PIN einlösen | Konto-Session | ja |
| `POST /api/v1/tags/{tagId}/transfer` | Übergabe-PIN erzeugen oder verwerfen | Konto + Owner-PIN + Passwort | ja |
| `POST /api/v1/tags/{tagId}/transfer/accept` | Übergabe annehmen | Konto-Session | ja |
| `POST /api/v1/tags/{tagId}/release` | Freigabe starten oder widerrufen | Konto + Owner-PIN | ja |
| `GET /api/v1/tags/{tagId}/releases/current` | laufende Freigabe (nur Zeitfenster) | öffentlich | ja |
| `PUT /api/v1/tags/{tagId}/content` | Inhalte veröffentlichen (bestehend) | Publisher-Key | ja |

Alle Antworten mit `cache-control: no-store`, Fehlerformat `{ "error": { "code": "…", "message": "…" } }`.

Fehler-Codes (Auszug): `claim_invalid`, `claim_locked`, `claim_expired`, `transfer_invalid`, `transfer_expired`, `release_revoked`, `region_mismatch`, `quota_exceeded`, `feature_unavailable`.

---

## 8. Gestaltung: Logo, Farben, technische Anmutung

### 8.1 Logo und Icons

Vorhandene Originaldateien (Quelle: `apps/tag-app/dist/`, nicht neu zeichnen):

| Datei | Größe | Verwendung |
| --- | --- | --- |
| `qr-icon-192.png` | 192 × 192 | Favicon, Kopfzeile (28 px), PWA-Icon klein |
| `qr-icon-512.png` | 512 × 512 | `apple-touch-icon`, Social-Vorschau-Basis |
| `qr-icon.png` | 1254 × 1254, 1,2 MB | **nicht** im Seitenaufruf; nur Download/Pressemappe |
| `icon.svg` | 192 × 192, vektoriell | Logo-Marke in der Kopfzeile und im Footer (bevorzugt), skaliert verlustfrei |

**Ablage in der home-app:** `apps/home-app/public/brand/` mit identischen Dateinamen (`qr-icon-192.png`, `qr-icon-512.png`, `qr-icon.png`, `icon.svg`), im Build unverändert kopiert.

Einbindung:

```html
<link rel="icon" href="/brand/qr-icon-192.png" sizes="192x192" type="image/png" />
<link rel="apple-touch-icon" href="/brand/qr-icon-512.png" />
<link rel="manifest" href="/manifest.webmanifest" />
```

- Die Marke besteht aus **Icon + Wortmarke** `myQR24` (Inter 700, `letter-spacing -0.02em`, Farbe `#12372a`). Icon 28 px, Abstand 10 px, Gesamthöhe in der Kopfzeile 32 px.
- Das Icon wird **nicht** verzerrt, beschnitten oder umgefärbt. Auf dunklem Grund wird die PNG-Fassung mit eigener grüner Fläche verwendet (das PNG bringt den Hintergrund mit).
- `og:image` (1200 × 630) wird aus `icon.svg` + Wortmarke erzeugt (Build-Schritt), nicht aus dem 1,2-MB-Original.

### 8.2 Farbtokens (aus dem Logo abgeleitet)

| Token | Wert | Herkunft / Verwendung |
| --- | --- | --- |
| `--mq-green-900` | `#12372a` | Logo-Hintergrund, Überschriften, Primärbutton |
| `--mq-gold-500` | `#f5c85b` | Logo-Akzent, Statusmarker, aktive Linien |
| `--mq-paper` | `#f6f7f2` | Seitenhintergrund (Logo-Innenfläche) |
| `--mq-surface` | `#ffffff` | Karten, Formulare |
| `--mq-text` | `#18221d` | Fließtext |
| `--mq-text-2` | `#59675f` | Sekundärtext, Labels |
| `--mq-border` | `#d7ddd4` | 1-px-Linien, Tabellen, Raster |
| `--mq-focus` | `#0b6bcb` | Fokusring |
| `--mq-danger` | `#a3271f` | Fehler, Sperren |
| `--mq-ok` | `#1d6f4a` | aktiv, freigegeben |

Regel: Farben nur als Token, nie im Template.

### 8.3 Typografie

| Rolle | Schrift | Größe | Hinweis |
| --- | --- | --- | --- |
| Überschriften | `Inter` 650–750 | 40–56 px / 28–34 px | **keine** Serifenschrift; technische Klarheit |
| Fließtext | `Inter` | 16–18 px, `line-height 1.6` | max. 72 Zeichen |
| Technische Kennungen (`tagId`, Codes, PIN-Masken) | `JetBrains Mono` (SIL OFL, self-hosted) | 13–15 px | `letter-spacing .02em` |
| Labels/Eyebrow | `Inter` 600 | 12 px | `letter-spacing .12em`, uppercase |

### 8.4 Formensprache

- **Radien klein:** Buttons und Karten `8px`, Eingabefelder `6px`, keine Pillen.
- **Kanten statt Schatten:** 1-px-Rahmen, `box-shadow` nur bei Fokus (Ring).
- **Raster sichtbar:** 12-Spalten-Raster mit `max-width: 1120px`; Sektionen werden durch 1-px-Linien getrennt, nicht durch große Abstände allein.
- **Monospace für Daten:** `tagId`, Zeitstempel, Region-Codes, Fehlercodes.
- **Statuschips:** `aktiv`, `PIN-geschützt`, `Freigabe bis 14:35`, `Region: Europa` – farbcodiert, aber immer mit Text (nicht nur Farbe).
- **Kein Dekor:** keine Illustrationsblumen, keine gedrehten Fotos, keine Verläufe. Ein einziges optionales Muster: QR-Raster in `--mq-border` in Sektionsecken.

### 8.5 Komponenten

| Komponente | Regeln |
| --- | --- |
| `.btn-primary` | `#12372a`, weiße Schrift, 8 px Radius, Höhe 48 px |
| `.btn-secondary` | transparent, 1 px `--mq-border`, Text `#12372a` |
| `.btn-link` | Textlink, unterstrichen, `text-underline-offset 4px` |
| `.card` | weiß, 1 px Rahmen, 8 px Radius, Innenabstand 24 px |
| `.spec-table` | Tabelle mit 1-px-Linien, Kopf in `--mq-text-2`, Monospace-Werte |
| `.tag-chip` | Monospace-Wert in `--mq-paper` mit 1-px-Rahmen |
| `.status-dot` | 8 px Punkt + Text (nie nur Farbe) |
| `.flow` | horizontale Schrittkette mit Pfeilen, bricht mobil untereinander |
| `.mock-tag` | Telefon-/Karten-Mockup mit QR, Pflichtangaben: `tagId`, Status, Region |
| `.sticky-cta` | fixierte Leiste unten, 8 px Radius oben |
| `.lang-switch` | `<details>`-Menü mit Sprachliste |
| `.accordion` | `<details>/<summary>` |

### 8.6 Barrierefreiheit

- WCAG 2.2 AA, Kontrast ≥ 4.5:1, Touch-Ziele ≥ 44 px, Fokus immer sichtbar.
- Statusinformationen nie ausschließlich über Farbe; Freigabe-Restzeit zusätzlich als Text.
- Layout funktioniert vollständig ohne JavaScript; JS nur für Komfort (Sticky-CTA, Sprachvorbelegung, PIN-Feld-Autoformat).
- `prefers-reduced-motion` deaktiviert Bewegungen.

---

## 9. Startseite `/de/` – Aufbau und Copy

```text
S1  Header (Logo, Navigation, Anmelden/Registrieren)
S2  Hero: Ein TAG. Jeder Zweck. Ein Scan. + Beispiel-TAG
S3  Drei Presets zum Start
S4  So funktioniert es (4 Schritte)
S5  Fähigkeiten und Erweiterbarkeit
S6  Claim-PIN: vorproduzierten TAG übernehmen
S7  Übergabe: TAG an eine andere Person
S8  Zeitlich begrenzte Freigabe
S9  Wartungshistorie und Betrieb (Deep Dive)
S10 Für Organisationen (Rally, Gutscheine, Serien)
S11 Daten in deiner Region
S12 Preise (Struktur)
S13 Häufige Fragen
S14 Abschluss-CTA + Sticky-CTA + Footer
```

### S1 – Header

| Aspekt | Festlegung |
| --- | --- |
| Links | Icon (`/brand/icon.svg`, 28 px) + Wortmarke `myQR24` |
| Navigation | `Funktionen` → `/de/funktionen`, `Regionen` → `/de/regionen`, `Preise` → `/de/preise`, `Für Organisationen` → `/de/fuer-organisationen`, `Hilfe` → `/de/hilfe` |
| Rechts | Sprachumschalter (ab 2 Sprachen sichtbar), `Anmelden` (Textlink), `Registrieren` (Primärbutton) |
| Verhalten | sticky, 56 px, 1-px-Unterkante, kein Blur |
| Mobil | Icon + Wortmarke + Burger; Panel mit Navigation und Auth-Aktionen |

### S2 – Hero

```text
+--------------------------------------------------------------------+
| Ein TAG.                                                           |
| Jeder Zweck.                     +------------------------------+  |
| Ein Scan.                        | BEISPIEL-TAG                 |  |
|                                  | Heizung Keller               |  |
| myQR24 verbindet QR- und         | tag/4f7k2m                   |  |
| NFC-TAGs mit Inhalten, die du    | Letzte Wartung   12.03.2026  |  |
| jederzeit änderst - am Koffer,   | Nächste Wartung  11.09.2026  |  |
| an der Heizung, an der Maschine  | Region           Europa       | |
| oder am Veranstaltungsort.       | Status           aktiv       |  |
|                                  |        [ QR-CODE ]           |  |
| [ TAG anlegen ]  Funktionen      | Mit der Handykamera scannen  |  |
|                                  | Keine App · PIN optional     |  |
| ✓ Kostenlos starten  ✓ Daten     +------------------------------+  |
|   in deiner Region  ✓ Keine App                                    |
+--------------------------------------------------------------------+
```

| Element | Text |
| --- | --- |
| `h1` | `Ein TAG.` / `Jeder Zweck.` / `Ein Scan.` (dritte Zeile in `--mq-gold-500` hervorgehoben) |
| Lead | `myQR24 verbindet QR- und NFC-TAGs mit Inhalten, die du jederzeit änderst – am Koffer, an der Heizung, an der Maschine oder am Veranstaltungsort. Besucher scannen ohne App. Du entscheidest, was sichtbar ist, wie lange und für wen.` |
| Primär-CTA | `TAG anlegen` → `{ACCOUNT_BASE_URL}/register?…&lang=de` |
| Sekundär-CTA | `Funktionen ansehen` → `#funktionen` |
| Häkchen-Zeile | `Kostenlos starten` · `Daten in deiner Region` · `Keine App für Besucher` |
| Karte: Eyebrow | `BEISPIEL-TAG` |
| Karte: Titel | `Heizung Keller` |
| Karte: Kennung | `tag/4f7k2m` (Monospace) |
| Karte: Zeilen | `Letzte Wartung 12.03.2026` · `Nächste Wartung 11.09.2026` · `Region Europa` · `Status aktiv` |
| Karte: Anleitung | `Mit der Handykamera scannen` |
| Karte: Fußzeile | `Keine App · PIN optional` |
| Bildunterschrift | `Diese Karte funktioniert. Scanne sie – und die echte Beispielseite öffnet sich.` |

**Regeln für die Hero-Karte:**

- QR zeigt auf eine **echte** Production-TAG-Seite (`https://p.myqr24.com/t/{EXAMPLE_TAG_ID}`); fehlt `EXAMPLE_TAG_ID`, entfällt QR und Bildunterschrift.
- Kartentitel ist zusätzlich ein Link auf dieselbe URL.
- Die Karte zeigt bewusst **technische** Felder (Kennung, Region, Status) – kein Hochzeitsmotiv.

### S3 – Drei Presets zum Start

| Karte | Titel | Untertitel | Drei Stichpunkte | CTA |
| --- | --- | --- | --- | --- |
| 1 | `Content Vault` | `Der Allzweck-TAG` | `Texte, Bilder, Dokumente` · `Verlauf für Wartung und Betrieb` · `Zugriff optional mit PIN` | `Preset ansehen` → `/de/funktionen#content-vault` |
| 2 | `Veranstaltung` | `Der Event-TAG` | `Ablauf, Anfahrt, Galerie` · `Gästebuch optional` · `Zeitfenster für vor/nach dem Fest` | `Preset ansehen` → `/de/funktionen#event` |
| 3 | `Lost & Found` | `Der Fund-TAG` | `Fundmeldung ohne Konto` · `Rückgabehinweise` · `Nummer bleibt verborgen` | `Preset ansehen` → `/de/funktionen#lost-found` |

- Überschrift: `Drei Presets zum Start.`
- Unterzeile: `Jeder TAG beginnt mit einem Preset. Fähigkeiten kommen später dazu – ohne neuen TAG.`

### S4 – So funktioniert es (`#so-funktionierts`)

| # | Titel | Text |
| --- | --- | --- |
| 01 | `TAG anlegen` | `Konto erstellen, Preset wählen, Region bestätigen. Der TAG erhält seine Kennung.` |
| 02 | `Inhalte hinterlegen` | `Blöcke füllen: Text, Bilder, Dokumente, Verlauf. Sichtbarkeit je Block festlegen.` |
| 03 | `Anbringen` | `QR-Code drucken oder NFC-TAG beschreiben. Der Code bleibt gültig, auch wenn sich der Inhalt ändert.` |
| 04 | `Scannen und aktuell halten` | `Besucher scannen ohne App. Du änderst Inhalte, startest Freigaben oder übergibst den TAG.` |

- Unterzeile: `Vier Schritte. Kein Neudruck, wenn sich etwas ändert.`
- Abschluss: Textlink `Alle Funktionen im Detail` → `/de/funktionen`.

### S5 – Fähigkeiten und Erweiterbarkeit (`#funktionen`)

Sechs Karten, jede mit Verfügbarkeits-Chip (`verfügbar` / `in Vorbereitung`):

| # | Fähigkeit | Text | Chip |
| --- | --- | --- | --- |
| 1 | `TAG-Vault` | `Inhalte als klare Seite: Text, Galerie, Dokumente, Verlauf – mit Sichtbarkeit je Block.` | `verfügbar` |
| 2 | `Verlauf` | `Wartungen, Prüfungen, Übergaben: Datum, Ereignis, Notiz, Beleg als Dokument.` | `verfügbar` |
| 3 | `Lost & Found` | `Fundmeldung ohne Konto, Rückgabestatus, keine sichtbare Telefonnummer.` | `verfügbar` |
| 4 | `Gästebuch` | `Moderierte Beiträge zu Veranstaltungen und Orten.` | `verfügbar` |
| 5 | `Chat` | `Direkter Austausch zwischen Besitzer und Finder bzw. Gast.` | `in Vorbereitung` |
| 6 | `Check-in & Sammlungen` | `Besuche sammeln, Rallys und Aktionen auswerten.` | `in Vorbereitung` |

Abschluss der Sektion [A]:

> **Fähigkeiten hinzufügen.** Du startest mit einem Preset und ergänzt später, was du brauchst. Der TAG bleibt derselbe – nur seine Fähigkeiten wachsen.
> Button: `TAG anlegen`

### S6 – Claim-PIN: vorproduzierten TAG übernehmen

```text
[ TAG scannen ]  ->  [ PIN eingeben ]  ->  [ TAG gehört dir ]
```

| Element | Text |
| --- | --- |
| `h2` | `TAG übernehmen mit Claim-PIN.` |
| Absatz | `Auf jeder vorproduzierten Karte steht eine achtstellige Claim-PIN. Einmal eingeben, danach gehört der TAG zu deinem Konto. Die PIN ist danach verbraucht.` |
| Schritt 1 | `TAG scannen` – `Die Seite zeigt: Dieser TAG ist noch nicht zugeordnet.` |
| Schritt 2 | `PIN eingeben` – `Acht Ziffern, fünf Versuche, danach 30 Minuten Sperre.` |
| Schritt 3 | `Fertig` – `Du setzt eine eigene Owner-PIN und beginnst mit den Inhalten.` |
| Sicherheitshinweis | `Die PIN wird nie im Klartext gespeichert. Falsche Eingaben verraten nicht, ob ein TAG existiert.` |
| Link | `Wie Claim funktioniert` → `/de/funktionen/claim-uebergabe` |

### S7 – Übergabe: TAG an eine andere Person

| Element | Text |
| --- | --- |
| `h2` | `TAG übergeben – kontrolliert und jederzeit widerrufbar.` |
| Absatz | `Du erzeugst eine Übergabe-PIN, die sieben Tage gilt. Wer sie eingibt, übernimmt Inhalte, Verlauf und Einstellungen. Dein Zugriff endet mit der Übergabe.` |
| Bullet 1 | `Nur mit aktiver Owner-Sitzung und erneuter Passwortbestätigung.` |
| Bullet 2 | `Drei Versuche, sieben Tage, danach verfällt die PIN.` |
| Bullet 3 | `Widerruf jederzeit – dann bleibt der TAG bei dir.` |
| Bullet 4 | `Der Besitzverlauf bleibt nachvollziehbar (Zeitpunkt, Vorgang).` |
| Hinweisbox | `Nach der Übergabe kann der neue Besitzer alles ändern – auch löschen. Übergib nur an Personen, denen du vertraust.` |
| CTA | `TAG übergeben` (führt in die Anwendung, nicht auf der Startseite ausführbar) |

### S8 – Zeitlich begrenzte Freigabe

| Element | Text |
| --- | --- |
| `h2` | `Inhalte für eine bestimmte Zeit freigeben.` |
| Absatz | `Manche Inhalte sind nicht für immer gedacht: Rechnungen, Zugangscodes, private Fotos. Gib sie für 5, 15, 30 oder 60 Minuten frei – danach endet der Zugriff automatisch.` |
| Dauer-Chips | `5 Min.` · `15 Min.` · `30 Min.` · `60 Min.` (statische Darstellung, keine Funktion auf der Startseite) |
| Beispielzeile | `Freigabe aktiv bis 14:35` |
| Bullet 1 | `Serverseitig erzwungen – kein Client kann verlängern.` |
| Bullet 2 | `Widerruf wirkt sofort, auch für bereits offene Sitzungen.` |
| Bullet 3 | `„Nur Besitzer“-Inhalte sind nie Teil einer Freigabe.` |
| Link | `Freigabe im Detail` → `/de/funktionen/freigabe` |

### S9 – Wartungshistorie und Betrieb (Deep Dive)

| Element | Text |
| --- | --- |
| `h2` | `Der TAG als Betriebstagebuch.` |
| Absatz | `Am Heizkessel, an der Maschine, am Aufzug: Jede Wartung bekommt einen Eintrag mit Datum, Ereignis, Notiz und Beleg. Wer vor dem Gerät steht, scannt und sieht den aktuellen Stand – ohne Ordner, ohne Rückfrage.` |
| Beispieltabelle | `Datum · Ereignis · Notiz · Beleg` mit drei Zeilen (`12.03.2026 · Wartung · Brenner gereinigt · Rechnung_2026-03.pdf`, `11.09.2026 · Prüfung · Abgaswerte in Ordnung`, `04.01.2027 · Störung · Zündelektrode getauscht`) |
| Bullet 1 | `Einträge sind unveränderlich dokumentiert (Datum + Vorgang).` |
| Bullet 2 | `Belege als PDF am Eintrag – Zugriff optional nur für Besitzer.` |
| Bullet 3 | `Mehrere Personen? Übergib den TAG an die Hausverwaltung.` |
| CTA | `Wartungs-TAG anlegen` |

### S10 – Für Organisationen

| Element | Text |
| --- | --- |
| `h2` | `Viele TAGs, eine Verwaltung.` |
| Absatz | `Tourismusverband, Einzelhandel, Kommune oder Produktionsbetrieb: Serien von TAGs mit Rollen, Kontingenten und einheitlichem Auftritt.` |
| Karte 1 | `Rally und Sammlungen` – `POIs als Stationen, Besuche sammeln, Fortschritt zeigen.` (Chip `in Vorbereitung`) |
| Karte 2 | `Gutschein-Aktionen` – `Sammeln über mehrere Läden, Belohnung einlösen.` (Chip `in Vorbereitung`) |
| Karte 3 | `Serien und Chargen` – `TAGs in Chargen produzieren und mit Claim-PIN ausgeben.` (Chip `verfügbar`) |
| Karte 4 | `Wartung und Prüffristen` – `Anlagen mit Historie, Fristen und Belegen.` (Chip `verfügbar`) |
| CTA | `Demo anfragen` → `/de/fuer-organisationen#demo` |

### S11 – Daten in deiner Region

| Element | Text |
| --- | --- |
| `h2` | `Daten in deiner Region.` |
| Absatz | `Bei der Anlage wählst du die Region deines TAGs. Inhalte und Medien liegen dort – nicht irgendwo.` |
| Tabelle | `Europa (EU-Jurisdiktion)` / `Global` mit Spalten *Inhalte*, *Medien*, *Kontodaten* |
| Bullet 1 | `Kein automatischer Wechsel zwischen Regionen.` |
| Bullet 2 | `Im Routing-Cache für den Scan liegen nur technische Kennungen.` |
| Bullet 3 | `Die Region steht in jedem TAG-Dashboard.` |
| Link | `Regionen im Detail` → `/de/regionen` |

### S12 – Preise (Struktur, ohne Zahlen bis zur Entscheidung D-4)

| Karte | Titel | Zeile | Stichpunkte | CTA |
| --- | --- | --- | --- | --- |
| 1 | `Kostenlos testen` | `0 €` | `ein TAG zum Ausprobieren` · `Content Vault` · `Europa-Region` | `Kostenlos starten` |
| 2 | `Einzel-TAG` | `Preis folgt` | `physischer TAG oder Selbstprint` · `alle Basis-Fähigkeiten` | `Mehr erfahren` |
| 3 | `Organisation` | `auf Anfrage` | `Serien und Chargen` · `Rollen` · `Claim-PIN-Ausgabe` | `Demo anfragen` |

### S13 – Häufige Fragen

| # | Frage | Antwort |
| --- | --- | --- |
| 1 | `Brauche ich eine App?` | `Nein. Wer scannt, öffnet eine Webseite. Zum Verwalten genügt ein Konto im Browser.` |
| 2 | `Kann ich den Inhalt später ändern?` | `Ja. Der TAG bleibt, die Seite ändert sich – beim nächsten Scan sichtbar.` |
| 3 | `Wo liegen meine Daten?` | `In der Region, die du bei der Anlage wählst: Europa (EU-Jurisdiktion) oder global.` |
| 4 | `Was ist eine Claim-PIN?` | `Ein achtstelliger Code auf vorproduzierten TAGs. Einmal eingeben, danach gehört der TAG zu deinem Konto.` |
| 5 | `Kann ich einen TAG weitergeben?` | `Ja. Du erzeugst eine Übergabe-PIN, die sieben Tage gilt und jederzeit widerrufen werden kann.` |
| 6 | `Wie lange können Inhalte freigegeben werden?` | `5, 15, 30 oder 60 Minuten, maximal 24 Stunden. Danach endet der Zugriff automatisch.` |
| 7 | `Was passiert, wenn ich die Owner-PIN vergesse?` | `Du meldest dich mit deinem Konto an und setzt eine neue PIN. Die PIN allein ist kein Zugang zu deinem Konto.` |
| 8 | `Kann ich weitere Fähigkeiten ergänzen?` | `Ja. Du startest mit einem Preset und ergänzt Fähigkeiten, ohne den TAG zu tauschen.` |

`FAQPage`-JSON-LD deckungsgleich mit dem sichtbaren Text.

### S14 – Abschluss, Sticky-CTA, Footer

| Element | Text |
| --- | --- |
| Abschluss-`h2` | `Dein TAG ist in zwei Minuten angelegt.` |
| Absatz | `Preset wählen, Inhalte hinterlegen, anbringen. Region und Zugriff legst du selbst fest.` |
| Primär-CTA | `TAG anlegen` |
| Sekundär-CTA | `Preise ansehen` → `/de/preise` |
| Sticky-CTA | `Kostenlos starten` + Button `TAG anlegen` (ab 600 px Scroll, bis S14 sichtbar ist) |
| Footer | Icon + Wortmarke, Spalten `Produkt` (Funktionen, Presets, Regionen, Preise), `Für Organisationen` (Rally, Gutscheine, Serien, Demo), `Hilfe` (Hilfe, FAQ, Kontakt), `Rechtliches` (Impressum, Datenschutz, AGB) |
| Fußzeile | `© 2026 myQR24` · `Keine Cookies zu Analysezwecken` · Sprachumschalter |

### 9.1 Sektionsmatrix

| Sektion | Inhalt | Assets | Abhängig von |
| --- | --- | --- | --- |
| S1 Header | Navigation | `icon.svg` | – |
| S2 Hero | Copy + Beispiel-TAG | `qr-icon` nicht nötig; QR-SVG | `EXAMPLE_TAG_ID` (D-7) |
| S3 Presets | 3 Karten | – | Preset-Namen (D-5) |
| S4 Schritte | 4 Schritte | – | – |
| S5 Fähigkeiten | 6 Karten | 6 Icons | Feature-Verfügbarkeit (4.3) |
| S6 Claim | Flow + Copy | – | Claim-Mechanik (5.1) |
| S7 Übergabe | Flow + Copy | – | Übergabe-Mechanik (5.2) |
| S8 Freigabe | Copy + Chips | – | Freigabe-Mechanik (6) |
| S9 Wartung | Copy + Beispieltabelle | – | Blocktyp „Verlauf“ |
| S10 Organisationen | 4 Karten | – | Roadmap-Chips |
| S11 Regionen | Tabelle | – | Kapitel 3 |
| S12 Preise | 3 Karten | – | D-4 |
| S13 FAQ | 8 Einträge | – | – |
| S14 Abschluss/Footer | Copy + Spalten | `icon.svg` | – |

### 9.2 Länge

Ziel: bis zum Footer **≤ 9 Bildschirmhöhen** mobil. Keine Pop-ups, keine Karussells, keine Video-Autoplays.

---

## 10. Unterseiten (v1)

| Seite | Zweck | Inhalt (Mindestumfang) |
| --- | --- | --- |
| `/de/funktionen` | Erklären, was ein TAG kann | Anker `#content-vault`, `#event`, `#lost-found`, `#features`; je Preset Startblöcke, Fähigkeiten, Beispiel; Tabelle der Sichtbarkeiten |
| `/de/funktionen/claim-uebergabe` | Vertrauen in Claim und Übergabe | Ablauf beider Vorgänge, Fristen, Grenzen, Fehlerfälle, „was passiert bei Verlust der PIN“ |
| `/de/funktionen/freigabe` | Zeitfenster verstehen | Sichtbarkeitsmatrix, Dauern, Widerruf, Beispiel eines Handwerkers vor Ort |
| `/de/regionen` | Datenhaltung erklären | Regionen `eu`/`world`, was wo liegt, was der Routing-Cache enthält und was nicht; Hinweis „Jurisdiktion ist bei Erstellung fest“ |
| `/de/preise` | Kosten | Karten, Vergleichstabelle, FAQ; **keine** Zahlen bis D-4 entschieden |
| `/de/fuer-organisationen` | B2B | Serien/Chargen, Claim-PIN-Ausgabe, Rollen, Rally und Gutscheine als Roadmap, Demo-Formular |
| `/de/ueber-uns` | Betreiber | Wer betreibt myQR24, Haltung zu Daten, Kontakt; Angaben nur mit echten Namen |
| `/de/hilfe` | Selbsthilfe | Die acht FAQ aus S13, Anleitungen (PIN zurücksetzen, TAG übergeben, Freigabe starten), Kontakt |
| `/de/kontakt` | Kontakt | Mailto oder Formular (ohne Tracker) |
| `/de/impressum`, `/de/datenschutz`, `/de/agb` | Pflicht | Anbieter, Verarbeitung je Region, Rechte, Laufzeiten |

Regeln: Jede Unterseite nutzt S1-Header und S14-Footer, hat ein `h1`, `canonical`, `meta description` und steht in `sitemap.xml`.

---

## 11. Registrierung und Anmeldung

Die Masken bleiben in der **account-app** (`account.myqr24.com`); die Startseite verlinkt nur. Damit gelten CSRF-, Cookie- und Regionenlogik der bestehenden Implementierung.

```text
/de/  ->  "TAG anlegen"  ->  account.myqr24.com/register
        ?redirect_uri=https://app.myqr24.com/auth/callback
        &state=<nonce>&lang=de
```

| Aspekt | Festlegung |
| --- | --- |
| Registrierung | E-Mail → Aktivierungslink → Passwort (min. 10 Zeichen) |
| Region | Auswahl `Europa` / `Global`, Vorauswahl `Europa`. Die Konto-Region bestimmt, wo TAGs entstehen. |
| Anmeldung | E-Mail + Passwort, neutrale Fehlermeldungen, Sperre nach 5 Fehlversuchen |
| Nach Anmeldung | Einmal-Code an `app.myqr24.com/auth/callback`, dann TAG-Übersicht |
| Kein Session-Cookie auf `www.myqr24.com` | Die Startseite ist öffentlich und cachebar |
| Nicht in v1 | Google-Login, Magic Link, Passwort-Reset (nicht im Account-Vertrag; keine Platzhalter-Buttons) |

**Sichtbarer Hinweis zur Regionswahl [A]:**

> Die Region deines Kontos bestimmt, wo deine TAGs gespeichert werden. Die Wahl ist später nicht änderbar. Europa bedeutet Datenhaltung in der EU-Jurisdiktion.

---

## 12. TAG-Verwaltung in der Anwendung

### 12.1 Übersicht `/tags`

| Element | Inhalt |
| --- | --- |
| Kopfzeile | Konto-E-Mail, Konto-Region, Button `Neuer TAG` |
| Liste | je TAG: Name, Preset-Chip, `tagId` (Monospace), Status (`aktiv`, `PIN`, `Freigabe`, `gesperrt`), Region, letzte Änderung |
| Filter | Preset, Status, Region |
| Leerzustand | `Noch kein TAG. Wähle ein Preset und lege los.` + drei Preset-Karten |

### 12.2 Neuer TAG `/tags/new`

1. Preset wählen (drei Karten mit Kurzbeschreibung).
2. Name und optionaler Untertitel.
3. Region bestätigen (Vorauswahl = Konto-Region; Abweichung nicht möglich).
4. Optional sofort Owner-PIN setzen.
5. Ergebnis: `tagId`, QR-Download (SVG/PNG in drei Größen), Anleitung zum Anbringen.

### 12.3 TAG-Detail `/tags/{tagId}`

| Bereich | Inhalt |
| --- | --- |
| Kopf | Name, `tagId`, Preset, Status, Region, `Vorschau` (öffnet `/tag/{tagId}`) |
| Fähigkeiten | Liste mit `Hinzufügen`/`Entfernen`; deaktivierte Fähigkeiten mit Grund |
| Inhalte | Kurzübersicht der Blöcke mit Sichtbarkeit; Button `Bearbeiten` |
| Schutz | `Owner-PIN` setzen/ändern, `Besucher-PIN` setzen/entfernen, Freigabe starten |
| Besitz | `TAG übergeben`, Besitzverlauf (Zeitpunkt, Vorgang) |
| Gefahrenzone | `TAG deaktivieren` (Scan liefert neutrale Meldung), `Löschen` (mit Bestätigung und Wartezeit) |

### 12.4 Editor `/tags/{tagId}/content`

- Blöcke: `Kopfbereich`, `Text`, `Galerie`, `Dokumente`, `Link`, `Verlauf`, `Hinweis`, `Kontakt`.
- Jeder Block: Titel, Inhalt, **Sichtbarkeit**, Reihenfolge (Drag & Drop mit Tastaturalternative).
- Verlauf: Einträge mit Datum, Ereignis, Notiz, optional Dokument. Einträge sind nach dem Speichern unveränderlich; Korrekturen werden als neuer Eintrag erfasst (`Korrektur zu …`).
- Medien: Upload mit Fortschritt, Typ- und Größenprüfung, Status `wird geprüft` / `verfügbar` / `abgelehnt`.
- Veröffentlichen: `Änderungen veröffentlichen` erzeugt eine neue Revision; Hinweis „Wirksam beim nächsten Scan“.

### 12.5 Schutz und Freigabe `/tags/{tagId}/access`

```text
Owner-PIN:        [ setzen ] [ ändern ]        Status: gesetzt am 12.03.2026
Besucher-PIN:     [ setzen ] [ entfernen ]      Status: nicht gesetzt
Freigabe:         [ Nur geteilte ] [ Auch private ]  [ 15 Min. ]  [ Freigabe starten ]
Letzte Freigaben: 12.03.2026 14:20 (15 Min.) - 11.03.2026 09:05 (5 Min.)
```

### 12.6 Besitz und Übergabe `/tags/{tagId}/ownership`

| Zustand | Anzeige |
| --- | --- |
| Eigenbesitz | `Du besitzt diesen TAG.` + Button `TAG übergeben` |
| Übergabe erzeugt | PIN (12 Zeichen) mit Kopierfunktion, Ablaufdatum, Button `Widerrufen` |
| Übergabe angenommen | `Dieser TAG gehört jetzt {E-Mail}.` + Besitzverlauf |
| Claim ausstehend | `Einrichtung nicht abgeschlossen.` + Button `Einrichtung fortsetzen` (7 Tage) |

### 12.7 Ansichten für Besucher

| Zustand | Anzeige |
| --- | --- |
| TAG nicht zugeordnet | `Dieser TAG ist noch nicht zugeordnet.` + `TAG übernehmen` (Claim-PIN) |
| Aktiv, öffentlich | TAG-Seite mit `public`-Blöcken |
| Aktiv, `pin_required` | PIN-Feld (Besucher-PIN), neutrale Fehlermeldung |
| Freigabe aktiv | TAG-Seite + Banner `Freigabe aktiv bis HH:MM` |
| Freigabe abgelaufen | `Die Freigabe ist abgelaufen.` + optional `Zugriff anfragen` |
| Gesperrt oder abgelaufen | neutrale Meldung, keine Inhalte, kein Hinweis auf den Besitzer |

---

## 13. Technische Umsetzung

### 13.1 Auslieferung der Startseite

| Aspekt | Festlegung |
| --- | --- |
| Weg A (**Empfehlung**) | Cloudflare Pages, Projekt `myqr24-home`, HTML zur Build-Zeit gerendert, Assets unverändert aus `public/` |
| Weg B | Der bestehende Worker `apps/platform-home` wird zum Router mit mehreren Templates (kein Build-Schritt) |
| Client-JS | maximal 20 KB gzip; nur Sticky-CTA, Sprachvorbelegung, PIN-Feld-Formatierung |
| Redirects | `/ /de/ 302`, `/de/anmelden`, `/de/registrieren` |
| Migration | Route `www.myqr24.com/*` aus `apps/platform-home/wrangler.toml` entfernen, Custom Domain auf das Pages-Projekt binden |

### 13.2 Bindings der TAG-Anwendung (Zielbild)

```toml
# Region Europa
[[d1_databases]]        # je Umgebung
binding = "APP_DB_EU"
database_name = "tag-db-eu"

[[r2_buckets]]
binding = "PRIVATE_CONTENT_EU"
bucket_name = "myqr24-content-eu"

# Region Global
[[d1_databases]]
binding = "APP_DB_WORLD"
database_name = "tag-db-world"

[[r2_buckets]]
binding = "PRIVATE_CONTENT_WORLD"
bucket_name = "myqr24-content-world"
```

- Die Auswahl erfolgt **serverseitig** über die Region des TAGs, die aus der signierten Anfrage bzw. der Routing-Projektion stammt; niemals aus einem frei wählbaren Query-Parameter.
- Bestehende Bindings (`APP_DB`, `PRIVATE_CONTENT`, `MEDIA_SIGNER`) bleiben für Staging erhalten und werden in die Regionalstruktur überführt (Etappe W4).
- Secrets: `APP_PIN_PEPPER`, `APP_MEDIA_SIGNER_KEY`, `APP_CONTENT_PUBLISH_KEY` – ausschließlich als Worker-Secrets, nie im Client.

### 13.3 Header-Regeln (Startseite)

| Regel | Wert |
| --- | --- |
| CSP | `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` |
| HTML-Cache | `public, max-age=0, must-revalidate` |
| Assets | `public, max-age=31536000, immutable` (Hash im Dateinamen) |
| Methoden | `GET`/`HEAD`, sonst `405` |
| `x-content-type-options` | `nosniff` |
| `referrer-policy` | `strict-origin-when-cross-origin` |
| `permissions-policy` | `camera=(), microphone=(), geolocation=()` |

### 13.4 Struktur der home-app

```text
apps/home-app/
  doc/Plattform-Spezifikation.md
  assets/screenshots/          (Referenzmaterial, nicht deployen)
  content/de/                  (Seiteninhalte, Markdown + Frontmatter)
  public/brand/                (icon.svg, qr-icon-192.png, qr-icon-512.png, qr-icon.png)
  public/fonts/                (Inter, JetBrains Mono)
  src/layout/                  (Header, Footer, Cards, Mockups)
  src/pages/                   (je Seite ein Template)
  src/styles/                  (tokens.css, base.css, components.css)
  scripts/build.mjs            (dist/ inkl. sitemap.xml, og:image)
  test/                        (HTML-, Link-, A11y-Tests)
```

### 13.5 Datenmodell-Erweiterungen (Anhang A)

Neue bzw. erweiterte Tabellen in der TAG-Datenbank: `tag_ownership`, `ownership_events`, `tag_claims`, `tag_releases`, `tag_features`, sowie `region` in `tag_routing`.

---

## 14. SEO, Recht, Datenschutz

### 14.1 Metadaten

| Element | Wert |
| --- | --- |
| `<title>` | `myQR24 – QR- und NFC-TAGs mit Inhalten, die mitwachsen` |
| `meta description` | `Ein TAG für Wartung, Fundmeldung oder Veranstaltung: Inhalte jederzeit ändern, ohne App beim Scan, Zugriff per PIN, befristet freigebbar, Daten in deiner Region.` |
| `canonical` | selbstreferenziell, absolute URL |
| Open Graph | `og:title`, `og:description`, `og:image` (1200 × 630 aus `icon.svg`), `og:locale=de_DE` |
| Strukturierte Daten | `Organization`, `WebSite`, `FAQPage` (S13) |
| `robots.txt` | `Allow: /` + `Sitemap:`; Anwendungs- und Auth-Routen `noindex` |
| `sitemap.xml` | nur `200`-Seiten, `lastmod` aus dem Build |

### 14.2 Datenschutz-Grundsätze

1. Keine Analyse-Cookies, keine Tracker, keine Drittanbieter-Ressourcen (Schriften und Icons self-hosted).
2. Kein Cookie-Banner erforderlich; im Footer steht `Keine Cookies zu Analysezwecken`.
3. Formulardaten gehen an die account-app, nicht an die home-app.
4. Personenbezug nur, wo er nötig ist: E-Mail im Konto, Freitext in Fundmeldungen.
5. Fundmeldungen sind für den Besitzer sichtbar, nicht öffentlich; Telefonnummern werden nie automatisch angezeigt.
6. Audit-Daten enthalten Vorgang und Zeitpunkt, keine Roh-IP.

### 14.3 Pflichtangaben in der Datenschutzerklärung

- Verantwortlicher und Kontakt.
- Verarbeitung je Region (Konto-Region, TAG-Region, Medien-Region).
- Empfänger: Cloudflare (Hosting, D1, R2, KV), Mailversand für Konto-Mails.
- Speicherdauern: Konto bis Löschung, TAG-Inhalte bis Löschung, Freigaben bis Ablauf, Audit 12 Monate, Medien nach Löschung 30 Tage Papierkorb.
- Rechte: Auskunft, Berichtigung, Löschung, Export (ZIP), Widerspruch, Beschwerde.
- Hinweis: Die Jurisdiktion ist bei Erstellung fest; ein Regionswechsel ist nur als beauftragter Umzug möglich.

---

## 15. Funktions-Roadmap (Ideenkatalog)

Breit gesammelt, **nicht** Teil von v1. Jede Zeile nennt die Voraussetzung, damit nichts versprochen wird, was technisch fehlt.

### 15.1 Sammeln, Rallys, Aktionen

| ID | Idee | Zielgruppe | Voraussetzung | Status |
| --- | --- | --- | --- | --- |
| `collection` | Rally über POIs: Stationen, Fortschritt, Abschluss | Tourismus, Kommunen | `tag-checkin`, Sammlungsmodell, Kartenansicht | geplant v1.2 |
| `voucher` | Gutschein einlösen bei erreichtem Fortschritt | Einzelhandel, Eisdielen | `collection` + Einlöse-Codes + Betrugsschutz | geplant v1.3 |
| `multi-tenant-rally` | Verbund mehrerer Läden mit gemeinsamer Aktion | Innenstadt-Marketing | Organisationen, Rollen, Kontingente | geplant v2 |
| `leaderboard` | Rangliste (optional pseudonym) | Veranstalter, Rallys | Datenschutzentscheidung, Opt-in | geplant |
| `stamp-card` | Digitale Stempelkarte | Gastronomie | `collection` + Einlösung | geplant |

### 15.2 Betrieb, Wartung, Prüfpflichten

| ID | Idee | Zielgruppe | Voraussetzung | Status |
| --- | --- | --- | --- | --- |
| `maintenance` | Wartungs-Preset mit Verlauf, Fristen, Belegen | Privat, Handwerk, Hausverwaltung | Blocktyp `Verlauf` (v1), Fristberechnung | teilweise v1 |
| `reminder` | Erinnerung vor Fälligkeit per E-Mail | Betriebe | Mailversand aus der TAG-Anwendung (heute nur account-app) | geplant v1.2 |
| `inspection` | Prüfplakette für Feuerlöscher, Aufzug, Elektro | Facility | `maintenance` + Prüfintervalle | geplant |
| `fleet` | Maschinenpark mit mehreren TAGs und Übersicht | Produktion | Serien/Chargen, Sammelansicht | geplant |
| `handover-protocol` | Übergabeprotokoll für Verleih (Foto, Zustand, Bestätigung) | Verleih, Maschinen | Medien + Verlauf + Bestätigung | geplant |
| `audit-export` | Nachweis-Export (PDF/CSV) je TAG | Betrieb, Prüfer | Verlauf + Export | geplant |

### 15.3 Orte und öffentliche TAGs

| ID | Idee | Zielgruppe | Voraussetzung | Status |
| --- | --- | --- | --- | --- |
| `poi-guide` | Ortsseite mit Führung, Bildern, Audio, Mehrsprachigkeit | Museen, Tourismus | Betreiberprüfung, Moderation, Sprachinhalte | geplant v1.2 |
| `trail` | Wegpunkt- und Gipfel-TAG mit Etappen | Tourismus | `poi-guide` + `collection` | geplant |
| `exhibit` | Museums-Objekt mit Detailseite | Museen | `poi-guide` | geplant |
| `menu` | Speisekarte, tagesaktuell | Gastronomie | `tag-vault` genügt | mit v1 möglich |
| `event` | Veranstaltungs-TAG mit Zeitfenster, Gästebuch, Galerie | Veranstalter | – | **v1** |

### 15.4 Kommunikation und Moderation

| ID | Idee | Zielgruppe | Voraussetzung | Status |
| --- | --- | --- | --- | --- |
| `tag-chat` | 1:1-Chat Besitzer ↔ Finder oder Gast | Gegenstände | Chat-Speicher, Missbrauchsschutz | geplant v1.1 |
| `tag-guestbook` | Gästebuch mit Freigabe je Beitrag | Orte, Veranstaltungen | – | **v1** im Preset `event` |
| `release-request` | Besucher fragt eine Freigabe an | Handwerk, Besucher | Freigaben (v1) + Anfragen | geplant v1.1 |
| `report` | Missbrauch melden (Inhalt, Anbringung) | alle | Meldeweg, Moderation | geplant |

### 15.5 Plattform und Betrieb

| ID | Idee | Zielgruppe | Voraussetzung | Status |
| --- | --- | --- | --- | --- |
| `bulk` | Chargen und Serien mit Claim-PIN-Ausgabe | Organisationen, Druck | Claim (v1) + Chargenverwaltung | teilweise v1 |
| `team-roles` | Mehrere Personen je Organisation mit Rollen | Betriebe, Verbände | Organisationsmodell | geplant v2 |
| `api-webhooks` | REST-API und Webhooks für eigene Tools | Agenturen, IT | stabile API-Version, Schlüsselverwaltung | geplant v2 |
| `white-label` | Eigene Marke für Partner | Agenturen, Verleih | Branding-Schicht, Verträge | geplant v2 |
| `region-transfer` | Beauftragter Umzug zwischen Regionen | Unternehmen | Export/Import mit Prüfsumme, Audit | geplant v2 |
| `scheduled-publish` | Inhalte zeitgesteuert veröffentlichen | Veranstaltungen | Fensterlogik (6.5) | geplant v1.1 |
| `offline` | Scan-Ansicht offline lesbar | Baustellen, Berge | PWA-Cache, Konfliktregeln | geplant |
| `nfc-write` | NFC-TAG im Browser beschreiben | Selbstprint | Web-NFC-Unterstützung | geplant |
| `label-designer` | Druckvorlagen (Karte, Schild, Etikett) | alle | PDF-Erzeugung | geplant v1.2 |
| `analytics` | Datensparsame Zugriffszahlen je TAG | Besitzer | Aggregation ohne Personenbezug | geplant |

### 15.6 Regel für Roadmap-Kommunikation

- Auf der Website erscheinen Roadmap-Ideen **nur** mit Chip `in Vorbereitung` und ohne Datum.
- Keine Funktion wird beworben, bevor sie spezifiziert, gebaut und getestet ist.
- Jede neue Fähigkeit braucht: Spezifikationsabschnitt, Datenmodell, Tests, kurze Datenschutzfolgenabschätzung, Freigabe.

---

## 16. Akzeptanzkriterien

### 16.1 Startseite

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-01 | `/de/` liefert `200`, genau ein `h1`: „Ein TAG. Jeder Zweck. Ein Scan.“ | HTML-Test |
| AC-02 | Sektionen S1–S14 in der festgelegten Reihenfolge | HTML-Test |
| AC-03 | Header zeigt `icon.svg` + Wortmarke; Favicon ist `qr-icon-192.png` | HTML-Test |
| AC-04 | Kein Request an einen Drittanbieter-Host | Netzwerkprotokoll |
| AC-05 | Primär-CTA führt auf `{ACCOUNT_BASE_URL}/register` mit `redirect_uri`, `state`, `lang=de` | Klick-Test |
| AC-06 | Der QR der Hero-Karte öffnet die echte Beispiel-TAG-Seite; ohne `EXAMPLE_TAG_ID` entfällt QR und Bildunterschrift | manueller Scan + Konfigurationstest |
| AC-07 | Kein Menü- oder Footer-Link führt auf `404` | Link-Crawler |
| AC-08 | Keine Aussage widerspricht Kapitel 3–6 (Regionen, Claim, Freigabe) | Review |
| AC-09 | Keine Roadmap-Funktion erscheint ohne Chip `in Vorbereitung` | Review |
| AC-10 | Startseite ohne JavaScript vollständig lesbar und bedienbar | Test mit deaktiviertem JS |
| AC-11 | HTML ≤ 120 KB gzip, JS ≤ 20 KB gzip | Build-Report |
| AC-12 | Lighthouse mobil: Performance ≥ 95, Accessibility 100, SEO ≥ 95 | Lighthouse-CLI |

### 16.2 Regionen

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-13 | TAG-Anlage ohne Region ist nicht möglich; Vorauswahl = Konto-Region | UI-Test |
| AC-14 | Anfrage mit fremder Region liefert `409 region_mismatch` | API-Test |
| AC-15 | TAG-Daten liegen ausschließlich in der Region des TAGs (D1/R2) | Integrationstest |
| AC-16 | Routing-Projektion enthält keine personenbezogenen Felder | KV-Inspektion |

### 16.3 Claim und Übergabe

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-17 | Claim mit gültiger PIN ordnet den TAG dem Konto zu und verbraucht die PIN | E2E |
| AC-18 | Claim mit falscher PIN, bereits geclaimtem TAG und unbekanntem TAG liefert **identische** neutrale Antwort | E2E |
| AC-19 | Nach 5 Fehlversuchen ist der Claim 30 Minuten gesperrt | E2E |
| AC-20 | Übergabe-PIN ist 7 Tage gültig, einmalig und widerrufbar | E2E |
| AC-21 | Nach Übergabe sind alte Owner-Sessions und alte PINs ungültig | E2E |
| AC-22 | Übergabe an Konto einer anderen Region wird mit `region_mismatch` abgelehnt | E2E |

### 16.4 Freigaben

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-23 | `shared` ist ohne Freigabe unsichtbar, mit Freigabe sichtbar | E2E |
| AC-24 | `private` ist nur mit Freigabe `private` sichtbar | E2E |
| AC-25 | `ownerOnly` erscheint in keiner Besucher-Freigabe | E2E |
| AC-26 | Freigabe endet exakt nach Ablauf; danach `409 release_revoked` | Zeit-Test |
| AC-27 | Widerruf beendet offene Freigabe-Sessions sofort | E2E |
| AC-28 | Besucher sehen „Freigabe aktiv bis HH:MM“ | UI-Test |

### 16.5 Sicherheit

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-29 | Kein PIN-Wert und kein Claim-Wert erscheint in Logs oder Antworten | Log-Review |
| AC-30 | CSP ohne `unsafe-inline` für Skripte; keine Inline-Handler | Header-Test |
| AC-31 | Auth- und Anwendungsrouten tragen `noindex` | HTML-Test |
| AC-32 | Fehlermeldungen nennen keine internen Details | Review |

---

## 17. Offene Entscheidungen

| ID | Entscheidung | Optionen | Empfehlung | Blockiert |
| --- | --- | --- | --- | --- |
| **D-1** | Auslieferung der Startseite | Cloudflare Pages / Worker mit Templates | **Pages** | Kapitel 13, W1 |
| **D-2** | Regionszwang | Konto-Region zwingend / frei wählbar | **Konto-Region zwingend** | 3.1, AC-13 |
| **D-3** | Claim-Autorität im MVP | TAG-D1 / Control Plane (PHP) | **TAG-D1 mit identischem Vertrag**, Umzug später | 5.1 |
| **D-4** | Preise und Pakete | sofort / nach Produktentscheidung | S12 ohne Zahlen, `/de/preise` erst mit Werten | S12 |
| **D-5** | Preset-Anzeigenamen | deutsch / englisch | deutsch, `Content Vault` bleibt Eigenname | S3 |
| **D-6** | Übergabe-Fristen | 7 Tage / 30 Tage | **7 Tage**, Karenz 24 h | 5.2, AC-20 |
| **D-7** | Beispiel-TAG der Startseite | nur Staging / Production | **eigenes Production-Beispiel-TAG** (`EXAMPLE_TAG_ID`) | S2, AC-06 |
| **D-8** | Freigabe-Dauern | 5/15/30/60 min, max 24 h | **wie vorgeschlagen** | 6.2, AC-26 |
| **D-9** | Weitere Sprachen | nur `de` / `de` + `en` | **nur `de`** in v1 | 7.1 |
| **D-10** | Gästebuch in v1 | ja / nein | **ja**, nur im Preset `event` | 4.3 |
| **D-11** | Besucher-PIN | v1 / v1.1 | **v1** (Mechanik existiert bereits) | 6.1 |
| **D-12** | Schrift | Inter + JetBrains Mono / nur Inter | **Inter + Mono** für Kennungen | 8.3 |

---

## 18. Umsetzungsetappen

| Etappe | Inhalt | Ergebnis |
| --- | --- | --- |
| **W1 – Gerüst** | `apps/home-app` als Workspace, `tokens.css`, Header mit Logo-Assets, Footer, Build-Skript, `/healthz`, `/ → /de/` | deploybares Gerüst mit S1, S14 |
| **W2 – Startseite** | S2–S13 mit Copy, Beispiel-TAG-QR, Statuschips, ohne JS nutzbar | Startseite vollständig |
| **W3 – Unterseiten** | `/de/funktionen`, `/de/regionen`, `/de/preise` (Struktur), `/de/fuer-organisationen`, Hilfe, Recht | alle Links `200` |
| **W4 – Regionen** | `APP_DB_EU`/`APP_DB_WORLD`, R2 je Region, `region` in `tag_routing` und KV-Projektion, `region_mismatch` | AC-13…AC-16 |
| **W5 – Claim/Übergabe** | `tag_claims`, `tag_ownership`, `ownership_events`, `tag_transfers`; Endpunkte; Masken | AC-17…AC-22 |
| **W6 – Freigaben** | `tag_releases`, Sitzungsbindung, Banner, Widerruf, Audit | AC-23…AC-28 |
| **W7 – Abnahme** | Lighthouse, Tastatur/Screenreader, Link-Crawl, Scan-Test am Gerät, Log-Review | AC-01…AC-32 |

Reihenfolge: W1 → W2 → W3 parallel zu W4; W5/W6 nur nach W4 (sie brauchen die Regionstreue).

### 18.1 Vor W1 zu klären

1. D-1 (Pages/Worker) entscheiden.
2. D-7: Beispiel-TAG festlegen.
3. Bildmaterial für S9 (Wartung) und S10 (Organisationen) – echte Fotos, Nutzungsrechte.
4. Betreiberangaben für `/de/ueber-uns` und Impressum.
5. Juristische Prüfung der Rechtstexte.

---

## Anhang A – Datenmodell-Erweiterungen

```sql
-- Region eines TAGs (nach Anlage unveraenderlich)
ALTER TABLE tag_routing ADD COLUMN region TEXT NOT NULL DEFAULT 'eu'
  CHECK (region IN ('eu','world'));

-- Besitz
CREATE TABLE IF NOT EXISTS tag_ownership (
  tag_id        TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  owner_sub     TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('active','pending_setup','revoked')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

-- Besitzverlauf (append-only)
CREATE TABLE IF NOT EXISTS ownership_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_id        TEXT NOT NULL,
  event         TEXT NOT NULL CHECK (event IN
    ('claim','setup_completed','transfer_created','transfer_revoked','transfer_completed','released_by_support')),
  actor_sub     TEXT NULL,
  target_sub    TEXT NULL,
  created_at    TEXT NOT NULL
);

-- Claim-Credential (nur Hash)
CREATE TABLE IF NOT EXISTS tag_claims (
  tag_id          TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  pin_hash        TEXT NOT NULL,
  pin_version     INTEGER NOT NULL CHECK (pin_version >= 1),
  expires_at      TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until    TEXT NULL,
  consumed_at     TEXT NULL
);

-- Uebergabe-PIN (nur Hash, einmalig)
CREATE TABLE IF NOT EXISTS tag_transfers (
  id              TEXT PRIMARY KEY,
  tag_id          TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  pin_hash        TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  revoked_at      TEXT NULL,
  accepted_at     TEXT NULL
);

-- Zeitliche Freigaben
CREATE TABLE IF NOT EXISTS tag_releases (
  id            TEXT PRIMARY KEY,
  tag_id        TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  scope         TEXT NOT NULL CHECK (scope IN ('shared','shared_private')),
  starts_at     TEXT NOT NULL,
  ends_at       TEXT NOT NULL,
  revoked_at    TEXT NULL,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

-- Zusätzliche Fähigkeiten je TAG
CREATE TABLE IF NOT EXISTS tag_features (
  tag_id        TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  feature_id    TEXT NOT NULL,
  enabled_at    TEXT NOT NULL,
  disabled_at   TEXT NULL,
  PRIMARY KEY (tag_id, feature_id)
);
```

Regeln: `tag_id` ist die öffentliche ID, `owner_sub` ein Konto-Pseudonym. Keine Klartext-PINs, keine Roh-IPs, alle Zeitstempel UTC ISO-8601. Änderungen laufen über `database/main.sql` und eine neue Migration.

## Anhang B – Assets und Herkunft

| Asset | Quelle | Verwendung |
| --- | --- | --- |
| `icon.svg` | `apps/tag-app/dist/icon.svg` | Logo-Marke, Header, Footer, Basis für `og:image` |
| `qr-icon-192.png` | `apps/tag-app/dist/qr-icon-192.png` | Favicon, Header, Manifest |
| `qr-icon-512.png` | `apps/tag-app/dist/qr-icon-512.png` | `apple-touch-icon` |
| `qr-icon.png` | `apps/tag-app/dist/qr-icon.png` | nur Download und Pressemappe |
| Beispiel-QR | Build aus `EXAMPLE_TAG_ID` | Hero-Karte (S2), Claim-Block (S6) |

## Anhang C – Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 1.0 | 2026-12-11 | Erste eigenständige Spezifikation für Plattform und Startseite: regionale Datenhaltung, Presets und Fähigkeiten, Claim-PIN, Übergabe, zeitlich begrenzte Freigabe, TAG-Verwaltung, technische Umsetzung, Ideenkatalog, 32 Akzeptanzkriterien |
