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
| **home-app** | Positionierung, Presets erklären, Einstieg | keine Fachautorität, kein eigenes Session-Cookie (liest den Konto-Zustand per PKCE-Token, ADR-004) |
| **account-app** | Identität, Session, Region des Kontos | Identitätsautorität |
| **tag-app** | TAG-Verwaltung, Inhalte, Freigaben, Claim/Übergabe | nutzt die TAG-Datenbank, entscheidet nicht über Routing |
| **edge-router** | Scan auflösen, minimales Routing | technische Scan-Autorität |

---

### 1.5 Systemgrenzen: Edge-first für Kunden, TCP für Registry und Vorfertigung

myQR24 teilt die Welt bewusst in zwei Betriebswelten:

| Welt | Verantwortung | Läuft auf |
| --- | --- | --- |
| **Kundenwelt (Edge)** | Konto, TAG anlegen, Inhalte, Freigaben, Claim-Einlösung, Übergabe, Lost & Found, Tarife/Entitlements | Cloudflare (Worker, D1, R2, KV) |
| **Verwaltungswelt (TCP/TCC)** | Ranges, Vorrats- und Produktionschargen, Claim-PIN-Erzeugung, Lifecycle-Sperren, Routing-Publishing, Audit, Support | Dogado (Laravel/MySQL) |

Drei Leitplanken:

1. **Kein TCP im Kundenpfad.** Keine synchronen Aufrufe, kein Fallback auf TCP bei Edge-Ausfall. Der Kunde arbeitet immer.
2. **TCP bleibt Autorität für Existenz und Ausgabe** eines TAGs (Range, Block, Produkt, Sperre).
3. **Die Edge bleibt Autorität für Interaktion** (Owner, Inhalte, Freigaben, Claim-Verbrauch) und versorgt TCP nachgelagert über Ereignisse.

Die vollständige Abgrenzung, die Verantwortungsmatrix und die Schnittstellen stehen in **Kapitel 19**.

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

### 3.5 Regionale Ausgabe (Vorratsblöcke)

- **Jeder Vorratsblock gehört zu genau einer Region** (`eu` oder `world`). Eine Ausgabe über Regionsgrenzen ist nicht möglich.
- Die `tagId` entsteht im Regional-D1 des Blocks (Zähler + Reservierung), die Feistel-Kodierung erfolgt über den Codec-Worker (`tag-codec-internal-v1`).
- **Free-Range und Self-Print-Range existieren je Region** (`free-print-eu`, `free-print-world`, `selfprint-eu`, `selfprint-world`).
- Ein Regionswechsel eines TAGs ist nicht vorgesehen; ein Umzug bleibt ein beauftragter Export/Import (Kapitel 3.3).
- Reicht der Vorrat einer Region nicht, antwortet die API `503 issuance_unavailable` – **kein** Ausweichen auf die andere Region.

**Konfiguration** (Details in [`Preis-und-Feature-Matrix.md`](Preis-und-Feature-Matrix.md) und Kapitel 4.6):

| Schlüssel in `TAG_CONFIG` | Zweck |
| --- | --- |
| `tag-range-index` | Range-Einträge inkl. `free-print-*` und `selfprint-*` |
| `group:free-print` / `group:selfprint` | Feature-Set der Gruppe (kein `redirect` → 302 auf die App) |
| `issuance-blocks` | Blockdefinitionen, Quoten, Region, Preset-Erlaubnis |
| `price-tiers` / `feature-config` | Preise, Stufen, Laufzeiten, Grenzen |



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

Vier Presets decken den Start ab. Weitere Presets folgen, sobald die Basis steht.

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

#### 4.2.4 `dynamic-link` – der Weiterleitungs-TAG (einfachste Form)

| Aspekt | Festlegung |
| --- | --- |
| Für wen | ein Link, der sich ändern darf: Profil, Terminbuchung, Speisekarte, Aktionsseite, Shop |
| Fähigkeiten | `redirect` (besitzerverwaltet) |
| Startblöcke | **keine** – der TAG hat keinen Inhalt, nur ein Ziel |
| Besonderheit | Ziel jederzeit änderbar, kein R2, keine Moderation, keine Blöcke → **günstigste Stufe** (Starter 5 €, Free 14 Tage) |
| Beispiel | „Metall-TAG am Hundehalsband → meine Profilseite, die ich ändern kann“ |
| Reifegrad | v1 |

**Regeln:** genau ein HTTPS-Ziel (max. 2048 Zeichen), keine IP-Literale, kein `localhost`/`.internal`, keine myQR24-Hosts (Loop), Zwischenseite bei den ersten drei Scans auf einen neuen Host. Scan-Ausführung nach Entscheidung D-20 (App-Redirect in v1).

### 4.3 Fähigkeiten im Detail

| Feature-ID | Funktion | Daten | v1 |
| --- | --- | --- | --- |
| `tag-vault` | TAG-Seite mit Blöcken, Galerie, Dokumenten, Verlauf | tag-D1 + R2 | **ja** |
| `lost-found` | Fundmeldung, Rückgabestatus, optional Chat | tag-D1 | **ja** |
| `tag-guestbook` | moderierte Beiträge (Text, Foto) | tag-D1 + R2 | **ja** (im Preset `event`) |
| `tag-chat` | 1:1-Thread zwischen Besitzer und Finder/Gast | tag-D1 | nein (v1.1) |
| `tag-checkin` | Besuche, Sammlungen, Kampagnen | tag-D1 | nein (v1.2) |
| `redirect` | Scan leitet auf ein besitzerverwaltetes HTTPS-Ziel um (`dynamic-link`) | tag-D1 (Ziel-URL) | **ja** (v1) |

### 4.4 Erweiterbarkeit durch den Besitzer

- Neue Fähigkeiten werden im TAG-Dashboard **additiv** ergänzt („Fähigkeit hinzufügen“); das Preset bleibt unverändert.
- Jede Fähigkeit hat **Voraussetzungen** (z. B. Gästebuch braucht Moderation) und **Quoten** (in v1: max. 3 aktive Fähigkeiten je TAG).
- Wird eine Fähigkeit entfernt, bleiben ihre Daten 30 Tage wiederherstellbar, danach greift die Löschroutine.
- Nicht verfügbare Fähigkeiten erscheinen **nicht** als „bald verfügbar“, sondern fehlen (keine leeren Versprechen).

---

### 4.6 Vorratsblöcke und Ausgabekette

Vorratsblöcke sind **Konfiguration in KV**, der Verbrauch ist **Zustand in D1**.

```text
KV TAG_CONFIG
 ├─ tag-range-index        free-print-eu | free-print-world | selfprint-eu | selfprint-world
 ├─ group:free-print       featureIds: ["tag-vault"]      (kein redirect -> 302 auf /tag/{tagId})
 ├─ group:selfprint        featureIds: ["tag-vault"]
 ├─ issuance-blocks        Blockdefinitionen (Region, Quota, Presets, Source)
 ├─ price-tiers           Preisstufen
 └─ feature-config        Laufzeiten, Grenzen, Eigenschaften je Feature
```

**Ausgabekette beim Anlegen eines TAGs** (`POST /api/v1/tags`):

1. Konto-Session prüfen, Region aus dem Konto ableiten (keine freie Wahl).
2. Passenden Block aus `issuance-blocks` wählen (`status=open`, Region, Preset erlaubt, Quota frei).
3. **D1 atomar**: Zähler erhöhen → `decodedValue` reservieren (`tag_issuance_counter`). Kein KV-Zähler.
4. **Codec-Worker** über Service-Binding: `POST /api/v1/codec/encode` → `tagId`.
5. **D1**: `tag_routing`, `tag_issuance` (mit `blockId`, `source`), `tag_ownership(pending_setup)`, `tag_entitlements`.
6. **Kein KV-Eintrag pro TAG.** Der Router löst über Range + Gruppe und leitet auf `/tag/{tagId}`; Status und Inhalte kommen aus D1.
7. Outbox-Eintrag `tag.issued` für die spätere Verwaltung (Kapitel 19).

Fehlerfälle: `issuance_unavailable` (Block leer/gesperrt), `codec_unavailable` (reservierter Wert bleibt verbraucht – dokumentiert), `preset_not_allowed`, `region_mismatch`, `quota_exceeded`, `tier_too_low`.

### 4.7 Lebenszyklus eines Vorratsblocks

| Status | Bedeutung | Wirkung |
| --- | --- | --- |
| `open` | Ausgabe erlaubt | TAGs können entstehen |
| `exhausted` | Quota oder Wertebereich erschöpft | keine Ausgabe, `503 issuance_unavailable` |
| `blocked` | von der Verwaltung gesperrt (Missbrauch, Fehler) | keine Ausgabe, bestehende TAGs unverändert |
| `retired` | blockiert dauerhaft, Nachfolgeblock aktiv | Ausgabe nur über Nachfolger |

- Blöcke werden **nur ergänzt, nie rückwirkend verändert**; ein neuer Block ist eine neue `blockId`.
- Kapazität wird durch **weitere Blöcke** erhöht (die Free-Range ist bewusst groß und erweiterbar).
- Wer Blöcke anlegen darf: in v1 die Konfiguration (Deployment), später TCP (Kapitel 19).



### 4.8 Preisstufen und Feature-Matrix

Sechs Stufen, in dieser Reihenfolge in der Kaufleiste (links → rechts):

| # | Stufe | Preis einmalig | Laufzeit | Verlängerung |
| --- | --- | --- | --- | --- |
| 1 | `Free` | 0 € | feature-abhängig (3 Tage – 1 Monat) | nur Upgrade |
| 2 | `Starter` | 5 € | 24 Monate | +36 Monate |
| 3 | `Standard` | 10 € | 24 Monate | +36 Monate |
| 4 | `Comfort` (empfohlen) | 15 € | 24 Monate | +36 Monate |
| 5 | `Premium` | 20 € | 24 Monate | +36 Monate |
| 6 | `All Inclusive` | 50 € | 24 Monate | +36 Monate |

**Grundregeln:**

1. **Ein TAG, eine Stufe.** Der Preis gilt pro TAG, nicht pro Konto.
2. Die Stufe muss **mindestens** der höchsten `minTier` der Features des Presets entsprechen (`tier_too_low`).
3. Preise, Laufzeiten, Grenzen und Eigenschaften liegen in KV (`price-tiers`, `feature-config`) – nicht im Code.
4. **Gating passiert in der Anwendung**, nie im Edge-Router: der Router kennt keine Stufen.
5. Vollständige Matrix (Feature × Stufe × Grenzen): [`Preis-und-Feature-Matrix.md`](Preis-und-Feature-Matrix.md).

