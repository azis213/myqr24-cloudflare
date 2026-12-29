# TAG-Plattform-Verträge

**Status:** `W0 in progress`  
**Verbindlichkeit:** Dieser Ordner enthält versionierte Verträge zwischen Plattformkomponenten. Verträge sind vor einer abhängigen Implementierung zu prüfen, mit Testreferenzen zu versehen und kompatibel weiterzuentwickeln.

## Regeln

1. Jeder Vertrag nennt Owner, Version, Datenklassifikation, Authentisierung, Autorisierung, Fehlerform, Caching, Idempotenz und Testreferenzen.
2. Browser erhalten keine serverseitigen Secrets, Cloudflare-Tokens, Datenbankzugänge oder internen API-Schlüssel.
3. Verträge werden ohne reale Tokens, Secrets, personenbezogene Daten oder vollständige Nachweise dokumentiert.
4. Breaking Changes benötigen eine neue Version und einen Migrations-/Kompatibilitätsplan.
5. Ein dokumentierter Vertrag ersetzt keine W0-Gates, keine Hostingbestätigung und keinen Staging-Nachweis.
6. Statuswerte folgen dieser Leiter: `planned` → `in-progress-local-slice` → `implemented-local` → `implemented-staging` → `implemented-production`. Ein Vertrag wird erst dann höher eingestuft, wenn der Nachweis der jeweiligen Stufe vorliegt.
7. Liegt die Implementierung in einem **eigenständigen Repository**, liegt der kanonische Vertrag dort beim Owner. Der Eintrag in diesem Ordner ist dann ein **Zeiger** ohne Payloads und nennt den Permalink.

## Verträge in Lieferreihenfolge

| Vertrag | Owner | Status | Zweck |
| --- | --- | --- | --- |
| [`tag-codec-internal-v1.md`](tag-codec-internal-v1.md) | Cloudflare TAG Codec Worker | `implemented-local` | Authentisierter lokaler Private-Codec für 6, 8 und 10 Stellen mit `codecVersion` und Batch-Encoding bis 1.000 Werte; TCP darf ihn ausschließlich lokal auf Loopback mit synthetischen ignorierten Secrets ansprechen. Der externe Internal-Host bleibt eine spätere Wellenentscheidung. |
| [`tag-routing-projection-v1.md`](tag-routing-projection-v1.md) | TAG Control Plane | `implemented-local` | Minimale, nicht personenbezogene Control-Plane-zu-Edge-Router-KV-Projektion mit Pool-/TAG-Materialisierung, Pages-Default, Outbox und lokalem Fake-Publisher |
| [`control-plane-admin-api-v1.md`](control-plane-admin-api-v1.md) | TAG Control Plane | `implemented-local` | W1L-Session-, CSRF-, Passwortlogin-, E-Mail-MFA- und Logout-Contract für das Control Center; fachliche Admin-Queries/-Commands und RBAC folgen in späteren Wellen |
| [`control-plane-tag-management-api-v1.md`](control-plane-tag-management-api-v1.md) | TAG Control Plane | `in-progress-local-slice` | W2L-Range-, Pool-, Reservierungs- und Lifecycle-Contract; lokale Facharbeit nutzt serverseitige AuthZ und wahlweise Fake oder den Loopback-Private-Codec. Externe Staging-Bindung bleibt separat gesperrt. |
| [`control-plane-routing-admin-api-v1.md`](control-plane-routing-admin-api-v1.md) | TAG Control Plane | `implemented-local` | W3L-Feature-/Zuweisungsverwaltung, vier Ebenen, Diff, atomare Outbox und ausschließlich lokaler Staging-Fake-Publisher |
| [`tag-pages-runtime-r2-v1.md`](tag-pages-runtime-r2-v1.md) | TAG-App / Pages Functions | `implemented-local` | Öffentliche Pages-HTML- und Medienauflösung aus getrennten R2-Bindings; interne Runtime-API nur per Service Binding |
| [`tag-edge-d1-routing-v1.md`](tag-edge-d1-routing-v1.md) | TCP / Edge Router | `implemented-local` | D1-abgeleiteter interner/externer Routing-Lookup und signierter React-PWA-Bootstrap |
| [`tag-app-runtime-api-v1.md`](tag-app-runtime-api-v1.md) | TAG Application API | `implemented-local` | Public-/PIN-Runtime plus serverseitiger API-Key-Upload von Original-Items, sessiongeschütztes Lesen und explizites Bild-Delete; keine PWA-Uploads/Derivate |
| [`tag-app-content-publish-v1.md`](tag-app-content-publish-v1.md) | TAG Application API | `implemented-local` | Publisher-Bearer: Template-Validierung und Publish via PUT sowie Lesen des aktuellen Runtime-Dokuments via GET |
| [`tag-app-access-v1.md`](tag-app-access-v1.md) | TAG Application API | `implemented-local` | Ergänzende Access-Sicherheitsregeln: Session, Argon2id/Pepper, Throttle und Sichtbarkeit; Details in Runtime-Contract |
| [`account-api-v1.md`](account-api-v1.md) | myQR24 Account Worker (eigenständiges Repository geplant) | `implemented-staging` | **Zeiger.** Registrierung, Aktivierung, Login, Session-Prüfung und Rückleitung (Muster A/B) mit Regionszuordnung; 10 Endpunkte, 28 Fehlercodes. Kanonischer Vertrag liegt beim Owner: [`apps/account-app/docs/account-api-v1.md`](../../../apps/account-app/docs/account-api-v1.md) |
| `public-tag-view-v1` | TAG Control Plane | `planned` | Öffentliche, datensparsame TAG-App-Read-API |
| `public-tag-claim-v1` | TAG Control Plane | `planned` | Neutralisierter öffentlicher Claim-Command |
| `tag-runtime-projection-v1` | TAG Control Plane | `planned` | Öffentliche Runtime-Projektion |
| `owner-session-and-content-v1` | TAG Control Plane | `planned` | TAG-gebundene Owner-Session und Inhaltsverwaltung |
| `collection-api-v1` | TAG Control Plane | `planned` | Accountgebundene Collections |

