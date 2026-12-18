# Preis- und Feature-Matrix (TAG-Definitionen)

**Version:** 1.1
**Stand:** 2026-12-11
**Status:** Entwurf zur Abstimmung – Struktur verbindlich, **Preise und Grenzen sind Konfiguration**
**Gilt für:** Startseite (Preisleiter), TAG-Verwaltung (Aktivierung, Erweiterung, Verlängerung), KV-Konfiguration `TAG_CONFIG`
**Gehört zu:** [`Plattform-Spezifikation.md`](Plattform-Spezifikation.md), Kapitel 4.8–4.13

---

## 1. Zweck und Preisänderbarkeit

Dieses Dokument ist die **einzige Quelle** für:

1. die sechs Preisstufen und ihre Reihenfolge in der Kaufleiste,
2. welche Fähigkeit in welcher Stufe enthalten ist,
3. Laufzeiten (Free-Test und bezahlt),
4. Grenzen (Quoten) je Stufe und im Free-Modus,
5. Erweiterungen (Speicher, Laufzeit, Event-Boost),
6. das KV-Schema, mit dem all das konfiguriert wird.

**Preise sind Konfiguration, nicht Code.** Sie liegen in `price-tiers` und `addons` (KV) und können jederzeit angepasst werden. Regeln für Änderungen:

- Jedes Dokument trägt eine `configVersion`.
- Beim Kauf wird die gelesene Version am Entitlement gespeichert (**Bestandsschutz**).
- Neue Preise gelten für **Neuabschlüsse** und für Verlängerungen **außerhalb** der Kulanz; bestehende TAGs behalten ihre Laufzeit und Grenzen.
- Eine Preisänderung ist keine Vertragsänderung an laufenden TAGs.

---

## 2. Preisstufen (Kaufleiste, links → rechts)

| # | Stufe                   | Preis (einmalig) | Feature                                | Verlängerung | TAGs pro Konto | Speicher / Konto |
| -: | ----------------------- | ---------------- | -------------------------------------- | ------------- | -------------- | ---------------: |
| 1 | **Free**          | 0 €             | Feature-abhängig <br />(3 – 30 Tage) | nur Upgrade   | **10**   |             5 MB |
| 2 | **Starter**       | 5 €             | 24 Monate                              | +12 Monate    | 2              |            20 MB |
| 3 | **Standard**      | 10 €            | 24 Monate                              | +12 Monate    | 5              |     1 GB / Monat |
| 4 | **Comfort**       | 20 €            | 24 Monate                              | +36 Monate    | 25             |    10 GB / Monat |
| 5 | **Premium**       | 40 €            | 24 Monate                              | +36 Monate    | 50             |                  |
| 6 | **All Inclusive** | 90 €            | 24 Monate                              | +36 Monate    | 200            |                  |
| 7 | **Time Based**    | 20 €            | 1 Monat                                | 1 Monat       | 100000         |   100 GB / Monat |

- Einmalzahlung, **kein Abo**. Verlängerung ist ein eigener Vorgang.
- Preise in EUR; MwSt.-Behandlung juristisch klären.
- „Empfohlen" wird in der Konfiguration gesetzt (`recommended: true`), nicht im Code.
- Die Free-Stufe zählt **nicht** gegen die bezahlten TAG-Kontingente.

---

## 3. Feature-Katalog und Grenzen je Stufe

Grenzen ohne Einheit gelten pro TAG. Nicht genannte Stufen erben von der nächstniedrigeren aufgeführten Stufe.

