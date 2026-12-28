# Domain-, Tag- und Routing-Regeln

> Diese Datei ist die fachliche Referenz für die öffentliche URL-Auflösung. Änderungen an Domains, Tag-Formaten, kryptographischen Parametern, KV-Datenformaten und Features müssen zuerst hier beschrieben und anschließend durch Tests abgesichert werden.

## Öffentliche Domains

| Domain / Hostname | Zulässiger Pfad | Zweck | Verhalten |
| --- | --- | --- | --- |
| `s.myqr24.com` | `/t/{TAG-ID}` oder `/t1/{TAG-ID}` | primäre Staging Scan-URL | Staging-TAG auflösen |
| `s.qr4.uk` | `/t/{TAG-ID}` oder `/t1/{TAG-ID}` | gleichwertige Staging-Test-URL | Staging-TAG auflösen |
| `p.myqr24.com` | `/t/{TAG-ID}` oder `/t1/{TAG-ID}` | primäre Production Scan-URL | Production-TAG auflösen |
| `p.qr4.uk` | `/t/{TAG-ID}` oder `/t1/{TAG-ID}` | gleichwertige Production-Test-URL | Production-TAG auflösen |
| `app-staging.myqr24.com` | `/tag/{TAG-ID}`, `/api/*` | Staging-TAG-App (PWA + Application API) | TAG-App rendern; API ausschließlich über denselben Host |

Hosts, Routenpfadsegment und TAG-ID werden unabhängig von Groß-/Kleinschreibung verglichen und intern normalisiert. Die kanonische, durch myQR24 erzeugte Schreibweise lautet stets `/t/{tag-id-in-lowercase}`.

`app-staging.myqr24.com` wird seit 2026-12-09 vollständig von Cloudflare ausgeliefert; der frühere Dogado-DNS-Record existiert nicht mehr. Der Host gehört zum Worker `myqr24-app-edge-staging` (Custom Domain), der als einzige öffentliche Fassade arbeitet: `/api/*` geht über das Service Binding `APP_API` an `myqr24-tag-app-api-staging`, alle übrigen Pfade an das Pages-Projekt. Damit liegen PWA und API unter derselben Origin, `HttpOnly`-Cookies mit `Path=/api` bleiben same-site, und es gibt keinen CORS-Pfad. `app.myqr24.com` bleibt der spätere Production-Host.

Die Staging-Hosts dürfen ausschließlich vom Staging-Worker und die Production-Hosts ausschließlich vom Production-Worker aufgelöst werden. Dieselbe fachliche TAG-ID kann innerhalb ihrer Umgebung über beide zulässigen Hosts aufgelöst werden. Für die erste physische TAG-Herstellung bleiben `s.myqr24.com` und `p.myqr24.com` die primären Ausgabehosts.

`qr4.uk` ohne Subdomain ist bis zu einer separaten Produktentscheidung für sehr kurze URLs kein zulässiger Scan-, API- oder Medienhost. Die abgelösten Hosts `qx4.uk` und `s.qx4.uk` sind ebenfalls nicht zulässig. Der exakte Root-Pfad `/` der vier zulässigen Scan-Hosts (`s.myqr24.com`, `s.qr4.uk`, `p.myqr24.com`, `p.qr4.uk`) liefert ausschließlich für `GET` und `HEAD` einen `302`-Redirect auf `https://www.myqr24.com/`, ohne Query-Parameter zu übernehmen. Route-lose TAG-URLs wie `/{TAG-ID}`, zusätzliche Pfadsegmente sowie alle sonstigen Hosts und Pfade liefern `404 Not Found`.

`/t/` ist die aktuelle Standard-Routenfamilie. `/t1/` ist bereits als erlaubte Erweiterungsroute vorhanden und nutzt bis zu ihrer gesonderten Aktivierung dieselbe Decoder-Konfiguration wie `/t/`. Eine spätere Routenfamilie darf ausschließlich per fester serverseitiger Allowlist an eine neue Decoder-/Secret-Version gebunden werden; weder der URL-Pfad noch KV-Konfiguration dürfen einen frei wählbaren Secret-Namen oder Schlüsselinhalt bestimmen. Die Sichtbarkeit von Ranges je Routenfamilie steuert bis dahin ausschließlich das additive `routes`-Feld der Range im gemeinsamen `tag-range-index` (siehe *KV-Range-Mappings*); neue Ranges werden standardmäßig mit `["t"]` projiziert. Diese Auswertung gilt im Default `RANGE_CHECK = "enforce"`; die Modi `tolerant` und `off` sind in *Range-Check-Modus* definiert.

## Tag-ID-Spezifikation

| Eigenschaft | Regel |
| --- | --- |
| Alphabet | Base36: `0-9`, `a-z`; Eingaben sind case-insensitiv |
| Längen | Genau 6, 8 oder 10 Stellen; alle Längen sind ausschließlich unter `/t/{TAG-ID}` oder `/t1/{TAG-ID}` zulässig |
| Normalisierung | Tag-ID wird vor der Verarbeitung zu Kleinbuchstaben normalisiert |
| Numerische Repräsentation | Verlustfreie Umwandlung in `BigInt` |
| Fehlerbehandlung | Ungültige IDs werden nicht näher erläutert und liefern `404` |

