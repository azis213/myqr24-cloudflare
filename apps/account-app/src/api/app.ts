/**
 * JSON-API (Spezifikation Kapitel 5). Alle Routen sind relativ – das Präfix
 * `API_BASE_PATH` wird im Dispatch (`src/index.ts`) entfernt.
 */
import { Hono, type Context } from "hono";

import { resolveRegionTarget, type RequestContext } from "../context";
import { claimQuotaSlot, isQuotaReached } from "../db/access-quota";
import {
  createAccount,
  findAccountById,
  findAccountByEmail,
  listAccountRoles,
  recordFailedLogin,
  recordSuccessfulLogin,
} from "../db/accounts";
import { consumeAuthCode } from "../db/auth-codes";
import { deleteCodeChallenge, findCodeChallenge } from "../db/pkce";
import {
  findRegistrationByEmail,
  findRegistrationByTokenHash,
  markRegistrationUsed,
  upsertRegistration,
} from "../db/registrations";
import { consumeThrottle } from "../db/throttle";
import type { AccountEnv } from "../env";
import {
  NO_STORE_HEADERS,
  PKCE_VERIFIER_PATTERN,
  bearerToken,
  buildCookie,
  clearCookie,
  clientKey,
  fail,
  json,
  nowIso,
  randomToken,
  readCookie,
  sha256Base64Url,
  sha256Hex,
  timingSafeEqual,
} from "../http";
import { deliverMail } from "../mail/mailer";
import { renderAccountExistsMail, renderActivationMail } from "../mail/templates";
import { REGION_CATALOG, isRegionCode, otherRegions, regionDatabase, type RegionCode } from "../regions";
import { hasValidApiKey } from "../security/api-key";
import { guardWriteRequest } from "../security/csrf";
import { normalizeEmail } from "../security/email";
import { burnPasswordTime, hashPassword, verifyPassword } from "../security/password";
import { isAllowedRedirectUri, normalizeState } from "../security/redirect";
import { signSessionToken, verifySessionToken } from "../security/session-token";

export type ApiBindings = AccountEnv & { ACCOUNT_CONTEXT: RequestContext };

const MAX_BODY_BYTES = 8 * 1024;
const MAX_PASSWORD_LENGTH = 200;

const app = new Hono<{ Bindings: ApiBindings }>();

function contextOf(c: Context<{ Bindings: ApiBindings }>): RequestContext {
  return c.env.ACCOUNT_CONTEXT;
}

type BodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: Response };

async function readJsonBody(c: Context<{ Bindings: ApiBindings }>): Promise<BodyResult> {
  const contentType = (c.req.header("content-type") ?? "").toLowerCase();

  if (!contentType.startsWith("application/json")) {
    return {
      ok: false,
      response: fail(415, "unsupported_content_type", "Erwartet wird application/json."),
    };
  }

  const text = await c.req.text();

  if (text.length > MAX_BODY_BYTES) {
    return { ok: false, response: fail(413, "payload_too_large", "Anfrage zu groß.") };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, response: fail(400, "invalid_request", "Ungültiger Anfrageinhalt.") };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, response: fail(400, "invalid_request", "Ungültiger Anfrageinhalt.") };
  }

  return { ok: true, body: parsed as Record<string, unknown> };
}

function loginFailed(region: RegionCode, config: RequestContext["config"]): Response {
  return fail(
    401,
    "invalid_credentials",
    "Anmeldung nicht möglich. Prüfe E-Mail und Passwort – oder ob du die richtige Region gewählt hast.",
    {
      region,
      hint: "check_region",
      retryWithRegion: otherRegions(config.regionsEnabled, region),
    },
  );
}

function rateLimited(retryAfterSeconds: number): Response {
  return fail(
    429,
    "rate_limited",
    "Zu viele Anfragen. Bitte versuche es später erneut.",
    { retryAfterSeconds },
    { "retry-after": String(retryAfterSeconds) },
  );
}