| Feature-ID          | Anzeigename             | Mindeststufe | Free-Test         | Free-Grenzen                                                 | Standard                 | Comfort     | Premium       | All            |
| ------------------- | ----------------------- | ------------ | ----------------- | ------------------------------------------------------------ | ------------------------ | ----------- | ------------- | -------------- |
| `redirect`        | Dynamic Link            | Starter      | **14 Tage** | 1 Ziel, 3 Wechsel/Tag                                        | 30/Tag                   | 30/Tag      | 30/Tag        | 30/Tag         |
| `lost-found`      | Lost & Found            | Starter      | **3 Tage**  | 5 Meldungen/Tag, kein Chat                                   | 50/Tag                   | 50/Tag      | 50/Tag + Chat | 50/Tag + Chat  |
| `tag-vault`       | Content Vault – Text   | Standard     | **14 Tage** | 3 Blöcke                                                    | unbegrenzt               | unbegrenzt  | unbegrenzt    | unbegrenzt     |
| `tag-vault-media` | Content Vault – Medien | Standard     | **14 Tage** | **30 Bilder / 100 MB**                                 | 50 / 1 GB                | 200 / 5 GB  | 500 / 20 GB   | 2000 / 100 GB  |
| `tag-vault-docs`  | Dokumente               | Standard     | **14 Tage** | **keine**                                              | 5                        | 20          | 50            | unbegrenzt     |
| `maintenance`     | Verlauf / Wartung       | Comfort      | 14 Tage           | 10 Einträge, 3 Belege                                       | –                       | unbegrenzt  | unbegrenzt    | unbegrenzt     |
| `event`           | Veranstaltung           | Standard     | **30 Tage** | **20 Bilder / 100 MB**, Video ≤ 30 s, kein Gästebuch | 200 / 5 GB, Video 5 Min. | 500 / 20 GB | 500 / 20 GB   | 2000 / 100 GB  |
| `tag-guestbook`   | Gästebuch              | Premium      | –                | –                                                           | –                       | –          | 500 Beiträge | 500 Beiträge  |
| `release`         | Zeitliche Freigabe      | Premium      | –                | –                                                           | –                       | –          | 20/Tag        | 20/Tag         |
| `tag-chat`        | Chat                    | Premium      | –                | –                                                           | –                       | –          | 100/Tag       | 100/Tag        |
| `collection`      | Sammlungen/Rally        | All          | –                | –                                                           | –                       | –          | –            | Roadmap (v1.2) |
| `voucher`         | Gutschein               | All          | –                | –                                                           | –                       | –          | –            | Roadmap (v1.3) |
| `poi`             | POI-/Organisations-TAG  | All          | –                | –                                                           | –                       | –          | –            | Roadmap        |

**Download-Regel (verbindlich):** Solange ein TAG `free` ist, ist **kein Download** von Medien erlaubt – weder Bilder, Dokumente noch Videos, weder für Besitzer noch für Gäste. Ab `Standard` ist der Download in den Grenzen der Stufe frei; Originale sind ab `Standard` enthalten.

**Free-Regeln**

1. Maximal **10 Free-TAGs** pro Konto; sie bleiben im Konto, auch wenn sie inaktiv sind.
2. Es ist **genau ein Free-TAG gleichzeitig aktiv** (Test-Slot). Weitere Free-TAGs sind `dormant` (Inhalt vorbereitbar, öffentlich neutral).
3. Nach Testende wird der TAG `limited`; nach **14 Tagen** werden die Medien gelöscht (Hinweis vorher per E-Mail und Push).
4. Ein Kauf aktiviert den TAG mit der gewählten Stufe; `tagId` und Inhalte bleiben.

---

## 4. Free-Modell im Detail

### 4.1 Zustände

| Zustand                | Bedeutung                           | Öffentlich sichtbar               | Inhalt editierbar |
| ---------------------- | ----------------------------------- | ---------------------------------- | ----------------- |
| `dormant`            | angelegt, aber Test-Slot belegt     | nein                               | ja                |
| `active`             | Free-Test läuft                    | ja (eingeschränkt, kein Download) | ja                |
| `limited`            | Test abgelaufen, Löschfrist läuft | nein                               | nein (lesbar)     |
| `deletion_pending`   | Frist abgelaufen, Löschung läuft  | nein                               | nein              |
| `active` (nach Kauf) | bezahlte Stufe                      | ja                                 | ja                |

