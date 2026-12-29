# TAG-Claiming — Spezifikation der TAG-App

| Feld | Wert |
| --- | --- |
| Status | Entwurf |
| Version | 1.0 |
| Datum | 2026-12-22 |
| Geltung | Staging; Produktion erst nach dokumentierter Abnahme |
| Bezug | `apps/tag-app/docs/Tag-App-Spezifikation.md`, `apps/tag-app/workers/app-api.ts`, `apps/tag-app/database/main.sql` |
| Edge-Abgrenzung | Der Edge-Router transportiert nur `type` als `{rangeType}`: [`apps/edge-router/docs/TAG-RANGE-TYPE-SPEC.md`](../../edge-router/docs/TAG-RANGE-TYPE-SPEC.md) |
| Refinement | [`apps/tag-app/docs/refinements/TAG-CLAIMING-REFINEMENT.md`](refinements/TAG-CLAIMING-REFINEMENT.md) |

## 1. Geltungsbereich

**Claiming** ist die Übernahme eines vorproduzierten, noch besitzerlosen TAGs
durch ein Konto.

| In Scope | Nicht in Scope |
| --- | --- |
| Einstieg über `?type=claimable` | Edge-Routing, Range-Index, `type`-Transport (Edge-Spec) |
| Claim-Ausführung mit PIN | Druckerei-Export, Produktionschargen-Planung |
| Range-Credential und TAG-Credential | Abrechnung, Tarif-Gating |
| Re-Claim (Weitergabe) | Owner-PIN-Ausstieg (eigenes Refinement) |
| D1-Zustände, Sperren, Audit | Support-Claim, TCC/TCP-Anbindung |

Grundsätze: **fail-closed**, **neutral**, **einmalig**, **kein Zustand im
Router**, Claim nur mit angemeldetem Konto.

## 2. Begriffe

| Begriff | Bedeutung |
| --- | --- |
| **Claimbar** | TAG in einer aktiven `claimable`-Range **ohne** aktive D1-Routing-Zeile |
| **Range-Credential** | eine PIN für einen Bereich (Charge), gespeichert als Hash in `tag_ranges` |
| **TAG-Credential** | individuelle PIN für genau ein TAG, nur bei Re-Claim (`tag_claim_credentials`) |
| **Claim-Ausführung** | der Schritt, in dem die API die Kennung dekodiert, die PIN prüft und die Ownership anlegt |
| **Öffentliche Claim-Seite** | neutrale Seite auf `/tag/{tagId}?type=claimable` ohne Anmeldung |
| **Freemium** | TAG außerhalb der Claim-Range, eigener Flow (späteres Spec) |

## 3. Einstieg über den Scan

```text
1. Scan  s.myqr24.com/t/{tagId}
2. Edge-Router: Range aktiv, type = "claimable"
   -> 302 https://app-staging.myqr24.com/tag/{tagId}?type=claimable&exp=…&sig=…
3. TAG-App (/tag/:tagId): kein Bootstrap (kein aktiver D1-Record)
   -> öffentliche Claim-Seite (neutral, ohne Kennung im Text)
4. Button "TAG übernehmen"
   -> /auth/start?returnTo=/accounts/tags/new?claim={tagId}
5. Nach der Anmeldung: /accounts/tags/new?claim={tagId}
   -> Claim-Formular mit vorbelegter Kennung, PIN-Eingabe
```

Verbindlich:

1. Ist ein Bootstrap vorhanden (aktiver D1-Record), zeigt die App den Inhalt –
   **niemals** die Claim-Seite. Der Bootstrap gewinnt.
2. Fehlt `type` oder ist er nicht `claimable`, bleibt das bisherige Verhalten.
3. Die öffentliche Claim-Seite nennt keine Details zum TAG und keinen Besitzer.
4. Die Claim-Ausführung selbst liegt hinter der Guard-Route `/accounts`.

## 4. Ablauf

### 4.1 Erstclaim (Range-Credential)

