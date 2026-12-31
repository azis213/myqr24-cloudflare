# Refinement: TAG Claiming (Claimable TAGs)

| Feld | Wert |
| --- | --- |
| Status | Diskussionsgrundlage, Stand 0.4 (tag_ranges + Home-Redirect) |
| Version | 0.4 |
| Datum | 2026-12-22 |
| Umfang | Staging, vor Produktion; kein TCC, keine TAG Control Platform |
| Ergebnis dieser Datei | Anweisung für eine Spezifikation, **kein** Umsetzungsdetail und **kein** SQL |
| Ziel-Spezifikation | [`apps/tag-app/docs/Tag-Claiming-Spezifikation.md`](../Tag-Claiming-Spezifikation.md) · Transport: [`apps/edge-router/docs/TAG-RANGE-TYPE-SPEC.md`](../../../edge-router/docs/TAG-RANGE-TYPE-SPEC.md) |

**Änderungen 0.4 gegenüber 0.3:** Zwei unabhängige Seeds (KV = grobe
Edge-Freigabe, D1 `tag_ranges` = fachliche Ranges mit PIN/`description`). Die
Tabelle heißt `tag_ranges` (kein `max_claims`, kein `valid_until`); `tag_routing`
bleibt die TAG-Existenz-Tabelle. Dekodierbare TAGs ohne KV-Range werden über
`HOME_APP_PATH` auf die Home-App geleitet; inaktive Ranges bleiben `404`.

> Diese Datei folgt der Regel aus `AGENT.md`: Refinement ist unverbindlicher
> Ideenspeicher. Erst die Übernahme in Architektur, Domain-Regeln, Contracts,
> Stories, Tests und Status-Gates macht daraus eine Anforderung.

**Ablagehinweis:** Der verbindliche Ideenspeicher des Repos ist
`docs/00-Refinement/`. Dieses Dokument liegt auf ausdrücklichen Wunsch
komponentennah unter `apps/tag-app/docs/refinements/` und unterliegt denselben
Unverbindlichkeitsregeln.

---

## 1. Auftrag und Entscheidungsstand

### 1.1 Auftrag

Ein vorproduzierter TAG (Druckcharge, Messe-Material, Partner-Ausgabe) liegt
zunächst **ohne Besitzer** in der Datenbank. Er soll von einem Kunden übernommen
werden können. Dafür brauchen wir im Staging

1. eine **Claimable-Range von 1000 TAGs** im Edge-Router
   (`2821109907457` bis `2821109908456` inklusive),
2. ein **Skript**, das diese Range anlegt (Skript statt Plattform, solange wir
   nicht in Produktion sind),
3. ein Claim-Modell, das vorproduzierte Chargen ohne Einzelverwaltung trägt.

### 1.2 Entschieden (Stand 2026-12-22)

| ID | Entscheidung | Begründung |
| --- | --- | --- |
| E1 | **Modell B ist der Standard**: Claiming läuft über eine Range-Zeile mit Pin-Hash, nicht über eine Zeile pro TAG | Chargen sind der Normalfall; 1000 TAGs = 1 Zeile, keine PIN-Logistik pro Stück |
| E2 | **Modell A bleibt nur für Re-Claim**: ein TAG-individuelles Credential, wenn ein Owner sein TAG wieder freigibt | Eine geteilte Range-PIN würde sonst alle TAGs der Charge öffnen |
| E3 | **Range-Mitgliedschaft wird serverseitig entschieden** (Decode in der Claim-API), nicht über Client-Parameter | Die Claim-Seite ist auch direkt aufrufbar; eine Pflicht-Signatur ist damit nicht durchhaltbar |
| E4 | **KV-Range und D1-Charge sind getrennte Ebenen**: eine KV-Range ist der äußere Rahmen und darf in D1 mehrere Chargen enthalten (1:n); Staging hat je KV-Range genau eine Charge | Der KV-Index bleibt grob und klein, die Claim-Granularität und die PIN sind D1-Sache |
| E5 | **Re-Claim**: Der Owner erzeugt einen Claim-Eintrag (eigene Tabelle) und setzt den TAG auf `claimable`; danach kann ein anderer Account ihn mit der PIN übernehmen | Deckt Weitergabe/Verkauf ab, ohne die Owner-Logik zu verbiegen |
| E6 | **5 Fehlversuche** beenden den Claim-Versuch; der Eintrag wird entfernt und der TAG ist wieder nicht claimbar | Schutz vor PIN-Raten; Details zur Zählung siehe §6.5 |
| E7 | **Nach erfolgreichem Claim** werden alle Sessions des bisherigen Owners gelöscht und `access_version` erhöht | Der alte Owner verliert den Zugriff sofort |
| E8 | **Owner-PIN wird zurückgestellt**: Besitz setzt einen Account voraus; ein TAG ohne Account ist kein Zielbild mehr | Weniger Geheimnisse, weniger Supportfälle – eigenes Vorhaben, siehe §6.7 |
| E9 | **`active: false` im KV-Index ist der Not-Aus** für eine ganze Range | Sperrt sofort alle TAGs der Range (Router → `404`) |
| E10 | **Inhalte bleiben beim Besitzerwechsel.** Der bisherige Owner muss selbst löschen, was er nicht übergeben will | Kein automatisches Aufräumen, keine Überraschung für den neuen Owner |
| E11 | **5 Claim-Versuche je TAG-ID, dann 12 h Sperre des TAGs** (selbstheilend, ohne Eingriff) | Bremst verteiltes PIN-Raten über viele Clients; die Sperre hebt sich von selbst auf |
| E12 | **Claim-Ranges werden über einen API-Endpunkt mit API-Key angelegt**, das Skript ruft ihn auf; TCP später mit Session oder API-Key | Ein Weg für Skript und Plattform, kein zweiter Schreibpfad |
| E13 | **Claim-Ausführung ist die Seite `/accounts/tags/new`** (angemeldet, mehrere Eingänge); der Claim-Fall kommt zuerst | Ein Ort für „TAG hinzufügen", Scan bleibt der zweite Eingang |

