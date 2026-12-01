
# Refinement: Hybrid-Auslieferung & Caching für private Galerie-Medien (R2 + Worker)

## Ziel & Motivation

Die Auslieferung privater Galerie-Bilder für QR-Tags (z. B. Event-Galerien mit ~300+ Bildern und vielen gleichzeitigen Gästen) soll performant, kosteneffizient und ohne unnötige Datenbank- oder Signatur-Last umgesetzt werden.

Dabei trennen wir die Auslieferung konsequent nach Bildgröße und Zugriffsprofil:

* **Kleine Vorschaubilder (`small`):** Schnelle Auslieferung über geschützte Client-URLs mit Worker-Streaming und sauberem HTTP-Caching[cite: 2].
* **Große Ansichten & Downloads (`medium` / `original`):** Direkter Download aus Cloudflare R2 via zeitlich begrenzter Presigned URLs, um den Worker-Traffic zu entlasten[cite: 2].

---

## Architektur- & Umsetzungspunkte

### 1. Saubere Cache-Header (`Cache-Control`) für Thumbnails

* **Anforderung:** Wiederholte Aufrufe derselben `small`-Thumbnails dürfen nicht bei jedem Seitenwechsel oder Scrollvorgang bis zum Worker und R2 durchschlagen.
* **Umsetzung:**
  * Der Thumbnail-Endpunkt setzt geeignete `Cache-Control`-Header (z. B. `private, max-age=86400` oder abgestimmt auf die Session-/Event-Dauer) sowie `ETag` / `Last-Modified`.
  * Da bestehende Bild-IDs unveränderlich sind (kein Überschreiben, nur Hinzufügen/Löschen), können gecachte Thumbnails im Browser-/PWA-Cache bedenkenlos wiederverwendet werden.
  * Beim Galerie-Refresh gleicht der Client die aktuelle ID-Liste aus D1 ab und entfernt gelöschte IDs umgehend aus dem UI-State und lokalen Cache.

### 2. Schlanke Auth-Prüfung ohne D1-Query pro Bild

* **Anforderung:** Bei hunderten Thumbnails pro Galerie darf das Streaming kleiner Bilder keine D1-Datenbankabfrage pro Einzelbild auslösen[cite: 2].
* **Umsetzung:**
  * Der Thumbnail-Endpunkt (z. B. `/api/media/{tagId}/{mediaId}/small`) prüft die Berechtigung ausschließlich zustandslos im Arbeitsspeicher des Workers (über ein kryptografisch signiertes `HttpOnly`-Session-Cookie bzw. Token)[cite: 2].
  * Bei gültiger Berechtigung liest der Worker das Objekt direkt per R2-Binding (`env.BUCKET.get(key)`) und reicht den `ReadableStream` (`new Response(object.body)`) ohne Pufferung im RAM durch[cite: 2].
  * Der R2-Key folgt dem deterministischen Muster `/{big_endian_id}/{base36_id}/small.webp`, sodass kein zusätzlicher DB-Lookup für die Pfadauflösung nötig ist.

### 3. Direkte Presigned URLs für `medium` und `original`

* **Anforderung:** Große Bilddateien und Original-Downloads sollen nicht über den Worker gestreamt werden, um CPU-Zeit, Latenz und Bandbreite auf der API minimal zu halten[cite: 2].
* **Umsetzung:**
  * Große Varianten (`medium`, `original`) werden erst bei expliziter Nutzerinteraktion (z. B. Klick in die Vollbildansicht oder Download) angefordert[cite: 2].
  * Ein dedizierter API-Endpunkt prüft die Session und generiert eine zeitlich begrenzte R2 Presigned GET-URL[cite: 2].
  * Der Browser lädt die Datei anschließend direkt von R2 herunter[cite: 2].
  * Optional: Für häufig abgerufene `medium`-Ansichten kann die Presigned URL (oder Metadaten-Antwort) kurzzeitig im Worker-Cache (`caches.default`) gehalten werden, um wiederholtes Signieren zu vermeiden.

---

## Akzeptanzkriterien (Definition of Done)

