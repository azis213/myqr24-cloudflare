import { describe, expect, it } from "vitest";

import {
  PASSWORD,
  call,
  createEnv,
  fetchCsrf,
  jsonHeaders,
  login,
  registerAccount,
  verifyAccount,
} from "./support/harness.mjs";

describe("Registrierung ohne Konto (ACC-TC-API-001…004)", () => {
  it("legt nur eine offene Registrierung an und mailt den Aktivierungslink", async () => {
    const { env, eu } = createEnv();
    const { response, token, mails } = await registerAccount(env, { email: "anna@example.com" });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "pending_verification", region: "eu" });

    /* Entscheidend: noch kein Konto-Datensatz, nur die offene Registrierung. */
    expect(eu.count("accounts")).toBe(0);
    expect(eu.count("account_registrations")).toBe(1);

    expect(token).not.toBeNull();
    expect(mails).toContain("anna@example.com");
    expect(mails).toContain("https://account.test/verify?token=");
    expect(mails).toContain("&region=eu");
    expect(mails).toContain("Aktiviere dein");
    expect(mails).toContain("nicht angefordert hast");
  });

  it("bleibt bei erneuter Registrierung neutral und rotiert den Link (API-002)", async () => {
    const { env, eu } = createEnv();

    const first = await registerAccount(env, { email: "anna@example.com" });
    const second = await registerAccount(env, { email: "anna@example.com" });

    expect(second.response.status).toBe(202);
    expect(eu.count("accounts")).toBe(0);
    expect(eu.count("account_registrations")).toBe(1);
    expect(second.mails).toContain("Aktiviere dein");

    /* Nur der zuletzt versendete Link gilt. */
    const stale = await verifyAccount(env, first.token);
    expect(stale.status).toBe(400);
    expect((await stale.json()).error.code).toBe("token_invalid");
  });

  it("informiert bei bestehendem Konto ohne neuen Token", async () => {
    const { env, eu } = createEnv();

    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const again = await registerAccount(env, { email: "anna@example.com" });

    expect(again.response.status).toBe(202);
    expect(again.mails).toContain("existiert bereits");
    expect(eu.count("accounts")).toBe(1);
    expect(eu.rows("SELECT used_at FROM account_registrations")[0].used_at).not.toBeNull();
  });

  it("lehnt ungültige E-Mail-Adressen ab (API-003)", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/api/v1/register", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "keine-mail" }),
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_email");
  });

  it("lehnt eine deaktivierte Region ab", async () => {
    const { env } = createEnv({ REGIONS_ENABLED: "eu" });
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/api/v1/register", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "anna@example.com", region: "world" }),
    });

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("region_not_enabled");
  });
});

describe("Aktivierung mit Passwort (ACC-TC-API-005…010)", () => {
  it("legt das Konto erst beim Einlösen an (API-005)", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    const response = await verifyAccount(env, token, { password: PASSWORD });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "verified",
      email: "anna@example.com",
      region: "eu",
    });

    const rows = eu.rows(
      "SELECT email, region, status, password_hash, password_salt, email_verified_at FROM accounts",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("active");
    expect(rows[0].region).toBe("eu");
    expect(rows[0].password_hash.startsWith("pbkdf2-sha256$")).toBe(true);
    expect(rows[0].password_salt.length).toBeGreaterThan(10);
    expect(rows[0].email_verified_at).not.toBeNull();
  });

  it("verlangt ein Passwort mit Mindestlänge (API-008)", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    const missing = await verifyAccount(env, token, { password: "" });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error.code).toBe("weak_password");

    const weak = await verifyAccount(env, token, { password: "kurz" });
    expect(weak.status).toBe(400);
    expect((await weak.json()).error.code).toBe("weak_password");

    expect(eu.count("accounts")).toBe(0);
    expect(eu.rows("SELECT used_at FROM account_registrations")[0].used_at).toBeNull();
  });

  it("löst den Token genau einmal ein (API-006/007)", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    expect((await verifyAccount(env, token)).status).toBe(200);

    const second = await verifyAccount(env, token);
    expect(second.status).toBe(400);
    expect((await second.json()).error.code).toBe("token_used");
  });

  it("meldet abgelaufene und unbekannte Tokens (API-006)", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    eu.rows("UPDATE account_registrations SET expires_at = ?", "2000-01-01T00:00:00.000Z");

    const expired = await verifyAccount(env, token);
    expect(expired.status).toBe(400);
    expect((await expired.json()).error.code).toBe("token_expired");

    const unknown = await verifyAccount(env, "a".repeat(43));
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error.code).toBe("token_invalid");
  });

  it("erlaubt die Anmeldung erst nach der Aktivierung (API-009)", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    const before = await login(env, { email: "anna@example.com" });
    expect(before.response.status).toBe(401);
    expect((await before.response.json()).error.code).toBe("invalid_credentials");

    await verifyAccount(env, token, { password: PASSWORD });

    const after = await login(env, { email: "anna@example.com", password: PASSWORD });
    expect(after.response.status).toBe(200);
  });

  it("sendet erneut, ohne die Existenz zu bestätigen (API-010)", async () => {
    const { env, eu } = createEnv();
    const csrf = await fetchCsrf(env);

    const unknown = await call(env, "/api/v1/resend-verification", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "niemand@example.com" }),
    });

    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual({ status: "pending_verification" });
    expect(eu.count("account_registrations")).toBe(0);
  });

  it("ersetzt beim erneuten Senden den alten Link", async () => {
    const { env } = createEnv();
    const first = await registerAccount(env, { email: "anna@example.com" });
    const csrf = await fetchCsrf(env);

    await call(env, "/api/v1/resend-verification", {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email: "anna@example.com" }),
    });

    const stale = await verifyAccount(env, first.token);
    expect(stale.status).toBe(400);
    expect((await stale.json()).error.code).toBe("token_invalid");
  });
});