### 4.9 Free-Kontingent, Test-Slot und Beispiel-TAGs

| Element | Festlegung |
| --- | --- |
| Free-TAGs pro Konto | **10**; sie bleiben im Konto, auch wenn sie inaktiv sind |
| Gleichzeitig aktiver Free-Test | **genau 1** (Test-Slot); alle anderen sind `dormant` |
| `dormant` | TAG angelegt, Inhalt editierbar, **öffentlich neutral**; Aktivierung erst, wenn der Slot frei ist |
| Testdauer | je Feature: `Lost & Found` **3 Tage**, `Dynamic Link`/`Content Vault` **14 Tage**, `Veranstaltung` **30 Tage** |
| Free-Grenzen | Content: **30 Bilder / 100 MB**, keine Dokumente · Event: **20 Bilder / 100 MB**, Video ≤ 30 s, kein Gästebuch |
| **Download im Free-Modus** | **keiner** – weder Bilder noch Dokumente noch Videos, weder für Besitzer noch für Gäste |
| Nach Testablauf | `limited`: Besucher neutral, Besitzer sieht Upgrade; Benachrichtigung „Inhalte werden in 14 Tagen gelöscht“ |
| Nach 14 Tagen | `deletion_pending` → Medien werden gelöscht, TAG-Datensatz bleibt leer und jederzeit kaufbar |
| Kauf | **gleiche `tagId`**, Inhalte bleiben, Grenzen greifen sofort, Laufzeit 24 Monate |
| Benachrichtigungen | unabhängig vom Slot frei testbar (Kapitel 4.13), Limit 20/Tag/Konto |
| Beispiel-TAGs | von der Plattform bereitgestellt, **nicht** claimbar, Banner „Beispiel-TAG“, zählen in keine Quote |

Der Free-Modus ist ein **befristetes Angebot**, kein Dauerprodukt. Er ist bewusst so begrenzt, dass sich ein Kauf lohnt – aber so vollständig, dass jede Funktion ausprobiert werden kann.

Der Free-Modus ist ein **befristetes Angebot**, kein Dauerprodukt. Nach Ablauf führt der Weg über die Preisleiter.

### 4.10 Entitlements, Upgrade und Verlängerung

```text
tag_entitlements(tag_id, tier, source, config_version, valid_from, valid_until,
                 renewal_count, status)
```

| Vorgang | Regel |
| --- | --- |
| Neukauf | Preis der Stufe, Laufzeit ab Freischaltung |
| Upgrade | **Differenz** der Stufenpreise, Laufzeit bleibt |
| Downgrade | nur zur Verlängerung |
| Verlängerung | +36 Monate; innerhalb **90 Tage Kulanz** zum alten Preis |
| Ablauf | `expired`; Daten 12 Monate, dann Löschung |
| Bestandsschutz | `config_version` am Entitlement gespeichert; neue Preise gelten erst bei Verlängerung |
| Zahlung | v1 manuelle Freischaltung/Import; Zahlungsanbieter als eigene Etappe (D-25) |

### 4.11 Vorproduzierte Spezial-TAGs (zurückgestellt)

Produktcharge in Sonderform (z. B. Metallaufkleber für eine Hundehalsband-Halterung): **erst kaufen, dann per Claim-PIN aktivieren.**

- Variante **V1 (Standard):** Die Charge wird mit fest gedruckten `tagId`s produziert; der Kauf ordnet die ID dem Kunden zu (Claim-PIN). „TAG-ID wird beim Kauf festgelegt" bedeutet hier **Zuordnung**, nicht Erzeugung.
- Variante **V2 (Alternative):** Der TAG trägt nur einen Claim-Code (`p.myqr24.com/c/{code}`); nach Aktivierung wird eine `tagId` zugewiesen.
- V1 braucht keinen neuen Auflösungspfad und ist deshalb Vorgabe; V2 bleibt dokumentierte Option (D-28).
- Diese Produktgruppe ist **nicht Teil von v1**.

### 4.12 Erweiterungen (Add-ons)

Zusätzlich zur Stufe kann der Besitzer **jederzeit** Erweiterungen kaufen – ohne neuen TAG und ohne Laufzeit-Reset:

| Erweiterung | Wirkung | Laufzeit | Preis (Konfiguration) |
| --- | --- | --- | --- |
| `storage_pack` | +Speicher, stapelbar | bis TAG-Ende | 3 € je +10 GB |
| `duration_extension` | +Laufzeit | eigenständig | 3 € je +36 Monate |
| `event_boost` | +100 Bilder und +5 GB für ein Event | **7 Tage**, endet automatisch | 2 € |
| `tier_upgrade` | höhere Stufe | wie TAG | Differenzpreis |

**Regeln**

1. **Wirksame Grenze = Stufe + aktive Erweiterungen.** Die Auflösung passiert serverseitig bei jeder schreibenden Aktion.
2. Free-TAGs können **keine** Erweiterung kaufen; erst Stufe kaufen, dann erweitern.
3. `event_boost` ist für den Veranstaltungsfall gedacht: mehrfach kaufbar, endet nach 7 Tagen automatisch, keine Kündigung, keine Verlängerung der TAG-Laufzeit.
4. `duration_extension` verlängert nur die Laufzeit, nicht die Grenzen.
5. Nach Ablauf einer Erweiterung bleiben Inhalte lesbar; neue Uploads über der Grenze werden mit `quota_exceeded` blockiert.
6. Jede Erweiterung ist ein eigener Kaufvorgang mit Beleg und im Dashboard sichtbar (`+10 GB bis 12.03.2028`).
7. Alle Preise stehen in KV (`addons`), nicht im Code – Anpassungen sind ohne Deployment möglich (Bestandsschutz nach `configVersion`).

### 4.13 Benachrichtigungen (E-Mail, Push, SMS optional)

| Kanal | Voraussetzung | Status |
| --- | --- | --- |
| **E-Mail** | Konto-Adresse (immer vorhanden) | **v1**, garantierter Kanal |
| **Push an die TAG-App** | PWA installiert **und** Berechtigung erteilt | **v1**, Komfortkanal |
| **SMS** | hinterlegte Nummer, Provider | dokumentiert, `planned` – keine Implementierung, keine Preise |

**Regeln**

1. Empfänger ist immer der **Besitzer**, nie ein Besucher.
2. Fehlt die Push-Berechtigung oder ist die Subscription abgelaufen (`404`/`410`), wird die Nachricht **automatisch per E-Mail** zugestellt – ohne Fehler für den Kunden.
3. Mehrere Geräte je Konto sind möglich (eine Subscription je Gerät); Nutzer können je Ereignistyp `email`/`push`/beides/aus wählen.
4. Push-Subscriptions sind **personenbezogene Gerätedaten** und bleiben in der Edge (Kapitel 19.8) – TCP sieht sie nie.
5. Im Free-Modus sind Benachrichtigungen **frei testbar**, begrenzt auf 20 pro Konto und Tag (kein Produktbestandteil, nur Missbrauchsschutz).
6. Es gibt einen Button **„Testbenachrichtigung senden“** (E-Mail + Push), damit man den Kanal ohne echtes Ereignis prüfen kann.

**Ereigniskatalog (Auszug):** `lost_found.report` (sofort), `test.expiring`, `content.deletion_warning`, `content.deleted`, `entitlement.expiring`, `entitlement.expired`, `quota.warning` (80/100 %), `boost.expiring`, `claim.completed`, `transfer.created`/`transfer.completed`, `release.started`, `abuse.reported`.

**Technik:** eigener Worker `myqr24-notify` (Cron, Outbox, SMTP wie account-app, WebCrypto-VAPID für Push). Der Kundenpfad schreibt nur in `notification_outbox`; zugestellt wird asynchron. Fällt der Versand aus, bleibt die Nachricht in der Outbox und wird erneut versucht.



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

### 6.6 Zustände `limited`, `expired` und `suspended`

| Zustand | Ursache | Besucheransicht | Besitzeransicht |
| --- | --- | --- | --- |
| `dormant` | Free-TAG angelegt, Test-Slot belegt | neutrale Seite | Inhalt vorbereiten, aktivieren (wenn Slot frei) |
| `active` | Laufzeit läuft | Inhalte je Sichtbarkeit/Freigabe | volle Verwaltung |
| `limited` | Free-Test abgelaufen, Löschfrist läuft | neutrale Seite („nicht verfügbar“) | Banner + Upgrade, Inhalte lesbar |
| `deletion_pending` | Löschfrist abgelaufen | neutrale Seite | nur Kauf, Inhalte werden gelöscht |
| `expired` | Laufzeit abgelaufen (auch nach Kulanz) | neutrale Seite | Verlängern/Upgrade, Daten 12 Monate |
| `suspended` | Sperre durch Verwaltung (TCP) | neutrale Seite | Hinweis „gesperrt“, Support-Kontakt |

- Keiner dieser Zustände erweitert Sichtbarkeiten: `ownerOnly` bleibt in **allen** Zuständen unsichtbar.
- Upgrade oder Verlängerung ändern **nur das Entitlement**, nie die `tagId`; der Status wechselt sofort auf `active`.
- Während `limited`/`expired` sind keine Inhaltsänderungen möglich (Leserechte für den Besitzer bleiben).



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
| `/de/preise` | Preisleiter (6 Stufen), Feature-Detailansicht, FAQ | ja |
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
| `/tags` | **Meine Tags**: Gruppen, Suche, Sortierung, Filter (`?q=&sort=&status=&preset=&region=&free=`) |
| `/tags/new` | Neuer TAG: Preset wählen, Name, Region, Free oder Stufe |
| `/tags/{tagId}` | Übersicht je Preset (12.4–12.7) |
| `/tags/{tagId}/content` | Editor: Blöcke, Verlauf, Medien, Reihenfolge |
| `/tags/{tagId}/access` | Zugriff: Owner-PIN, Besucher-PIN, Freigaben (`#freigabe`) |
| `/tags/{tagId}/ownership` | Übergabe und Besitzverlauf |
| `/tags/{tagId}/settings` | Einstellungen: Name, Region-Info, Benachrichtigungen, Gefahrenzone |
| `/tags/{tagId}/dashboard` | Alias auf die Übersicht (API-nah, für Deeplinks) |
| `/claim` | Claim-PIN eingeben (auch direkt nach einem Scan erreichbar) |
| `/join` | Übergabe-PIN eingeben |
| `/tag/{tagId}` | öffentliche TAG-Seite (Scan-Ziel) |
| `/lost-found/{tagId}` | Fundmeldung (Preset `lost-found`) |