### Kanonische, längendisjunkte ID-Räume

Für jede unterstützte gerade Base36-Länge `L ∈ {6, 8, 10}` ist ausschließlich das folgende Intervall zulässig:

```text
I(L) = [36^(L-2), 36^L)
```

Die Untergrenze ist inklusive, die Obergrenze exklusiv. Damit sind alle Längenräume paarweise disjunkt:

```text
I(6) = [36^4, 36^6)
I(8) = [36^6, 36^8)
I(10) = [36^8, 36^10)
```

Die öffentlichen IDs bleiben exakt L Zeichen lang. Der Feistel-Encoder füllt kürzere Base36-Darstellungen links mit Nullen auf; führende Nullen sind zulässig. Da jede unterstützte Länge gerade ist und die Intervalle an `36^6` beziehungsweise `36^8` aneinandergrenzen, sind sie disjunkt.

Der Feistel-Decoder muss nach seiner Entschlüsselung per Cycle-Walking so lange erneut angewendet werden, bis der Wert im kanonischen Raum `I(L)` der ursprünglichen Tag-Länge liegt. Wird dieser Zustand innerhalb des definierten Limits nicht erreicht, ist der Tag ungültig und liefert `404`.

### Unterstützte ID-Längen

| Länge | Feistel-Domäne | Kanonischer Raum |
| --- | --- | --- |
| 6 | 32 Bit, zwei 16-Bit-Hälften | `I(6) = [36^4, 36^6)` |
| 8 | 42 Bit, zwei 21-Bit-Hälften | `I(8) = [36^6, 36^8)` |
| 10 | 52 Bit, zwei 26-Bit-Hälften | `I(10) = [36^8, 36^10)` |

Für jede unterstützte Länge gilt:

1. Die eingehende Base36-ID besitzt exakt die erwartete Zeichenanzahl.
2. Sie wird ausschließlich in ihrer getrennten Feistel-Domäne decodiert.
3. Cycle-Walking erzwingt den zugehörigen kanonischen Wertebereich.
4. Der **vollständige decodierte Wert** ist unverändert der kanonische Range-Key.
5. Werte werden in Ranges und bei atomaren Vergaben linear fortgeschrieben: Auf einen vergebenen Wert folgt der numerisch unmittelbar nächste freie Wert innerhalb der autorisierten Range.

Es gibt keine Prüfziffer, HMAC-Validierung, Bitmaskierung, Slot-Ausrichtung oder längenspezifische zusätzliche Geheimnisabhängigkeit. Die Feistel-Transformation schützt die öffentliche Darstellung; die kanonischen Werte bleiben für Verwaltung, Range-Lookup und Vergabe vollständig lineare Integer.

## Kryptographische Festlegungen

| Parameter | Festlegung |
| --- | --- |
| Feistel-Runden | 10 |
| Feistel-Secret | Secrets-Store-Eintrag `FEISTEL_SECRET_S01` (Staging) bzw. `FEISTEL_SECRET_P01` (Produktion), gebunden als `FEISTEL_SECRET` |
| Redirect-Signing-Secret | Secrets-Store-Eintrag `REDIRECT_SIGNING_SECRET_S01` bzw. `_P01`, gebunden als `REDIRECT_SIGNING_SECRET`; ausschließlich für kurzlebige signierte Redirect-URLs |
| Feistel-Round-Funktion | SHA-256 über Secret, Varianten-Domain, Rundennummer und rechte Blockhälfte |
| Cycle-Walk-Limit | 128 Iterationen |

Secrets dürfen nie als Klartext in Git, `wrangler.toml`, KV oder Client-Code gespeichert werden. Sie liegen im Cloudflare Secrets Store; angelegt und aktualisiert wird ausschließlich dort (`wrangler secrets-store secret create|update ... --remote`). Die Wrangler-Konfiguration enthält nur den Verweis auf den Store-Eintrag.

### Secret-Bindings und Deployment-Regel

Jeder Worker liest Secrets über einen **environment-unabhängigen Binding-Namen** (`FEISTEL_SECRET`, `REDIRECT_SIGNING_SECRET`, `APP_BOOTSTRAP_SECRET`, `TAG_CODEC_API_KEY`). Welcher Konto-Eintrag dahinter liegt, ist reine Deployment-Konfiguration in der Wrangler-Datei:

```toml
[[env.staging.secrets_store_secrets]]
binding     = "FEISTEL_SECRET"
store_id    = "<store-id des Kontos>"
secret_name = "FEISTEL_SECRET_S01"
```

Der Code ist dadurch für alle Umgebungen identisch: Staging (`*_S01`) und Produktion (`*_P01`) unterscheiden sich ausschließlich in dieser Datei. Der Zugriff ist asynchron (`await env.FEISTEL_SECRET.get()`); `wrangler` cached den Wert je Isolate in `src/secrets.ts`. Secrets Store ist Cloudflare-seitig Open Beta.

