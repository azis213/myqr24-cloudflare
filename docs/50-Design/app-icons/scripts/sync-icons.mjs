#!/usr/bin/env node
/**
 * Verteilt die zentral erzeugten App-Icons in die Anwendungen.
 *
 * Quelle: `../gen-icons/` (erzeugt von `make-icons.mjs`).
 * Ziele:  `apps/home-app/public/brand/` und `apps/tag-app/public/`.
 *
 * Die Apps enthalten danach ausschließlich diese fünf PNGs – keine
 * Design-Vorlagen, keine Generierungsskripte, keine Pfadabhängigkeit zu
 * `docs/`. Aktualisiert wird nur auf Zuruf.
 *
 * Aufruf (aus dem Repository-Wurzelverzeichnis):
 *   npm run icons:sync                 alle Apps kopieren
 *   npm run icons:sync -- --target tag   nur eine App
 *   npm run icons:check                nur prüfen (Exitcode 1 bei Abweichung)
 *   npm run icons:sync -- --gen        vorher neu erzeugen
 */
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO = join(SCRIPT_DIR, "..", "..", "..", "..");
const SOURCE_DIR = join(SCRIPT_DIR, "..", "gen-icons");

/** Erwartete Dateien inklusive Größe und Alpha-Regel. */
const ICONS = [
  { file: "qr-icon-192.png", size: 192, alpha: true },
  { file: "qr-icon-512.png", size: 512, alpha: true },
  { file: "qr-icon-1024.png", size: 1024, alpha: true },
  { file: "apple-touch-icon-180.png", size: 180, alpha: false },
  { file: "maskable-512.png", size: 512, alpha: false },
];

/** Namen aus früheren Fassungen, die in den Apps nicht mehr vorkommen dürfen. */
const LEGACY_FILES = ["qr-icon.png", "app-icon-1024.png"];

const TARGETS = {
  home: join(REPO, "apps", "home-app", "public", "brand"),
  tag: join(REPO, "apps", "tag-app", "public"),
};

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const generateFirst = args.includes("--gen");
const targetIndex = args.indexOf("--target");
const target = targetIndex === -1 ? "all" : (args[targetIndex + 1] ?? "all");

if (target !== "all" && !(target in TARGETS)) {
  console.error(`Unbekanntes Ziel "${target}" (erlaubt: all, home, tag).`);
  process.exit(1);
}

/** Liest Breite, Höhe und Farbtyp aus dem IHDR-Chunk (Farbtyp 6 = RGBA). */
function pngHeader(buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  for (let index = 0; index < signature.length; index += 1) {
    if (buffer[index] !== signature[index]) {
      return null;
    }
  }

  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    colorType: buffer[25] ?? -1,
  };
}

/**
 * Erkennt Transparenz korrekt: RGBA/Graustufen-Alpha über den Farbtyp, Palette
 * (Farbtyp 3) über einen vorhandenen `tRNS`-Chunk.
 */
function hasTransparency(buffer) {
  const header = pngHeader(buffer);

  if (header === null) {
    return false;
  }

  if (header.colorType === 6 || header.colorType === 4) {
    return true;
  }

  if (header.colorType !== 3) {
    return false;
  }

  let offset = 8;

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);

    if (type === "tRNS") {
      return true;
    }

    if (type === "IDAT" || type === "IEND") {
      return false;
    }

    offset += 12 + length;
  }

  return false;
}

const failures = [];

if (generateFirst) {
  await import(new URL("./make-icons.mjs", import.meta.url).href);
}

/* ---------------------------------------------------------------- Quelle prüfen */

const sources = new Map();

for (const icon of ICONS) {
  const file = join(SOURCE_DIR, icon.file);

  if (!existsSync(file)) {
    failures.push(`Quelle fehlt: ${icon.file} (npm run icons:gen)`);
    continue;
  }

  const buffer = await readFile(file);
  const header = pngHeader(buffer);

  if (header === null) {
    failures.push(`Quelle ist kein PNG: ${icon.file}`);
    continue;
  }

  if (header.width !== icon.size || header.height !== icon.size) {
    failures.push(
      `Quelle ${icon.file}: ${header.width}x${header.height} statt ${icon.size}x${icon.size}`,
    );
  }

  const hasAlpha = hasTransparency(buffer);

  if (hasAlpha !== icon.alpha) {
    failures.push(
      `Quelle ${icon.file}: ${hasAlpha ? "Alpha vorhanden" : "Alpha fehlt"} (erwartet: ${icon.alpha ? "mit" : "ohne"})`,
    );
  }

  sources.set(icon.file, buffer);
}

/* ------------------------------------------------------------ Ziele abgleichen */

const selected = target === "all" ? Object.keys(TARGETS) : [target];

for (const name of selected) {
  const directory = TARGETS[name];

  if (!checkOnly) {
    await mkdir(directory, { recursive: true });
  }

  for (const legacy of LEGACY_FILES) {
    if (existsSync(join(directory, legacy))) {
      if (checkOnly) {
        failures.push(`${name}: veralteter Dateiname ${legacy}`);
      } else {
        const { rm } = await import("node:fs/promises");
        await rm(join(directory, legacy), { force: true });
        console.log(`  ${name}: ${legacy} entfernt`);
      }
    }
  }

  for (const icon of ICONS) {
    const source = sources.get(icon.file);
    const destination = join(directory, icon.file);

    if (source === undefined) {
      continue;
    }

    const current = existsSync(destination) ? await readFile(destination) : null;

    if (current !== null && current.equals(source)) {
      console.log(`  ${name}: ${icon.file} aktuell`);
      continue;
    }

    if (checkOnly) {
      failures.push(`${name}: ${icon.file} ${current === null ? "fehlt" : "weicht ab"}`);
      continue;
    }

    await copyFile(join(SOURCE_DIR, icon.file), destination);
    console.log(`  ${name}: ${icon.file} ${current === null ? "angelegt" : "aktualisiert"}`);
  }
}

/* ---------------------------------------------------------------------- Ergebnis */

if (failures.length > 0) {
  console.error("");
  console.error(checkOnly ? "Icon-Abgleich fehlgeschlagen:" : "Icon-Verteilung unvollständig:");

  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }

  process.exit(1);
}

if (checkOnly) {
  console.log("Icons sind in allen geprüften Apps aktuell.");
} else {
  console.log("Icons verteilt.");
}