### 7.4 API (Ergänzungen zur bestehenden Application API)

| Methode + Pfad | Zweck | Auth | v1 |
| --- | --- | --- | --- |
| `POST /api/v1/tags` | TAG anlegen (Preset, Name, Region) | Konto-Session | ja |
| `GET /api/v1/tags` | eigene TAGs listen: `?q=&sort=&status=&preset=&region=&free=&cursor=&limit=`; Antwort mit `items[]` und `counts{}` je Gruppe | Konto-Session | ja |
| `GET /api/v1/tags/{tagId}/dashboard` | Kennzahlen für die Übersicht (preset-abhängig: `days_to_expiry`, `days_to_event`, `open_reports`, `media_count`, `storage_bytes`, `views_7d`) | Konto-Session | ja |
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
S3  Vier Presets zum Start (Dynamic Link zuerst)
S4  So funktioniert es (4 Schritte)
S5  Fähigkeiten und Erweiterbarkeit
S6  Claim-PIN: vorproduzierten TAG übernehmen
S7  Übergabe: TAG an eine andere Person
S8  Zeitlich begrenzte Freigabe
S9  Wartungshistorie und Betrieb (Deep Dive)
S10 Für Organisationen (Rally, Gutscheine, Serien)
S11 Daten in deiner Region
S12 Preisleiter (6 Stufen, 0–50 €, links nach rechts)
S12a Detailansicht „Alle Features im Detail"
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

### S3 – Vier Presets zum Start

| Karte | Titel | Untertitel | Drei Stichpunkte | CTA |
| --- | --- | --- | --- | --- |
| 1 | `Dynamic Link` | `Der Weiterleitungs-TAG` | `ein Link, jederzeit änderbar` · `kein Inhalt, kein Upload` · `ab 5 €` | `Preset ansehen` → `/de/funktionen#dynamic-link` |
| 2 | `Lost & Found` | `Der Fund-TAG` | `Fundmeldung ohne Konto` · `Rückgabehinweise` · `Nummer bleibt verborgen` | `Preset ansehen` → `/de/funktionen#lost-found` |
| 3 | `Content Vault` | `Der Allzweck-TAG` | `Texte, Bilder, Dokumente` · `Verlauf für Wartung und Betrieb` · `Zugriff optional mit PIN` | `Preset ansehen` → `/de/funktionen#content-vault` |
| 4 | `Veranstaltung` | `Der Event-TAG` | `Ablauf, Anfahrt, Galerie` · `Gästebuch optional` · `Zeitfenster für vor/nach dem Fest` | `Preset ansehen` → `/de/funktionen#event` |

- Überschrift: `Vier Presets zum Start.`
- Unterzeile: `Jeder TAG beginnt mit einem Preset. Fähigkeiten kommen später dazu – ohne neuen TAG.`
- Karte 1 ist bewusst die **einfachste und günstigste** Form (Dynamic Link, 5 €).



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

### S12 – Preisleiter (sechs Stufen, links → rechts)

Überschrift: `Preise. Einmalig, kein Abo.`
Unterzeile: `Jede Stufe gilt pro TAG. Du wählst die Stufe, die zu deinem TAG passt – Upgrade jederzeit möglich, ohne neuen TAG.`

| Spalte | Preis | Stufe | Enthalten (Auszug) | CTA |
| --- | --- | --- | --- | --- |
| 1 | `0 €` | `Free` | `Test mit Kontingent` · `Beispiel-TAGs` · `max. 3 TAGs` · `3 Tage bis 1 Monat` | `Kostenlos testen` |
| 2 | `5 €` | `Starter` | `Dynamic Link` · `Lost & Found` · `24 Monate` | `Starter wählen` |
| 3 | `10 €` | `Standard` | `+ Content Vault` · `50 Bilder / 1 GB` · `5 Dokumente` · `Veranstaltung` | `Standard wählen` |
| 4 | `15 €` | `Comfort` **Empfohlen** | `+ Verlauf/Wartung` · `200 Bilder / 5 GB` · `20 Dokumente` | `Comfort wählen` |
| 5 | `20 €` | `Premium` | `+ Gästebuch` · `+ zeitliche Freigaben` · `+ Chat` · `500 Bilder / 20 GB` | `Premium wählen` |
| 6 | `50 €` | `All Inclusive` | `alles Verfügbare` · `2000 Bilder / 100 GB` · `höchste Quoten` | `All Inclusive wählen` |

- Micro-Zeile unter der Leiste: `Einmalig pro TAG · Laufzeit 24 Monate · Verlängerung +36 Monate möglich · Freemium-Test ohne Zahlungsdaten`
- Link unter der Leiste: `Alle Features im Detail` → S12a
- Darstellung: sechs gleich breite Spalten; auf Mobil horizontal scrollbar mit **fixierter erster Spalte** (Preis/Stufe) und sichtbarem Scroll-Hinweis; „Empfohlen" nur auf `Comfort`.
- Kein Karussell, keine automatische Auswahl, keine Vorauswahl einer bezahlten Stufe.

### S12a – Detailansicht „Alle Features im Detail"

Eigene Seite `/de/preise#details` (auf Mobil als Vollbild-Dialog, auf Desktop als Abschnitt unter der Leiste).

| Element | Festlegung |
| --- | --- |
| Kopf | sechs Stufen mit Preis, horizontal fixiert beim Scrollen |
| Tabelle | Zeile = Feature (`Dynamic Link`, `Lost & Found`, `Content Vault – Text/Medien/Dokumente`, `Verlauf`, `Veranstaltung`, `Gästebuch`, `Zeitliche Freigaben`, `Chat`, `Sammlungen/Rally`, `POI`) · Spalte = Stufe · Zelle = `✓` / `–` / Grenzwert |
| Free-Spalte | zeigt zusätzlich die **Testdauer** je Feature (`3 Tage`, `14 Tage`, `1 Monat`) |
| Erklärungen | unter der Tabelle je Feature ein Absatz (was es kann, was es nicht kann) |
| Grenzwerte | als Klartext (`50 Bilder / 1 GB`), nicht als Symbol |
| Roadmap | Features mit Status `preview` erscheinen mit Chip `in Vorbereitung` und sind in keiner Stufe kaufbar |
| Datenquelle | `price-tiers` + `feature-config` aus KV, serverseitig gerendert |
| CTA je Stufe | derselbe wie in S12 |

### S12b – „Mehr Speicher, mehr Zeit" (Erweiterungen)

Direkt unter der Preisleiter, gleiche Breite, vier kompakte Karten:

| Karte | Titel | Preis | Text | CTA |
| --- | --- | --- | --- | --- |
| 1 | `+10 GB` | `3 €` | `Mehr Platz für Bilder und Dokumente. Mehrfach kombinierbar, gilt bis zum Ende der TAG-Laufzeit.` | `Hinzufügen` |
| 2 | `+36 Monate` | `3 €` | `Laufzeit verlängern, ohne neue Stufe. Auch mehrfach möglich.` | `Verlängern` |
| 3 | `Event-Boost` | `2 €` | `Während einer Veranstaltung +100 Bilder und +5 GB für 7 Tage. Endet automatisch.` | `Buchen` |
| 4 | `Stufe erhöhen` | `ab 5 €` | `Von Standard auf Comfort, von Comfort auf Premium – Differenzpreis, Laufzeit bleibt.` | `Upgrade ansehen` |

- Micro-Zeile: `Erweiterungen setzen ein bezahltes TAG voraus. Im Free-Modus zuerst freischalten.`
- Kein Abo, keine automatische Verlängerung, kein Kündigen nötig (Boost endet von selbst).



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
| S12 Preise | 6-Stufen-Leiste | – | Preis-Matrix (4.8) |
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
| `/de/preise` | Kosten | Preisleiter, Feature-Detailansicht, FAQ; Daten aus KV (`price-tiers`, `feature-config`) |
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

### 12.1 Meine Tags `/tags`

Erste Seite nach dem Login. Der Besitzer sieht **alle** TAGs seines Kontos, gruppiert nach Zustand, und kommt von hier in jede Detailansicht.

```text
+----------------------+----------------------------------------------------------------+
| [Logo] myQR24        |  Meine Tags                            [ + TAG anlegen ]       |
|                      |  Jeder TAG, seine Inhalte, sein Status.                        |
| TAGS                 |                                                                |
|  * Meine Tags        |  [ Suche: Name oder TAG-ID ]  Sortierung [Zuletzt v]           |
|  + TAG anlegen       |  Filter: [Preset v] [Aktiv] [Free-Test] [Limit]                |
| ABRECHNUNG           |                                                                |
|  Tarife              |  AKTIV - 1                                                     |
|  Zahlungen           |  +--------------------------------------------------------+    |
| KONTO                |  | [Bild][Bild][Bild]  Heizung Keller       [QR][Rad]     |    |
|  Einstellungen       |  |                  Content Vault - t/4f7k2m              |    |
|  Benachrichtigungen  |  |                  12.03.2026 - 8 Inhalte - 1,2 GB       |    |
|  Hilfe               |  |                  gueltig bis 11.03.2028 - 812 Tage     |    |
|                      |  |                  [========------] Speicher [Oeffnen]   |    |
| [Avatar] Name        |  +--------------------------------------------------------+    |
|         Konto        |                                                                |
|                      |  FREE-TEST - 1                                                 |
|                      |  +--------------------------------------------------------+    |
|                      |  | [Bild]  Koffer Felix                 [QR][Rad]         |    |
|                      |  |         Lost & Found - t/8b2k9p                        |    |
|                      |  |         Test endet in 2 Tagen - 3 Meldungen            |    |
|                      |  |         [ Aktivieren ab 5 EUR ] [ Oeffnen -> ]         |    |
|                      |  +--------------------------------------------------------+    |
+----------------------+----------------------------------------------------------------+
```

**Seitenleiste** (fix, mobil als Drawer):

| Bereich | Einträge |
| --- | --- |
| TAGS | `Meine Tags` (aktiv), `+ TAG anlegen` |
| ABRECHNUNG | `Tarife`, `Zahlungen` |
| KONTO | `Einstellungen`, `Benachrichtigungen`, `Hilfe` |
| Fuß | Nutzerkarte: Avatar, Name, Kontotyp (`Persönliches Konto`) → `Einstellungen` |

**Gruppen** (in dieser Reihenfolge, leere Gruppen werden ausgeblendet):

