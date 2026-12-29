# Implementierungsstatus

> Letzte fachliche Bewertung: 2026-10-31
> Statuswerte und Übergangsregeln: [`../README.md`](../README.md)

## Arbeitspakete

| ID | Arbeitspaket | Status | Erwartete Evidenz |
| --- | --- | --- | --- |
| WP-01 | Implementierungsnachweis und Rückverfolgbarkeit | verified | Dokumente in `docs/40-Implementation/` sowie lokaler 6/8/10-Durchlauf vom 2026-10-27 |
| WP-02 | Kanonische Feistel-/Cycle-Walk-Domänen für 6, 8 und 10 Stellen | verified | TC-CRYPTO-001 bis TC-CRYPTO-005; lokale Router-Regression vom 2026-10-27 |
| WP-03 | Lineare vollständige Range-Keys ohne HMAC- oder Slot-Regel | verified | TC-ID-001 bis TC-ID-004; lokale Codec- und Worker-Regression für 6, 8 und 10 Stellen |
| WP-04 | Validierter aktiver Range-Index | verified | TC-RANGE-001 bis TC-RANGE-009 (inkl. routen-scoped `routes`-Feld, Default `["t"]`, Legacy-Ranges ohne Feld) |
| WP-05 | Feature-Zuweisung materialisiertes TAG → Range → Gruppe; TCP-Poolebene bleibt ohne neuen KV-Key | verified | TC-RULE-001 bis TC-RULE-006 sowie TCP-Poolmaterialisierung |
| WP-06 | Zentrale KV-Feature-Dokumente | verified | TC-FEATURE-001 bis TC-FEATURE-005 |
| WP-07 | Sichere Redirect-Templates | verified | TC-TEMPLATE-001 bis TC-TEMPLATE-006 |
| WP-08 | Pages-Default statt JSON-Fallback und HTTP-Verhalten | implemented-local | TC-RESPONSE-001 bis 004, TC-PAGES-001; 71 Routertests und Staging-/Production-Dry-Run grün |
| WP-09 | Fixtures, automatisierte Tests, Build und Evidenz | verified | `npm test`, `npm run build`, `npm run build:codec` |
| WP-10 | Gemeinsamer Codec-Kern und privater Codec-Worker | implemented | lokale Codec-Tests und `npm run build:codec` grün; bisheriger Einzel-Codec-Slice auf `codec.s.myqr24.com` implementiert |
| WP-11 | Internal-Codec-API, Batch-Encoding und symmetrische Umgebungsrouten | planned | Staging-Route `internal.s.myqr24.com/api/v1/codec/*` ist bereitgestellt; der alte Worker-DNS-Eintrag `codec.s.myqr24.com` antwortet noch und muss separat entfernt werden. Autorisierte Roundtrips für 6/8/10 Stellen und Secret-Parität mit dem Scan-Worker sind noch offen. Production bleibt separat und nicht freigegeben. |
| WP-12 | Private Ranges-Admin-API und Routen-Scope der Ranges | superseded | Der Routen-Scope der Ranges bleibt gültig (TC-RANGE-001 bis 009). Die private HTTP-Admin-API wurde am 2026-12-08 samt eigenem Worker, Secret und Vertrag zurückgebaut; Ranges werden stattdessen über `apps/edge-router/scripts/publish-range-index.ps1` aus `apps/edge-router/config/ranges.json` (Validierung + `wrangler kv key put` mit Read-back) veröffentlicht. Begründung: ein einziger KV-Writer, keine zweite Secret-Klasse und kein zusätzlicher exponierter Endpunkt. |
| WP-13 | Deploy-Zeit-Schalter für den Range-Check (`RANGE_CHECK` = `enforce`/`tolerant`/`off`) | implemented-local | TC-RANGE-CHECK-001 bis 013 in `apps/edge-router/test/worker.test.ts`; `RANGE_CHECK` in `wrangler.toml`/`wrangler.local.toml` als `enforce`; Staging-Deployment am 2026-12-08 mit `RANGE_CHECK ("enforce")` |
| WP-14 | Getrennte Staging-Deployments je Worker, Secrets nur lesend geprüft und nie im Deployment rotiert | verified | `test/20-test-staging/*`: Der Preflight prüft bei Edge-Router und Codec die deklarierten `secrets_store_secrets`-Bindings gegen den Store, bei den TAG-App-Workern weiterhin die klassischen `*_S01`-Secrets, und bricht vor jedem Deploy ab, wenn ein Eintrag fehlt. `-AllowConfigOverride` ist der dokumentierte Einmal-Override, wenn eine Konfigurationsänderung Bindings bewusst umstellt. `import-tag-app-staging-secrets.ps1` bleibt der einzige Upload-Pfad. |
| WP-15 | Secrets über den Cloudflare Secrets Store statt klassischer Worker-Secrets (environment-unabhängige Bindings, asynchrones `get()`) | verified | TC-SECRET-001 bis 008, TC-CODEC-009/010; `src/secrets.ts` löst Binding und lokalen Klartext, cached je Isolate und liefert bei fehlendem, leerem oder werfendem Binding `""`. `wrangler.toml` und `wrangler.codec.toml` deklarieren `[[env.staging.secrets_store_secrets]]` und `[[env.production.secrets_store_secrets]]`; die klassischen Secrets `FEISTEL_SECRET`/`REDIRECT_SIGNING_SECRET` wurden am Staging-Scan-Worker und `FEISTEL_SECRET_S01`/`TAG_CODEC_API_KEY_S01`/`TAG_HMAC_SECRET_S01` am Staging-Codec-Worker gelöscht; nach der Löschung liefern `decode rsq45q = 60466176`, `encode 60466176 = rsq45q` und `/t/rsq45q = 302` unverändert, also stammt jeder Schlüssel aus dem Store. Staging-Deploy `myqr24-edge-routing-staging` (Version `d7c1e69e`) und `myqr24-tag-codec-staging` (Version `d84305b5`) mit `302` für `/`, `/t/rsq45q`, `/t1/rsq45q` und `decode rsq45q = 60466176` über den gemeinsamen Store-Eintrag. 100 lokale Tests, `tsc` und fünf `npm run build*` grün, Strict-Deploy ohne Override wieder erfolgreich. |

