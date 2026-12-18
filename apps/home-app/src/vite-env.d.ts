/**
 * Typdeklarationen von Vite für Importe von Assets.
 *
 * `src/client/site.ts` importiert `../styles/site.css`, damit Vite CSS und
 * JavaScript in einem Lauf bündelt. Ohne diese Referenz kennt TypeScript den
 * Import nicht und meldet `TS2307: Cannot find module '../styles/site.css'`.
 *
 * `vite/client` deklariert `*.css`, `*.svg`, `import.meta.env` und `hot`.
 */
/// <reference types="vite/client" />
