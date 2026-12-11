import { describe, expect, it } from "vitest";

import { APP_ORIGIN, PASSWORD, REDIRECT_URI, call, createEnv, fetchCsrf, registerAccount, verifyAccount } from "./support/harness.mjs";

const PASSWORD = "korrekt-horse-battery";

describe("HTML-Oberfläche (ACC-WP-10)", () => {
  it("zeigt die Regionsauswahl mit Flagge und WORKER_REGION als Vorauswahl", async () => {
    const { env } = createEnv();
    const response = await call(env, "/login");
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");

    /* Flagge als eingebettetes PNG neben der Auswahl, in `<option>` nur Text. */
    expect(page).toContain('class="flag"');
    expect(page).toContain("data:image/png;base64,");
    expect(page).toContain('<option value="eu" selected>Europa</option>');
    expect(page).toContain('<option value="world">Welt (übrige Regionen)</option>');
    expect(page).not.toContain("🇪🇺");

    /* Footer schreibt die Region aus, statt den Code zu zeigen. */
    expect(page).toContain("Region Europa");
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
    expect(page).toContain("Gesucht in:");
    expect(page).toContain("Europa");
    expect(page).toContain('class="flag"');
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

    /* Region wird nach dem Login ausgeschrieben und mit Flagge gezeigt, nicht als Code. */
    expect(page).toContain("Angemeldet in");
    expect(page).toContain("Europa");
    expect(page).toContain('class="flag"');

    /* Angemeldet: keine Regionsauswahl und kein Anmelden/Registrieren in der Kopfzeile. */
    expect(page).not.toContain('id="region-switch"');
    expect(page).not.toContain(">Anmelden<");
    expect(page).not.toContain(">Registrieren<");
    expect(page).toContain('<a href="/account">anna@example.com</a>');
  });

  it("setzt beim gehosteten Login mit Rücksprungziel die Session-Cookies (Muster B)", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const csrf = await fetchCsrf(env);
    const response = await call(env, "/login", {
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
        redirect_uri: REDIRECT_URI,
        state: "abc123",
      }).toString(),
      redirect: "manual",
    });

    expect(response.status).toBe(303);

    const location = response.headers.get("location");
    expect(location.startsWith(`${REDIRECT_URI}?`)).toBe(true);
    expect(location).toContain("code=");
    expect(location).toContain("state=abc123");

    /* Der Browser bleibt auf der Account-Domain: Cookies müssen mitkommen. */
    const cookies = response.headers.getSetCookie();
    const sessionCookie = cookies.find((entry) => entry.startsWith("myqr24_account_session="));

    expect(sessionCookie).toBeDefined();
    expect(cookies.some((entry) => entry.startsWith("myqr24_account_csrf="))).toBe(true);
    expect(response.headers.get("cache-control")).toBe("no-store");

    /* Die Anmeldung gilt danach auch in der Oberfläche (Rücksprung in die App). */
    const account = await call(env, "/account", {
      headers: { cookie: sessionCookie.split(";")[0] },
    });

    expect(account.status).toBe(200);
    expect(await account.text()).toContain("anna@example.com");
  });

  it("tauscht den Code per PKCE gegen ein Token – ohne API-Key", async () => {
    const { env } = createEnv({ ACCOUNT_FRONTEND_API_KEY: "" });
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const verifier = "pkce-verifier-".padEnd(48, "x");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    const challenge = Buffer.from(new Uint8Array(digest)).toString("base64url");

    const csrf = await fetchCsrf(env);
    const login = await call(env, "/login", {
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
        redirect_uri: REDIRECT_URI,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString(),
      redirect: "manual",
    });

    expect(login.status).toBe(303);

    const location = login.headers.get("location");
    const code = new URL(location).searchParams.get("code");
    expect(code).toBeTruthy();

    const exchange = (payload) =>
      call(env, "/api/v1/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

    /* Falscher Verifier → abgelehnt. */
    const wrong = await exchange({
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: "falscher-verifier-".padEnd(48, "y"),
    });
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).error.code).toBe("invalid_grant");

    /* Ohne Verifier → abgelehnt, obwohl kein API-Key gesetzt ist. */
    const withoutVerifier = await exchange({ code, redirect_uri: REDIRECT_URI });
    expect(withoutVerifier.status).toBe(400);
    expect((await withoutVerifier.json()).error.code).toBe("invalid_grant");

    /* Richtiger Verifier → Token. */
    const ok = await exchange({ code, redirect_uri: REDIRECT_URI, code_verifier: verifier });
    expect(ok.status).toBe(200);

    const payload = await ok.json();
    expect(payload.status).toBe("authenticated");
    expect(payload.token).toBeTruthy();

    const session = await call(env, "/api/v1/session", {
      headers: { authorization: `Bearer ${payload.token}` },
    });
    expect(session.status).toBe(200);
    expect((await session.json()).user.email).toBe("anna@example.com");

    /*
     * Code ist verbraucht: mit dem Tausch wurde auch die Challenge gelöscht,
     * deshalb antwortet der zweite Versuch mit `invalid_grant` (OAuth-Standard
     * für ungültige/verbrauchte Codes).
     */
    const replay = await exchange({ code, redirect_uri: REDIRECT_URI, code_verifier: verifier });
    expect(replay.status).toBe(400);
    expect((await replay.json()).error.code).toBe("invalid_grant");
  });

  it("überträgt die PKCE-Challenge durch die Formulare", async () => {
    const { env } = createEnv();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("x".repeat(48)));
    const challenge = Buffer.from(new Uint8Array(digest)).toString("base64url");

    const page = await call(
      env,
      `/login?region=eu&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_challenge=${challenge}&code_challenge_method=S256`,
    );
    const html = await page.text();

    expect(html).toContain(`name="code_challenge" value="${challenge}"`);
    expect(html).toContain('name="code_challenge_method" value="S256"');
  });

  it("behält Rücksprungziel, state und PKCE über den Regionswechsel", async () => {
    const { env } = createEnv();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("r".repeat(48)));
    const challenge = Buffer.from(new Uint8Array(digest)).toString("base64url");
    const query =
      `redirect_uri=${encodeURIComponent(REDIRECT_URI)}&state=abc` +
      `&code_challenge=${challenge}&code_challenge_method=S256`;

    /* Regionswechsel ist ein GET-Formular und muss die Werte mitführen. */
    const page = await call(env, `/login?region=eu&${query}`);
    const html = await page.text();
    const regionForm = (html.match(/<form method="get" action="\/login" class="region">[\s\S]*?<\/form>/) ?? [""])[0];

    expect(regionForm).toContain(`name="redirect_uri" value="${REDIRECT_URI}"`);
    expect(regionForm).toContain('name="state" value="abc"');
    expect(regionForm).toContain(`name="code_challenge" value="${challenge}"`);
    expect(regionForm).toContain('name="code_challenge_method" value="S256"');

    /* Kein CSRF-Token in einer GET-URL. */
    expect(regionForm).not.toContain("_csrf");

    /* Auch die Kopfzeile trägt die Werte weiter. */
    expect(html).toContain(`href="/register?redirect_uri=${encodeURIComponent(REDIRECT_URI)}`);

    /* Nach dem Wechsel in eine andere Region bleiben sie erhalten. */
    const switched = await call(env, `/login?region=world&${query}`);
    const switchedHtml = await switched.text();
    const postForm = (
      switchedHtml.match(/<form method="post" action="\/login">[\s\S]*?<\/form>/) ?? [""]
    )[0];
    const switchedRegionForm = (
      switchedHtml.match(/<form method="get" action="\/login" class="region">[\s\S]*?<\/form>/) ?? [""]
    )[0];

    for (const form of [postForm, switchedRegionForm]) {
      expect(form).toContain(`name="redirect_uri" value="${REDIRECT_URI}"`);
      expect(form).toContain('name="state" value="abc"');
      expect(form).toContain(`name="code_challenge" value="${challenge}"`);
    }
  });

  it("rendert ohne Rücksprungziel keine leeren Trägerfelder", async () => {
    const { env } = createEnv();
    const page = await call(env, "/login?region=eu");
    const html = await page.text();
    const regionForm = (html.match(/<form method="get" action="\/login" class="region">[\s\S]*?<\/form>/) ?? [""])[0];

    expect(regionForm).toContain('name="region"');
    expect(regionForm).not.toContain("redirect_uri");
    expect(regionForm).not.toContain("code_challenge");
    expect(regionForm).not.toContain('value=""');
  });

  it("verlangt ohne PKCE weiterhin den API-Key für den Code-Tausch", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const csrf = await fetchCsrf(env);
    const login = await call(env, "/login", {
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
        redirect_uri: REDIRECT_URI,
      }).toString(),
      redirect: "manual",
    });

    const code = new URL(login.headers.get("location")).searchParams.get("code");

    const withoutKey = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, redirect_uri: REDIRECT_URI }),
    });
    expect(withoutKey.status).toBe(401);

    const withKey = await call(env, "/api/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": "test-frontend-api-key" },
      body: JSON.stringify({ code, redirect_uri: REDIRECT_URI }),
    });
    expect(withKey.status).toBe(200);
  });

  it("erlaubt die Rücksprung-Origin in form-action (CSP)", async () => {
    const { env } = createEnv();
    const response = await call(env, "/login?region=eu");

    expect(response.headers.get("content-type")).toContain("text/html");

    const csp = response.headers.get("content-security-policy") ?? "";

    /*
     * Browser prüfen `form-action` auch für die Weiterleitung nach dem POST.
     * Fehlt die Origin hier, bleibt der Browser nach erfolgreichem Login stehen.
     */
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain(new URL(APP_ORIGIN).origin);
  });

  it("erneuert den CSRF-Token nach einem abgelehnten Login (zweiter Versuch klappt)", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    await verifyAccount(env, token);

    const csrf = await fetchCsrf(env);
    const form = (csrfToken) =>
      new URLSearchParams({
        _csrf: csrfToken,
        email: "anna@example.com",
        password: PASSWORD,
        region: "eu",
        redirect_uri: REDIRECT_URI,
      }).toString();

    /* Erster Versuch mit falschem Token: Seite kommt zurück, aber mit neuem Token. */
    const rejected = await call(env, "/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: form("falscher-token-000000000000"),
    });

    expect(rejected.status).toBe(200);

    const page = await rejected.text();
    const renewedToken = (page.match(/name="_csrf" value="([^"]+)"/) ?? [])[1];
    const renewedCookie = rejected.headers
      .getSetCookie()
      .find((entry) => entry.startsWith("myqr24_account_csrf="));

    expect(renewedToken).toBeDefined();
    expect(renewedCookie).toBeDefined();
    expect(renewedToken).not.toBe("falscher-token-000000000000");

    /* Zweiter Versuch mit dem neuen Token und Cookie gelingt. */
    const accepted = await call(env, "/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: renewedCookie.split(";")[0],
      },
      body: form(renewedToken),
      redirect: "manual",
    });

    expect(accepted.status).toBe(303);
    expect(accepted.headers.get("location")).toContain("code=");
  });
});

