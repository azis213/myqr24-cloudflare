/**
 * Rücksprung nach dem gehosteten Login (`/auth/callback`).
 *
 * Die account-app leitet hierher zurück (`APP_REDIRECT_URIS`) und übergibt einen
 * Einmal-Code. Die Seite tauscht ihn per PKCE (`code_verifier`) gegen ein Token
 * (`POST /api/v1/token`) und leitet danach auf die Startseite. Ohne JavaScript
 * bleibt nur der Link – die Anmeldung selbst passiert im Browser, deshalb ist
 * dieser Schritt ohne Skript nicht möglich.
 */
import { authLink, section } from "../layout.ts";

import type { Page, Site } from "../types.ts";

export const authCallbackPage: Page = {
  path: "/auth/callback",
  title: "Anmeldung abschließen – myQR24",
  description: "Die Anmeldung wird abgeschlossen und du wirst zur Startseite weitergeleitet.",
  noindex: true,
  bodyClass: "page-auth-callback",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "Anmeldung",
      title: "Anmeldung wird abgeschlossen",
      lead: "Einen Moment – wir tauschen den Anmelde-Code gegen eine Sitzung und leiten dich weiter.",
      content: `<p data-auth-message role="status">Bitte nicht schließen.</p>
      <noscript>
        <p class="hint">Ohne JavaScript kann die Anmeldung auf dieser Seite nicht abgeschlossen werden.</p>
      </noscript>
      <p><a class="btn-primary" href="/de/">Weiter zur Startseite</a></p>
      <p class="hint">Falls es nicht weitergeht: Konto-
      <a href="${site.accountBaseUrl}/account" rel="nofollow">Übersicht öffnen</a> oder
      ${authLink(site, "login", { className: "btn-link", label: "erneut anmelden" })}.</p>`,
    })}`;
  },
};