```text
POST /api/v1/claim { tagId, pin }
  -> Decode in der API (Codec-Service, kein Client-Wert)
  -> TAG bereits aktiv (D1-Record)? -> neutral 404
  -> D1-Range über den Bereich suchen (type='claimable', status open/limited)
  -> PIN-Hash prüfen (PBKDF2, Pepper, an tagId gebunden)
  -> Lockout prüfen (Client 5/30 min, TAG 5/12 h)
  -> atomar: tag_routing (internal, public, claim_range_id, claim_group_id)
             + tag_ownership (source='claim') + Audit ohne Geheimnis
  -> 200 { status: "claimed", tagId }
```

Ein neu geclaimter TAG ist `public` und zeigt ohne Inhalt die Redirect-Demo-Seite
der TAG-App (TAG-ID, Kurzbeschreibung, Link zur Home-Page). Der Besitzer greift
über sein Konto zu, nicht über `protection_mode`.

### 4.2 Direktaufruf

`/accounts/tags/new` erlaubt dieselbe Ausführung ohne Scan (Kennung + PIN).
Der Pfad ist identisch; es gibt keinen zweiten Weg, der Ownership setzt.

### 4.3 Re-Claim (Weitergabe)

```text
Owner -> "TAG abgeben"
  -> API erzeugt PIN (8 Ziffern) und zeigt sie genau einmal
  -> tag_claim_credentials (pin_hash, expires_at) + tag_routing.claim_state = 'claimable'
  -> Owner behält Zugriff, solange der Claim nicht erfolgreich war

Neuer Account -> Claim
  -> Ownership wechseln, Credential 'consumed', status 'active',
     access_version + 1, Sessions und Scan-Quittungen des alten Owners löschen
  -> Inhalte bleiben unverändert (der Owner löscht vorher selbst)
```

## 5. Datenmodell (D1 `APP_DB`)

| Tabelle | Zweck | Felder (logisch) |
| --- | --- | --- |
| `tag_ranges` | Range-Registry (alle Typen) | `range_id`, `kv_range_id`, `name`, `description`, `type`, `length`, `start`, `end`, `pin_policy`, `claim_pin_hash`, `pin_version`, `status`, `created_at`, `updated_at` |
| `tag_claim_credentials` | TAG-Credential (Re-Claim) | `tag_id`, `claim_pin_hash`, `pin_version`, `status`, `expires_at`, `created_by_sub`, `created_at`, `updated_at` |
| `tag_claim_throttles` | Fehlversuche | `claim_key`, `client_key`, `failed_attempts`, `locked_until`, `updated_at` |
| `tag_routing` (Erweiterung) | Projektion | `claim_state = 'claimable'`, `claim_range_id`, `claim_group_id` |
| `tag_ownership` (bestehend) | Besitz | `source = 'claim'` |

Regeln:

1. `tag_ranges.range_id` ist die D1-ID; `kv_range_id` verweist optional auf die
   KV-Range. Mehrere D1-Ranges dürfen auf dieselbe KV-Range zeigen (Positionen).
2. Kein Zähler und kein `valid_until`: Eine Range ist gültig, solange ihr Status
   `open`/`limited` ist. `description` dokumentiert die Range (Charge, Zweck).
3. Claim-Geheimnisse werden ausschließlich als Hash gespeichert (PBKDF2 wie
   `apps/tag-app/workers/pin-hash.ts`, Pepper als Worker-Secret).
4. `pin_policy` ist `range_pin` oder `none`. `none` bedeutet: keine PIN; die
   Gültigkeit steuert allein der `status`.
5. Vorrang: TAG-Credential vor Range-Credential; das Range-Credential gilt nur
   für TAGs ohne aktive Ownership.

## 6. API-Verträge

### 6.1 `POST /api/v1/claim`

Bearer der account-app-Session.

```json
{ "tagId": "56cvus01p4", "pin": "1234 5678" }
```

Erfolg `200`:

```json
{ "status": "claimed", "tagId": "56cvus01p4", "next": "open_tag" }
```

Fehler (immer gleich, neutral) `404`:

```json
{ "error": "claim_failed" }
```

Prüfreihenfolge: Decode → aktiver D1-Record? → TAG-Credential → Range-Credential
(`type`, `status`) → PIN-Hash → Lockout → Doppelclaim.

