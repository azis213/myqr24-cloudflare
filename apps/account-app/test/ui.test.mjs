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