| Gruppe | Enthält | Kopfzeile | Besonderheit |
| --- | --- | --- | --- |
| Limit erreicht | `active`, Quote ≥ 80 % | `LIMIT ERREICHT · n` | roter Hinweis + `+10 GB` |
| Free-Test | `active` + `tier=free` | `FREE-TEST · n` | Countdown + `Aktivieren ab 5 €` |
| Aktiv | `active` (bezahlt) | `AKTIV · n` | Restlaufzeit + Speicherbalken |
| Entwurf | `dormant` | `ENTWURF · n` | `Slot belegt` oder `Aktivieren` |
| Abgelaufen | `limited`, `expired`, `deletion_pending` | `ABGELAUFEN · n` | Löschhinweis, `Aktivieren`/`Verlängern` |
| Gesperrt | `suspended` | `GESPERRT · n` | nur lesen, Support-Link |

- Gruppen sind auf-/zuklappbar (`<section aria-labelledby>`, Zustand in `localStorage`).
- Die Gruppen-Zähler kommen aus derselben Listen-Antwort (`counts`), nicht aus einer zweiten Anfrage.
- Sortierung gilt **innerhalb** der Gruppen; die Gruppenzugehörigkeit ist immer die primäre Ordnung.



**Suche, Sortierung, Filter:**

| Funktion | Festlegung |
| --- | --- |
| Suche | Name und `tagId` (Teilstring, Groß/Klein egal), serverseitig, 300 ms entprellt |
| Sortierung | `Zuletzt geändert` (Standard), `Erstellt`, `Ablauf`, `Name`, `Speicher` |
| Filter | Preset (Dynamic Link, Lost & Found, Content Vault, Veranstaltung), Status (Mehrfachauswahl), Region (`eu`/`world`), `nur Free` |
| Anzeige | aktive Filter als entfernbare Chips + `Zurücksetzen` |
| URL-Zustand | `?q=&sort=&status=&preset=&region=&free=` (teilbar, Back-Button-fähig) |
| Pagination | 20 Einträge, `Mehr laden` mit Cursor – kein Endlos-Scroll |
| Kein Treffer | `Keine TAGs für diese Auswahl.` + `Filter zurücksetzen` |

**Kachel (eine Zeile):**

| # | Element | Inhalt |
| --- | --- | --- |
| 1 | Bildstreifen | bis zu 3 signierte Thumbnails (Vault-Medien); sonst Preset-Icon |
| 2 | Titel | `displayName` + Preset-Chip |
| 3 | Meta | `tagId` (Monospace) · erstellt am · Anzahl Inhalte · Speicher |
| 4 | Status | Stufe + `gültig bis` + Restlaufzeit · Free-Countdown · `Test beendet am …` |
| 5 | Quotenbalken | nur bei Content/Event; Farbe ab 80 % und 100 % |
| 6 | Aktionen | `QR` (Download), `Einstellungen`, Hauptbutton `Öffnen →` |

- Die ganze Zeile ist ein Link (`<a href="/tags/{tagId}">`); die Aktionen liegen als eigene Buttons darin (Fokusreihenfolge: Link → QR → Einstellungen → Öffnen).
- Status wird immer **als Text** angezeigt, nie nur über Farbe.

**Zustände:**

| Zustand | Anzeige |
| --- | --- |
| Kein TAG im Konto | Preset-Karten (4) + `Ersten TAG anlegen` |
| Laden | 3 Skeleton-Zeilen |
| Fehler | `Liste konnte nicht geladen werden.` + `Erneut versuchen` |
| Gesperrt (`suspended`) | Zeile sichtbar, Hauptbutton wird `Details` |
| Free-Slot belegt | bei `dormant`: `Test-Slot belegt – Aktivieren, sobald frei` |

**Mobil und Barrierefreiheit:**

- Seitenleiste wird Drawer (Burger im Kopf), Filter als Bottom-Sheet, Kachel wird Karte (Bild oben, Meta, Status, Aktionen).
- Gruppen als `<section aria-labelledby>` mit `aria-expanded`; Zähler im zugänglichen Namen (`Aktiv, 3 TAGs`).
- Keine horizontal scrollenden Tabellen; Touch-Ziele ≥ 44 px.

### 12.2 Neuer TAG `/tags/new`

1. Preset wählen (**vier** Karten: Dynamic Link, Lost & Found, Content Vault, Veranstaltung) mit Kurzbeschreibung und Preisstufe.
2. Name und optionaler Untertitel.
3. Region bestätigen (Vorauswahl = Konto-Region; Abweichung nicht möglich).
4. Free-Modus oder Stufe wählen: `Kostenlos testen` (Slot prüfen) oder direkt eine Stufe kaufen.
5. Optional sofort Owner-PIN setzen.
6. Ergebnis: `tagId`, QR-Download (SVG/PNG in drei Größen), Anleitung zum Anbringen, Link zur Übersicht.

### 12.3 TAG-Detail `/tags/{tagId}`

Gemeinsamer Kopf für alle Presets, darunter eine preset-abhängige Unter-Navigation.

| Kopf-Element | Inhalt |
| --- | --- |
| Brotkrumen | `← Meine Tags` |
| Eyebrow | `Preset · erstellt am 12.03.2026` |
| `h1` | `displayName` |
| Kennung | `tagId` in Monospace mit `Kopieren` |
| Chips | Status (`active`, `limited`, `dormant`, `expired`, `suspended`), Region (`Europa`/`Global`), Stufe (`Free` … `All Inclusive`), optional `Freigabe aktiv bis HH:MM` |
| Laufzeit | `gültig bis 11.03.2028` · Restlaufzeit in Tagen · bei Free der Countdown |
| Aktionen | `Vorschau` (öffnet `/tag/{tagId}`), `QR`, `Übergeben`, `Einstellungen` |
| Hinweisbalken | bei Free/Limit: Freischalten · bei Ablauf: Löschfrist · bei Sperre: Support |

**Unter-Navigation** (links; nicht zutreffende Punkte werden ausgeblendet):

| Eintrag | Route | Sichtbar bei |
| --- | --- | --- |
| `Übersicht` | `/tags/{tagId}` | immer |
| `Inhalte` | `/tags/{tagId}/content` | Presets mit Blöcken (Content Vault, Veranstaltung; bei Lost & Found die Hinweise) |
| `Zugriff` | `/tags/{tagId}/access` | immer |
| `Freigaben` | `/tags/{tagId}/access#freigabe` | ab Premium |
| `Besitz` | `/tags/{tagId}/ownership` | immer |
| `Einstellungen` | `/tags/{tagId}/settings` | immer |

Die `Übersicht` ist je Preset unterschiedlich (12.4–12.7) und nutzt ein einheitliches Raster: **großer Kennzahlblock links**, **Medien-/Statusblock rechts**, darunter Karten für Aktion, Checkliste, Aktivität und Speicher.



### 12.4 Übersicht `dynamic-link`

| Bereich | Inhalt |
| --- | --- |
| Kennzahl links | große Zahl = **Tage bis Ablauf** (bzw. Countdown im Free), Label `Tage bis Ablauf`, darunter Stufe + `gültig bis` |
| Ziel-URL | Feld mit aktueller URL, `Ändern`, Anzeige `zuletzt geändert am … · 2 von 30 Änderungen heute` |
| Prüfung | Hinweis bei ungültigem Ziel (kein HTTPS, intern, eigener Host) mit Grund |
| Rechts | Vorschau-Karte: Zielhost, Favicon-Platzhalter, `Vorschau öffnen` |
| Karten darunter | `QR & Link` (kopieren, QR herunterladen), Checkliste `Vor dem Einsatz` (Ziel geprüft, QR gedruckt, Vorschau getestet, Testnachricht gesendet), `Zugriffe` (7 Tage, datensparsam), `Ablauf & Verlängerung` |
| Aktionen | `Ziel ändern`, `Vorschau`, `Verlängern`, `Upgrade` |
| Free | Hinweisbalken `Kein Download, Zielwechsel 3/Tag` + `Aktivieren ab 5 €` |

### 12.5 Übersicht `lost-found`

| Bereich | Inhalt |
| --- | --- |
| Kennzahl links | große Zahl = **offene Fundmeldungen**, darunter `Meldungen insgesamt`, `letzte Meldung vor 2 Stunden` |
| Liste | letzte 5 Meldungen: Zeitpunkt, Kurztext, Status (`neu`, `beantwortet`, `erledigt`) |
| Rechts | Karte `Was Finder sehen`: Vorschau der öffentlichen Seite (ohne Telefonnummer), Hinweis `Kontaktdaten bleiben verborgen` |
| Karten darunter | `QR & Link`, Checkliste `Vor dem Einsatz` (Rückgabehinweis hinterlegt, Fundmeldung getestet, Kontaktweg geprüft, Testnachricht gesendet), `Rückgabe` (offen/abgeschlossen, Verlauf), `Chat` (ab Premium) |
| Aktionen | `Meldungen ansehen`, `Vorschau`, `Upgrade` |
| Free | `Test endet in 2 Tagen`, danach `limited` + Löschhinweis; Chat im Free nicht verfügbar |

### 12.6 Übersicht `content-vault`

| Bereich | Inhalt |
| --- | --- |
| Kennzahl links | große Zahl = **Inhalte** (Blöcke + Medien), darunter `8 Blöcke · 25 Bilder · 2 Dokumente` |
| Quoten | Speicherbalken `1,2 GB von 5 GB`, Warnung ab 80 %, `+10 GB` buchen |
| Rechts | Medienstreifen (3–4 Thumbnails) mit `Automatisch: die neuesten Inhalte` und `Inhalte auswählen` |
| Verlauf | letzte 3 Einträge + `nächste Fälligkeit 11.09.2026` (nur wenn Verlauf genutzt) |
| Karten darunter | `QR & Link`, Checkliste `Vor dem Einsatz` (Inhalte veröffentlicht, Sichtbarkeiten geprüft, QR gedruckt, Testnachricht gesendet), `Zugriffe` (7 Tage), `Download` (bei Free deaktiviert) |
| Aktionen | `Inhalte bearbeiten`, `Vorschau`, `Erweiterung buchen`, `Übergeben` |
| Free | `30 Bilder / 100 MB`, **kein Download**, Löschhinweis nach Testende |

### 12.7 Übersicht `event`