### 1.3 Offen

Die verbleibenden Betriebsdetails stehen in §11. Sie blockieren die Umsetzung
der Claim-API nicht.

---

## 2. Ausgangslage im Code (geprüfte Fakten)

| Baustein | Ort | Was heute da ist |
| --- | --- | --- |
| Range-Index | KV `tag-range-index`, gelesen in `apps/edge-router/src/index.ts` | `{ version, ranges: [{ id, start, end, groupId, length, active, routes? }] }`; global streng aufsteigend, überlappungsfrei, kanonische Grenzen |
| Range-Gate | `RANGE_CHECK` in `[env.staging.vars]` | `enforce` (Default), `tolerant`, `off` – Deploy-Zeit, kein Runtime-Schalter |
| Feature-Kette | `resolveTag` | `tag:{decodedValue}` → `range-rule:{rangeId}` → `group:{groupId}` → `feature:{id}`; ohne Kette `404` |
| D1-Vorrang | `handleRequest` → `resolveAppRoutingRecord` | liest `tag_routing` **vor** dem KV-Fallback |
| **Nicht-aktive Records** | `isAppRoutingRecord` (Z. 926–936) | akzeptiert **nur** `status === "active"`; jeder andere Status fällt in den KV-Pfad. Ein gesperrter TAG in einer aktiven Claim-Range würde heute den Claim-Redirect zeigen |
| Template-Token | `TEMPLATE_TOKENS` (Z. 274) | `tagId`, `decodedValue`, `length`, `groupId`; `tagSignature` ist verboten. **`rangeId` gibt es nicht** |
| Redirect-Signatur | `toSafeRedirect` + `REDIRECT_SIGNING_SECRET` | signiert die Ziel-URL (`exp`/`sig`), TTL 10–300 s. `REDIRECT_SIGNING_SECRET_S01` ist in der **app-api nicht gebunden** |
| Bootstrap-Signatur | `toAppBootstrapRedirect` + `verifyBootstrap` | `APP_BOOTSTRAP_SECRET_S01` in **beiden** Workern; nur für D1-Routing-Records, nicht für Claim-Ranges |
| Service-Binding-Muster | `app-api.ts` Z. 1147 | `await c.env.MEDIA_SIGNER.fetch("https://media-signer.internal/sign", …)` mit Service-Key – Vorlage für einen Codec-Aufruf |
| D1-App-Schema | `apps/tag-app/database/main.sql` | `tag_routing` (Status-Check **ohne** `claimable`, keine Gruppen-/Range-Spalte), `tag_ownership` (`source IN ('created','claim','transfer')`), `tag_pin_credentials`, `tag_access_sessions` |
| Session-Entwertung | `app-api.ts` | `tag_access_sessions.access_version` wird gegen `tag_routing.access_version` geprüft → ein Bump entwertet alle Sessions sofort |
| PIN-Hashing | `apps/tag-app/workers/pin-hash.ts` | PBKDF2-HMAC-SHA-256, 100 000 Iterationen, Material `Pepper ␀ TAG-ID ␀ PIN` |
| Claim-API | `apps/tag-app/docs/Tag-App-Spezifikation.md` | `POST /api/v1/claim` ist spezifiziert, aber **nicht implementiert** |
| Publish-Weg | `apps/edge-router/scripts/publish-range-index.ps1` | validiert wie der Worker, Backup + Read-back, schreibt nur `tag-range-index`; Quelle ist `apps/edge-router/config/ranges.json` |
| Autoritätsregel | `AGENT.md`, ADR-003 | Claim-**Einlösung** = Kundenwelt (Cloudflare), Claim-**PIN-Erzeugung** = Verwaltungswelt (TCP/TCC) |

**Wichtigster Befund:** Die KV-Range allein macht einen TAG nicht claimbar. Sie
liefert nur die Gruppe, und die Gruppe liefert das `redirect`-Feature. Claimbar
wird ein TAG erst dadurch, dass **kein** aktiver D1-Record existiert **und** die
Range-Feature-Kette auf den Claim-Einstieg zeigt. Genau diese Kombination ist
heute schon möglich – mit einer Ausnahme: siehe §7.2.

---

## 3. Zielbild und Scope

> Ein TAG aus einer freigegebenen Claim-Range antwortet beim Scan neutral mit
> „dieser TAG ist noch nicht zugeordnet" und führt in einen Claim-Flow. Nach
> erfolgreichem Claim gehört der TAG einem Account und wird aus der
> D1-Projektion bedient.

**Im Scope:** Claim-Range anlegen, Range-Credential, TAG-Credential für
Re-Claim, Claim-Ablauf, Fehlerverhalten, Edge-Anteil, Skript für Staging.

**Nicht im Scope:** Abrechnung, Tarif-Gating, Übergabe-Codes mit 12-Zeichen-PIN,
Support-Claim, Druckerei-Export, TCC/TCP-Anbindung, Produktionsdeployment,
Positionen à 20 TAGs (§4.6).

---

## 4. Datenmodell

Zwei Credential-Quellen, klar getrennt: **Range-Credential** für vorproduzierte
Chargen, **TAG-Credential** ausschließlich für Re-Claim (Weitergabe).

### 4.1 Range-Credential (Modell B, Standard)

Eine Zeile beschreibt einen claimbaren Bereich mit **einer** PIN.