| Worker | Binding | Konto-Eintrag (Staging) | Pflicht |
| --- | --- | --- | --- |
| Scan-/Edge-Router (`myqr24-edge-routing[-staging]`) | `FEISTEL_SECRET` | `FEISTEL_SECRET_S01` | ja |
| Scan-/Edge-Router | `REDIRECT_SIGNING_SECRET` | `REDIRECT_SIGNING_SECRET_S01` | ja, sobald signierte Redirects genutzt werden |
| Scan-/Edge-Router | `APP_BOOTSTRAP_SECRET` | `APP_BOOTSTRAP_SECRET_S01` | optional (interner D1-Pfad sonst fail-closed) |
| Codec-Worker (`myqr24-tag-codec[-staging]`) | `FEISTEL_SECRET` | `FEISTEL_SECRET_S01` | ja |
| Codec-Worker | `TAG_CODEC_API_KEY` | `TAG_CODEC_API_KEY_S01` | ja |

Unversionierte Altnamen sind **kein** Binding und werden deshalb nie gelesen: `src/secrets.ts` liefert für jedes fehlende, leere oder werfende Binding `""` (fail-closed). Ein klassisches Worker-Secret gleichen Namens steht der Umstellung im Weg und muss vor dem Deploy gelöscht werden, weil Cloudflare Binding und Secret nicht parallel unter demselben Namen zulässt.

Scan- und Codec-Worker binden **denselben** Konto-Eintrag. Damit ist die Feistel-Parität strukturell: ein abweichender Wert in einem der beiden Worker ist über die Konfiguration nicht mehr darstellbar. Lokal (`wrangler dev --env local`, Docker-Stack) gibt es kein Store-Binding; dort stehen die Werte unter denselben Binding-Namen in der ignorierten `.dev.vars`.

Es gibt **keine Vererbung zwischen Workern.** Ein Binding gilt genau für den Worker und die Umgebung, die es deklariert; ein fehlender Store-Eintrag kann deshalb nie durch das Secret eines anderen Workers ersetzt werden.

Eine **Rotation ist eine Store-Schreiboperation** und braucht kein Deployment (`wrangler secrets-store secret update <store-id> --name FEISTEL_SECRET_S01 --scopes workers --remote`). Ein neuer **Wert** ist immer eine eigene Betriebsentscheidung: Beim Feistel-Secret entwertet er **alle** bereits ausgegebenen TAG-IDs (die Permutation ist schlüsselabhängig); eine Teil-Rotation zwischen Scan-Worker, Codec-Worker und lokalen Tools ist deshalb nie zulässig.

Damit gilt für Deployments: **Ein Deployment schreibt oder rotiert niemals Secrets.** Die Deploy-Skripte (`test/20-test-staging/deploy-*-staging.ps1`) lesen für Edge-Router und Codec die deklarierten `secrets_store_secrets`-Bindings, prüfen lesend, dass jeder `secret_name` im Store existiert, zeigen die Zuordnung an und brechen sonst ab — bevor deployt wird. TAG-App-Worker prüfen weiterhin ihre klassischen `*_S01`-Secrets.


## KV-Range-Mappings

Der KV-Namespace `TAG_CONFIG` enthält einen **sortierten, nicht überlappenden** Index unter dem Key `tag-range-index`.

```json
{
  "version": 2,
  "ranges": [
    {
      "id": "campaign-summer-6-001",
      "start": "60466176",
      "end": "60467175",
      "groupId": "campaign-summer",
      "length": 6,
      "active": true,
      "routes": ["t"]
    }
  ]
}
```

| Feld | Vorgabe |
| --- | --- |
| `id` | Stabile Range-ID: `[A-Za-z0-9][A-Za-z0-9_-]{0,127}`; Schlüsselteil für `range-rule:{id}` |
| `start`, `end` | Nicht negative dezimale Integer als Strings innerhalb von `I(length)` |
| `groupId` | `[A-Za-z0-9][A-Za-z0-9_-]{0,127}` |
| `type` | Optional; `[a-z][a-z0-9_-]{0,31}`. Der Router prüft nur die Struktur und reicht den Wert als `{rangeType}` an das Redirect-Ziel durch; die fachliche Bedeutung (`claimable`, `free`, `test`, …) entscheidet die TAG-App |
| `description` | Optional; 1–200 Zeichen. Reine Betriebsdokumentation für den Index (Charge, Zweck); der Router wertet sie nicht aus |
| `length` | Ausschließlich `6`, `8` oder `10`; muss zur Tag-Länge und zum kanonischen Range-Raum passen |
| `active` | Boolean; nur `true` erlaubt die weitere Regelauflösung. Im Modus `RANGE_CHECK = "tolerant"` wirkungslos (siehe *Range-Check-Modus*) |
| `routes` | Optional; nicht leeres Array eindeutiger Routenfamilien-Token `[a-z][a-z0-9]{0,7}`. Fehlt das Feld, gilt die Range für **alle** unterstützten Routenfamilien |
| Reihenfolge | Strikt aufsteigend nach `start` |
| Überlappung | Nicht zulässig |
| Lookup-Key | Vollständiger Feistel-decodierter, kanonischer `BigInt`-Wert |
| Fortschreibung | Alle Werte einer Range sind lineare vollständige kanonische Integer ohne Slotlücken |
| Lookup | Binäre Suche gegen den kanonischen Range-Key |
| Keine passende oder inaktive Range | `404 Not Found` (Modus `enforce`, dem Default) |