Idempotenz: derselbe Account und derselbe TAG innerhalb von 10 Minuten → `200`
ohne zweite Ownership-Zeile.

### 6.2 `POST /api/v1/ranges`

`Authorization: Bearer <Admin-Key>` – **nicht** der Publisher-Key.
Staging nutzt `TAG_TEST_ADMIN_KEY_S01`; Produktion bekommt später einen eigenen
Slot `CLAIM_ADMIN_KEY_S01` (der Code bevorzugt ihn automatisch).

| Feld | Pflicht | Bedeutung |
| --- | --- | --- |
| `rangeId` | ja | D1-ID der Range |
| `type` | ja | `claimable`, `free`, `issuance`, `test` |
| `kvRangeId` | nein | Verweis auf die KV-Range (muss existieren und den Bereich enthalten) |
| `name` | ja | sprechender Name |
| `description` | nein | freie Beschreibung (max. 200 Zeichen) |
| `start`, `end`, `length` | ja | Bereich, kanonisch |
| `pinPolicy` | bei `claimable` | `range_pin` oder `none` |
| `pin` | bei `range_pin` | Klartext nur im Request; wird nie zurückgegeben |

Antworten: `201` (`created`), `200` (`unchanged`, `updated` bei reiner
Beschreibungsänderung, `rotated` bei PIN-Rotation), `400` Validierung, `401` Key,
`409` Überlappung oder strukturelle Änderung. Mehrere D1-Ranges dürfen auf
dieselbe KV-Range zeigen; die Bereiche dürfen sich nicht überlappen.

### 6.3 Konfiguration (Worker-Variablen)

| Variable | Default | Staging | Produktion | Bedeutung |
| --- | --- | --- | --- | --- |
| `CLAIM_TAG_LOCK_SECONDS` | `43200` | **`60`** | `43200` | Sperre je TAG nach 5 Fehlversuchen; **`0` = keine Sperre** |
| `CLAIM_CLIENT_LOCK_SECONDS` | `1800` | `1800` | `1800` | Sperre je `(claim_key, client_key)` |
| `CLAIM_MAX_ATTEMPTS_PER_TAG` | `5` | `5` | `5` | Versuche je TAG (1–5) |

### 6.4 Range-Daten für den Deployment-Seed (nicht versioniert)

`apps/tag-app/scripts/tag-ranges/tag-ranges.json` (gitignored) enthält die Range,
die PINs und die API-Basis:

| Feld | Bedeutung |
| --- | --- |
| `apiBaseUrl` | Ziel der API (Staging: `https://app-staging.myqr24.com`) |
| `adminKeyEnv` | Name der Umgebungsvariable mit dem Admin-Key (`CLAIM_ADMIN_KEY`) |
| `defaultPin` | Fallback-PIN, wenn die Range keine eigene hat |
| `maxClaimsPerAccount`, `validUntil` | Defaults für alle Ranges |
| `ranges[]` | `claimRangeId`, `kvRangeId`, `name`, `start`, `end`, `length`, `pinPolicy`, `pin` oder `pinEnv`, `maxClaims` |

`tag-ranges.example.json` ist versioniert und enthält `"pin": "CHANGE_ME"`.
Das Skript bricht bei diesem Platzhalter ab. PIN-Priorität: `-Pin` →
Range-`pin` → Range-`pinEnv` → `defaultPin`.

Die Datei ist **Deployment-Input** (sie landet in D1 `tag_ranges`) und deshalb
keine App-Konfiguration: Die Range-Daten liegen unter `scripts/tag-ranges/`,
nicht unter `config/`. Jeder Eintrag ist eine **Charge** (Untermenge einer
Router-Range), nicht die Router-Range selbst.

```powershell
# KV-Index (Edge-Router): Range in apps/edge-router/config/ranges.json eintragen, dann veröffentlichen
pwsh -NoProfile -File apps/edge-router/scripts/publish-range-index.ps1 -DryRun

# Fachliche Range (D1 tag_ranges): Eintrag in scripts/tag-ranges/tag-ranges.json
$env:CLAIM_ADMIN_KEY = '<Wert von TAG_TEST_ADMIN_KEY_S01>'
pwsh -NoProfile -File apps/tag-app/scripts/seed-tag-ranges.ps1 -DryRun
```

