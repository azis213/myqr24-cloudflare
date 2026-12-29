# TAG-Range-Typ — Spezifikation des Edge-Routers

| Feld | Wert |
| --- | --- |
| Status | Entwurf |
| Version | 1.0 |
| Datum | 2026-12-22 |
| Geltung | Staging; Produktion erst nach dokumentierter Abnahme |
| Bezug | `apps/edge-router/src/index.ts`, `apps/edge-router/wrangler.toml`, `docs/DOMAIN_RULES.md` |
| Abgrenzung | **Claiming** (PIN, Ownership, D1-Claim-Tabellen) ist nicht Gegenstand: [`apps/tag-app/docs/Tag-Claiming-Spezifikation.md`](../../tag-app/docs/Tag-Claiming-Spezifikation.md) |

## 1. Gegenstand

Der Edge-Router löst jede TAG-ID, die in einer gültigen KV-Range liegt, auf und
leitet sie an die TAG-App weiter. Neu ist ein **optionales Feld `type`** an der
Range, das der Router als Template-Token `{rangeType}` an das Redirect-Ziel
durchreicht. Der Router trifft **keine** Claim-Entscheidung.

```text
KV-Range { id, start, end, groupId, type?, length, active, routes? }
  -> group / range-rule -> feature:redirect
  -> https://…/tag/{tagId}?type={rangeType}
  -> TAG-App entscheidet über den weiteren Weg
```

## 2. Range-Feld `type`

| Eigenschaft | Festlegung |
| --- | --- |
| Feldname | `type` |
| Optional | ja; fehlt es, bleibt der Index gültig und das Template rendert leer |
| Muster | `^[a-z][a-z0-9_-]{0,31}$` |
| Werte | **nicht normativ**: `claimable`, `free`, … – die TAG-App entscheidet |
| Wirkung im Router | keine; nur Transport als `{rangeType}` |
| Ungültiger Wert | strukturell ungültig → **gesamter Index ungültig** → alle Scans `404` (fail-closed) |

## 3. Template-Token `{rangeType}`

| Token | Quelle | Beispiel |
| --- | --- | --- |
| `{rangeType}` | `range.type`, sonst leere Zeichenkette | `https://…/tag/{tagId}?type={rangeType}` |

Der Token ist wie die übrigen Tokens nur in `redirect`-Features erlaubt;
`tagSignature` bleibt verboten. Ein Template mit `{rangeType}` auf einem alten
Worker ergibt `404` – deshalb gilt die Deploy-Reihenfolge aus § 7.

## 4. Weiterleitung

| Pfad | Ziel | `type` |
| --- | --- | --- |
| KV-Redirect (TAG ohne aktive D1-Zeile) | `feature.urlTemplate` mit `{rangeType}` | wird übergeben; die Redirect-Signatur (`feature.signing`) deckt die Ziel-URL inklusive `type` ab |
| D1-Bootstrap (TAG aktiv/geclaimt) | `PAGES_URL_TEMPLATE` + `mode`/`av`/`rv`/`nonce`/`exp`/`sig` | **kein** `type`; der Bootstrap zeigt den aktiven Zustand |

Fehlt die Gruppe, das Feature oder ist der Index ungültig, antwortet der Router
`404`.

### 4.1 Kein Bereichstreffer: Home-App

Liegt ein **dekodierbarer** TAG in keiner Range des KV-Index, leitet der Router
auf `HOME_APP_PATH` um (`302`). Voraussetzung ist eine absolute HTTPS-URL (lokal
HTTP nur auf Loopback). Fehlt die Variable oder ist sie ungültig, antwortet der
Router `404` **ohne** Redirect.

| Fall | Antwort |
| --- | --- |
| Host/Pfad/Format passt nicht zum Scan-Muster | `404` |
| Feistel-Decode schlägt fehl | `404` |
| Decode ok, **kein Bereichstreffer** | `302 HOME_APP_PATH`, sonst `404` |
| Bereichstreffer, aber `active = false`, falsche `length` oder `routes` | `404` (Not-Aus bleibt fail-closed) |
| Treffer + gültig, aber Gruppe/Feature fehlt | `404` |

`description` an einer Range ist reine Betriebsdokumentation; der Router reicht
sie nicht weiter und wertet sie nicht aus.

## 5. Regeln

| ID | Regel |
| --- | --- |
| R-TYPE-01 | `type` ist optional; ohne Feld bleibt das Verhalten unverändert. |
| R-TYPE-02 | Der Router prüft nur die Struktur, nie die fachliche Bedeutung. |
| R-TYPE-03 | Ein strukturell ungültiger Typ macht den gesamten Index ungültig (fail-closed). |
| R-TYPE-04 | Der Router kennt keine Claim-PIN, keine Ownership und keine D1-Claim-Tabellen. |
| R-TYPE-05 | Die Range bleibt stabil; `type` ist Konfiguration, kein Zustand. |
| R-TYPE-06 | Der Range-Index bleibt streng aufsteigend, überlappungsfrei und kanonisch. |
| R-TYPE-07 | `type` ist die **Vertriebsart** (`claimable`, `free`, `issuance`, `test`). Der **Starttyp** eines TAGs (`tag_type`) ist Sache der TAG-App und steht **nicht** im Range-Index. |
| R-TYPE-08 | Die Range-Liste des Routers ist eine **eigene** Konfiguration (`apps/edge-router/config/ranges.json`) und wird unabhängig von den TAG-App-Range-Daten (`apps/tag-app/scripts/tag-ranges/tag-ranges.json`) gepflegt. Gemeinsam ist nur der Name (`id` ↔ `rangeId`). |

