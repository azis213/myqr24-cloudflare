/**
 * Seiteninhalte (Spezifikation 6.1, 6.5). Jede Seite ist serverseitig
 * gerendert; Formulare tragen `_csrf` und die gewählte Region.
 */
import type { AccountConfig } from "../config";
import { REGION_CATALOG, isRegionCode, type RegionSelection } from "../regions";
import { regionFlagImg } from "./flags";
import { escapeHtml, renderPage } from "./layout";

export interface PageContext {
  config: AccountConfig;
  region: RegionSelection;
  action: string;
  csrfToken: string;
  redirectUri?: string | null;
  state?: string | null;
  /** PKCE-Challenge des öffentlichen Clients (RFC 7636, S256). */
  codeChallenge?: string | null;
  /** E-Mail aus einem gültigen Session-Cookie (steuert die Kopfzeile). */
  sessionEmail?: string | null;
}

function hiddenFields(ctx: PageContext): Record<string, string> {
  const fields: Record<string, string> = { _csrf: ctx.csrfToken, region: ctx.region.code };

  if (ctx.redirectUri) {
    fields.redirect_uri = ctx.redirectUri;
  }

  if (ctx.state) {
    fields.state = ctx.state;
  }

  if (ctx.codeChallenge) {
    fields.code_challenge = ctx.codeChallenge;
    fields.code_challenge_method = "S256";
  }

  return fields;
}

function hiddenInputs(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("");
}

/**
 * Werte, die jeden GET-Schritt (Regionswechsel, Navigationslinks) überleben
 * müssen: Rücksprungziel, `state` und die PKCE-Challenge. Ohne sie landet der
 * Nutzer nach einem Regionswechsel auf `/account` statt in der aufrufenden App.
 *
 * Bewusst **ohne** `_csrf`: ein Token gehört nicht in eine URL.
 */
function carriedFields(ctx: PageContext): Record<string, string> {
  const fields: Record<string, string> = {};

  if (ctx.redirectUri) {
    fields.redirect_uri = ctx.redirectUri;
  }

  if (ctx.state) {
    fields.state = ctx.state;
  }

  if (ctx.codeChallenge) {
    fields.code_challenge = ctx.codeChallenge;
    fields.code_challenge_method = "S256";
  }

  return fields;
}

/** Query-String für Links und das Regionsformular (Region + Trägerfelder). */
function carryQuery(ctx: PageContext): string {
  const query = new URLSearchParams(carriedFields(ctx));

  if (ctx.region.code !== ctx.config.workerRegion) {
    query.set("region", ctx.region.code);
  }

  const suffix = query.toString();

  return suffix === "" ? "" : `?${suffix}`;
}

/**
 * Region als Flagge **und** ausgeschriebener Name (3.5). Unbekannte Codes
 * bleiben roh stehen, damit nie eine falsche Region behauptet wird.
 */
function regionBadge(code: string): string {
  return isRegionCode(code)
    ? `${regionFlagImg(code)} ${escapeHtml(REGION_CATALOG[code].label)}`
    : escapeHtml(code);
}

export function renderHomePage(ctx: PageContext): Response {
  const descriptor = REGION_CATALOG[ctx.region.code];
  const accountLinks =
    typeof ctx.sessionEmail === "string" && ctx.sessionEmail !== ""
      ? `<a href="/account">Mein Konto</a>`
      : `<a href="/login${carryQuery(ctx)}">Anmelden</a> · <a href="/register${carryQuery(ctx)}">Registrieren</a>`;

  const body = `<h1>Willkommen</h1>
<p class="lead">Anmeldung und Registrierung für alle ${escapeHtml(ctx.config.siteName)}-Anwendungen.</p>
<ul class="meta">
  <li><span>Gewählte Region</span><span>${regionFlagImg(descriptor.code)} ${escapeHtml(descriptor.label)}</span></li>
  <li><span>Konto</span><span>${accountLinks}</span></li>
</ul>
<p class="hint">Eine Anmeldung gilt immer nur für die gewählte Region.</p>`;

  return renderPage({ ...ctx, title: "Start", body, hidden: carriedFields(ctx) });
}