## 7. Regeln

| ID | Regel |
| --- | --- |
| R-CLAIM-01 | Claimbar ist ein TAG nur, wenn sein dekodierter Wert in einer aktiven `claimable`-Range mit passender Länge und passendem Routen-Scope liegt. |
| R-CLAIM-02 | Der Einstieg kommt ausschließlich über eine gültige Range; fehlt sie, erreicht der Scan die Claim-Seite gar nicht (Edge-Spec `R-TYPE-01`). |
| R-CLAIM-03 | Die PIN prüft ausschließlich die API; der Edge-Router kennt kein Geheimnis. |
| R-CLAIM-04 | Der Client liefert nur `tagId` und `pin`; `groupId`, Bereichsgrenzen oder ein dekodierter Wert aus der URL werden nicht übernommen. |
| R-CLAIM-05 | Ein Claim verändert den KV-Range-Index nicht; der Claim-Zustand lebt in D1. |
| R-CLAIM-06 | Existiert eine `tag_routing`-Zeile, gewinnt D1: `status != 'active'` oder `protection_mode = 'closed'` → nicht claimbar. |
| R-CLAIM-07 | Eine erfolgreiche Einlösung ist einmalig: Das TAG-Credential wird `consumed`; das Range-Credential bleibt bestehen (kein Zähler, keine Obergrenze). |
| R-CLAIM-08 | Fehlversuche werden je `(claim_key, client_key)` gezählt; nach 5 Versuchen ist die Einlösung 30 Minuten gesperrt. |
| R-CLAIM-09 | Claim-Geheimnisse erscheinen nie in Antworten, Logs, Audit-Metadaten, KV oder URLs – nur ihr Hash in D1. |
| R-CLAIM-10 | Nach erfolgreichem Claim ist der TAG sofort `active` und gehört dem angemeldeten Account; eine Owner-PIN wird nicht vorausgesetzt. |
| R-CLAIM-11 | `pin_policy = none` bedeutet keine PIN; die Range bleibt bis `status = closed/revoked` gültig. |
| R-CLAIM-12 | Die App schreibt niemals den KV-Range-Index; sie liest ihn nicht einmal. |
| R-CLAIM-13 | Ein TAG mit `status != 'active'` ist nicht claimbar; der Einstieg bleibt neutral. |
| R-CLAIM-14 | Das Range-Credential gilt nur für TAGs ohne aktive Ownership; ein geclaimter TAG ist nur über ein TAG-Credential erreichbar. |
| R-CLAIM-15 | Beim Besitzwechsel werden Ownership atomar getauscht, `access_version` erhöht und alle Sessions und Scan-Quittungen des alten Owners gelöscht. |
| R-CLAIM-16 | Ein Claim durch den aktuellen Owner wird neutral abgelehnt. |
| R-CLAIM-17 | Ein Credential wird bei auffälliger Rate gesperrt (`blocked`), nicht gelöscht; gelöscht wird nur durch Ablauf, den Owner oder administrativ. |
| R-CLAIM-18 | Zusätzlich 5 Claim-Versuche je TAG-ID; danach ist der TAG für `CLAIM_TAG_LOCK_SECONDS` gesperrt (Staging 60 s, Produktion 12 h, `0` = aus). Die Sperre endet automatisch. |
| R-CLAIM-19 | Beim Besitzerwechsel bleiben die Inhalte unverändert; der bisherige Owner löscht vorher selbst. |

## 8. Akzeptanzkriterien und Testfälle