## 6. Akzeptanzkriterien und Testfälle

| ID | Kriterium | Testfall |
| --- | --- | --- |
| AC-TYPE-01 | Range mit `type = "claimable"` und Template `?type={rangeType}` → `302` mit `type=claimable` | `TC-TYPE-01` |
| AC-TYPE-02 | Range ohne `type` → Ziel enthält `type=` (leer) | `TC-TYPE-02` |
| AC-TYPE-03 | `type = "Claimable"` (Großbuchstabe) → Index ungültig, `404` | `TC-TYPE-03` |
| AC-TYPE-04 | TAG mit aktiver D1-Zeile erhält den Bootstrap **ohne** `type` | `TC-TYPE-04` |

Die Testfälle liegen in `apps/edge-router/test/worker.test.ts`
(`renders the optional range type…`, `forwards the range type to the TAG app`,
`accepts an optional range type and rejects an invalid one`).

## 7. Betrieb

1. **Zuerst** den Worker deployen (`test/20-test-staging/deploy-edge-router-staging.ps1`),
   damit `{rangeType}` bekannt ist.
2. **Danach** das Feature-Template auf `…?type={rangeType}` umstellen
   (KV-Key `feature:test-pwa-redirect`).
3. Range-Index aus **`apps/edge-router/config/ranges.json`** veröffentlichen
   (Skript validiert `type`/`description`/`length`/Überlappung, Backup, Read-back).
   Die frühere Kopie `test/20-test-staging/seed/tag-range-index.staging.json` ist
   entfallen – die Konfiguration ist die einzige Quelle.

## 7.1 Zwei getrennte Range-Konfigurationen

| Seite | Datei | Ziel | Felder |
| --- | --- | --- | --- |
| Edge-Router | `apps/edge-router/config/ranges.json` | KV `tag-range-index` | `id`, `start`, `end`, `groupId`, `type`, `description`, `length`, `active`, `routes` |
| TAG-App | `apps/tag-app/scripts/tag-ranges/tag-ranges.json` | D1 `tag_ranges` | `rangeId`, `name`, `description`, `rangeType`, `tagType`, `start`, `end`, `length`, `pinPolicy`, `pin` |

Der Router kennt **keinen** TAG-Typ und **keine** Claim-PIN. Die TAG-App kennt **keine** KV-Sichtbarkeit
(`active`, `routes`). Beide Dateien werden unabhängig voneinander gepflegt; der Abgleich
(`scripts/tools/check-range-alignment.ps1`) **meldet** Abweichungen, ohne zu schreiben.

**Verhältnis 1:n.** Eine Router-Range ist der **äußere Rahmen** (Sichtbarkeit, Routing, `{rangeType}`).
Die D1-Ranges der TAG-App sind **Chargen** innerhalb dieses Rahmens: Zu einer Router-Range dürfen
mehrere Chargen gehören; eine Charge liegt vollständig in genau einer aktiven Router-Range derselben
Länge.

| Beispiel (Staging) | Router-Range | D1-Chargen |
| --- | --- | --- |
| Claim | `staging-claim-10-001`, `…907456` … `2.821.119.999.999` | `staging-claim-10-main`, `…907457` … `…908456` |
| Free | `staging-free-10-002-5Mio`, `2.821.120.000.000` … `2.821.124.999.999` | (keine – TAGs entstehen über den Free-Weg) |

Die Router-Range darf deshalb **größer** sein als die Summe der Chargen. Ein TAG außerhalb jeder
Charge erreicht zwar die Claim-Seite, ist dort aber ohne Range-Credential nicht claimbar
(`404 claim_failed`): Die **PIN** entscheidet über den Claim, nicht die Sichtbarkeit. Für Staging ist
das ausreichend; eine Verkleinerung der Router-Range bleibt jederzeit möglich (nur `config/ranges.json`
ändern und neu veröffentlichen).

`HOME_APP_PATH` steht in `[env.staging.vars]` (`https://www-staging.myqr24.com/`)
und `[env.production.vars]` (`https://www.myqr24.com/`). Lokal bleibt sie ungesetzt,
damit Tests den fail-closed-Fall (`404`) sehen.

Staging-Beispiel (Quelle `apps/edge-router/config/ranges.json`):

| Range-ID | Bereich | `type` | Gruppe |
| --- | --- | --- | --- |
| `staging-test-6-001` | `60466176` | `claimable` | `staging-test` |
| `staging-test-10-001` | `2821109907456` | `claimable` | `staging-test` |
| `staging-claim-10-001` | `2821109907457`–`2821109908456` | `claimable` | `claim-test` |
| `staging-free-10-002-5Mio` | `2821120000000`–`2821124999999` | `free` | `free-5Mio-002` |

## 8. Verweise

- Claiming-Vertrag: [`apps/tag-app/docs/Tag-Claiming-Spezifikation.md`](../../tag-app/docs/Tag-Claiming-Spezifikation.md)
- Refinement (Diskussionsgrundlage): [`apps/tag-app/docs/refinements/TAG-CLAIMING-REFINEMENT.md`](../../tag-app/docs/refinements/TAG-CLAIMING-REFINEMENT.md)
- Implementierungsnachweis: [`docs/40-Implementation/edge-router/README.md`](../../../docs/40-Implementation/edge-router/README.md)
