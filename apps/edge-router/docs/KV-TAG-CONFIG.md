# KV `TAG_CONFIG` (Staging) — Inhalt und Range-Index

| Feld | Wert |
| --- | --- |
| Namespace-ID | `e05d3c9ead4b40b389e0e63db098e87a` |
| Binding | `TAG_CONFIG` (in **beiden** Workern identisch) |
| Leser | `myqr24-edge-routing-staging` (Router), `myqr24-tag-app-api-staging` (TAG-App) |
| Umgebung | ausschließlich Staging; Produktion hat eine eigene, noch nicht gesetzte ID |

## 1. Ein Namespace, zwei Verantwortliche

| Key | Schreiber | Leser | Inhalt |
| --- | --- | --- | --- |
| `tag-range-index` | `apps/edge-router/scripts/publish-range-index.ps1` | Edge-Router | Range-Index (Abschnitt 2) |
| `group:<groupId>` | TCP bzw. manuell (Staging) | Edge-Router | `{ "id": "<groupId>", "featureIds": ["<featureId>"] }` |
| `range-rule:<rangeId>` | TCP (optional) | Edge-Router | Feature-Zuweisung je Range; überschreibt die Gruppe |
| `feature:<featureId>` | `publish-feature-test-pwa-redirect-staging.ps1` | Edge-Router | Redirect-Template, Status, Signatur-TTL |
| `price-tiers` | `apps/tag-app/scripts/seed-config.ps1` | TAG-App-API | Tarife, Laufzeiten, Grenzen |
| `feature-config` | `apps/tag-app/scripts/seed-config.ps1` | TAG-App-API | Feature-Schalter |
| `addons` | `apps/tag-app/scripts/seed-config.ps1` | TAG-App-API | Add-ons |

Die fachliche Trennung liegt also **nicht** im Namespace, sondern in den Keys: Der Router liest
`tag-range-index`, `group:*`, `range-rule:*`, `feature:*`; die TAG-App liest `price-tiers`,
`feature-config`, `addons`. Kein Worker schreibt in KV (nur lesend); geschrieben wird ausschließlich
über Skripte bzw. später die TCP-Outbox.

## 2. `tag-range-index`

```json
{ "version": 2, "ranges": [ { "id": "…", "start": "…", "end": "…", "groupId": "…",
                              "type": "…", "length": 10, "active": true, "routes": ["t"],
                              "description": "…" } ] }
```

### Stand nach dem nächsten Publish (Quelle `config/ranges.json`)

| Range-ID | Bereich (dekodiert) | Werte | L | `type` | `groupId` | `routes` | `active` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `staging-test-6-001` | `60.466.176` … `60.466.176` (`36^5`) | 1 | 6 | `test` | `staging-test` | – (alle) | **false** |
| `staging-claim-10-001` | `2.821.109.907.456` … `2.821.119.999.999` | 10.092.544 | 10 | `claimable` | `claim-test` | `["t"]` | true |
| `staging-free-10-002-5Mio` | `2.821.120.000.000` … `2.821.124.999.999` | 5.000.000 | 10 | `free` | `free-5Mio-002` | `["t"]` | true |

Zusammen 15.092.545 Werte. Grenzen: `36^8 = 2.821.109.907.456` ist die Untergrenze des
kanonischen 10-Stellen-Raums, `36^4 = 1.679.616` bzw. `36^6 = 2.176.782.336` die des 6-Stellen-Raums.

### Unterschied zum aktuell veröffentlichten Stand

| Änderung | vorher (KV) | nachher (`config/ranges.json`) |
| --- | --- | --- |
| Anzahl Ranges | 4 | 3 |
| `staging-test-10-001` (Ein-Wert-Anker bei `…907456`) | vorhanden, `active:false` | **entfernt** – würde mit der Claim-Range überlappen |
| `staging-claim-10-001` | `…907457` … `…908456` (1.000) | `…907456` … `2.821.119.999.999` (10.092.544) |
| `staging-test-6-001`, `staging-free-10-002-5Mio` | unverändert | unverändert |

### 2.1 Verhältnis zu den D1-Chargen (1:n)