## Ablage und Normativität

Für jeden Vertrag gilt genau **eine** kanonische Quelle. Sie liegt dort, wo die Implementierung
versioniert wird — nur so wird der Vertrag im selben Commit wie Code und Spezifikation geändert.

- **Verträge mit Code in diesem Repository:** Datei liegt in diesem Ordner und ist selbst kanonisch.
- **Verträge mit Code in einem eigenständigen Repository:** Die kanonische Datei liegt im
  Owner-Repository; der Eintrag hier ist ein Zeiger mit Permalink, Status und Kurzform der
  Endpunkte — ohne Payloads, damit keine zweite Fassung entsteht.

Normativität bei mehreren Dokumenten: Der Vertrag ist verbindlich für **Konsumenten**, die
Spezifikation des Owners für die **Implementierung**. Bei Konflikt gilt der Vertrag, und die
Änderung erfolgt zuerst dort.

## Versionierte Secret-Grenzen

Secretnamen enthalten immer eine Versionskennung. Die gegenwärtig festgelegte Staging-Version ist `S01`. Ein neuer Secretwert wird unter einem neuen Namen angelegt; ein bestehender versionsgebundener Name wird nicht mit einem anderen Wert überschrieben. Die konkrete erste Production-Version wird erst vor dem Production-Gate festgelegt.

Je Secret-Slot wird genau ein Name gelesen: der versionierte. Unversionierte Namen aus der Zeit vor der Versionierung werden nicht mehr gelesen; ein vorhandener Wert unter einem solchen Namen wird ignoriert und der betroffene Pfad antwortet fail-closed. Eine Umbenennung übernimmt den bestehenden Wert unter den versionierten Namen und ist deshalb keine Rotation. Secrets sind je Worker und je Environment gebunden; es gibt keine Vererbung zwischen Workern und keinen globalen Secret-Speicher.

| Staging-Wert | Zulässige Komponenten | Unzulässige Komponenten |
| --- | --- | --- |
| `FEISTEL_SECRET_S01` | Cloudflare Staging Edge Router, Cloudflare Staging TAG Codec Worker | Control Plane, Control Center, TAG-App, TAG Lab, Browser |
| `REDIRECT_SIGNING_SECRET_S01` | Cloudflare Staging Edge Router | Control Plane, Control Center, TAG-App, TAG Lab, Browser |
| `TAG_CODEC_API_KEY_S01` | Cloudflare Staging TAG Codec Worker, serverseitige Staging Control Plane | Control Center, TAG-App, TAG Lab, Browser |
| DB-, Session-, CSRF- und Claim-Secrets | ausschließlich serverseitige TAG Control Plane | Cloudflare Pages, Browser, TAG Lab |

Die tatsächlichen Cloudflare-Werte werden als Cloudflare Worker Secrets verwaltet. Lokale Tools verwenden ausschließlich getrennte, Git-ignorierte Testwerte in `tools/.env.local`; sie dürfen keine Staging- oder Produktionswerte wiederverwenden. Der lokale TAG Lab liest seine getrennte Staging-Datei `.env.staging.local` und benötigt für den linearen 6/8/10-Codec ausschließlich `FEISTEL_SECRET_S01`.
