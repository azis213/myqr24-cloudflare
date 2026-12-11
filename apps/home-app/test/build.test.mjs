import { describe, expect, it } from "vitest";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.mjs";

const DIST = join(APP_ROOT, "dist");

const PAGES = [
  "/de/index.html",
  "/de/funktionen/index.html",
  "/de/funktionen/claim-uebergabe/index.html",
  "/de/funktionen/freigabe/index.html",
  "/de/preise/index.html",
  "/de/regionen/index.html",
  "/de/fuer-organisationen/index.html",
  "/de/ueber-uns/index.html",
  "/de/hilfe/index.html",
  "/de/kontakt/index.html",
  "/de/impressum/index.html",
  "/de/datenschutz/index.html",
  "/de/agb/index.html",
  "/404.html",
];

const read = (relative) => readFile(join(DIST, relative), "utf8");

describe("Build-Artefakte (AC-01, AC-03)", () => {
  it("erzeugt alle Seiten", () => {
    for (const page of PAGES) {
      expect(existsSync(join(DIST, page)), page).toBe(true);
    }
  });

  it("liefert Marken-Assets und gebündelte Ressourcen", async () => {
    for (const asset of [
      "brand/icon.svg",
      "brand/qr-icon-192.png",
      "brand/qr-icon-512.png",
      "assets/site.css",
      "assets/site.js",
      "manifest.webmanifest",
    ]) {
      expect(existsSync(join(DIST, asset)), asset).toBe(true);
    }

    const css = await read("assets/site.css");

    expect(css).toContain("--mq-green-900");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("hält das JavaScript klein (Client-Budget)", async () => {
    const js = await read("assets/site.js");

    expect(Buffer.byteLength(js, "utf8")).toBeLessThan(5 * 1024);
  });

  it("schreibt Sicherheits-Header ohne Inline-Ausnahmen", async () => {
    const headers = await read("_headers");

    expect(headers).toContain("Content-Security-Policy:");
    expect(headers).toContain("default-src 'self'");
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain("X-Content-Type-Options: nosniff");
    expect(headers).not.toContain("unsafe-inline");
    expect(headers).not.toContain("unsafe-eval");

    const site = headers.match(/connect-src ([^;]+);/);
    expect(site?.[1]).toContain("https://account-staging.myqr24.com");
    expect(site?.[1]).toContain("https://app-staging.myqr24.com");
  });

  it("leitet die Wurzel auf /de/ um", async () => {
    const redirects = await read("_redirects");

    expect(redirects).toContain("/ /de/ 302");
    expect(redirects).toContain("/de /de/ 301");
  });

  it("sperrt Staging für Suchmaschinen", async () => {
    const robots = await read("robots.txt");

    expect(robots).toContain("Disallow: /");

    const html = await read("de/index.html");
    expect(html).toContain('content="noindex, nofollow"');
  });

  it("antwortet auf healthz mit JSON", async () => {
    const payload = JSON.parse(await read("healthz"));

    expect(payload.status).toBe("ok");
    expect(payload.env).toBe("staging");
  });

  it("listet alle Seiten in der sitemap", async () => {
    const sitemap = await read("sitemap.xml");

    for (const path of [
      "https://www-staging.myqr24.com/de/",
      "https://www-staging.myqr24.com/de/preise",
      "https://www-staging.myqr24.com/de/impressum",
    ]) {
      expect(sitemap).toContain(`<loc>${path}</loc>`);
    }

    expect(sitemap).not.toContain("404");
  });
});