/**
 * Antwort, wenn die geschlossene Testphase voll ist (`HOME_APP_USER_COUNT`).
 * Bewusst eigener Code: die Testperson soll wissen, dass nicht ihre Zugangsdaten
 * falsch sind. Es werden keine Kontodaten und keine Zählerdetails preisgegeben.
 */
function userLimitReached(limit: number): Response {
  return fail(
    403,
    "user_limit_reached",
    "Der Testzugang ist derzeit ausgelastet. Bitte wende dich an das myQR24-Team.",
    { limit },
  );
}

interface SessionUserSource {
  id: string;
  email: string;
  region: string;
  email_verified_at: string | null;
  status: string;
}

function sessionUser(account: SessionUserSource, roles: string[]) {
  return {
    id: account.id,
    email: account.email,
    region: account.region,
    roles,
    emailVerifiedAt: account.email_verified_at,
    status: account.status,
  };
}

app.use("*", async (c, next) => {
  await next();

  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) {
    c.res.headers.set(name, value);
  }

  const origin = c.req.header("origin");
  const context = c.env.ACCOUNT_CONTEXT;

  if (origin && context && context.config.corsAllowedOrigins.includes(origin)) {
    c.res.headers.set("access-control-allow-origin", origin);
    c.res.headers.set("access-control-allow-credentials", "true");
    c.res.headers.set("vary", "origin");
  }
});

app.options("*", (c) => {
  const origin = c.req.header("origin");
  const context = c.env.ACCOUNT_CONTEXT;

  if (!origin || !context || !context.config.corsAllowedOrigins.includes(origin)) {
    return fail(403, "origin_forbidden", "Herkunft nicht zugelassen.");
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...NO_STORE_HEADERS,
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, x-csrf-token, x-api-key, authorization",
      "access-control-max-age": "600",
      vary: "origin",
    },
  });
});

/** Katalog für externe Frontends; ohne Authentisierung, ohne Personenbezug. */
app.get("/regions", (c) => {
  const { config } = contextOf(c);

  return json({
    workerRegion: config.workerRegion,
    regions: config.regionsEnabled.map((code) => ({
      code,
      label: REGION_CATALOG[code].label,
      flag: REGION_CATALOG[code].flag,
      enabled: true,
      dbAvailable: regionDatabase(c.env, code) !== null,
      isWorkerRegion: code === config.workerRegion,
    })),
  });
});

/** CSRF-Bootstrap für Muster A (5.11). */
app.get("/csrf", (c) => {
  const { config } = contextOf(c);
  const existing = readCookie(c.req.raw, config.csrfCookieName);
  const token =
    existing !== null && /^[A-Za-z0-9_-]{16,128}$/.test(existing) ? existing : randomToken(32);

  return json({ csrf_token: token }, 200, {
    "set-cookie": buildCookie(config.csrfCookieName, token, {
      maxAgeSeconds: 12 * 60 * 60,
      httpOnly: false,
      sameSite: config.sessionCookieSameSite,
      secure: config.sessionCookieSecure,
    }),
  });
});

/**
 * Registrierung. Antwortet immer `202 pending_verification` – auch bei bereits
 * vorhandener E-Mail oder einer Registrierung in einer anderen Region.
 */
