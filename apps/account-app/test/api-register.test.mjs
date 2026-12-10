import { describe, expect, it } from "vitest";

import {
  call,
  createEnv,
  fetchCsrf,
  jsonHeaders,
  registerAccount,
  verifyAccount,
} from "./support/harness.mjs";

const PASSWORD = "korrekt-horse-battery";

describe("Registrierung (ACC-TC-API-001…004)", () => {
  it("registriert, protokolliert die Mail im log-Modus und antwortet 202", async () => {
    const { env } = createEnv();
    const { response, token, mails } = await registerAccount(env, { email: "anna@example.com" });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "pending_verification", region: "eu" });
    expect(token).not.toBeNull();
    expect(mails).toContain("anna@example.com");
  });

  it("bleibt bei doppelter Registrierung neutral (API-002)", async () => {
    const { env, eu } = createEnv();

    await registerAccount(env, { email: "anna@example.com" });
    const second = await registerAccount(env, { email: "anna@example.com" });

    expect(second.response.status).toBe(202);
    expect(eu.count("accounts")).toBe(1);
    expect(second.mails).toContain("existiert bereits");
  });

  it("lehnt ungültige E-Mail und zu kurze Passwörter ab (API-003/004)", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    const invalidEmail = await call(env, "/api/v1/register", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "keine-mail", password: PASSWORD }),
    });
    expect(invalidEmail.status).toBe(400);
    expect((await invalidEmail.json()).error.code).toBe("invalid_email");

    const weak = await call(env, "/api/v1/register", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "bob@example.com", password: "kurz" }),
    });
    expect(weak.status).toBe(400);
    expect((await weak.json()).error.code).toBe("weak_password");
  });

  it("lehnt eine deaktivierte Region ab", async () => {
    const { env } = createEnv({ REGIONS_ENABLED: "eu" });
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/api/v1/register", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "anna@example.com", password: PASSWORD, region: "world" }),
    });

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("region_not_enabled");
  });
});

describe("E-Mail-Verifikation (ACC-TC-API-005…007)", () => {
  it("löst den Token genau einmal ein (API-005/007)", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    const first = await verifyAccount(env, token);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      status: "verified",
      email: "anna@example.com",
      region: "eu",
    });

    const second = await verifyAccount(env, token);
    expect(second.status).toBe(400);
    expect((await second.json()).error.code).toBe("token_used");
  });

  it("meldet abgelaufene Tokens (API-006)", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    eu.rows("UPDATE account_email_verifications SET expires_at = ?", "2000-01-01T00:00:00.000Z");

    const response = await verifyAccount(env, token);
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("token_expired");
  });

  it("meldet unbekannte Tokens", async () => {
    const { env } = createEnv();
    const response = await verifyAccount(env, "a".repeat(43));

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("token_invalid");
  });

  it("sendet erneut, ohne die Existenz zu bestätigen", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/api/v1/resend-verification", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "niemand@example.com" }),
    });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "pending_verification" });
  });

  it("entwertet ältere Tokens beim erneuten Senden", async () => {
    const { env, eu } = createEnv();
    const first = await registerAccount(env, { email: "anna@example.com" });
    const csrf = await fetchCsrf(env);

    await call(env, "/api/v1/resend-verification", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "anna@example.com" }),
    });

    const open = eu.rows("SELECT used_at FROM account_email_verifications");
    expect(open).toHaveLength(2);
    expect(open.filter((row) => row.used_at === null)).toHaveLength(1);

    const stale = await verifyAccount(env, first.token);
    expect(stale.status).toBe(400);
    expect((await stale.json()).error.code).toBe("token_used");
  });
});