| ID | Akzeptanzkriterium | Testfall |
| --- | --- | --- |
| AC-CLAIM-01 | Ein Wert in einer aktiven `claimable`-Range erhält ohne D1-Zeile einen `302` auf `/tag/{tagId}?type=claimable`; die App zeigt die Claim-Seite. | `TC-CLAIM-01`, `TC-CLAIM-03` |
| AC-CLAIM-02 | Ein Wert außerhalb jeder Range erhält `404`. | `TC-CLAIM-04` |
| AC-CLAIM-03 | Eine Range ohne existierende Gruppe erreicht die App nicht (`404`). | `TC-CLAIM-05` |
| AC-CLAIM-04 | Ein geclaimter TAG erhält den signierten Bootstrap, nicht die Claim-Seite. | `TC-CLAIM-06` |
| AC-CLAIM-05 | Ein TAG mit `claim_state = 'claimable'` (D1-Record aktiv) zeigt beim Scan weiter den Inhalt; der Claim läuft über die Direkteingabe. `suspended` erlaubt keinen Claim. | `TC-CLAIM-16` |
| AC-CLAIM-06 | Manipulierte Query-Parameter und eine `tagId` außerhalb der Range ergeben neutral `404`. | `TC-CLAIM-08` |
| AC-CLAIM-07 | Ein zweiter Claim auf denselben TAG ergibt neutral `404` ohne Zustandsänderung. | `TC-CLAIM-09` |
| AC-CLAIM-08 | Nach erfolgreichem Claim existieren genau eine Ownership-Zeile und eine `tag_routing`-Zeile. | `TC-CLAIM-10` |
| AC-CLAIM-09 | Nach 5 Fehlversuchen ist die Einlösung 30 Minuten gesperrt. | `TC-CLAIM-11` |
| AC-CLAIM-10 | Ein Claim verändert den KV-Range-Index nicht. | `TC-CLAIM-12` |
| AC-CLAIM-11 | Das Range-Skript schreibt nie ein überlappendes oder nicht kanonisches Dokument. | `TC-CLAIM-13` |
| AC-CLAIM-12 | Klartext-PINs erscheinen in keiner Antwort, keinem Log und keinem Audit-Datensatz. | `TC-CLAIM-14` |
| AC-CLAIM-13 | Ein Wert mit bestehender `tag_routing`-Zeile ist nicht claimbar. | `TC-CLAIM-07`, `TC-CLAIM-15` |
| AC-CLAIM-14 | Ein TAG mit `claimable` führt zum Einstieg, `suspended` nicht. | `TC-CLAIM-16` |
| AC-CLAIM-15 | Ein geclaimter TAG ist über das Range-Credential nicht erreichbar (nur TAG-Credential). | `TC-CLAIM-17` |
| AC-CLAIM-16 | Nach dem Besitzwechsel schlagen alle alten Sessions fehl. | `TC-CLAIM-18` |
| AC-CLAIM-17 | Ein Claim durch den aktuellen Owner wird neutral abgelehnt. | `TC-CLAIM-19` |
| AC-CLAIM-18 | Anhaltende Fehlversuche sperren das Credential (`blocked`), löschen es nicht. | `TC-CLAIM-20` |
| AC-CLAIM-19 | Nach 5 Versuchen auf denselben TAG ist er gesperrt (`CLAIM_TAG_LOCK_SECONDS`) und danach ohne Eingriff wieder claimbar. | `TC-CLAIM-21` |
| AC-CLAIM-20 | Nach einem Besitzerwechsel sind die Inhalte unverändert vorhanden. | `TC-CLAIM-22` |

