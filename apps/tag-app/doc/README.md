# Dokumente der TAG-App

- [Tag-App-Spezifikation](./Tag-App-Spezifikation.md) – Verwaltung und Gast-Ansicht (AC-TAG-*)
- [Tag-Rendering-Spezifikation](./Tag-Rendering-Spezifikation.md) – zwei Zugangswege, Elemente, Sicherheit
- [Tag-Claiming-Spezifikation](./Tag-Claiming-Spezifikation.md) – Claimable TAGs: Einstieg über `?type=claimable`, PIN, D1-Credentials, Re-Claim
- [Umsetzungsplan](./Umsetzungsplan.md) – Etappen T0–T9, Umsetzungsstand, Deployment
- [Deploy-Skript](../scripts/deploy-tag-app.ps1) – Gates, Migration, Worker + Pages, Smoke
- [Claim-Range anlegen](../scripts/claimable-tag-range.ps1) – Claimable-TAG-Range im Staging-Range-Index (KV) und als D1-Range
- [Ranges-Seed](../scripts/seed-tag-ranges.ps1) – alle fachlichen Ranges (`claimable`, `free`, `issuance`, `test`) aus `scripts/tag-ranges/tag-ranges.json` nach D1
- [TAG-Ranges (Beispiel)](../scripts/tag-ranges/tag-ranges.example.json) – Ranges, PINs und API für das Range-Deployment; die echte `tag-ranges.json` ist gitignored
- [Refinement: TAG Claiming](../docs/refinement/TAG-CLAIMING-REFINEMENT.md) – Claimable TAGs, Claim-Modelle, offene Entscheidungen
- [Konfiguration](../config) – `price-tiers`, `feature-config`, `addons` (KV-Seed)

## Deployment (Staging)

```pwsh
# Vorpruefung, Gates, Herunterladen der Konfiguration und Deploy in einem Schritt
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging -SeedConfig

# Nur pruefen (kein Upload)
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging -DryRun
```

Das Skript bricht vor jedem Upload ab, wenn Typpruefung, Build oder Tests rot sind,
wenn die Worker-Bindings nicht aufloesbar sind oder die SPA ohne `_redirects` gebaut
wurde. `-Migrate` wendet fehlende Migrationen an; die Markertabelle `tag_ownership`
verhindert ein doppeltes Ausfuehren der nicht-idempotenten Migration 0002. Danach
prueft `scripts/smoke-admin.mjs` die Staging-Domain (`npm run smoke:admin`).


> **Vor dem Production-Release:** Diagnose-Monitoring und Staging-Reste
> (Build-Stempel, `PerformanceBadge`, `src/performance/*`, Testseite
> `src/pages/TestsPage.tsx`, `myQR24 Staging`-Label) wieder entfernen – Checkliste
> [Umsetzungsplan](./Umsetzungsplan.md), Punkt **O-7**. Der Deploy bricht bei
> `-Target production` ab, solange eine Bedingung offen ist.

| Dokument | Inhalt |
| --- | --- |
| [`Tag-App-Spezifikation.md`](Tag-App-Spezifikation.md) | **TAG-Verwaltung**: Zugang, Seitenleiste, Meine Tags, **Scanlist `/scanlist`**, TAG-Assistent, TAG-Detail, Tarife, Checkout, Laufzeit, API, Akzeptanzkriterien |
| [`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md) | **TAG-Rendering** (öffentliche Ansicht `/tag/{tagId}`): Scan-Weg, Besitzer-Weg, gespeicherter Scan und PIN-Reentry, Datenvertrag, Sichtbarkeit, Sicherheit, Raster/Theme, Elemente, RichText, Medien inkl. Varianten `small`/`medium` und Galerie-Upload, Zustände, PWA-Cache, Barrierefreiheit |
| [`Umsetzungsplan.md`](Umsetzungsplan.md) | **Umsetzung** der Verwaltung: Etappen T0–T9, Migration 0002, API-Verträge, Struktur-Panels im TAG-Detail, Testplan, Staging-Runbook |
| [`assets/`](assets) | Vorlagen (Screenshots) für Seitenleiste, Assistent und Tarifdarstellung |

**Nicht in der Verwaltungs-Spezifikation:** das öffentliche Rendering der TAG-Seite (Scan-Ziel,
Blöcke, Galerie, PIN, Freigaben) – siehe [`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md),
[`docs/10-Architecture/TAG_APP_ARCHITECTURE.md`](../../../docs/10-Architecture/TAG_APP_ARCHITECTURE.md)
und [`docs/40-Implementation/tag-app/`](../../../docs/40-Implementation/tag-app/README.md).

**Führende Tarifquelle:** [`apps/home-app/doc/Preis-und-Feature-Matrix.md`](../../home-app/doc/Preis-und-Feature-Matrix.md).
**Plattform und Startseite:** [`apps/home-app/doc/Plattform-Spezifikation.md`](../../home-app/doc/Plattform-Spezifikation.md).
