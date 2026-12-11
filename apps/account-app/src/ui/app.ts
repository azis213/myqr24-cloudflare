/**
 * HTML-Oberfläche (Spezifikation Kapitel 6). Die Seiten sind ein dünner
 * Formular-Adapter über der JSON-API: jeder POST ruft intern denselben Handler
 * auf, damit Validierung, Limits und Protokollierung nur einmal existieren.
 */
import { Hono, type Context } from "hono";

import apiApp from "../api/app";
import type { RequestContext } from "../context";
import { createAuthCode } from "../db/auth-codes";
import type { AccountEnv } from "../env";
import {
  buildCookie,
  clearCookie,
  fail,
  nowIso,
  randomToken,
  readCookie,
  redirect,
  sha256Hex,
} from "../http";
import { findAccountById, findAccountByEmail, listAccountRoles } from "../db/accounts";
import { findRegistrationByTokenHash } from "../db/registrations";
import { regionDatabase } from "../regions";
import { guardWriteRequest } from "../security/csrf";
import { buildRedirectUrl, createRedirectCode } from "../security/redirect";
import { verifySessionToken } from "../security/session-token";
import {
  renderAccountPage,
  renderHomePage,
  renderLoginPage,
  renderMessagePage,
  renderRegisterPage,
  renderVerifyPage,
} from "./pages";

export type UiBindings = AccountEnv & { ACCOUNT_CONTEXT: RequestContext };

const app = new Hono<{ Bindings: UiBindings }>();

function contextOf(c: Context<{ Bindings: UiBindings }>): RequestContext {
  return c.env.ACCOUNT_CONTEXT;
}

/** Stellt sicher, dass ein CSRF-Cookie existiert, und liefert seinen Wert. */
function csrfFor(c: Context<{ Bindings: UiBindings }>): { token: string; setCookie?: string } {
  const { config } = contextOf(c);
  const existing = readCookie(c.req.raw, config.csrfCookieName);

  if (existing !== null && /^[A-Za-z0-9_-]{16,128}$/.test(existing)) {
    return { token: existing };
  }

  const token = randomToken(32);

  return {
    token,
    setCookie: buildCookie(config.csrfCookieName, token, {
      maxAgeSeconds: 12 * 60 * 60,
      httpOnly: false,
      sameSite: config.sessionCookieSameSite,
      secure: config.sessionCookieSecure,
    }),
  };
}

function withCookie(response: Response, setCookie: string | undefined): Response {
  if (!setCookie) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.append("set-cookie", setCookie);

  return new Response(response.body, { status: response.status, headers });
}

/** Liest die Fehlermeldung aus einer API-Antwort. */
async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: { message?: string } };
    return payload.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

/** Ruft die JSON-API intern auf und reicht Origin/CSRF der Browser-Anfrage durch. */
async function callApi(
  c: Context<{ Bindings: UiBindings }>,
  path: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const { config } = contextOf(c);
  const headers = new Headers({ "content-type": "application/json" });

  const csrf = readCookie(c.req.raw, config.csrfCookieName);

  if (csrf) {
    headers.set("x-csrf-token", csrf);
  }

  for (const name of ["origin", "referer", "sec-fetch-site", "cf-connecting-ip"]) {
    const value = c.req.header(name);

    if (value) {
      headers.set(name, value);
    }
  }

  /* Der Origin der eingehenden Anfrage wurde oben bereits geprüft. Fehlt er im
   * Browser-Request (kommt vor), gibt der eigene Origin die Herkunft wahrheits-
   * gemäß weiter – sonst könnte die zweite Prüfung im API-Layer nie bestehen. */
  if (!headers.has("origin")) {
    headers.set("origin", new URL(c.req.url).origin);
  }

  /* Das CSRF-Cookie muss mitgehen: der Double-Submit vergleicht Cookie und Header. */
  const cookie = c.req.header("cookie");

  if (cookie) {
    headers.set("cookie", cookie);
  }

  return apiApp.request(
    `http://internal${path}`,
    { method: "POST", headers, body: JSON.stringify(body) },
    c.env,
  );
}

interface SessionInfo {
  accountId: string;
  email: string;
  region: string;
  roles: string[];
  status: string;
  emailVerifiedAt: string | null;
}

