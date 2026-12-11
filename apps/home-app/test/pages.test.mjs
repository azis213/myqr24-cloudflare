import { describe, expect, it } from "vitest";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT } from "../src/site.mjs";

const DIST = join(APP_ROOT, "dist");

const PAGES = [
  "de/index.html",
  "de/funktionen/index.html",
  "de/funktionen/claim-uebergabe/index.html",
  "de/funktionen/freigabe/index.html",
  "de/preise/index.html",
  "de/regionen/index.html",
  "de/fuer-organisationen/index.html",
  "de/ueber-uns/index.html",
  "de/hilfe/index.html",
  "de/kontakt/index.html",
  "de/impressum/index.html",
  "de/datenschutz/index.html",
  "de/agb/index.html",
  "404.html",
];

const html = (page) => readFileSync(join(DIST, page), "utf8");

describe("Seitenstruktur (AC-01, AC-02, AC-07)", () => {
  it("setzt genau eine h1 je Seite", () => {
    for (const page of PAGES) {
      const content = html(page);
      const count = (content.match(/<h1[\s>]/g) ?? []).length;

      expect(count, `${page} hat ${count} h1`).toBe(1);
    }
  });

  it("trägt Sprache, Titel, Beschreibung und Canonical", () => {
    for (const page of PAGES) {
      const content = html(page);
      const is404 = page === "404.html";

      expect(content, page).toContain('<html lang="de">');
      expect(content, page).toMatch(/<title>[^<]{10,}<\/title>/);
      expect(content, page).toMatch(/<meta name="description" content="[^"]{40,}" \/>/);

      if (!is404) {
        expect(content, page).toContain('rel="canonical"');
      }
    }
  });

  it("enthält keine Template-Reste oder Platzhalter", () => {
    for (const page of PAGES) {
      const content = html(page);

      expect(content, page).not.toContain("undefined");
      expect(content, page).not.toContain("[object Object]");
      expect(content, page).not.toContain("${");
      expect(content, page).not.toContain("Lorem ipsum");
      expect(content, page).not.toContain("TODO");
    }
  });

  it("verlinkt nur existierende interne Ziele", () => {
    for (const page of PAGES) {
      const content = html(page);
      const hrefs = [...content.matchAll(/href="(\/[^"#?]*)"/g)].map((match) => match[1]);

      for (const href of hrefs) {
        const target = href.endsWith("/")
          ? join(DIST, href, "index.html")
          : join(DIST, href);

        const exists =
          readdirSync(DIST, { recursive: true }).some(
            (entry) => String(entry).replace(/\\/g, "/") === href.replace(/^\//, ""),
          ) || readFileExists(target);

        expect(exists, `${page} -> ${href}`).toBe(true);
      }
    }
  });

  it("lädt keine Ressourcen von Drittanbietern", () => {
    for (const page of PAGES) {
      const content = html(page);

      expect(content, page).not.toMatch(/src="https?:\/\//);
      expect(content, page).not.toContain("fonts.googleapis.com");
      expect(content, page).not.toContain("google-analytics");
      expect(content, page).not.toMatch(/<script[^>]+>(?!<\/script>)/);
    }
  });

  it("verweist für Anmelden und Registrieren auf die account-app", () => {
    const content = html("de/index.html");
    const links = [...content.matchAll(/href="(https:\/\/account-staging[^"]+)"/g)].map((m) => m[1]);

    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      expect(link).toContain("redirect_uri=https%3A%2F%2Fapp-staging.myqr24.com%2Fauth%2Fcallback");
      expect(link).toContain("lang=de");
      expect(link).toContain("region=eu");
    }
  });

  it("kennzeichnet Staging sichtbar", () => {
    const content = html("de/index.html");

    expect(content).toContain('class="env-banner"');
    expect(content).toContain("Staging");
    expect(content).toContain("keine echten Käufe");
  });

  it("belegt keine unbelegten Aussagen", () => {
    const forbidden = [
      "Gathmo",
      "gathmo",
      "DSGVO-garantiert",
      "DSGVO-konform",
      "zertifiziert",
      "TÜV",
      "100 % sicher",
      "garantiert verfügbar",
      "Server in Deutschland",
    ];

    for (const page of PAGES) {
      const content = html(page);

      for (const term of forbidden) {
        expect(content.includes(term), `${page} enthält "${term}"`).toBe(false);
      }
    }
  });
});

function readFileExists(path) {
  try {
    readFileSync(path);
    return true;
  } catch {
    return false;
  }
}