| Bereich | Inhalt |
| --- | --- |
| Kennzahl links | große Zahl = **Tage bis zur Veranstaltung** (negativ = `Tage seit dem Fest`), Badge `Fotos werden gesammelt` |
| Metriken | Fotos, Videos, Sprachnachrichten, `Tage noch online`; Platzanzeige `25 von 60 Plätzen` |
| Rechts | Collage (4 Bilder) + `Automatisch: die neuesten Fotos` / `Fotos auswählen` |
| Zeitfenster | `Ablauf vor dem Fest` / `Galerie nach dem Fest` mit Status |
| Karten darunter | `Für deine Gäste` (Link kopieren, QR herunterladen), Checkliste `Vor dem Tag` (Gästeseite eingerichtet, Galerie freigegeben, QR gedruckt, Testnachricht gesendet), `Wann etwas ankam` (Balken je Stunde/Tag, umschaltbar), `Wer dabei war` (Punkteraster, `9 von 10 haben etwas geteilt`), `Speicher` |
| Aktionen | `Galerie ansehen`, `Originale herunterladen` (nicht im Free), `Gästebuch moderieren`, `Event-Boost` |
| Free | `20 Bilder / 100 MB`, Video ≤ 30 s, **kein Download**, kein Gästebuch; Kauf während des Fests schaltet sofort frei |



### 12.8 Editor `/tags/{tagId}/content`

- Blöcke: `Kopfbereich`, `Text`, `Galerie`, `Dokumente`, `Link`, `Verlauf`, `Hinweis`, `Kontakt`.
- Jeder Block: Titel, Inhalt, **Sichtbarkeit**, Reihenfolge (Drag & Drop mit Tastaturalternative).
- Verlauf: Einträge mit Datum, Ereignis, Notiz, optional Dokument. Einträge sind nach dem Speichern unveränderlich; Korrekturen werden als neuer Eintrag erfasst (`Korrektur zu …`).
- Medien: Upload mit Fortschritt, Typ- und Größenprüfung, Status `wird geprüft` / `verfügbar` / `abgelehnt`.
- Veröffentlichen: `Änderungen veröffentlichen` erzeugt eine neue Revision; Hinweis „Wirksam beim nächsten Scan“.

### 12.9 Schutz und Freigabe `/tags/{tagId}/access`

```text
Owner-PIN:        [ setzen ] [ ändern ]        Status: gesetzt am 12.03.2026
Besucher-PIN:     [ setzen ] [ entfernen ]      Status: nicht gesetzt
Freigabe:         [ Nur geteilte ] [ Auch private ]  [ 15 Min. ]  [ Freigabe starten ]
Letzte Freigaben: 12.03.2026 14:20 (15 Min.) - 11.03.2026 09:05 (5 Min.)
```

### 12.10 Besitz und Übergabe `/tags/{tagId}/ownership`

| Zustand | Anzeige |
| --- | --- |
| Eigenbesitz | `Du besitzt diesen TAG.` + Button `TAG übergeben` |
| Übergabe erzeugt | PIN (12 Zeichen) mit Kopierfunktion, Ablaufdatum, Button `Widerrufen` |
| Übergabe angenommen | `Dieser TAG gehört jetzt {E-Mail}.` + Besitzverlauf |
| Claim ausstehend | `Einrichtung nicht abgeschlossen.` + Button `Einrichtung fortsetzen` (7 Tage) |

### 12.11 Ansichten für Besucher

| Zustand | Anzeige |
| --- | --- |
| TAG nicht zugeordnet | `Dieser TAG ist noch nicht zugeordnet.` + `TAG übernehmen` (Claim-PIN) |
| Aktiv, öffentlich | TAG-Seite mit `public`-Blöcken |
| Aktiv, `pin_required` | PIN-Feld (Besucher-PIN), neutrale Fehlermeldung |
| Freigabe aktiv | TAG-Seite + Banner `Freigabe aktiv bis HH:MM` |
| Freigabe abgelaufen | `Die Freigabe ist abgelaufen.` + optional `Zugriff anfragen` |
| Gesperrt oder abgelaufen | neutrale Meldung, keine Inhalte, kein Hinweis auf den Besitzer |

---

### 12.12 Tarif, Erweiterungen und Verlängerung im Dashboard

| Bereich | Anzeige |
| --- | --- |
| Kopf des TAGs | Chip mit Stufe (`Free` … `All Inclusive`), `gültig bis 12.03.2028`, Restlaufzeit in Tagen |
| Free-Zustand | `dormant`: Hinweis „Test-Slot belegt – TAG aktivieren, sobald frei“ · `active`: `Test endet in 3 Tagen` + `Jetzt freischalten` |
| `limited`/`deletion_pending` | Banner `Test beendet am …` + `Inhalte werden in X Tagen gelöscht` + `Aktivieren` |
| `expired` | Banner `Abgelaufen am …` + `Verlängern` / `Upgrade`, Daten bleiben lesbar |
| Upgrade | Auswahl der höheren Stufe mit **Differenzpreis** und Hinweis „Laufzeit bleibt unverändert“ |
| Erweiterungen | Karten `+10 GB`, `+36 Monate`, `Event-Boost (7 Tage)` mit Preis und sofortiger Wirkung |
| Aktive Erweiterungen | Liste mit Ablaufdatum (`+10 GB bis 12.03.2028`, `Event-Boost bis 14.06.2026 23:59`) |
| Quoten | Fortschrittsanzeige je Feature (`120 von 200 Bildern`, `3,2 von 5 GB`) inklusive Erweiterungen |
| Preisänderung | Hinweis `Für diesen TAG gilt die Konfiguration vom {Datum}`, wenn `config_version` älter ist |
| Download | bei Free deaktiviert mit Erklärung (`Download ist ab Standard enthalten`) |

Regeln: keine automatische Verlängerung, keine Zahlungsdaten im Client, kein Zwangs-Upgrade vor Ablauf, Erweiterungen wirken sofort.

### 12.13 Benachrichtigungen im Dashboard

| Bereich | Festlegung |
| --- | --- |
| Kanäle | Schalter je Ereignistyp: `E-Mail`, `Push`, `beides`, `aus` |
| Geräte | Liste der registrierten Geräte (Bezeichnung, zuletzt gesehen, `entfernen`) |
| Push aktivieren | Button `Push aktivieren` → Browser-Berechtigung + `pushManager.subscribe`; Hinweis „auf iOS nur in der installierten App“ |
| Test | Button `Testbenachrichtigung senden` (E-Mail + Push) |
| Verlauf | letzte 20 Benachrichtigungen mit Kanal und Status (`zugestellt`, `per E-Mail zugestellt`, `fehlgeschlagen`) |
| Free | Benachrichtigungen sind auch im Free-Modus testbar (Limit 20/Tag/Konto) |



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

### 16.6 Tarife, Ausgabe und Laufzeit

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-33 | Free-Konto kann maximal 3 TAGs und maximal 3 Testfenster anlegen; das vierte wird mit `free_quota_exceeded` abgelehnt | E2E |
| AC-34 | Nach Testablauf ist der TAG `limited`: Besucher sehen eine neutrale Seite, der Besitzer ein Upgrade | E2E + Zeit-Test |
| AC-35 | Upgrade behält die `tagId`, ändert die Laufzeit nicht und berechnet die Differenz | E2E |
| AC-36 | Ablauf führt zu `expired`; Verlängerung innerhalb 90 Tagen ergibt +36 Monate | E2E |
| AC-37 | Dynamic Link: nur `https`, Zielwechsel wirkt beim nächsten Scan, kein Per-TAG-KV-Eintrag | E2E + KV-Inspektion |
| AC-38 | Preis-/Grenzänderung in KV wirkt nicht auf bestehende Entitlements (`config_version`) | Konfigurationstest |
| AC-39 | Ungültige oder fehlende `price-tiers`/`feature-config` liefern `503 config_invalid`, keine Default-Preise | Konfigurationstest |
| AC-40 | Ein Konto kann 10 Free-TAGs anlegen; das elfte wird mit `free_quota_exceeded` abgelehnt | E2E |
| AC-41 | Es ist genau **ein** Free-TAG aktiv; weitere sind `dormant` und öffentlich neutral; nach Slot-Freigabe ist ein anderes aktivierbar | E2E |
| AC-42 | Im Free-Modus ist **kein Download** möglich (`403 download_not_allowed`) – für Besitzer und Gäste, Bilder wie Dokumente | E2E |
| AC-43 | Free-Grenzen greifen: Content 30 Bilder/100 MB, Event 20 Bilder/100 MB/Video 30 s → `quota_exceeded` | E2E |
| AC-44 | Nach Testende `limited` + Benachrichtigung; nach 14 Tagen sind die Medien gelöscht, der TAG-Datensatz bleibt | Zeit-Test |
| AC-45 | Kauf/Upgrade während einer Veranstaltung wirkt sofort (Grenzen, Download), Inhalte bleiben, `tagId` bleibt | E2E |
| AC-46 | Erweiterung ist additiv ohne Laufzeit-Reset; `event_boost` endet nach 7 Tagen automatisch | E2E + Zeit-Test |
| AC-47 | Benachrichtigung wird per E-Mail zugestellt; ohne Push-Berechtigung erfolgt Fallback auf E-Mail; Free-Limit 20/Tag greift | E2E |

### 16.7 Meine Tags und TAG-Detail

| ID | Kriterium | Prüfung |
| --- | --- | --- |
| AC-48 | Nach dem Login landet der Nutzer auf `/tags` und sieht „Meine Tags" mit Statusgruppen | E2E |
| AC-49 | Gruppenzähler stimmen mit den angezeigten Zeilen überein; leere Gruppen sind ausgeblendet | E2E |
| AC-50 | Suche nach Name und `tagId` (Teilstring, case-insensitiv) filtert serverseitig | E2E |
| AC-51 | Alle fünf Sortierungen wirken innerhalb der Gruppen, nicht über sie hinweg | E2E |
| AC-52 | Preset-, Status-, Regions- und Free-Filter sind kombinierbar und im URL-Zustand abgebildet | E2E |
| AC-53 | Kachel zeigt entweder 3 Thumbnails oder das Preset-Icon; Status ist Text, nicht nur Farbe | UI-Test |
| AC-54 | Klick auf die Zeile öffnet `/tags/{tagId}`; der Kopf zeigt `tagId`, Status, Region, Stufe | E2E |
| AC-55 | Nicht zutreffende Unter-Navigationspunkte sind ausgeblendet (z. B. `Freigaben` unter Premium) | UI-Test |
| AC-56 | Die Übersicht entspricht dem jeweiligen Preset (12.4–12.7) inkl. Kennzahl und Karten | Review |
| AC-57 | Mobil: Seitenleiste als Drawer, Filter als Sheet, Kachel als Karte, keine horizontale Tabelle | manueller Test |
| AC-58 | 1.000 TAGs im Konto: Liste p95 < 300 ms in Staging, Pagination 20 Einträge | Lasttest |

## 17. Offene Entscheidungen

