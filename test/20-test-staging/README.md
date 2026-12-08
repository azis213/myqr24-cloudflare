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
`Get-StagingSecretName`, `Test-StagingSecretRequirement`,
`Get-StagingStoreBinding`, `Get-StagingStoreSecretName`,
`Assert-StagingStoreBinding`, `Write-StagingStoreInventory` und
`Invoke-StagingWorkerDeploy` bereit. `Import-TagAppStagingSecrets.ps1` bleibt der
niedrigschwellige Upload-Helper für die TAG-App-Worker.

## Regeln

1. **Kein Deployment rotiert Secrets.** Jedes `deploy-*-staging.ps1` prüft
   lediglich lesend, dass jeder benötigte Secret-Slot vorhanden ist, und bricht
   sonst ab. Edge-Router und Codec prüfen ihre Secrets-Store-Bindings
   (`Get-StagingStoreBinding`, `Get-StagingStoreSecretName`,
   `Assert-StagingStoreBinding` gegen `wrangler secrets-store secret list`), die
   TAG-App-Worker weiterhin ihre klassischen Worker-Secrets über
   `wrangler secret list`. Es wird nie etwas geschrieben oder rotiert.
2. **Secrets kommen aus dem Store, gebunden über feste Namen.** Der Code liest
   environment-unabhängige Binding-Namen (`FEISTEL_SECRET`,
   `REDIRECT_SIGNING_SECRET`, `APP_BOOTSTRAP_SECRET`, `TAG_CODEC_API_KEY`);
   `wrangler.toml`/`wrangler.codec.toml` legen fest, welcher Konto-Eintrag
   (`*_S01` in Staging, `*_P01` in Produktion) dahinter liegt. Ein klassisches
   Worker-Secret gleichen Namens blockiert das Binding und muss vor der
   Umstellung gelöscht werden. `-AllowConfigOverride` schaltet den
   `--strict`-Konfliktcheck für genau ein Deployment ab, wenn Bindings bewusst
   umgestellt werden; danach ist ein normales `--strict`-Deployment wieder sauber.
3. **`-DryRun` ist überall verfügbar.** Es wird gebaut, geprüft und nichts
   deployt.
4. **Secrets erscheinen nie in Ausgaben.** Werte werden weder gelesen noch
   angezeigt; Fehler aus `wrangler secret bulk` werden unterdrückt.

## Aufrufbeispiele

```powershell
# Edge-Router nach Staging (prüft die Store-Bindings FEISTEL_SECRET, REDIRECT_SIGNING_SECRET, APP_BOOTSTRAP_SECRET)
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
und vergleicht ihn mit der Datei; Abweichungen brechen mit Fehler ab. Weil
KV-Reads eventual consistent sind (global üblich bis etwa 60 s), pollt der
Read-back bis zu 90 Sekunden lang (`-ReadBackTimeoutSeconds`,
`-ReadBackDelaySeconds`) und meldet erst danach einen Fehler.

`tag-range-index` ist nicht secret, sondern Betriebsdaten: die Datei ist ein
Einspiel-Artefakt, keine Autorität. Sobald die TCP-Outbox schreibt, entfällt das
Skript.

### 10-Stellen-Range und `routes`-Scope

Der Seed enthält neben `staging-test-6-001` die Range `staging-test-10-001`:
`36^8 = 2821109907456` bis `2821109907856` (401 Werte). `36^8` ist die Untergrenze
des kanonischen 10-Stellen-Raums (`36^(L-2) ≤ Wert < 36^L`), die Obergrenze liegt
bei `+400`. Der Eintrag trägt erstmals einen `routes`-Scope (`["t"]`): er gilt nur
für die Routenfamilie `/t/`, während `staging-test-6-001` ohne `routes`-Feld
weiterhin auf `/t/` und `/t1/` auflöst.

Reproduzierbare Prüfwerte (über den Codec erzeugt, `length: 10`):

| Wert | Tag-ID | Erwartung |
| --- | --- | --- |
| `2821109907456` (Start = 36^8) | `drf59nrnal` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907457` (Start + 1) | `n23ekkohd0` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907856` (Ende) | `nsq3ul9pph` | `/t/…` → `302`, `/t1/…` → `404` |
| `2821109907857` (Ende + 1) | `fd5wxpsoid` | `404` (außerhalb jeder Range) |

KV ist eventual consistent (~60 s): erst prüfen, wenn der Key zurückgelesen wurde.

## Edge-Router-spezifische Gates

`deploy-edge-router-staging.ps1` setzt voraus:

* `[env.staging]` mit `name = "myqr24-edge-routing-staging"`,
* KV-Bindung `TAG_CONFIG` = `e05d3c9ead4b40b389e0e63db098e87a`,
* Deploy-Zeit-Variable `RANGE_CHECK` = `enforce`, `tolerant` oder `off`,
* auflösbarer proxied DNS-Record für `s.myqr24.com`,
* deklarierte Secrets-Store-Bindings `FEISTEL_SECRET`, `REDIRECT_SIGNING_SECRET` und `APP_BOOTSTRAP_SECRET`, deren `secret_name` im Store existiert.

> **Umstellung abgeschlossen (2026-12-08):** Der Scan-Worker liest seine Secrets
> jetzt als Secrets-Store-Bindings. Die klassischen Worker-Secrets
> `FEISTEL_SECRET` und `REDIRECT_SIGNING_SECRET` wurden **vor** dem Deploy
> gelöscht, weil Cloudflare Binding und Secret nicht unter demselben Namen
> zulässt; die Werte liegen unverändert im Store (`*_S01`). Beleg nach dem
> Deploy: `/`, `/t/rsq45q` und `/t1/rsq45q` liefern `302`, der Codec dekodiert
> `rsq45q` zu `60466176`. Auch der Codec-Worker wurde von seinen klassischen
> Secrets befreit (`FEISTEL_SECRET_S01`, `TAG_CODEC_API_KEY_S01`,
> `TAG_HMAC_SECRET_S01`); er liest ausschließlich die Store-Bindings, `decode`
> und `encode` funktionieren danach unverändert. Ein Strict-Deploy ohne Override
> ist wieder erfolgreich.
>
> **Bereits entfernt:** `TAG_HMAC_SECRET` wurde am 2026-12-08 aus dem
> Staging-Scan-Worker gelöscht (`wrangler secret delete TAG_HMAC_SECRET --env
> staging`). Kein Codepfad liest den Namen – weder versioniert noch
> unversioniert –, weil der lineare 6/8/10-Vertrag keine HMAC-Stufe mehr hat.

Die D1-Bindung `TAG_ROUTING` bleibt auskommentiert und gehört zum separaten
D1-Gate; der Worker antwortet ohne diese Bindung fail-closed für interne
Routing-Records, die KV-Projektion bleibt unverändert.
`APP_BOOTSTRAP_SECRET` ist als Binding deklariert und muss im Store existieren;
der interne Bootstrap-Zweig antwortet ohne auflösbaren Wert fail-closed.