Die Router-Range ist der **äußere Rahmen**: Sie entscheidet, ob ein TAG überhaupt beim Router aufgelöst
und mit `?type={rangeType}` an die TAG-App weitergegeben wird. Die fachlichen Ranges in D1
(`tag_ranges`) sind **Chargen** innerhalb dieses Rahmens:

| Ebene | Tabelle/Datei | Bedeutung |
| --- | --- | --- |
| Router | `tag-range-index` (KV) | Sichtbarkeit, Routing, `type` → `{rangeType}` |
| TAG-App | `tag_ranges` (D1) | Charge: PIN-Policy, Starttyp, Beschreibung, Zähler |

- Zu **einer** Router-Range dürfen **mehrere** Chargen gehören; eine Charge liegt vollständig in genau
  einer aktiven Router-Range derselben Länge.
- Die Router-Range darf **größer** sein als die Summe der Chargen. Beispiel Staging:
  `staging-claim-10-001` deckt `…907456` … `2.821.119.999.999` ab, die einzige Charge
  `staging-claim-10-main` aber nur `…907457` … `…908456`.
- Ein TAG außerhalb jeder Charge erreicht die Claim-Seite, ist dort aber ohne Range-Credential nicht
  claimbar (`404 claim_failed`). **Die PIN entscheidet über den Claim, nicht die Sichtbarkeit.**
- Eine Verkleinerung der Router-Range ist jederzeit möglich: nur `config/ranges.json` ändern und neu
  veröffentlichen – D1 bleibt unberührt.

**Abgleich (schreibt nichts):**

```powershell
pwsh -NoProfile -File scripts/tools/check-range-alignment.ps1              # D1 gegen Router-Config
pwsh -NoProfile -File scripts/tools/check-range-alignment.ps1 -Source file # Chargen-Datei gegen Config
pwsh … -Strict                                                            # Hinweise zählen als Fehler
```

Das Skript meldet **FEHLER**, wenn eine Charge in keiner aktiven Router-Range derselben Länge liegt,
über sie hinausragt oder mehrdeutig ist; **HINWEIS** für Router-Ranges ohne Charge und für
`range_type`-Abweichungen (`test`-Anker in einer `claimable`-Range). Exitcode 1 bei Fehlern.

## 3. Auflösung im Router

```text
/t/{tagId}?…            Dekodieren (Codec)  → dekodierter Wert + Länge
tag-range-index          Range mit passender `length` und `start ≤ Wert ≤ end`
                         kein Treffer → HOME_APP_PATH (302) bzw. 404
group:<groupId>          featureIds[]  (optional range-rule:<rangeId> überschreibt)
feature:<featureId>      https://app-staging.myqr24.com/tag/{tagId}?type={rangeType}
                         → 302; inaktive Range (active:false) → 404
```

Beispiel: ein TAG im Free-Bereich → Gruppe `free-5Mio-002` → Feature `test-pwa-redirect` →
`https://app-staging.myqr24.com/tag/<tagId>?type=free` (302).

## 4. Invarianten (vom Publish-Skript fail-closed geprüft)

- `version` = 2, `ranges` streng aufsteigend nach `start` und **überlappungsfrei**.
- Kanonische Grenzen je Länge: `36^(L-2) ≤ start ≤ end < 36^L`, nur `L` ∈ {6, 8, 10}.
- `id` eindeutig (`[A-Za-z0-9][A-Za-z0-9_-]{0,127}`), `groupId` nach demselben Muster.
- `type` optional, `[a-z][a-z0-9_-]{0,31}`; `routes` optional, `[a-z][a-z0-9]{0,7}`.
- `active: false` bleibt gültig und antwortet `404` (Not-Aus).

## 5. Prüfen

```powershell
# Diff gegen den veröffentlichten Stand (schreibt nichts)
cd apps/edge-router; npm run range:publish:dry

# Rohdokument lesen
npx wrangler kv key get tag-range-index --binding TAG_CONFIG --remote `
  --config wrangler.toml --env staging --text

# Alle Keys des Namespace
npx wrangler kv key list --binding TAG_CONFIG --remote --config wrangler.toml --env staging
```

Autorität ist `apps/edge-router/config/ranges.json`; der KV-Key ist ihre veröffentlichte Projektion.
Sobald die TCP-Outbox schreibt, entfällt das Publish-Skript.