| ID | Entscheidung | Optionen | Empfehlung | Blockiert |
| --- | --- | --- | --- | --- |
| **D-1** | Auslieferung der Startseite | Cloudflare Pages / Worker mit Templates | **Pages** | Kapitel 13, W1 |
| **D-2** | Regionszwang | Konto-Region zwingend / frei wählbar | **Konto-Region zwingend** | 3.1, AC-13 |
| **D-3** | Claim-Autorität im MVP | TAG-D1 / Control Plane (PHP) | **TAG-D1 mit identischem Vertrag**, Umzug später | 5.1 |
| **D-4** | Preise und Pakete | – | **entschieden:** sechs Stufen 0/5/10/15/20/50 € (siehe D-22, D-26 und `Preis-und-Feature-Matrix.md`) | – |
| **D-5** | Preset-Anzeigenamen | deutsch / englisch | deutsch, `Content Vault` bleibt Eigenname | S3 |
| **D-6** | Übergabe-Fristen | 7 Tage / 30 Tage | **7 Tage**, Karenz 24 h | 5.2, AC-20 |
| **D-7** | Beispiel-TAG der Startseite | nur Staging / Production | **eigenes Production-Beispiel-TAG** (`EXAMPLE_TAG_ID`) | S2, AC-06 |
| **D-8** | Freigabe-Dauern | 5/15/30/60 min, max 24 h | **wie vorgeschlagen** | 6.2, AC-26 |
| **D-9** | Weitere Sprachen | nur `de` / `de` + `en` | **nur `de`** in v1 | 7.1 |
| **D-10** | Gästebuch in v1 | ja / nein | **ja**, nur im Preset `event` | 4.3 |
| **D-11** | Besucher-PIN | v1 / v1.1 | **v1** (Mechanik existiert bereits) | 6.1 |
| **D-12** | Schrift | Inter + JetBrains Mono / nur Inter | **Inter + Mono** für Kennungen | 8.3 |
| **D-13** | Vorratsblöcke: Definition vs. Verbrauch | beides in KV / KV + D1 | **KV = Definition, D1 = Zähler/Verbrauch** | 4.6 |
| **D-14** | Per-TAG-Einträge in KV | nötig / nicht nötig | **keine** – Range + Gruppe genügen | 4.6 |
| **D-15** | Wer erzeugt Claim-PIN-Hashes | TCP / Edge | **TCP** (Druck), Edge erhält nur Hashes | 5.1, 19 |
| **D-16** | Personendaten an TCP | vollständig / minimal | **nur `sub`, Region, Zeitpunkte, Metadaten** | 19.8 |
| **D-17** | Inhalte im TCC sichtbar | ja / nein | **nein**, nur bei Abuse-Fall mit Bezug | 19, Anhang D |
| **D-18** | Synchronisation Edge → TCP | direkt / Outbox | **Edge-Outbox + signierte Events + täglicher Abgleich** | 19.6 |
| **D-19** | Bestehende TAGs beim TCP-Start | ignorieren / Backfill | **einmaliger Backfill** aus der Edge | 19.7 |
| **D-20** | Ausführung des Dynamic-Link-Redirects | App / Router-D1 / Per-TAG-KV | **App in v1**, Router-D1 als Zielbild | 4.2.4, 19 |
| **D-21** | Dynamic Link als Preset oder Zusatzfeature | Preset / Feature | **Preset**, nicht nachrüstbar an anderen Presets | 4.2.4 |
| **D-22** | Laufzeit und Verlängerung | 24/36 Monate / anders | **24 Monate, +36 Monate Verlängerung** | 4.8 |
| **D-23** | Kulanz nach Ablauf | 0 / 30 / 90 Tage | **90 Tage** zum alten Preis | 4.10 |
| **D-24** | Preisänderungen für Bestand | sofort / Bestandsschutz | **Bestandsschutz** über `config_version` | 4.10 |
| **D-25** | Zahlungsanbieter | v1 integriert / später | **v1 manuelle Freischaltung**, Anbieter später | 4.10 |
| **D-26** | Gilt die Preisstufe pro TAG oder pro Konto | TAG / Konto | **pro TAG** | 4.8 |
| **D-27** | Umfang „All Inclusive" bei neuen Features | alles / nur freigegebene | **nur während der Laufzeit freigegebene Fähigkeiten** | 4.8 |
| **D-28** | Vorproduzierte Spezial-TAGs | V1 gedruckte ID / V2 Claim-Code | **V1** (Zuordnung beim Kauf), V2 nur Option | 4.11 |
| **D-29** | Begrenzung des Free-Tests | Wiederholungen zählen / Slot | **ein aktiver Test-Slot pro Konto**, keine Zählung von Wiederholungen | 4.9 |
| **D-30** | Free-Laufzeit | einheitlich / feature-abhängig | **feature-abhängig 3–30 Tage** (Lost & Found 3, Dynamic/Content 14, Event 30) | 4.9 |
| **D-31** | Free-Kontingent pro Konto | 1 / 3 / 10 | **10 Free-TAGs**, davon 1 aktiv | 4.9 |
| **D-32** | Download im Free-Modus | erlaubt / verboten | **verboten** – alle Medien, Besitzer und Gäste | 4.9, 16.6 |
| **D-33** | Löschfrist nach Testende | sofort / 14 Tage | **14 Tage** mit Benachrichtigung, danach Medienlöschung | 4.9 |
| **D-34** | Erweiterungen | nur über Stufe / Add-ons | **Add-ons additiv und stapelbar**, kein Laufzeit-Reset | 4.12 |
| **D-35** | Event-Boost | frei oder bezahlt / Dauer | **nur bezahlte TAGs**, 7 Tage, endet automatisch | 4.12 |
| **D-36** | Benachrichtigungskanäle | E-Mail/Push/SMS | **E-Mail + Push**, SMS dokumentiert als `planned` | 4.13 |
| **D-37** | Push-Voraussetzung | immer / installierte PWA | **nur installierte PWA**, sonst automatischer E-Mail-Fallback | 4.13 |
| **D-38** | Free-Benachrichtigungen | gesperrt / testbar | **testbar**, Limit 20/Tag/Konto | 4.9, 4.13 |
| **D-39** | Gruppierung in „Meine Tags" | nach Status / nach Preset | **nach Status**, Preset über Filter | 12.1 |
| **D-40** | Suchumfang | Name+ID / auch Inhalte | **Name und `tagId`** in v1; Volltext später | 12.1 |
| **D-41** | Detail-Navigation | eine Seite / Unter-Navigation | **Unter-Navigation** (mobil Tabs) | 12.3 |
| **D-42** | Seitenleisten-Einträge | frei / fest | **fest**: Meine Tags, TAG anlegen, Tarife, Zahlungen, Einstellungen, Benachrichtigungen, Hilfe | 12.1 |

---

## 18. Umsetzungsetappen

| Etappe | Inhalt | Ergebnis |
| --- | --- | --- |
| **W1 – Gerüst** | `apps/home-app` als Workspace, `tokens.css`, Header mit Logo-Assets, Footer, Build-Skript, `/healthz`, `/ → /de/` | deploybares Gerüst mit S1, S14 |
| **W2 – Startseite** | S2–S13 inkl. S12a (Feature-Detail) und S12b (Erweiterungen), Beispiel-TAG-QR, Statuschips, ohne JS nutzbar | Startseite vollständig |
| **W3 – Unterseiten** | `/de/funktionen`, `/de/regionen`, `/de/preise`, `/de/fuer-organisationen`, Hilfe, Recht | alle Links `200` |
| **W4 – Regionen** | `APP_DB_EU`/`APP_DB_WORLD`, R2 je Region, `region` in `tag_routing` und KV-Projektion, `region_mismatch` | AC-13…AC-16 |
| **W5 – Claim/Übergabe** | `tag_claims`, `tag_ownership`, `ownership_events`, `tag_transfers`; Endpunkte; Masken | AC-17…AC-22 |
| **W6 – Freigaben** | `tag_releases`, Sitzungsbindung, Banner, Widerruf, Audit | AC-23…AC-28 |
| **W6a – Tarife & Erweiterungen** | `price-tiers`/`feature-config`/`addons` in KV, `tag_entitlements`, `tag_addons`, `tag_quota_usage`, Free-Slot (`tag_test_slots`), Upgrade/Verlängerung/Boost | AC-33…AC-39, AC-45, AC-46 |
| **W6b – Benachrichtigungen** | `myqr24-notify`, Outbox, SMTP, VAPID/Push, Service-Worker-Handler, Präferenzen | AC-47 |
| **W6c – Meine Tags** | `/tags` mit Gruppen, Suche/Sortierung/Filter, `tag_stats`, Detail-Kopf mit Unter-Navigation, preset-spezifische Übersichten | AC-48…AC-58 |
| **W7 – Abnahme** | Lighthouse, Tastatur/Screenreader, Link-Crawl, Scan-Test am Gerät, Log-Review | AC-01…AC-58 |

Reihenfolge: W1 → W2 → W3 parallel zu W4; W5/W6/W6a nur nach W4 (Regionstreue), W6b nach W5 (braucht TAG-Ereignisse), W6c nach W6a (braucht Status und Quoten).

### 18.1 Vor W1 zu klären

1. D-1 (Pages/Worker) entscheiden.
2. D-7: Beispiel-TAG festlegen.
3. Bildmaterial für S9 (Wartung) und S10 (Organisationen) – echte Fotos, Nutzungsrechte.
4. Betreiberangaben für `/de/ueber-uns` und Impressum.
5. Juristische Prüfung der Rechtstexte.
6. Staging-Zugang begrenzen: `HOME_APP_USER_COUNT=10` in der account-app (siehe Umsetzungsplan Kapitel 6).

**Detailplan:** [`Umsetzungsplan.md`](Umsetzungsplan.md) – Arbeitspakete W1–W7, Staging-Runbook, Login-Limit, Abnahmeplan.

---

## 19. Abgrenzung zur TAG Control Plane (TCP) und zum TAG Control Center (TCC)

### 19.1 Leitentscheidung

> **Edge-first für Privatkunden, TCP-first für Registry und Vorfertigung.**

- Der **gesamte Privatkundenpfad** (Konto, TAG anlegen, Inhalte, Freigaben, Claim-Einlösung, Übergabe, Lost & Found, Tarife) läuft auf Cloudflare – **ohne synchronen TCP-Aufruf**.
- **TCP/TCC** verwalten **Vorfertigung** (Ranges, Vorratsblöcke, Produktionschargen, Claim-PIN-Erzeugung), **Management** (Lifecycle-Sperren, Routing-Publishing, Audit, Support) und werden über Schnittstellen mit den Verwaltungsdaten der Edge versorgt.
- **Reihenfolge:** Edge funktioniert vollständig allein. TCP kommt hinzu, ohne den Kundenpfad zu verändern. Es gibt keinen Zeitpunkt, an dem ein Kunde auf TCP warten muss.

