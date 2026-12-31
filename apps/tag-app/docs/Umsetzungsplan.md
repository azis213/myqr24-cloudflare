# Umsetzungsplan: myQR24 TAG-App – TAG-Verwaltung

**Version:** 1.0
**Stand:** 2026-12-12
**Ziel:** Die TAG-Verwaltung aus
[`Tag-App-Spezifikation.md`](Tag-App-Spezifikation.md) (v1.1) ist auf **Staging**
(`app-staging.myqr24.com`) benutzbar: Seitenleiste, „Meine Tags", TAG-Assistent, TAG-Detail,
Tarife, Checkout (simuliert), Zahlungen, Einstellungen – **ohne** das öffentliche Rendering von
TAG-Inhalten in der Gast-Ansicht.
**Grundlage:** [`Tag-App-Spezifikation.md`](Tag-App-Spezifikation.md),
[`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md) (nur als Abgrenzung),
[`Preis-und-Feature-Matrix.md`](../../home-app/docs/Preis-und-Feature-Matrix.md),
[`Plattform-Spezifikation.md`](../../home-app/docs/Plattform-Spezifikation.md),
[`ADR-003`](../../../docs/10-Architecture/ADR-003-EDGE-FIRST-CUSTOMER-FLOWS.md),
[`ADR-004`](../../../docs/10-Architecture/ADR-004-PKCE-SESSION-ON-STATIC-SITE.md)
**Form:** [`apps/home-app/docs/Umsetzungsplan.md`](../../home-app/docs/Umsetzungsplan.md)

---

## 1. Auftrag und Ergebnis

### 1.0 Umsetzungsstand

Wird laufend hier geführt. **Stand 2026-12-12: T0–T9 umgesetzt und auf Staging deployt**,
343 Tests grün, `tsc -b` sauber, Smoke-Test und ein vollständiger Durchlauf (Login → Anlegen →
Kauf → Simulation) live nachgewiesen.

| Etappe | Inhalt | Status |
| --- | --- | --- |
| **T0** | Vorbereitung: Variablen (`ACCOUNT_API`, `PAYMENT_MODE`, `PAYMENT_WEBHOOK_SECRET`), Fixtures (`mocks/adminFixtures.ts`), Typen (`api/types.ts`) | **erledigt** |
| **T1** | Shell, Seitenleiste, Routen, Sitzung (`session/*`), Auth-Gate, `/auth/start` + `/auth/callback`, `_redirects` | **erledigt** |
| **T2** | Migration 0002 (11 neue Tabellen, `tag_routing`-Neubau), Konto-Session, `requireAccount`/`requireOwner`, Fehlerformat | **erledigt** (auf Staging angewendet: 3 Routing-Zeilen und 35 Access-Sessions erhalten) |
| **T3** | Meine Tags: `GET /api/v1/tags`, Filter als Platzhalter, Gruppen serverseitig, Cursor, Seite mit Suche/Sortierung/Filter/Kacheln | **erledigt** |
| **T4** | Tarife: `GET /api/v1/tariffs` aus KV, Modell (`src/tariff/`), Karten + Matrix, `/tarife` | **erledigt** (KV `TAG_CONFIG` gebunden, live `configVersion 1`) |
| **T5** | TAG-Assistent: 4 Schritte, Entwurf, `POST /api/v1/tags`, `GET /issuance` | **erledigt** |
| **T6** | TAG-Detail: Kopf, Unter-Navigation, Kennzahlen, **Struktur-Panels** je Art | **erledigt** |
| **T7** | Checkout (simuliert): `purchase`, `/payments/simulate`, `/accounts/payments` | **erledigt** |
| **T8** | Einstellungen, Benachrichtigungen, Hilfe, Abmelden | **erledigt** |
| **T9** | Konfigurationsskript, Smoke-Test, Migration, Worker- und Pages-Deploy, Abnahme | **erledigt** |

**Deployment (2026-12-12):**

| Baustein | Ziel | Nachweis |
| --- | --- | --- |
| Worker | `myqr24-tag-app-api-staging` (Version `d68eba20…)` | Bindings: `TAG_CONFIG`, `APP_DB`, `PRIVATE_CONTENT`, `MEDIA_SIGNER`, `ACCOUNT_API`, `PAYMENT_MODE=simulated` |
| D1 | `myqr24-stg-db`, Migration 0002 | 22 Tabellen, `tag_routing` erweitert, Kinder unversehrt |
| KV | `TAG_CONFIG` (`price-tiers`, `feature-config`, `addons`, `configVersion 1`) | `GET /api/v1/tariffs` 200 |
| Pages | `myqr24-staging-test-pwa` (Branch `staging`) | `/tarife` und `/accounts/tags` liefern die Shell |
| Smoke | `npm run smoke:admin` | 6/6 Prüfungen ok (Tarifseite, Tarif-API, 401 auf Tags/Issuance, Shell, öffentliche Ansicht) |
| E2E | temporäres Konto, danach gelöscht | Token 200, Liste 0, Anlegen `active` (+30 Tage), Kauf 1000 ct aus KV, Simulation `succeeded`, Beleg `SIMULATION` |
| Deploy-Skript | `apps/tag-app/scripts/deploy-tag-app.ps1` (`npm run release:staging`) | Vorprüfung → Gates → Worker-DryRun → Migration/KV optional → Worker → Pages → Smoke; zweiter Lauf: Worker `d461908f…`, Pages-Deployment `97d1025d…`, Smoke bestanden |

**Abweichungen zum Plan (bewusst, dokumentiert):**

1. **Kein Feature-Branch** – die Änderungen entstehen auf dem Arbeitsstand.
2. **Drawer ohne `<dialog>`**: Die Seitenleiste ist eine Liste im DOM; auf dem Gerät off-canvas mit `aria-expanded`, `Esc` und Fokusführung. Zwei Navigationslisten (Desktop + Dialog) hätten doppelte Links und IDs erzeugt. AC-TAG-02 wird damit funktional, nicht strukturell erfüllt.
3. **Liste ohne `nextCursor`-Auswertung im UI**: Der Cursor kommt aus der API und ist getestet, „Mehr laden" folgt mit der zweiten Seite.
4. **Gruppen kommen vom Server** (`item.group`): Damit stimmen `counts` und Zeilen auch beim Sonderfall „Limit erreicht" (≥ 80 % Speicher).
5. **Tarif-Modell liegt in `src/tariff/`**, nicht in `packages/tariff-model`: Es gibt heute nur einen Konsumenten; die Extraktion passiert in T4b zusammen mit der Startseite (dann mit Vertragstest über beide Apps).
6. **Tag-ID-Erzeugung vorläufig lokal** (6 Zeichen base36 mit Kollisionsprüfung in D1), weil der Codec-Worker nicht angebunden ist (E-13). Format und Eindeutigkeit stimmen, die Feistel-Kodierung folgt später.
7. **Migration per `d1 execute --file`** statt `migrations apply`: Der interaktive Bestätigungsschritt von `wrangler` ist in dieser Umgebung nicht bedienbar; die Migration ist einmalig und dokumentiert.

**Nachtrag 2026-12-17 (Spezifikation und Umsetzung):** Scanlist `/scanlist` (v1 statt Phase 2),
Gastzugang mit **owner-definierter Sessiondauer**, sofortiger Session-Widerruf bei PIN-Wechsel,
**PIN-Reentry** über eine Scan-Quittung ohne neuen Scan sowie Medienvarianten `small`/`medium` und
der Galerie-Upload mit Gäste-Moderation sind spezifiziert (Tag-App-Spez §3.6, Rendering-Spez §2.6
und §8.4, jeweils Version 1.2) **und umgesetzt**:

| Etappe | Inhalt | Status |
| --- | --- | --- |
| **T10** | Migration **0004** (`session_ttl_seconds`, `pin_version`, `tag_scan_receipts`), Cookie je TAG, `pin_version`-Prüfung, Scan-Quittung, `access/reauth`, `access/revoke`, Owner-Endpunkte `access/pin` | **erledigt** (Tests grün) |
| **T11** | Scanlist `/scanlist` (IndexedDB `myqr24.tags`, Sortierung/Gruppierung), PIN-Reentry in der TAG-Ansicht, Owner-Karte „Gastzugang (PIN)“ (`/accounts/tags/{tagId}/access`) | **erledigt** (Tests grün) |
| **T12** | Migration **0003** (`contributor_*`, `moderation_state`), servergelieferte `actions`, Varianten `small`/`medium` inkl. `?variant=`, Gäste-Upload mit `afterUpload`, Moderation, Galerie-Upload im Client (Canvas-Varianten) | **erledigt** (Tests grün) |
| **T13** | Migration **0005** (`account_tag_scans`: `account_sub`, `scan_url`, `added_at`), API `GET/PUT/DELETE /api/v1/me/tag-scans`, Anmeldung im Header (`returnTo`-Allowlist), Schalter in der Scanlist, Seite `/tags/scans` im Verwaltungsmenü (Account führt, Cache ergänzt, Filter/Sortierung), `/account/scans` als Alt-Redirect – **beides am 2026-12-18 entfernt**, die Sammlung liegt unter `/accounts/collections/scans` | **erledigt** (Tests grün, durch T14 abgelöst) |
| **T14** | Migration **0006** (`account_collection_entries`: `id`, `url` 1…255, `added_at`, `UNIQUE (account_sub, url)`), API `GET/POST /api/v1/me/collections/scans` + `DELETE …/{id}` (keine URL-Prüfung, `reachable` nur für Plattform-TAGs, Limit 500), Gruppe SAMMLUNGEN & SCANS (`Meine Scans`, `+ Scan hinzufügen`), Scanlist nur noch mit „Scans verwalten"-Zeile, Formular ohne Prüfung | **erledigt** (Tests grün) |
| **T15** | Kamera-Scanner `/scanner` (Lazy-Chunk, `BarcodeDetector` + `jsQR`), Startseiten-CTA, Cache v2 (`scans` + `captures`), WLAN-Parser, zwei Opt-ins (Auto-Sammlung, Position), `TAG speichern` mit Login-Rückweg, Scanlist-Abschnitt „Weitere Scans", Positionsanzeige | **erledigt** (Tests grün) |
| **T16** | **Doku:** Spezifikation **1.24** (§2.1 Typen-Registry, §2.1.1 Initialtext, §2.1.2 Starttyp je Weg, §2.1.3 Renderer, §2.2 Begriffe, §7 Detailansicht mit Menü-Matrix, Einstellungen als einziger Schreibort, TAG-Speicher, §12.1 Range-Zähler, §6 ohne Assistent, §8.1.1 Tarif am Konto, AC-TAG-05/06/12–16 + 68…85), Claiming-Spez. §12/§12.1/§12.2, Router-Config + `TAG-RANGE-TYPE-SPEC.md`, Refinement `doc/refinements/tag-detail-konfiguration.md` | **erledigt** (2026-12-29) |
| **T17** | Menü je TAG-Typ: Registry mit Gruppen und Mindestpunkten (`Übersicht`/`Einstellungen`), Kopf ohne Kennzahlen; **Kachel entrümpelt:** kein Hauptbutton, kein Typ-Link, Einstellungen als Zahnrad-Icon; alter Pfad `/type` → `/settings#typ` — **umgesetzt:** `tagMenu.ts` (Registry, Gruppen, `REQUIRED_MENU_KEYS`), `TagTabs` rendert Gruppen und geplante Punkte als `aria-disabled`, Kachel/Zahnrad/Redirect; Tests `tagMenu.test.ts`, `TagLayout.test.tsx` | erledigt |
| **T18** | Einstellungen als **ein** Schreibort: Profilformular (Name, Untertitel), `Speichern`/`Verwerfen`, Verlassen-Dialog, `details`-Merge; **Block „TAG-Typ“** mit fünf Typkarten + `Typ speichern` — **umgesetzt:** `#profil` (`patchTag` mit `displayName`/`subtitle`, `Verwerfen`, Verlassen-Dialog mit drei Wegen), `#typ` wie zuvor; Tests in `TagSettingsPage.test.tsx` | erledigt |
| **T19** | Sofort-Aktionen: `PUT /status` (aktiv/inaktiv), **`PUT /type` mit `reset: true`** (`409 reset_required`), Gast-PIN unter `#zugang`, Tarif-Block, Gefahrenzone — **umgesetzt:** neuer Endpunkt `workers/admin/tag-status.ts` (`409 invalid_transition` für fremde Zustände), `#betrieb`, `#zugang` (PIN-Status + Verweis auf „Zugriff“), `#tarif`, `#gefahrenzone` (`deleteTag`); Tests `app-api-tag-status.test.ts`, `TagSettingsPage.test.tsx` | erledigt |
| **T20** | **Range-Trennung:** Range-Daten (`scripts/tag-ranges/tag-ranges.json`, `kvRangeId` nur Referenz) und Router-Config (`apps/edge-router/config/ranges.json` + `apps/edge-router/scripts/publish-range-index.ps1`); `claimable-tag-range.ps1` entfällt; Verhältnis **1:n** (Router-Range = Rahmen, D1-Ranges = Chargen); **Abgleich** `scripts/tools/check-range-alignment.ps1` (`-Source remote\|file`, `-Strict`) prüft „Charge vollständig in aktiver Router-Range", meldet Router-Ranges ohne Charge und Typ-Abweichungen und schreibt nichts | erledigt |
| **T21** | **Migration 0013** (`tag_ranges.counter`) auf Staging **angewendet** (2026-12-29): Spalte vorhanden, Backfill `claimable` = 3 (`staging-claim-10-main`), `free`/`test` = 0; `tag_type IS NULL` = 0, der Zusatz-Backfill entfällt; `d1_migrations` mit 0001–0013 nachgetragen (`migrations list` = „No migrations to apply"); `deploy-tag-app.ps1 -Migrate` nutzt jetzt `wrangler d1 migrations apply --force` und bricht bei Altbestand ohne Historie ab | erledigt |
| **T22** | **Anlegen:** `POST /api/v1/tags { name?, tagType }` – Typwahl im Dialog (fünf Karten), **Kontingent** `tag-count` (Feature, Fallback `price-tiers`: Free 3/Starter 10/Standard 25/Comfort 50/Premium 100), Ausgabe-Range, Counter atomar, Codec-Encode, Starttyp, `tier` aus dem Konto, `409 tag_limit_reached`/`range_exhausted`; Wizard- und Kachel-UI entfernt — **umgesetzt:** `workers/admin/create.ts` (Typ aus Request mit Range-Fallback, `resolveAccountTagLimit`/`countOwnedTags`, `allocateTagId` mit Kollisions-Loop, `codec_unavailable`), `tag-features.ts` (`TAG_COUNT_FEATURE`), `tariffs.ts` (`tagsPerAccount`), `AddTagPage` mit Typkarten, `price-tiers` korrigiert; Tests `admin-create.test.ts` (13) | erledigt |
| **T23** | **TAG-Speicher:** R2-Summe je TAG-Präfix, `tag_quota_usage.checked_at`, Karte in der Übersicht | offen |
| **T24** | **Übergabe-PIN:** `GET/PUT/DELETE /claim-pin` auf `tag_claim_credentials` — **umgesetzt:** `workers/admin/handover.ts` (nur Owner, nur `status = active`, 8-stellige Zufalls-PIN oder eigene PIN 4…20 Ziffern, `expiresInDays` 1…90 Default 14, `pin_version + 1` bei Rotation, `claim_state = 'claimable'`, Widerruf setzt `revoked`/`NULL`), Routen in `app-api.ts`, Client `createTagClaimPin`/`fetchTagClaimPin`/`revokeTagClaimPin`, Seite „Besitz & Übergabe" (`TagOwnershipPage`), Tests `admin-handover.test.ts` (10) | erledigt |
| **T25** | **TAG-Pakete:** Kauf (3 × 10er, 1 × 50er) bucht `tag-count`-Features (`source='purchase'`, `valid_from`/`valid_until`) über `payment_intents`; Preise in `addons`/`price-tiers`; Kontingent-Anzeige in „Meine Tags" („X von Y genutzt") und im Anlege-Dialog | offen |
| **T26** | **Anlegen-Flow (Refinement 2026-12-30):** kein Anlege-Button auf der Übersicht (nur Menü), drei Wege (`TAG scannen`, `Freies TAG`, `TAG per Kennung` mit Button `TAG-Übernehmen`), Typ kommt aus der Free-Range (keine Typkarten), `GET /api/v1/tags/issuance` für die Range-Info, erschöpfte Ranges werden übersprungen, Offset-Release nur für den eigenen Zähler, Selbstclaim-Schutz, Scan-Aktion „TAG übernehmen" — **umgesetzt:** `TagsView.tsx`, `AddTagPage.tsx`, `ClaimTagForm.tsx`, `claimInput.ts`, `ClaimTagPage.tsx`, `resultActions.ts`, `ScannerPage.tsx`, `workers/admin/create.ts`, `workers/app-api.ts`; Tests angepasst/ergänzt | erledigt |
| **T27** | **QR in der TAG-Übersicht:** Panel „QR & Link" mit Button `QR-Code anzeigen`, Erzeugung im Client (`qrcode`, lazy), Inline-SVG, Download als PNG (1024 px) und SVG, `Link kopieren` — **umgesetzt:** `src/features/qr/matrix.ts` (Geometrie/Draw/Download), `src/features/qr/tagQr.ts` (`createQrMatrix`, einziger `qrcode`-Import), `src/pages/tags/detail/qr/TagQrPanel.tsx`, Einbau in `TagOverview.tsx`, `structure.ts`/`StructurePanel.tsx` ohne `qr`-Platzhalter, Styles in `detail.css`; Tests `matrix.test.ts`, `tagQr.test.ts` (Rückweg über `jsqr`), `TagQrPanel.test.tsx`, `TagOverview.test.tsx` | erledigt |


**Noch offen:** Deployment (Migrationen 0003/0004 und Worker/Pages) und der Abnahme-Durchlauf auf
Staging. Der Produktions-Build (`npm run build`) und alle Unit-/API-Tests laufen lokal grün.



### 1.1 Ergebnis (Definition of Done)

- [ ] Angemeldeter Nutzer landet auf `/accounts/tags` und sieht die Seitenleiste mit den Gruppen
      `Tags verwalten` (`Meine Tags`, `+ TAG hinzufügen`), `Sammlungen & Scans` (`Meine Scans`,
      `+ Scan hinzufügen`), `Abrechnung` (`Tarife`, `Zahlungen`) und `Konto` (`Einstellungen`,
      `Benachrichtigungen`, `Hilfe`); Quelle: `SIDEBAR_GROUPS` in `src/app/Sidebar.tsx`.
- [ ] Ein neu angelegtes TAG erscheint **sofort** unter „Meine Tags“, ist ohne weitere Konfiguration
      scanbar und hat den **Starttyp seiner Range** (Spezifikation §2.1.1, §2.1.2).
- [ ] Neues TAG = **ein** Schritt: ID aus der Ausgabe-Range (`start + counter`, Codec-Encode), Typ und
      Tarif nicht wählbar; beides kann der Nutzer nicht versehentlich ändern (§6.1, §12.1).
- [ ] Die Detailansicht lässt sich vollständig in den **Einstellungen** konfigurieren: Name, Untertitel,
      Typtext, TAG-Typ, Tarif, `aktiv`/`inaktiv`, Gast-PIN, Übergabe-PIN, Gefahrenzone (§7.5).
- [ ] Das Menü zeigt je TAG-Typ die Punkte aus §7.3 – mindestens `Übersicht` und `Einstellungen` –, und
      die Übersicht endet mit dem **TAG-Speicher** aus echter R2-Messung (§7.7).
- [ ] Ohne Sitzung führt jeder Verwaltungspfad über die Anmeldung **und danach zurück** an die
      gewünschte Stelle (`returnTo`, PKCE, `state`).
- [ ] „Meine Tags" zeigt echte TAGs aus D1, gruppiert nach Zustand, mit Suche, Sortierung und
      Filtern (URL-Zustand).
- [ ] Der Assistent legt TAGs an: Free sofort `active`/`dormant`, bezahlt `draft` bis zur Zahlung.
- [ ] Ein **bezahlter** TAG wird über den simulierten Checkout `active`; Erfolg, Ablehnung,
      Abbruch und „offen" sind durchspielbar; `/accounts/payments` zeigt den Beleg mit Kennzeichen
      `SIMULATION`.
- [ ] Das TAG-Detail zeigt Kopf, Kennzahlen, Unter-Navigation und **alle Struktur-Panels** der
      TAG-Art (Galerie, Dokumente, Wartung, Fundmeldungen, Ziel-URL …) – als Gerüst ohne Inhalte,
      klar gekennzeichnet (Kapitel 8).
- [ ] `Tarife` in der TAG-App zeigt dieselben Stufen, Preise und Feature-Texte wie die
      Startseite (eine Datenquelle, Vertragstest).
- [ ] Alle API-Antworten der Verwaltung sind `no-store`; fremde TAGs liefern `404` ohne
      Existenzhinweis.
- [ ] `npm run test --workspace=@myqr24/tag-app` und `npx tsc -b` sind grün; Deploy auf Staging
      mit Smoke-Test erfolgreich.
- [ ] **Nicht** enthalten: die öffentliche TAG-Ansicht (`/tag/{tagId}`) bleibt unverändert.

### 1.2 Nicht Teil dieses Plans

| Nicht enthalten | Warum / wohin |
| --- | --- |
| **Rendering der TAG-Inhalte in der Gast-Ansicht** (`/tag/{tagId}`, Blöcke, Galerie, PIN) | Eigene Etappe nach diesem Plan; heute bereits vorhanden und **unverändert**. Spezifikation: [`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md) |
| Editor/Veröffentlichen von Inhalten (`PUT /content`, Designer) | Bestehender Publish-Vertrag; nur Verlinkung aus dem Detail |
| Cache-TAGs ohne Konto (G1) und Übernahme (G2) | Phase 2 (T8 der Spezifikation) |
| Echter Zahlungsanbieter, Rechnungen, Steuern | `PAYMENT_MODE=simulated`; Anbieter später (D-25) |
| Push-Versand, Benachrichtigungs-Worker | Seite und Schalter werden gebaut, Versand bleibt Aufgabe von `myqr24-notify` |
| Produktiv-Deployment | erst nach Staging-Abnahme |
| Tarif-Umstellung der **Startseite** auf das gemeinsame Modell | Folgeetappe T4b (eigener Plan in `apps/home-app`) |

### 1.3 Zentrale Festlegung: Struktur statt Inhalt

Im TAG-Detail werden die Elemente der TAG-Art **vollständig in ihrer Struktur** dargestellt
(Überschrift, Karten, Raster, Listenspalten, Aktionen, Leerzustände) – aber **ohne** die
Content-Elemente aus `GET /content`. Jedes Struktur-Panel ist sichtbar als Gerüst markiert
(`data-structure="true"`, Badge „Struktur") und wird beim echten Rendering 1:1 durch die
vorhandenen Renderer ersetzt (`StructurePanel` → `TagContentRenderer`). Details: Kapitel 8.

Damit ist die Seite heute schon bedienbar und später ohne Umbau erweiterbar: **eine** Struktur je
TAG-Art, zwei Datenquellen (heute: keine Inhalte, später: `/content?elements=true&items=true`).

---

## 2. Ausgangslage im Repo

| Baustein | Stand heute | Bedeutung für den Plan |
| --- | --- | --- |
| `apps/tag-app` | Vite/React-19-SPA, PWA; `src/App.tsx` mit `/`, `/tests`, `/tag/:tagId`; Kopfzeile mit „Tests" | Shell, Routen und Kopfzeile werden für die Verwaltung ergänzt; `/tag/*` bleibt unverändert |
| `src/rendering/**` | Renderer für Blöcke, RichText, Medien, Theme, Raster (vollständig, getestet) | dient hier **nur** als Struktur-Vorbild und wird nicht eingebunden |
| `workers/app-api.ts` | Hono-API: `access/public`, `verify-pin`, `PUT /content`, `GET /content`, Items, Medien, `get-image-url` | wird um die Verwaltungsendpunkte erweitert (Kapitel 6) |
| `database/main.sql` | `tag_routing`, `tag_content*`, `tag_access_sessions`, `tag_pin_*`, `tag_range_content` | **keine** Besitzer-, Stufen-, Quoten- oder Ausgabetabellen → Migration 0002 (Kapitel 5) |
| `apps/account-app` | `POST /api/v1/token` (PKCE), `GET /api/v1/session`, `POST /api/v1/logout` | liefert die Benutzer-Session; der API-Worker prüft sie serverseitig |
| `apps/home-app` | Preisleiter mit eigenem Renderer; `GET /api/v1/tariffs` fehlt noch | liefert die **führende** Tarif-Konfiguration; T4 teilt das Modell |
| Tests | `vitest`, Komponententests über `react-dom/server` (`renderToStaticMarkup`), API-Tests über `handleAppApiRequest` | **kein** jsdom, **keine** Testing-Library → Tests bleiben serverseitig gerendert |
| Wurzel-Skripte | `dev:app`, `build:app`, `test:app`; Deploy über `npm run deploy:staging --workspace=@myqr24/tag-app` | keine Änderung nötig, ggf. `tariffs:pull` ergänzen |

**Fehlt heute:** Sitzung im Client, Auth-Gate, Seitenleiste, Verwaltungsrouten, API-Endpunkte für
TAGs/Tarife/Zahlungen, Besitz- und Stufenmodell in D1, Tarif-Projektion, Checkout-Anbindung.

---

## 3. Implementierungsentscheidungen vor T1

Diese IDs sind **Umsetzungs**entscheidungen (E-xx) und stehen neben den
Spezifikations-Entscheidungen (D-50…D-67). Sie ändern die Spezifikation nicht.

| ID | Entscheidung | Empfehlung | Auswirkung |
| --- | --- | --- | --- |
| **E-01** | Layout der Verwaltung | **eine Shell** (`AppShell` mit Seitenleiste) für **alle** Routen unter `/accounts` (eine Guard-Route) und `/tarife`; `/tag/*` behält die schlanke öffentliche Kopfzeile | eine App, zwei Rahmen; jede neue `/accounts`-Seite ist automatisch sessiongeschützt; kein Sidebar-Leak in die Scan-Ansicht |
| **E-02** | Sitzungsspeicher | `sessionStorage` je Tab; Token nie in einer URL | passt zu ADR-004 und Verwaltungs-Spez. §3.5 |
| **E-03** | Session-Prüfung im API-Worker | `GET {ACCOUNT_API}/api/v1/session` mit Bearer, Ergebnis **60 s** gepuffert (`caches.default`) | Widerruf wirkt ≤ 60 s, keine Signaturprüfung im Worker |
| **E-04** | Datenzugriff im Client | kleine `fetch`-Hülle (`apiFetch`) + Hooks je Seite, `AbortController`; **keine** State-Bibliothek | kleines Bundle, keine neue Abhängigkeit |
| **E-05** | URL als Zustand | Filter/Sortierung im Query-String (`useSearchParams`) | teilbare Links, Back-Button |
| **E-06** | Tarifdarstellung | `packages/tariff-model` (Modell + CSS) + React-Renderer in der App; Startseite folgt in T4b | eine Preisquelle, zwei Renderer (Spez. §8.3) |
| **E-07** | Detail-Seite | **ein Layout** (`TagLayout`) mit dauerhaftem Kopf und Tab-Leiste für alle TAG-Bereiche; Tabs als Links (`aria-current`), Sticky-Leiste, Struktur-Panels in der Übersicht | Kopf/Tabs bleiben auf allen Bereichen sichtbar; Inhalte folgen ohne Umbau |
| **E-08** | Migration von `tag_routing` | **Tabellenneubau** in Migration 0002 (neue Statuswerte, neue Spalten), Daten kopieren | SQLite kann `CHECK` nicht ändern |
| **E-09** | Teststrategie | `vitest` + `renderToStaticMarkup` + API-Tests; **kein** jsdom | keine neue Testabhängigkeit |
| **E-10** | API-Fehlerformat | `{ error: { code, message, field? } }`, `no-store`; Codes aus Spez. §11 | einheitliche Fehlerbehandlung |
| **E-11** | Direktaufruf von Routen | `_redirects` um `/accounts/tags/*` erweitern; **exakte** 200-Rewrites vermeiden (Pages normalisiert sie auf `/`) | Deep-Links funktionieren beim Neuladen |
| **E-12** | Fixture-Modus | `VITE_TAG_APP_DATA_SOURCE=fixtures` bleibt für lokale Entwicklung | UI ohne laufende API testbar |


---

## 4. Zielarchitektur

### 4.1 Schichten

```text
Browser (app-staging.myqr24.com)
  Pages: myqr24-staging-test-pwa (Branch staging) · SPA-Shell
    ├─ /tag/{tagId}            öffentliche Ansicht (unverändert, ohne Seitenleiste)
    └─ AppShell (Seitenleiste, eine Guard-Route fuer /accounts)
         /accounts/tags, /accounts/tags/new, /accounts/tags/{id},
         /accounts/tags/{id}/{preview,access,content,ownership,settings,dashboard},
         /accounts/collections/scans(/new),
         /tarife, /accounts/payments, /accounts/configurations, /accounts/messages
                    │  fetch (Bearer aus sessionStorage)
                    v
  Worker: myqr24-tag-app-staging (Hono, app-api + app-edge)
         ├─ Verwaltungs-API  /api/v1/tags*, /api/v1/tariffs, /api/v1/payments …
         ├─ Konto-Prüfung    GET {ACCOUNT_API}/api/v1/session (60 s Cache)
         ├─ D1 (APP_DB)      tag_routing, tag_ownership, tag_entitlements, …
         ├─ R2               PRIVATE_CONTENT (bestehend)
         ├─ KV TAG_CONFIG    price-tiers, feature-config, addons, issuance-blocks
         └─ Media-Signer     (bestehend)
                    │
                    v
  Worker: account-staging.myqr24.com  (Login, Token, Session – unverändert)
```

### 4.2 Routen

| Route | Rahmen | Auth | Etappe |
| --- | --- | --- | --- |
| `/` | öffentlich | – | bestehend |
| `/tests` | öffentlich (Fußzeile) | – | bestehend |
| `/tag/{tagId}` | öffentlich | – | bestehend, **unverändert** |
| `/auth/start`, `/auth/callback` | neutral | – | T1 |
| `/accounts/tags` | Shell | Sitzung | T3 |
| `/accounts/tags/new` (`?art=&tier=&step=`) | Shell | Sitzung | T5 |
| `/accounts/tags/{tagId}` | Shell | Sitzung | T6 |
| `/accounts/tags/{tagId}/preview` | Shell | Sitzung | T1 (Route), T6 (Inhalt) |
| `/accounts/tags/{tagId}/access` | Shell | Sitzung | T6 |
| `/accounts/tags/{tagId}/content` | Shell | Sitzung | T6 – **Platzhalter** (Vorschau) |
| `/accounts/tags/{tagId}/ownership` | Shell | Sitzung | T6 – **Platzhalter** (Vorschau) |
| `/accounts/tags/{tagId}/settings` | Shell | Sitzung | T8 – **Platzhalter** (Vorschau) |
| `/accounts/tags/{tagId}/dashboard` | Shell | Sitzung | T6 – **Platzhalter** (Vorschau) |
| `/tarife` | Shell | optional (öffentlich lesbar) | T4 |
| `/accounts/payments` | Shell | Sitzung | T7 |
| `/accounts/configurations` | Shell | Sitzung | T8 |
| `/accounts/messages` | Shell | Sitzung | T8 |
| `/claim`, `/join` | neutral | – | später (Claim/Übergabe) |

**Regeln:** Jede Shell-Route ist Deep-Link-fähig (`_redirects` mit `/accounts/*`), trägt den URL-Zustand
und zeigt bei fehlender Sitzung **keine** Inhalte, sondern die Weiterleitung in die Anmeldung mit
`returnTo`. Die Sitzungsprüfung liegt **einmal** in der `/accounts`-Layout-Route; alte Routen
(`/tags*`, `/zahlungen`, `/einstellungen`, `/benachrichtigungen`) sind entfernt.

### 4.3 Verzeichnisstruktur (neu)

```text
apps/tag-app/src/
  app/
    AppShell.tsx          Seitenleiste + Inhalt + Kopfzeile (Verwaltung)
    Sidebar.tsx           Gruppen MEINE TAGS / ABRECHNUNG / KONTO, Drawer auf dem Gerät
    RequireSession.tsx    Auth-Gate (leitet nach /auth/start?returnTo=…)
    AuthCallbackPage.tsx  PKCE-Tausch, state-Prüfung, Rücksprung
  session/
    session.ts            Token lesen/schreiben/löschen, Ablauf
    pkce.ts               verifier/state/returnTo, S256
    useSession.ts         Hook: Status, sub, logout
    accountApi.ts         GET /api/v1/session, POST /api/v1/token, POST /api/v1/logout
  api/
    client.ts             apiFetch (Bearer, no-store, Fehler-Mapping)
    tags.ts               list/get/create/patch/remove/dashboard
    tariffs.ts            getTariffs(art?)
    payments.ts           purchase/list
  pages/
    tags/TagsPage.tsx  TagsFilters.tsx  TagCard.tsx  groupTags.ts
    tags/new/NewTagWizard.tsx  steps/{ArtStep,DetailsStep,TariffStep,ReviewStep}.tsx  draft.ts  artFields.ts
    tags/detail/TagLayout.tsx  TagHeader.tsx  TagTabs.tsx  TagOverview.tsx
    tags/detail/structure/{structure.ts,StructurePanel.tsx,panels/*}
    tariffs/TariffsPage.tsx
    payments/PaymentsPage.tsx
    settings/SettingsPage.tsx  notifications/NotificationsPage.tsx
  ui/                     Button, Card, Chip, Field, Dialog, EmptyState, Skeleton, Toast
  styles/
    shell.css             Seitenleiste, Shell, Drawer
    admin.css             Karten, Kacheln, Assistent, Detail-Raster
```

`src/App.tsx` wird zur Routen-Tabelle: öffentliche Routen wie heute, Verwaltungsrouten unter
`<AppShell>`; `src/rendering/**` bleibt unangetastet.


---

## 5. Datenmodell (Migration 0002)

### 5.1 `tag_routing` neu aufbauen

`tag_routing` kennt heute nur `active|suspended|deactivated|expired` und keine Fachfelder.
Migration 0002 legt die Tabelle neu an, kopiert die Daten und tauscht sie aus (SQLite kann `CHECK`
nicht ändern):

| Spalte | Typ | Zweck |
| --- | --- | --- |
| `tag_id` | TEXT PK | wie heute |
| `status` | TEXT | **neu:** `draft`, `active`, `dormant`, `limited`, `expired`, `deletion_pending`, `suspended` |
| `art` | TEXT | TAG-Art (`dynamic-link`, `lost-found`, `content-vault`, `event`) |
| `region` | TEXT | `eu` / `world` (aus dem Konto, unveränderlich) |
| `display_name`, `subtitle` | TEXT | Anzeige |
| `owner_sub` | TEXT | `account_sub` des Besitzers (redundant zu `tag_ownership`, für Listen) |
| `tier` | TEXT | aktuelle Stufe (`free` … `all`) |
| `protection_mode`, `target_type`, `external_url`, `access_version`, `content_revision`, `schema_version` | wie heute | Scan-Pfad bleibt unverändert |
| `created_at`, `updated_at` | TEXT | Listen und Sortierung |

**Wichtig:** Die bestehenden Spalten und Werte bleiben erhalten (`content_revision`,
`access_version`, `protection_mode`), damit `/tag/{tagId}` und der Publish unverändert
funktionieren. Ein Test vergleicht alte und neue Zeilen nach der Migration.

### 5.2 Neue Tabellen

| Tabelle | Zweck | Wichtigste Spalten |
| --- | --- | --- |
| `tag_ownership` | Besitz und Verlauf | `tag_id`, `account_sub`, `source` (`created`/`claim`/`transfer`), `granted_at`, `revoked_at` |
| `tag_entitlements` | Stufe und Laufzeit | `tag_id`, `tier`, `source`, `config_version`, `valid_from`, `valid_until`, `status` |
| `tag_quota_usage` | Quoten je Feature | `tag_id`, `feature`, `used`, `limit_value`, `bytes`, `updated_at` |
| `tag_stats` | Kennzahlen der Übersicht | `tag_id`, `media_count`, `item_count`, `open_reports`, `participants`, `days_to_event`, `updated_at` |
| `tag_addons` | Erweiterungen | `tag_id`, `addon_id`, `active_until`, `created_at` |
| `tag_test_slots` | der eine aktive Free-Test | `account_sub` PK, `tag_id`, `granted_at` |
| `tag_issuance` | Ausgabeprotokoll | `tag_id`, `block_id`, `source`, `issued_at` |
| `tag_issuance_counter` | Zähler je Block | `block_id` PK, `consumed`, `updated_at` |
| `payment_intents` | Beleg des Kaufs | identische Struktur wie im Umsetzungsplan der Startseite (§12.3) |
| `payment_events` | idempotente Ereignisse | `event_id` PK, `intent_id`, `type`, `signature_valid`, `payload` |

**Regeln:** Jede Tabelle mit `tag_id` referenziert `tag_routing(tag_id)` mit `ON DELETE CASCADE`.
Zustand (Stufe, Quote, Slot, Beleg) lebt **nur** in D1; KV bleibt Konfiguration.

### 5.3 KV `TAG_CONFIG`

| Dokument | Inhalt | Verwendung |
| --- | --- | --- |
| `price-tiers` | sechs Stufen mit Preis, Laufzeit, `tagsPerAccount`, `recommended` | `/api/v1/tariffs`, Assistent, Kauf |
| `feature-config` | `free`-Regeln, Features je TAG-Art, Laufzeiten, Grenzen | Assistent, Dashboard, Löschroutine |
| `addons` | `+10 GB`, `+36 Monate`, `Event-Boost` | Tarifseite, Kauf |
| `issuance-blocks` | Vorratsblöcke je Region und Art | `POST /api/v1/tags` |

Fehlt oder bricht ein Dokument: `503 config_invalid` – **keine** Default-Preise (Matrix 5.5). Der
Deploy-Smoke (T9) prüft `/api/v1/tariffs` einmalig.


---

## 6. API-Verträge (neu und geändert)

Bestehend und unverändert: `access/public`, `verify-pin`, `PUT /content`, `GET /content`,
`/content/document`, `/content/template`, Items, Medien, `get-image-url`.

| Methode + Pfad | Zweck | Auth | Etappe |
| --- | --- | --- | --- |
| `GET /api/v1/tags` | eigene TAGs, `?q=&sort=&status=&art=&region=&free=&cursor=&limit=` → `{items, counts, nextCursor}` | Benutzer | T3 |
| `POST /api/v1/tags` | TAG anlegen `{art, name, subtitle?, details{}, ownerPin?}` | Benutzer | T5 |
| `GET /api/v1/tags/issuance` | Verfügbarkeit (Art, Block, Test-Slot, Kontingent) | Benutzer | T5 |
| `GET /api/v1/tags/{tagId}` | Kopf und Eckdaten | Benutzer (Eigentum) | T6 |
| `PATCH /api/v1/tags/{tagId}` | Name, Untertitel, Art-Felder | Benutzer (Eigentum) | T6 |
| `GET /api/v1/tags/{tagId}/dashboard` | Kennzahlen (heute Nullen und Struktur) | Benutzer (Eigentum) | T6 |
| `DELETE /api/v1/tags/{tagId}` | nur `draft` sofort, sonst `409 tag_not_deletable` | Benutzer (Eigentum) | T6 |
| `GET /api/v1/tariffs` | Tarifprojektion aus KV, `?art=` | öffentlich, cachebar | T4 |
| `POST /api/v1/tags/{tagId}/purchase` | Intent anlegen, `redirectUrl` | Benutzer (Eigentum) | T7 |
| `POST /internal/payments/events` | Fulfillment (HMAC-signiert, idempotent) | Service-Key | T7 |
| `GET /api/v1/payments` | Belege mit Kennzeichen `SIMULATION` | Benutzer | T7 |
| `POST /api/v1/logout` | Session beenden (Proxy zur account-app) | Benutzer | T8 |
| `GET /api/v1/tags/{tagId}/content` (geändert) | **zusätzlich** `viewAs=owner` mit Benutzer-Session | Benutzer (Eigentum) | Rendering-Etappe (später) |

**Gemeinsame Regeln**

1. Auth: `Authorization: Bearer <Benutzer-Session>`; der Worker prüft über
   `GET {ACCOUNT_API}/api/v1/session` (E-03) und ermittelt `sub`.
2. Eigentum: `tag_ownership.account_sub = sub`; fremd → `404` ohne Body.
3. Antworten: `cache-control: no-store`, `x-content-type-options: nosniff`; ETag nur bei
   `/api/v1/tariffs`.
4. Fehler: `{ error: { code, message, field? } }` mit den Codes aus Spez. §11.
5. `POST /api/v1/tags` prüft, was der Client nicht entscheiden darf: Region aus dem Konto,
   `minTier` der Art, Test-Slot, Kontingent, Vorratsblock.

### 6.1 Neue Module im Worker

| Datei | Aufgabe |
| --- | --- |
| `workers/account-session.ts` | Bearer lesen, `GET {ACCOUNT_API}/api/v1/session`, 60-s-Cache, `sub` und `region` liefern |
| `workers/admin/tags.ts` | Liste, Anlegen (inklusive Ausgabekette), Lesen, Ändern, Löschen |
| `workers/admin/dashboard.ts` | Kennzahlen aus `tag_stats`/`tag_quota_usage` (heute Nullen und Struktur) |
| `workers/admin/tariffs.ts` | Projektion aus KV (`price-tiers`, `feature-config`, `addons`) |
| `workers/admin/payments.ts` | Intent, Fulfillment, Belege, Simulator |
| `workers/admin/quota.ts` | wirksame Grenzen (Stufe + Add-ons), `test_slot_busy`, `quota_exceeded` |

### 6.2 Bindings und Variablen

| Name | Typ | Zweck |
| --- | --- | --- |
| `APP_DB` | D1 | Zustand (bestehend) |
| `PRIVATE_CONTENT` | R2 | Inhalte (bestehend, in diesem Plan nur gelesen) |
| `TAG_CONFIG` | KV | Konfiguration (neu gebunden, falls noch nicht vorhanden) |
| `ACCOUNT_API` | `string` (Var) | Basis-URL der account-app, z. B. `https://account-staging.myqr24.com` |
| `PAYMENT_MODE` | Var | `simulated` (Staging) / `manual` (Produktion) |
| `PAYMENT_WEBHOOK_SECRET` | Secret | HMAC für `/internal/payments/events` |
| `APP_MEDIA_SIGNER_KEY_S01`, `APP_BOOTSTRAP_SECRET_S01`, `APP_PIN_PEPPER_S01` | Secrets | bestehend, unverändert |


---

## 7. Arbeitspakete

Reihenfolge: **T0 → T1 → T2 → T3 → T4 ∥ T5 → T6 → T7 → T8 → T9**.
T5 braucht T3 (Liste als Ziel nach dem Anlegen) und T2 (API). T6 braucht T5 (es muss TAGs geben).

### T0 – Vorbereitung (0,5 Tag)

| Aufgabe | Details |
| --- | --- |
| Branch und Arbeitsweise | Feature-Branch, kleine Commits je Arbeitspaket, `npx tsc -b` vor jedem Commit |
| Skripte | `dev:app`, `build:app`, `test:app` prüfen; in der Wurzel `tariffs:pull` ergänzen (holt `/api/v1/tariffs`) |
| Umgebung | `.dev.vars` um `ACCOUNT_API`, `PAYMENT_MODE=simulated`, `PAYMENT_WEBHOOK_SECRET` ergänzen; `.dev.vars.example` nachziehen |
| Fixtures | `src/mocks/adminFixtures.ts` (TAG-Liste, Tarife, Dashboard-Nullen) für den Fixture-Modus |
| Testgerüst | `test/admin-api.test.ts` (leer, mit Harness für `handleAppApiRequest` + D1-Miniflare) |

**Exit:** `npm run test --workspace=@myqr24/tag-app` läuft unverändert grün, neue Variablen
dokumentiert.

### T1 – Shell, Seitenleiste, Routen, Sitzung (3 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Session-Modul | `session/{session,pkce,useSession,accountApi}.ts` | `sessionStorage`, Ablauf, `state` + Verifier, `returnTo`-Allowlist (`/accounts/tags`, `/tarife`, `/accounts/payments`, `/accounts/configurations`, `/accounts/messages`) |
| Anmelde-Handoff | `app/AuthCallbackPage.tsx`, Routen `/auth/start`, `/auth/callback` | `POST /api/v1/token` ohne API-Key, `state` prüfen, Token speichern, zurück auf `returnTo` |
| Auth-Gate | `app/RequireSession.tsx` | ohne Sitzung `302`-äquivalent auf `/auth/start?returnTo=<pfad inkl. Query>`; während der Prüfung Skelett |
| Shell | `app/AppShell.tsx`, `app/Sidebar.tsx`, `styles/shell.css` | feste Seitenleiste ≥ 1024 px, Drawer (`<dialog>`) darunter; Gruppen `MEINE TAGS`, `ABRECHNUNG`, `KONTO`, Fußzeile mit Konto; `aria-current` |
| Routen | `src/App.tsx` | öffentliche Routen unverändert; Verwaltungsrouten unter `<AppShell>`; `*`-Fallback bleibt |
| Deep-Links | `public/_redirects` | `/accounts/tags/* /index.html 200` ergänzen (E-11); **keine** exakten Rewrites |
| Fußzeile | `src/App.tsx` | „Tests" wandert in die Fußzeile (bleibt erreichbar) |
| Tests | `test/session.test.ts`, `app/Sidebar.test.tsx` | `returnTo`-Allowlist, State-Mismatch, aktive Markierung, Drawer-Markup |

**Exit:** `/accounts/tags` ohne Sitzung leitet in die Anmeldung und kehrt zurück; mit Sitzung erscheint die
Shell mit leerer Seite. `/tag/{tagId}` sieht unverändert aus.

### T2 – API-Fundament (4 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Migration 0002 | `database/main.sql`, `database/migrations/0002_admin_*.sql` | `tag_routing` neu (5.1), neue Tabellen (5.2), Indizes (`owner_sub`, `status`, `account_sub`) |
| Schema-Test | `test/admin-schema.test.mjs` | Constraints (Statuswerte, Cascade), Migration alter Daten, keine Fremdschlüsselbrüche |
| Konto-Session | `workers/account-session.ts` | `Authorization` prüfen, `GET {ACCOUNT_API}/api/v1/session`, 60-s-Cache, `sub`/`region`, `401` → `unauthenticated` |
| Credential-Auflösung | `workers/admin/auth.ts` | `requireOwner(tagId)` → `tag_ownership`-Prüfung, `404` bei fremd |
| Fehlerformat | `workers/admin/http.ts` | `json`/`fail` wie bestehend, Codes aus Spez. §11, `no-store` |
| Tests | `test/admin-auth.test.ts` | fremdes TAG `404`, fehlende Session `401`, Cache wirkt (zwei Aufrufe = ein Upstream) |

**Exit:** Migration ist auf einer Kopie der Staging-DB durchgelaufen; `requireOwner` ist getestet;
bestehende API-Tests (`app-api.test.ts` u. a.) bleiben grün.

### T3 – Meine Tags (2 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Endpunkt | `workers/admin/tags.ts` (`list`) | Filter serverseitig, `counts` je Gruppe, Cursor 20 |
| Client | `api/tags.ts`, `pages/tags/*` | `apiFetch`, AbortController, Skeletons, Fehler mit „Erneut versuchen" |
| Gruppen | `pages/tags/groupTags.ts` | `LIMIT ERREICHT`, `FREE-TEST`, `AKTIV`, `ENTWURF`, `ABGELAUFEN`, `GESPERRT`; auf-/zuklappbar (`localStorage`) |
| Filter/Sortierung | `TagsFilters.tsx` | Suche 300 ms entprellt, Sortierung, Filter als Chips, URL-Zustand |
| Kachel | `TagCard.tsx` | Bildstreifen oder Art-Icon, Titel + Art-Chip, Meta, Status, Speicherbalken, Aktionen `QR`, `Einstellungen`, `Öffnen` |
| Zustände | `TagsPage.tsx` | leer (4 Art-Karten + „Ersten TAG anlegen"), Fehler, gesperrt, `draft` mit „Zahlung abschließen" |
| Tests | `pages/tags/*.test.tsx`, `test/admin-tags-list.test.ts` | Gruppenzählung, Filterkombination, „kein Treffer", fremde TAGs unsichtbar |

**Exit:** AC-TAG-07…AC-TAG-11 sind auf Staging prüfbar.

### T4 – Tarife (3 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Paket | `packages/tariff-model/{package.json,src/model.ts,styles/tariff.css,test/model.test.mjs}` | Typen, `parseTariffs`, `formatPrice`, `applicableTiers`, `diffPrice`, `matrixRows`; Wurzel-`workspaces` um `packages/*` erweitern |
| Endpunkt | `workers/admin/tariffs.ts` | KV-Projektion, `cache-control: public, max-age=300`, `503 config_invalid` |
| Client | `api/tariffs.ts`, `pages/tariffs/TariffsPage.tsx` | Karten mit Auswahl, Matrix aufklappbar, `recommended`/`all inclusive` aus der Konfiguration |
| Kauf-Einstieg | `TariffsPage.tsx` | `Nimm <Stufe>` → `/accounts/tags/new?tier=<tier>`; nicht angemeldet → Anmeldung mit `returnTo` |
| Vertragstest | `test/tariffs-contract.test.ts` | Stufen, Preise, Laufzeiten, Feature-Texte identisch zu einem Fixture-Modell |
| T4b (Folgeplan) | – | Startseite auf dasselbe Modell umstellen (eigener Plan in `apps/home-app`) |

**Exit:** AC-TAG-24, AC-TAG-26, AC-TAG-28, AC-TAG-29 sind erfüllt.


### T5 – TAG-Assistent (4 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Gerüst | `pages/tags/new/NewTagWizard.tsx` | Schrittleiste (`Typ → Details → Tarif → Prüfen`), `?art=&tier=&step=`, `Weiter`/`Zurück`/`Abbrechen` |
| Schritt 1 | `steps/ArtStep.tsx`, `artFields.ts` | vier Art-Karten mit Bildfläche, Titel, Untertitel, Preishinweis aus `/tariffs`; Radiogruppe mit `aria-checked` |
| Schritt 2 | `steps/DetailsStep.tsx` | gemeinsame Felder + Art-Felder aus Spez. §6.3 (Datum, Ziel-URL, Rückgabehinweis, Kontaktweg …), Feldfehler mit `aria-describedby` |
| Schritt 3 | `steps/TariffStep.tsx` | Karten `>= minTier` + Free, `Als Entwurf anlegen` bei belegtem Slot, „Alle Funktionen vergleichen" |
| Schritt 4 | `steps/ReviewStep.tsx` | `<dl>`-Zusammenfassung (Art, Name, Felder, Tarif, Region, Laufzeit, Danach-Regel, Link-Vorschau, PIN) |
| Entwurf | `draft.ts` | `localStorage` 7 Tage, „Entwurf fortsetzen"/„verwerfen" |
| Anlegen | `api/tags.ts` (`create`) | `POST /api/v1/tags`; Free → `active`/`dormant`, bezahlt → `draft` + `purchase` (T7) |
| Ergebnis | `pages/tags/new/ResultPanel.tsx` | `tagId`, QR-Platzhalter (Download folgt mit Rendering-Etappe), `Öffnen`/`Bezahlen`/`Später` |
| Tests | `test/admin-tags-create.test.ts`, `steps/*.test.tsx` | Pflichtfelder je Art, `tier_too_low`, `test_slot_busy`, `issuance_unavailable`, Entwurf, kein Preis im Request (AC-TAG-30) |

**Exit:** AC-TAG-12…AC-TAG-19 sind erfüllt; ein Free-TAG und ein bezahltes `draft` entstehen.

### T6 – TAG-Detail: Struktur ohne Inhalte (3 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Kopf | `detail/DetailHeader.tsx` | Brotkrumen, Eyebrow (`Art · erstellt am`), `h1`, `tagId` + Kopieren, Chips (Status, Region, Stufe), Laufzeit, Aktionen (`Vorschau`, `QR`, `Übergeben`, `Einstellungen`), Hinweisbalken |
| Navigation | `detail/DetailNav.tsx` | `Übersicht`, `Inhalte`, `Zugriff`, `Freigaben`, `Besitz`, `Einstellungen`; nicht zutreffende Punkte ausgeblendet |
| Kennzahlen | `detail/Metrics.tsx`, `api/tags.ts` (`dashboard`) | eine Anfrage; heute Nullen, Karten blenden sich aus, wenn kein Wert |
| **Struktur-Panels** | `detail/structure/structure.ts`, `StructurePanel.tsx`, `panels/*` | je TAG-Art die Elemente aus Kapitel 8; alle mit `data-structure="true"` und Badge „Struktur" |
| Aktionen | `DetailHeader.tsx` | `Vorschau` → `/accounts/tags/{tagId}/preview` (Besitzer-Weg, Rendering-Spez. §2.2); `QR` lädt das SVG aus der Scan-Domain |
| Ändern/Löschen | `settings`-Tab, `api/tags.ts` | `PATCH` Name/Untertitel/Art-Felder; `DELETE` nur `draft` |
| Tests | `detail/*.test.tsx` | Kopf-Chips, ausgeblendete Navigationspunkte, alle Panels je Art vorhanden, **keine** Inhalts-Requests |

**Exit:** AC-TAG-20…AC-TAG-23, AC-TAG-32 sind erfüllt; die Seite stellt **keine** Anfrage an
`/content`.

### T7 – Checkout (simuliert) und Zahlungen (3 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Kauf | `workers/admin/payments.ts`, `api/payments.ts` | `POST /purchase` mit `{product, tier}` – **kein** Preis vom Client; `amount_cents` und `config_version` aus KV |
| Simulator | `workers/admin/payments.ts` (`/staging/checkout`, `/internal/payments/events`) | Fälle `succeeded`, `declined`, `pending`, `canceled`, `refunded`; HMAC, `event_id` idempotent |
| Fulfillment | `workers/admin/payments.ts` | `tag_entitlements` schreiben, `tag_routing.status` → `active`, `tag_test_slots` freigeben, Beleg |
| UI | `pages/tags/new/ResultPanel.tsx`, `pages/payments/PaymentsPage.tsx` | `Zahlung abschließen`, Zustände `draft`/`pending`/`declined`, Belegliste mit `SIMULATION` |
| Absicherung | `workers/admin/payments.ts` | Simulator-Routen nur bei `PAYMENT_MODE=simulated`, sonst `404`; `503 payment_mode_invalid` in Produktion |
| Tests | `test/admin-payments.test.ts` | Erfolg, Ablehnung, Abbruch, Doppel-Event (`already_applied`), fremdes TAG `404`, Modalität `manual` ohne Simulator-Link |

**Exit:** Ein bezahlter TAG wird live; AC-TAG-30…AC-TAG-32 sind erfüllt.

### T8 – Einstellungen, Benachrichtigungen, Hilfe (2 Tage)

| Aufgabe | Dateien | Details |
| --- | --- | --- |
| Einstellungen | `pages/settings/SettingsPage.tsx` | Konto (E-Mail aus der Session), Region (nur Anzeige), Geräte, „Abmelden überall" |
| Benachrichtigungen | `pages/notifications/NotificationsPage.tsx` | Kanäle je Ereignistyp (nur Anzeige, Speicherung folgt), `Push aktivieren` (Berechtigung, ohne Versand), Verlauf leer |
| Hilfe | Sidebar-Link | extern auf `https://www.myqr24.com/de/hilfe` (neuer Tab, `rel="noreferrer"`) |
| Abmelden | `session/useSession.ts`, `api/…` | Token löschen + `POST /api/v1/logout` an die account-app |

**Exit:** AC-TAG-01/02 (Seitenleiste inkl. Fußzeile), Sitzungsende funktioniert.

### T9 – Abnahme, Doku, Deploy (2 Tage)

| Aufgabe | Details |
| --- | --- |
| Tests | `npm run test --workspace=@myqr24/tag-app`, `npx tsc -b`, `git diff --check` |
| Deploy | `pwsh -NoProfile -File apps/tag-app/scripts/deploy-tag-app.ps1 -Target staging` (oder `npm run release:staging`); der Skriptweg prueft Gates, validiert die Bindings mit `--dry-run`, prueft die Migration und deployt Worker + Pages. Alternativ einzeln: Worker `wrangler deploy --config wrangler.app-api.toml --env staging`, SPA `npm run deploy:staging` |
| Smoke | Skript `scripts/smoke-admin.mjs`: `/accounts/tags` ohne Sitzung → Anmelde-Redirect, `/tarife` 200, `/api/v1/tariffs` 200 mit `configVersion`, `/api/v1/tags` ohne Token `401`, fremdes TAG `404`, `/tag/{tagId}` unverändert 200; das Deploy-Skript wiederholt den Lauf bei Bedarf |
| Doku | `docs/40-Implementation/tag-app/STATUS.md` (Arbeitspakete, Evidenz), `apps/tag-app/docs/README.md` (Umsetzungsplan verlinken), Spezifikation §15 „Ist-Stand" nachziehen |
| Abnahme | manuelle Liste Kapitel 10 |


---

## 8. TAG-Detail: Struktur statt Inhalt

### 8.1 Grundsatz

Die Detailseite zeigt die **Elemente der TAG-Art vollständig als Gerüst**: gleiche Karten, gleiche
Raster, gleiche Listenzeilen, gleiche Aktionen und Leerzustände wie später mit Inhalt – nur **ohne
Content-Elemente**. Es gibt **keine** Beispielbilder, keine Lorem-Ipsum-Texte und **keinen**
Aufruf von `GET /content`.

| Regel | Festlegung |
| --- | --- |
| Datenquelle | nur `GET /api/v1/tags/{tagId}` und `GET /api/v1/tags/{tagId}/dashboard` |
| Panels | aus `structure.ts` je TAG-Art (statisch, kein Netzaufruf) |
| Kennzeichnung | jedes Panel `data-structure="true"`, Badge „Struktur" im Panel-Kopf |
| Platzhalter | CSS-Flächen (`.structure-slot`), **keine** `<img>`-Elemente ohne Quelle |
| Bedienbarkeit | alle Aktionen, die es jetzt schon gibt (Vorschau, QR, Einstellungen, Checkliste), funktionieren |
| Zugänglichkeit | Platzhalter `aria-hidden="true"`; ein Satz für Screenreader: „Struktur, Inhalte folgen" |
| Später | Panel wird durch den passenden Renderer ersetzt (8.8), Struktur bleibt als Fallback, solange keine Inhalte existieren |

### 8.2 Datenstruktur je TAG-Art

```ts
// pages/tags/detail/structure/structure.ts
type StructureKind =
  | "hero" | "text" | "metrics" | "window" | "gallery" | "documents"
  | "maintenance" | "notice" | "finder-form" | "contact" | "reports"
  | "finder-preview" | "target" | "preview" | "qr" | "validity"
  | "checklist" | "activity" | "participants" | "storage";

interface StructurePanel {
  key: string;                // stabil, für Tests und data-Attribute
  kind: StructureKind;
  title: string;
  slots?: number;             // Platzhalter (Bilder, Dokumente, Zeilen)
  laterElementType?: string;  // Designer-Elementtyp, der später hier rendert
  hint?: string;              // ein Satz unter dem Titel
}

export const STRUCTURES: Record<TagArt, StructurePanel[]> = { … }
```

### 8.3 Struktur `event` (Veranstaltung)

| # | Panel | Inhalt jetzt | Später |
| --- | --- | --- | --- |
| 1 | `hero` | Bildfläche 16:9, Titel, Untertitel-Zeile leer | `hero`-Element mit Bild |
| 2 | `metrics` | 4 Kennzahlen: Fotos / Videos / Tage online / Plätze (Werte 0 bzw. „–") | Zahlen aus `dashboard` |
| 3 | `window` | zwei Zeilen `Ablauf vor dem Fest` / `Galerie nach dem Fest`, Status „geplant" | Zeitfenster aus dem Event-Datum |
| 4 | `gallery` | 6 Platzhalterkacheln im Raster, „Fotos erscheinen hier" | `gallery` + Items (`image`) |
| 5 | `documents` | 3 Dokumentzeilen (Art-Label, Titel-Platzhalter, „Öffnen") | `documents` + Items (`document`) |
| 6 | `checklist` | 4 Punkte „Vor dem Tag" mit Häkchen (lokal, `localStorage`) | unverändert echt |
| 7 | `activity` | Achse Stunde/Tag, Balken leer, „Noch keine Beiträge" | Verlauf aus `tag_stats` |
| 8 | `participants` | 10 Punkte, alle leer, „0 von 0 haben geteilt" | Teilnahme aus `tag_stats` |
| 9 | `storage` | Balken `0 MB von 5 GB` (Grenze aus der Stufe) | `tag_quota_usage` |

### 8.4 Struktur `content-vault`

| # | Panel | Inhalt jetzt | Später |
| --- | --- | --- | --- |
| 1 | `hero` | Bildfläche + Titel | `hero` |
| 2 | `text` | zwei Textzeilen-Platzhalter | `text` (RichText) |
| 3 | `gallery` | 6 Platzhalter | `gallery` |
| 4 | `documents` | 3 Dokumentzeilen | `documents` |
| 5 | `maintenance` | 3 Zeilen: Datum · Ereignis · Notiz (leer), Kopf „Verlauf" | `maintenance-history` |
| 6 | `storage` | Balken `0 MB von 5 GB` | `tag_quota_usage` |

### 8.5 Struktur `lost-found`

| # | Panel | Inhalt jetzt | Später |
| --- | --- | --- | --- |
| 1 | `notice` | Rückgabehinweis-Karte (Text-Platzhalter), `tone=notice` | `finder-notice` |
| 2 | `finder-form` | Karte „Fund melden" mit Hinweis „Meldung läuft über den Dienst", Formular-Platzhalter | `finder-form` |
| 3 | `contact` | Karte „Kontaktweg", Wert „Formular" (nie Daten) | `contact-channel` |
| 4 | `reports` | Liste mit 5 leeren Zeilen: Zeitpunkt · Kurztext · Status | `lost_found_reports` |
| 5 | `finder-preview` | Karte „Was Finder sehen" mit Vorschaufläche | öffentliche Sicht |
| 6 | `storage` | **nur wenn** die Art Medien erlaubt, sonst ausgeblendet | `tag_quota_usage` |

### 8.6 Struktur `dynamic-link`

| # | Panel | Inhalt jetzt | Später |
| --- | --- | --- | --- |
| 1 | `target` | Feld mit Ziel-URL (echter Wert aus `GET /tags/{id}`), `Ändern` aktiv, „zuletzt geändert" | `external-link`/Redirect-Ziel |
| 2 | `validity` | `gültig bis …`, Restlaufzeit, `Verlängern` | Entitlement |
| 3 | `preview` | Karte mit Zielhost (echt) und „Vorschau öffnen" | öffentliche Sicht |
| 4 | `qr` | QR-Fläche mit `QR herunterladen` (Scan-Domain) | unverändert echt |

`storage` entfällt bei dieser Art (kein R2-Inhalt), `gallery`/`documents` ebenfalls.

### 8.7 Markup-Skizze eines Struktur-Panels

```html
<section class="panel panel--structure" data-structure="true" data-panel="gallery">
  <header class="panel-head">
    <h2>Galerie</h2>
    <span class="chip chip--ghost">Struktur</span>
  </header>
  <p class="panel-hint">Fotos erscheinen hier, sobald Inhalte veröffentlicht sind.</p>
  <div class="structure-grid" aria-hidden="true">
    <span class="structure-slot"></span> × 6
  </div>
  <p class="visually-hidden">Struktur, Inhalte folgen.</p>
</section>
```

### 8.8 Übergang zum echten Rendering

| Struktur-Panel | Ersetzt durch | Datenquelle |
| --- | --- | --- |
| `hero`, `text`, `gallery`, `documents`, `maintenance`, `notice`, `finder-form`, `contact` | bestehende Renderer aus `src/rendering/` | `GET /content?elements=true&items=true&viewAs=owner` |
| `metrics`, `activity`, `participants`, `storage`, `reports` | echte Kennzahlen-Panels | `/dashboard`, `tag_stats`, `tag_quota_usage` |
| `target`, `validity`, `preview`, `qr` | bleiben eigene Panels (kein Renderer) | `GET /tags/{id}` + Scan-Domain |

Der Umbau ist **ein** Austausch: `<StructurePanel panel={p} />` gegen `<TagElementRenderer … />` –
die Seitenstruktur, das Raster und die Navigation bleiben gleich. Damit ist diese Etappe kein
Wegwerf-Aufwand.


---

## 9. Testplan

### 9.1 Stufen

| Stufe | Werkzeug | Umfang |
| --- | --- | --- |
| Unit (Client) | `vitest` + `renderToStaticMarkup` | Komponenten-Markup, Gruppierung, Assistent-Schritte, Struktur-Panels (E-09) |
| Unit (Worker) | `vitest` | Credential-Auflösung, Eigentum, Quoten, Projektion, Fulfillment |
| API | `vitest` + `handleAppApiRequest` | Endpunkte inklusive Fehlerfälle und Header |
| Schema | `vitest` + D1-Miniflare | Migration 0002, Constraints, Cascade |
| E2E (manuell) | Staging-Browser | Sitzung, Assistent, Checkout, Vorschau |
| Smoke (Skript) | Node | `/accounts/tags`-Redirect, `/tarife` 200, `/api/v1/tags` 401, fremdes TAG 404 |

### 9.2 Testfälle (Auszug)

| ID | Fall | Stufe |
| --- | --- | --- |
| `TC-ADM-01` | `/accounts/tags` ohne Sitzung → `/auth/start?returnTo=/tags` | Unit + E2E |
| `TC-ADM-02` | `returnTo` mit fremdem Host wird verworfen | Unit |
| `TC-ADM-03` | `state`-Mismatch beim Callback → keine Sitzung | Unit |
| `TC-ADM-04` | `GET /api/v1/tags` liefert nur eigene TAGs, `counts` korrekt | API |
| `TC-ADM-05` | Suche `q`, Filter `status/art/region/free` kombinierbar, Cursor | API |
| `TC-ADM-06` | `POST /tags` Free mit freiem Slot → `active` | API |
| `TC-ADM-07` | `POST /tags` Free mit belegtem Slot → `dormant` | API |
| `TC-ADM-08` | `POST /tags` bezahlt → `draft`, kein Entitlement | API |
| `TC-ADM-09` | `tier_too_low`, `preset_not_allowed`, `issuance_unavailable` | API |
| `TC-ADM-10` | `region_mismatch` bei fremder Region | API |
| `TC-ADM-11` | `DELETE` auf `active` → `409 tag_not_deletable` | API |
| `TC-ADM-12` | fremdes TAG (jeder Endpunkt) → `404` ohne Body | API |
| `TC-ADM-13` | `GET /api/v1/tariffs` ohne KV-Dokument → `503 config_invalid` | API |
| `TC-ADM-14` | Tarifkarten zeigen nur Stufen `>= minTier` + Free | Unit |
| `TC-ADM-15` | Struktur `event` enthält genau die 9 Panels aus 8.3 | Unit |
| `TC-ADM-16` | Struktur-Panels lösen **keinen** `/content`-Aufruf aus | Unit (fetch-Stub) |
| `TC-ADM-17` | `storage` fehlt bei `lost-found`/`dynamic-link` ohne Medien | Unit |
| `TC-ADM-18` | Kauf sendet `{product, tier}`, nie einen Preis | Unit + API |
| `TC-ADM-19` | Simulator `declined` → kein Entitlement, TAG unverändert | API |
| `TC-ADM-20` | Doppeltes `payment.succeeded` → `already_applied`, ein Entitlement | API |
| `TC-ADM-21` | `PAYMENT_MODE=manual` → Simulator `404`, Button „Freischaltung anfragen" | API + Unit |
| `TC-ADM-22` | Alle Verwaltungsantworten `no-store` + `nosniff` | API |
| `TC-ADM-23` | Migration 0002 erhält bestehende `tag_routing`-Werte | Schema |
| `TC-ADM-24` | `public/_redirects` enthält `/accounts/tags/*`, keine exakten Rewrites | Unit |

### 9.3 Abdeckung der Akzeptanzkriterien

| Etappe | Kriterien aus der Spezifikation |
| --- | --- |
| T1 | AC-TAG-01, 02, 03, 04, 05 |
| T3 | AC-TAG-07, 08, 09, 10, 11, 37 |
| T4 | AC-TAG-24, 26, 28, 29 |
| T5 | AC-TAG-06, 12, 13, 14, 15, 16, 17, 18, 19, 30 |
| T6 | AC-TAG-20, 21, 22, 23, 32, 38, 39 |
| T7 | AC-TAG-31, 33, 35 |
| T8 | AC-TAG-34, 36 |
| T9 | AC-TAG-25, 27, 29, 37 |

Nicht in diesem Plan: AC-TAG-40 (Cache-TAGs, Phase 2).

---

## 10. Staging-Runbook

### 10.1 Erstdeployment nach T2

Die beiden Skripte (`scripts/seed-config.ps1`, `scripts/smoke-admin.mjs`) entstehen in T0/T9;
bis dahin werden die Schritte von Hand ausgeführt.

```powershell
# 1) Schema anwenden (Kopie vorher sichern)
npx wrangler d1 execute myqr24-stg-db --remote --file apps/tag-app/database/migrations/0002_admin_*.sql
# 2) KV-Dokumente setzen (price-tiers, feature-config, addons, issuance-blocks)
pwsh -NoProfile -File apps/tag-app/scripts/seed-config.ps1 -Target staging
# 3) API + Edge deployen
npx wrangler deploy --config apps/tag-app/wrangler.app-api.toml --env staging
# 4) SPA deployen
npm run deploy:staging --workspace=@myqr24/tag-app
```

### 10.2 Verifikation

```powershell
npx tsx apps/tag-app/scripts/smoke-admin.mjs --base https://app-staging.myqr24.com
```

Erwartet: `/tarife` `200`, `/api/v1/tariffs` `200` mit `configVersion`, `/api/v1/tags` ohne Token
`401`, `/accounts/tags` ohne Sitzung `200` (Shell) mit anschließendem Redirect, `/tag/{tagId}` unverändert.

### 10.3 Reset

```sql
DELETE FROM payment_events; DELETE FROM payment_intents; DELETE FROM tag_test_slots;
DELETE FROM tag_quota_usage; DELETE FROM tag_entitlements; DELETE FROM tag_addons;
DELETE FROM tag_ownership; DELETE FROM tag_issuance; DELETE FROM tag_issuance_counter;
DELETE FROM tag_routing WHERE status IN ('draft','dormant');
```

### 10.4 Rollback

Worker-Version in Cloudflare auf die vorherige zurücksetzen; die Migration ist **additiv**
(Neubau der Tabelle mit denselben Spalten) und bricht den Scan-Pfad nicht. `tag_ownership`,
`tag_entitlements` usw. bleiben ohne Wirkung, solange der alte Worker läuft.


---

## 11. Risiken

| # | Risiko | Wirkung | Gegenmaßnahme |
| --- | --- | --- | --- |
| R1 | Pages normalisiert exakte 200-Rewrites auf `/` (bekannt aus `public/_redirects`) | Deep-Link `/tarife` landet auf `/` | Wildcard-Regeln (`/accounts/tags/*`), Test auf Staging in T1/T9 (E-11) |
| R2 | `tag_routing`-Neubau bricht bestehende Scans/Publish | Staging-Scan defekt | Kopie vor Migration, Vergleichstest `TC-ADM-23`, additive Spalten, Rollback nur Worker |
| R3 | Session-Prüfung je Request erhöht Latenz | langsame Listen | 60-s-Cache (E-03), `Cache-Control` im Upstream beachtet |
| R4 | Zwei Tarif-Renderer driften | unterschiedliche Preise in Startseite und App | `packages/tariff-model` + Vertragstest (`TC-ADM-14`, AC-TAG-26) |
| R5 | Fehlendes KV-Dokument führt zu „keine Preise" | Assistent unbrauchbar | `503 config_invalid`, Deploy-Gate, `seed-config.ps1` dokumentiert |
| R6 | Struktur-Panels wirken wie „leere Seite" | Nutzer denkt, es fehle etwas | Badge „Struktur" + erklärender Satz je Panel (8.7), Checkliste echt |
| R7 | Kein jsdom/Testing-Library | Interaktionen schwer testbar | Markup-Tests + manuelle Abnahme; bei Bedarf später `@testing-library/react` (eigene Entscheidung) |
| R8 | Umfang: T1–T9 ≈ 26 Tage | Verzug | T4/T5 parallelisierbar, T8 verschiebbar, T6 vor T7 lieferbar |

---

## 12. Zeitplan (Arbeitstage)

| Etappe | Tage | Abhängig von | Ergebnis |
| --- | --- | --- | --- |
| T0 | 0,5 | – | Gerüst, Variablen, Fixtures |
| T1 | 3 | T0 | Shell, Sidebar, Sitzung, Routen |
| T2 | 4 | T1 | Migration, Konto-Session, Fehlerformat |
| T3 | 2 | T2 | Meine Tags |
| T4 | 3 | T2 | Tarife (`/tarife`, Modell) |
| T5 | 4 | T2, T3 | Assistent |
| T6 | 3 | T5 | Detail mit Struktur-Panels |
| T7 | 3 | T5, T6 | Checkout, Zahlungen |
| T8 | 2 | T1 | Einstellungen, Benachrichtigungen, Hilfe |
| T9 | 2 | T3–T8 | Abnahme, Doku, Deploy |
| **Summe** | **26,5** | | mit parallelem T4/T5 ≈ **24 Tage** |

---

## 13. Offene Punkte

| # | Punkt | Vorschlag | Klärung bis |
| --- | --- | --- | --- |
| O-1 | Wo liegt `ACCOUNT_API` (Var im Worker oder im Client)? | **Worker-Variable**, der Client spricht nur mit der eigenen Origin | T2 |
| O-2 | Löschen eines `draft` sofort oder mit Bestätigungsdialog? | Dialog mit `tagId`-Eingabe (D-56) | T6 |
| O-3 | QR-Download in der Verwaltung | `scanTagUrl()` + SVG aus dem Edge (bestehend) | T6 |
| O-4 | Checkliste „Vor dem Tag" lokal oder serverseitig? | **lokal** (`localStorage` je TAG), später serverseitig | T6 |
| O-5 | Tarifseite ohne Anmeldung erlaubt? | **ja** (öffentlich), Kauf führt zur Anmeldung | T4 |
| O-6 | Benachrichtigungen speichern? | v1 nur Anzeige, Speicherung mit `myqr24-notify` | T8 |
| O-7 | **Diagnose- und Staging-Reste vor dem Production-Release entfernen** | Build-Stempel, `PerformanceBadge`, `src/build.ts`, `build.test.ts`, `src/performance/*`, `.admin-build`/`.admin-perf`, die Staging-Testseite `src/pages/TestsPage.tsx` inkl. `/tests`-Route und Footer-Link sowie das `myQR24 Staging`-Label entfernen; der Deploy prüft das automatisch (`deploy-tag-app.ps1`: Quellbaum + dist) | **Production** |

---

## 14. Änderungshistorie

| Version | Datum | Änderung |
| --- | --- | --- |
| 1.0 | 2026-12-12 | Erste Fassung: Etappen T0–T9 für die TAG-Verwaltung ohne Gast-Rendering; Shell/Sitzung/Routen, Migration 0002 mit `tag_routing`-Neubau und zehn neuen Tabellen, API-Verträge, Struktur-Panels je TAG-Art (Kapitel 8), Testplan, Staging-Runbook, Risiken, Zeitplan |

---

## Anhang A – Datei-Map (neu und geändert)

| Bereich | Neu | Geändert |
| --- | --- | --- |
| App-Shell | `src/app/**`, `src/session/**`, `src/styles/shell.css`, `src/styles/admin.css` | `src/App.tsx`, `src/styles.css` (Importe, Fußzeile) |
| API-Client | `src/api/{client,tags,tariffs,payments}.ts` | – |
| Seiten | `src/pages/tags/**`, `src/pages/tariffs/**`, `src/pages/payments/**`, `src/pages/settings/**`, `src/pages/notifications/**` | – |
| UI | `src/ui/**` | – |
| Worker | `workers/account-session.ts`, `workers/admin/**` | `workers/app-api.ts` (Routen), `workers/app-api.local.ts` |
| Daten | `database/migrations/0002_admin_*.sql` | `database/main.sql` |
| Konfiguration | `scripts/seed-config.ps1`, `scripts/smoke-admin.mjs` | `wrangler.app-api.toml` (KV, Vars, Secrets), `.dev.vars`, `.dev.vars.example` |
| Tests | `test/admin-*.test.ts`, `test/admin-schema.test.mjs`, `src/**/**.test.tsx` | `test/app-api.test.ts` (unverändert grün) |
| Doku | – | `docs/40-Implementation/tag-app/STATUS.md`, `apps/tag-app/docs/README.md`, Spez. §15 „Ist-Stand" |

## Anhang B – Abdeckung der Spezifikation

| Spezifikations-Kapitel | Etappe |
| --- | --- |
| 3 Zugang (Session, PKCE, Gast-Stufen) | T1 (G0), Phase 2 für G1/G2 |
| 4 Navigation, Routen, Zustände | T1 |
| 5 Meine Tags | T3 |
| 6 TAG erstellen | T5 |
| 7 TAG-Detail (Struktur) | T6 |
| 8 Tarife | T4 |
| 9 Checkout | T7 |
| 10 Laufzeit, Free, Löschung | T2 (Schema), T7 (Status), Cron später |
| 11 API | T2–T7 |
| 12 Datenmodell | T2 |
| 13 Sicherheit | T1, T2 |
| 14 NFA | T9 (Budgets, a11y) |
| 15 Etappen T1–T8 der Spez | hier T0–T9 |
| 16 Akzeptanzkriterien | 9.3 |

## Anhang C – Nicht in diesem Plan

- Rendering der TAG-Inhalte (Gast-Ansicht und Besitzer-Vorschau mit echten Elementen) –
  [`Tag-Rendering-Spezifikation.md`](Tag-Rendering-Spezifikation.md), eigene Etappe.
- Cache-TAGs (G1) und Übernahme (G2), Claim/Übergabe, Freigaben, Gästebuch, Chat.
- Zahlungsanbieter, Rechnungen, Mahnwesen.
- Umstellung der Startseite auf `@myqr24/tariff-model` (T4b, eigener Plan).

