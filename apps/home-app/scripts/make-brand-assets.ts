#!/usr/bin/env node
/**
 * Erzeugt die Marken-PNGs der home-app aus dem Design-Master.
 *
 * Master: `assets/Desing/MyQR24_APP_ICON_1024.png`
 *   – quadratisch mit Alpha; die abgerundete Kachel füllt die Datei nahezu
 *     vollständig. Die Kachelgrenzen werden aus dem Alpha-Kanal **gemessen**
 *     (keine festen Pixelwerte), damit ein neuer Export nicht beschnitten wird.
 *     Es ist dieselbe Datei wie in der TAG-App.
 *
 * Ausgaben in `public/brand/` (im Build unverändert nach `dist/brand/` kopiert):
 *
 *   qr-icon-192.png          Favicon, Kopfzeile/Footer, Manifest `any`
 *   qr-icon-512.png          Manifest `any`
 *   apple-touch-icon-180.png iOS-Homescreen, ohne Alpha
 *   maskable-512.png         Android-Maske: Motiv auf 80 %, ohne Alpha
 *   app-icon-1024.png        Quelle/Pressemappe, nicht im Seitenaufruf
 *
 * Kein Vektor: `icon.svg` gibt es bewusst nicht mehr, damit Header und
 * App-Icon dasselbe Motiv zeigen.
 *
 * Gleiche Logik wie `apps/tag-app/scripts/make-icons.mjs` – beide Apps müssen
 * dieselben Dateien erzeugen.
 *
 * Aufruf:
 *   npm run brand:assets
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import sharp, { type Sharp } from "sharp";

import { APP_ROOT } from "../src/site.ts";

const MASTER = join(APP_ROOT, "assets", "Desing", "MyQR24_APP_ICON_1024.png");
const BRAND = join(APP_ROOT, "public", "brand");

/** Randfarbe für flachgelegte Fassungen (iOS/Maskable). */
const BACKDROP = "#0A2540";
/** Motivgröße im maskable-Icon. */
const MASKABLE_SCALE = 0.8;
/** PNG-Ausgabe: verlustfrei, maximale Kompression. */
const PNG_OPTIONS = { compressionLevel: 9, effort: 10 };
/** Alpha-Schwelle, ab der ein Pixel als Motiv gilt. */
const ALPHA_THRESHOLD = 8;

interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Misst die Kachel über den Alpha-Kanal (Bounding-Box). */
async function tileBounds(buffer: Buffer): Promise<Bounds> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * channels + 3] ?? 0;

      if (alpha > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < 0) {
    throw new Error("Der Master ist vollständig transparent – falsche Datei?");
  }

  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

const master = await readFile(MASTER);
const bounds = await tileBounds(master);

console.log(
  `  Master ${bounds.width}x${bounds.height} px, Rand links ${bounds.left} / oben ${bounds.top}`,
);

/** Kachel ohne transparenten Rand. */
const tile = () => sharp(master).extract(bounds);

/** Ganze Datei, proportional in ein Quadrat (transparente Ränder bleiben). */
const full = (size: number) =>
  sharp(master).resize(size, size, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });

/**
 * Opaquer Hintergrund aus dem eigenen Motiv: unscharf hochskaliert, damit die
 * transparenten Kachelecken ohne harten Farbrand gefüllt werden.
 */
async function backdrop(size: number, sigma: number): Promise<Buffer> {
  return sharp(master)
    .flatten({ background: BACKDROP })
    .extract(bounds)
    .resize(size, size)
    .blur(sigma)
    .toBuffer();
}

async function write(name: string, pipeline: Sharp): Promise<void> {
  const buffer = await pipeline.png(PNG_OPTIONS).toBuffer();

  await writeFile(join(BRAND, name), buffer);
  console.log(`  ${name.padEnd(26)} ${(buffer.byteLength / 1024).toFixed(1)} KB`);
}

/* Manifest-Icons und Kopfzeile: Kachel mit transparenten Ecken, Alpha bleibt. */
for (const size of [192, 512]) {
  await write(`qr-icon-${size}.png`, full(size));
}

/* Quelle und Pressemappe: Master 1:1, nur neu komprimiert. */
await write("app-icon-1024.png", sharp(master));

/* iOS: ohne Alpha, Ecken mit weichem Eigenmotiv gefüllt. */
const appleSize = 180;
await write(
  "apple-touch-icon-180.png",
  sharp(await backdrop(appleSize, 15))
    .composite([{ input: await tile().resize(appleSize, appleSize).toBuffer() }])
    .removeAlpha(),
);

/* Android-Maske: Motiv auf 80 %, zentriert, ohne Alpha. */
const maskSize = 512;
const inner = Math.round(maskSize * MASKABLE_SCALE);
const offset = Math.round((maskSize - inner) / 2);

await write(
  "maskable-512.png",
  sharp(await backdrop(maskSize, 40))
    .composite([
      {
        input: await tile().resize(inner, inner).toBuffer(),
        left: offset,
        top: offset,
      },
    ])
    .removeAlpha(),
);

console.log("Marken-PNGs neu erzeugt.");