### 19.2 Verantwortungsmatrix (System of Record)

| Attribut | Autorität | Edge hält | TCP hält |
| --- | --- | --- | --- |
| Range, Gruppe, Vorratsblock | **TCP** (Zielbild), v1 Konfiguration | Kopie (KV) | Original |
| TAG-Existenz (`tagId`, Länge, `decodedValue`) | **TCP** vergibt Bereiche; Edge vergibt IDs daraus | Original der Ausgabe | Bereich + Ausgaberegel |
| Ausgabekanal (`free-block`, `selfprint-block`, `produced`) | **TCP** (Policy) | Merkmal am TAG | Original |
| Region des TAGs | **Edge** (Konto) | Original | Spiegel |
| Claim-PIN (Hash) | **TCP erzeugt** | Hash + Verbrauch | Erzeugungsnachweis |
| Owner (`sub`, Pseudonym) | **Edge** | Original | Spiegel |
| Inhalte, Blöcke, Medien | **Edge** | Original | **nichts** |
| Freigaben, Owner-/Besucher-PIN | **Edge** | Original | **nichts** |
| Entitlement (Stufe, Laufzeit) | **Edge** | Original | Spiegel (Abrechnung/Statistik) |
| Lifecycle-Sperre / Recall | **TCP** entscheidet | setzt um (fail-closed) | Original |
| Routing-Projektion (`TAG_CONFIG`) | **TCP** (Publisher) | liest | schreibt |
| Audit (Verwaltung) | **TCP** | eigenes Audit | Original |
| Abuse-/Support-Fall | **Edge** meldet | Fall + Inhalt | Fallakte, Entscheidung |

### 19.3 Was TCP und TCC ausschließlich tun

| Aufgabe | Beschreibung |
| --- | --- |
| Range-Governance | Ranges anlegen/ändern, Gruppen und Feature-Zuweisungen, `RANGE_CHECK`-Konformität |
| Vorrats- und Chargenverwaltung | Vorratsblöcke definieren (Free, Self-Print, Produktion), Quoten, Freigabe und Sperre |
| Produktion | Druck-/Exportaufträge, Chargen, QA, Ausschuss, Nachdruck, Übergabe |
| Claim-PIN-Erzeugung | PINs generieren, hashen, mit Charge ausgeben; Hashes an die Edge liefern |
| Lifecycle-Sperren | `suspended`, `recalled`, `expired` anordnen und publizieren |
| Routing-Publishing | KV-Projektion (Range-Index, Gruppen, Features), Outbox, Retry |
| Verwaltungssicht | Registry-Liste, Ausgabestatus, Claim-Verbrauch (read-only), Abuse-Fälle, Support-Aktionen |
| Audit | sämtliche Verwaltungsvorgänge, Korrelation, Aufbewahrung |

**TCC zeigt:** Registry, Vorratsblöcke, Chargen, Claim-Verbrauch (Zähler), Lifecycle-Aktionen, Abuse-Fälle, Support-Werkzeuge.
**TCC zeigt nicht:** Inhalte, Medien, Freigaben, Owner-PINs, Chat, Gästebuchbeiträge (D-17).

### 19.4 Was die Edge ausschließlich tut

| Aufgabe | Beschreibung |
| --- | --- |
| Konto und Session | Registrierung, Login, Region (account-app) |
| Ausgabe | `tagId` aus Vorratsblock, D1-Reservierung, Codec-Encoding |
| Claim-Einlösung | PIN prüfen, Owner setzen, PIN verbrauchen |
| Inhalte | Blöcke, Medien, Verlauf, Veröffentlichung |
| Schutz und Freigaben | Owner-/Besucher-PIN, zeitliche Freigaben, Sitzungen |
| Besitzwechsel | Übergabe-PIN, atomarer Wechsel, Audit |
| Tarife | Entitlements, Upgrade, Verlängerung, Testfenster |
| Öffentliche Ansicht | TAG-Seite, Lost & Found, Dynamic-Link-Redirect |
| Meldungen | Abuse-Fall erzeugen und an TCP übergeben |

### 19.5 Ausgabemodell (Verweis)

Die drei Wege (Free-Block, Self-Print-Block, vorproduzierte Charge) und die KV-/D1-Zuständigkeit stehen in **4.6**, **4.7** und **4.11**. Für die Abgrenzung gilt: **Die Edge vergibt IDs nur innerhalb eines von TCP (bzw. v1: von der Konfiguration) freigegebenen Blocks.**

### 19.6 Schnittstellen

**TCP → Edge (Provisionierung und Steuerung)**

| Nachricht | Inhalt | Regel |
| --- | --- | --- |
| `provisioning.batch` | `batchId`, `rangeId`, `blockId`, `productClass`, `region`, `tagIds[]`, `claimPinHashes[]`, `printOrderRef` | Service-Token + HMAC, idempotent je `batchId` |
| `lifecycle.status` | `tagId`, `status` (`suspended`/`recalled`/`expired`), Grund, Zeitpunkt | Edge setzt fail-closed um |
| `block.status` | `blockId`, `status` (`open`/`blocked`/`retired`), Quota-Änderung | Edge stoppt/erlaubt Ausgabe |
| `pricing.config` | `price-tiers`, `feature-config` mit `configVersion` | Edge übernimmt versioniert, Bestandsschutz bleibt |
| `claim.reset` | `tagId`, neue Claim-PIN (Hash) nach Support-Fall | nur mit Vorgangs-ID |

**Edge → TCP (Verwaltung füllen)**

| Ereignis | Inhalt | Regel |
| --- | --- | --- |
| `tag.issued` | `tagId`, `blockId`, `source`, `tier`, Region, Preset, Zeitpunkt | Outbox, idempotent |
| `tag.claimed` | `tagId`, `ownerSub`, Region, `claimBatchRef`, Zeitpunkt | keine E-Mail, keine PIN |
| `tag.setup.completed` | `tagId`, Fähigkeiten, Inhaltsrevision | nur Metadaten |
| `tag.entitlement.changed` | `tagId`, `tier`, `valid_from`, `valid_until`, `renewal_count` | Abrechnung/Statistik |
| `tag.ownership.transferred` | `tagId`, alter/neuer `sub`, Zeitpunkt | Pseudonyme |
| `tag.content.published` | `tagId`, Revision, Blockanzahl, Sichtbarkeitsverteilung | **keine** Inhalte |
| `tag.deactivated` | `tagId`, Grund (Owner) | Abgrenzung zur TCP-Sperre |
| `tag.abuse.reported` | `tagId`, Kategorie, `caseId` | ohne Melder-Identität |

Jedes Event trägt `eventId`, `occurredAt`, `schemaVersion`, `signature`; Wiederholung bis Quittung, danach Dead-Letter.

### 19.7 Ausfall und Abgleich

| Fall | Verhalten |
| --- | --- |
| TCP nicht erreichbar | Kunde arbeitet vollständig weiter; Events stauen sich in der Edge-Outbox (max. 30 Tage), Retry mit Backoff |
| Edge nicht erreichbar | TCP arbeitet weiter (Registry, Produktion, Publishing); Claims bleiben offen bis Edge wieder verfügbar |
| Nachholbedarf | täglicher Reconciliation-Snapshot (Aggregate je Block/Region), Abweichungen als Fall |
| Ersteinführung TCP | **einmaliger Backfill** (D-19): Edge exportiert je TAG `tagId`, `ownerSub`, Region, Ausgabequelle, Entitlement, Zeitpunkte |
| Datenverlust Edge-Outbox | Snapshot-Vergleich erkennt Lücken; Ereignisse werden aus dem Zustand rekonstruiert |

### 19.8 Datensparsamkeit in der Verwaltung

- TCP erhält **keine** Inhalte, Medien, PIN-Werte, Freigabe- oder Chat-Daten.
- Personenbezug ausschließlich als Konto-Pseudonym (`sub`) plus Zeitpunkt; keine E-Mail-Adresse.
- Abuse-Fälle nennen Kategorie und `caseId`; Inhalte sieht die Verwaltung nur mit Fallbezug.
- Aufbewahrung im TCP: Verwaltungs- und Auditdaten 12 Monate (konfigurierbar), danach Aggregation.

### 19.9 Konflikte und Sperren

| Konflikt | Entscheidung |
| --- | --- |
| TCP sperrt, Edge hat offene Sitzung | **TCP gewinnt**; Sessions werden beim nächsten Request ungültig, Besucher sieht neutrale Seite |
| Edge kennt Besitzer, TCP einen anderen | **Edge gewinnt** (nur Edge führt Owner) |
| Doppel-Claim | TCP verbraucht beim Export, Edge beim Einlösen; Abgleich über `claimBatchRef` + `tagId` |
| Entitlement abgelaufen, TCP liefert „aktiv" | **Edge gewinnt** (Laufzeit ist Edge-Zustand) |
| Block gesperrt, TAG bereits aktiv | Bestandsschutz: bestehende TAGs laufen weiter, nur Neuaustgabe stoppt |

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

### Ausgabe, Tarife und Verwaltungs-Outbox