Die Ranges sind über **alle Gruppen und ID-Längen global** sortiert und nicht überlappend. Für eine Gruppe dürfen mehrere disjunkte Ranges existieren; auch diese müssen Teil desselben globalen, nicht überlappenden Index sein. Eine Tag-ID kann dadurch höchstens genau einer Gruppe zugeordnet werden.

Die Routenfamilie ist ein zusätzliches Filterkriterium derselben Auflösung: Enthält `routes` die angefragte Familie nicht, wirkt die Range wie eine fehlende Range (`404`); die Sichtbarkeit eines TAGs in `/t/` und `/t1/` ist damit unabhängig steuerbar. Strukturell ungültige `routes`-Werte verwerfen den **gesamten** Index fail-closed; wohlgeformte, dem Worker unbekannte Token werden dagegen nur ignoriert und treffen nie, damit ein neuerer Index einen älteren Worker nicht neutralisiert. Die Control Plane schreibt neue Ranges standardmäßig mit `["t"]`.

Der Worker verwirft den vollständigen Index fail-closed, wenn ein Eintrag ungültig, nicht sortiert oder überlappend ist.

### Kein Bereichstreffer (Home-App)

Ein dekodierbarer TAG, der in keiner Range des Index liegt, wird auf
`HOME_APP_PATH` umgeleitet (`302`). Fehlt die Variable oder ist sie kein gültiges
HTTPS-Ziel, antwortet der Worker `404` ohne Redirect. Eine Range, die den Wert
enthält, aber `active = false` ist oder nicht zur Länge/Route passt, bleibt `404`
(Not-Aus, kein Home-Redirect).

### Range-Check-Modus (`RANGE_CHECK`)

Der Range-Check ist über eine **Deploy-Zeit-Variable** des Workers steuerbar. Sie steht in `[vars]` der Wrangler-Konfiguration (`wrangler.toml`, `wrangler.local.toml`) und ist niemals Teil einer Scan-Anfrage, einer KV-Konfiguration oder eines Query-/Header-Parameters. Fehlt die Variable, gilt `enforce`. Jeder andere Wert als die exakten Token `tolerant` und `off` wird als `enforce` behandelt, damit ein Konfigurationstippfehler den öffentlichen Scanpfad nicht öffnet.

| Wert | Range-Index | `active` | `routes` | Wert außerhalb jeder Range | `range-rule:` | `groupId`-Quelle |
| --- | --- | --- | --- | --- | --- | --- |
| `enforce` (Default) | wird gelesen | geprüft | geprüft | `404` | gelesen | Range |
| `tolerant` | wird gelesen | ignoriert | ignoriert | `404` | gelesen | Range |
| `off` | wird nicht gelesen | irrelevant | irrelevant | aufgelöst | wird nicht gelesen | `RANGE_FALLBACK_GROUP_ID` |

In **allen** Modi unverändert fail-closed: Kanonik der Grenzen, aufsteigende Sortierung, Überlappungsfreiheit, Eindeutigkeit der `id` sowie die Bindung `length` = Tag-Länge. Ein strukturell ungültiger Index liefert weiterhin `404`, auch in `tolerant`; `tolerant` lockert ausschließlich die beiden Betriebsflags `active` und `routes`.

`off` überspringt den Index vollständig und benötigt deshalb eine gültige Gruppe in `RANGE_FALLBACK_GROUP_ID`. Fehlt sie oder ist sie kein gültiger Identifier, fällt der Worker auf `enforce` zurück (fail-safe). Der Gruppenkontext stammt im Modus `off` ausschließlich aus dieser Variable und fließt unverändert in `{groupId}`-Templates und in die `group=`-Zeile der Redirect-Signatur ein; die Feature-Priorität reduziert sich auf `tag:{decodedValue}` vor `group:{groupId}`.

Der Modus ist eine Betriebsfunktion für Migration und Notfälle (z. B. wenn die Range-Projektion einem D1-Routing-Record nachläuft) und keine dauerhafte Produktionskonfiguration. In Production darf er nur mit ausdrücklicher Freigabe vom Default abweichen.

## Edge-Auflösung und Regelpriorität

Die Edge-Auflösung folgt zwingend dieser Reihenfolge:

1. Öffentliche URL validieren, das Routenpfadsegment sowie die Base36-Tag-ID normalisieren und ausschließlich die Routenfamilien `/t/` oder `/t1/` akzeptieren.
2. Tag-ID per Feistel-Netz decodieren und in den kanonischen Längenraum zurückführen.
3. Den vollständigen kanonischen `decodedValue` im globalen Range-Index suchen; berücksichtigt werden ausschließlich Ranges, deren `routes` die angefragte Routenfamilie enthält oder die kein `routes`-Feld besitzen. Ohne passende **aktive** Range endet die Auflösung mit `404`. Das beschreibt den Default `RANGE_CHECK = "enforce"`; die Modi `tolerant` und `off` sind in *Range-Check-Modus* definiert.
4. Ausschließlich innerhalb der bestätigten Range die erste verfügbare Regel dieser Priorität anwenden:
   1. direkte Tag-Regel,
   2. Range-Regel,
   3. Gruppen-Regel bzw. Gruppen-Features.
