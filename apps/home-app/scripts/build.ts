#!/usr/bin/env node
/**
 * Build der myQR24 home-app.
 *
 * Erzeugt aus Templates und Inhalten ein vollständig statisches `dist/`:
 * HTML je Seite, gehashtes CSS/JS (über Vite), Marken-Assets, `robots.txt`,
 * `sitemap.xml`, `_headers`, `_redirects`, `healthz` und `manifest.webmanifest`.
 *
 * Aufruf:
 *   npx vite-node scripts/build.ts --env staging
 *   npx vite-node scripts/build.ts --env production
 *
 * Fehlt eine Pflichtangabe (Konto- oder App-URL), bricht der Build ab.
 */
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { build as viteBuild } from "vite";

import { layout } from "../src/layout.ts";
import { homePage } from "../src/pages/home.ts";
import { claimPage, featuresPage, releasePage } from "../src/pages/features.ts";
import { pricingPage } from "../src/pages/commercial.ts";
import { regionsPage } from "../src/pages/regions.ts";
import { organizationsPage } from "../src/pages/organizations.ts";
import { aboutPage, contactPage, helpPage } from "../src/pages/info.ts";
import { imprintPage, privacyPage, termsPage } from "../src/pages/legal.ts";
import { notFoundPage } from "../src/pages/not-found.ts";
import { authCallbackPage } from "../src/pages/auth-callback.ts";
import { APP_ROOT, SiteConfigError, loadSite } from "../src/site.ts";
import type { AssetPaths, Page, Site } from "../src/types.ts";

const PAGES: Page[] = [
  homePage,
  featuresPage,
  claimPage,
  releasePage,
  pricingPage,
  regionsPage,
  organizationsPage,
  aboutPage,
  helpPage,
  contactPage,
  imprintPage,
  privacyPage,
  termsPage,
  authCallbackPage,
  notFoundPage,
];

const DIST = join(APP_ROOT, "dist");
const CLIENT_ENTRY = "src/client/site.ts";

interface ManifestChunk {
  file: string;
  css?: string[];
}

type ViteManifest = Record<string, ManifestChunk>;

function readTarget(argv: string[]): string {
  const index = argv.indexOf("--env");

  if (index === -1) {
    return "";
  }

  return argv[index + 1] ?? "";
}

/** `/de/` -> `dist/de/index.html`, `/404.html` -> `dist/404.html`. */
function outputPathFor(routePath: string): string {
  const cleaned = routePath.replace(/^\/+/, "");

  if (cleaned === "") {
    return join(DIST, "index.html");
  }

  if (cleaned.endsWith("/")) {
    return join(DIST, cleaned, "index.html");
  }

  if (cleaned.includes(".")) {
    return join(DIST, cleaned);
  }

  return join(DIST, cleaned, "index.html");
}

function publicPathFor(routePath: string): string {
  if (routePath === "/") {
    return "/";
  }

  return routePath;
}

function headersFor(site: Site): string {
  const connectSources = ["'self'", site.accountBaseUrl, site.appBaseUrl].join(" ");
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "style-src 'self'",
    "script-src 'self'",
    `connect-src ${connectSources}`,
    "upgrade-insecure-requests",
  ].join("; ");

  return `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
${site.noindex ? "  X-Robots-Tag: noindex, nofollow\n" : ""}
/assets/*
  Cache-Control: public, max-age=31536000, immutable

/brand/*
  Cache-Control: public, max-age=604800

/de/*
  Cache-Control: public, max-age=0, must-revalidate
  Content-Type: text/html; charset=utf-8

/auth/callback
  Cache-Control: no-store

/auth/callback/*
  Cache-Control: no-store

/healthz
  Content-Type: application/json; charset=utf-8
  Cache-Control: no-store
`;
}

