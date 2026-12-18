import { describe, expect, it } from "vitest";

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.ts";

/**
 * Regressionstest für die Marken-Icons der baubaren Seite.
 *
 * Die Icons werden zentral in `docs/50-Design/app-icons` erzeugt und per
 * `npm run icons:sync` nach `public/brand/` übernommen. Die App kennt keine
 * Design-Quelle und keinen Generierungsschritt.
 *
 * Geprüft wird: deklarierte Manifest-Icons, echte PNGs in der deklarierten
 * Größe, kein Alpha für `maskable`/Apple-Touch, kein `icon.svg` mehr – und die
 * kurze Cache-Dauer für `/brand/*` (feste Dateinamen, keine Hashes).
 */

const DIST = join(APP_ROOT, "dist");
const BRAND = join(DIST, "brand");

const manifest = JSON.parse(readFileSync(join(DIST, "manifest.webmanifest"), "utf8"));

/** Liest Breite, Höhe und Farbtyp aus dem IHDR-Chunk (Farbtyp 6 = RGBA). */
function pngHeader(file) {
  const bytes = readFileSync(join(BRAND, file));
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  signature.forEach((value, index) => {
    expect(bytes[index], `${file}: keine PNG-Signatur`).toBe(value);
  });

  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25] ?? -1,
  };
}

/**
 * Transparenz korrekt erkennen: Farbtyp 4/6 oder Palette (3) mit `tRNS`-Chunk.
 */
function hasTransparency(bytes) {
  const colorType = bytes[25] ?? -1;

  if (colorType === 4 || colorType === 6) {
    return true;
  }

  if (colorType !== 3) {
    return false;
  }

  let offset = 8;

  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);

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

describe("Marken-Icons", () => {
  it("deklariert 192 und 512 für 'any' sowie ein maskable Icon", () => {
    const icons = manifest.icons ?? [];
    const sizes = icons
      .filter((icon) => (icon.purpose ?? "any").includes("any"))
      .map((icon) => icon.sizes);

    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(icons.some((icon) => (icon.purpose ?? "").includes("maskable"))).toBe(true);
  });

  it("liefert echte PNGs in der deklarierten Größe", () => {
    for (const icon of manifest.icons ?? []) {
      const file = icon.src.replace(/^\/brand\//, "");

      expect(existsSync(join(BRAND, file)), `${icon.src} fehlt in dist/brand`).toBe(true);

      const header = pngHeader(file);
      const [width, height] = icon.sizes.split("x").map(Number);

      expect(header.width, icon.src).toBe(width);
      expect(header.height, icon.src).toBe(height);
    }
  });

  it("maskable und Apple-Touch sind deckend, die übrigen Icons transparent", () => {
    for (const file of ["maskable-512.png", "apple-touch-icon-180.png"]) {
      expect(hasTransparency(readFileSync(join(BRAND, file))), `${file} hat Transparenz`).toBe(false);
    }

    for (const file of ["qr-icon-192.png", "qr-icon-512.png", "qr-icon-1024.png"]) {
      expect(hasTransparency(readFileSync(join(BRAND, file))), `${file} ohne Transparenz`).toBe(true);
    }
  });

  it("verwendet kein SVG-Icon mehr und bindet die PNGs ein", () => {
    const html = readFileSync(join(DIST, "de", "index.html"), "utf8");

    expect(html).not.toContain("/brand/icon.svg");
    expect(html).toContain('src="/brand/qr-icon-192.png"');
    expect(html).toContain('href="/brand/apple-touch-icon-180.png"');
  });

  it("liefert /brand/* mit kurzer Cache-Dauer aus (feste Dateinamen)", () => {
    const headers = readFileSync(join(DIST, "_headers"), "utf8");
    const brandBlock = headers.slice(headers.indexOf("/brand/*"));

    expect(brandBlock).toContain("max-age=604800");
    expect(brandBlock).not.toContain("immutable");
  });
});
