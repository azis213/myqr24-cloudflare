import { describe, expect, it } from "vitest";

import { call, createEnv, login, registerAccount, verifyAccount } from "./support/harness.mjs";

async function verifiedAccount(env, email = "anna@example.com") {
  const { token } = await registerAccount(env, { email });
  await verifyAccount(env, token);
}

describe("Login (ACC-TC-API-008…011, LOGIN-001/002)", () => {
  it("verweigert die Anmeldung vor der Aktivierung (API-008)", async () => {
    const { env, eu } = createEnv();
    await registerAccount(env, { email: "anna@example.com" });

    const { response } = await login(env, { email: "anna@example.com" });

    /* Ohne Aktivierung existiert kein Konto: neutrale Antwort wie bei falschem Passwort. */
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("invalid_credentials");
    expect(eu.count("accounts")).toBe(0);
  });

  it("antwortet bei unbekannter E-Mail und falschem Passwort byte-gleich (API-009)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    const wrongPassword = await login(env, { email: "anna@example.com", password: "falsch-falsch" });
    const unknownEmail = await login(env, { email: "niemand@example.com" });

    expect(wrongPassword.response.status).toBe(401);
    expect(unknownEmail.response.status).toBe(401);
    expect(await wrongPassword.response.clone().text()).toBe(
      await unknownEmail.response.clone().text(),
    );

    const payload = await wrongPassword.response.json();
    expect(payload.error.code).toBe("invalid_credentials");
    expect(payload.error.region).toBe("eu");
    expect(payload.error.hint).toBe("check_region");
    expect(payload.error.retryWithRegion).toEqual(["world"]);
  });

  it("sperrt das Konto nach fünf Fehlversuchen (API-010)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { response } = await login(env, { email: "anna@example.com", password: "falsch-falsch" });
      expect(response.status).toBe(401);
    }

    const locked = await login(env, { email: "anna@example.com", password: "falsch-falsch" });
    expect(locked.response.status).toBe(429);
    expect((await locked.response.json()).error.code).toBe("account_locked");
  });

  it("meldet erfolgreich an und setzt beide Cookies (API-011)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    const { response } = await login(env, { email: "anna@example.com" });
    expect(response.status).toBe(200);

    const payload = await response.json();
    expect(payload.status).toBe("authenticated");
    expect(payload.region).toBe("eu");
    expect(payload.user.email).toBe("anna@example.com");
    expect(payload.user.roles).toEqual([]);

    const cookies = response.headers.getSetCookie();
    expect(cookies.some((entry) => entry.startsWith("myqr24_account_session="))).toBe(true);
    expect(cookies.some((entry) => entry.startsWith("myqr24_account_csrf="))).toBe(true);
  });

  it("findet ein Konto nicht in der falschen Region (LOGIN-001)", async () => {
    const { env, eu } = createEnv();
    await verifiedAccount(env);

    const wrongRegion = await login(env, { email: "anna@example.com", region: "world" });

    expect(wrongRegion.response.status).toBe(401);
    const payload = await wrongRegion.response.json();
    expect(payload.error.region).toBe("world");
    expect(payload.error.retryWithRegion).toEqual(["eu"]);
    expect(eu.count("accounts")).toBe(1);
  });

  it("erzeugt eigenständige Identitäten je Region (LOGIN-003)", async () => {
    const { env, eu, world } = createEnv();

    const inEu = await registerAccount(env, { email: "anna@example.com", region: "eu" });
    const inWorld = await registerAccount(env, { email: "anna@example.com", region: "world" });

    expect(inEu.response.status).toBe(202);
    expect(inWorld.response.status).toBe(202);

    await verifyAccount(env, inEu.token, { region: "eu" });
    await verifyAccount(env, inWorld.token, { region: "world" });

    expect(eu.count("accounts")).toBe(1);
    expect(world.count("accounts")).toBe(1);

    const euId = eu.rows("SELECT id FROM accounts")[0].id;
    const worldId = world.rows("SELECT id FROM accounts")[0].id;
    expect(euId).not.toBe(worldId);
  });
});

describe("Session (ACC-TC-API-012/013/014, LOGIN-004)", () => {
  it("liefert das Konto über Bearer und prüft gegen die Token-Region", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);
    const { response } = await login(env, { email: "anna@example.com" });
    const { token } = await response.json();

    const session = await call(env, "/api/v1/session", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(session.status).toBe(200);
    const body = await session.json();
    expect(body.authenticated).toBe(true);
    expect(body.user.email).toBe("anna@example.com");
    expect(body.user.roles).toEqual([]);

    /* Ein Token aus `eu` authentisiert in einer fremden Umgebung nicht. */
    const foreign = createEnv();
    const rejected = await call(foreign.env, "/api/v1/session", {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(rejected.status).toBe(401);
  });

  it("verifiziert Tokens nur mit API-Key (API-013)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);
    const { response } = await login(env, { email: "anna@example.com" });
    const { token } = await response.json();

    const withoutKey = await call(env, `/api/v1/session/verify?token=${token}`);
    expect(withoutKey.status).toBe(401);

    const withKey = await call(env, `/api/v1/session/verify?token=${token}`, {
      headers: { "x-api-key": "test-frontend-api-key" },
    });
    expect(withKey.status).toBe(200);
    const payload = await withKey.json();
    expect(payload.valid).toBe(true);
    expect(payload.claims.region).toBe("eu");
    expect(payload.claims.roles).toEqual([]);

    const broken = await call(env, "/api/v1/session/verify?token=kaputt", {
      headers: { "x-api-key": "test-frontend-api-key" },
    });
    expect(await broken.json()).toEqual({ valid: false, reason: "malformed" });
  });

  it("veröffentlicht den Regionskatalog (API-014)", async () => {
    const { env } = createEnv();
    const response = await call(env, "/api/v1/regions");

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.workerRegion).toBe("eu");
    expect(payload.regions.map((entry) => entry.code)).toEqual(["eu", "world"]);
    expect(payload.regions[0].flag).toBe("🇪🇺");
    expect(payload.regions[0].isWorkerRegion).toBe(true);
    expect(payload.regions.every((entry) => entry.dbAvailable)).toBe(true);
  });
});