app.post("/register", async (c) => {
  const context = contextOf(c);
  const { config, secrets } = context;

  const guard = guardWriteRequest(c.req.raw, config, c.req.header("x-csrf-token") ?? null);

  if (!guard.ok) {
    return guard.response;
  }

  const body = await readJsonBody(c);

  if (!body.ok) {
    return body.response;
  }

  const email = normalizeEmail(body.body.email);

  if (email === null) {
    return fail(400, "invalid_email", "Bitte gib eine gültige E-Mail-Adresse an.");
  }

  const target = resolveRegionTarget(c.env, config, context, body.body.region);

  if (!target.ok) {
    return target.response;
  }

  const redirectUriRaw = typeof body.body.redirect_uri === "string" ? body.body.redirect_uri : "";
  let redirectSuffix = "";

  if (redirectUriRaw !== "") {
    if (!isAllowedRedirectUri(redirectUriRaw, config.appRedirectUris)) {
      return fail(400, "invalid_redirect_uri", "Das Rücksprungziel ist nicht zugelassen.");
    }

    const state = normalizeState(typeof body.body.state === "string" ? body.body.state : null);

    redirectSuffix = `&redirect_uri=${encodeURIComponent(redirectUriRaw)}`;

    if (state !== null) {
      redirectSuffix += `&state=${encodeURIComponent(state)}`;
    }
  }

  const nowMillis = Date.now();
  const now = nowIso(nowMillis);

  const throttle = await consumeThrottle(target.db, {
    key: `register:${await clientKey(c.req.raw, nowMillis)}`,
    windowSeconds: config.throttleWindowSeconds,
    max: config.throttleMax,
    nowMillis,
  });

  if (!throttle.allowed) {
    return rateLimited(throttle.retryAfterSeconds);
  }

  /* Geschlossene Testphase: keine neuen Konten, wenn das Limit erreicht ist. */
  if (await isQuotaReached(target.db, config.homeAppUserCount)) {
    return fail(
      403,
      "user_limit_reached",
      "Der Testzugang ist ausgelastet. Neue Konten sind derzeit nicht möglich.",
      { limit: config.homeAppUserCount },
    );
  }

  /* Bereits aktives Konto: kein neuer Token, nur der Hinweis auf die Anmeldung. */
  const existing = await findAccountByEmail(target.db, email);

  if (existing !== null) {
    await deliverMail(
      config,
      secrets.emailAccountPwd,
      {
        to: email,
        ...renderAccountExistsMail({
          siteName: config.siteName,
          loginUrl: `${config.publicBaseUrl}/login?region=${target.region}`,
        }),
      },
      (line) => console.log(line),
    ).catch(() => undefined);

    return json({ status: "pending_verification", region: target.region }, 202);
  }

  /* Noch kein Konto anlegen (5.3): nur Adresse, Region und Token-Hash merken. */
  const token = randomToken(32);

  await upsertRegistration(target.db, {
    id: crypto.randomUUID(),
    email,
    region: target.region,
    tokenHash: await sha256Hex(token),
    expiresAt: new Date(nowMillis + config.verifyTokenTtlSeconds * 1000).toISOString(),
    now,
  });

  const activateUrl =
    `${config.publicBaseUrl}/verify?token=${encodeURIComponent(token)}` +
    `&region=${target.region}${redirectSuffix}`;

  try {
    await deliverMail(
      config,
      secrets.emailAccountPwd,
      {
        to: email,
        ...renderActivationMail({
          siteName: config.siteName,
          email,
          activateUrl,
          ttlHours: Math.max(1, Math.round(config.verifyTokenTtlSeconds / 3600)),
        }),
      },
      (line) => console.log(line),
    );
  } catch {
    return fail(
      503,
      "mail_unavailable",
      "Die Aktivierungs-Mail konnte nicht versendet werden. Bitte fordere sie erneut an.",
    );
  }

  return json({ status: "pending_verification", region: target.region }, 202);
});

