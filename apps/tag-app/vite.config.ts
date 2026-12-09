import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Lokale Docker-Brücke zwischen TAG-App und TAG Application API.
 *
 * In der Cloudflare-Bereitstellung ist `app-staging.myqr24.com` eine
 * Worker-Custom-Domain (`workers/app-edge.ts`): PWA und `/api/*` liegen unter
 * derselben Origin, deshalb gibt es dort kein CORS und das
 * `HttpOnly`-Session-Cookie (`Path=/api`, `SameSite=Strict`, `Secure`) gilt
 * automatisch für die API.
 *
 * Lokal (Vite-Dev-Server bzw. Vorschau) existiert diese Fassade nicht. Der
 * Proxy bildet sie nach: `/api/*` geht an die Application API, alles andere
 * liefert Vite. Damit läuft derselbe Frontend-Code ohne absolute API-URLs, und
 * `Set-Cookie` bleibt auf der Browser-Origin (`localhost:5173` bzw.
 * `localhost:4174`). Im Container zeigt das Ziel auf `http://tag-app-api:8787`
 * (siehe `test/10-test-local/compose.yaml`), auf dem Host auf Port 8787.
 */
const apiProxyTarget = process.env.TAG_APP_API_PROXY_TARGET ?? "http://127.0.0.1:8787";

const apiProxy = {
  "/api": {
    target: apiProxyTarget,
    // Der Host-Header bleibt der des Browsers: die API prüft keine Origin, und
    // das Cookie gehört zur Proxy-Origin, nicht zur internen Container-Adresse.
    changeOrigin: false,
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: apiProxy,
  },
});