export interface LoginPageOptions {
  email?: string;
  error?: string | null;
  flash?: string | null;
}

export function renderLoginPage(ctx: PageContext, options: LoginPageOptions = {}): Response {
  const body = `<h1>Anmelden</h1>
<p class="lead">Melde dich mit der Region an, in der dein Konto registriert ist.</p>
<form method="post" action="/login">
  ${hiddenInputs(hiddenFields(ctx))}
  <div class="field">
    <label for="email">E-Mail</label>
    <input id="email" name="email" type="email" autocomplete="username" required value="${escapeHtml(
      options.email ?? "",
    )}">
  </div>
  <div class="field">
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
  </div>
  <button type="submit">Anmelden</button>
</form>
<p class="links">Noch kein Konto in dieser Region? <a href="/register${carryQuery(ctx)}">Jetzt registrieren</a></p>`;

  return renderPage({
    ...ctx,
    title: "Anmelden",
    body,
    hidden: carriedFields(ctx),
    alert: options.error ?? null,
    flash: options.flash ?? null,
    /* Nur hier ist die durchsuchte Region eine sinnvolle Information (6.5). */
    regionHint: options.error != null,
  });
}

export interface RegisterPageOptions {
  email?: string;
  error?: string | null;
}

/**
 * Registrierungsformular: nur die E-Mail-Adresse. Die Region ergibt sich aus dem
 * Standort des Workers (`WORKER_REGION`) und wird hier nur angezeigt – es gibt
 * beim Anlegen nichts zu prüfen, weil noch kein Konto existiert. Das Passwort
 * wird erst nach dem Klick auf den Aktivierungslink festgelegt (5.3/5.4).
 */
export function renderRegisterPage(
  ctx: PageContext,
  options: RegisterPageOptions = {},
): Response {
  const descriptor = REGION_CATALOG[ctx.region.code];

  const body = `<h1>Konto anlegen</h1>
<p class="lead">Trage deine E-Mail-Adresse ein. Wir schicken dir einen Aktivierungslink, über den du dein Passwort festlegst.</p>
<ul class="meta">
  <li><span>Region</span><span>${regionFlagImg(descriptor.code)} ${escapeHtml(descriptor.label)}</span></li>
</ul>
<form method="post" action="/register">
  ${hiddenInputs(hiddenFields(ctx))}
  <div class="field">
    <label for="email">E-Mail</label>
    <input id="email" name="email" type="email" autocomplete="username" required autofocus value="${escapeHtml(
      options.email ?? "",
    )}">
    <span class="hint">An diese Adresse geht der Aktivierungslink.</span>
  </div>
  <button type="submit">Aktivierungslink anfordern</button>
</form>
<p class="hint">Die Region wird automatisch aus dem Standort des Servers gewählt. Ein Konto gilt immer nur für eine Region.</p>
<p class="links">Du hast schon ein Konto? <a href="/login${carryQuery(ctx)}">Anmelden</a></p>`;

  return renderPage({
    ...ctx,
    title: "Konto anlegen",
    body,
    hidden: carriedFields(ctx),
    alert: options.error ?? null,
  });
}

export interface VerifyPageOptions {
  token?: string | null;
  /** Adresse der offenen Registrierung, nur lesend angezeigt. */
  email?: string | null;
  error?: string | null;
  flash?: string | null;
}

/**
 * Aktivierungsseite (6.1):
 * - mit gültigem `token`: Passwort festlegen und bestätigen, dann ist das Konto aktiv
 * - ohne bzw. mit ungültigem `token`: erneuten Aktivierungslink anfordern
 */
