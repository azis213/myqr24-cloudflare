#!/usr/bin/env node
/**
 * Erzeugt die PNG-Fassungen der Marke aus `public/brand/icon.svg`.
 *
 * Die PNGs sind eingecheckt; der Build kopiert sie nur. Dieses Skript läuft
 * deshalb **nicht** im Build, sondern nur nach einer Änderung am SVG:
 *
 *   npm run brand:assets --workspace=@myqr24/home-app
 *
 * `sharp` wird aus dem Workspace-Root aufgelöst (dort über `wrangler`
 * vorhanden). Fehlt es, nennt das Skript den Installationsbefehl und endet
 * mit Exit-Code 1 – die eingecheckten PNGs bleiben unverändert gültig.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.mjs";

const BRAND = join(APP_ROOT, "public", "brand");

/** @type {{ file: string, size: number }[]} */
const TARGETS = [
  { file: "qr-icon-192.png", size: 192 },
  { file: "qr-icon-512.png", size: 512 },
];

async function loadSharp() {
  try {
    const module = await import("sharp");

    return module.default;
  } catch {
    console.error(
      "sharp fehlt. Installation: npm i -D sharp --workspace=@myqr24/home-app",
    );

    process.exitCode = 1;

    return null;
  }
}

const sharp = await loadSharp();

if (sharp !== null) {
  const svg = await readFile(join(BRAND, "icon.svg"));

  for (const target of TARGETS) {
    /* density 72 = 192 px aus dem 192er-viewBox; höhere Ziele skalieren mit. */
    const density = Math.round((72 * target.size) / 192);
    const png = await sharp(svg, { density })
      .resize(target.size, target.size)
      .png({ compressionLevel: 9 })
      .toBuffer();

    await writeFile(join(BRAND, target.file), png);
    console.log(`  ${target.file}  ${(png.byteLength / 1024).toFixed(1)} KB`);
  }

  console.log("Marken-PNGs neu erzeugt.");
}