5. Die aufgelöste Regel ausführen, z. B. als Redirect oder JSON-Aktionsdokument.

Eine direkte Tag-Regel darf keine Werte außerhalb einer aktiven, gültigen Range aktivieren; im Modus `RANGE_CHECK = "off"` entfällt diese Bedingung (siehe *Range-Check-Modus*). Der vollständige kanonische Integer ist immer der Schlüssel für Lookup, Range-Zuordnung und Regelauflösung.

### Direkte Tag-Regeln

Eine direkte Regel wird unter dem KV-Key `tag:{decodedValue}` gespeichert. `{decodedValue}` ist der vollständige dezimale kanonische Integer.

```json
{
  "featureIds": ["redirect-special-customer"]
}
```

Direkte Tag-Regeln speichern keine kopierten Redirect- oder sonstigen Feature-Definitionen. Sie referenzieren ausschließlich wiederverwendbare Feature-Dokumente.

### Range-Regeln

Eine Range kann eine eigene Feature-Zuweisung für alle enthaltenen Tags besitzen. Sie überschreibt die Gruppen-Zuweisung, aber nicht eine direkte Tag-Zuweisung. Jede Range besitzt deshalb eine verpflichtende stabile `id`; die Zuweisung wird unter `range-rule:{rangeId}` gespeichert:

```json
{
  "featureIds": ["lost-found"]
}
```

## Verwaltungsdatenbank und Tag-Ausgabe

Die spätere Verwaltungsdatenbank ist die autoritative Quelle für ausgegebene Tags. Sie speichert für jeden Tag mindestens beide korrespondierenden Werte:

| Feld | Speicherung | Bedeutung |
| --- | --- | --- |
| `decodedValue` | Dezimaler Integer-String | Vollständiger Feistel-decodierter kanonischer Range-Key |
| `tagId` | Base36-String | Öffentliche 6-, 8- oder 10-stellige NFC-/QR-Tag-ID |
| `length` | Integer | Länge der öffentlichen Base36-Tag-ID |
| `groupId` | String | Zugeordnete Gruppe bzw. Range-Kontext |
| `createdAt` | Zeitstempel | Nachvollziehbarkeit der Tag-Ausgabe |

`decodedValue` wird für jede Länge unverändert gespeichert. Die nächste Vergabe innerhalb einer Range verwendet den nächsten atomar reservierten linearen kanonischen Integer; sie benötigt weder Maskierung noch zusätzliche kryptographische Berechnung.

Die Datenbank sollte für mindestens `(length, decodedValue)` und `tagId` eindeutige Constraints besitzen. Damit werden doppelte Ausgaben sowohl auf numerischer als auch auf öffentlicher Base36-Ebene verhindert.

## Gruppen und Features

Eine Range verweist auf `group:{groupId}` im selben KV-Namespace:

```json
{
  "id": "campaign-summer",
  "featureIds": ["redirect-summer-campaign"]
}
```

Gruppen definieren die Standard-Feature-Zuweisung ihrer Ranges. Die konkrete Logik eines Features wird nicht in der Gruppe kopiert.

### Wiederverwendbare Feature-Dokumente

Konkrete Feature-Definitionen liegen separat im KV-Namespace unter:

```text
feature:{featureId}
```

Beispiele:

```json
{
  "id": "redirect-summer-campaign",
  "type": "redirect",
  "enabled": true,
  "urlTemplate": "https://www.myqr24.com/app?tagid={tagId}&id={decodedValue}&sig={tagSignature}",
  "status": 302
}
```

```json
{
  "id": "vault-standard",
  "type": "tag-vault",
  "enabled": true,
  "appUrlTemplate": "https://app.myqr24.com/tag/{tagId}",
  "presentation": "public-page"
}
```

```json
{
  "id": "finder-chat",
  "type": "tag-chat",
  "enabled": true,
  "appUrlTemplate": "https://app.myqr24.com/chat/{tagId}",
  "activationMode": "lost-only",
  "chatStatus": "open"
}
```

```json
{
  "id": "lost-found-luggage",
  "type": "lost-found",
  "enabled": true,
  "appUrlTemplate": "https://app.myqr24.com/lost-found/{tagId}",
  "chatFeatureId": "finder-chat"
}
```

```json
{
  "id": "wedding-guestbook",
  "type": "tag-guestbook",
  "enabled": true,
  "appUrlTemplate": "https://app.myqr24.com/guestbook/{tagId}"
}
```

```json
{
  "id": "summit-checkin-standard",
  "type": "tag-checkin",
  "enabled": true,
  "appUrlTemplate": "https://app.myqr24.com/check-in/{tagId}",
  "verification": {
    "requiredLevel": "geo-proximity",
    "allowOfflineQueue": true,
    "requireUserAccount": true
  },
  "collectionDefault": {
    "aggregation": "one-per-window",
    "windowSeconds": 86400,
    "allowPrecisionUpgradeWithinWindow": true
  }
}
```