/** Einmal-Token einlösen (5.4). */
app.post("/verify-email", async (c) => {
  const context = contextOf(c);
  const { config } = context;

  const guard = guardWriteRequest(c.req.raw, config, c.req.header("x-csrf-token") ?? null);

  if (!guard.ok) {
    return guard.response;
  }

  const body = await readJsonBody(c);

  if (!body.ok) {
    return body.response;
  }

  const token = typeof body.body.token === "string" ? body.body.token.trim() : "";

  if (token.length < 16 || token.length > 512) {
    return fail(400, "token_invalid", "Der Aktivierungslink ist ungültig.");
  }

  const password = typeof body.body.password === "string" ? body.body.password : "";

  if (password.length < config.passwordMinLength || password.length > MAX_PASSWORD_LENGTH) {
    return fail(
      400,
      "weak_password",
      `Das Passwort muss mindestens ${config.passwordMinLength} Zeichen lang sein.`,
    );
  }

  const target = resolveRegionTarget(c.env, config, context, body.body.region);

  if (!target.ok) {
    return target.response;
  }

  const nowMillis = Date.now();

  /* Geschlossene Testphase: Aktivierung erst zulassen, wenn noch Platz ist. */
  if (await isQuotaReached(target.db, config.homeAppUserCount)) {
    return fail(
      403,
      "user_limit_reached",
      "Der Testzugang ist ausgelastet. Neue Konten sind derzeit nicht möglich.",
      { limit: config.homeAppUserCount },
    );
  }

  const registration = await findRegistrationByTokenHash(target.db, await sha256Hex(token));

  if (registration === null) {
    return fail(400, "token_invalid", "Der Aktivierungslink ist ungültig.");
  }

  if (registration.used_at !== null) {
    return fail(400, "token_used", "Der Aktivierungslink wurde bereits verwendet.");
  }

  const expiresMillis = Date.parse(registration.expires_at);

  if (!Number.isFinite(expiresMillis) || expiresMillis <= nowMillis) {
    return fail(400, "token_expired", "Der Aktivierungslink ist abgelaufen.");
  }

  /* Zwischenzeitlich angelegtes Konto (parallele Registrierung): nicht überschreiben. */
  if ((await findAccountByEmail(target.db, registration.email)) !== null) {
    return fail(409, "account_exists", "Für diese Adresse existiert bereits ein Konto. Bitte melde dich an.");
  }

  const now = nowIso(nowMillis);
  const { hash, salt } = await hashPassword(password);

  try {
    await createAccount(target.db, {
      id: crypto.randomUUID(),
      email: registration.email,
      region: registration.region,
      passwordHash: hash,
      passwordSalt: salt,
      now,
    });
  } catch {
    return fail(409, "account_exists", "Für diese Adresse existiert bereits ein Konto. Bitte melde dich an.");
  }

  await markRegistrationUsed(target.db, registration.id, now);

  return json({
    status: "verified",
    email: registration.email,
    region: registration.region,
  });
});

/** Erneut senden – neutral, rate-limitiert je E-Mail-Adresse (5.5). */
app.post("/resend-verification", async (c) => {
  const context = contextOf(c);
  const { config, secrets } = context;

  const guard = guardWriteRequest(c.req.raw, config, c.req.header("x-csrf-token") ?? null);

  if (!guard.ok) {
    return guard.response;
  }

  const body = await readJsonBody(c);

  if (!body.ok) {
    return body.response;
  }

  const email = normalizeEmail(body.body.email);

  if (email === null) {
    return fail(400, "invalid_email", "Bitte gib eine gültige E-Mail-Adresse an.");
  }

  const target = resolveRegionTarget(c.env, config, context, body.body.region);

  if (!target.ok) {
    return target.response;
  }

  const nowMillis = Date.now();
  const now = nowIso(nowMillis);

  const throttle = await consumeThrottle(target.db, {
    key: `resend:${email}`,
    windowSeconds: config.throttleWindowSeconds,
    max: config.throttleMax,
    nowMillis,
  });

  if (!throttle.allowed) {
    return rateLimited(throttle.retryAfterSeconds);
  }

  /*
   * Nur eine offene Registrierung bekommt einen neuen Link. Ein bestehendes
   * Konto und eine unbekannte Adresse antworten identisch (Anti-Enumeration).
   */
  const registration = await findRegistrationByEmail(target.db, email);
  const existingAccount = await findAccountByEmail(target.db, email);

  if (registration === null || existingAccount !== null) {
    return json({ status: "pending_verification" }, 202);
  }

  const token = randomToken(32);

  await upsertRegistration(target.db, {
    id: registration.id,
    email: registration.email,
    region: registration.region,
    tokenHash: await sha256Hex(token),
    expiresAt: new Date(nowMillis + config.verifyTokenTtlSeconds * 1000).toISOString(),
    now,
  });

  const activateUrl =
    `${config.publicBaseUrl}/verify?token=${encodeURIComponent(token)}` +
    `&region=${registration.region}`;

  await deliverMail(
    config,
    secrets.emailAccountPwd,
    {
      to: registration.email,
      ...renderActivationMail({
        siteName: config.siteName,
        email: registration.email,
        activateUrl,
        ttlHours: Math.max(1, Math.round(config.verifyTokenTtlSeconds / 3600)),
      }),
    },
    (line) => console.log(line),
  ).catch(() => undefined);

  return json({ status: "pending_verification" }, 202);
});