export function renderVerifyPage(ctx: PageContext, options: VerifyPageOptions = {}): Response {
  const fields = hiddenFields(ctx);

  if (options.token && options.email) {
    const body = `<h1>Konto aktivieren</h1>
<p class="lead">Bestätige deine E-Mail-Adresse und lege dein Passwort fest.</p>
<ul class="meta">
  <li><span>E-Mail</span><span>${escapeHtml(options.email)}</span></li>
</ul>
<form method="post" action="/verify">
  ${hiddenInputs({ ...fields, token: options.token })}
  <div class="field">
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="new-password" required minlength="${
      ctx.config.passwordMinLength
    }" autofocus>
    <span class="hint">Mindestens ${ctx.config.passwordMinLength} Zeichen. Ein Satz als Passphrase ist gut geeignet.</span>
  </div>
  <div class="field">
    <label for="password_confirm">Passwort bestätigen</label>
    <input id="password_confirm" name="password_confirm" type="password" autocomplete="new-password" required minlength="${
      ctx.config.passwordMinLength
    }">
  </div>
  <button type="submit">Konto aktivieren</button>
</form>
<p class="hint">Erst mit dem Absenden ist dein Konto aktiv und für die Anmeldung freigeschaltet.</p>`;

    return renderPage({
      ...ctx,
      title: "Konto aktivieren",
      body,
      alert: options.error ?? null,
      showRegionSelector: false,
    });
  }

  const body = `<h1>Aktivierungslink anfordern</h1>
<p class="lead">Wir schicken dir eine E-Mail mit einem Link. Erst danach legst du dein Passwort fest.</p>
<form method="post" action="/verify">
  ${hiddenInputs(fields)}
  <div class="field">
    <label for="email">E-Mail</label>
    <input id="email" name="email" type="email" autocomplete="username" required autofocus>
  </div>
  <button type="submit">Aktivierungslink senden</button>
</form>
<p class="links"><a href="/login${carryQuery(ctx)}">Zur Anmeldung</a></p>`;

  return renderPage({
    ...ctx,
    title: "Konto aktivieren",
    body,
    hidden: carriedFields(ctx),
    alert: options.error ?? null,
    flash: options.flash ?? null,
    showRegionSelector: false,
  });
}

export interface AccountPageOptions {
  email: string;
  accountRegion: string;
  roles: string[];
  status: string;
  emailVerifiedAt: string | null;
}

export function renderAccountPage(ctx: PageContext, options: AccountPageOptions): Response {
  const descriptor = REGION_CATALOG[ctx.region.code];
  const roles = options.roles.length === 0 ? "—" : options.roles.join(", ");

  const body = `<h1>Dein Konto</h1>
<p class="lead">Angemeldet in ${regionFlagImg(descriptor.code)} ${escapeHtml(descriptor.label)}.</p>
<ul class="meta">
  <li><span>E-Mail</span><span>${escapeHtml(options.email)}</span></li>
  <li><span>Region</span><span>${regionBadge(options.accountRegion)}</span></li>
  <li><span>Status</span><span>${escapeHtml(options.status)}</span></li>
  <li><span>Bestätigt am</span><span>${escapeHtml(options.emailVerifiedAt ?? "—")}</span></li>
  <li><span>Rollen</span><span>${escapeHtml(roles)}</span></li>
</ul>
<form method="post" action="/logout" class="inline">
  ${hiddenInputs(hiddenFields(ctx))}
  <button type="submit">Abmelden</button>
</form>`;

  return renderPage({ ...ctx, title: "Konto", body, showRegionSelector: false });
}

export interface MessagePageOptions {
  title: string;
  message: string;
  error?: boolean;
  status?: number;
}

export function renderMessagePage(ctx: PageContext, options: MessagePageOptions): Response {
  const body = `<h1>${escapeHtml(options.title)}</h1>
<p class="lead">${escapeHtml(options.message)}</p>
<p class="links"><a href="/login${carryQuery(ctx)}">Zur Anmeldung</a> · <a href="/">Startseite</a></p>`;

  const response = renderPage({
    ...ctx,
    title: options.title,
    body,
    hidden: carriedFields(ctx),
    alert: options.error ? options.message : null,
    showRegionSelector: false,
  });

  if (options.status === undefined || options.status === 200) {
    return response;
  }

  return new Response(response.body, { status: options.status, headers: response.headers });
}