| ID | Testfall | Erwartung |
| --- | --- | --- |
| TC-CLAIM-01 | Scan `2821109907456` (Testanker, eigene Range) | `302` gemäß Test-Range, **nicht** Claim-Seite |
| TC-CLAIM-02 | Scan `2821109908456` (letzter Claim-Wert) | `302` mit `?type=claimable` |
| TC-CLAIM-03 | Scan `2821109907457` (erster Claim-Wert) | `302` mit `?type=claimable` (+ `exp`/`sig` aus `feature.signing`) |
| TC-CLAIM-04 | Scan `2821109908457` | `404` |
| TC-CLAIM-05 | Claim-Range aktiv, `group:{groupId}` entfernt | `404` |
| TC-CLAIM-06 | Nach Claim: erneuter Scan desselben TAGs | `302` mit Bootstrap-Parametern, ohne `type` |
| TC-CLAIM-07 | `tag_routing.status = 'suspended'` für einen Claim-Wert | keine Claim-Seite; neutrale Ablehnung |
| TC-CLAIM-08 | Claim mit manipulierten Query-Parametern und fremder `tagId` | `404` `{"error":"claim_failed"}`; Werte ohne Wirkung |
| TC-CLAIM-09 | Zwei Claims parallel | genau einer `200`, der andere neutral `404` |
| TC-CLAIM-10 | Claim erfolgreich | je eine Zeile in `tag_ownership` und `tag_routing`; TAG-Credential `consumed`; Audit ohne PIN |
| TC-CLAIM-11 | 6 Fehlversuche, dann korrekte PIN | ab Versuch 6 gesperrt, 30 Minuten |
| TC-CLAIM-12 | Vor/nach Claim `tag-range-index` lesen | identisch |
| TC-CLAIM-13 | Skript mit überlappendem Bereich | Abbruch, keine Dateiänderung |
| TC-CLAIM-14 | Logs/Audit/Antworten durchsuchen | kein PIN-Klartext |
| TC-CLAIM-15 | Claim auf `56cvus01p4` (D1-Record vorhanden) | neutral `404`; unverändert |
| TC-CLAIM-16 | `claim_state = 'claimable'` vs. `suspended` bei aktivem D1-Record | Scan zeigt den Inhalt (kein Claim-Dialog); Claim per Direkteingabe erfolgreich bzw. bei `suspended` neutral `404` |
| TC-CLAIM-17 | Range-Credential auf TAG mit Ownership | `404`; nur TAG-Credential führt zum Erfolg |
| TC-CLAIM-18 | Owner gibt frei, neuer Account claimt, alte Session nutzen | alte Session abgelehnt (`access_version + 1`) |
| TC-CLAIM-19 | Owner claimt sein eigenes TAG | `404` `claim_failed` |
| TC-CLAIM-20 | 5 Fehlversuche durch Client A, danach Client B | A gesperrt, B kann claimen, Credential bleibt |
| TC-CLAIM-21 | 5 Fehlversuche verteilt über 5 Clients | TAG gesperrt für `CLAIM_TAG_LOCK_SECONDS`; danach frei |
| TC-CLAIM-22 | Owner gibt TAG mit Inhalten frei, neuer Account claimt | Inhalte unverändert sichtbar |
| TC-CLAIM-23 | Drei Anlagen in einer `free`-Range | IDs `start`, `start+1`, `start+2`; `counter = 3`; `tag_type` = `tag_ranges.tag_type` |
| TC-CLAIM-24 | `free`-Range erschöpft (`counter = limit`) | `409 range_exhausted`; **kein** `tag_routing`-Datensatz, `counter` unverändert |
| TC-CLAIM-25 | `free`-Range ohne `tag_type` | neues TAG erhält den DB-Default `redirect` (kein Sonderfall) |
| TC-CLAIM-26 | Claim in einer `claimable`-Range | `counter` steigt um 1, `tag_type` unverändert aus der Range |

## 9. Owner-PIN-Ausstieg (eigenes Vorhaben)

Besitz setzt künftig einen Account voraus. Der Claim setzt
`protection_mode = 'login_required'`; eine vorhandene Owner-PIN wird gelöscht
(nicht randomisiert) und `access_version` erhöht. Die Auswirkungen auf
Tag-App-Spezifikation, Rendering, API und D1-Schema werden in einem eigenen
Refinement geklärt.

## 10. Offene Punkte

| ID | Frage | Status |
| --- | --- | --- |
| D-C3 | PIN-Format | 8 Ziffern (Plattform-Spez. § 5.1), bestätigen |
| D-C8 | Autoritätsweg | Edge-first mit Befristung empfohlen |
| D-C9 | Gruppe der Claim-Ranges | heute `claim-test` |
| D-C16 | `routes`-Scope | `["t"]` |
| D-C17 | Owner-PIN-Ausstieg | eigenes Refinement |

