/**
 * Test-Harness: baut eine Umgebung mit zwei echten SQLite-Datenbanken (Region
 * `eu` und `world`) und ruft den Worker über seinen `fetch`-Handler auf.
 */
import { readFileSync } from "node:fs";

import worker from "../../src/index";
import { TestD1 } from "./sqlite-d1.mjs";

const SCHEMA = readFileSync(new URL("../../database/main.sql", import.meta.url), "utf8");

export const BASE_URL = "https://account.test";
export const APP_ORIGIN = "https://app.test";
export const REDIRECT_URI = "https://app.test/auth/callback";
export const PASSWORD = "korrekt-horse-battery";

export function createEnv(overrides = {}) {
  const eu = new TestD1(SCHEMA);
  const world = new TestD1(SCHEMA);

  const env = {
    DB_EU: eu,
    DB_WORLD: world,
    ACCOUNT_SESSION_SIGNING_SECRET: "test-session-signing-secret-000000001",
    ACCOUNT_FRONTEND_API_KEY: "test-frontend-api-key",
    ACCOUNT_EMAIL_ACCOUNT_PWD: "",
    API_BASE_PATH: "/api/v1",
    REGIONS_ENABLED: "eu,world",
    WORKER_REGION: "eu",
    PUBLIC_BASE_URL: BASE_URL,
    SESSION_COOKIE_SECURE: "false",
    MAIL_DELIVERY: "log",
    CORS_ALLOWED_ORIGINS: APP_ORIGIN,
    APP_REDIRECT_URIS: REDIRECT_URI,
    REQUEST_THROTTLE_MAX: "1000",
    ...overrides,
  };

  return { env, eu, world };
}

const executionCtx = { waitUntil() {}, passThroughOnException() {} };

export function call(env, path, init = {}) {
  return worker.fetch(new Request(`${BASE_URL}${path}`, init), env, executionCtx);
}

function cookiePairs(response) {
  const headers = response.headers;

  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  const single = headers.get("set-cookie");
  return single === null ? [] : [single];
}

function cookieValue(setCookies, name) {
  for (const entry of setCookies) {
    const match = new RegExp(`(?:^|,\\s*)${name}=([^;]+)`).exec(entry);

    if (match) {
      return match[1];
    }
  }

  return null;
}

/** Holt CSRF-Cookie und -Token über den JSON-Endpunkt (Muster A). */
export async function fetchCsrf(env, region = "eu") {
  const response = await call(env, `/api/v1/csrf?region=${region}`);
  const body = await response.json();
  const cookies = cookiePairs(response);

  return {
    token: body.csrf_token,
    cookie: `myqr24_account_csrf=${cookieValue(cookies, "myqr24_account_csrf")}`,
  };
}

export function jsonHeaders(csrf, extra = {}) {
  return {
    "content-type": "application/json",
    origin: APP_ORIGIN,
    "x-csrf-token": csrf.token,
    cookie: csrf.cookie,
    ...extra,
  };
}

/** Sammelt die im `log`-Modus protokollierten Mails. */
export async function captureMails(run) {
  const lines = [];
  const original = console.log;

  console.log = (...args) => {
    lines.push(args.map((value) => String(value)).join(" "));
  };

  try {
    const result = await run();
    return { result, lines, text: lines.join("\n") };
  } finally {
    console.log = original;
  }
}

export function extractVerificationToken(text) {
  const match = /\/verify\?token=([A-Za-z0-9_-]+)/.exec(text);
  return match ? match[1] : null;
}

/** Registriert eine Adresse (nur E-Mail) und liefert den Aktivierungs-Token aus dem Mail-Log. */
export async function registerAccount(env, { email, region = "eu" }) {
  const csrf = await fetchCsrf(env, region);

  const captured = await captureMails(() =>
    call(env, `/api/v1/register?region=${region}`, {
      method: "POST",
      headers: jsonHeaders(csrf),
      body: JSON.stringify({ email, region }),
    }),
  );

  return {
    response: captured.result,
    token: extractVerificationToken(captured.text),
    mails: captured.text,
    csrf,
  };
}

/** Löst den Aktivierungslink ein und legt dabei das Passwort fest. */
export async function verifyAccount(env, token, { password = PASSWORD, region = "eu" } = {}) {
  const csrf = await fetchCsrf(env, region);

  return call(env, `/api/v1/verify-email?region=${region}`, {
    method: "POST",
    headers: jsonHeaders(csrf),
    body: JSON.stringify({ token, password, region }),
  });
}

/** Registriert und aktiviert in einem Schritt. */
export async function createAccount(env, { email, password = PASSWORD, region = "eu" }) {
  const { token } = await registerAccount(env, { email, region });
  const response = await verifyAccount(env, token, { password, region });

  return { token, response };
}

export async function login(env, { email, password = "korrekt-horse-battery", region = "eu" }) {
  const csrf = await fetchCsrf(env, region);

  const response = await call(env, `/api/v1/login?region=${region}`, {
    method: "POST",
    headers: jsonHeaders(csrf),
    body: JSON.stringify({ email, password, region }),
  });

  return { response, csrf };
}

export { cookiePairs, cookieValue };