### 4.2 Ablauf am Beispiel Veranstaltung

```text
T-7   Free-Event-TAG aktivieren (Slot)            -> active, 30 Tage
      Gaeste scannen, laden hoch (20 Bilder / 100 MB, Video 30 s), kein Download
T-0   Fest; Limit erreicht -> Banner "Jetzt freischalten: 10 EUR Standard"
      Kauf im Event -> sofort 200 Bilder / 5 GB, Download frei, 24 Monate
T+30  nicht gekauft -> limited
      Benachrichtigung "Inhalte werden in 14 Tagen geloescht"
T+44  Medien geloescht (TAG-Datensatz bleibt leer, jederzeit kaufbar)
```

- Der Kauf **während** des Events ist ein normaler Stufenkauf; Grenzen greifen sofort, Inhalte bleiben.
- Nach dem Kauf sind **Erweiterungen** möglich (Speicher, Laufzeit, Event-Boost).

### 4.3 Benachrichtigungen im Free-Test

Benachrichtigungen sind **unabhängig vom Test-Slot** frei testbar (Kanäle: E-Mail und Push, siehe Plattform-Spezifikation 4.13). Begrenzung: **20 Benachrichtigungen pro Konto und Tag**.

---

## 5. Konfiguration in KV (`TAG_CONFIG`)

Grundsatz: **KV = Konfiguration, D1 = Zustand.**

### 5.1 `price-tiers`

```json
{
  "configVersion": 4,
  "currency": "EUR",
  "tiers": [
    { "id": "free",     "label": "Free",          "price": 0,    "order": 1,
      "termMonths": null, "renewalMonths": 0, "tagsPerAccount": 10, "freeOnly": true },
    { "id": "starter",  "label": "Starter",       "price": 500,  "order": 2,
      "termMonths": 24,   "renewalMonths": 36, "tagsPerAccount": 5 },
    { "id": "standard", "label": "Standard",      "price": 1000, "order": 3,
      "termMonths": 24,   "renewalMonths": 36, "tagsPerAccount": 10 },
    { "id": "comfort",  "label": "Comfort",       "price": 1500, "order": 4,
      "termMonths": 24,   "renewalMonths": 36, "tagsPerAccount": 25, "recommended": true },
    { "id": "premium",  "label": "Premium",       "price": 2000, "order": 5,
      "termMonths": 24,   "renewalMonths": 36, "tagsPerAccount": 50 },
    { "id": "all",      "label": "All Inclusive", "price": 5000, "order": 6,
      "termMonths": 24,   "renewalMonths": 36, "tagsPerAccount": null }
  ]
}
```

### 5.2 `feature-config` (Auszug)

```json
{
  "configVersion": 4,
  "free": {
    "tagsPerAccount": 10,
    "activeSlots": 1,
    "deletionWarningDays": 14,
    "downloadAllowed": false,
    "notificationsPerDay": 20
  },
  "features": {
    "lost-found": {
      "label": "Lost & Found",
      "minTier": "starter",
      "runtime": { "free": { "unit": "days", "value": 3 }, "paid": "inherit" },
      "limits": {
        "free":    { "reportsPerDay": 5, "chat": false, "download": false },
        "starter": { "reportsPerDay": 50, "chat": false },
        "premium": { "reportsPerDay": 50, "chat": true }
      },
      "properties": { "visitorAccount": false, "showOwnerPhone": false },
      "status": "available"
    },
    "event": {
      "label": "Veranstaltung",
      "minTier": "standard",
      "runtime": { "free": { "unit": "days", "value": 30 }, "paid": "inherit" },
      "limits": {
        "free":     { "media": 20, "storageMb": 100, "videoSeconds": 30, "guestbook": false, "download": false },
        "standard": { "media": 200, "storageMb": 5000, "videoSeconds": 300, "download": true },
        "comfort":  { "media": 500, "storageMb": 20000, "download": true },
        "premium":  { "media": 500, "storageMb": 20000, "guestbook": true, "download": true },
        "all":      { "media": 2000, "storageMb": 100000, "guestbook": true, "download": true }
      },
      "requires": ["tag-vault", "tag-vault-media"],
      "status": "available"
    }
  }
}
```

