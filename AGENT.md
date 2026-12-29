# myQR24 Edge Tag Router – Agent Guidelines

## Zweck des Projekts

Dieses Repository enthält den **myQR24 Edge Tag Router** als Cloudflare Worker in TypeScript. Er löst öffentliche NFC-/QR-Tag-URLs auf, validiert und decodiert die Tag-ID, ermittelt Range, Gruppe und Features aus Cloudflare KV und gibt einen Redirect oder ein JSON-Aktionsdokument zurück.

Der Worker ist ausschließlich eine **lesende Edge-Auflösungsschicht**. Fachlogik und personenbezogene Daten gehören nicht in diesen Worker oder den Routing-KV.

## Maßgebliche Dokumentation

Vor wesentlichen Änderungen diese Dokumente lesen:

- `docs/ARCHITECTURE.md` – verbindliche Gesamtarchitektur, Sicherheitsmodell, KV-Datenmodell und Deployment-Regeln
- `docs/DOMAIN_RULES.md` – Geschäftsregeln, URL-Formate, Range- und Feature-Modell
- `docs/10-Architecture/35-Contracts/account-api-v1.md` – **Zeiger** auf den Account-API-Vertrag (Login, Session, Muster A/B). Kanonische Datei: `apps/account-app/docs/account-api-v1.md`; dort § 0 Kurzvertrag für den Überblick, § 6.x je Endpunkt. Die Account-D1-Datenbank ist von außen **nicht** zu nutzen.
- `apps/tag-app/docs/Tag-App-Spezifikation.md` – **TAG-Verwaltung** in der TAG-App (Seitenleiste, Meine Tags, TAG-Assistent, TAG-Detail, Tarife, Checkout). Die Startseiten-Spezifikation verweist in Kapitel 12 nur noch dorthin; Preise und Grenzen bleiben in `apps/home-app/docs/Preis-und-Feature-Matrix.md`.
- `docs/10-Architecture/CLOUDFLARE_PWA_COMPONENT.md` – Abgrenzung von Edge Router, PWA, API, D1/R2 und späteren Komponenten
- `docs/40-Implementation/STATUS.md` – aktueller Implementierungsstatus
- `docs/40-Implementation/20-TEST-STRATEGY.md` und `21-TEST-CASES.md` – Teststrategie und Testfälle
- `docs/90-Session-Change-Summaries/DEPLOYMENT_HANDOVER.md` – Ausgangspunkt für die initiale Cloudflare-Bereitstellung

## Refinement-Ideen sind keine Umsetzungsquelle

`docs/00-Refinement/**` ist ein ausdrücklich unverbindlicher Ideenspeicher. Dokumente dort dürfen bei regulären Implementierungs-, Test-, Deployment- und Wiederaufnahmesessions weder automatisch gelesen noch als Anforderung interpretiert werden.

Der Ordner darf nur bei einem ausdrücklich erteilten Refinement-Auftrag gelesen oder fortgeschrieben werden. Eine darin beschriebene Idee darf erst umgesetzt werden, nachdem sie über die verbindliche Architektur, Domain-Regeln, versionierte Contracts, Stories, Tests, Traceability und Status-Gates übernommen wurde. Maßgeblich bleibt bis dahin die aktuelle Architektur- und Vertragsdokumentation außerhalb von `docs/00-Refinement/`.

## Verbindliches Domainmodell

| Umgebung | kurze Scan-URL | sprechende Scan-URL |
| --- | --- | --- |
| Staging | `https://s.qx4.uk/{tagId}` | `https://s.myqr24.com/t/{tagId}` |
| Produktion | `https://qx4.uk/{tagId}` | `https://p.myqr24.com/t/{tagId}` |

Nicht verwenden oder reaktivieren:

```text
qx4u.uk
p.myqr24.net
t.qx4.uk
t.myqr24.com
```

### Host-Sicherheitsregel

Die URL-Allowlist ist in `src/index.ts` explizit und umgebungsbezogen implementiert:

- Staging akzeptiert ausschließlich `s.qx4.uk` und `s.myqr24.com`.
- Production akzeptiert ausschließlich `qx4.uk` und `p.myqr24.com`.
- Unbekannte Hosts, falsche Pfade und Cross-Environment-Hosts werden fail-closed mit `404` abgelehnt.
- Keine Host-Wildcards in der Worker-Logik ergänzen.

## Umgebungen und Cloudflare-Ressourcen

Staging und Production müssen vollständig getrennt sein:

- eigene Worker;
- eigene `TAG_CONFIG`-KV-Namespaces;
- Staging: eigene versionierte `FEISTEL_SECRET_S01`- und `REDIRECT_SIGNING_SECRET_S01`-Secrets (ein `TAG_HMAC_SECRET[_S01]` ist für den linearen 6/8/10-Vertrag nicht erforderlich);
- Production: eigene versionierte Secret-Bindings, deren erste Kennung erst vor dem Production-Gate festgelegt wird.

Secret-Regeln: Secrets sind je Worker und je Environment gebunden; es gibt keine Vererbung zwischen Workern und keinen globalen Secret-Speicher. Je Slot wird ausschließlich der versionierte Name (`*_S01`) gelesen; unversionierte Legacy-Namen werden ignoriert und der Pfad antwortet fail-closed. Eine Umbenennung übernimmt den bestehenden Wert und ist keine Rotation; ein neuer Wert ist immer eine separate Betriebsentscheidung (beim Feistel-Secret entwertet er alle bereits ausgegebenen TAG-IDs). Deployments prüfen Secrets nur lesend, niemals schreibend.

Die Zuordnung erfolgt über `SCAN_ENVIRONMENT` in `wrangler.toml`:

