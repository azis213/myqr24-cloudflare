import { describe, expect, it } from "vitest";

import { call, createAccount, createEnv, login } from "./support/harness.mjs";

/**
 * Geschlossene Testphase (`HOME_APP_USER_COUNT`, Spezifikation Kapitel 6 des
 * Umsetzungsplans): Es dürfen nur so viele verschiedene Konten anmelden, wie die
 * Variable erlaubt. Gezählt wird einmalig beim ersten erfolgreichen Login.
 */

async function loggedInAccount(env, email) {
  await createAccount(env, { email });
  const { response } = await login(env, { email });

  return response;
}

describe("Zugangslimit HOME_APP_USER_COUNT (TC-QUOTA-01…07)", () => {
  it("lässt genau so viele Konten zu, wie das Limit erlaubt (TC-QUOTA-01)", async () => {
    const { env, eu } = createEnv({ HOME_APP_USER_COUNT: "2" });

    expect((await loggedInAccount(env, "anna@example.com")).status).toBe(200);
    expect((await loggedInAccount(env, "bea@example.com")).status).toBe(200);

    expect(eu.count("access_quota_members")).toBe(2);
  });

  it("weist das nächste Konto mit user_limit_reached ab (TC-QUOTA-02)", async () => {
    const { env, eu } = createEnv({ HOME_APP_USER_COUNT: "2" });

    /* Konten vor dem Erreichen des Limits anlegen: die Aktivierung ist dann frei. */
    await createAccount(env, { email: "anna@example.com" });
    await createAccount(env, { email: "bea@example.com" });
    await createAccount(env, { email: "cara@example.com" });

    expect((await login(env, { email: "anna@example.com" })).response.status).toBe(200);
    expect((await login(env, { email: "bea@example.com" })).response.status).toBe(200);

    const { response } = await login(env, { email: "cara@example.com" });
    const payload = await response.json();

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("user_limit_reached");
    expect(payload.error.limit).toBe(2);
    expect(
      response.headers
        .getSetCookie()
        .some((entry) => entry.startsWith("myqr24_account_session=")),
    ).toBe(false);
    expect(eu.count("access_quota_members")).toBe(2);
  });

  it("zählt ein bereits aufgenommenes Konto nicht erneut (TC-QUOTA-03)", async () => {
    const { env, eu } = createEnv({ HOME_APP_USER_COUNT: "1" });

    await loggedInAccount(env, "anna@example.com");

    const second = await login(env, { email: "anna@example.com" });

    expect(second.response.status).toBe(200);
    expect(eu.count("access_quota_members")).toBe(1);
  });

  it("verweigert neue Registrierungen, wenn das Limit erreicht ist (TC-QUOTA-04)", async () => {
    const { env, eu } = createEnv({ HOME_APP_USER_COUNT: "1" });

    await loggedInAccount(env, "anna@example.com");

    const csrf = await call(env, "/api/v1/csrf?region=eu");
    const token = (await csrf.json()).csrf_token;
    const cookie = csrf.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .join("; ");

    const registration = await call(env, "/api/v1/register?region=eu", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://app.test",
        "x-csrf-token": token,
        cookie,
      },
      body: JSON.stringify({ email: "neu@example.com", region: "eu" }),
    });

    expect(registration.status).toBe(403);
    expect((await registration.json()).error.code).toBe("user_limit_reached");

    const stored = eu.rows("SELECT email FROM account_registrations").map((row) => row.email);
    expect(stored).not.toContain("neu@example.com");
  });

  it("ist ohne Limit unbegrenzt (TC-QUOTA-05)", async () => {
    const { env, eu } = createEnv({ HOME_APP_USER_COUNT: "0" });

    expect((await loggedInAccount(env, "anna@example.com")).status).toBe(200);
    expect((await loggedInAccount(env, "bea@example.com")).status).toBe(200);
    expect((await loggedInAccount(env, "cara@example.com")).status).toBe(200);

    expect(eu.count("access_quota_members")).toBe(0);
  });

  it("bricht bei ungültigem Wert mit config_invalid ab (TC-QUOTA-06)", async () => {
    const { env } = createEnv({ HOME_APP_USER_COUNT: "zehn" });

    const response = await call(env, "/api/v1/regions");
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.error.code).toBe("config_invalid");

    const negative = createEnv({ HOME_APP_USER_COUNT: "-1" });
    expect((await call(negative.env, "/api/v1/regions")).status).toBe(503);
  });

  it("behält bestehende Konten, wenn das Limit gesenkt wird (TC-QUOTA-07)", async () => {
    const { env } = createEnv({ HOME_APP_USER_COUNT: "2" });

    await createAccount(env, { email: "anna@example.com" });
    await createAccount(env, { email: "bea@example.com" });
    await createAccount(env, { email: "cara@example.com" });

    await login(env, { email: "anna@example.com" });
    await login(env, { email: "bea@example.com" });

    env.HOME_APP_USER_COUNT = "1";

    expect((await login(env, { email: "anna@example.com" })).response.status).toBe(200);
    expect((await login(env, { email: "bea@example.com" })).response.status).toBe(200);
    expect((await login(env, { email: "cara@example.com" })).response.status).toBe(403);
  });
});
