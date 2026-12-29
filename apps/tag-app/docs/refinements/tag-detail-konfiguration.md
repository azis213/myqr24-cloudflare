# Refinement: TAG-Detailansicht und Konfiguration

**Stand:** 2026-12-29 · **Grundlage:** [`Tag-App-Spezifikation.md`](../Tag-App-Spezifikation.md) §2.1, §2.2, §7 · **Etappen:** T16–T22 im [Umsetzungsplan](../Umsetzungsplan.md)

Dieses Refinement hält die Entscheidungen fest, die aus dem Claiming-Arbeitsstand folgen: Das Claimen
funktioniert, jetzt muss ein TAG **im Detail konfigurierbar** werden.

## 1. Ausgangslage (Code-Stand vor T17)

| Beobachtung | Ort im Code |
| --- | --- |
| Menü ist für **alle** Typen gleich (Übersicht, Inhalte, Zugriff, Besitz, Einstellungen) | `src/pages/tags/detail/TagTabs.tsx` |
| Übersicht zeigt ein Gerüst aus Struktur-Panels, Speicher nur bei `content`/`event` | `src/pages/tags/detail/structure/structure.ts`, `StructurePanel.tsx` |
| Einstellungen ändern **nur** `tagText`, Sofort-Save, keine Warnung beim Verlassen | `detail/settings/TagSettingsPage.tsx` |
| Typwechsel nur über Reset + Reload; Feldpflege auf eigener Seite `/type` | `detail/type/TagTypePage.tsx` |
| Felder je Typ doppelt gepflegt (Client + Server) | `pages/tags/new/artFields.ts`, `workers/admin/create.ts` |
| Neues TAG **muss** einen Typ haben (`tagType` Pflicht, Pflichtfelder je Typ) | `workers/admin/create.ts` |
| `status='deactivated'` existiert in D1 und im Router, aber ohne Owner-Endpoint; im Client-Typ fehlt der Wert | `workers/tag-test-admin.ts`, `src/api/types.ts` |
| `tag_quota_usage` wird von keiner Stelle geschrieben → `storageBytes` ist immer 0 | `workers/admin/detail.ts`, `tag-content/publish.ts` |
| `tag_types.panel_set` existiert, wird aber nicht gelesen | `database/main.sql` |

## 2. Entscheidungen

### E1 – Kein „undefiniertes“ TAG, Starttyp aus der Range

Jedes TAG hat einen Typ. Der **Starttyp ist immer der `tag_type` der Range**, in der die TAG-ID liegt –
ohne Sonderfall und ohne Fallback: Ohne Ausgabe-Range entsteht kein TAG. Ein TAG aus einer
`redirect`-Range startet also als Weiterleitung, eines aus einer `lost-found`-Range als Lost & Found.
Der Wert wird **kopiert**, nicht referenziert – eine spätere Änderung der Range wirkt nur auf künftige
TAGs.

### E2 – Ein Anlegeweg, kein Assistent

- **Anlegen** ist **ein** Schritt (optional Name) → TAG entsteht mit Starttyp und Initialinhalt →
  Sprung in die **Einstellungen**.
- **Typ** wird nicht gewählt (kommt aus der Range), **Tarif** wird nicht gewählt (kommt aus dem Konto).
- Der bisherige Vier-Schritt-Assistent entfällt; „Erstellen muss immer gehen“.

Die TAG-ID entsteht dabei aus der Ausgabe-Range: `decoded = start + counter`, dann Codec-Encode,
`counter` wird atomar in `tag_ranges` erhöht (Migration 0013).

### E3 – Menü je Typ, Mindestpunkte für alle
`Übersicht` und `Einstellungen` hat jedes TAG; alle weiteren Punkte hängen am Typ. Reihenfolge und
Gruppen stehen in einer Matrix (§7.3), nicht in Komponenten. `text` und `redirect` haben bewusst nur die
Mindestpunkte – mehr wäre leeres Gerüst.