| Feature | Aktuelles Verhalten | Erweiterung |
| --- | --- | --- |
| `redirect` | HTTP-Redirect auf eine konfigurierte `http:`-/`https:`-URL oder ein serverseitiges URL-Template | Ziel-Allowlist, Kampagnenparameter, serverseitige Zielsignatur |
| `image` | Teil der JSON-Antwort für einen PWA-Client | R2-Objektreferenz, Metadaten, signierte URLs |
| `json` | Teil der JSON-Antwort für einen PWA-Client | Validierte Feature-spezifische Konfigurationsschemas |
| `feature-set` | Referenziert mehrere Features für zusammengesetzte Abläufe | TAG Vault mit optionaler PWA-Begleitfunktion |
| `tag-vault` | Verweist auf die TAG-Vault-PWA | Inhalte, Galerie, Dokumente, Audio und Sichtbarkeiten |
| `tag-chat` | Verweist auf die TAG-Chat-PWA | private 1:1-Threads; Tokens, Nachrichten und Medien liegen nicht in KV |
| `lost-found` | Verweist auf die Lost-&-Found-PWA | Verluststatus mit optionalem `lost-only`-TAG-Chat |
| `tag-guestbook` | Verweist auf die TAG-Guestbook-PWA | zeitlich begrenzte, moderierte Event- und Sammelbeiträge |
| `tag-checkin` | Verweist auf die Check-in-PWA | GEO-verifizierte Besuche; Collections und Campaigns werden ausschließlich durch die Anwendungsdomäne ausgewertet |

### PWA-Feature-Grenzen

Der Edge Worker validiert ausschließlich URL, Tag-ID, Range, Regelpriorität und Feature-Dokument. Er verarbeitet keine Owner- oder Besucher-Sessions, Chat-Threads, Lost-&-Found-Status, Gästebuchfenster, Beiträge, private R2-Keys oder Berechtigungsentscheidungen.

Die jeweilige PWA/API erzwingt die fachlichen Regeln serverseitig: Bei `tag-chat` insbesondere Chat-Status und Aktivierungsmodus; bei `lost-found` den Verluststatus; bei `tag-guestbook` Status, Zeitfenster und Moderation; bei `tag-vault` Sichtbarkeit und Freigaben; bei `tag-checkin` GeoFence, GPS-Genauigkeit, Offline-Synchronisation, unveränderliche server-signierte Scan-Ereignisse sowie Collection- und Campaign-Policies. KV enthält ausschließlich nicht geheime Routing-Konfiguration.

`tag-checkin` ist der einzige neue Routing-Feature-Typ für Besuche. Collection, Challenge und Campaign sind keine separaten Edge-Features und enthalten weder Koordinaten noch Scan-Historie im KV. Die vollständige fachliche Spezifikation ist [TAG Check-in, Collections & Campaigns](20-Special-Specifications/TAG_CHECKIN_COLLECTIONS_CAMPAIGNS.md).

POI-/Community-TAGs für Gipfel, Hütten, Museen, touristische Orte und ähnliche öffentliche Standorte sind ebenfalls **keine zusätzlichen Edge-Feature-Typen**. Sie sind eine autorisierte Produktklasse, die `tag-vault` und optional `tag-checkin` sowie `tag-guestbook` kombiniert. Betreiberprüfung, Anbringungszustimmung, Laufzeit, Moderation, Meldeweg, Status und Kontingente werden ausschließlich durch die Application API und Datenbank umgesetzt; sie gehören niemals in `TAG_CONFIG`. Die vollständige Produkt- und Schutzspezifikation steht in [TAG-Typen und POI-/Community-TAGs](20-Special-Specifications/TAG_TYPES_AND_POI_FEATURES.md).

### Feature-Zuweisung

Nach erfolgreicher Range-Bestätigung bestimmt die spezifischste nicht leere Liste die primäre Aktion:

```text
tag:{decodedValue}.featureIds
  vor range-rule:{rangeId}.featureIds
  vor group:{groupId}.featureIds
```

In der ersten Version ersetzt die spezifischere `featureIds`-Liste die Zuweisung der allgemeineren Ebene. Dies gewährleistet für Redirects ein eindeutiges Ziel. Eine spätere Erweiterung darf additive Begleitfeatures erst einführen, wenn primäre Aktionen und ergänzende Features explizit getrennt und z. B. durch `mode: "replace" | "append"` geregelt sind.

Die fachliche Control-Plane-Hierarchie lautet **Einzel-TAG → Allocation Pool → Range → Gruppe → Pages-Default**. TCP materialisiert Pool- und Einzel-TAG-Zuweisungen ausschließlich als `tag:{decodedValue}`; eine Einzel-TAG-Zuweisung überschreibt dabei die Poolzuweisung. Pool-IDs, Poolnamen, Kapazitäten, Policy-Referenzen und Herstellungsdaten werden niemals in KV projiziert. Der Edge Router selbst benötigt daher keine Pool-Schlüsselklasse.