### 5.3 `addons` (Erweiterungen)

```json
{
  "configVersion": 4,
  "addons": [
    { "id": "storage_pack_10gb", "label": "+10 GB",          "price": 300,
      "kind": "storage", "amountGb": 10, "stackable": true,  "term": "inherit" },
    { "id": "duration_36m",      "label": "+36 Monate",      "price": 300,
      "kind": "duration", "amountMonths": 36, "stackable": true },
    { "id": "event_boost",       "label": "Event-Boost",     "price": 200,
      "kind": "boost", "amountMedia": 100, "amountGb": 5, "term": "days", "days": 7,
      "requiresPaidTier": true }
  ]
}
```

### 5.4 `issuance-blocks` (Vorratsblöcke)

```json
{
  "configVersion": 4,
  "blocks": [
    { "blockId": "free-eu-001", "rangeId": "free-print-eu", "length": 10,
      "region": "eu", "source": "free", "quota": 500000,
      "startValue": 2821109907456, "endValue": 2821400000000,
      "presets": ["dynamic-link", "lost-found", "content-vault", "event"],
      "maxTier": "free", "status": "open" },
    { "blockId": "sp-eu-001", "rangeId": "selfprint-eu", "length": 8,
      "region": "eu", "source": "selfprint", "quota": 5000,
      "startValue": 2821109907456, "endValue": 2821200000000,
      "presets": ["dynamic-link", "lost-found", "content-vault", "event"],
      "maxTier": null, "status": "open" }
  ]
}
```

### 5.5 Fail-closed

Fehlt eines der Dokumente oder ist es ungültig, antworten Preis- und Ausgabe-Endpunkte mit `503 config_invalid`. Es gibt **keine** Default-Preise und **keine** Default-Grenzen.

---

## 6. Entitlements, Aktivierung und Verlängerung

```text
tag_entitlements
  tag_id, tier, source (free_block|selfprint_block|upgrade|renewal|manual|addon)
  config_version, valid_from, valid_until, renewal_count, status
```

| Vorgang         | Regel                                                                          |
| --------------- | ------------------------------------------------------------------------------ |
| Free anlegen    | `tier=free`, `valid_until` = Aktivierung + Feature-Laufzeit (3/14/30 Tage) |
| Free → bezahlt | volle Stufe, Laufzeit ab Freischaltung, Testtage werden nicht angerechnet      |
| Upgrade         | **Differenz** der Stufenpreise; Laufzeit unverändert; Grenzen sofort    |
| Downgrade       | nur zur Verlängerung, kein Guthaben                                           |
| Verlängerung   | `renewalMonths` (36), innerhalb **90 Tage Kulanz** zum alten Preis     |
| Ablauf          | `expired`; Medien nach 12 Monaten gelöscht (bezahlte TAGs)                  |
| Bestandsschutz  | `config_version` am Entitlement gespeichert                                  |

**Wirksame Grenzen** eines TAGs = Grenzen der Stufe **plus** aktive Erweiterungen. Die Auflösung passiert serverseitig bei jeder schreibenden Aktion.

---

## 7. Erweiterungen (Add-ons)