describe("Registrierung und Aktivierung in der Oberfläche (ACC-WP-10)", () => {
  it("fragt beim Anlegen nur die E-Mail ab und zeigt die Region an", async () => {
    const { env } = createEnv();
    const page = await (await call(env, "/register")).text();

    expect(page).toContain("Konto anlegen");
    expect(page).toContain("Europa");
    expect(page).toContain('class="flag"');
    expect(page).toContain('name="email"');
    expect(page).not.toContain('name="password"');
    expect(page).toContain("Aktivierungslink");
  });

  it("zeigt die E-Mail-Adresse im Aktivierungsformular und verlangt das Passwort doppelt", async () => {
    const { env } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });

    const response = await call(env, `/verify?token=${token}&region=eu`);
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(page).toContain("Konto aktivieren");
    expect(page).toContain("anna@example.com");
    expect(page).toContain('name="password"');
    expect(page).toContain('name="password_confirm"');
    expect(page).toContain('name="token"');
    /* Kein Fehlerhinweis zur Herkunft oder Region auf dieser Seite. */
    expect(page).not.toContain("Gesucht in");
  });

  it("meldet ungültige Aktivierungslinks und bietet einen neuen Link an", async () => {
    const { env } = createEnv();
    const response = await call(env, "/verify?token=ungueltig-abc&region=eu");
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(page).toContain("ungültig, abgelaufen oder bereits verwendet");
    expect(page).toContain("Aktivierungslink senden");
  });

  it("aktiviert über das Formular und leitet auf die Anmeldung", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/verify", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: new URLSearchParams({
        _csrf: csrf.token,
        token,
        password: PASSWORD,
        password_confirm: PASSWORD,
        region: "eu",
      }).toString(),
      redirect: "manual",
    });

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login?activated=1");
    expect(eu.count("accounts")).toBe(1);
  });

  it("weist unterschiedliche Passwörter zurück, ohne den Token zu verbrauchen", async () => {
    const { env, eu } = createEnv();
    const { token } = await registerAccount(env, { email: "anna@example.com" });
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/verify", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: new URLSearchParams({
        _csrf: csrf.token,
        token,
        password: PASSWORD,
        password_confirm: "etwas-anderes-123",
        region: "eu",
      }).toString(),
    });

    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page).toContain("stimmen nicht überein");
    expect(eu.count("accounts")).toBe(0);
    expect(eu.rows("SELECT used_at FROM account_registrations")[0].used_at).toBeNull();
  });

  it("akzeptiert ein Same-Origin-Formular ohne Origin-Header (Regression)", async () => {
    const { env, eu } = createEnv();
    const csrf = await fetchCsrf(env);

    const response = await call(env, "/register", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "sec-fetch-site": "same-origin",
        cookie: csrf.cookie,
      },
      body: new URLSearchParams({
        _csrf: csrf.token,
        email: "anna@example.com",
        region: "eu",
      }).toString(),
      redirect: "manual",
    });

    expect(response.status).toBe(303);
    expect(eu.count("account_registrations")).toBe(1);
  });
});

