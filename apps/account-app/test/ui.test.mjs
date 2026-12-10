import { describe, expect, it } from "vitest";

import { APP_ORIGIN, call, createEnv, fetchCsrf, registerAccount, verifyAccount } from "./support/harness.mjs";

const PASSWORD = "korrekt-horse-battery";

describe("HTML-Oberfläche (ACC-WP-10)", () => {
  it("zeigt die Regionsauswahl mit Flagge und WORKER_REGION als Vorauswahl", async () => {
    const { env } = createEnv();
    const response = await call(env, "/login");
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(page).toContain("🇪🇺 Europa");
    expect(page).toContain("🌍 Welt (übrige Regionen)");
    expect(page).toContain('<option value="eu" selected>');
    expect(page).toContain('name="_csrf"');
  });

  it("setzt das CSRF-Cookie beim ersten Seitenaufruf", async () => {
    const { env } = createEnv();
    const response = await call(env, "/");

    expect(
      response.headers.getSetCookie().some((entry) => entry.startsWith("myqr24_account_csrf=")),
    ).toBe(true);
  });

  it("leitet ohne Session von /account auf /login", async () => {
    const { env } = createEnv();
    const response = await call(env, "/account", { redirect: "manual" });

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login");
  });

  it("zeigt nach falscher Anmeldung eine Fehlerbox mit Region und behält die E-Mail", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    const form = new URLSearchParams({
      _csrf: csrf.token,
      email: "anna@example.com",
      password: "falsch-falsch",
      region: "eu",
    });

    const response = await call(env, "/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: form.toString(),
    });

    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page).toContain('role="alert"');
    expect(page).toContain("richtige Region gewählt hast");
    expect(page).toContain("Gesucht in: 🇪🇺 Europa");
    expect(page).toContain('value="anna@example.com"');
    expect(page).not.toContain("falsch-falsch");
  });

  it("meldet angemeldete Nutzer auf /account an und zeigt die Region", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const csrf = await fetchCsrf(env);
    const loginResponse = await call(env, "/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: new URLSearchParams({
        _csrf: csrf.token,
        email: "anna@example.com",
        password: PASSWORD,
        region: "eu",
      }).toString(),
      redirect: "manual",
    });

    expect(loginResponse.status).toBe(303);

    const sessionCookie = loginResponse
      .headers.getSetCookie()
      .find((entry) => entry.startsWith("myqr24_account_session="));
    expect(sessionCookie).toBeDefined();

    const cookieHeader = sessionCookie.split(";")[0];

    const account = await call(env, "/account", { headers: { cookie: cookieHeader } });
    const page = await account.text();

    expect(account.status).toBe(200);
    expect(page).toContain("anna@example.com");
    expect(page).toContain("Rollen");
  });
});
