import { describe, expect, it } from "vitest";

import { SiteConfigError, authUrl, loadSite } from "../src/site.mjs";
import { layout, tagCard } from "../src/layout.mjs";

const BASE_ENV = {
  ACCOUNT_BASE_URL: "https://account.test",
  APP_BASE_URL: "https://app.test",
  SITE_URL: "https://www.test",
  SCAN_BASE_URL: "https://s.test/t/",
  EXAMPLE_TAG_ID: "a1b2c3d4",
  SITE_ENV: "staging",
  LANGS: "de",
  NOINDEX: "true",
};

describe("Konfiguration (Build fail-closed)", () => {
  it("liest alle Pflichtwerte", () => {
    const site = loadSite({ env: BASE_ENV, target: "staging" });

    expect(site.accountBaseUrl).toBe("https://account.test");
    expect(site.appBaseUrl).toBe("https://app.test");
    /* Rücksprung nach dem Login zeigt auf den PKCE-Callback. */
    expect(site.callbackUrl).toBe("https://www.test/auth/callback");
    expect(site.appTagsUrl).toBe("https://app.test/tags");
    expect(site.exampleTagUrl).toBe("https://s.test/t/a1b2c3d4");
    expect(site.isStaging).toBe(true);
    expect(site.noindex).toBe(true);
    expect(site.langs).toEqual(["de"]);
  });

  it("bricht ohne Konto- oder App-URL ab", () => {
    const withoutAccount = { ...BASE_ENV, ACCOUNT_BASE_URL: "" };

    expect(() => loadSite({ env: withoutAccount, target: "staging" })).toThrow(SiteConfigError);
    expect(() => loadSite({ env: withoutAccount, target: "staging" })).toThrow(/ACCOUNT_BASE_URL/);

    const withoutApp = { ...BASE_ENV, APP_BASE_URL: "" };
    expect(() => loadSite({ env: withoutApp, target: "staging" })).toThrow(/APP_BASE_URL/);
  });

  it("akzeptiert nur gültige TAG-IDs", () => {
    expect(() =>
      loadSite({ env: { ...BASE_ENV, EXAMPLE_TAG_ID: "zu-lang-und-falsch" }, target: "staging" }),
    ).toThrow(/EXAMPLE_TAG_ID/);

    expect(() =>
      loadSite({ env: { ...BASE_ENV, EXAMPLE_TAG_ID: "12345" }, target: "staging" }),
    ).toThrow(/EXAMPLE_TAG_ID/);

    expect(loadSite({ env: { ...BASE_ENV, EXAMPLE_TAG_ID: "" }, target: "staging" }).exampleTagUrl).toBe(
      "",
    );
  });

  it("baut Auth-Links mit redirect_uri, Region und Sprache", () => {
    const site = loadSite({ env: BASE_ENV, target: "staging" });

    const login = new URL(authUrl(site, "login"));
    const register = new URL(authUrl(site, "register"));

    expect(login.origin + login.pathname).toBe("https://account.test/login");
    expect(register.origin + register.pathname).toBe("https://account.test/register");

    for (const url of [login, register]) {
      expect(url.searchParams.get("redirect_uri")).toBe("https://www.test/auth/callback");
      expect(url.searchParams.get("lang")).toBe("de");
      expect(url.searchParams.get("region")).toBe("eu");
    }
  });

  it("markiert Produktion als indexierbar und ohne Staging-Banner", () => {
    const production = loadSite({
      env: { ...BASE_ENV, SITE_ENV: "production", NOINDEX: "false" },
      target: "production",
    });

    expect(production.isStaging).toBe(false);
    expect(production.noindex).toBe(false);

    const html = layout({
      site: production,
      path: "/de/",
      title: "Testseite für die Produktion",
      description: "Eine Beschreibung, die lang genug ist, um die Prüfung zu bestehen.",
      body: "<p>Inhalt</p>",
    });

    expect(html).not.toContain('class="env-banner"');
    expect(html).toContain('content="index, follow"');
  });
});

describe("Beispiel-TAG (AC-12, D-7)", () => {
  it("zeigt ohne EXAMPLE_TAG_ID keinen QR und keine Beweisführung", () => {
    const site = loadSite({ env: { ...BASE_ENV, EXAMPLE_TAG_ID: "" }, target: "staging" });
    const card = tagCard(site, "");

    expect(card).toContain("tag-card-empty");
    expect(card).not.toContain("qr-svg");
    expect(card).not.toContain("Diese TAG");
    expect(card).toContain("EXAMPLE_TAG_ID");
  });

  it("zeigt mit EXAMPLE_TAG_ID QR, TAG-ID und Status", () => {
    const site = loadSite({ env: BASE_ENV, target: "staging" });
    const card = tagCard(site, '<svg class="qr-svg" aria-hidden="true"></svg>');

    expect(card).toContain("qr-svg");
    expect(card).toContain("a1b2c3d4");
    expect(card).toContain("status-dot");
    expect(card).toContain('href="https://s.test/t/a1b2c3d4"');
  });
});

describe("HTML-Grundgerüst (AC-25, AC-26)", () => {
  it("setzt Skip-Link, main und Navigation", () => {
    const site = loadSite({ env: BASE_ENV, target: "staging" });
    const html = layout({
      site,
      path: "/de/preise",
      title: "Preise – Test",
      description: "Beschreibung der Preisseite für den Testlauf.",
      body: "<p>Inhalt</p>",
    });

    expect(html).toContain('class="skip-link" href="#main"');
    expect(html).toContain('<main id="main">');
    expect(html).toContain('aria-label="Hauptnavigation"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("<html lang=\"de\">");
  });

  it("escaped Nutzereingaben in Titel und Beschreibung", () => {
    const site = loadSite({ env: BASE_ENV, target: "staging" });
    const html = layout({
      site,
      path: "/de/",
      title: '<script>alert("x")</script>',
      description: 'Ein "Zitat" & <Zeichen>',
      body: "",
    });

    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&amp;");
  });
});