/**
 * Login (5.6): ausschließlich in der aufgelösten Region, ohne regionsüber-
 * greifenden Lookup. Fehler nennen die Region und den Hinweis `check_region`.
 */
app.post("/login", async (c) => {
  const context = contextOf(c);
  const { config, secrets } = context;

  const guard = guardWriteRequest(c.req.raw, config, c.req.header("x-csrf-token") ?? null);

  if (!guard.ok) {
    return guard.response;
  }

  const body = await readJsonBody(c);

  if (!body.ok) {
    return body.response;
  }

  const target = resolveRegionTarget(c.env, config, context, body.body.region);

  if (!target.ok) {
    return target.response;
  }

  const email = normalizeEmail(body.body.email);
  const password = typeof body.body.password === "string" ? body.body.password : "";

  if (email === null || password === "" || password.length > MAX_PASSWORD_LENGTH) {
    return loginFailed(target.region, config);
  }

  const nowMillis = Date.now();
  const now = nowIso(nowMillis);

  const throttle = await consumeThrottle(target.db, {
    key: `login:${await clientKey(c.req.raw, nowMillis)}`,
    windowSeconds: config.throttleWindowSeconds,
    max: config.throttleMax,
    nowMillis,
  });

  if (!throttle.allowed) {
    return rateLimited(throttle.retryAfterSeconds);
  }

  const account = await findAccountByEmail(target.db, email);

  if (account === null) {
    /* Timing-Angleich: unbekannte E-Mail darf nicht schneller antworten. */
    await burnPasswordTime(password);
    return loginFailed(target.region, config);
  }

  if (account.locked_until !== null) {
    const lockedUntilMillis = Date.parse(account.locked_until);

    if (Number.isFinite(lockedUntilMillis) && lockedUntilMillis > nowMillis) {
      const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilMillis - nowMillis) / 1000));

      return fail(
        429,
        "account_locked",
        "Das Konto ist vorübergehend gesperrt. Bitte versuche es später erneut.",
        { retryAfterSeconds },
        { "retry-after": String(retryAfterSeconds) },
      );
    }
  }

  const passwordMatches = await verifyPassword(
    password,
    account.password_hash,
    account.password_salt,
  );

  if (!passwordMatches) {
    await recordFailedLogin(target.db, {
      accountId: account.id,
      maxAttempts: config.loginMaxFailedAttempts,
      lockSeconds: config.loginLockSeconds,
      now,
      nowMillis,
    });

    return loginFailed(target.region, config);
  }

  /* Nur aktive Konten dürfen sich anmelden; alles andere antwortet neutral (8.6). */
  if (account.status !== "active") {
    return loginFailed(target.region, config);
  }

  /*
   * Geschlossene Testphase (`HOME_APP_USER_COUNT`, 0 = unbegrenzt): Das Konto
   * wird beim ersten erfolgreichen Login gezählt. Bereits gezählte Konten kommen
   * immer durch, auch wenn das Limit später gesenkt wird.
   */
  if (config.homeAppUserCount > 0) {
    const quota = await claimQuotaSlot(target.db, {
      accountSub: account.id,
      region: account.region,
      now,
      limit: config.homeAppUserCount,
    });

    if (!quota.allowed) {
      console.warn(`account: user limit reached (${quota.used}/${quota.limit})`);
      return userLimitReached(quota.limit);
    }
  }

  if (secrets.sessionSigning === "") {
    console.error("account: SESSION_SIGNING_SECRET is not configured");
    return fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert.");
  }

  const roles = await listAccountRoles(target.db, account.id);

  const { token, claims } = await signSessionToken(
    {
      sub: account.id,
      email: account.email,
      region: account.region,
      roles,
      ttlSeconds: config.sessionTtlSeconds,
    },
    secrets.sessionSigning,
  );

  await recordSuccessfulLogin(target.db, account.id, now);

  const headers = new Headers();
  headers.append(
    "set-cookie",
    buildCookie(config.sessionCookieName, token, {
      maxAgeSeconds: config.sessionTtlSeconds,
      httpOnly: true,
      sameSite: config.sessionCookieSameSite,
      secure: config.sessionCookieSecure,
    }),
  );
  headers.append(
    "set-cookie",
    buildCookie(config.csrfCookieName, randomToken(32), {
      maxAgeSeconds: 12 * 60 * 60,
      httpOnly: false,
      sameSite: config.sessionCookieSameSite,
      secure: config.sessionCookieSecure,
    }),
  );

  return json(
    {
      status: "authenticated",
      token,
      expiresAt: new Date(claims.exp * 1000).toISOString(),
      region: account.region,
      user: sessionUser(account, roles),
    },
    200,
    headers,
  );
});