Die zugehörige Diskussionsgrundlage mit allen Entscheidungen steht im
[Refinement](refinements/TAG-CLAIMING-REFINEMENT.md).

## 12. Naming und TAG-Text (Migration 0010)

| Feld | Bedeutung |
| --- | --- |
| `tag_ranges.range_type` | **Vertriebsart** der Range: `claimable`, `free`, `issuance`, `test` (Config `rangeType`). Erscheint im Edge-Router als `{rangeType}` – **kein** TAG-Typ. |
| `tag_ranges.tag_type` | **Starttyp** der Range (Config `tagType`): gilt beim Anlegen **und** beim Claim (TAG-App-Spez. §2.1.2) |
| `tag_ranges.counter` | Zähler je Range: Offset für neue IDs (`free`/`issuance`) bzw. Anzahl Claims (`claimable`) – §12.1 |
| `tag_routing.tag_type` | TAG-Typ des konkreten TAGs: `redirect`, `text`, `content`, `lost-found`, `event` |
| `tag_routing.tag_text` | Ziel-URL (`redirect`) oder Anzeigetext (`text`), max. 2048 Zeichen |
| `tag_types` | Registry: `family`, `render_kind`, `panel_set`, `feature_key`, `label` |

`render_type` entfaellt: `tag_type` ist die einzige Typ-Achse. `event` ist ein
spezieller Content-Typ (`family='content'`, eigener `panel_set='event'`), ebenso
`lost-found`. Neue Typen (z. B. `contact`) sind eine Zeile in `tag_types` plus
Feature-Config und UI-Panels – kein Tabellenneubau.

**Starttyp = Range:** Beim Claim wird `tag_type` aus der Range **kopiert** und `tag_text` mit dem
Typ-Default gefuellt: `https://<TAG_APP_ORIGIN>/info/<tagId>` bzw. der Initialtext fuer `text`
(TAG-App-Spez. §2.1.1). Eine spaetere Aenderung von `tag_type` in der Range wirkt nur auf kuenftige
TAGs. Der Besitzer aendert `tag_text` ueber `PATCH /api/v1/tags/{tagId}` (Feld `tagText`).

### 12.1 Range-Zaehler (`tag_ranges.counter`)

- **Zwei Zwecke, ein Feld:** bei `free`/`issuance` ist `counter` der Offset fuer die naechste ID
  (`decoded = start + counter`, dann Codec-Encode); bei `claimable` ist `counter` die Anzahl
  geclaimter TAGs. `test` nutzt ihn nicht.
- **Atomar:** `UPDATE tag_ranges SET counter = counter + 1 WHERE range_id = ?1 AND counter < ?limit
  RETURNING counter`; kein Datensatz → `409 range_exhausted`, kein TAG entsteht.
- **Claim:** `counter` wird im **selben** `batch()` wie `tag_routing`/`tag_ownership` erhoeht.
- **Backfill:** `counter` = Anzahl der `tag_routing`-Zeilen mit dieser `claim_range_id`.
- **Eine Range hat genau eine Rolle** (vergeben **oder** claimen) – sonst waere der eine Zaehler
  mehrdeutig. `free`/`issuance` vergeben, `claimable` claimt, `test` ist ein Anker.

### 12.2 Zwei Range-Konfigurationen (getrennt)

| Seite | Datei | Ziel | Felder |
| --- | --- | --- | --- |
| TAG-App | `apps/tag-app/scripts/tag-ranges/tag-ranges.json` | D1 `tag_ranges` | `rangeId`, `name`, `description`, `rangeType`, `tagType`, `start`, `end`, `length`, `pinPolicy`, `pin`; `kvRangeId` nur als optionale Gruppen-Referenz |
| Edge-Router | `apps/edge-router/config/ranges.json` | KV `tag-range-index` | `id`, `start`, `end`, `groupId`, `type`, `description`, `length`, `active`, `routes` |

- Beide Dateien werden **unabhängig** gepflegt; gemeinsame Klammer ist nur der Name
  (`rangeId` ↔ `id`), keine Feld- oder Datei-Abhängigkeit.