```text
staging     -> myqr24-edge-routing-staging
production  -> myqr24-edge-routing
```

Secrets niemals in Git, `wrangler.toml`, Dokumentation, Testfixtures, Tickets oder Chat-Protokollen speichern.

## Tag- und KV-Regeln

- Unterstützte Tag-ID-Längen: **6, 8 und 10** Base36-Zeichen; Längen müssen gerade sein.
- Alle Tag-Werte, Grenzen und Dekodierungen verwenden `BigInt`; nie JavaScript-`number`.
- Der kanonische Zahlenraum lautet: `I(L) = [36^(L-2), 36^L)` für gerade Längen.
- Öffentliche IDs haben exakt L Zeichen; führende Nullen sind zulässig.
- Die Räume der unterstützten Längen 6, 8 und 10 sind disjunkt.
- Der globale `tag-range-index` muss aufsteigend sortiert und nicht überlappend sein.
- Feature-Priorität:

  ```text
  tag:{decodedValue}
    vor range-rule:{rangeId}
    vor group:{groupId}
  ```

- Ohne gültige aktive Range darf ein Tag niemals aufgelöst werden.
- Jede fehlerhafte oder unvollständige Konfiguration muss fail-closed zu `404` führen.

## Architekturgrenzen

Nicht in den Edge Worker bzw. Routing-KV aufnehmen:

- Owner- und Besucher-Sessions;
- Chat-Nachrichten oder Realtime-Zustand;
- Lost-&-Found-Status;
- Gästebuchinhalte;
- Check-in-, Standort-, Collection-, Campaign- oder Reward-Daten;
- private R2-Objektpfade;
- Berechtigungsentscheidungen oder Verwaltungslogik.

Diese gehören in spätere PWA-/API-Komponenten mit autoritativen Speichern (z. B. D1/PostgreSQL, private R2-Buckets, gegebenenfalls Durable Objects).

### Betriebswelten und Autorität (ADR-003)

Seit 2026-12-11 gilt eine bewusste Zweiteilung:

- **Kundenwelt (Cloudflare):** Konto, TAG-Ausgabe, Inhalte, Freigaben, Claim-Einlösung, Übergabe, Tarife/Entitlements, Lost & Found. Diese Daten liegen in D1/R2 der TAG-Region.
- **Verwaltungswelt (TCP/TCC, Dogado):** Ranges, Vorrats- und Produktionschargen, Claim-PIN-Erzeugung, Lifecycle-Sperren, Routing-Publishing, Audit, Support.

Verbindliche Regeln daraus:

1. **Kein synchroner TCP-Aufruf im Kundenpfad.** Die Edge ist für Kundenfunktionen immer vollständig; TCP wird nur asynchron über die Edge-Outbox informiert.
2. **KV ist Konfiguration, nicht Zustand.** `price-tiers`, `feature-config`, `issuance-blocks` und die Routing-Projektion liegen in KV; Zähler, Entitlements, Owner und Inhalte liegen in D1/R2. KV darf nie als Zähler oder Sperrmechanismus dienen.
3. **Vorratsblöcke statt freier ID-Vergabe.** Die Edge vergibt `tagId`s nur innerhalb eines freigegebenen Blocks (`free-block`, `selfprint-block`, `produced`).
4. **Tarif-Gating passiert in der Anwendung**, nie im Edge-Router: der Router kennt keine Preisstufen.
5. **Personendaten bleiben in der Edge.** Die Verwaltung erhält Pseudonyme (`sub`), Region, Zeitpunkte und Metadaten – keine Inhalte, keine PIN-Werte.

Maßgeblich: [`docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md`](docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md) sowie [`apps/home-app/docs/Plattform-Spezifikation.md`](apps/home-app/docs/Plattform-Spezifikation.md) Kapitel 19 und [`apps/home-app/docs/Preis-und-Feature-Matrix.md`](apps/home-app/docs/Preis-und-Feature-Matrix.md).

Für die Anmeldung über die statische Startseite gilt zusätzlich
[`docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md`](docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md):
**Authorization Code + PKCE**, kein API-Key und kein Secret im Browser.

## Entwicklungsregeln

1. Änderungen an öffentlichen URL-Formaten, Feistel-Parametern, HMAC-Verhalten, Ranges oder Secrets sind sicherheitsrelevant und benötigen Architektur-, Test- und Dokumentationsupdates.
2. Bestehende Tests vor und nach Änderungen ausführen.
3. Neue Regeln oder sicherheitsrelevante Verhaltensweisen durch Vitest-Tests abdecken.
4. Bei Architektur- oder Statusänderungen die passenden Dokumente unter `docs/` aktualisieren.
5. Neue Session-Übergaben im Ordner `docs/90-Session-Change-Summaries/` ablegen.
6. Deployment-Nachweise gehören nach `docs/40-Implementation/evidence/`.
7. Keine produktiven Tags programmieren, bevor Production-Worker, Production-KV, Production-Secrets und Production-Routen verifiziert wurden.

## Qualitätsbefehle

Vor Abschluss relevanter Änderungen ausführen:

```sh
npm test
npx tsc --noEmit
npx wrangler deploy --dry-run --outdir dist --env staging
npx wrangler deploy --dry-run --outdir dist --env production
git diff --check
```

Für reale Deployments zuerst Staging:

```sh
npm run deploy -- --env staging
```

Production erst nach dokumentierter Staging-Abnahme:

```sh
npm run deploy -- --env production
```

## Weiterer Deployment-Stand

Die Initialbereitstellung ist noch offen. Der konkrete Ablauf, die Cloudflare-Routen, die KV-Initialdaten und die Abnahmekriterien stehen in:

```text
docs/90-Session-Change-Summaries/DEPLOYMENT_HANDOVER.md
```
