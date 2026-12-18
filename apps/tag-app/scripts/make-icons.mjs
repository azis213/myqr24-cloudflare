#!/usr/bin/env node
/**
 * Erzeugt die PWA-Icons der TAG-App aus dem Design-Master.
 *
 * Master: `doc/assets/MyQR24-Design/MyQR24-Icon-1024.png`
 *   – quadratisch mit Alpha; die abgerundete Kachel füllt die Datei nahezu
 *     vollständig. Die Kachelgrenzen werden aus dem Alpha-Kanal **gemessen**
 *     (keine festen Pixelwerte), damit ein neuer Export nicht beschnitten wird.
 *
 * Ausgaben in `public/` (dort liegen sie im Pages-Deployment und im PWA-Scope):
 *
 *   qr-icon-192.png          Manifest-Icon `any`, Alpha bleibt
 *   qr-icon-512.png          Manifest-Icon `any`, Alpha bleibt
 *   qr-icon.png              Quelle/Pressemappe, nicht im Precache
 *   apple-touch-icon-180.png iOS-Homescreen, ohne Alpha
 *   maskable-512.png         Android-Maske: Motiv auf 80 %, ohne Alpha
 *
 * Warum maskable auf 80 %: Android verlangt Inhalte innerhalb von 80 % des
 * Canvas (Safe-Zone-Radius 40 %). Bei 80 % Skalierung kann das Motiv auf exakt
 * runden Launcher-Masken minimal angeschnitten werden (bewusst akzeptiert).
 *
 * Gleiche Logik wie `apps/home-app/scripts/make-brand-assets.ts` – beide Apps
 * müssen dieselben Dateien erzeugen.
 *
 * Aufruf:
 *   npm run icons
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(APP_ROOT, "doc", "assets", "MyQR24-Design", "MyQR24-Icon-1024.png");
const PUBLIC = join(APP_ROOT, "public");

/** Randfarbe für flachgelegte Fassungen (iOS/Maskable). */
const BACKDROP = "#0A2540";
/** Motivgröße im maskable-Icon. */
const MASKABLE_SCALE = 0.8;
/** PNG-Ausgabe: verlustfrei, maximale Kompression. */
const PNG_OPTIONS = { compressionLevel: 9, effort: 10 };
/** Alpha-Schwelle, ab der ein Pixel als Motiv gilt. */
const ALPHA_THRESHOLD = 8;

async function loadSharp() {
  try {
    const module = await import("sharp");

    return module.default;
  } catch {
    console.error(
      "sharp fehlt. Installation: npm i -D sharp --workspace=@myqr24/tag-app",
    );

    process.exitCode = 1;

    return null;
  }
}

/** Misst die Kachel über den Alpha-Kanal (Bounding-Box). */
async function tileBounds(sharp, buffer) {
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
      if (data[(y * width + x) * channels + 3] > ALPHA_THRESHOLD) {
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

const sharp = await loadSharp();

if (sharp !== null) {
  const master = await readFile(SOURCE);
  const bounds = await tileBounds(sharp, master);

  console.log(
    `  Master ${bounds.width}x${bounds.height} px, Rand links ${bounds.left} / oben ${bounds.top}`,
  );

  /** Kachel ohne transparenten Rand. */
  const tile = () => sharp(master).extract(bounds);

  /** Ganze Datei, proportional in ein Quadrat (transparente Ränder bleiben). */
  const full = (size) =>
    sharp(master).resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });

  /**
   * Opaquer Hintergrund aus dem eigenen Motiv: unscharf hochskaliert, damit die
   * transparenten Kachelecken ohne harten Farbrand gefüllt werden.
   */
  const backdrop = async (size, sigma) =>
    sharp(master)
      .flatten({ background: BACKDROP })
      .extract(bounds)
      .resize(size, size)
      .blur(sigma)
      .toBuffer();

  const write = async (name, pipeline) => {
    const buffer = await pipeline.png(PNG_OPTIONS).toBuffer();

    await writeFile(join(PUBLIC, name), buffer);
    console.log(`  ${name.padEnd(26)} ${(buffer.byteLength / 1024).toFixed(1)} KB`);
  };

  /* Manifest-Icons `any`: Kachel mit transparenten Ecken, Alpha bleibt. */
  for (const size of [192, 512]) {
    await write(`qr-icon-${size}.png`, full(size));
  }

  /* Quelle und Pressemappe: Master 1:1, nur neu komprimiert. */
  await write("qr-icon.png", sharp(master));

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

  console.log("PWA-Icons neu erzeugt.");
}
