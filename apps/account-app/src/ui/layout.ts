/**
 * HTML-Hülle und Regionsauswahl (Spezifikation 6.2, 3.5).
 * Kein JavaScript, kein externes Asset: ein `<style>`-Block pro Seite.
 */
import type { AccountConfig } from "../config";
import { html } from "../http";
import { REGION_CATALOG, type RegionSelection } from "../regions";
import { regionFlagImg } from "./flags";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const STYLES = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;padding:32px 16px;background:#f5f6f8;color:#1d2330;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main,header,footer{max-width:520px;margin:0 auto}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
footer{margin-top:20px;font-size:12px;color:#7c8494;text-align:center}
.brand{font-weight:650;font-size:18px;text-decoration:none;color:inherit}
nav a{margin-left:12px;color:#1a56db;text-decoration:none;font-size:14px}
.card{background:#fff;border-radius:14px;padding:24px;box-shadow:0 1px 2px rgba(16,24,40,.06),0 8px 24px rgba(16,24,40,.06)}
h1{margin:0 0 8px;font-size:22px}
p.lead{margin:0 0 18px;color:#5b6473;font-size:14px}
label{display:block;font-size:13px;font-weight:600;margin:0 0 6px}
input,select{width:100%;padding:10px 12px;border:1px solid #cbd2dd;border-radius:8px;font:inherit;background:#fff}
input:focus,select:focus{outline:2px solid #1a56db;outline-offset:1px}
button{width:100%;margin-top:18px;padding:11px 16px;border:0;border-radius:8px;background:#1a56db;color:#fff;font:inherit;font-weight:600;cursor:pointer}
button:hover{background:#1746b0}
.field{margin-bottom:14px}
.hint{margin:6px 0 0;font-size:12px;color:#5b6473;display:block}
.region{display:flex;gap:10px;align-items:flex-end;margin-bottom:4px}
.region .field{flex:1;margin:0}
.region button{width:auto;margin:0;padding:10px 14px;background:#eef2ff;color:#1746b0}
.region-control{display:flex;align-items:center;gap:8px}
.region-control select{flex:1}
.flag{height:1.05em;width:auto;border-radius:2px;vertical-align:-0.16em}
.region-control .flag{height:20px;flex:0 0 auto}
.alert{margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #fca5a5;color:#7f1d1d;font-size:14px}
.flash{margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#ecfdf5;border:1px solid #6ee7b7;color:#065f46;font-size:14px}
.meta{margin:0;padding:0;list-style:none;font-size:14px}
.meta li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #eef1f5}
.meta li:last-child{border-bottom:0}
.meta span:first-child{color:#5b6473}
.links{margin:18px 0 0;font-size:14px}
.links a{color:#1a56db;text-decoration:none}
form.inline{margin:16px 0 0}
form.inline button{width:auto;margin:0;padding:9px 14px;background:#eef2ff;color:#1746b0}
`;

export interface RegionFormOptions {
  config: AccountConfig;
  region: RegionSelection;
  action: string;
  hidden?: Record<string, string | null | undefined>;
}

/**
 * Regionsauswahl als eigenes `GET`-Formular. Ist nur eine Region aktiv, wird
 * statischer Text mit Flagge gerendert.
 */
export function renderRegionForm(options: RegionFormOptions): string {
  const { config, region, action, hidden } = options;
  const selected = REGION_CATALOG[region.code];

  if (config.regionsEnabled.length <= 1) {
    return `<div class="field"><span class="hint">Region</span><p style="margin:0;font-weight:600">${regionFlagImg(
      selected.code,
    )} ${escapeHtml(selected.label)}</p></div>`;
  }

  const hiddenFields = Object.entries(hidden ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "")
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("");

  const options_ = config.regionsEnabled
    .map((code) => {
      const descriptor = REGION_CATALOG[code];
      const isSelected = code === region.code ? " selected" : "";

      /* In `<option>` ist nur Text erlaubt; die Flagge steht deshalb daneben (3.5). */
      return `<option value="${code}"${isSelected}>${escapeHtml(descriptor.label)}</option>`;
    })
    .join("");

  return `<form method="get" action="${escapeHtml(action)}" class="region">${hiddenFields}
    <div class="field">
      <label for="region-switch">Region</label>
      <div class="region-control">
        <span>${regionFlagImg(selected.code, { height: 20 })}</span>
        <select id="region-switch" name="region">${options_}</select>
      </div>
    </div>
    <button type="submit">Wechseln</button>
  </form>
  <p class="hint">Wähle die Region deiner Registrierung – ein Konto existiert immer nur in einer Region.</p>`;
}

/**
 * Query-String aus den Trägerfeldern (`redirect_uri`, `state`, Challenge) für
 * Navigationslinks. `_csrf` und `region` bleiben außen vor: das eine ist ein
 * Token, das andere setzt die Seite selbst.
 */
function carriedQuery(hidden?: Record<string, string | null | undefined>): string {
  const query = new URLSearchParams();

  for (const [name, value] of Object.entries(hidden ?? {})) {
    if (name === "_csrf" || name === "region") {
      continue;
    }

    if (typeof value === "string" && value !== "") {
      query.set(name, value);
    }
  }

  const suffix = query.toString();

  return suffix === "" ? "" : `?${suffix}`;
}

export interface LayoutOptions {
  config: AccountConfig;
  region: RegionSelection;
  title: string;
  body: string;
  action: string;
  hidden?: Record<string, string | null | undefined>;
  alert?: string | null;
  flash?: string | null;
  /**
   * Zeigt unter der Fehlerbox die durchsuchte Region. Nur die Login-Fehlermeldung
   * braucht das (Spezifikation 6.5); auf allen anderen Seiten waere der Zusatz
   * irrefuehrend, weil dort keine Suche stattgefunden hat.
   */
  regionHint?: boolean;
  /**
   * Regionsauswahl nur dort, wo sie hingehoert (3.5): Anmelden, Registrieren,
   * Startseite. Angemeldet (`/account`) und bei der Aktivierung (`/verify`) wird
   * die Region nur angezeigt.
   */
  showRegionSelector?: boolean;
  /**
   * E-Mail aus einem gueltigen Session-Cookie. Ist sie gesetzt, zeigt die
   * Kopfzeile den Kontolink statt „Anmelden"/„Registrieren".
   */
  sessionEmail?: string | null;
}

export function renderPage(options: LayoutOptions): Response {
  const { config, region, title, body, action, hidden, alert, flash } = options;

  const descriptor = REGION_CATALOG[region.code];

  const carried = carriedQuery(hidden);
  const navHtml =
    typeof options.sessionEmail === "string" && options.sessionEmail !== ""
      ? `<nav><a href="/account">${escapeHtml(options.sessionEmail)}</a></nav>`
      : `<nav><a href="/login${carried}">Anmelden</a><a href="/register${carried}">Registrieren</a></nav>`;
  const regionFormHtml =
    options.showRegionSelector === false ? "" : renderRegionForm({ config, region, action, hidden });

  const alertHtml = alert
    ? `<div class="alert" role="alert">${escapeHtml(alert)}${
        options.regionHint === true
          ? `<span class="hint">Gesucht in: ${regionFlagImg(descriptor.code)} ${escapeHtml(descriptor.label)}</span>`
          : ""
      }</div>`
    : "";
  const flashHtml = flash ? `<div class="flash">${escapeHtml(flash)}</div>` : "";

  const document = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · ${escapeHtml(config.siteName)}</title>
<style>${STYLES}</style>
</head>
<body>
<header>
  <a class="brand" href="/">${escapeHtml(config.siteName)}</a>
  ${navHtml}
</header>
<main>
  <div class="card">
    ${alertHtml}
    ${flashHtml}
    ${regionFormHtml}
    ${body}
  </div>
</main>
<footer>${regionFlagImg(descriptor.code, { height: 13 })} ${escapeHtml(config.siteName)} · Region ${escapeHtml(
      descriptor.label,
    )}</footer>
</body>
</html>`;

  return html(document);
}
