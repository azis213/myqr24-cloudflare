#!/usr/bin/env node
/**
 * Erzeugt die myQR24-App-Icons zentral aus dem Design-Master.
 *
 * Quelle:  `../assets/MyQR24-App-Icon-Master.png` (quadratisch, Alpha; die
 *          abgerundete Kachel füllt die Datei nahezu vollständig – die
 *          Kachelgrenzen werden im Alpha-Kanal gemessen, damit ein neuer
 *          Export nicht beschnitten wird).
 * Ziel:    `../gen-icons/` – genau die fünf Dateien, die beide Apps erhalten.
 *
 *   qr-icon-192.png          Manifest `any`, Favicon, Kopfzeile (Alpha bleibt)
 *   qr-icon-512.png          Manifest `any` (Alpha bleibt)
 *   qr-icon-1024.png         Quelle/Pressemappe, nicht im Precache (Alpha bleibt)
 *   apple-touch-icon-180.png iOS-Homescreen (ohne Alpha)
 *   maskable-512.png         Android-Maske, randlos (ohne Alpha)
 *
 * Die Apps kennen nur diese Dateinamen; die Verteilung erfolgt über
 * `sync-icons.mjs` (siehe README.md in diesem Ordner).
 *
 * Aufruf (aus dem Repository-Wurzelverzeichnis):
 *   npm run icons:gen
 *   node docs/50-Design/app-icons/scripts/make-icons.mjs
 *   … --maskable-scale=0.92   (Maskable kleiner skalieren, 0.5 … 1.0)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(SCRIPT_DIR, "..");
const SOURCE = join(ROOT, "assets", "MyQR24-App-Icon-Master.png");
const OUT_DIR = join(ROOT, "gen-icons");

/** Randfarbe für flachgelegte Fassungen (iOS/Maskable). */
const BACKDROP = "#0A2540";
/**
 * Motivgröße im maskable-Icon. 1.0 = randlos: Die Kachel füllt das Icon, die
 * Launcher-Maske schneidet die Ränder (und damit die Klammernspitzen) ab.
 * Über `--maskable-scale=…` bzw. `MASKABLE_SCALE` verkleinerbar.
 */
const DEFAULT_MASKABLE_SCALE = 1;
const MIN_MASKABLE_SCALE = 0.5;
const MAX_MASKABLE_SCALE = 1;

const args = process.argv.slice(2);

/**
 * Liest die maskable-Skalierung: `--maskable-scale=0.92`,
 * `--maskable-scale 0.92` oder Env `MASKABLE_SCALE`; Default 1.0 (randlos).
 */
function readMaskableScale() {
  const inline = args.find((arg) => arg.startsWith("--maskable-scale="));
  const index = args.indexOf("--maskable-scale");
  const raw = inline
    ? inline.slice("--maskable-scale=".length)
    : index === -1
      ? (process.env.MASKABLE_SCALE ?? "")
      : (args[index + 1] ?? "");

  if (raw === "") {
    return DEFAULT_MASKABLE_SCALE;
  }

  const value = Number.parseFloat(raw);

  if (
    !Number.isFinite(value) ||
    value < MIN_MASKABLE_SCALE ||
    value > MAX_MASKABLE_SCALE
  ) {
    console.error(
      `Ungültige maskable-Skalierung "${raw}" (erlaubt ${MIN_MASKABLE_SCALE} … ${MAX_MASKABLE_SCALE}).`,
    );
    process.exit(1);
  }

  return value;
}

const MASKABLE_SCALE = readMaskableScale();
/**
 * PNG-Ausgabe: verlustfrei, maximale Kompression.
 *
 * sharp/libvips erzeugt daraus Palette-PNGs (Farbtyp 3) mit `tRNS`-Alpha. Das
 * ist hier gewollt: 3–5× kleiner als RGBA, und `tRNS` trägt **pro Palette-
 * Eintrag** einen Alpha-Wert – die weichen Kanten der abgerundeten Kachel
 * bleiben also erhalten. Die Prüfskripte erkennen Transparenz deshalb über
 * `tRNS`, nicht nur über Farbtyp 6.
 */
const PNG_OPTIONS = { compressionLevel: 9, effort: 10 };
/** Alpha-Schwelle, ab der ein Pixel als Motiv gilt. */
const ALPHA_THRESHOLD = 8;

async function loadSharp() {
  try {
    const module = await import("sharp");

    return module.default;
  } catch {
    console.error(
      "sharp fehlt. Installation im Repository-Wurzelverzeichnis: npm i -D sharp",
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

const sharp = await loadSharp();

if (sharp !== null) {
  const master = await readFile(SOURCE);
  const bounds = await tileBounds(sharp, master);

  await mkdir(OUT_DIR, { recursive: true });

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

    await writeFile(join(OUT_DIR, name), buffer);
    console.log(`  ${name.padEnd(26)} ${(buffer.byteLength / 1024).toFixed(1)} KB`);
  };

  /* Manifest-Icons `any`, Favicon und Quelle: Kachel mit transparenten Ecken. */
  for (const size of [192, 512, 1024]) {
    await write(`qr-icon-${size}.png`, full(size));
  }

  /* iOS: ohne Alpha, Ecken mit weichem Eigenmotiv gefüllt. */
  const appleSize = 180;
  await write(
    "apple-touch-icon-180.png",
    sharp(await backdrop(appleSize, 15))
      .composite([{ input: await tile().resize(appleSize, appleSize).toBuffer() }])
      .removeAlpha(),
  );

  /* Android-Maske: randlos (Default) bzw. konfiguriert skaliert, ohne Alpha. */
  const maskSize = 512;
  const inner = Math.round(maskSize * MASKABLE_SCALE);
  const offset = Math.round((maskSize - inner) / 2);

  console.log(
    `  maskable-Skalierung: ${(MASKABLE_SCALE * 100).toFixed(0)} %${MASKABLE_SCALE === 1 ? " (randlos)" : ""}`,
  );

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

  console.log(`App-Icons neu erzeugt: ${OUT_DIR}`);
}
