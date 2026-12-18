import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BRAND_PALETTE } from "../src/rendering/palette";

/**
 * Designvertrag der TAG-App.
 *
 * Die Markenwerte liegen doppelt vor: als CSS-Tokens (`src/styles.css`) und als
 * TS-Palette (`src/rendering/palette.ts`). Dieses Testmodul hält beide Seiten
 * deckungsgleich und verhindert, dass alte Grün-/Goldwerte zurückkehren.
 *
 * Referenz: `docs/50-Design/app-design/tokens.md`.
 */

const srcDir = fileURLToPath(new URL("../src", import.meta.url));
const CSS_FILES = [
  "styles.css",
  "styles/shell.css",
  "styles/tags.css",
  "styles/tariff.css",
  "styles/detail.css",
  "styles/payments.css",
  "styles/wizard.css",
] as const;

const EXPECTED_TOKENS: Record<string, string> = {
  "--mq-navy-900": "#0A2540",
  "--mq-blue-500": "#0066FF",
  "--mq-blue-600": "#0052CC",
  "--mq-blue-050": "#EAF2FF",
  "--mq-cyan-400": "#00F2FE",
  "--mq-purple-500": "#7B2CBF",
  "--mq-paper": "#F4F7FC",
  "--mq-surface": "#FFFFFF",
  "--mq-on-accent": "#FFFFFF",
  "--mq-text": "#0F1B2D",
  "--mq-text-2": "#5A6B84",
  "--mq-border": "#DCE4F0",
  "--mq-focus": "#0066FF",
  "--mq-ok": "#0E7A5F",
  "--mq-ok-050": "#E3F4EE",
  "--mq-warn": "#8A5B00",
  "--mq-warn-050": "#FFF6DD",
  "--mq-info": "#1A4C8B",
  "--mq-info-050": "#E8F1FC",
  "--mq-danger": "#B3261E",
  "--mq-danger-050": "#FBEAE8",
};

/** Alte Farben aus der grünen Phase; dürfen nirgends mehr auftauchen. */
const LEGACY_COLORS = [
  "#12372a",
  "#14372b",
  "#24543e",
  "#1e5b42",
  "#f5c85b",
  "#eef1eb",
  "#dbe1da",
  "#66766a",
  "#18221d",
  "#d9ecd9",
];

function readCss(relative: string): string {
  return readFileSync(`${srcDir}/${relative}`, "utf8").replace(/\r\n/g, "\n");
}

function rootBlock(css: string): string {
  const start = css.indexOf(":root {");
  const end = css.indexOf("\n}", start);
  expect(start, ":root-Block fehlt").toBeGreaterThanOrEqual(0);
  return css.slice(start, end);
}

function rootTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const match of rootBlock(css).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

describe("Design-Tokens", () => {
  const styles = readCss("styles.css");
  const tokens = rootTokens(styles);

  it("definiert die Markenfarben mit den verbindlichen Werten", () => {
    for (const [name, value] of Object.entries(EXPECTED_TOKENS)) {
      expect(tokens.get(name), `${name} fehlt`).toBe(value);
    }
  });

  it("nutzt denselben Font-Stack wie die home-app", () => {
    expect(tokens.get("--font-sans")).toBe(
      '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    );
    expect(tokens.get("--font-mono")).toBe(
      '"JetBrains Mono", ui-monospace, "SFMono-Regular", "Consolas", monospace',
    );
    expect(styles).toMatch(/body\s*\{[^}]*font-family:\s*var\(--font-sans\)/);
  });

  it("referenziert nur definierte Tokens", () => {
    for (const file of CSS_FILES) {
      const css = readCss(file);
      for (const match of css.matchAll(/var\((--mq-[a-z0-9-]+)/g)) {
        expect(tokens.has(match[1]), `${file}: ${match[1]} ist nicht definiert`).toBe(true);
      }
    }
  });

  it("hält die TS-Palette deckungsgleich mit den CSS-Tokens", () => {
    const light = BRAND_PALETTE.light.colors;
    expect(light.background).toBe(tokens.get("--mq-paper"));
    expect(light.surface).toBe(tokens.get("--mq-surface"));
    expect(light.text).toBe(tokens.get("--mq-text"));
    expect(light.mutedText).toBe(tokens.get("--mq-text-2"));
    expect(light.heading).toBe(tokens.get("--mq-navy-900"));
    expect(light.accent).toBe(tokens.get("--mq-blue-500"));
    expect(light.accentText).toBe(tokens.get("--mq-on-accent"));
    expect(light.border).toBe(tokens.get("--mq-border"));
  });

  it("kennt keine alten Grün-/Goldwerte mehr", () => {
    for (const file of CSS_FILES) {
      const css = file === "styles.css"
        ? readCss(file).replace(rootBlock(readCss(file)), "")
        : readCss(file);
      const lower = css.toLowerCase();
      for (const legacy of LEGACY_COLORS) {
        expect(lower.includes(legacy), `${file} enthält noch ${legacy}`).toBe(false);
      }
    }
  });

  it("nutzt Kanten statt Schatten", () => {
    for (const file of CSS_FILES) {
      expect(readCss(file), `${file} enthält box-shadow`).not.toMatch(/box-shadow\s*:/);
    }
  });
});