### E4 – Übersicht liest, Einstellungen schreiben
Die Übersicht stellt Inhalt und Funktion dar (Kennzahl, Metriken, Aktionen, TAG-Speicher) und enthält
**kein** Eingabefeld für TAG-Daten. Die einzige Ausnahme sind Aktionen, die nichts speichern:
`Vorschau öffnen`, `QR teilen`, bei `redirect` **`Ziel testen`**.

### E5 – Formular vs. Sofort-Aktion
Nur der Block **Profil** ist ein Formular mit `Speichern`/`Verwerfen`. Typ, Tarif, Betrieb, Gast-PIN,
Übergabe-PIN und Löschen sind **Sofort-Aktionen** mit eigenem Bestätigungsdialog. Grund: Ein
PIN-Wechsel oder ein Typ-Reset ist keine Formulareingabe und darf nicht in einem „ungespeicherten“
Zustand hängen.

**Typwahl ohne Umweg (1.25):** Der Typ wird direkt unter `#typ` gewählt (fünf Karten + `Typ speichern`).
Der frühere Zwischenschritt „erst auf undefiniert zurücksetzen“ entfällt; die API führt Reset und neuen
Typ in einem Vorgang aus (`PUT /type { tagType, reset: true }`, ohne `reset` → `409 reset_required`).

### E6 – Verlassen-Dialog statt stiller Verlust
Ungespeicherte Änderungen führen beim Verlassen (Menü, Brotkrumen, Zurück, Reload, Tab-Schließen) zu
einem Dialog mit `Weiter bearbeiten`, `Verwerfen`, `Speichern und verlassen`. Technisch ein eigener
Guard (`beforeunload` + Klick-Abfangen + `<dialog>`), **kein** Router-Umbau: `useBlocker` gibt es nur
im Data-Router, die App nutzt `<Routes>`.

### E7 – Typwechsel nur mit Reset
Ein Typwechsel löscht Inhalte, R2-Dateien, `tag_stats` und `tag_quota_usage` (Besitz und Tarif bleiben).
Die API verlangt `reset: true` (`409 reset_required`), die Oberfläche bestätigt in zwei Schritten.

### E8 – TAG-Speicher ist R2, nicht D1
Angezeigt wird die Summe der R2-Objekte unter `content/v1/tags/<numeric>/`, zwischengespeichert in
`tag_quota_usage` mit `checked_at`. Typen ohne Speicheranteil zeigen einen Satz statt `0 B`. D1-Zeilen
sind vernachlässigbar.

### E9 – Inaktiv ist ein Owner-Recht
`aktiv`/`inaktiv` schaltet der Owner selbst (`PUT /status` mit genau diesen zwei Werten). Ein inaktives
TAG antwortet beim Scan neutral `404`, erscheint in der Gruppe `INAKTIV` und zeigt `Aktivieren →`.

## 3. Menü-Matrix (Kurzform)

| Typ | Gruppen | Einträge |
| --- | --- | --- |
| `text`, `redirect` | – | `Übersicht`, `Einstellungen` |
| `content` | `Inhalte` | `Inhalte` |
| `lost-found` | `Meldungen` | `Meldungen` |
| `event` | `Album`, `Für Gäste`, `Verwalten` | `Album`, `Downloads`, `Gästeseiten`, `QR & Schilder`, `Live-Wand`, `Moderation`, `Einstellungen` |

Details und Routen: Spezifikation §7.3.

## 4. Offene Punkte

- **O-7** Metadatenquelle (Frontend-Registry vs. `tag_types.panel_set` + API) – blockiert T17.
- **O-8** Tarifwechsel im Block „Tarif & Laufzeit“: nur Anzeige + Weg in den Kauf, oder Upgrade im
  Block? Empfehlung: Anzeige + Weg.

## 5. Etappen

T16 Doku (dieses Dokument) · T17 Menü · T18 Einstellungen/Guard · T19 Sofort-Aktionen ·
T20 Anlege-Flow + Migration `NULL → text` · T21 TAG-Speicher (R2) · T22 Übergabe-PIN.