/** Löscht beide Cookies; auch ohne gültige Session erfolgreich (5.7). */
app.post("/logout", (c) => {
  const { config } = contextOf(c);
  const headers = new Headers();

  headers.append("set-cookie", clearCookie(config.sessionCookieName, config));
  headers.append(
    "set-cookie",
    buildCookie(config.csrfCookieName, "", {
      maxAgeSeconds: 0,
      httpOnly: false,
      sameSite: config.sessionCookieSameSite,
      secure: config.sessionCookieSecure,
    }),
  );

  return json({ status: "logged_out" }, 200, headers);
});

/** Eigenes Konto über Cookie oder Bearer (5.8). */
app.get("/session", async (c) => {
  const context = contextOf(c);
  const { config, secrets } = context;

  const token = readCookie(c.req.raw, config.sessionCookieName) ?? bearerToken(c.req.raw);

  if (token === null || token === "") {
    return fail(401, "unauthorized", "Nicht angemeldet.");
  }

  if (secrets.sessionSigning === "") {
    console.error("account: SESSION_SIGNING_SECRET is not configured");
    return fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert.");
  }

  const verification = await verifySessionToken(token, secrets.sessionSigning, {
    previousSecret: secrets.sessionSigningPrevious || undefined,
  });

  if (!verification.valid) {
    return fail(401, "unauthorized", "Nicht angemeldet.");
  }

  /* Der Account-Lookup folgt der Region des Tokens, nicht dem Cookie. */
  const claimsRegion = verification.claims.region;

  if (!isRegionCode(claimsRegion)) {
    return fail(401, "unauthorized", "Nicht angemeldet.");
  }

  const db = regionDatabase(c.env, claimsRegion);

  if (db === null) {
    return fail(503, "region_unavailable", "Diese Region ist derzeit nicht verfügbar.");
  }

  const account = await findAccountById(db, verification.claims.sub);

  if (account === null || account.status !== "active") {
    return fail(401, "unauthorized", "Nicht angemeldet.");
  }

  const roles = await listAccountRoles(db, account.id);

  return json({
    authenticated: true,
    user: sessionUser(account, roles),
    expiresAt: new Date(verification.claims.exp * 1000).toISOString(),
  });
});

/** Token-Prüfung für andere Worker, ohne D1 (5.9). */
app.get("/session/verify", async (c) => {
  const { secrets } = contextOf(c);

  if (secrets.frontendApiKey === "") {
    return fail(503, "api_key_disabled", "API-Key ist auf dieser Umgebung nicht konfiguriert.");
  }

  if (!hasValidApiKey(c.req.raw, secrets.frontendApiKey)) {
    return fail(401, "unauthorized", "Nicht autorisiert.");
  }

  const token = c.req.query("token") ?? bearerToken(c.req.raw) ?? "";

  if (token === "") {
    return json({ valid: false, reason: "malformed" });
  }

  if (secrets.sessionSigning === "") {
    return fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert.");
  }

  const verification = await verifySessionToken(token, secrets.sessionSigning, {
    previousSecret: secrets.sessionSigningPrevious || undefined,
  });

  if (!verification.valid) {
    return json({ valid: false, reason: verification.reason });
  }

  return json({ valid: true, claims: verification.claims });
});

