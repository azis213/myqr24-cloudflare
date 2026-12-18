import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.ts";

/**
 * Designvertrag der home-app.
 *
 * Die Werte müssen mit `docs/50-Design/app-design/tokens.md` und der TAG-App
 * (`apps/tag-app/test/design-tokens.test.ts`) übereinstimmen. CSS und TS werden
 * getrennt gepflegt; dieser Test hält die Kopie in `src/styles/site.css` fest.
 */

const css = readFileSync(join(APP_ROOT, "src", "styles", "site.css"), "utf8").replace(/\r\n/g, "\n");

const start = css.indexOf(":root {");
const end = css.indexOf("\n}", start);
const block = css.slice(start, end);

const tokens = new Map(
  [...block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((match) => [
    match[1],
    match[2].trim(),
  ]),
);

const EXPECTED = {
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

describe("Design-Tokens der home-app", () => {
  it("entspricht der zentralen Palette", () => {
    for (const [name, value] of Object.entries(EXPECTED)) {
      expect(tokens.get(name)?.toUpperCase(), `${name} fehlt oder weicht ab`).toBe(value);
    }
  });

  it("nutzt denselben Font-Stack wie die TAG-App", () => {
    expect(tokens.get("--font-sans")).toBe(
      '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    );
    expect(tokens.get("--font-mono")).toBe(
      '"JetBrains Mono", ui-monospace, "SFMono-Regular", "Consolas", monospace',
    );
  });

  it("verwendet keine Rohfarben für Text auf Markenflächen", () => {
    expect(css).not.toMatch(/color:\s*#fff\b/i);
  });
});