## Verifizierter Implementierungsstand

| Bereich | Implementierter Stand |
| --- | --- |
| Gruppenmodell | `group:{groupId}` referenziert Feature-Dokumente über `featureIds` |
| Direkte Tags | `tag:{decodedValue}` ist nach erfolgreicher Range-Bestätigung verfügbar |
| Range-Regeln | `range-rule:{rangeId}` wird nach direkter Tag-Zuweisung und vor Gruppen-Features ausgewertet |
| Range-Metadaten | Jede Range enthält stabile `id`, `active`, kanonische `length` und optional `routes` (Routenfamilien-Scope; fehlend = alle unterstützten Familien) |
| Range-Check-Modus | Deploy-Zeit-`[vars]`: `RANGE_CHECK = "enforce"` (Default) prüft `active` und `routes`; `"tolerant"` ignoriert beide, verlangt aber weiterhin einen Range-Treffer; `"off"` überspringt den Index und nutzt `RANGE_FALLBACK_GROUP_ID`. Unbekannte Werte und `off` ohne gültige Fallback-Gruppe fallen auf `enforce` zurück. Kein Runtime-Schalter. |
| Secret-Bindings | Jeder Worker liest environment-unabhängige Binding-Namen (`FEISTEL_SECRET`, `REDIRECT_SIGNING_SECRET`, `APP_BOOTSTRAP_SECRET`, `TAG_CODEC_API_KEY`) aus dem Cloudflare Secrets Store; welcher Konto-Eintrag (`*_S01`/`*_P01`) dahinter liegt, steht ausschließlich in `wrangler.toml`/`wrangler.codec.toml`. Auflösung zentral und asynchron in `src/secrets.ts` mit Isolate-Cache; jedes fehlende, leere oder werfende Binding ergibt `""` (fail-closed). Lokal liefert `.dev.vars` dieselben Namen als Klartext. |
| Optionale D1-Bindung | `TAG_ROUTING` ist optional; ohne Bindung liefert `resolveAppRoutingRecord` `null` und die KV-Projektion bleibt maßgeblich (kein Laufzeitfehler). |
| Deployment-Trennung | `test/20-test-staging` deployt je Worker getrennt (`deploy-edge-router-`, `-codec-`, `-tag-app-api-`, `-media-signer-staging.ps1`) und prüft Secrets ausschließlich lesend: Edge-Router und Codec gegen die deklarierten Store-Bindings, TAG-App-Worker gegen ihre klassischen `*_S01`-Secrets. Secret-Uploads laufen nur über `import-tag-app-staging-secrets.ps1`. |
| Feature-Dokumente | Wiederverwendbare KV-Dokumente unter `feature:{featureId}` |
| Cycle-Walk | Erzwingt für gerade Längen vollständig `36^(L-2) ≤ value < 36^L`; Public IDs werden auf L Zeichen aufgefüllt |
| ID- und Range-Keys | Vollständige kanonische Werte für 6, 8 und 10 Stellen; keine HMAC-Prüfung, Slot-Ausrichtung oder Bitmaskierung |
| Redirects | Ausschließlich `url` xor `urlTemplate`; Server-Placeholder-Allowlist und HTTP(S)-Prüfung. Ohne Redirect folgt ausschließlich der HTTPS-Pages-Default `/tag/{tagId}` aus `PAGES_URL_TEMPLATE`; kein TAG-HTML/JSON-Fallback |
| Testdaten | Versionierte nicht geheime JSON-Fixture unter `test/fixtures/` plus dynamisch berechnete Testwerte |
| Gemeinsamer Codec | `src/codec/index.ts` wird vom öffentlichen Scan-Worker und dem separaten privaten Codec-Worker importiert |
| Codec-Worker | bestehender Slice: `POST /api/v1/tag-codec/encode` und `/decode`; Bearer-Authentisierung, keine KV-/Redirect-Secret-Bindung, keine CORS-Header. Nächste Welle: `/api/v1/codec/encode`, `/encode-batch`, `/decode` mit `codecVersion` |
| Codec-Deployment | Separate `wrangler.codec.toml`; keine KV-/Redirect-Bindungen; Staging-Route auf `internal.s.myqr24.com/api/v1/codec/*`; `workers.dev` deaktiviert. Auth-/Methodengate verifiziert; alter Worker-DNS-Eintrag, WAF-/Rate-Limit-Prüfung und autorisierte Live-Roundtrips stehen noch aus. |
| Ranges-Admin-API | Am 2026-12-08 zurückgebaut. Der Range-Index `tag-range-index` wird über `apps/edge-router/scripts/publish-range-index.ps1` aus `apps/edge-router/config/ranges.json` veröffentlicht: vollständige Validierung des Dokuments gegen die Worker-Regeln (`isValidRangeIndex`, kanonische Grenzen für 6/8/10, `routes`), Remote-Ist-Stand lesen, Backup, `wrangler kv key put --remote --env staging`, Read-back-Vergleich. Die Scan-Validierung bleibt allein in `src/index.ts`. |
| Codec-Secrets | Staging: `FEISTEL_SECRET_S01` und `TAG_CODEC_API_KEY_S01`; Produktion: separate `FEISTEL_SECRET_P01` und `TAG_CODEC_API_KEY_P01`. Je Umgebung gilt ein Feistel-Secret pro Codec-Version für 6, 8 und 10 Stellen; keine Werte im Repository |
| Codec-Staging-Live-Tests | Vorherige 6-/8-Stellen-Evidenz gehört zum abgelösten HMAC-Vertrag; vor WP-11-Deployment sind Internal-Host-Migration, 6/8/10-Roundtrips, `codecVersion`, 1.000er-Batch sowie WAF-/Rate-Limit-/Access-Grenzen nachzuweisen |
| Ausführungsnachweis | Lokale Regressionen und Builds für den 6/8/10-Vertrag sind am 2026-10-27 in `../evidence/README.md` nachgewiesen |