/** Code-Tausch für Muster B (5.12): serverseitig, API-Key geschützt. */
app.post("/token", async (c) => {
  const context = contextOf(c);
  const { config, secrets } = context;

  const body = await readJsonBody(c);

  if (!body.ok) {
    return body.response;
  }

  const code = typeof body.body.code === "string" ? body.body.code.trim() : "";
  const redirectUri = typeof body.body.redirect_uri === "string" ? body.body.redirect_uri : "";
  const codeVerifier =
    typeof body.body.code_verifier === "string" ? body.body.code_verifier.trim() : "";

  if (code.length < 16 || code.length > 512 || redirectUri === "") {
    return fail(400, "code_invalid", "Der Code ist ungültig.");
  }

  const codeHash = await sha256Hex(code);
  const challenge = await findCodeChallenge(context.db, codeHash);

  /*
   * Zwei Client-Klassen:
   * - öffentlicher Client (SPA/statische Seite): PKCE, kein API-Key. Der Code
   *   allein ist wertlos, weil der Verifier nur im Browser liegt.
   * - Server-Client: API-Key wie bisher; hat der Code eine Challenge, ist der
   *   Verifier auch dort Pflicht (kein Umgehen der Bindung).
   */
  if (challenge !== null || codeVerifier !== "") {
    if (
      challenge === null ||
      codeVerifier === "" ||
      !PKCE_VERIFIER_PATTERN.test(codeVerifier)
    ) {
      return fail(400, "invalid_grant", "Die PKCE-Prüfung ist fehlgeschlagen.");
    }

    if (!timingSafeEqual(await sha256Base64Url(codeVerifier), challenge.challenge)) {
      return fail(400, "invalid_grant", "Die PKCE-Prüfung ist fehlgeschlagen.");
    }
  } else {
    if (secrets.frontendApiKey === "") {
      return fail(503, "api_key_disabled", "API-Key ist auf dieser Umgebung nicht konfiguriert.");
    }

    if (!hasValidApiKey(c.req.raw, secrets.frontendApiKey)) {
      return fail(401, "unauthorized", "Nicht autorisiert.");
    }
  }

  const nowMillis = Date.now();
  const consumed = await consumeAuthCode(context.db, {
    codeHash,
    redirectUri,
    now: nowIso(nowMillis),
    nowMillis,
  });

  if (!consumed.ok) {
    const messages = {
      code_invalid: "Der Code ist ungültig.",
      code_expired: "Der Code ist abgelaufen.",
      code_used: "Der Code wurde bereits verwendet.",
      invalid_redirect_uri: "Das Rücksprungziel passt nicht zum Code.",
    } as const;

    return fail(400, consumed.reason, messages[consumed.reason]);
  }

  if (challenge !== null) {
    await deleteCodeChallenge(context.db, codeHash);
  }

  if (secrets.sessionSigning === "") {
    console.error("account: SESSION_SIGNING_SECRET is not configured");
    return fail(503, "config_invalid", "Der Dienst ist nicht korrekt konfiguriert.");
  }

  const db = regionDatabase(c.env, consumed.row.region);

  if (db === null) {
    return fail(503, "region_unavailable", "Diese Region ist derzeit nicht verfügbar.");
  }

  const account = await findAccountById(db, consumed.row.account_id);

  if (account === null || account.status !== "active") {
    return fail(401, "unauthorized", "Nicht autorisiert.");
  }

  const roles = await listAccountRoles(db, account.id);

  const { token, claims } = await signSessionToken(
    {
      sub: account.id,
      email: account.email,
      region: account.region,
      roles,
      ttlSeconds: config.sessionTtlSeconds,
    },
    secrets.sessionSigning,
  );

  return json({
    status: "authenticated",
    token,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    region: account.region,
    user: sessionUser(account, roles),
  });
});

app.notFound(() => fail(404, "not_found", "Nicht gefunden."));

app.onError((error, c) => {
  console.error(`account: unexpected error on ${c.req.path}: ${error.name}`);
  return fail(500, "internal_error", "Unerwarteter Fehler.");
});

export default app;
