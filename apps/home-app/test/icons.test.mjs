import { describe, expect, it } from "vitest";

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.ts";

/**
 * Regressionstest für die Marken-Icons der baubaren Seite.
 *
 * Die Icons werden mit `scripts/make-brand-assets.ts` aus dem Design-Master
 * `assets/Desing/MyQR24_APP_ICON_1024.png` erzeugt und müssen mit denen der
 * TAG-App byte-identisch sein (gleicher Master, gleiche Logik).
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

  it("liefert maskable und Apple-Touch ohne Alpha", () => {
    for (const file of ["maskable-512.png", "apple-touch-icon-180.png"]) {
      expect(pngHeader(file).colorType, `${file} hat einen Alpha-Kanal`).not.toBe(6);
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
