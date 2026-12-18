import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regressionstest für das PWA-Manifest und die Installationsicons.
 *
 * Die Icons werden zentral in `docs/50-Design/app-icons` erzeugt und per
 * `npm run icons:sync` in `public/` übernommen.
 * Geprüft wird, was Chrome für die Installierbarkeit verlangt (192 + 512, echte
 * PNGs in der deklarierten Größe) und was die App-Identität stabil hält
 * (`id`, `start_url`, `scope`).
 *
 * Zusätzlich: `maskable` und `apple-touch-icon` dürfen **kein** Alpha haben –
 * Android/iOS maskieren sonst über einem schwarzen oder weißen Grund.
 */

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface Manifest {
  id?: string;
  start_url?: string;
  scope?: string;
  icons?: ManifestIcon[];
}

const publicPath = (file: string) => fileURLToPath(new URL(`../public/${file}`, import.meta.url));

const manifest = JSON.parse(readFileSync(publicPath("manifest.webmanifest"), "utf8")) as Manifest;

/** Liest Breite, Höhe und Farbtyp aus dem IHDR-Chunk (Farbtyp 6 = RGBA). */
function pngHeader(file: string): { width: number; height: number; colorType: number } {
  const bytes = readFileSync(publicPath(file));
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
 * sharp erzeugt Palette-PNGs; ein reiner `colorType !== 6`-Test wäre dort blind.
 */
function hasTransparency(bytes: Buffer): boolean {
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

describe("PWA-Manifest und Icons", () => {
  it("hält die App-Identität stabil", () => {
    expect(manifest.id).toBe("/");
    expect(manifest.start_url).toBe("/?source=pwa");
    expect(manifest.scope).toBe("/");
  });

  it("deklariert 192 und 512 für 'any' sowie ein maskable Icon", () => {
    const icons = manifest.icons ?? [];
    const anyIcons = icons.filter((icon) => (icon.purpose ?? "any").includes("any"));
    const sizes = anyIcons.map((icon) => icon.sizes);

    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");

    const maskable = icons.filter((icon) => (icon.purpose ?? "").includes("maskable"));

    expect(maskable.length).toBeGreaterThan(0);
    expect(maskable[0]?.sizes).toBe("512x512");
  });

  it("liefert echte PNGs in der deklarierten Größe", () => {
    for (const icon of manifest.icons ?? []) {
      const file = icon.src.replace(/^\//, "");

      expect(existsSync(publicPath(file)), `${icon.src} fehlt in public/`).toBe(true);

      const header = pngHeader(file);
      const [width, height] = icon.sizes.split("x").map(Number);

      expect(header.width, `${icon.src}: Breite`).toBe(width);
      expect(header.height, `${icon.src}: Höhe`).toBe(height);
    }
  });

  it("maskable und Apple-Touch sind deckend, die Manifest-Icons transparent", () => {
    for (const file of ["maskable-512.png", "apple-touch-icon-180.png"]) {
      expect(hasTransparency(readFileSync(publicPath(file))), `${file} hat Transparenz`).toBe(false);
    }

    for (const file of ["qr-icon-192.png", "qr-icon-512.png", "qr-icon-1024.png"]) {
      expect(hasTransparency(readFileSync(publicPath(file))), `${file} ohne Transparenz`).toBe(true);
    }
  });

  it("verweist nicht mehr auf das alte SVG-Icon", () => {
    const html = readFileSync(publicPath("../index.html"), "utf8");

    expect(html).not.toContain("/icon.svg");
    expect(html).toContain('href="/qr-icon-192.png"');
    expect(html).toContain('href="/apple-touch-icon-180.png"');
  });
});