/**
 * „Ist ein gültiges Session-Cookie vorhanden?" – nur Signatur und Ablauf, **ohne**
 * D1-Zugriff. Reicht für die Kopfzeile und für Weiterleitungen; `/account` prüft
 * weiterhin strikt über `currentSession()`.
 */
async function sessionEmailOf(c: Context<{ Bindings: UiBindings }>): Promise<string | null> {
  const { config, secrets } = contextOf(c);
  const token = readCookie(c.req.raw, config.sessionCookieName);

  if (token === null || secrets.sessionSigning === "") {
    return null;
  }

  const verification = await verifySessionToken(token, secrets.sessionSigning, {
    previousSecret: secrets.sessionSigningPrevious || undefined,
  });

  return verification.valid ? verification.claims.email : null;
}

/** Aktuelle Session aus dem Cookie, inklusive D1-Prüfung gegen die Token-Region. */
async function currentSession(
  c: Context<{ Bindings: UiBindings }>,
): Promise<SessionInfo | null> {
  const { config, secrets } = contextOf(c);
  const token = readCookie(c.req.raw, config.sessionCookieName);

  if (token === null || secrets.sessionSigning === "") {
    return null;
  }

  const verification = await verifySessionToken(token, secrets.sessionSigning, {
    previousSecret: secrets.sessionSigningPrevious || undefined,
  });

  if (!verification.valid) {
    return null;
  }

  const claims = verification.claims;
  const regionCode = claims.region === "eu" || claims.region === "us" || claims.region === "world"
    ? claims.region
    : null;

  if (regionCode === null) {
    return null;
  }

  const db = regionDatabase(c.env, regionCode);

  if (db === null) {
    return null;
  }

  const account = await findAccountById(db, claims.sub);

  if (account === null || account.status !== "active") {
    return null;
  }

  return {
    accountId: account.id,
    email: account.email,
    region: account.region,
    roles: await listAccountRoles(db, account.id),
    status: account.status,
    emailVerifiedAt: account.email_verified_at,
  };
}

app.get("/", async (c) => {
  const csrf = csrfFor(c);
  const context = contextOf(c);

  const response = renderHomePage({
    config: context.config,
    region: context.region,
    action: "/",
    csrfToken: csrf.token,
    sessionEmail: await sessionEmailOf(c),
  });

  return withCookie(response, csrf.setCookie);
});

function setCookiesOf(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };

  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  const single = response.headers.get("set-cookie");

  return single === null ? [] : [single];
}