| Feld (logisch) | Zweck |
| --- | --- |
| `claim_range_id` | stabile ID der Claim-Range (D1) |
| `kv_range_id` | Verweis auf den Eintrag im KV-Range-Index (Charge) |
| `name` | sprechender Name („Messe Stuttgart 2027, Position 3“) |
| `length`, `start`, `end` | kanonischer Bereich; muss innerhalb der KV-Range liegen |
| `pin_policy` | `range_pin` (eine PIN für den Bereich) oder `none` (offen) |
| `claim_pin_hash`, `pin_version` | nur bei `range_pin`; PBKDF2 wie `pin-hash.ts` |
| `max_claims`, `max_claims_per_account` | Obergrenzen gegen Leerräumen der Charge |
| ~~`claimed_count`~~ | entfällt: die Zahl der Claims wird über `COUNT(*)` aus `tag_routing.claim_range_id` ermittelt (`D-C7`) |
| `valid_until` | Gültigkeit der Charge |
| `status` | `open`, `limited`, `closed`, `revoked` |

**Wann wird die PIN geprüft?** Nur, wenn der TAG **keinen** aktiven Owner hat.
Ein geclaimter TAG ist über das Range-Credential nicht mehr erreichbar – auch
wenn die Range noch aktiv ist.

### 4.2 TAG-Credential (Modell A, nur Re-Claim)

Eine Zeile pro TAG, entsteht ausschließlich dadurch, dass der **Owner** sein
TAG wieder freigibt.

| Feld (logisch) | Zweck |
| --- | --- |
| `tag_id` | betroffener TAG (Primärschlüssel) |
| `claim_pin_hash`, `pin_version` | individuelle PIN, die der Owner erzeugt und weitergibt |
| `status` | `open`, `consumed`, `revoked` |
| `expires_at` | Weitergabefenster (z. B. 14 Tage) |
| `created_by_sub` | Nachvollziehbarkeit (Owner) |

Wichtig: Es gibt **keine** Zeile pro TAG für normale Chargen. Diese Tabelle
füllt sich nur bei Weitergabe – sie ist damit klein und bleibt es.

### 4.3 Vorrangregel und Zustände

```text
kein aktiver D1-Record            -> Range-Credential (Charge) ist zuständig
Owner vorhanden, kein Credential  -> TAG ist nicht claimbar
Owner vorhanden, Credential offen -> TAG-Credential (Re-Claim) ist zuständig
```

| Zustand | Wo sichtbar | Bedeutung |
| --- | --- | --- |
| `unclaimed` | kein `tag_routing`-Record | claimbar über die Range (sofern Charge offen) |
| `claimed` | `tag_routing.status = 'active'` + Ownership | normale Nutzung |
| `claimable` | `tag_routing.claim_state = 'claimable'` + offenes TAG-Credential | Owner hat freigegeben; alter Zugriff bleibt bis zum Claim |
| `expired`/`revoked` | `status` in D1 | nicht claimbar |

`claimable` ist ein **neuer** Status; `tag_routing.status` kennt ihn heute nicht
(§7.2).

### 4.4 KV-Range und D1-Claim-Range sind getrennte Ebenen

| Ebene | Zweck | Granularität |
| --- | --- | --- |
| KV `tag-range-index` | „diese Werte gehören zu dieser Charge und sind grundsätzlich claimbar“ | eine Range pro Charge (heute 1000 TAGs) |
| D1 `tag_claim_ranges` | „für diesen Teilbereich gilt diese PIN, dieser Zähler, diese Gültigkeit“ | heute 1:1 zur KV-Range; später mehrere Zeilen (z. B. 20er-Positionen) |

Konsequenzen:

- Der KV-Index bleibt klein: 1000 TAGs = **ein** Eintrag, auch wenn später in 50
  Positionen geteilt wird.
- Ein Not-Aus auf Charge-Ebene ist `active: false` im KV; ein Not-Aus auf
  Positionsebene ist `status`/`valid_until` in D1.
- Die Claim-API findet die zuständige D1-Zeile über den dekodierten Wert →
  deswegen braucht der Edge-Router **keine** `rangeId` mitzugeben (§5.4).
- Positionen können nachträglich eingeführt werden, ohne den KV-Index
  umzubauen: eine KV-Range, mehrere D1-Zeilen mit disjunkten Bereichen.

### 4.5 Was wir ausdrücklich nicht brauchen

| Nicht nötig | Warum |
| --- | --- |
| Eine Zeile pro TAG für jede Charge | Der Zustand „unclaimed“ ist die **Abwesenheit** eines aktiven D1-Records |
| Ein `unclaimed`-Flag in einer großen Tabelle | Das Flag wäre ein zweiter Zustand neben `tag_routing` und könnte auseinanderlaufen |
| Eine Gruppen-ID pro Einzel-TAG | `groupId` ist im KV-Index Pflicht, aber **eine gemeinsame Gruppe** (z. B. `claim`) reicht für alle Claim-Ranges |
| Owner ohne Account (Owner-PIN) | Besitz setzt einen Account voraus (E8) |
| Eine Pflicht-Signatur auf der Claim-Seite | Die Claim-Seite ist auch direkt aufrufbar (E3) |

### 4.6 Positionen à 20 TAGs (zurückgestellt)

Die Aufteilung einer Charge in Positionen mit je eigener PIN ist eine
**D1-Frage**, keine KV-Frage. Sie wird später über mehrere Zeilen in
`tag_claim_ranges` mit disjunkten Bereichen innerhalb derselben KV-Range
gelöst – inklusive Index-Budget: 1000 TAGs / 20 = 50 Zeilen; 100 000 TAGs =
5 000 Zeilen. Ab dieser Größenordnung muss geprüft werden, ob die Suche über
`(start, end)` in D1 noch reicht oder ob eine Positions-Tabelle nötig wird.
Der KV-Index wächst dabei **nicht** mit.

---

## 5. Range-Mitgliedschaft: serverseitiges Decode (E3)

### 5.1 Warum eine Signatur nicht ausreicht

