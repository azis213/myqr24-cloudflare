/**
 * 404-Seite. Liegt als `/404.html` im Root, damit Cloudflare Pages sie für
 * unbekannte Pfade ausliefert.
 */
import { authLink, section } from "../layout.ts";

import type { Page, Site } from "../types.ts";

export const notFoundPage: Page = {
  path: "/404.html",
  title: "Seite nicht gefunden – myQR24",
  description: "Diese Adresse existiert nicht. Hier geht es zurück zur Startseite.",
  render(site: Site) {
    return `${section({
      level: 1,
      eyebrow: "404",
      title: "Diese Seite gibt es nicht",
      lead: "Vielleicht ist der Link veraltet. Von der Startseite erreichst du alle Bereiche.",
      content: `<p><a class="btn-primary" href="/de/">Zur Startseite</a></p>
      <ul class="link-list">
        <li><a href="/de/funktionen">Funktionen</a></li>
        <li><a href="/de/preise">Preise</a></li>
        <li><a href="/de/hilfe">Hilfe</a></li>
      </ul>
      <p>Oder direkt ins Konto: ${authLink(site, "login", { className: "btn-link", label: "Anmelden" })}</p>`,
    })}`;
  },
};