| Erweiterung            | Wirkung                              | Laufzeit                            | Nur für         | Preis (Konfiguration) |
| ---------------------- | ------------------------------------ | ----------------------------------- | ---------------- | --------------------- |
| `storage_pack`       | +Speicher, stapelbar                 | bis TAG-Ende                        | bezahlte TAGs    | 3 € je +10 GB        |
| `duration_extension` | +Laufzeit                            | eigenständig                       | bezahlte TAGs    | 3 € je +36 Monate    |
| `event_boost`        | +Bilder und +Speicher für ein Event | **7 Tage**, endet automatisch | bezahlte TAGs    | 2 €                  |
| `tier_upgrade`       | höhere Stufe                        | wie TAG                             | Free und bezahlt | Differenzpreis        |

Regeln:

1. Erweiterungen sind **additiv**; sie ersetzen keine Stufe und ändern die Laufzeit nicht (Ausnahme: `duration_extension`).
2. **Free-TAGs** können keine Erweiterung kaufen – erst Stufe kaufen, dann erweitern.
3. `event_boost` ist mehrfach kaufbar (Verlängerung der 7 Tage), endet automatisch ohne Kündigung.
4. Jede Erweiterung ist ein eigener Kaufbeleg und im Dashboard sichtbar (`+10 GB bis 12.03.2028`).
5. Grenzüberschreitung nach Ablauf einer Erweiterung: Schreibzugriffe werden blockiert (`quota_exceeded`), bestehende Inhalte bleiben lesbar.

---

## 8. Beispiele

| Fall                               | Ergebnis                                                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Free Lost & Found, 3 Tage          | Test endet → `limited`, Löschhinweis, danach Medienlöschung; Upgrade **Starter 5 €** → 24 Monate, gleiche `tagId`        |
| Free Event mit 20 Bildern / 100 MB | Gäste laden hoch, **kein Download**; während des Fests Kauf **Standard 10 €** → sofort 200 Bilder / 5 GB, Download frei |
| Event wird größer als geplant    | nach dem Kauf `event_boost` 2 € → +100 Bilder / +5 GB für 7 Tage                                                                   |
| Standard 10 €, 50 Bilder / 1 GB   | 51. Bild → `quota_exceeded`; `storage_pack` 3 € → +10 GB, Upload geht weiter                                                     |
| Comfort → Premium                 | 5 € Differenz, Chat/Gästebuch/Freigaben sofort, Laufzeit unverändert                                                                 |
| Verlängerung nach 26 Monaten      | +36 Monate zum alten Preis (Kulanz 90 Tage)                                                                                             |

---

## 9. Offene Punkte

| # | Punkt                          | Vorschlag                                            |
| - | ------------------------------ | ---------------------------------------------------- |
| 1 | Endgültige Preise und Grenzen | über KV anpassbar; aktuelle Werte sind Arbeitsstand |
| 2 | Verlängerungspreis            | 60 % des Stufenpreises (Basis: 3 € für 36 Monate)  |
| 3 | MwSt./Kleinunternehmerregelung | juristisch klären                                   |
| 4 | Zahlungsanbieter               | v1 manuelle Freischaltung, Anbieter später (D-25)   |
| 5 | Chat-Stufe                     | Premium (Vorschlag)                                  |
| 6 | SMS-Benachrichtigungen         | Kanal dokumentiert, `planned`                      |
| 7 | Free-Löschfrist               | 14 Tage (D-33)                                       |

## 10. Änderungshistorie

| Version | Datum      | Änderung                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | 2026-12-11 | Erste Fassung: sechs Stufen, Feature-Katalog, KV-Konfiguration, Entitlements                                                                                                                                                                                                                                                                                                                                                                 |
| 1.1     | 2026-12-11 | Free-Modell vereinfacht: **10 Free-TAGs**, **ein aktiver Test-Slot**, `dormant`, **kein Download im Free-Modus**, Free-Grenzen je Preset (Lost & Found 3 Tage, Event 30 Tage mit 20 Bildern/100 MB, Content 30 Bilder/100 MB), Löschfrist 14 Tage, Erweiterungen (`storage_pack`, `duration_extension`, `event_boost`, `tier_upgrade`), Benachrichtigungen frei testbar, Preise ausdrücklich als Konfiguration |
