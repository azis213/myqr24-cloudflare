import { describe, expect, it } from "vitest";

import { APP_ORIGIN, call, createEnv, fetchCsrf, jsonHeaders } from "./support/harness.mjs";

const PASSWORD = "korrekt-horse-battery";

describe("Herkunft und CSRF (ACC-TC-SEC-001…003, DISP-004)", () => {
  it("verlangt Origin und CSRF-Token", async () => {
    const { env } = createEnv();

    const noOrigin = await call(env, "/api/v1/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });
    expect(noOrigin.status).toBe(403);
    expect((await noOrigin.json()).error.code).toBe("client_transport_forbidden");

    const foreignOrigin = await call(env, "/api/v1/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.test" },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });
    expect(foreignOrigin.status).toBe(403);
    expect((await foreignOrigin.json()).error.code).toBe("origin_forbidden");

    const csrf = await fetchCsrf(env);
    const noCsrf = await call(env, "/api/v1/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_ORIGIN, cookie: csrf.cookie },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });
    expect(noCsrf.status).toBe(403);
    expect((await noCsrf.json()).error.code).toBe("csrf_invalid");
  });

  it("erlaubt Same-Origin-Formulare ohne Origin-Header (Regression zu 8.3)", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    /* Safari und Datenschutz-Setups senden beim Same-Origin-POST teils nur
     * `Sec-Fetch-Site` – der Double-Submit muss dann allein entscheiden. */
    const sameOrigin = await call(env, "/api/v1/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        "x-csrf-token": csrf.token,
        cookie: csrf.cookie,
      },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });

    expect(sameOrigin.status).toBe(401);
    expect((await sameOrigin.json()).error.code).toBe("invalid_credentials");

    /* Ohne Origin/Referer, aber mit `Sec-Fetch-Site: cross-site` bleibt gesperrt. */
    const crossSite = await call(env, "/api/v1/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "cross-site",
        "x-csrf-token": csrf.token,
        cookie: csrf.cookie,
      },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });

    expect(crossSite.status).toBe(403);
    expect((await crossSite.json()).error.code).toBe("origin_forbidden");
  });

  it("erlaubt origin-lose Clients nur mit passender Policy (CLIENT-001/002)", async () => {
    const strict = createEnv();
    const blocked = await call(strict.env, "/api/v1/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error.code).toBe("client_transport_forbidden");

    const open = createEnv({ CLIENT_TRANSPORT_POLICY: "browser-and-native" });
    const csrf = await fetchCsrf(open.env);
    const allowed = await call(open.env, "/api/v1/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-csrf-token": csrf.token, cookie: csrf.cookie },
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD }),
    });
    /* Kein Konto vorhanden, aber die Herkunftsprüfung wurde passiert. */
    expect(allowed.status).toBe(401);
    expect((await allowed.json()).error.code).toBe("invalid_credentials");
  });

  it("beantwortet den Preflight nur für erlaubte Origins (SEC-004)", async () => {
    const { env } = createEnv();

    const allowed = await call(env, "/api/v1/login", {
      method: "OPTIONS",
      headers: { origin: APP_ORIGIN },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(APP_ORIGIN);
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");

    const denied = await call(env, "/api/v1/login", {
      method: "OPTIONS",
      headers: { origin: "https://evil.test" },
    });
    expect(denied.status).toBe(403);
  });

  it("prüft API-Keys konstantzeitig und fail-closed (SEC-005/006)", async () => {
    const { env } = createEnv();

    const wrong = await call(env, "/api/v1/session/verify?token=egal", {
      headers: { "x-api-key": "falsch" },
    });
    expect(wrong.status).toBe(401);

    const disabled = createEnv({ ACCOUNT_FRONTEND_API_KEY: "" });
    const response = await call(disabled.env, "/api/v1/session/verify?token=egal");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("api_key_disabled");
  });

  it("setzt no-store auf jeder Antwort (DISP-004)", async () => {
    const { env } = createEnv();
    const response = await call(env, "/api/v1/regions");

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("Dispatch (ACC-TC-DISP-001…003)", () => {
  it("folgt einem anderen API_BASE_PATH (DISP-001)", async () => {
    const { env } = createEnv({ API_BASE_PATH: "/auth/v1" });

    const moved = await call(env, "/auth/v1/regions");
    expect(moved.status).toBe(200);

    const old = await call(env, "/api/v1/regions");
    expect(old.status).toBe(404);
  });

  it("liefert 404 für unbekannte Pfade (DISP-002)", async () => {
    const { env } = createEnv();

    const response = await call(env, "/api/v1/gibt-es-nicht");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("meldet config_invalid bei kaputter Konfiguration", async () => {
    const { env } = createEnv({ REGIONS_ENABLED: "eu,mars" });

    const response = await call(env, "/api/v1/regions");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("config_invalid");
  });

  it("meldet region_unavailable ohne Binding statt eines Fallbacks", async () => {
    const { env, eu } = createEnv();
    const withoutEu = { ...env, DB_EU: undefined };

    const response = await call(withoutEu, "/api/v1/regions?region=eu");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("region_unavailable");
    expect(eu.count("accounts")).toBe(0);
  });

  it("setzt das Region-Cookie nur bei expliziter Auswahl", async () => {
    const { env } = createEnv();

    const explicit = await call(env, "/api/v1/csrf?region=world");
    expect(
      explicit.headers.getSetCookie().some((entry) => entry.startsWith("myqr24_account_region=world")),
    ).toBe(true);

    const implicit = await call(env, "/api/v1/csrf");
    expect(
      implicit.headers.getSetCookie().some((entry) => entry.startsWith("myqr24_account_region=")),
    ).toBe(false);
  });
});
