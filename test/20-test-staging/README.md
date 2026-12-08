# Staging-Deployments (Worker getrennt von Secrets)

Dieser Ordner enthält die Skripte für die Staging-Umgebung. **Deployment und
Secret-Provisionierung sind strikt getrennt:**

| Aufgabe | Skript | Schreibt Secrets? |
| --- | --- | --- |
| Edge-Router (Scan-Worker) deployen | `deploy-edge-router-staging.ps1` | nein |
| Privaten Codec-Worker deployen | `deploy-codec-staging.ps1` | nein |
| TAG-App-API-Worker deployen | `deploy-tag-app-api-staging.ps1` | nein |
| Media-Signer-Worker deployen | `deploy-media-signer-staging.ps1` | nein |
| TAG-App-Secrets setzen/rotieren | `import-tag-app-staging-secrets.ps1 -Target AppApi\|MediaSigner` | ja, ausschließlich hier |
| Range-Index nach Staging veröffentlichen | `publish-range-index-staging.ps1` | nein (schreibt ausschließlich KV `tag-range-index`) |

`staging-deployment.ps1` ist das gemeinsame Modul (wird dot-sourced) und stellt
`Get-StagingNpxExecutable`, `Assert-StagingWranglerLogin`,
`Get-StagingSecretName`, `Test-StagingSecretRequirement` und
`Invoke-StagingWorkerDeploy` bereit. `Import-TagAppStagingSecrets.ps1` bleibt der
niedrigschwellige Upload-Helper für die TAG-App-Worker.

## Regeln

1. **Kein Deployment rotiert Secrets.** Jedes `deploy-*-staging.ps1` prüft
   lediglich lesend über `wrangler secret list`, dass jeder benötigte
   Secret-Slot unter seinem **versionierten** Namen existiert, und bricht sonst ab.
   Es wird nie etwas geschrieben oder rotiert.
2. **Nur versionierte Namen, kein Legacy-Fallback.** Die Worker lesen
   ausschließlich `*_S01`; unversionierte Namen (z. B. `FEISTEL_SECRET`) werden
   ignoriert, auch wenn ein Wert vorhanden ist. Der Preflight nennt den
   Legacy-Namen als Hinweis und bricht ab. Eine **Umbenennung ist keine
   Rotation**: derselbe Wert wird unter dem versionierten Namen gesetzt
   (`wrangler secret put <NAME>_S01`), danach kann der alte Name gelöscht werden.
   Ein neuer **Wert** ist immer eine explizite Betriebsentscheidung über
   `import-tag-app-staging-secrets.ps1`.
3. **`-DryRun` ist überall verfügbar.** Es wird gebaut, geprüft und nichts
   deployt.
4. **Secrets erscheinen nie in Ausgaben.** Werte werden weder gelesen noch
   angezeigt; Fehler aus `wrangler secret bulk` werden unterdrückt.

## Aufrufbeispiele

```powershell
# Edge-Router nach Staging (prüft FEISTEL_SECRET_S01 und REDIRECT_SIGNING_SECRET_S01)
pwsh -NoProfile -File test/20-test-staging/deploy-edge-router-staging.ps1 -DryRun
pwsh -NoProfile -File test/20-test-staging/deploy-edge-router-staging.ps1

# Nur Secrets der TAG-App-API aktualisieren (kein Deployment)
pwsh -NoProfile -File test/20-test-staging/import-tag-app-staging-secrets.ps1 -Target AppApi
```

## Ranges-Index veröffentlichen

`publish-range-index-staging.ps1` ist der Interim-Weg, um den Staging-Range-Index
in KV zu schreiben, solange die TCP-Outbox fehlt. Das Skript deployt keinen
Worker und schreibt keine Secrets; es schreibt ausschließlich den KV-Key
`tag-range-index` der Staging-Bindung `TAG_CONFIG` (`e05d3c9e…`).

```powershell
# Nur validieren und den Unterschied zum Remote-Stand zeigen
pwsh -NoProfile -File test/20-test-staging/publish-range-index-staging.ps1 -DryRun

# Veröffentlichen (schreibt ein Backup des vorherigen Standes nach artifacts/)
pwsh -NoProfile -File test/20-test-staging/publish-range-index-staging.ps1
```

Geprüft wird exakt das, was der Scan-Worker beim Lesen erzwingt
(`isValidRangeIndex` in `src/index.ts`): streng aufsteigende, überlappungsfreie
Ranges, kanonische Grenzen je Länge (`36^(L-2) ≤ Wert < 36^L`), Längen 6/8/10,
eindeutige `id`, `groupId`-Muster und optionaler `routes`-Scope. Ein ungültiges
Dokument wird nie geschrieben. Nach dem Schreiben liest das Skript den Key zurück
und vergleicht ihn mit der Datei; Abweichungen brechen mit Fehler ab.

`tag-range-index` ist nicht secret, sondern Betriebsdaten: die Datei ist ein
Einspiel-Artefakt, keine Autorität. Sobald die TCP-Outbox schreibt, entfällt das
Skript.

## Edge-Router-spezifische Gates

`deploy-edge-router-staging.ps1` setzt voraus:

* `[env.staging]` mit `name = "myqr24-edge-routing-staging"`,
* KV-Bindung `TAG_CONFIG` = `e05d3c9ead4b40b389e0e63db098e87a`,
* Deploy-Zeit-Variable `RANGE_CHECK` = `enforce`, `tolerant` oder `off`,
* auflösbarer proxied DNS-Record für `s.myqr24.com`,
* vorhandene Secrets `FEISTEL_SECRET_S01` und `REDIRECT_SIGNING_SECRET_S01`.

> **Offener Betriebsschritt für den Scan-Worker:** Der Staging-Worker hält derzeit
> nur die unversionierten Namen `FEISTEL_SECRET` und `REDIRECT_SIGNING_SECRET`
> (Stand 2026-12-08). Seit der Strict-Phase liest der Code sie nicht mehr, deshalb
> bricht der Preflight bis zur Umbenennung ab. Die Umbenennung ist **keine
> Rotation**: denselben Wert unter `*_S01` setzen und den alten Namen erst danach
> löschen; der Wert darf nur aus der belegten Quelle stammen (Parität mit dem
> Codec-Worker und den lokalen Tools, sonst werden bestehende TAG-IDs unlesbar).
>
> **Bereits entfernt:** `TAG_HMAC_SECRET` wurde am 2026-12-08 aus dem
> Staging-Scan-Worker gelöscht (`wrangler secret delete TAG_HMAC_SECRET --env
> staging`). Kein Codepfad liest den Namen – weder versioniert noch
> unversioniert –, weil der lineare 6/8/10-Vertrag keine HMAC-Stufe mehr hat. Der
> Worker antwortete unmittelbar danach unverändert: `/`, `/t/rsq45q` und
> `/t1/rsq45q` liefern `302`. Damit verbleiben als letzte unversionierte
> Restbestände ausschließlich die beiden oben genannten Umbenennungskandidaten.

Die D1-Bindung `TAG_ROUTING` bleibt auskommentiert und gehört zum separaten
D1-Gate; der Worker antwortet ohne diese Bindung fail-closed für interne
Routing-Records, die KV-Projektion bleibt unverändert. Ebenso bleibt
`APP_BOOTSTRAP_SECRET_S01` optional: ohne Wert liefert der interne
Bootstrap-Zweig kein Redirect.
