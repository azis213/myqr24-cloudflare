import { describe, expect, it } from "vitest";

import { loadConfig, normalizeApiBasePath } from "../src/config";

describe("API_BASE_PATH (ACC-TC-CFG-001…003)", () => {
  it("normalisiert api/v1, /api/v1/ und /api/v1", () => {
    expect(normalizeApiBasePath("api/v1")).toBe("/api/v1");
    expect(normalizeApiBasePath("/api/v1/")).toBe("/api/v1");
    expect(normalizeApiBasePath("/api/v1")).toBe("/api/v1");
    expect(normalizeApiBasePath("  /auth/v1  ")).toBe("/auth/v1");
  });

  it("lehnt leere, relative und unsaubere Werte ab", () => {
    for (const invalid of ["", "   ", "/", "//", "/api/../v1", "/api/v1?x=1", "/api/v1#a", "/api v1"]) {
      expect(normalizeApiBasePath(invalid)).toBeNull();
    }
    expect(normalizeApiBasePath(`/${"a".repeat(80)}`)).toBeNull();
  });
});

describe("Konfiguration (ACC-TC-CFG-004/005)", () => {
  it("entfernt Duplikate und behält die Katalogreihenfolge", () => {
    const result = loadConfig({ REGIONS_ENABLED: "worLd, eu ,eu" });

    expect(result.ok).toBe(true);
    expect(result.config.regionsEnabled).toEqual(["eu", "world"]);
    expect(result.config.workerRegion).toBe("eu");
  });

  it("verlangt WORKER_REGION innerhalb von REGIONS_ENABLED", () => {
    const result = loadConfig({ REGIONS_ENABLED: "eu,world", WORKER_REGION: "us" });

    expect(result).toEqual({ ok: false, reason: "WORKER_REGION" });
  });

  it("lehnt unbekannte Regionscodes und leere Listen ab", () => {
    expect(loadConfig({ REGIONS_ENABLED: "eu,mars" }).ok).toBe(false);
    expect(loadConfig({ REGIONS_ENABLED: "" }).ok).toBe(false);
  });

  it("lehnt Wildcards und Port 25 ab", () => {
    expect(loadConfig({ CORS_ALLOWED_ORIGINS: "*" })).toEqual({
      ok: false,
      reason: "CORS_ALLOWED_ORIGINS",
    });
    expect(loadConfig({ SMTP_PORT: "25" })).toEqual({ ok: false, reason: "SMTP_PORT" });
  });

  it("verlangt Secure bei SameSite=None", () => {
    expect(
      loadConfig({ SESSION_COOKIE_SAME_SITE: "None", SESSION_COOKIE_SECURE: "false" }),
    ).toEqual({ ok: false, reason: "SESSION_COOKIE_SAME_SITE_SECURE" });
  });

  it("akzeptiert normale Werte und setzt Defaults", () => {
    const result = loadConfig({});

    expect(result.ok).toBe(true);
    expect(result.config.apiBasePath).toBe("/api/v1");
    expect(result.config.regionsEnabled).toEqual(["eu", "world"]);
    expect(result.config.passwordMinLength).toBe(10);
    expect(result.config.clientTransportPolicy).toBe("browser-only");
    expect(result.config.appRedirectUris).toEqual([]);
  });

  it("normalisiert APP_REDIRECT_URIS und CORS-Origins", () => {
    const result = loadConfig({
      APP_REDIRECT_URIS: "https://app.test/auth/callback, https://app.test/zwei",
      CORS_ALLOWED_ORIGINS: "https://app.test/,https://app.test",
    });

    expect(result.ok).toBe(true);
    expect(result.config.appRedirectUris).toEqual([
      "https://app.test/auth/callback",
      "https://app.test/zwei",
    ]);
    expect(result.config.corsAllowedOrigins).toEqual(["https://app.test"]);
  });
});
