# ADR-003: Edge-first für Privatkunden, TCP für Registry und Vorfertigung

**Status:** Accepted
**Datum:** 2026-12-11
**Entscheidung:** Der gesamte Privatkundenpfad läuft auf Cloudflare. Die TAG Control Plane (TCP) verwaltet Registry, Vorfertigung, Produktion und Management und wird über Schnittstellen versorgt.
**Betroffene Dokumente:** `apps/home-app/docs/Plattform-Spezifikation.md` (Kapitel 1.5, 3.5, 4.6–4.11, 19), `apps/home-app/docs/Preis-und-Feature-Matrix.md`, `docs/10-Architecture/31-App-Architecture/10-COMPONENTS-AND-APPLICATIONS.md`, `docs/10-Architecture/10-Functional-Architecture/10-TAG-PLATFORM-PROCESS-ARCHITECTURE.md`, `AGENT.md`

## Kontext

Die bisherige Zielarchitektur erklärt TCP zur **alleinigen** fachlichen Autorität – auch für Claiming, Ownership und Inhalte. Gleichzeitig soll der Privatkunde ohne Wartezeit und ohne Abhängigkeit von Dogado arbeiten können, und das Produkt soll mit sehr großen Free-Kontingenten und einer Preisleiter skalieren.

Ein synchroner Aufruf der TCP aus dem Kundenpfad hätte drei Nachteile: Latenz, Ausfallkopplung und ein Kostenmodell, das pro Kundeninteraktion Datenbankzugriffe bei einem externen Hoster erzeugt.

## Entscheidung

### 1. Zwei Betriebswelten

```text
Kundenwelt (Cloudflare)                 Verwaltungswelt (Dogado)
Konto, TAG-Ausgabe, Inhalte,            Ranges, Vorratsblöcke, Chargen,
Freigaben, Claim-Einlösung,             Claim-PIN-Erzeugung, Lifecycle-Sperren,
Übergabe, Tarife, Lost & Found          Routing-Publishing, Audit, Support
```

### 2. Kein TCP-Aufruf im Kundenpfad

Der Kunde arbeitet immer. TCP wird ausschließlich **asynchron** über eine Edge-Outbox informiert. Fehlt TCP, staut sich die Outbox; der Kunde merkt nichts.

### 3. Konfiguration in KV, Zustand in D1

- `price-tiers`, `feature-config`, `issuance-blocks`, `tag-range-index`, `group:*` liegen in KV.
- Verbrauch, Zähler, Entitlements, Owner, Inhalte, Freigaben liegen in D1/R2.
- KV ist keine Zustandsmaschine: Zähler dürfen dort nicht geführt werden.

### 4. Vorratsblöcke als Ausgabemodell

Die Edge vergibt `tagId`s nur innerhalb eines freigegebenen Blocks:

| Quelle | Verwendung | Startstufe |
| --- | --- | --- |
| `free-block` | Free-TAGs (max. 3 pro Konto), befristeter Test | `free` |
| `selfprint-block` | Self-Print-TAGs des Kunden | bezahlte Stufe |
| `produced` | vorproduzierte Charge mit Claim-PIN | bezahlte Stufe nach Claim |

### 5. Tarife und Laufzeiten sind Edge-Zustand

Preisleiter (0/5/10/15/20/50 €), Laufzeiten (Free feature-abhängig 3 Tage bis 1 Monat, bezahlt 24 Monate, Verlängerung +36 Monate) und Entitlements werden in der Edge geführt. TCP erhält nur Aggregate für Abrechnung und Statistik.

### 6. Schnittstellen (asynchron, signiert, idempotent)

- TCP → Edge: `provisioning.batch`, `lifecycle.status`, `block.status`, `pricing.config`, `claim.reset`
- Edge → TCP: `tag.issued`, `tag.claimed`, `tag.setup.completed`, `tag.entitlement.changed`, `tag.ownership.transferred`, `tag.content.published`, `tag.deactivated`, `tag.abuse.reported`
- Jedes Ereignis: `eventId`, `occurredAt`, `schemaVersion`, Signatur, Retry, Dead-Letter, täglicher Abgleich.

## Konsequenzen

**Positiv**

- Kundenfunktionen bleiben verfügbar, auch wenn TCP oder Dogado ausfällt.
- Free-Kontingente sind ohne externe Datenbankzugriffe skalierbar.
- Preise, Laufzeiten und Grenzen sind ohne Deployment änderbar (KV, `configVersion`).
- Datensparsamkeit: TCP sieht Pseudonyme und Metadaten, keine Inhalte.

**Negativ / Aufwand**

- Zwei Datenhaltungen mit definierter Autorität und Abgleich (Outbox, Reconciliation, Backfill).
- Verwaltungssicht ist **eventual consistent**; harte Auskünfte (z. B. „wer besitzt TAG X") kommen aus der Edge.
- Mehrere Dokumente und Verträge müssen nachgezogen werden (siehe unten).

## Abgrenzung / Nicht-Ziele

- Kein synchroner TCP-Aufruf im Kundenpfad – auch nicht als Fallback.
- Keine Inhalte, Medien, PIN-Werte, Freigaben oder Chat-Daten in TCP.
- Kein Regionstransfer im Betrieb.
- Keine Preisfindung in der TCP; Preise kommen aus der Edge-Konfiguration.

## Migrationspfad

1. Edge vollständig ohne TCP betreiben (aktueller Zustand).
2. Provisionierungs- und Event-Verträge implementieren (Edge-Outbox, TCP-Ingest).
3. TCP erhält Vorratsblöcke und Chargen (ersetzt die Konfiguration im Worker).
4. Einmaliger Backfill bestehender TAGs (D-19), danach Regelbetrieb mit täglichem Abgleich.

## Folgearbeiten

- `10-COMPONENTS-AND-APPLICATIONS.md`: TCP nicht mehr als alleinige Claim-/Ownership-Autorität führen.
- `10-TAG-PLATFORM-PROCESS-ARCHITECTURE.md`: Kernprozess C (Claiming) auf Edge-Ausführung umstellen.
- `AGENT.md`: Architekturgrenzen um „kein TCP im Kundenpfad" und „KV = Konfiguration, D1 = Zustand" ergänzen.
- `tag-control-plane/STATUS.md`: CP-I03 als „Provisionierung + Verwaltungsspiegel" neu fassen.

## Nachtrag 2026-12-11 (Free-Modell, Erweiterungen, Benachrichtigungen)

- **Preise, Grenzen und Laufzeiten sind Konfiguration** (`price-tiers`, `feature-config`, `addons` in KV). Änderungen brauchen kein Deployment; bestehende Entitlements behalten ihre `configVersion` (Bestandsschutz).
- **Free-Modell:** 10 Free-TAGs pro Konto, genau **ein aktiver Test-Slot**, keine Download-Rechte im Free-Modus, Löschfrist 14 Tage. Free-Test-Slot, Add-ons und Entitlements sind **Edge-Zustand** (D1) und werden nicht an TCP gespiegelt – TCP erhält nur Aggregate (`tag.entitlement.changed`).
- **Erweiterungen** (`storage_pack`, `duration_extension`, `event_boost`, `tier_upgrade`) sind additive Käufe ohne Laufzeit-Reset; der `event_boost` endet nach 7 Tagen automatisch.
- **Benachrichtigungen:** E-Mail ist der garantierte Kanal, Push geht über den separaten Worker `myqr24-notify` an die installierte TAG-App, SMS bleibt dokumentierte Option (`planned`). **Push-Subscriptions und Zustellprotokolle sind personenbezogene Edge-Daten** und werden nie an TCP übertragen.
