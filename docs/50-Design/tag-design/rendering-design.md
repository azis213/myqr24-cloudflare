
Implementiere ein modulares, komponierbares Renderer-System für meine TypeScript-App mit Cloudflare-Backend (Workers, R2, optional KV/D1).

### Ziel & Leitplanken

1. **Start im App-Bundle (Phase 1):** Die Renderer liegen zunächst als Teil der App vor und werden beim App-Deploy mit ausgeliefert. Das Mapping erfolgt zunächst im Code/Config (statische Registry), ohne dass R2/KV zwingend aktiv sein muss.
2. **Komposition statt Monolithen:** Kein „ein Renderer pro TAG“, sondern:
   - **TAG-Shell / Layout-Rezepte** (z. B. `content`, `lost-and-found`, `maintenance`, `event`), die Slots/Reihenfolge, gemeinsamen `tagContext`, Theme/Varianten und Fehler-Fallbacks koordinieren.
   - **Element-Renderer** (z. B. `header`, `gallery`, `schedule-table`, `document-list`, `lost-and-found-status`, `maintenance-log`), die dieselben Typen über TAGs hinweg konsistent wiederverwenden (Spezialisierung über `variant` und Props, nicht durch Kopieren).
3. **Saubere Trennung:**
   - Renderer-Code ist grundsätzlich **public** (keine Secrets, keine Auth-Logik in den Renderern).
   - Im TAG steht primär der Typ (`type`); Element-Einträge haben `kind`/Renderer-Typ und optional `variant` sowie optionale `capabilities`/Flags (UX-Hinweis; echte Berechtigungen & Auth/Session/Token prüft immer das Backend).
4. **Erweiterbarkeit auf R2 + Manifest (Phase 2, konfigurierbar):**
   - Definiere eine einheitliche `RendererRegistry`-Schnittstelle (In-App-Provider als Default, Remote-Loader-Provider für R2/CDN als Option).
   - Konfigurierbares R2-Prefix (z. B. über Env/Config, Default `renderers/`, gehashte Artefakte `<kind>.<hash>.js` mit `Content-Type: application/javascript; charset=utf-8`, `X-Content-Type-Options: nosniff` und `immutable`-Cache nur auf Hash-URLs).
   - Optionaler Manifest-/Routing-Resolver hinter einer Adapter-Schnittstelle, der **KV** (globales/typbasiertes Mapping) oder **D1** (relational/mandanten-/feature-bezogen) anbinden kann – inkl. optionalem Pinning pro Element/Tag (Override vor zentralem Mapping).

### Konkrete Aufgaben

1. **Typen & Vertrag (Shared):**
   - `TagPayload` (`id`, `type`, `slots`/`elements`, optional `pinnedRendererVersions`).
   - `ElementSpec` (`id`, `kind`, `variant?`, `data`, `capabilities?`).
   - `RendererModule` (`mount(container, props)` / `update` / `unmount` oder passend zum bestehenden UI-Framework).
2. **TAG-Shell & Rezepte:**
   - Implementiere Presets für `content`, `lost-and-found`, `maintenance` und `event` sowie einen Fallback-Renderer bei fehlendem/defektem Modul.
3. **Registry & Loader:**
   - Baue die In-App-Registry und den vorbereiteten Remote-Loader (dynamisches `import()` mit Fallback auf In-App-Renderer).
   - Dokumentiere kurz, wie CSP (`script-src`, ggf. `connect-src`) und CORS für den späteren R2-Host ergänzt werden müssen.
4. **Optionaler Backend-/Manifest-Adapter (Worker):**
   - Lege ein kleines Interface `RendererManifestProvider` mit Stubs/Adaptern für **KV** und **D1** an (inkl. Cache-freundlicher Auflösung und Dokumentation, wann KV vs. D1 sinnvoll ist).

### Arbeitsweise in VS Code

- Passe dich an die bestehende Repo-/Ordnerstruktur und bestehende Konventionen (z. B. `wrangler.jsonc`/`wrangler.toml`, TypeScript, Bundler) an.
- Halte Änderungen minimal, gut typisiert und erkläre am Ende kurz, welche Dateien angelegt/geändert wurden und wie der Wechsel von Phase 1 (App-Bundle) auf Phase 2 (R2 + KV/D1) aktiviert wird.