function formValue(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Liest den Formular-Body. Ein fremder Content-Type würde in `formData()`
 * werfen; daraus darf kein `500` werden (6.2).
 */
async function readForm(c: Context<{ Bindings: UiBindings }>): Promise<FormData | null> {
  const contentType = (c.req.header("content-type") ?? "").toLowerCase();

  if (
    !contentType.startsWith("application/x-www-form-urlencoded") &&
    !contentType.startsWith("multipart/form-data")
  ) {
    return null;
  }

  try {
    return await c.req.formData();
  } catch {
    return null;
  }
}

/** Antwort auf einen Body, der kein Formular ist. */
async function unsupportedForm(c: Context<{ Bindings: UiBindings }>): Promise<Response> {
  const context = contextOf(c);
  const csrf = csrfFor(c);

  const response = renderMessagePage(
    {
      config: context.config,
      region: context.region,
      action: "/",
      csrfToken: csrf.token,
      sessionEmail: await sessionEmailOf(c),
    },
    {
      title: "Nicht unterstützt",
      message: "Dieses Formular erwartet Formulardaten.",
      error: true,
      status: 415,
    },
  );

  return withCookie(response, csrf.setCookie);
}

app.get("/login", async (c) => {
  const csrf = csrfFor(c);
  const context = contextOf(c);
  const url = new URL(c.req.url);
  const redirectUriRaw = url.searchParams.get("redirect_uri");
  const sessionEmail = await sessionEmailOf(c);

  /*
   * Bereits angemeldet: kein Loginformular zeigen. Ein Aufruf mit
   * `redirect_uri` (Muster B) bleibt bewusst beim Formular – ohne
   * Zustimmung des Nutzers wird kein Einmal-Code ausgestellt.
   */
  if (sessionEmail !== null && (redirectUriRaw === null || redirectUriRaw === "")) {
    const query = new URLSearchParams();

    if (context.region.code !== context.config.workerRegion) {
      query.set("region", context.region.code);
    }

    const suffix = query.toString();

    return redirect(`/account${suffix === "" ? "" : `?${suffix}`}`);
  }

  const response = renderLoginPage(
    {
      config: context.config,
      region: context.region,
      action: "/login",
      csrfToken: csrf.token,
      redirectUri: redirectUriRaw,
      state: url.searchParams.get("state"),
      sessionEmail,
    },
    {
      email: url.searchParams.get("email") ?? "",
      flash:
        url.searchParams.get("activated") === "1" || url.searchParams.get("verified") === "1"
          ? "Dein Konto ist aktiv. Du kannst dich jetzt anmelden."
          : null,
    },
  );

  return withCookie(response, csrf.setCookie);
});

app.post("/login", async (c) => {
  const context = contextOf(c);
  const { config } = context;

  const form = await readForm(c);

  if (form === null) {
    return unsupportedForm(c);
  }

  const csrf = formValue(form, "_csrf");
  const email = formValue(form, "email").trim();
  const redirectUriRaw = formValue(form, "redirect_uri");
  const stateRaw = formValue(form, "state");
  const redirectUri =
    redirectUriRaw !== "" && config.appRedirectUris.includes(redirectUriRaw) ? redirectUriRaw : null;

  if (redirectUriRaw !== "" && redirectUri === null) {
    return renderLoginPage(
      { config, region: context.region, action: "/login", csrfToken: csrf, redirectUri: null, state: stateRaw },
      { email, error: "Das Rücksprungziel ist nicht zugelassen." },
    );
  }

  const guard = guardWriteRequest(c.req.raw, config, csrf);

  if (!guard.ok) {
    const message = await errorMessage(guard.response, "Sicherheitsprüfung fehlgeschlagen.");

    return renderLoginPage(
      { config, region: context.region, action: "/login", csrfToken: csrf, redirectUri, state: stateRaw },
      { email, error: message },
    );
  }

  const response = await callApi(c, "/login", {
    email,
    password: formValue(form, "password"),
    region: context.region.code,
  });

  if (!response.ok) {
    const message = await errorMessage(response, "Anmeldung nicht möglich.");

    return renderLoginPage(
      { config, region: context.region, action: "/login", csrfToken: csrf, redirectUri, state: stateRaw },
      { email, error: message },
    );
  }

  const payload = (await response.json()) as {
    user: { id: string };
    region: string;
  };

  if (redirectUri !== null) {
    const code = createRedirectCode();

    await createAuthCode(context.db, {
      codeHash: await sha256Hex(code),
      accountId: payload.user.id,
      region: context.region.code,
      redirectUri,
      expiresAt: new Date(Date.now() + config.authCodeTtlSeconds * 1000).toISOString(),
      now: nowIso(),
    });

    return redirect(buildRedirectUrl(redirectUri, code, stateRaw));
  }

  const headers = new Headers({
    location: context.region.code === config.workerRegion ? "/account" : `/account?region=${context.region.code}`,
  });

  for (const cookie of setCookiesOf(response)) {
    headers.append("set-cookie", cookie);
  }

  return new Response(null, { status: 303, headers });
});

app.get("/register", async (c) => {
  const csrf = csrfFor(c);
  const context = contextOf(c);
  const url = new URL(c.req.url);

  const response = renderRegisterPage({
    config: context.config,
    region: context.region,
    action: "/register",
    csrfToken: csrf.token,
    redirectUri: url.searchParams.get("redirect_uri"),
    state: url.searchParams.get("state"),
    sessionEmail: await sessionEmailOf(c),
  });

  return withCookie(response, csrf.setCookie);
});

app.post("/register", async (c) => {
  const context = contextOf(c);
  const { config } = context;

  const form = await readForm(c);

  if (form === null) {
    return unsupportedForm(c);
  }

  const csrf = formValue(form, "_csrf");
  const email = formValue(form, "email").trim();
  const redirectUriRaw = formValue(form, "redirect_uri");
  const stateRaw = formValue(form, "state");
  const redirectUri =
    redirectUriRaw !== "" && config.appRedirectUris.includes(redirectUriRaw) ? redirectUriRaw : null;

  if (redirectUriRaw !== "" && redirectUri === null) {
    return renderRegisterPage(
      { config, region: context.region, action: "/register", csrfToken: csrf, redirectUri: null, state: stateRaw },
      { email, error: "Das Rücksprungziel ist nicht zugelassen." },
    );
  }

  const guard = guardWriteRequest(c.req.raw, config, csrf);

  if (!guard.ok) {
    const message = await errorMessage(guard.response, "Sicherheitsprüfung fehlgeschlagen.");

    return renderRegisterPage(
      { config, region: context.region, action: "/register", csrfToken: csrf, redirectUri, state: stateRaw },
      { email, error: message },
    );
  }

  /* Kein Passwort an dieser Stelle (5.3): es wird erst auf /verify gesetzt. */
  const response = await callApi(c, "/register", {
    email,
    region: context.region.code,
    ...(redirectUri === null ? {} : { redirect_uri: redirectUri, state: stateRaw }),
  });

  if (!response.ok) {
    const message = await errorMessage(response, "Registrierung nicht möglich.");

    return renderRegisterPage(
      { config, region: context.region, action: "/register", csrfToken: csrf, redirectUri, state: stateRaw },
      { email, error: message },
    );
  }

  const query = new URLSearchParams({ pending: "1", region: context.region.code });

  if (redirectUri !== null) {
    query.set("redirect_uri", redirectUri);
  }

  if (stateRaw !== "") {
    query.set("state", stateRaw);
  }

  return redirect(`/verify?${query.toString()}`);
});

app.get("/verify", async (c) => {
  const csrf = csrfFor(c);
  const context = contextOf(c);
  const url = new URL(c.req.url);
  const pending = url.searchParams.get("pending") === "1";
  const token = (url.searchParams.get("token") ?? "").trim();
  const ttlHours = Math.max(1, Math.round(context.config.verifyTokenTtlSeconds / 3600));

  const pageContext = {
    config: context.config,
    region: context.region,
    action: "/verify",
    csrfToken: csrf.token,
    redirectUri: url.searchParams.get("redirect_uri"),
    state: url.searchParams.get("state"),
    sessionEmail: await sessionEmailOf(c),
  };

  if (token !== "") {
    /* Token nur lesen: verbraucht wird er erst beim Absenden des Passwortformulars. */
    const registration = await findRegistrationByTokenHash(context.db, await sha256Hex(token));
    const nowMillis = Date.now();
    let email: string | null = null;

    if (registration !== null && registration.used_at === null) {
      const expiresMillis = Date.parse(registration.expires_at);

      if (Number.isFinite(expiresMillis) && expiresMillis > nowMillis) {
        email = registration.email;
      }
    }

    if (email !== null) {
      return withCookie(renderVerifyPage(pageContext, { token, email }), csrf.setCookie);
    }

    return withCookie(
      renderVerifyPage(pageContext, {
        error:
          "Dieser Aktivierungslink ist ungültig, abgelaufen oder bereits verwendet. Fordere einen neuen Link an.",
      }),
      csrf.setCookie,
    );
  }

  const response = renderVerifyPage(pageContext, {
    flash: pending ? `Prüfe dein Postfach. Der Link ist ${ttlHours} Stunden gültig.` : null,
  });

  return withCookie(response, csrf.setCookie);
});

app.post("/verify", async (c) => {
  const context = contextOf(c);
  const { config } = context;

  const form = await readForm(c);

  if (form === null) {
    return unsupportedForm(c);
  }

  const csrf = formValue(form, "_csrf");
  const token = formValue(form, "token").trim();
  const redirectUriRaw = formValue(form, "redirect_uri");
  const stateRaw = formValue(form, "state");
  const redirectUri =
    redirectUriRaw !== "" && config.appRedirectUris.includes(redirectUriRaw) ? redirectUriRaw : null;
  const pageContext = {
    config,
    region: context.region,
    action: "/verify",
    csrfToken: csrf,
    redirectUri,
    state: stateRaw,
  };

  const guard = guardWriteRequest(c.req.raw, config, csrf);

  if (!guard.ok) {
    const message = await errorMessage(guard.response, "Sicherheitsprüfung fehlgeschlagen.");

    return renderVerifyPage(pageContext, { error: message });
  }

  /* Ohne Token: neuen Aktivierungslink anfordern (5.5). */
  if (token === "") {
    const response = await callApi(c, "/resend-verification", {
      email: formValue(form, "email").trim(),
      region: context.region.code,
    });

    if (!response.ok) {
      const message = await errorMessage(response, "Versand nicht möglich.");

      return renderVerifyPage(pageContext, { error: message });
    }

    return renderVerifyPage(pageContext, {
      flash: "Wenn eine offene Registrierung existiert, ist die E-Mail unterwegs.",
    });
  }

  /* Adresse zum Token nur für die Anzeige; verbraucht wird er erst durch die API. */
  const registration = await findRegistrationByTokenHash(context.db, await sha256Hex(token));
  const emailOfToken = registration === null ? null : registration.email;

  const password = formValue(form, "password");
  const passwordConfirm = formValue(form, "password_confirm");

  if (password !== passwordConfirm) {
    return renderVerifyPage(pageContext, {
      token,
      email: emailOfToken,
      error: "Die beiden Passwörter stimmen nicht überein.",
    });
  }

  const response = await callApi(c, "/verify-email", {
    token,
    password,
    region: context.region.code,
  });

  if (!response.ok) {
    const message = await errorMessage(response, "Aktivierung nicht möglich.");

    return renderVerifyPage(pageContext, { token, email: emailOfToken, error: message });
  }

  const payload = (await response.json()) as { email: string };

  if (redirectUri !== null) {
    const account = await findAccountByEmail(context.db, payload.email);

    if (account !== null) {
      const code = createRedirectCode();

      await createAuthCode(context.db, {
        codeHash: await sha256Hex(code),
        accountId: account.id,
        region: context.region.code,
        redirectUri,
        expiresAt: new Date(Date.now() + config.authCodeTtlSeconds * 1000).toISOString(),
        now: nowIso(),
      });

      return redirect(buildRedirectUrl(redirectUri, code, stateRaw));
    }
  }

  const query = new URLSearchParams({ activated: "1" });

  if (context.region.code !== config.workerRegion) {
    query.set("region", context.region.code);
  }

  return redirect(`/login?${query.toString()}`);
});

app.get("/account", async (c) => {
  const csrf = csrfFor(c);
  const context = contextOf(c);
  const { config } = context;
  const session = await currentSession(c);

  if (session === null) {
    const query = new URLSearchParams();

    if (context.region.code !== config.workerRegion) {
      query.set("region", context.region.code);
    }

    const suffix = query.toString();
    return redirect(`/login${suffix === "" ? "" : `?${suffix}`}`);
  }

  const response = renderAccountPage(
    {
      config: context.config,
      region: context.region,
      action: "/account",
      csrfToken: csrf.token,
      sessionEmail: session.email,
    },
    {
      email: session.email,
      accountRegion: session.region,
      roles: session.roles,
      status: session.status,
      emailVerifiedAt: session.emailVerifiedAt,
    },
  );

  return withCookie(response, csrf.setCookie);
});

app.post("/logout", async (c) => {
  const context = contextOf(c);
  const { config } = context;

  const form = await readForm(c);

  if (form === null) {
    return unsupportedForm(c);
  }

  const guard = guardWriteRequest(c.req.raw, config, formValue(form, "_csrf"));

  if (!guard.ok) {
    return guard.response;
  }

  const headers = new Headers({ location: "/" });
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

  return new Response(null, { status: 303, headers });
});

app.notFound(async (c) => {
  const context = contextOf(c);
  const csrf = csrfFor(c);

  const response = renderMessagePage(
    {
      config: context.config,
      region: context.region,
      action: "/",
      csrfToken: csrf.token,
      sessionEmail: await sessionEmailOf(c),
    },
    { title: "Nicht gefunden", message: "Diese Seite existiert nicht.", error: true, status: 404 },
  );

  return withCookie(response, csrf.setCookie);
});

app.onError((error, c) => {
  console.error(`account(ui): unexpected error on ${c.req.path}: ${error.name}`);
  return fail(500, "internal_error", "Unerwarteter Fehler.");
});

export default app;