- [ ] Beim Öffnen und Aktualisieren einer Galerie werden nur die Bild-IDs/Metadaten aus D1 geladen; bereits lokal vorhandene IDs lösen keinen erneuten Bild-Download aus.
- [ ] Gelöschte Bild-IDs verschwinden nach einem Refresh sofort aus der Galerie-Ansicht und dem lokalen Client-Speicher.
- [ ] `small`-Thumbnails werden per Lazy Loading über den geschützten Worker-Endpunkt gestreamt, ohne pro Bild eine D1-Abfrage auszuführen[cite: 2].
- [ ] Der Thumbnail-Endpunkt liefert valide `Cache-Control`-Header aus, sodass wiederholte Aufrufe aus dem Browser-Cache bedient werden.
- [ ] `medium`- und `original`-Bilder werden erst bei Bedarf über zeitlich begrenzte Presigned URLs direkt aus R2 geladen[cite: 2].
- [ ] Unberechtigte Requests (ohne gültige Session/Signatur) werden vom Worker mit `401`/`403` abgewiesen[cite: 3].


## Ergänzung: Edge-Cases (Client, Caching, Auth & R2/D1)

### 1. Galerie-Refresh & ID-/Cache-Abgleich

* **Gelöschte / versteckte / widerrufene Bilder:** Taucht eine `contentId` in der aktuellen Galerie-Antwort aus D1 nicht mehr auf, wird sie sofort aus dem UI-State und aus lokal gespeicherten Listen/Caches entfernt[cite: 1].
* **Reihenfolge (`display_order`) geändert:** Neue Reihenfolge aus der API-Antwort übernehmen, während bereits vorhandene URLs/Bilder lokal weiterverwendet werden[cite: 1].
* **Kein Überschreiben bestehender IDs:** Da bestehende Bild-IDs unveränderlich sind, müssen bereits bekannte IDs bei einem Refresh nicht neu heruntergeladen werden, solange sie noch in der Liste enthalten sind[cite: 1].
* **Gleichzeitige Uploads durch andere Gäste:** Bei einem Refresh werden nur neu hinzugekommene IDs ergänzt; bestehende Einträge bleiben erhalten[cite: 1].

### 2. Abgelaufene Presigned URLs (`medium` / `original`) & Cache-Misses

* **URL abgelaufen, aber Bild bereits lokal im Browser-/PWA-Cache:** Wird das Bild nicht neu vom Netz geladen, stört eine abgelaufene Signatur nicht[cite: 1].
* **Browser/Client fordert ein Bild neu an (`403 Forbidden` wegen abgelaufener Presigned URL):** Client fängt den Fehler ab (z. B. `onError` beim `<img>` oder beim Download-Call), fordert gezielt eine frische Presigned URL an und wiederholt den Abruf einmalig[cite: 1].
* **Presigned URL läuft fast ab:** Optional mit Puffer (`expiresAt` prüfen) erneuern, wenn ein Bild erneut angefragt werden soll[cite: 1].

### 3. Auth- & Session-Edge-Cases am Thumbnail-Worker (`small`)

* **Fehlendes, abgelaufenes oder ungültiges Session-Cookie/Token:** Worker lehnt den Request sofort mit `401` bzw. `403` ab, bevor ein R2-Read (`env.BUCKET.get`) erfolgt.
* **Client-Retry-Schleifen bei `401`/`403`:** Bei abgelehnter Auth darf der Client nicht in einer Endlosschleife neue Thumbnail-Requests abfeuern, sondern zeigt einen klaren Hinweiszustand / triggert ggf. einmalig einen Re-Auth- oder Refresh-Flow.
* **Objekt in R2 nicht gefunden (`404` / `null`):** Falls ein Eintrag noch kurzzeitig im Client/Cache liegt, das Objekt in R2 aber bereits entfernt wurde, gibt der Worker sauber `404` zurück und der Client bereinigt die lokale ID.

### 4. Netzwerk- & Event-Last-Edge-Cases (z. B. 100+ Gäste)

* **Schlechtes WLAN / Mobilfunk auf Events:** Lazy Loading (`loading="lazy"` bzw. Viewport-Vorlauf) verhindert, dass alle ~300 `small`-Bilder gleichzeitig angefordert werden; die App-Shell bleibt über den Service Worker (Vite PWA) startfähig.
* **Schnelles Scrollen:** Nur Bilder im sichtbaren Bereich bzw. Vorlaufbereich werden angefordert; `aspect-ratio`/Dimensionen verhindern Layout-Sprünge beim Nachladen.
* **Edge-Cache-TTL vs. aktive Invalidierung:** Bei Änderungen (Upload/Löschen) gezielt invalidieren/erneuern und zusätzlich eine sinnvolle TTL setzen, damit veraltete Galerie-Antworten nicht dauerhaft kleben bleiben[cite: 1, 3].
