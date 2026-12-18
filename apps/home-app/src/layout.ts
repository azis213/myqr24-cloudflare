/**
 * Seitenrahmen und wiederverwendbare Bausteine.
 *
 * Alles ist reines HTML ohne Framework: die Startseite muss ohne JavaScript
 * vollständig lesbar sein (Spezifikation 8.6). Interaktive Elemente nutzen
 * `<details>`; das wenige JavaScript ergänzt nur Komfort (Auth-`state`,
 * Sticky-CTA, Menü-Zustand).
 *
 * Die Templates bleiben bewusst Strings: sie erzeugen statisches HTML zur
 * Build-Zeit, brauchen keine Runtime und halten das Client-JS klein.
 */
import {
  ADDONS,
  FAQ,
  FOOTER_COLUMNS,
  HERO,
  NAV,
  REGIONS,
  SECTION_COPY,
  STEPS,
  TIERS,
} from "./content.ts";
import { authUrl } from "./site.ts";
import type {
  AuthLinkOptions,
  CardItem,
  LayoutOptions,
  SectionOptions,
  Site,
} from "./types.ts";

export function esc(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isActive(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

export function authLink(
  site: Site,
  mode: "login" | "register",
  { className, label }: AuthLinkOptions,
): string {
  return `<a class="${className}" href="${esc(authUrl(site, mode))}" data-auth="${mode}" rel="nofollow">${esc(label)}</a>`;
}

/**
 * Auth-Bereich in der Kopfzeile.
 *
 * Der statische Inhalt ist der abgemeldete Zustand („Anmelden", „TAG anlegen").
 * `src/client/site.ts` ersetzt ihn, wenn die account-app eine Session meldet –
 * Attribute liefern dafür alle Ziele, ohne dass URLs im JavaScript stehen.
 */
function authSlotAttributes(site: Site): string {
  const pairs: Record<string, string> = {
    "data-login-url": authUrl(site, "login"),
    "data-register-url": authUrl(site, "register"),
    "data-account-url": `${site.accountBaseUrl}/account`,
    "data-tags-url": site.appTagsUrl,
    "data-csrf-url": `${site.accountBaseUrl}/api/v1/csrf`,
    "data-logout-url": `${site.accountBaseUrl}/api/v1/logout`,
    /* PKCE: Code-Tausch und exakt das Rücksprungziel aus der Allowlist. */
    "data-token-url": `${site.accountBaseUrl}/api/v1/token`,
    "data-redirect-uri": site.callbackUrl,
  };

  return Object.entries(pairs)
    .map(([name, value]) => `${name}="${esc(value)}"`)
    .join(" ");
}

function authLinks(site: Site, { mobile = false }: { mobile?: boolean } = {}): string {
  const loginClass = mobile ? "btn-secondary" : "btn-link";
  const registerClass = mobile ? "btn-primary" : "btn-primary btn-sm";

  return `${authLink(site, "login", { className: loginClass, label: "Anmelden" })}
      ${authLink(site, "register", { className: registerClass, label: "TAG anlegen" })}`;
}

function brandMarkup(): string {
  return `<span class="brand-word">my<span class="brand-accent">QR24</span></span>`;
}

function header(site: Site, path: string): string {
  const nav = NAV.map(
    (item) =>
      `<li><a class="nav-link${isActive(path, item.href) ? " is-active" : ""}" href="${esc(item.href)}"${
        isActive(path, item.href) ? ' aria-current="page"' : ""
      }>${esc(item.label)}</a></li>`,
  ).join("");

  const slot = authSlotAttributes(site);

  return `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/de/" aria-label="myQR24 Startseite">
      <img src="/brand/icon.svg" width="28" height="28" alt="" />
      ${brandMarkup()}
    </a>
    <nav class="site-nav" aria-label="Hauptnavigation">
      <ul>${nav}</ul>
    </nav>
    <div class="header-auth" data-auth-slot ${slot}>
      ${authLinks(site)}
    </div>
    <details class="mobile-nav">
      <summary aria-label="Menü öffnen">Menü</summary>
      <div class="mobile-panel">
        <ul>${nav}</ul>
        <div class="mobile-auth" data-auth-slot ${slot}>
          ${authLinks(site, { mobile: true })}
        </div>
      </div>
    </details>
  </div>
</header>`;
}

function footer(site: Site): string {
  const columns = FOOTER_COLUMNS.map(
    (column) => `<div class="footer-col">
      <h2 class="footer-title">${esc(column.title)}</h2>
      <ul>${column.links
        .map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`)
        .join("")}</ul>
    </div>`,
  ).join("");

  return `<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="footer-brand">
      <img src="/brand/icon.svg" width="28" height="28" alt="" />
      ${brandMarkup()}
      <span class="brand-sub">QR Scanner &amp; Generator</span>
      <p>NFC- und QR-TAGs mit Inhalten, die sich ändern lassen – einmalig bezahlt, ohne Abo.</p>
    </div>
    ${columns}
  </div>
  <div class="wrap footer-legal">
    <p>© ${new Date().getFullYear()} myQR24 · Keine Cookies zu Analysezwecken · <a href="/de/datenschutz">Datenschutz</a></p>
    <p class="footer-note">Konto: <a href="${esc(authUrl(site, "login"))}" rel="nofollow">Anmeldung</a> · App: <a href="${esc(site.appBaseUrl)}/tags" rel="nofollow">Meine Tags</a></p>
  </div>
</footer>`;
}

function stagingBanner(site: Site): string {
  if (!site.isStaging) {
    return "";
  }

  return `<div class="env-banner" role="note"><strong>Staging</strong> – Testbetrieb, keine echten Käufe, keine produktiven Daten.</div>`;
}

export function layout({
  site,
  path,
  title,
  description,
  body,
  bodyClass = "",
  scripts = true,
  noindex = false,
  headExtra = "",
  assets = { css: "/assets/site.css", js: "/assets/site.js" },
}: LayoutOptions): string {
  const canonical = site.siteUrl === "" ? "" : `<link rel="canonical" href="${esc(site.siteUrl + path)}" />`;
  const robots = site.noindex || noindex
    ? '<meta name="robots" content="noindex, nofollow" />'
    : '<meta name="robots" content="index, follow" />';
  const authScript = scripts ? `<script src="${esc(assets.js)}" defer></script>` : "";

  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${robots}
${canonical}
<meta name="theme-color" content="#0A2540" />
<link rel="icon" href="/brand/icon.svg" type="image/svg+xml" />
<link rel="icon" href="/brand/qr-icon-192.png" sizes="192x192" type="image/png" />
<link rel="apple-touch-icon" href="/brand/apple-touch-icon-180.png" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="stylesheet" href="${esc(assets.css)}" />
${authScript}
${headExtra}
</head>
<body class="${esc(bodyClass)}">
<a class="skip-link" href="#main">Zum Inhalt springen</a>
${stagingBanner(site)}
${header(site, path)}
<main id="main">
${body}
</main>
${footer(site)}
</body>
</html>
`;
}

export function section({
  id,
  index = "",
  eyebrow,
  title,
  lead = "",
  content = "",
  tone = "",
  level = 2,
}: SectionOptions): string {
  const heading = level === 1 ? "h1" : "h2";
  const indexLabel =
    index === "" ? "" : `<span class="eyebrow-index">${esc(index)}</span>`;

  return `<section class="section${tone ? ` section-${tone}` : ""}"${id ? ` id="${esc(id)}"` : ""}>
  <div class="wrap">
    ${eyebrow ? `<p class="eyebrow">${indexLabel}${esc(eyebrow)}</p>` : ""}
    ${title ? `<${heading}>${esc(title)}</${heading}>` : ""}
    ${lead ? `<p class="lead">${esc(lead)}</p>` : ""}
    ${content}
  </div>
</section>`;
}

export function cardGrid(
  items: CardItem[],
  { className = "grid-3", numbered = false }: { className?: string; numbered?: boolean } = {},
): string {
  const cards = items
    .map(
      (item, index) => `<article class="card">
      ${numbered ? `<p class="card-number">${esc(item.n ?? index + 1)}</p>` : ""}
      <h3>${esc(item.title)}</h3>
      <p>${esc(item.text)}</p>
      ${item.test ? `<p class="chip">${esc(item.test)}</p>` : ""}
    </article>`,
    )
    .join("");

  return `<div class="${esc(className)}">${cards}</div>`;
}

export function priceLadder(): string {
  const items = TIERS.map(
    (tier) => `<li class="price-step${tier.recommended ? " is-recommended" : ""}">
      <p class="price-name">${esc(tier.name)}</p>
      <p class="price-value">${tier.price === 0 ? "0 €" : `${tier.price} €`}</p>
      <p class="price-term">${esc(tier.term)}</p>
      <p class="price-tags">${esc(tier.tagLimit)}</p>
      ${tier.recommended ? '<p class="chip chip-ok">empfohlen</p>' : ""}
    </li>`,
  ).join("");

  return `<ol class="price-ladder" aria-label="Preisstufen, links nach rechts">${items}</ol>`;
}

export function priceDetails(): string {
  const rows = TIERS.map(
    (tier) => `<tr>
      <th scope="row">${esc(tier.name)}</th>
      <td class="mono">${tier.price === 0 ? "0 €" : `${tier.price} €`}</td>
      <td>${esc(tier.term)}</td>
      <td>${esc(tier.tagLimit)}</td>
      <td><ul class="table-list">${tier.features
        .map((feature) => `<li>${esc(feature)}</li>`)
        .join("")}</ul></td>
    </tr>`,
  ).join("");

  return `<table class="spec-table">
  <caption>Alle Stufen im Vergleich</caption>
  <thead>
    <tr><th scope="col">Stufe</th><th scope="col">Preis</th><th scope="col">Laufzeit</th><th scope="col">Kontingent</th><th scope="col">Enthalten</th></tr>
  </thead>
  <tbody>${rows}</tbody>
</table>`;
}

export function faqList(): string {
  return `<div class="faq">
${FAQ.map(
  (entry) => `  <details class="faq-item">
    <summary>${esc(entry.q)}</summary>
    <p>${esc(entry.a)}</p>
  </details>`,
).join("\n")}
</div>`;
}

export function stepFlow(): string {
  return `<ol class="flow">
${STEPS.map(
  (step) => `  <li><span class="flow-n">${esc(step.n)}</span><strong>${esc(step.title)}</strong><span>${esc(step.text)}</span></li>`,
).join("\n")}
</ol>`;
}

export function addonGrid(): string {
  return `<div class="grid-3">
${ADDONS.map(
  (addon) => `  <article class="card card-quiet"><h3>${esc(addon.name)}</h3><p>${esc(addon.text)}</p></article>`,
).join("\n")}
</div>`;
}

/**
 * Beispiel-TAG-Karte. Ohne `EXAMPLE_TAG_ID` wird bewusst **kein** QR gerendert
 * und keine Aussage über Funktion getroffen (Spezifikation S2, D-7).
 */
export function tagCard(site: Site, qrSvg: string): string {
  if (site.exampleTagId === "") {
    return `<aside class="tag-card tag-card-empty" aria-label="Beispiel-TAG">
    <p class="eyebrow">${esc(HERO.proofLabel)}</p>
    <p class="tag-card-hint">Der Beispiel-TAG wird beim Deployment gesetzt (<code class="mono">EXAMPLE_TAG_ID</code>).</p>
  </aside>`;
  }

  return `<aside class="tag-card" aria-label="Beispiel-TAG">
    <p class="eyebrow">${esc(HERO.proofLabel)}</p>
    <div class="qr">${qrSvg}</div>
    <dl class="tag-meta">
      <div><dt>TAG-ID</dt><dd class="mono">${esc(site.exampleTagId)}</dd></div>
      <div><dt>Zustand</dt><dd><span class="status-dot" aria-hidden="true"></span>aktiv</dd></div>
      <div><dt>Region</dt><dd>Europa</dd></div>
    </dl>
    <p class="tag-card-link"><a class="btn-link" href="${esc(site.exampleTagUrl)}" rel="nofollow">Diesen TAG öffnen</a></p>
  </aside>`;
}

export function regionTable(): string {
  const rows = REGIONS.map(
    (region) => `<tr>
      <th scope="row">${esc(region.label)} <span class="mono">${esc(region.code)}</span></th>
      <td>${esc(region.text)}</td>
    </tr>`,
  ).join("");

  return `<table class="spec-table">
  <caption>Regionen und was dort liegt</caption>
  <thead><tr><th scope="col">Region</th><th scope="col">Was dort gespeichert wird</th></tr></thead>
  <tbody>${rows}</tbody>
</table>`;
}

export function closingCta(site: Site): string {
  return `<section class="section section-closing">
  <div class="wrap closing-inner">
    <div>
      <h2>${esc(SECTION_COPY.closing.title)}</h2>
      <p class="lead">${esc(SECTION_COPY.closing.text)}</p>
    </div>
    <div class="closing-actions">
      ${authLink(site, "register", { className: "btn-primary", label: "Kostenlos testen" })}
      ${authLink(site, "login", { className: "btn-secondary", label: "Anmelden" })}
    </div>
  </div>
</section>
<div class="sticky-cta">
  <span>Ein TAG, 10 Minuten Einrichtung.</span>
  ${authLink(site, "register", { className: "btn-primary btn-sm", label: "TAG anlegen" })}
</div>`;
}

