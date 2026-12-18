import { defineConfig } from "vite";
import { resolve } from "node:path";

/**
 * Vite baut ausschließlich die Client-Ressourcen (`site.ts` + `site.css`).
 * Das HTML entsteht im Build-Skript (`scripts/build.ts`), damit die Seite
 * statisch bleibt und `_headers`, `_redirects`, Sitemap und `healthz`
 * unverändert aus derselben Quelle kommen.
 *
 * Die Dateinamen sind bewusst gepinnt: `_headers` liefert `/assets/*` ein Jahr
 * `immutable` aus, und die Tests prüfen `site.<8 hex>.css|js`. Vites Standard
 * (`site-abc123.css`) würde beides brechen.
 */
const root = import.meta.dirname;

export default defineConfig({
  root,
  build: {
    outDir: "dist",
    /* `scripts/build.ts` leert `dist` selbst, bevor gerendert wird. */
    emptyOutDir: false,
    assetsDir: "assets",
    manifest: true,
    cssMinify: "esbuild",
    rollupOptions: {
      input: {
        site: resolve(root, "src/client/site.ts"),
      },
      output: {
        entryFileNames: "assets/site.[hash:8].js",
        chunkFileNames: "assets/[name].[hash:8].js",
        assetFileNames: (assetInfo) => {
          const name = assetInfo.names?.[0] ?? "";

          if (name.endsWith(".css")) {
            return "assets/site.[hash:8][extname]";
          }

          return "assets/[name].[hash:8][extname]";
        },
      },
    },
  },
});