| Ansatz | Problem |
| --- | --- |
| `{groupId}` als Query-Parameter | frei manipulierbar; ohne Prüfung kann eine gültige Chargen-PIN auf fremde TAG-IDs angewendet werden |
| `feature.signing` (`exp`/`sig`) | signiert nur die **Redirect-Ziel-URL** mit `REDIRECT_SIGNING_SECRET_S01`; dieses Secret ist in der app-api **nicht** gebunden, und die TTL liegt bei 10–300 s – nach dem Login ist sie abgelaufen |
| Bootstrap-Signatur (`APP_BOOTSTRAP_SECRET_S01`) | wird nur für D1-Routing-Records ausgestellt; ein ungeclaimter TAG hat keinen |
| Pflicht-Signatur auf der Claim-Seite | widerspricht dem erlaubten Direktaufruf (`/claim` ohne Scan) |

### 5.2 Empfehlung: Decode in der Claim-API

Die Claim-API bestimmt den numerischen Wert selbst und sucht die zuständige
D1-Claim-Range über den Bereich. Der Client kann daran nichts ändern.

| Variante | Bewertung |
| --- | --- |
| Service-Bindung an den Codec-Worker (`env.CODEC.fetch`, Service-Key `TAG_CODEC_API_KEY_S01`) | **Empfohlen**: Muster existiert (`env.MEDIA_SIGNER.fetch`), das Feistel-Secret bleibt im Codec/Edge, Claims sind kein Hot Path |
| Feistel-Secret zusätzlich in der app-api | Weniger Latenz, aber Schlüsselmaterial in einem weiteren Worker |
| Codec-Modul in die app-api bundeln | Dasselbe Problem, zusätzlich Code-Duplizierung |

### 5.3 Optionale Signatur (später)

