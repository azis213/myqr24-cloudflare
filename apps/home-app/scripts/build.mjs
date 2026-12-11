#!/usr/bin/env node
/**
 * Build der myQR24 home-app.
 *
 * Erzeugt aus Templates und Inhalten ein vollständig statisches `dist/`:
 * HTML je Seite, CSS/JS, Marken-Assets, `robots.txt`, `sitemap.xml`,
 * `_headers`, `_redirects`, `healthz` und `manifest.webmanifest`.
 *
 * Aufruf:
 *   node scripts/build.mjs --env staging
 *   node scripts/build.mjs --env production
 *
 * Fehlt eine Pflichtangabe (Konto- oder App-URL), bricht der Build ab.
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";

import { APP_ROOT, SiteConfigError, loadSite } from "../src/site.mjs";
import { layout } from "../src/layout.mjs";
import { homePage } from "../src/pages/home.mjs";
import { claimPage, featuresPage, releasePage } from "../src/pages/features.mjs";
import { pricingPage } from "../src/pages/commercial.mjs";
import { regionsPage } from "../src/pages/regions.mjs";
import { organizationsPage } from "../src/pages/organizations.mjs";
import { aboutPage, contactPage, helpPage } from "../src/pages/info.mjs";
import { imprintPage, privacyPage, termsPage } from "../src/pages/legal.mjs";
import { notFoundPage } from "../src/pages/not-found.mjs";
import { authCallbackPage } from "../src/pages/auth-callback.mjs";

const PAGES = [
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

function readTarget(argv) {
  const index = argv.indexOf("--env");

  if (index === -1) {
    return "";
  }

  return argv[index + 1] ?? "";
}

/** `/de/` -> `dist/de/index.html`, `/404.html` -> `dist/404.html`. */
function outputPathFor(routePath) {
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

function publicPathFor(routePath) {
  if (routePath === "/") {
    return "/";
  }

  return routePath;
}

function headersFor(site) {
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
  Cache-Control: public, max-age=31536000, immutable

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

function sitemapFor(site) {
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

function robotsFor(site) {
  if (site.noindex) {
    return "User-agent: *\nDisallow: /\n";
  }

  const sitemap = site.siteUrl === "" ? "" : `\nSitemap: ${site.siteUrl}/sitemap.xml\n`;

  return `User-agent: *\nAllow: /\n${sitemap}`;
}

function manifestFor(site) {
  return `${JSON.stringify(
    {
      name: "myQR24",
      short_name: "myQR24",
      description: "TAGs mit Inhalten, die sich ändern lassen.",
      start_url: "/de/",
      display: "browser",
      background_color: "#f6f7f2",
      theme_color: "#12372a",
      lang: "de",
      icons: [
        { src: "/brand/qr-icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/brand/qr-icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    null,
    2,
  )}\n`;
}

async function main() {
  const target = readTarget(process.argv.slice(2));

  let site;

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

  /*
   * Assets bekommen einen Inhalts-Hash im Dateinamen. `_headers` erlaubt für
   * `/assets/*` ein Jahr `immutable`; ohne Hash würde nach einer Änderung weiter
   * die alte Datei aus dem CDN kommen (beobachtet bei der Login-Weiterleitung).
   */
  const cssSource = await readFile(join(APP_ROOT, "src", "styles", "site.css"));
  const jsSource = await readFile(join(APP_ROOT, "src", "client", "site.js"));
  const fingerprint = (buffer) => createHash("sha256").update(buffer).digest("hex").slice(0, 8);

  const assets = {
    css: `/assets/site.${fingerprint(cssSource)}.css`,
    js: `/assets/site.${fingerprint(jsSource)}.js`,
  };

  const written = [];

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

  /* Assets: Marke, Stylesheet, Client-JS (mit Hash im Namen). */
  await cp(join(APP_ROOT, "public"), DIST, { recursive: true });
  await writeFile(join(DIST, "assets", basename(assets.css)), cssSource);
  await writeFile(join(DIST, "assets", basename(assets.js)), jsSource);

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
  await writeFile(join(DIST, "manifest.webmanifest"), manifestFor(site), "utf8");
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

  const missingOperator = ["name", "address", "email"].filter((key) => site.operator[key] === "");

  if (missingOperator.length > 0) {
    const names = missingOperator
      .map((key) => `OPERATOR_${key.toUpperCase()}`)
      .join(", ");
    console.warn(`Hinweis: Betreiberangaben fehlen (${names}) – Impressum und Datenschutz zeigen einen Hinweis.`);
  }

  const cssBytes = (await readFile(join(DIST, "assets", basename(assets.css)))).byteLength;
  const jsBytes = (await readFile(join(DIST, "assets", basename(assets.js)))).byteLength;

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

