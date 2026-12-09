
# Secret lokal (apps/tag-app/.dev.vars): APP_CONTENT_PUBLISH_KEY_S01=...

curl -X PUT http://127.0.0.1:8787/api/v1/tags/ab12cd/content `  -H "Authorization: Bearer $env:APP_CONTENT_PUBLISH_KEY_S01"`
  -H "Content-Type: application/json" `
  --data-binary "@payload.json"



# Veröffentlichen

curl -X PUT http://127.0.0.1:8787/api/v1/tags/ab12cd/content `  -H "Authorization: Bearer $env:APP_CONTENT_PUBLISH_KEY_S01"`
  -H "Content-Type: application/json" --data-binary "@payload.json"

# Definition zurückholen

curl -i http://127.0.0.1:8787/api/v1/tags/ab12cd/content/document `
  -H "Authorization: Bearer $env:APP_CONTENT_PUBLISH_KEY_S01"

# Mit ETag (304, wenn unverändert)

curl -i http://127.0.0.1:8787/api/v1/tags/ab12cd/content/document `  -H "Authorization: Bearer $env:APP_CONTENT_PUBLISH_KEY_S01"`
  -H 'If-None-Match: "<content_sha256>"'

# DESTRUKTIVER Dev-/Staging-Reset: nur auf entbehrliche D1-Umgebungen ausführen.
# Löscht alle TAG-App Access-, Routing-, Content-, Range- und Global-Daten.
# Vor Remote-Ausführung erst Datenbankname/ID und Umgebung verifizieren.
npx wrangler d1 migrations apply myqr24-tag-app-staging --remote --config wrangler.app-api.toml --env staging

# R2 wird durch D1-Migrationen NICHT geleert. Bucket/Präfixe separat prüfen;
# keine Bucket-weite Löschung ohne bestätigte Eigentümerschaft.

---

# Lokale Docker-Umgebung (TAG-App, Edge, PIN)

```powershell
# Kompletter Stack inklusive Seed, Routing-Sync und Smoke-/Ketten-Tests
npm run local:cloudflare

# Fixtures neu schreiben und alles erneut prüfen (idempotent)
npm run local:cloudflare -- -Reseed

# Browser-Kette: Edge-302 -> Session -> Content -> Item-Medien
npm run local:chain
$env:APP_BASE_URL = 'http://localhost:4174'; npm run local:chain     # gegen das nginx-PWA-Image
$env:CHECK_PUBLISHED = '1'; npm run local:chain                       # auch die publizierten TAGs

# Statisches nginx-PWA-Image bauen, starten und den Edge-Redirect darauf zeigen
npm run local:pwa

# Veröffentlichte Staging-TAGs lokal spiegeln (vorhandene Stände bleiben erhalten)
npm run local:mirror
node test/10-test-local/scripts/mirror-staging-tags.mjs --tags 56cvus01p4 --replace
```

Test-TAGs: `ab12cd`, `htalck1wk3` (public), `7vm5m66gvt` (PIN `246813`),
`h3hv59rxds` (PIN `135791`). Einstieg immer über `http://localhost:8786/t/<tagId>`.

Lokaler Seed-/Import-Endpunkt (nur `wrangler.app-api.local.toml`):

```powershell
$seed = (Get-Content test/10-test-local/.env.local |
    Where-Object { $_ -match '^LOCAL_APP_LOCAL_SEED_KEY=(.*)$' } |
    ForEach-Object { $Matches[1] })

# Fixtures neu schreiben (liefert die Routing-Projektion für die Edge-D1)
curl.exe -sS -X POST "http://127.0.0.1:8787/api/local/seed" -H "x-myqr24-local-seed: $seed"

# Routing-Projektion lesen
curl.exe -sS "http://127.0.0.1:8787/api/local/routing" -H "x-myqr24-local-seed: $seed"
```