```sql
-- Vorratsbloecke: Spiegel der KV-Konfiguration (nur fuer Auswertung/Abgleich)
CREATE TABLE IF NOT EXISTS tag_issuance_blocks (
  block_id      TEXT PRIMARY KEY,
  range_id      TEXT NOT NULL,
  region        TEXT NOT NULL CHECK (region IN ('eu','world')),
  source        TEXT NOT NULL CHECK (source IN ('free','selfprint','produced')),
  length        INTEGER NOT NULL,
  start_value   INTEGER NOT NULL,
  end_value     INTEGER NOT NULL,
  quota         INTEGER NOT NULL CHECK (quota > 0),
  config_version INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('open','exhausted','blocked','retired')),
  updated_at    TEXT NOT NULL
);

-- Atomarer Zaehler je Block (eine Zeile pro Block)
CREATE TABLE IF NOT EXISTS tag_issuance_counter (
  block_id      TEXT PRIMARY KEY REFERENCES tag_issuance_blocks(block_id) ON DELETE RESTRICT,
  next_value    INTEGER NOT NULL,
  used          INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  updated_at    TEXT NOT NULL
);

-- Ausgabe eines TAGs
CREATE TABLE IF NOT EXISTS tag_issuance (
  tag_id        TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  block_id      TEXT NOT NULL REFERENCES tag_issuance_blocks(block_id),
  source        TEXT NOT NULL CHECK (source IN ('free','selfprint','produced')),
  decoded_value INTEGER NOT NULL,
  region        TEXT NOT NULL CHECK (region IN ('eu','world')),
  preset        TEXT NOT NULL,
  issued_at     TEXT NOT NULL
);

-- Entitlement (Preisstufe + Laufzeit)
CREATE TABLE IF NOT EXISTS tag_entitlements (
  tag_id          TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  tier            TEXT NOT NULL CHECK (tier IN ('free','starter','standard','comfort','premium','all')),
  source          TEXT NOT NULL CHECK (source IN ('free_block','selfprint_block','upgrade','renewal','manual')),
  config_version  INTEGER NOT NULL,
  valid_from      TEXT NOT NULL,
  valid_until     TEXT NOT NULL,
  renewal_count   INTEGER NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
  status          TEXT NOT NULL CHECK (status IN ('active','limited','expired','revoked')),
  updated_at      TEXT NOT NULL
);

-- Free-Testfenster (max. 3 Wiederholungen pro Konto)
CREATE TABLE IF NOT EXISTS tag_trial_windows (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  account_sub   TEXT NOT NULL,
  tag_id        TEXT NULL,
  feature_id    TEXT NOT NULL,
  started_at    TEXT NOT NULL,
  ends_at       TEXT NOT NULL,
  ended_reason  TEXT NULL CHECK (ended_reason IN ('expired','upgraded','cancelled'))
);

CREATE INDEX IF NOT EXISTS tag_trial_windows_account_idx
  ON tag_trial_windows (account_sub, feature_id, started_at);

-- Dynamic-Link-Ziele (Missbrauchsschutz, Verlauf)
CREATE TABLE IF NOT EXISTS tag_redirect_targets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_id        TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  url           TEXT NOT NULL,
  host          TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS tag_redirect_targets_tag_idx
  ON tag_redirect_targets (tag_id, created_at);

-- Edge -> TCP Outbox (Verwaltungsspiegel)
CREATE TABLE IF NOT EXISTS management_outbox (
  event_id      TEXT PRIMARY KEY,
  event         TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  payload       TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,
  attempts      INTEGER NOT NULL DEFAULT 0,
  delivered_at  TEXT NULL,
  dead_letter_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS management_outbox_pending_idx
  ON management_outbox (delivered_at, occurred_at);

-- Erweiterungen (Add-ons) je TAG
CREATE TABLE IF NOT EXISTS tag_addons (
  id            TEXT PRIMARY KEY,
  tag_id        TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  addon_id      TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('storage','duration','boost','upgrade')),
  amount        INTEGER NOT NULL,
  purchased_at  TEXT NOT NULL,
  valid_until   TEXT NULL,
  revoked_at    TEXT NULL
);

CREATE INDEX IF NOT EXISTS tag_addons_tag_idx ON tag_addons (tag_id, valid_until);

-- Verbrauch je TAG (Basis fuer Quotenpruefung)
CREATE TABLE IF NOT EXISTS tag_quota_usage (
  tag_id        TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  media_count   INTEGER NOT NULL DEFAULT 0 CHECK (media_count >= 0),
  storage_bytes INTEGER NOT NULL DEFAULT 0 CHECK (storage_bytes >= 0),
  documents     INTEGER NOT NULL DEFAULT 0 CHECK (documents >= 0),
  updated_at    TEXT NOT NULL
);

-- Vorberechnete Kennzahlen je TAG (Grundlage fuer "Meine Tags" und die Uebersicht)
CREATE TABLE IF NOT EXISTS tag_stats (
  tag_id        TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  blocks        INTEGER NOT NULL DEFAULT 0 CHECK (blocks >= 0),
  media_count   INTEGER NOT NULL DEFAULT 0 CHECK (media_count >= 0),
  storage_bytes INTEGER NOT NULL DEFAULT 0 CHECK (storage_bytes >= 0),
  documents     INTEGER NOT NULL DEFAULT 0 CHECK (documents >= 0),
  open_reports  INTEGER NOT NULL DEFAULT 0 CHECK (open_reports >= 0),
  last_event_at TEXT NULL,
  updated_at    TEXT NOT NULL
);

-- Datensparsame Zugriffszahlen (aggregiert je Tag, keine IP, kein User-Agent)
CREATE TABLE IF NOT EXISTS tag_views_daily (
  tag_id        TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  day           TEXT NOT NULL,
  views         INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (tag_id, day)
);

-- Free-Test-Slot je Konto (genau ein aktiver Slot)
CREATE TABLE IF NOT EXISTS tag_test_slots (
  account_sub   TEXT PRIMARY KEY,
  active_tag_id TEXT NULL,
  activated_at  TEXT NULL,
  released_at   TEXT NULL
);

-- Push-Subscriptions (personenbezogen, bleiben in der Edge)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            TEXT PRIMARY KEY,
  account_sub   TEXT NOT NULL,
  endpoint      TEXT NOT NULL UNIQUE,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  device_label  TEXT NULL,
  created_at    TEXT NOT NULL,
  last_seen_at  TEXT NOT NULL,
  revoked_at    TEXT NULL
);

CREATE INDEX IF NOT EXISTS push_subscriptions_account_idx
  ON push_subscriptions (account_sub, revoked_at);

-- Kanalwahl je Ereignistyp
CREATE TABLE IF NOT EXISTS notification_preferences (
  account_sub   TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  email         INTEGER NOT NULL DEFAULT 1 CHECK (email IN (0,1)),
  push          INTEGER NOT NULL DEFAULT 1 CHECK (push IN (0,1)),
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (account_sub, event_type)
);

-- Ausgehende Benachrichtigungen (Zustellung asynchron durch myqr24-notify)
CREATE TABLE IF NOT EXISTS notification_outbox (
  id            TEXT PRIMARY KEY,
  event_type    TEXT NOT NULL,
  account_sub   TEXT NOT NULL,
  tag_id        TEXT NULL,
  payload       TEXT NOT NULL,
  channels      TEXT NOT NULL,
  scheduled_at  TEXT NOT NULL,
  attempts      INTEGER NOT NULL DEFAULT 0,
  sent_at       TEXT NULL,
  failure       TEXT NULL
);

CREATE INDEX IF NOT EXISTS notification_outbox_pending_idx
  ON notification_outbox (sent_at, scheduled_at);

-- Zustellprotokoll (ohne Adressklartext, 90 Tage)
CREATE TABLE IF NOT EXISTS notification_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  outbox_id     TEXT NOT NULL,
  channel       TEXT NOT NULL CHECK (channel IN ('email','push','sms')),
  status        TEXT NOT NULL CHECK (status IN ('delivered','failed','fallback')),
  provider_ref  TEXT NULL,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS notification_log_outbox_idx
  ON notification_log (outbox_id, created_at);
```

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
| 1.1 | 2026-12-11 | Ergänzt: Systemgrenzen (1.5), regionale Ausgabe (3.5), Dynamic-Link-Preset (4.2.4), Vorratsblöcke (4.6/4.7), Preisstufen und Free-Testfenster (4.8–4.10), vorproduzierte Spezial-TAGs (4.11), Zustände `limited`/`expired` (6.6), Preisleiter und Detailansicht (S12/S12a), Abgrenzung TCP/TCC (Kapitel 19), 19 Entscheidungen (D-13…D-31), neue Tabellen in Anhang A, Anhang D |
| 1.2 | 2026-12-11 | Free-Modell vereinfacht: **10 Free-TAGs**, **ein aktiver Test-Slot**, `dormant`, **kein Download im Free-Modus**, Free-Grenzen je Preset, Löschfrist 14 Tage (4.9); **Erweiterungen** `storage_pack`, `duration_extension`, `event_boost`, `tier_upgrade` (4.12); **Benachrichtigungen** E-Mail + Push, SMS optional (4.13); Zustände `dormant`/`deletion_pending` (6.6); Dashboard 12.8/12.9; Erweiterungskarten S12b; AC-40…AC-47; Entscheidungen D-29…D-38; neue Tabellen (Add-ons, Quoten, Test-Slots, Push, Notifications) |
| 1.3 | 2026-12-11 | **Kapitel 12 neu strukturiert**: 12.1 „Meine Tags" (Seitenleiste, Statusgruppen, Suche/Sortierung/Filter, Kachel, Zustände, Mobil), 12.3 TAG-Detail mit gemeinsamem Kopf und Unter-Navigation, 12.4–12.7 preset-spezifische Übersichten (Dynamic Link, Lost & Found, Content Vault, Veranstaltung), Editor/Schutz/Besitz/Besucher auf 12.8–12.11, Tarif 12.12, Benachrichtigungen 12.13; Routen 7.3 und API 7.4 erweitert (`GET /tags` mit Parametern, `GET /tags/{id}/dashboard`); `tag_stats` und `tag_views_daily` in Anhang A; AC-48…AC-58; Entscheidungen D-39…D-42 |

---

## Anhang D – Was das TCC zeigt (und was nicht)

| Bereich | Im TCC sichtbar | Nicht sichtbar |
| --- | --- | --- |
| Registry | `tagId`, Preset, Region, Ausgabequelle, Ausgabedatum, Status | Inhalte, Medien |
| Vorratsblöcke | Block, Range, Region, Quota, Verbrauch, Status | – |
| Chargen und Produktion | Charge, Druck-/Exportauftrag, QA, Ausschuss, Nachdruck, Übergabe | – |
| Claim | Erzeugung, Export, Verbrauchszähler, Support-Reset | PIN-Werte, Owner-E-Mail |
| Entitlements | Stufe, Laufzeit, Verlängerungen (Aggregat) | Rechnungsinhalte, Zahlungsdaten |
| Owner | Pseudonym (`sub`), Region, Zeitpunkt | E-Mail, Name, Inhalte |
| Sperren | `suspended`, `recalled`, Grund, Zeitpunkt | – |
| Abuse-Fälle | Kategorie, `caseId`, Status, Entscheidung | Inhalt nur mit Fallbezug und Rolle |
| Audit | alle Verwaltungsvorgänge mit Korrelation | Freigabe-/Chat-Daten |
| Support | Suche nach `tagId`, Statuswechsel, Claim-Reset, Rückfragen | Owner-PIN, Besucher-PIN |
| Erweiterungen | Anzahl und Umsatz je Erweiterungsart (Aggregat) | Inhalte, Zahlungsdaten |
| Free-Kontingent | Anzahl Free-TAGs und belegte Test-Slots (Aggregat) | welche Inhalte getestet wurden |
| Benachrichtigungen | Zustellstatistik je Kanal und Fehlerquote | Push-Endpoints, E-Mail-Adressen, Nachrichteninhalte |