function sitemapFor(site: Site): string | null {
  if (site.siteUrl === "") {
    return null;
  }

  const entries = PAGES.filter((page) => !page.path.endsWith(".html"))
    .map(
      (page) =>
        `  <url><loc>${site.siteUrl}${page.path}</loc><lastmod>${site.buildDate}</lastmod><changefreq>monthly</changefreq></url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function robotsFor(site: Site): string {
  if (site.noindex) {
    return "User-agent: *\nDisallow: /\n";
  }

  const sitemap = site.siteUrl === "" ? "" : `\nSitemap: ${site.siteUrl}/sitemap.xml\n`;

  return `User-agent: *\nAllow: /${sitemap}`;
}

function manifestFor(): string {
  return `${JSON.stringify(
    {
      name: "myQR24",
      short_name: "myQR24",
      description: "TAGs mit Inhalten, die sich ändern lassen.",
      start_url: "/de/",
      display: "browser",
      background_color: "#F4F7FC",
      theme_color: "#0A2540",
      lang: "de",
      icons: [
        { src: "/brand/qr-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/brand/qr-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/brand/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  )}\n`;
}

/**
 * Bündelt `src/client/site.ts` und `src/styles/site.css` über Vite und liest
 * die gehashten Namen aus dem Manifest. `_headers` liefert `/assets/*` ein Jahr
 * `immutable` aus – deshalb müssen die Namen den Inhalts-Hash tragen.
 */
async function buildAssets(): Promise<AssetPaths> {
  await viteBuild({ configFile: join(APP_ROOT, "vite.config.ts"), logLevel: "warn" });

  const manifestPath = join(DIST, ".vite", "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as ViteManifest;
  const entry = manifest[CLIENT_ENTRY];
  const css = entry?.css?.[0];

  if (!entry || !css) {
    throw new Error(`Vite-Manifest ohne Eintrag für ${CLIENT_ENTRY} (CSS oder JS fehlt).`);
  }

  /* Das Manifest ist ein Build-Artefakt und darf nicht ausgeliefert werden. */
  await rm(join(DIST, ".vite"), { recursive: true, force: true });

  return { css: `/${css}`, js: `/${entry.file}` };
}

async function main(): Promise<void> {
  const target = readTarget(process.argv.slice(2));

  let site: Site;

  try {
    site = loadSite({ target });
  } catch (error) {
    if (error instanceof SiteConfigError) {
      console.error(`Build abgebrochen: ${error.message}`);
      process.exitCode = 1;
      return;
    }

    throw error;
  }

  await rm(DIST, { recursive: true, force: true });
  await mkdir(join(DIST, "assets"), { recursive: true });

  /* Vite leert `dist` nicht (emptyOutDir: false) und kopiert `public/` mit. */
  const assets = await buildAssets();

  const written: { path: string; file: string }[] = [];

  for (const page of PAGES) {
    const path = publicPathFor(page.path);
    const body = await page.render(site);
    const html = layout({
      site,
      path,
      title: page.title,
      description: page.description,
      body,
      assets,
      bodyClass: page.bodyClass ?? (page.path === "/404.html" ? "page-404" : ""),
      noindex: page.noindex === true,
      headExtra: page.headExtra ?? "",
    });

    const file = outputPathFor(page.path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html, "utf8");
    written.push({ path, file });
  }

  await writeFile(join(DIST, "_headers"), headersFor(site), "utf8");
  await writeFile(
    join(DIST, "_redirects"),
    [
      "# Wurzel auf die deutsche Startseite.",
      "/de /de/ 301",
      "/ /de/ 302",
      "",
    ].join("\n"),
    "utf8",
  );
  await writeFile(join(DIST, "robots.txt"), robotsFor(site), "utf8");
  await writeFile(join(DIST, "manifest.webmanifest"), manifestFor(), "utf8");
  await writeFile(
    join(DIST, "healthz"),
    `${JSON.stringify({ status: "ok", env: site.env, built: site.buildDate }, null, 2)}\n`,
    "utf8",
  );

  const sitemap = sitemapFor(site);

  if (sitemap === null) {
    console.warn("Hinweis: SITE_URL fehlt – es wird keine sitemap.xml erzeugt.");
  } else {
    await writeFile(join(DIST, "sitemap.xml"), sitemap, "utf8");
  }

  /* Warnungen, die den Betrieb betreffen, aber den Build nicht verhindern. */
  if (site.exampleTagId === "") {
    console.warn("Hinweis: EXAMPLE_TAG_ID fehlt – der Hero zeigt keinen Beispiel-QR.");
  }

  const missingOperator = (["name", "address", "email"] as const).filter(
    (key) => site.operator[key] === "",
  );

  if (missingOperator.length > 0) {
    const names = missingOperator.map((key) => `OPERATOR_${key.toUpperCase()}`).join(", ");
    console.warn(`Hinweis: Betreiberangaben fehlen (${names}) – Impressum und Datenschutz zeigen einen Hinweis.`);
  }

  const cssBytes = (await stat(join(DIST, assets.css.replace(/^\//, "")))).size;
  const jsBytes = (await stat(join(DIST, assets.js.replace(/^\//, "")))).size;

  console.log(`Build fertig: ${site.env}`);
  console.log(`  Seiten:  ${written.length}`);
  console.log(`  CSS:     ${(cssBytes / 1024).toFixed(1)} KB  ${assets.css}`);
  console.log(`  JS:      ${(jsBytes / 1024).toFixed(1)} KB  ${assets.js}`);
  console.log(`  Index:   ${site.noindex ? "noindex" : "index"}`);
  console.log(`  Ausgabe: ${DIST}`);

  for (const entry of written) {
    console.log(`  ${entry.path}`);
  }
}

await main();

