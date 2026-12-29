# Deployment-Befehle

**Stand:** 2026-12-18. Diese Datei wird **nur auf ausdrücklichen Wunsch** aktualisiert –
nicht bei jeder Code-Änderung. Sie beschreibt, mit welchen Befehlen die Anwendungen aus
diesem Repository deployt werden.

Alle Befehle werden aus dem **Repository-Wurzelverzeichnis** ausgeführt, wenn nicht anders
angegeben. Vorausgesetzt werden PowerShell 7 (`pwsh`), Node.js und eine gültige
Cloudflare-Anmeldung.

## Voraussetzungen

```pwsh
node --version        # >= 22 (empfohlen: 24)
npx wrangler whoami   # muss ein Konto mit Workers/Pages zeigen
npx wrangler login    # nur falls whoami fehlschlaegt
```

Vor dem Deploy von **home-app** und **tag-app** die Icons abgleichen (zentrale Verwaltung
in `docs/50-Design/app-icons`):

```pwsh
npm run icons:check                          # Exitcode 1, wenn eine App veraltete Icons hat
npm run icons:gen; npm run icons:sync        # nur wenn die Icons geaendert wurden
```

## Schnelluebersicht

| Anwendung | Ziel | Befehl |
| --- | --- | --- |
| **home-app** (Pages) | Staging | `npm run deploy:home:staging` |
| **home-app** (Pages) | Production | `npm run deploy:home:production` |
| **tag-app** (Worker + SPA) | Staging | `npm run release:staging --workspace=@myqr24/tag-app` |
| **tag-app** (nur SPA/Pages) | Staging | `npm run deploy:staging --workspace=@myqr24/tag-app` |
| **tag-app** (nur SPA/Pages) | Production | `npm run deploy --workspace=@myqr24/tag-app` *(ohne Gates)* |
| **tag-app** app-edge (Worker) | Staging | `npm run deploy:app-edge:staging` |
| **tag-app** media-signer (Worker) | Staging | `cd apps/tag-app; npx wrangler deploy --config wrangler.media-signer.toml --env staging` |
| **account-app** (Worker + D1) | Staging | `npm run deploy:account:staging` |
| **account-app** (Worker + D1) | Production | `pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target production -AllowProduction` |
| **edge-router** (Worker) | Staging | `npm run deploy:router:staging` |
| **edge-router** (Worker) | Production | `npm run deploy:router` *(ohne Gates)* |
| **edge-router** Codec (Worker) | Staging | `cd apps/edge-router; npm run deploy:codec:staging` |
| **platform-home** (Legacy-Worker) | Production | `cd apps/platform-home; npx wrangler deploy` |
| **tag-control-center** | – | kein Deploy konfiguriert (nur `npm run build`) |
| **tag-control-plane** (Laravel) | – | nicht ueber diese Skripte (Hosting/DB ausserhalb) |

---

## home-app (Cloudflare Pages)

Statische Seite; Deploy-Engine ist `apps/home-app/scripts/deploy-home-app.ps1`
(Vorpruefung, Build + Tests, Build-Pruefung, Projektcheck, Upload, Smoke-Test).

```pwsh
# Staging (Branch main, Projekt myqr24-home -> www-staging.myqr24.com)
npm run deploy:home:staging

# Staging ohne Upload (baut, testet, prueft)
npm run deploy:home:staging:dry

# Production (gesperrt ohne -AllowProduction)
npm run deploy:home:production
```

Alternativ direkt ueber den Staging-Wrapper (fragt einmal nach, `-Yes` ueberspringt):

```pwsh
pwsh -NoProfile -File apps/home-app/scripts/deploy-staging.ps1 [-DryRun] [-SkipTests] [-SkipProjectCheck] [-StrictSmoke] [-Yes]
```

Hinweise:

- Projekt/Branch stehen in `apps/home-app/.env.staging` bzw. `.env.production`
  (`PAGES_PROJECT=myqr24-home`, `PAGES_BRANCH=main`).
- Eine Custom Domain zeigt immer auf die Production-Branch; deshalb laeuft Staging
  derzeit auf `main` desselben Projekts.
- Der Smoke-Test prueft `/de/`, `/healthz`, `/` (Redirect) und `/auth/callback/`
  auf `myqr24-home.pages.dev` und `SITE_URL`; mit `-StrictSmoke` bricht er ab.
- Rollback: Cloudflare-Dashboard → Pages → Projekt → Deployments → vorheriges aktivieren.

## tag-app (Pages + Worker)

### Komplett-Deploy (empfohlen)

`apps/tag-app/scripts/deploy-tag-app.ps1` fuehrt Typpruefung, Build, Tests,
Worker-Dry-Run, Migrationspruefung, Worker-Deploy, SPA-Deploy und Smoke-Test aus.

```pwsh
# Staging (Worker myqr24-tag-app-api-staging + Pages myqr24-staging-test-pwa, Branch staging)
npm run release:staging --workspace=@myqr24/tag-app

# Nur bauen/testen/pruefen (kein Upload)
npm run release:staging:dry --workspace=@myqr24/tag-app
```

Optionen des Skripts:

```pwsh
pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging -SkipWorker
# -SkipWorker      nur SPA deployen (reine UI-/Asset-Aenderung)
# -SkipPages       nur Worker deployen
# -SkipSmoke       Smoke-Test auslassen
# -StrictSmoke     bei Smoke-Fehler abbrechen
# -SkipTests       Gates ueberspringen (nicht empfohlen)
# -Migrate         offene Migrationen anwenden (d1_migrations, --force, Backup/Rollback)
# -SeedConfig      KV-Konfiguration (Preise/Features/Addons) laden
# -DryRun          nur pruefen, kein Upload
# -BaseUrl <url>   anderes Smoke-Ziel
# -AllowProduction Production freigeben (vorher Staging abnehmen)
```

Hinweise:

- Staging-Projekt `myqr24-staging-test-pwa` bedient `app-staging.myqr24.com`.
- `-Migrate` wendet nur **offene** Migrationen an: `database/migrations/*.sql` wird
  gegen die Historie `d1_migrations` verglichen, angewendet über
  `wrangler d1 migrations apply --force` (Backup, Rollback je Datei). Ist das
  Schema vorhanden, die Historie aber leer, bricht der Lauf ab (Altbestand).
- Smoke-Test: `apps/tag-app/scripts/smoke-admin.mjs` gegen `https://app-staging.myqr24.com`.

### Nur SPA (Pages) – ohne Gates

```pwsh
# Staging (build + pages deploy, Projekt myqr24-staging-test-pwa)
npm run deploy:staging --workspace=@myqr24/tag-app

# Production (Projekt myqr24-tag-app, Branch main)
npm run deploy --workspace=@myqr24/tag-app
```

Diese beiden npm-Skripte bauen und laden direkt hoch – **ohne** Tests, ohne
Migrationspruefung, ohne Smoke-Test.

### Einzelne Worker

```pwsh
# app-edge (app-staging.myqr24.com)
npm run deploy:app-edge:staging

# app-api (nur Worker, ohne SPA)
cd apps/tag-app; npx wrangler deploy --config wrangler.app-api.toml --env staging

# media-signer (kein npm-Deploy-Skript vorhanden)
cd apps/tag-app; npx wrangler deploy --config wrangler.media-signer.toml --env staging
```

## account-app (Worker + D1)

`apps/account-app/scripts/deploy-account-app.ps1` prueft `wrangler.toml`, laeuft
`tsc --noEmit` + Tests, spielt `database/main.sql` idempotent auf jede Region-Datenbank
und deployt danach den Worker.

```pwsh
# Lokal (gibt den Startbefehl aus; -Run startet direkt)
npm run deploy:account:local

# Staging (account-staging.myqr24.com)
npm run deploy:account:staging

# Production (gesperrt ohne -AllowProduction)
pwsh -NoProfile -File apps/account-app/scripts/deploy-account-app.ps1 -Target production -AllowProduction
```

Optionen: `-SkipTests`, `-SkipSchema`, `-DryRun`, `-Run` (nur `local`).
Smoke-Test: `GET /api/v1/regions` (Staging/Production, mit Wiederholung).

## edge-router (Worker)

```pwsh
# Staging (myqr24-edge-routing-staging)
npm run deploy:router:staging

# Production (myqr24-edge-routing) – ohne Gates, direkt per wrangler
npm run deploy:router

# Codec-Worker (eigene Konfiguration), kein Root-Alias vorhanden
cd apps/edge-router; npm run deploy:codec:staging
```

Hinweis: `npm run deploy:router` entspricht `wrangler deploy` ohne `--env`, also
Production. Vorher `npm run test:router` ausfuehren.

## platform-home (Legacy-Worker)

```pwsh
cd apps/platform-home; npx wrangler deploy
```

Der Worker haelt die Route `www.myqr24.com/*` („under construction"). Vor dem
Production-Deploy der home-app muss diese Route entfernt werden, sonst gewinnt der
alte Worker.

## Nicht ueber diese Skripte deploybar

| Anwendung | Situation |
| --- | --- |
| `tag-control-center` | Vite-App ohne Wrangler-/Pages-Konfiguration; im Repo nur `npm run build` und `npm run preview` |
| `tag-control-plane` | Laravel-Anwendung; Deployment (Hosting, Datenbank, Storage) erfolgt ausserhalb dieses Repositories |

## Weitere Pruefungen nach dem Deploy

```pwsh
# home-app: Smoke-Test manuell
node apps/home-app/scripts/smoke.mjs --base https://www-staging.myqr24.com --strict

# tag-app: Admin-/API-Smoke
npm run smoke:admin --workspace=@myqr24/tag-app

# PWA-Installierbarkeit (Manifest, Icons, Service Worker)
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1
pwsh -NoProfile -File test/20-test-staging/check-pwa-installability.ps1 -BaseUrl http://localhost:8802
```

## Sicherheitsregeln

- **Production nur nach Staging-Abnahme**: home-app und account-app verlangen
  `-AllowProduction`; tag-app ebenfalls, sobald das Skript statt der npm-Kurzform genutzt wird.
- `npm run deploy:router` und `npm run deploy --workspace=@myqr24/tag-app` haben **keine**
  Freigabesperre – bewusst nur fuer Production verwenden.
- Staging bleibt `noindex`; die Skripte pruefen das (home-app: `NOINDEX=true`,
  Staging-Banner vorhanden).
- Keine Secrets im Repository: `.env.staging`/`.env.production` der home-app enthalten
  nur oeffentliche Build-Werte; Worker-Secrets werden mit `wrangler secret put` gesetzt.
- Nach einem fehlgeschlagenen Deploy zuerst die Smoke-Tests lesen; die Skripte brechen
  bei fehlenden Konfigurationen ab, bevor sie hochladen.

