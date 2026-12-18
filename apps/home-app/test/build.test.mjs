import { describe, expect, it } from "vitest";

import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { APP_ROOT, loadSite } from "../src/site.ts";

const DIST = join(APP_ROOT, "dist");
const STAGING = loadSite({ env: {}, target: "staging" });

/** Assets tragen einen Inhalts-Hash im Namen (`site.<hash>.css|js`). */
function assetPath(extension) {
  const name = readdirSync(join(DIST, "assets")).find(
    /* Minifiziert bleibt nur das Literal erhalten (`authorization:"Bearer "`). */
    (entry) => /^site\.[A-Za-z0-9_-]{8}\.(css|js)$/.test(entry) && entry.endsWith(extension),
  );

  if (!name) {
    throw new Error(`Kein Asset mit Endung ${extension} gefunden.`);
  }

  return `assets/${name}`;
}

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
      assetPath(".css"),
      assetPath(".js"),
      "manifest.webmanifest",
    ]) {
      expect(existsSync(join(DIST, asset)), asset).toBe(true);
    }

    const css = await read(assetPath(".css"));

    expect(css).toContain("--mq-navy-900");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("trägt die Markenfarben und die Verlaufs-Wortmarke des Brand-Sheets", async () => {
    const css = await read(assetPath(".css"));

    for (const token of [
      "--mq-navy-900: #0A2540",
      "--mq-blue-500: #0066FF",
      "--mq-cyan-400: #00F2FE",
      "--mq-purple-500: #7B2CBF",
    ]) {
      expect(css, token).toContain(token);
    }

    const html = await read("de/index.html");

    expect(html).toContain('class="brand-accent"');
    expect(html).toContain('class="eyebrow-index"');
    /* Verläufe liegen im Stylesheet, nicht als Inline-Style (CSP style-src 'self'). */
    expect(html).not.toContain('style="');

    const icon = await read("brand/icon.svg");

    expect(icon).toContain("linearGradient");
  });

  it("hält das JavaScript klein (Client-Budget)", async () => {
    const js = await read(assetPath(".js"));

    expect(Buffer.byteLength(js, "utf8")).toBeLessThan(9 * 1024);
  });

  it("verweist in HTML nur auf die gehashten Assets", async () => {
    const html = await read("de/index.html");

    expect(html).toContain(assetPath(".css"));
    expect(html).toContain(assetPath(".js"));
    expect(html).not.toContain('href="/assets/site.css"');
    expect(html).not.toContain('src="/assets/site.js"');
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

  it("leitet den Login-Rücksprung NICHT serverseitig um (PKCE braucht die Seite)", async () => {
    const redirects = await read("_redirects");

    expect(redirects).not.toContain("/auth/callback");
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
      `${STAGING.siteUrl}/de/`,
      `${STAGING.siteUrl}/de/preise`,
      `${STAGING.siteUrl}/de/impressum`,
    ]) {
      expect(sitemap).toContain(`<loc>${path}</loc>`);
    }

    expect(sitemap).not.toContain("404");
  });
});
