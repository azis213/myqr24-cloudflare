# Dokumente des Edge-Routers

Komponentennahe Dokumente. Verbindlich bleiben `docs/ARCHITECTURE.md`,
`docs/DOMAIN_RULES.md` und die Implementierungsnachweise unter
`docs/40-Implementation/edge-router/`.

| Dokument | Inhalt | Status |
| --- | --- | --- |
| [`TAG-RANGE-TYPE-SPEC.md`](./TAG-RANGE-TYPE-SPEC.md) | Range-Feld `type`, Template-Token `{rangeType}`, Weiterleitung an die TAG-App; Claiming ist ausdrücklich abgegrenzt | Entwurf 1.0 |
| [`Tag-Claiming-Spezifikation.md`](../../tag-app/doc/Tag-Claiming-Spezifikation.md) | Claiming (PIN, D1, Re-Claim) – liegt bei der TAG-App | Entwurf 1.0 |

## Umgebung (Staging)

| Größe | Wert |
| --- | --- |
| Worker | `myqr24-edge-routing-staging` |
| KV `TAG_CONFIG` | `e05d3c9ead4b40b389e0e63db098e87a` |
| D1 `TAG_ROUTING` | `myqr24-stg-db` (`98760be7-c5dd-493d-89d6-cf6c08fbb393`) |
| Scan-Hosts | `s.myqr24.com`, `s.qr4.uk` |
| Claim-Range (Staging) | `staging-claim-10-001`, `2821109907457`..`2821109908456`, Gruppe `staging-test` |

Der Range-Index wird ausschließlich über
`test/20-test-staging/publish-range-index-staging.ps1` veröffentlicht; die
Claim-Range entsteht über `apps/tag-app/scripts/claimable-tag-range.ps1`.