Enthält das wirksame Feature-Set kein Redirect, leitet der Router mit `302` auf das umgebungsseitig konfigurierte HTTPS-Pages-Template `/tag/{tagId}` weiter. Das Template ist keine Browser- oder KV-Konfiguration und darf ausschließlich den Token `{tagId}` enthalten. Der Routing-Worker erzeugt weder TAG-HTML noch ein JSON-Aktionsdokument als Fallback.

### Redirect-Templates

Ein `redirect`-Feature besitzt entweder ein festes `url`-Ziel oder ein `urlTemplate`. Ein Template ist ausschließlich serverseitige Konfiguration und darf nur folgende Platzhalter enthalten:

| Platzhalter | Ersetzungswert |
| --- | --- |
| `{tagId}` | Normalisierte öffentliche Base36-Tag-ID |
| `{decodedValue}` | Vollständiger kanonischer Integer als dezimaler String |
| `{length}` | Länge der Tag-ID |
| `{groupId}` | ID der aufgelösten Gruppe |
| `{tagSignature}` | Für eine künftig definierte serverseitig erzeugte Signatur reserviert; bis zu deren Implementierung nicht verwendbar |

Beispiele:

```json
{
  "type": "redirect",
  "urlTemplate": "https://www.myqr24.com/app?tagid={tagId}&id={decodedValue}&sig={tagSignature}",
  "status": 302
}
```

```json
{
  "type": "redirect",
  "urlTemplate": "https://app.example.org/tag/{tagId}:{decodedValue}",
  "status": 302
}
```

Unbekannte Platzhalter, ungültige Template-Syntax oder ein nach dem Rendern ungültiges Ziel führen fail-closed zu `404`. `{tagSignature}` ist bis zur dokumentierten und getesteten serverseitigen Signaturimplementierung ebenfalls ein fail-closed Fehler. Das Ergebnis muss eine absolute `http:`- oder `https:`-URL sein. Parameter aus der eingehenden Nutzeranfrage dürfen niemals als Template oder als Platzhalterwert in das Redirect-Ziel übernommen werden.

#### Kurzlebig signierte Redirects

Ein Redirect-Feature kann optional eine serverseitige Ablauf-Signatur aktivieren:

```json
{
  "id": "redirect-secure-app",
  "type": "redirect",
  "enabled": true,
  "urlTemplate": "https://target.example/aktion?tag={tagId}&id={decodedValue}",
  "signing": {
    "ttlSeconds": 60
  },
  "status": 302
}
```

`signing.ttlSeconds` muss ein ganzzahliger Wert zwischen `10` und `300` Sekunden sein. Der Worker akzeptiert in einem signierten Ziel keine bereits konfigurierten Query-Parameter `exp` oder `sig`; dies verhindert Mehrdeutigkeit und Überschreiben der Sicherheitsparameter.

Nach dem vollständigen serverseitigen Rendern der Ziel-URL hängt der Worker folgende Parameter an:

| Parameter | Bedeutung |
| --- | --- |
| `exp` | Unix-Zeitstempel in Sekunden; Ende der Gültigkeit |
| `sig` | Base64url-kodierte HMAC-SHA-256-Signatur ohne Padding |

Die HMAC-Nachricht ist UTF-8-kodiert und hat exakt dieses kanonische Format:

```text
myqr24/redirect/v1
feature={featureId}
destination={vollständig gerenderte Ziel-URL ohne exp und sig}
tag={tagId}
id={decodedValue}
length={length}
group={groupId}
exp={exp}
```

Die Zielanwendung muss dieselbe kanonische Nachricht mit dem Wert des Secrets `REDIRECT_SIGNING_SECRET_S01` berechnen, `sig` konstantzeitnah vergleichen und `exp` vor Ausführung der Aktion auf eine Zeit in der Zukunft prüfen. Sie darf die Signatur oder Ablaufzeit nie im Browser validieren.

Das Verfahren verhindert Manipulation der gebundenen Parameter und jede Verwendung **nach Ablauf**. Es verhindert keine mehrfache Verwendung derselben gültigen URL innerhalb ihres kurzen Zeitfensters. Eine echte Einmalverwendung benötigt zusätzlich einen kryptographisch zufälligen Token (`jti`) und einen atomaren „nur einmal speichern“-Vorgang beim Empfänger, etwa in dessen Datenbank oder Redis mit `SET NX EX`. Cloudflare KV ist dafür wegen fehlender atomarer Read-then-write-Garantie nicht geeignet.

Wenn die nach der Regelpriorität aufgelösten `featureIds` ein aktives `redirect`-Feature referenzieren, gibt der Worker den Redirect zurück. Ohne auflösbares Redirect-Feature liefert der Worker die aufgelösten Feature-Dokumente als JSON-Aktionsdokument. Somit können PWA-Clients Features flexibel selbst ausführen, ohne die Tag-, Range- oder Gruppenauflösung zu verändern.

## AXX-Spezifikationen

