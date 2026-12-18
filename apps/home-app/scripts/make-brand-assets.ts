#!/usr/bin/env node
/**
 * Erzeugt die PNG-Fassungen der Marke aus `public/brand/icon.svg`.
 *
 * Die PNGs sind eingecheckt; der Build kopiert sie nur. Dieses Skript läuft
 * deshalb **nicht** im Build, sondern nur nach einer Änderung am SVG:
 *
 *   npm run brand:assets --workspace=@myqr24/home-app
 *
 * Erzeugt werden die Installationsgrößen (192/512), das Apple-Touch-Icon (180),
 * die Quelldatei für Presse/OG (1024) und optional eine Maskable-Fassung mit
 * Safe-Zone. `sharp` wird aus dem Workspace-Root aufgelöst (dort über
 * `wrangler` vorhanden).
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import sharp from "sharp";

import { APP_ROOT } from "../src/site.ts";

const BRAND = join(APP_ROOT, "public", "brand");

interface Target {
  file: string;
  size: number;
}

const TARGETS: Target[] = [
  { file: "qr-icon-192.png", size: 192 },
  { file: "qr-icon-512.png", size: 512 },
  { file: "apple-touch-icon-180.png", size: 180 },
  { file: "app-icon-1024.png", size: 1024 },
];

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
