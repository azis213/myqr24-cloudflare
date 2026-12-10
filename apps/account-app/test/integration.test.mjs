import { describe, expect, it } from "vitest";

import {
  APP_ORIGIN,
  REDIRECT_URI,
  call,
  captureMails,
  createEnv,
  fetchCsrf,
  login,
  registerAccount,
  verifyAccount,
} from "./support/harness.mjs";

const PASSWORD = "korrekt-horse-battery";

async function verifiedAccount(env, email = "anna@example.com") {
  const { token } = await registerAccount(env, { email });
  await verifyAccount(env, token);
}

async function loginViaForm(env, extra = {}) {
  const csrf = await fetchCsrf(env);

  const form = new URLSearchParams({
    _csrf: csrf.token,
    email: "anna@example.com",
    password: PASSWORD,
    region: "eu",
    ...extra,
  });

  return call(env, "/login", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: APP_ORIGIN,
      cookie: csrf.cookie,
    },
    body: form.toString(),
    redirect: "manual",
  });
}

describe("Code-Tausch für Muster B (ACC-TC-INT-001…010)", () => {
  it("leitet mit Einmal-Code zurück und tauscht ihn gegen ein Token", async () => {
    const { env, eu } = createEnv();
    await verifiedAccount(env);

    const response = await loginViaForm(env, { redirect_uri: REDIRECT_URI, state: "abc123" });

    expect(response.status).toBe(303);
    const location = response.headers.get("location");
    expect(location.startsWith(`${REDIRECT_URI}?code=`)).toBe(true);
    expect(location).toContain("state=abc123");
    expect(location).not.toContain("v1.");

    const code = new URL(location).searchParams.get("code");
    expect(eu.count("account_auth_codes")).toBe(1);

    const exchange = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "test-frontend-api-key" },
      body: JSON.stringify({ code, redirect_uri: REDIRECT_URI }),
    });

    expect(exchange.status).toBe(200);
    const payload = await exchange.json();
    expect(payload.status).toBe("authenticated");
    expect(payload.user.email).toBe("anna@example.com");
    expect(typeof payload.token).toBe("string");

    const replay = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "test-frontend-api-key" },
      body: JSON.stringify({ code, redirect_uri: REDIRECT_URI }),
    });
    expect(replay.status).toBe(400);
    expect((await replay.json()).error.code).toBe("code_used");
  });

  it("lehnt ein nicht registriertes Rücksprungziel ab (INT-002)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    const response = await loginViaForm(env, { redirect_uri: "https://evil.test/cb" });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Rücksprungziel");
  });

  it("verlangt für den Tausch einen API-Key (INT-008)", async () => {
    const { env } = createEnv({ ACCOUNT_FRONTEND_API_KEY: "" });

    const response = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "x".repeat(43), redirect_uri: REDIRECT_URI }),
    });

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("api_key_disabled");
  });

  it("meldet ein falsches Rücksprungziel beim Tausch (INT-007)", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    const response = await loginViaForm(env, { redirect_uri: REDIRECT_URI });
    const code = new URL(response.headers.get("location")).searchParams.get("code");

    const exchange = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "test-frontend-api-key" },
      body: JSON.stringify({ code, redirect_uri: "https://app.test/andere" }),
    });

    expect(exchange.status).toBe(400);
    expect((await exchange.json()).error.code).toBe("invalid_redirect_uri");
  });

  it("liefert beim API-Login ohne redirect_uri kein Token in einer URL", async () => {
    const { env } = createEnv();
    await verifiedAccount(env);

    const { response } = await login(env, { email: "anna@example.com" });
    const payload = await response.json();

    expect(payload.token.startsWith("v1.")).toBe(true);
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("Mail-Fallback (ACC-TC-MAIL-001/002/004)", () => {
  it("protokolliert statt zu senden, wenn kein Passwort gesetzt ist", async () => {
    const { env } = createEnv({ MAIL_DELIVERY: "smtp", ACCOUNT_EMAIL_ACCOUNT_PWD: "" });
    const csrf = await fetchCsrf(env);

    const captured = await captureMails(() =>
      call(env, "/api/v1/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: APP_ORIGIN,
          "x-csrf-token": csrf.token,
          cookie: csrf.cookie,
        },
        body: JSON.stringify({ email: "anna@example.com", password: PASSWORD, region: "eu" }),
      }),
    );

    expect(captured.result.status).toBe(202);
    expect(captured.text).toContain("ACCOUNT_EMAIL_ACCOUNT_PWD is not configured");
  });

  it("baut den Verifikationslink aus PUBLIC_BASE_URL und Region (MAIL-004)", async () => {
    const { env } = createEnv();
    const { mails } = await registerAccount(env, { email: "anna@example.com" });

    expect(mails).toContain("https://account.test/verify?token=");
    expect(mails).toContain("&region=eu");
  });

  it("reicht redirect_uri und state in den Mail-Link durch", async () => {
    const { env } = createEnv();
    const csrf = await fetchCsrf(env);

    const captured = await captureMails(() =>
      call(env, "/api/v1/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: APP_ORIGIN,
          "x-csrf-token": csrf.token,
          cookie: csrf.cookie,
        },
        body: JSON.stringify({
          email: "bob@example.com",
          password: PASSWORD,
          region: "eu",
          redirect_uri: REDIRECT_URI,
          state: "xyz",
        }),
      }),
    );

    expect(captured.result.status).toBe(202);
    expect(captured.text).toContain(`redirect_uri=${encodeURIComponent(REDIRECT_URI)}`);
    expect(captured.text).toContain("state=xyz");
  });
});