AXX-Formate, Validierung und Mandanten-/Produktzuordnungen sind noch fachlich festzulegen. Sie dürfen erst aktiviert werden, wenn sie mit einem separaten URL- bzw. Feature-Schema dokumentiert und getestet wurden.

## Sicherheitsregeln

- Redirect-Ziele stammen ausschließlich aus geprüfter KV-Konfiguration.
- Der Worker akzeptiert nur `GET` und `HEAD`; andere Methoden liefern `405 Method Not Allowed`.
- Ungültige URL-Strukturen — insbesondere route-lose sechs-, acht- oder zehnstellige TAG-IDs und nicht erlaubte Routenpfadsegmente — sowie Feistel-/Cycle-Walk-Fehler, fehlende Ranges, fehlende Gruppen und ungültige Konfigurationen liefern einheitlich `404`. Die Bedingung „fehlende Ranges" gilt für den Default `RANGE_CHECK = "enforce"`; `tolerant` ignoriert `active`/`routes`, `off` überspringt den Index (siehe *Range-Check-Modus*).
- Alle Tag-Werte und Range-Grenzen werden als `BigInt` verarbeitet.
- Range-Keys sind vollständige kanonische Feistel-Ergebnisse und werden ohne weitere Transformation gesucht.
- Direkte Tag-Regeln, Range-Regeln und Gruppen-Regeln werden erst nach erfolgreicher Range-Bestätigung in dieser Priorität aufgelöst: Tag vor Range vor Gruppe. Im Modus `RANGE_CHECK = "off"` gilt die Kette ohne Range-Stufe (Tag vor Gruppe).
- Redirect-Templates stammen nur aus geprüfter serverseitiger Konfiguration und dürfen ausschließlich die dokumentierten Platzhalter verwenden.
- Signierte Redirects verwenden `REDIRECT_SIGNING_SECRET_S01`, eine auf 10 bis 300 Sekunden begrenzte TTL und binden Ziel, Feature und vollständigen Tag-Kontext per HMAC-SHA-256.
- Ein HMAC mit Ablaufzeit verhindert keine Wiederholung innerhalb seines Gültigkeitsfensters; echte Einmalverwendung liegt in der Verantwortung eines atomar arbeitenden Ziel-Backends.
- Die kanonischen Räume `I(L) = [36^(L-2), 36^L)` für die unterstützten geraden Längen sind global disjunkt; ein Tag darf daher in höchstens genau einer Range und einer Gruppe liegen.
- Änderungen am kryptographischen Format benötigen eine explizite Migrationsstrategie, weil alte ausgegebene Tags weiterhin decodierbar bleiben müssen.

## TAG-Darstellung: eine Achse `tag_type`

- `tag_routing.tag_type` ist der TAG-Typ: `redirect`, `text`, `content`, `lost-found`, `event`.
  `event` ist ein spezieller Content-Typ (Galerie/Dokumente wie `content`, eigene Panels),
  `lost-found` ebenfalls; beide gehoeren zur Familie `content`.
- `tag_ranges.tag_type` ist der Default-Typ einer Range (Config `tagType`).
- `tag_routing.tag_text` enthaelt je nach Typ die Ziel-URL (`redirect`) oder den
  Anzeigetext (`text`). Default: `https://<TAG_APP_ORIGIN>/info/<tagId>` bzw.
  `Willkommen bei TAG <tagId>`.
- Die Registry `tag_types` traegt `family`, `render_kind`, `panel_set`, `feature_key`
  und `label`; ein neuer Typ (z. B. `contact`) ist ein `INSERT`, kein Tabellenneubau.
- Die Standardseite `/info/<tagId>` zeigt Kennung, Erklaerung und fuenf Beispielziele;
  der Besitzer aendert die Weiterleitung im Account (`PATCH /api/v1/tags/{tagId}`, `tagText`).
- Der Redirect laeuft zunaechst in der TAG-App; spaeter uebernimmt der Edge-Router.

## TAG-Typ wechseln (undefiniert)

- `tag_type IS NULL` = undefiniert. Ein Typ-Wechsel ist nur ueber den Reset erlaubt.
- Der Reset loescht Inhalte und Dateien; Besitz, Tarif und Issuance bleiben.
- `PUT /api/v1/tags/{tagId}/type` nur aus undefiniert; Premium-Gate
  `TAG_TYPE_CHANGE_MODE` (`all` Staging, `premium` Produktion).
- Die Detailseite `/accounts/tags/{tagId}/type` waehlt den Typ und pflegt die
  typspezifischen Felder (`tag_details`).

## Account-Features: Pool und TAG

- `tag_accounts` (TAG-seitig) traegt `plan`/`status`/`valid_until`; die
  account-app bleibt unabhaengig.
- `tag_features` traegt Features mit `valid_from`/`valid_until` und
  `value`/`unit` – fuer einen Account (Pool) oder ein TAG (eigenes Limit).
- Pool + TAG: der Pool begrenzt die Summe aller TAGs, das TAG-Feature das
  einzelne TAG; `effective = min(tagLimit, poolRest)`.
- Staging: `TAG_ENTITLEMENTS_MODE=staging` (keine Grenzen, alle Accounts
  Premium).