## Story-Status

| Story | Kurzbezeichnung | Status |
| --- | --- | --- |
| US-001 | Öffentliche Tag-URL auflösen | verified |
| US-002 | Fehlermeldungen fail-closed behandeln | verified |
| US-003 | Kanonische ID-Räume und vollständige Integer | verified |
| US-004 | Lineare kanonische ID-Auflösung für 6, 8 und 10 Stellen | verified |
| US-005 | Aktive Range und globale Range-Invarianten | verified |
| US-006 | Feature-Zuweisung mit Priorität | verified |
| US-007 | Wiederverwendbare Feature-Dokumente | verified |
| US-008 | Sichere Redirect-Templates | verified |
| US-009 | Pages-Default ohne Redirect | implemented-local |
| US-010 | Reproduzierbare Test- und Build-Evidenz | verified |
| CP-US-011 | Private TAG-ID-Erstellung ohne Codec-Secrets in der Control Plane | implemented |
| CP-US-013 | Poolgrenzen im kanonischen `decodedValue`-Raum | implemented |
| CP-BLK-005 | Private Codec-Route und minimale Secret-Bindungen | implemented |

## Aktualisierungsregel

Nach Abschluss eines Arbeitspakets wird:

1. der Status mindestens auf `implemented` gesetzt;
2. die Traceability Matrix um Code- und Testreferenzen ergänzt;
3. nach erfolgreichem Test und Build auf `verified` gesetzt;
4. die konkrete Ausführung in [`../evidence/README.md`](../evidence/README.md) referenziert.

`verified` setzt immer voraus, dass alle zugehörigen Testfälle grün sind und keine bekannte Abweichung zu `DOMAIN_RULES.md` oder `ARCHITECTURE.md` besteht.
