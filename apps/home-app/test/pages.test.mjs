import { describe, expect, it } from "vitest";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_ROOT, loadSite } from "../src/site.ts";

const DIST = join(APP_ROOT, "dist");
const STAGING = loadSite({ env: {}, target: "staging" });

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
  "auth/callback/index.html",
  "404.html",
];

const html = (page) => readFileSync(join(DIST, page), "utf8");

/** Client-JS trägt einen Inhalts-Hash im Namen. */
function clientScript() {
  const name = readdirSync(join(DIST, "assets")).find(
    /* Vite hasht base64-artig (`site.ChUnFIoy.js`), nicht hexadezimal. */
    (entry) => /^site\.[A-Za-z0-9_-]{8}\.js$/.test(entry),
  );

  if (!name) {
    throw new Error("client-script fehlt");
  }

  return readFileSync(join(DIST, "assets", name), "utf8");
}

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
      const isSpecial = page === "404.html" || page === "auth/callback/index.html";

      expect(content, page).toContain('<html lang="de">');
      expect(content, page).toMatch(/<title>[^<]{10,}<\/title>/);
      expect(content, page).toMatch(/<meta name="description" content="[^"]{40,}" \/>/);

      if (!isSpecial) {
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
      /* Rücksprung geht auf die Startseite, nicht in die TAG-App (Muster B). */
      expect(link).toContain(`redirect_uri=${encodeURIComponent(STAGING.callbackUrl)}`);
      expect(link).toContain("lang=de");
      expect(link).toContain("region=eu");
    }
  });

  it("liefert der Kopfzeile alle Ziele für den angemeldeten Zustand", () => {
    const content = html("de/index.html");

    expect(content).toContain("data-auth-slot");
    expect(content).toContain(`data-account-url="${STAGING.accountBaseUrl}/account"`);
    expect(content).toContain(`data-tags-url="${STAGING.appTagsUrl}"`);
    expect(content).toContain(`data-csrf-url="${STAGING.accountBaseUrl}/api/v1/csrf"`);
    expect(content).toContain(`data-logout-url="${STAGING.accountBaseUrl}/api/v1/logout"`);
    expect(content).toContain(`data-token-url="${STAGING.accountBaseUrl}/api/v1/token"`);
    expect(content).toContain(`data-redirect-uri="${STAGING.callbackUrl}"`);
    expect(content).toContain("data-auth=\"login\"");
    expect(content).toContain("data-auth=\"register\"");
  });

  it("liefert die PKCE-Rücksprungseite ohne serverseitige Umleitung", () => {
    const content = html("auth/callback/index.html");

    expect(content).toContain("Anmeldung wird abgeschlossen");
    expect(content).toContain("data-auth-message");
    expect(content).toContain('content="noindex, nofollow"');
    expect(content).not.toContain('http-equiv="refresh"');
  });

  it("tauscht den Code im Browser per PKCE (S256) gegen ein Token", async () => {
    const script = clientScript();

    expect(script).toContain("code_challenge");
    expect(script).toContain("code_challenge_method");
    expect(script).toContain("S256");
    expect(script).toContain("code_verifier");
    /* Die Token-URL kommt aus dem DOM (`data-token-url`), nicht als Literal im Bundle. */
    expect(script).toContain("dataset.tokenUrl");
    expect(script).toContain('"Bearer "');
    expect(script).toContain("sessionStorage");
    expect(Buffer.byteLength(script, "utf8")).toBeLessThan(9 * 1024);
  });

  it("liest die Session im Browser von der account-app", async () => {
    const script = clientScript();

    expect(script).toContain("/api/v1/session");
    expect(script).toContain('"Bearer "');
    expect(script).toContain("data-logout");
    expect(Buffer.byteLength(script, "utf8")).toBeLessThan(9 * 1024);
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
