/**
 * Build-Konfiguration der home-app.
 *
 * Alle Werte kommen zur **Build-Zeit** aus `.env.<env>` und können durch echte
 * Umgebungsvariablen überschrieben werden. Fehlt eine Pflichtangabe, bricht der
 * Build ab (fail-closed) – die Startseite darf nie mit toten Links entstehen.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Site } from "./types.ts";

export const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export class SiteConfigError extends Error {}

type EnvValues = Record<string, string | undefined>;

function parseEnvFile(path: string): EnvValues {
  if (!existsSync(path)) {
    return {};
  }

  const values: EnvValues = {};

  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();

    if (line === "" || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");

    if (separator < 1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

function requireHttpUrl(name: string, value: string): string {
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new SiteConfigError(`${name} ist keine gültige URL: "${value}"`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new SiteConfigError(`${name} muss http(s) verwenden: "${value}"`);
  }

  return parsed.origin;
}

export interface LoadSiteOptions {
  env?: EnvValues;
  target?: string;
}

/**
 * Liest die Konfiguration für eine Zielumgebung.
 */
export function loadSite({ env = process.env, target = "" }: LoadSiteOptions = {}): Site {
  const requested = (target || env.SITE_ENV || "staging").trim().toLowerCase();

  if (requested !== "staging" && requested !== "production") {
    throw new SiteConfigError(`Unbekannte Umgebung: "${requested}" (erlaubt: staging, production)`);
  }

  const fileValues = parseEnvFile(join(APP_ROOT, `.env.${requested}`));
  const read = (key: string): string => (env[key] ?? fileValues[key] ?? "").trim();

  const accountBaseUrl = read("ACCOUNT_BASE_URL");
  const appBaseUrl = read("APP_BASE_URL");

  if (accountBaseUrl === "") {
    throw new SiteConfigError("ACCOUNT_BASE_URL fehlt (Login ist sonst nicht erreichbar).");
  }

  if (appBaseUrl === "") {
    throw new SiteConfigError("APP_BASE_URL fehlt (Rücksprung nach dem Login ist sonst nicht möglich).");
  }

  const siteUrl = read("SITE_URL") === "" ? "" : requireHttpUrl("SITE_URL", read("SITE_URL"));
  const accountOrigin = requireHttpUrl("ACCOUNT_BASE_URL", accountBaseUrl);
  const appOrigin = requireHttpUrl("APP_BASE_URL", appBaseUrl);

  if (siteUrl === "") {
    throw new SiteConfigError(
      "SITE_URL fehlt (wird als Rücksprungziel nach dem Login gebraucht).",
    );
  }

  const exampleTagId = read("EXAMPLE_TAG_ID");
  const scanBaseUrl = read("SCAN_BASE_URL");

  if (exampleTagId !== "" && !/^[0-9a-z]{6,10}$/i.test(exampleTagId)) {
    throw new SiteConfigError(
      `EXAMPLE_TAG_ID muss 6, 8 oder 10 Base36-Zeichen haben, nicht "${exampleTagId}".`,
    );
  }

  const envName = read("SITE_ENV") === "" ? requested : read("SITE_ENV").toLowerCase();
  const isStaging = envName !== "production";

  /*
   * Rücksprungziel nach dem gehosteten Login (Muster B + PKCE).
   * Die Startseite ist ein öffentlicher Client: sie schickt eine
   * `code_challenge` mit und tauscht den Code auf `/auth/callback` selbst gegen
   * ein Token (`POST /api/v1/token`, ohne API-Key). Cookies der account-app
   * werden dafür nicht benötigt.
   */
  const callbackUrl = `${siteUrl}/auth/callback`;

  const langs = read("LANGS")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");

  return {
    env: envName,
    isStaging,
    siteUrl,
    accountBaseUrl: accountOrigin,
    appBaseUrl: appOrigin,
    callbackUrl,
    appTagsUrl: `${appOrigin}/tags`,
    scanBaseUrl,
    exampleTagId,
    exampleTagUrl: exampleTagId === "" ? "" : `${scanBaseUrl}${exampleTagId}`,
    noindex: read("NOINDEX") === "true" || isStaging,
    langs: langs.length === 0 ? ["de"] : langs,
    buildDate: new Date().toISOString().slice(0, 10),
    operator: {
      name: read("OPERATOR_NAME"),
      address: read("OPERATOR_ADDRESS"),
      email: read("OPERATOR_EMAIL"),
      phone: read("OPERATOR_PHONE"),
      vatId: read("OPERATOR_VAT_ID"),
    },
  };
}

/**
 * Login- und Registrierungsziel in der account-app.
 * `state` wird im Browser ergänzt (siehe `src/client/site.ts`), damit ohne
 * JavaScript zumindest `redirect_uri` und die Sprache gesetzt bleiben.
 */
export function authUrl(site: Site, mode: "login" | "register"): string {
  const path = mode === "register" ? "/register" : "/login";
  const params = new URLSearchParams({
    region: "eu",
    lang: "de",
    redirect_uri: site.callbackUrl,
  });

  return `${site.accountBaseUrl}${path}?${params.toString()}`;
}