describe("Kopfzeile und Sichtbarkeit der Regionsauswahl", () => {
  /** Meldet an und liefert den `Cookie`-Header der Session. */
  async function sessionCookie(env, email = "anna@example.com") {
    const { token } = await registerAccount(env, { email });
    await verifyAccount(env, token);

    const csrf = await fetchCsrf(env);
    const response = await call(env, "/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: APP_ORIGIN,
        cookie: csrf.cookie,
      },
      body: new URLSearchParams({
        _csrf: csrf.token,
        email,
        password: PASSWORD,
        region: "eu",
      }).toString(),
      redirect: "manual",
    });

    const cookie = response
      .headers.getSetCookie()
      .find((entry) => entry.startsWith("myqr24_account_session="));

    return cookie.split(";")[0];
  }

  it("zeigt abgemeldet Anmelden und Registrieren, aber kein Konto", async () => {
    const { env } = createEnv();
    const page = await (await call(env, "/")).text();

    expect(page).toContain('<a href="/login">Anmelden</a>');
    expect(page).toContain('<a href="/register">Registrieren</a>');
    expect(page).not.toContain('<a href="/account">');
    expect(page).toContain('id="region-switch"');
  });

  it("zeigt angemeldet die E-Mail-Adresse statt Anmelden/Registrieren", async () => {
    const { env } = createEnv();
    const cookie = await sessionCookie(env);

    const page = await (await call(env, "/", { headers: { cookie } })).text();

    expect(page).toContain('<a href="/account">anna@example.com</a>');
    expect(page).not.toContain(">Anmelden<");
    expect(page).not.toContain(">Registrieren<");
  });

  it("leitet angemeldete Besucher von /login auf /account", async () => {
    const { env } = createEnv();
    const cookie = await sessionCookie(env);

    const response = await call(env, "/login", { headers: { cookie }, redirect: "manual" });

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/account");
  });

  it("zeigt bei Muster B (redirect_uri) weiterhin das Loginformular", async () => {
    const { env } = createEnv();
    const cookie = await sessionCookie(env);

    const response = await call(env, `/login?redirect_uri=${encodeURIComponent(REDIRECT_URI)}`, {
      headers: { cookie },
      redirect: "manual",
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Anmelden");
  });

  it("zeigt die Regionsauswahl nicht auf /verify und nicht auf Fehlerseiten", async () => {
    const { env } = createEnv();

    const verifyPage = await (await call(env, "/verify?pending=1")).text();
    expect(verifyPage).toContain("Aktivierungslink anfordern");
    expect(verifyPage).not.toContain('id="region-switch"');

    const notFound = await call(env, "/gibtsnicht");
    const notFoundPage = await notFound.text();
    expect(notFound.status).toBe(404);
    expect(notFoundPage).not.toContain('id="region-switch"');
  });
});