- Eine **D1-Range ist eine Charge** (Untermenge einer Router-Range). Zu einer Router-Range dürfen
  **mehrere** Chargen gehören (1:n); jede Charge liegt vollständig in genau einer aktiven
  Router-Range derselben Länge. Die Router-Range ist der äußere Rahmen und darf größer sein.
- Ein TAG außerhalb jeder Charge erreicht die Claim-Seite, ist dort aber ohne Range-Credential nicht
  claimbar (`404 claim_failed`) – die PIN entscheidet, nicht die KV-Sichtbarkeit.
- `kvRangeId` ist keine technische Kopplung mehr: `claim_group_id` wird aus der optionalen
  `kvRangeId` abgeleitet, sonst bleibt das Feld `NULL`.
- Der Abgleich (`scripts/tools/check-range-alignment.ps1`, `-Source remote|file`, `-Strict`) **meldet**
  Chargen ohne deckende Router-Range, Router-Ranges ohne Charge und Längen-/Typ-Abweichungen; er
  schreibt nie automatisch.


## 13. Typ setzen und wechseln (Reset)

- Jedes TAG hat einen Typ (`text`, `redirect`, `content`, `lost-found`, `event`); ein „undefiniertes“
  TAG gibt es **nicht**. Ein Claim ohne Typ in der Range nutzt den DB-Default `redirect` (kein Sonderfall,
  kein Fallback).
- `POST /api/v1/tags/{tagId}/type/reset` loescht alle Inhalte/Dateien (R2-Prefix,
  `tag_content*`, `tag_stats`, `tag_quota_usage`), setzt `tag_type` auf `text`, `tag_text` auf den
  Initialtext und leert `tag_details`/`external_url`. `display_name`/`subtitle`, Besitz, Tarif und
  Issuance bleiben.
- `PUT /api/v1/tags/{tagId}/type` setzt einen der fuenf Typen. Ein **Wechsel** ist nur zusammen mit
  `{ reset: true }` erlaubt (sonst `409 reset_required`), damit keine Inhalte eines fremden Typs
  liegen bleiben.
- Premium-Gate: `TAG_TYPE_CHANGE_MODE` = `all` (Staging) oder `premium` (Produktion). Premium = aktiver
  TAG-Tarif `premium`/`all`; Account-Tarife kommen spaeter als ODER-Bedingung dazu.
- Die Oberflaeche bietet Typwahl und Typwechsel unter **Einstellungen → Block „TAG-Typ“** an
  (Spezifikation §7.5); ein eigener Menuepunkt `/type` entfaellt und leitet dorthin weiter.


## 14. Account-Eigenschaften und Features (Pool + TAG)

- `tag_accounts` (`account_sub`, `plan`, `status`, `valid_until`) ist die
  TAG-seitige Account-Ebene; die account-app bleibt unabhaengig (keine
  Fremdschluessel ueber Datenbanken).
- `tag_features` traegt Features mit Zeitraum und Wert – entweder fuer einen
  Account (Pool) oder ein TAG (eigenes Limit): `feature`, `value`, `unit`
  (`bytes`/`count`/`bool`), `valid_from`, `valid_until` (`NULL` = unbefristet),
  `status`, `source`.
- **Pool + TAG:** Account-Feature = gemeinsamer Pool (Summe aller TAGs);
  TAG-Feature = eigenes Limit. Beide werden getrennt geprueft;
  `effective = min(tagLimit, poolRest)` mit
  `poolRest = accountPool - (usedByAccount - usedByTag)`.
- Staging: `TAG_ENTITLEMENTS_MODE=staging` – keine Grenzen, alle Accounts
  Premium. Produktion: `enforced`.
- Endpoints: `GET /api/v1/me/account`, `GET /api/v1/tags/{tagId}/features`;
  Test-Admin (Staging): `POST /api/test-admin/accounts/{sub}/plan`,
  `.../feature`, `POST /api/test-admin/tags/{tagId}/feature`.
- Der Typ-Wechsel-Gate prueft Account-Premium/Feature, TAG-Feature oder
  TAG-Tarif (`tag_entitlements`).