Eine Signatur bleibt als **Zusatz** sinnvoll („dieser Aufruf kam vom
Edge-Router") und für Analytics. Sie ist aber nicht Voraussetzung für den
Claim und wird nicht als Sicherheitsanker dokumentiert.

### 5.4 Was der Edge-Router mitgibt

| Parameter | Status | Nutzung |
| --- | --- | --- |
| `{tagId}` | heute verfügbar | Pflicht; Identität des TAGs |
| `{groupId}` | heute verfügbar | Charge/Feature-Kette, Speicherung am TAG, UX – **nicht** sicherheitsrelevant |
| `{decodedValue}` | heute verfügbar | optional für Anzeige/Diagnose; die API dekodiert selbst |
| `{rangeType}` | **neu** | `type` der Range (`claimable`, `free`, …); die App entscheidet über den weiteren Weg |
| `{rangeId}` | **nicht** verfügbar | wird nicht gebraucht, weil die API die D1-Zeile über den Bereich findet |

---

## 6. Ablauf

### 6.1 Erstclaim (ein Button)

```text
Scan s.myqr24.com/t/{tagId}
  -> Router: Range aktiv, keine aktive D1-Zeile  -> 302 app-staging…/claim/{tagId}?g={groupId}
  -> App: neutral "Dieser TAG ist noch nicht zugeordnet." + Button "TAG übernehmen"
  -> Anmeldung (account-app, PKCE) -> Rueckkehr auf /claim/{tagId}
  -> App: PIN-Eingabe (8 Ziffern) -> POST /api/v1/claim { tagId, pin }
  -> API: Decode -> D1-Claim-Range suchen -> status/valid_until/max_claims
          -> PIN-Hash pruefen -> Lockout -> Doppelclaim
  -> atomar: tag_routing (internal, login_required, claim_range_id, claim_group_id)
             + tag_ownership (source='claim') + Counter + 1 + Audit
  -> App: TAG-Detail des Owners (kein pending_setup)
```

Der Owner braucht keine Owner-PIN: Der Zugriff laeuft ueber den Account (E8).
Ein Doppelklick auf den Button darf nicht „bereits geclaimt" melden, sondern
idempotent `200` liefern (§6.4).

### 6.2 Direktaufruf von `/claim`

Die Seite ist auch ohne Scan erreichbar (TAG-ID + PIN). Das ist noetig fuer die
Weitergabe (der neue Besitzer hat oft nur die PIN) und fuer Faelle, in denen der
TAG gerade nicht zur Hand ist. Der Pfad ist identisch: Decode, Bereichssuche,
PIN-Pruefung.

### 6.3 Re-Claim (Weitergabe durch den Owner)

```text
Owner (angemeldet) -> TAG-Detail -> "TAG abgeben"
  -> API erzeugt PIN (8 Ziffern), zeigt sie genau einmal
  -> tag_claim_credentials (pin_hash, expires_at) + tag_routing.status = 'claimable'
  -> Owner behaelt Zugriff, solange der Claim nicht erfolgreich war

Neuer Account -> /claim (direkt) oder Scan (status 'claimable' -> Claim-Dialog)
  -> PIN -> Claim
  -> atomar: Ownership wechseln, Credential 'consumed', status = 'active',
             access_version + 1, Sessions und Scan-Quittungen des alten Owners loeschen
  -> Inhalte-Regel anwenden (§6.6)
```

Damit ist die Bedingung „der bisherige Owner kann zugreifen, bis der neue
Besitzer geclaimt hat" erfuellt – der Besitzwechsel ist der einzige Zeitpunkt,
an dem der alte Zugriff endet.

**Umgesetzt (2026-12-30):** `GET/PUT/DELETE /api/v1/tags/{tagId}/claim-pin`
(`workers/admin/handover.ts`, nur Owner, nur `status = active`). `PUT` liefert
die PIN genau einmal (`8` Ziffern zufällig oder eigene PIN mit 4…20 Ziffern,
`expiresInDays` 1…90, Default 14); gespeichert wird nur der Hash, dazu
`pin_version = pin_version + 1` und `claim_state = 'claimable'`. `DELETE`
setzt das Credential auf `revoked` und `claim_state` auf `NULL`. Die Owner-UI
liegt unter `Besitz & Übergabe` (`/accounts/tags/{tagId}/ownership`).
Der Claim selbst weist einen Selbstclaim (`owner_sub` = anfragender Account)
neutral mit `404 claim_failed` ab (§6.4).

### 6.4 Fehlerfälle, Neutralität, Idempotenz

| Fall | Antwort |
| --- | --- |
| TAG-ID unbekannt oder ausserhalb jeder Range | `404` `claim_failed` |
| PIN falsch | `404` `claim_failed` (Zaehler +1) |
| TAG bereits geclaimt, kein TAG-Credential offen | `404` `claim_failed` |
| Charge `closed`/`revoked`, `valid_until` erreicht, `max_claims` erreicht | `404` `claim_failed` |
| Selbstclaim (eingeloggter Account ist bereits Owner) | `404` `claim_failed` |
| Doppelklick desselben Accounts innerhalb von 10 Minuten | `200` `claimed` (idempotent) |
| Decode-Fehler | `404` `claim_failed` |

Alle Fehler haben denselben Body. Ein Angreifer darf nicht unterscheiden
koennen, ob der TAG existiert, schon vergeben ist oder die PIN falsch war.

### 6.5 Lockout-Semantik

| Ebene | Regel |
| --- | --- |
| Client | 5 Fehlversuche je `(claim_key, client_key)` → 30 Minuten Sperre |
| Konto | zusaetzlich begrenzen (z. B. 20 Fehlversuche je Account und Stunde) |
| Credential | globaler Zaehler; bei auffaelliger Rate wird das Credential `blocked`, **nicht** geloescht |
| Owner | kann die Weitergabe jederzeit abbrechen (`revoked`) |
| Erfolg | Credential `consumed`, Zaehler entfernt |
| TAG (global, E11) | 5 Claim-Versuche je TAG-ID → 12 h Sperre des TAGs; hebt sich automatisch auf |

**Warum nicht „5 global → Eintrag loeschen":** Jeder Fremde koennte mit fuenf
falschen PINs eine fremde Weitergabe platzen lassen (DoS gegen den Owner).
Geloescht wird nur durch Ablauf (`expires_at`), durch den Owner selbst oder
durch einen administrativen Eingriff.

Die TAG-Sperre aus E11 ist bewusst **global und temporär**: Sie bremst
verteiltes Raten über viele Clients, kann aber von einem Fremden ausgelöst
werden. Deshalb läuft sie nach 12 h von selbst ab (kein Support-Eingriff). Ein
erfolgreicher Claim setzt den TAG-Zähler zurück. Beide Zähler (Client und TAG)
werden getrennt geführt.

### 6.6 Inhalte beim Besitzerwechsel (entschieden, E10)

Die Inhalte bleiben beim TAG. Der bisherige Owner ist dafür verantwortlich, vor
der Freigabe alles zu löschen, was nicht übergeben werden soll. Es gibt kein
automatisches Aufräumen: Der neue Owner sieht genau den Stand, den der alte
Owner hinterlassen hat.

Konsequenz für die UI: Der Freigabe-Dialog weist ausdrücklich darauf hin
(„Prüfe deine Inhalte, bevor du den TAG abgibst") und verlinkt auf die
Inhaltsseite. Ein „Alles löschen"-Shortcut ist optional.

### 6.7 Owner-PIN-Ausstieg (E8, eigenes Vorhaben)

Heute existieren `tag_pin_credentials`, `protection_mode = 'pin_required'`,
`PUT/DELETE /api/v1/tags/{tagId}/access/pin`, `pin_version` und PIN-Sessions.
Der Claim wuerde in dieses Modell eingreifen. Deshalb:

- Besitz setzt kuenftig einen Account voraus; eine Owner-PIN ohne Account ist
  kein Zielbild mehr.
- Optional bleibt eine **Admin-PIN** fuer mitverwaltende Accounts – als
  eigenes Feature, nicht als Claim-Bestandteil.
- Uebergang beim Claim: `protection_mode = 'login_required'`; eine vorhandene
  Owner-PIN wird **geloescht** (nicht randomisiert, damit kein Geheimnis
  weiterlebt) und `access_version` erhoeht.
- Auswirkungen auf Tag-App-Spezifikation, Rendering-Spezifikation, API-Vertrag,
  D1-Schema und PIN-Tests (`nk6tfgiery`) sind in einem **eigenen Refinement**
  zu klaeren.

### 6.8 Die Seite „TAG hinzufügen" (`/accounts/tags/new`)

Die Seite ist der Einstieg für alle Wege, ein TAG in den Account zu holen. Sie zeigt
**drei** Optionen; einen zusätzlichen Anlege-Button auf der Übersicht gibt es nicht
(der Weg liegt im normalen Menü `+ TAG hinzufügen`).

| Option | Eingabe | Verhalten |
| --- | --- | --- |
| **TAG scannen** | Kamera | Ein TAG aus einer Claim-Range führt (angemeldet) direkt in den Claim-Dialog; ein TAG mit Claim-PIN bietet zusätzlich „TAG übernehmen" im Scan-Ergebnis |
| **Freies TAG** | Name (optional) | `POST /api/v1/tags` – ID aus der Free-Range (Counter + Codec), TAG-Typ aus `tag_ranges.tag_type`; keine Typwahl |
| **TAG per Kennung** | TAG-ID + Claim-PIN, Button `TAG-Übernehmen` | gleicher Pfad wie Claim (`POST /api/v1/claim`) |

Regeln:

- Nur für angemeldete Accounts (Guard-Route `/accounts`).
- Alle Wege enden im selben Claim-Service: Decode, Bereich, Credential, Ownership.
- Ein TAG, der dem Account bereits gehört, wird nicht erneut geclaimt (Vorprüfung über
  `GET /api/v1/tags/{tagId}`, serverseitig zusätzlich `claim_failed`).
- Fehler sind neutral und identisch.
- Ein Scan auf `/tag/{tagId}` erkennt claimbare TAGs und führt in denselben Claim-Dialog.

**Re-Claim (Weitergabe):** Der Owner erzeugt die Claim-PIN im TAG-Detail unter
`Besitz & Übergabe` (`PUT /api/v1/tags/{tagId}/claim-pin`). Sie wird genau einmal angezeigt;
`DELETE` widerruft sie. Bis zum erfolgreichen Claim behält der Owner den Zugriff.

---

## 7. Edge-Router-Anteil

### 7.1 Was der Router heute leistet

| Fähigkeit | Wie |
| --- | --- |
| Claim-Einstieg | Range `type = "claimable"` + Feature `…?type={rangeType}` → `302` auf `/tag/{tagId}?type=claimable` |
| Gruppen-Parameter | `urlTemplate` mit `{groupId}` |
| Typ-Parameter | `urlTemplate` mit `{rangeType}` (neu; strukturell geprüft, fachlich nicht bewertet) |
| D1-Vorrang | geclaimte TAGs haben eine `tag_routing`-Zeile und werden aus D1 bedient (Bootstrap **ohne** `type`) |
| Not-Aus | `active: false` in der Range → `404` für alle TAGs der Range |

Der Router macht **keine** Claim-Prüfung: Er kennt weder PIN noch Claim-Zustand.
Solange ein TAG in einer gültigen, aktiven Range liegt, leitet er gemäß
Feature-Kette um – im Claim-Fall auf die TAG-App. Ob ein TAG claimbar ist,
entscheidet ausschließlich die TAG-App/API anhand von D1.

### 7.2 Keine weitere Prüfung im Router (Entscheidung 2026-12-22)

Bewusst **nicht** umgesetzt: eine Router-Sonderbehandlung für nicht-aktive
D1-Records (`suspended`, `claimable`, …). Der Router bleibt ein reiner
Transport. Konsequenz: Ein gesperrter TAG in einer `claimable`-Range kann die
Claim-Seite anzeigen; den Claim lehnt die API ab (R-CLAIM-06/R-CLAIM-13). Es
entsteht kein Zustandswechsel, nur eine neutrale Anzeige. Damit hat der
Edge-Router mit dem Claiming fachlich nichts zu tun.

### 7.3 Not-Aus-Ebenen

| Ebene | Schalter | Wirkung |
| --- | --- | --- |
| Charge | KV-Range `active: false` | sofort `404` für alle TAGs der Range |
| Claim-Bereich | `tag_claim_ranges.status` (`closed`, `revoked`), `valid_until` | Claim wird abgelehnt, Scan bleibt unberührt |
| Einzel-TAG | `tag_claim_credentials.status = 'revoked'` | Weitergabe abgebrochen |
| TAG | `tag_routing.status = 'suspended'` | Inhalt gesperrt; mit §7.2 **nicht** claimbar |

### 7.4 Die Range bleibt stabil

Der Range-Index wird beim Claim **nicht** verändert: kein Schrumpfen, kein
Löschen, kein Eintrag pro TAG. Der Claim-Zustand lebt ausschließlich in D1. Das
gilt auch für die Weitergabe: `claimable` ist ein D1-Status, nicht ein zweiter
KV-Eintrag.

---

## 8. Autoritätsfrage: Edge-first oder Verwaltung-first? (ADR-003)

ADR-003 sagt heute: Claim-**PIN-Erzeugung** gehört in die Verwaltungswelt
(TCP/TCC), Claim-**Einlösung** in die Kundenwelt (Cloudflare). Der Auftrag
(„Skript statt TCC") weicht bewusst davon ab.

| Weg | Beschreibung | Konsequenz |
| --- | --- | --- |
| **E1 Edge-first (empfohlen für Staging)** | Range und Claim-Daten entstehen per Skript/API in KV/D1 der Edge; TCP erfährt es später über die Outbox | Schnell lauffähig; Abweichung dokumentieren und befristen |
| **E2 Verwaltung-first** | TCP erzeugt Range/PIN und exportiert; Edge spiegelt nur | Architekturkonform, aber durch die fehlende TCP-Strecke blockiert |

Empfehlung: E1 mit Befristung („bis die TCP-Outbox Ranges liefert") und einem
Herkunftsfeld (`source = 'edge'`), damit die spätere Übernahme nicht raten muss.
Klartext-PINs erreichen die Datenbank nie; sie erscheinen nur einmal im
Operator-UI bzw. bei der Weitergabe.

Wichtig für die Weitergabe: Die **Owner-erzeugte** PIN (Re-Claim) ist keine
Verwaltungs-PIN. Sie entsteht im Kundenkontext und bleibt dort – ADR-003 ist
hier nicht betroffen.

---

## 9. Die 1000-TAG-Range (Staging)

### 9.1 Zahlen

| Größe | Wert |
| --- | --- |
| Länge | 10 (kanonischer Raum `[36^8, 36^10)`) |
| Untergrenze des 10er-Raums | `36^8 = 2821109907456` |
| Start | `2821109907457` |
| Anzahl | 1000 |
| Ende inklusiv | `2821109908456` |
| Ende exklusiv | `2821109908457` |
| Obergrenze des 10er-Raums | `36^10 = 3656158440062976` |

### 9.2 Kollision mit der bestehenden Staging-Range (gelöst)

Der Seed enthielt `staging-test-10-001` (`…456`..`…856`). Der Index erlaubt keine
Überlappung. Umgesetzt wurde **O2**: Die Test-Range wurde auf ihren ersten Wert
(`…456` = `36^8`) reduziert und bleibt als Testanker erhalten; die Claim-Range
beginnt bei `…457`.

### 9.3 Was in Staging jetzt steht

| Ebene | Eintrag | Status |
| --- | --- | --- |
| KV-Range | `staging-claim-10-001`, `2821109907457`..`2821109908456`, `groupId = staging-test`, `routes ["t"]` | **veröffentlicht** (Read-back grün, Backup vorhanden) |
| KV-Range | `staging-test-10-001`, nur noch `2821109907456` | veröffentlicht (Testanker) |
| D1-Claim-Range | eine Zeile, Bereich = gesamte KV-Range, eine PIN | **noch nicht angelegt** (abhängig von Migration/`D-C11`) |
| Feature-Kette | `group:staging-test` → `feature:test-pwa-redirect` (zeigt auf die TAG-App, nicht auf `/claim`) | **muss für den Claim-Flow ergänzt werden** |

Bereits belegte Werte in der Claim-Range (Stichprobe 2026-12-22,
`tag_content`):

| Wert | tagId | Zustand |
| --- | --- | --- |
| `2821109907457` | `56cvus01p4` | D1-Record vorhanden (`public`) |
| `2821109907466` | `nk6tfgiery` | D1-Record vorhanden (`pin_required`) |
| `2821109907556` | `g3brcxowbb` | D1-Record vorhanden |

Diese drei sind trotz Range-Mitgliedschaft nicht claimbar (R-CLAIM-06/R-CLAIM-13).
Ein Claim-E2E-Test braucht einen Wert ohne `tag_routing`-Zeile; dessen `tagId`
entsteht über den Codec. Öffentliche `tagId`s hängen am Feistel-Secret – nach
einer Rotation sind ältere Doku-IDs (`drf59nrnal`, `n23ekkohd0`, …) ungültig.

### 9.4 Namensstand

| Feld | Wert | Begründung |
| --- | --- | --- |
| KV-Range-ID | `staging-claim-10-001` | stabil, lesbar, enthält Länge und Laufnummer |
| Gruppe | `staging-test` | existiert bereits; für echte Claim-Features später `claim` |
| `routes` | `["t"]` | wie die Vorgänger-Range; ohne Feld würden auch `/t1/`-Scans greifen |
| D1 `claim_range_id` | `staging-claim-10-main` (Vorschlag) | unterscheidet die Claim-Zeile von der KV-Range |

### 9.5 Index-Budget

1000 TAGs = **ein** KV-Eintrag. Auch 50 Positionen bleiben **ein** Eintrag, weil
Positionen in D1 liegen (§4.4). Der KV-Index wächst nur mit der Zahl der
Chargen, nicht mit der Zahl der TAGs oder Positionen.

---

## 10. Skript (Stand)

Der Range-Index wird nicht mehr über ein eigenes Anlege-Skript gepflegt, sondern
über die versionierte Router-Konfiguration `apps/edge-router/config/ranges.json`
und den Publish-Schritt `apps/edge-router/scripts/publish-range-index.ps1`
(Validierung, Backup, Read-back). Das frühere Hybrid-Skript
`apps/tag-app/scripts/claimable-tag-range.ps1` ist entfallen: sein KV-Teil ist
die Konfigurationsdatei, sein D1-Teil ist `seed-tag-ranges.ps1`.

| Eigenschaft | Festlegung |
| --- | --- |
| Umgebung | ausschließlich Staging (`--env staging`, KV `e05d3c9e…`) |
| Kollision | Überlappung ist ungültig; das Publish-Skript bricht fail-closed ab |
| Sicherheitsgates | `-DryRun` schreibt nichts; ohne `-DryRun` wird veröffentlicht |
| Idempotenz | zweiter Lauf erkennt „bereits unverändert" |
| Nicht enthalten | keine D1-Zeilen, keine Claim-PINs, keine Gruppen/Features |

**Noch nicht abgedeckt:** Das Skript legt keine D1-Claim-Range an. Ob es diese
Aufgabe übernimmt oder ein separates `claim-range.ps1` (mit PIN-Erzeugung und
Hash) entsteht, ist `D-C11`/`D-C12` und bewusst offen.

---

## 11. Entscheidungen

### 11.1 Entschieden

Siehe §1.2 (`E1`–`E9`). Kurzfassung: Modell B, TAG-Credential nur für Re-Claim,
serverseitiges Decode, KV-Range und D1-Claim-Range getrennt, `claimable`-Status,
Lockout pro Client, Owner-PIN-Ausstieg als Richtung, `active:false` als Not-Aus.

### 11.2 Offen

| ID | Frage | Optionen | Empfehlung |
| --- | --- | --- | --- |
| D-C1 | Claim-Modell | A / B / Hybrid | **entschieden B** (E1/E2) |
| D-C2 | PIN-Policy der 1000er-Range | `none` / `range_pin` | **entschieden `range_pin`** (eine PIN) |
| D-C3 | Format des Claim-Geheimnisses | 8 Ziffern / alphanumerisch | 8 Ziffern (Plattform-Spez. § 5.1) |
| D-C4 | Range-Mitgliedschaft | Decode / Signatur / Codec-Aufruf | **entschieden Decode** (E3) |
| D-C5 | Gültigkeit des Claim-Einstiegs | 60 s / 300 s / Claim-Session | entfällt ohne Pflicht-Signatur; Claim-Session nur bei späterer Signatur |
| D-C6 | Verfall der Einrichtung | TAG wieder claimbar / Support / gesperrt | mit E8 entfällt `pending_setup`; nur noch Owner-Freigabe |
| D-C7 | `max_claims`-Zähler | Zähler in D1 / `COUNT(*)` | **entschieden `COUNT(*)`** über `tag_routing.claim_range_id` (immer korrekt, bei 1000 Zeilen < 1 ms) |
| D-C8 | Autoritätsweg | E1 Edge-first mit Befristung / E2 Verwaltung-first | E1 (§8) |
| D-C9 | Gruppe der Claim-Ranges | `staging-test` / `claim` | heute `staging-test`, später eigene Gruppe `claim` |
| D-C10 | Startgrenze | `…457` / `…456` | **entschieden `…457`** (Testanker bleibt) |
| D-C11 | Wer legt die D1-Claim-Range an? | Skript / API-Endpunkt / manuell | **entschieden API-Endpunkt mit API-Key** (E12); das Skript ruft ihn auf, TCP später mit Session/API-Key |
| D-C12 | Positionen à 20 TAGs | jetzt / später / nie | **zurückgestellt** (§4.6) |
| D-C13 | Lockout-Semantik | global löschen / pro Client sperren | **entschieden pro Client, nicht löschen** (E6/§6.5) |
| D-C14 | Re-Claim-Credential | Range-Credential wiederverwenden / eigene Tabelle | **entschieden eigene Tabelle** (E2) |
| D-C15 | Versuche und Sperre | pro Client / pro TAG / beides | **entschieden beides**: 5 je Client (30 min) und 5 je TAG (12 h, selbstheilend); Versuchsgrenze 1–5 konfigurierbar |
| D-C16 | `routes`-Scope der Claim-Range | `["t"]` / `["t","t1"]` / ohne Feld | **entschieden `["t"]`** wie Vorgänger; bei Bedarf erweitern |
| D-C17 | Owner-PIN | beibehalten / zurückstellen / Admin-PIN | **Richtung entschieden zurückstellen** (E8); Umsetzung eigenes Refinement |
| D-C18 | Inhalte beim Besitzerwechsel | alles bleibt / private entfernen / Altbestand | **entschieden: alles bleibt**; der Owner löscht vorher selbst (E10) |
| D-C19 | Re-Claim-Einstieg | Direkteingabe `/claim` / Scan-Erkennung / beides | **entschieden beides**; Direkteingabe zuerst |
| D-C20 | `claimable`-Status + Router-Fail-closed | neuer Status, D1-Vorrang anpassen | **entschieden notwendig** (§7.2); Story + Tests ableiten |

**Wichtig:** Alle vertragsrelevanten Fragen sind entschieden. Offen sind nur
Betriebsdetails (`D-C3` PIN-Format, `D-C8` Autoritätsweg, `D-C9` Gruppe,
`D-C16` `routes`-Scope) – sie blockieren die Umsetzung des Claim-Falls nicht.

---

## 12. Abgleich mit den Spezifikationen

| Dokument | Inhalt | Stand |
| --- | --- | --- |
| [`apps/edge-router/docs/TAG-RANGE-TYPE-SPEC.md`](../../../edge-router/docs/TAG-RANGE-TYPE-SPEC.md) | Nur Transport: Range-Feld `type`, Token `{rangeType}`, Weiterleitung; keine Claim-Logik | 1.0 |
| [`apps/tag-app/docs/Tag-Claiming-Spezifikation.md`](../Tag-Claiming-Spezifikation.md) | Claiming: Einstieg über `?type=claimable`, PIN, D1-Credentials, Re-Claim, API, Sperren | 1.0 |
| [`docs/DOMAIN_RULES.md`](../../../../docs/DOMAIN_RULES.md) | Range-Feld `type` verbindlich | aktualisiert |

Der Edge-Router entscheidet nichts: Er leitet jedes TAG in einer gültigen Range
an die TAG-App weiter und gibt `type` als `{rangeType}` mit. Die frühere
Router-Sonderbehandlung für nicht-aktive D1-Records ist bewusst verworfen (§7.2);
die API lehnt den Claim ab.

Offen: D1-Migration und `POST /api/v1/claim` (Vertrag in der Tag-App-Spec).

---

## 13. Risiken und Missbrauch

| Risiko | Wirkung | Gegenmaßnahme |
| --- | --- | --- |
| Geteilte Chargen-PIN leakt | mehrere TAGs werden fremd geclaimt | `max_claims`, `max_claims_per_account`, Lockout, neutrale Antworten, Claim-Rate beobachten |
| PIN-Raten über viele TAGs | Lockout pro TAG greift zu kurz | Lockout je `(claim_key, client_key)` (§6.5) |
| DoS auf eine Weitergabe | Fremder blockiert die Weitergabe des Owners | kein globales Löschen nach 5 Versuchen; Sperre nur pro Client |
| Gesperrter TAG im Claim-Pfad | `suspended` TAG wird claimbar | §7.2: vorhandener, nicht aktiver Record → neutral `404` |
| Massenclaim einer offenen Range | Charge ist leergeräumt | `max_claims_per_account`, kurze `valid_until`, Monitoring |
| Doppelclaim-Race | zwei Konten gleichzeitig | atomarer Claim mit bedingtem `UPDATE`, Idempotenz |
| Index-Überlappung | alle Scans `404` | Validierung vor dem Schreiben, Backup, Read-back (§10) |
| Datenleck beim Besitzerwechsel | neuer Owner sieht private Inhalte | `D-C18` vor der Implementierung entscheiden |

---

## 14. Nächste Schritte

1. Seite `/accounts/tags/new` um den Einstieg „TAG hinzufügen" erweitern; Option
   „Claim per PIN" zuerst (E13, §6.8).
2. D1-Migration: `tag_claim_ranges`, `tag_claim_credentials`,
   `tag_claim_throttles`, `tag_routing.status = 'claimable'`,
   `tag_routing.claim_range_id`/`claim_group_id`.
3. `POST /api/v1/claim` implementieren (Decode über Codec-Service-Bindung,
   atomarer Claim, Idempotenz, Lockout).
4. `POST /api/v1/claim-ranges` (API-Key) für das Anlegen von Claim-Ranges (E12).
5. Router-Story für §7.2 (Fail-closed bei vorhandenem, nicht aktivem Record).
6. Claim-Feature in KV anlegen (`/claim/{tagId}` mit `{groupId}`) und der
   Claim-Range zuordnen.
7. Owner-PIN-Ausstieg als eigenes Refinement starten (E8/§6.7).

