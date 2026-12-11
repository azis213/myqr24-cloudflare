/**
 * Konfigurationsauflösung (Spezifikation Kapitel 2.2).
 *
 * Jeder Wert wird pro Request gelesen, validiert und normalisiert. Eine
 * ungültige Konfiguration ergibt `config_invalid` (503) – nie einen stillen
 * Fallback auf unsichere Defaults. Die Ursache steht nur im Log.
 */
import type { AccountEnv } from "./env";
import { parseRegionList, type RegionCode } from "./regions";

export type ClientTransportPolicy = "browser-only" | "browser-and-native";
export type MailDelivery = "smtp" | "log";
export type CookieSameSite = "Lax" | "None";

export interface AccountConfig {
  apiBasePath: string;
  regionsEnabled: RegionCode[];
  workerRegion: RegionCode;
  publicBaseUrl: string;
  sessionTtlSeconds: number;
  verifyTokenTtlSeconds: number;
  loginMaxFailedAttempts: number;
  loginLockSeconds: number;
  throttleWindowSeconds: number;
  throttleMax: number;
  passwordMinLength: number;
  corsAllowedOrigins: string[];
  sessionCookieName: string;
  sessionCookieSecure: boolean;
  sessionCookieSameSite: CookieSameSite;
  csrfCookieName: string;
  mailDelivery: MailDelivery;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  mailFrom: string;
  mailFromName: string;
  siteName: string;
  appRedirectUris: string[];
  authCodeTtlSeconds: number;
  clientTransportPolicy: ClientTransportPolicy;
  /**
   * Zugangslimit für geschlossene Testphasen (`HOME_APP_USER_COUNT`).
   * `0` = unbegrenzt. Gilt je Region-Datenbank und zählt verschiedene Konten,
   * die sich mindestens einmal erfolgreich angemeldet haben.
   */
  homeAppUserCount: number;
}

export type ConfigResult =
  | { ok: true; config: AccountConfig }
  | { ok: false; reason: string };

export const DEFAULT_API_BASE_PATH = "/api/v1";

/**
 * Normalisiert `API_BASE_PATH`: führender `/` wird ergänzt, abschließende `/`
 * entfernt. Erlaubt sind nur `A-Z a-z 0-9 . _ ~ - /`; verboten sind `?`, `#`,
 * `..`, Leerraum und Steuerzeichen. `null` = ungültig.
 */
export function normalizeApiBasePath(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  let value = raw.trim();

  if (value === "") {
    return null;
  }

  if (!value.startsWith("/")) {
    value = `/${value}`;
  }

  value = value.replace(/\/+$/, "");

  if (value === "" || value.length > 64) {
    return null;
  }

  if (!/^\/[A-Za-z0-9._~\-/]+$/.test(value)) {
    return null;
  }

  if (value.includes("..") || value.includes("//")) {
    return null;
  }

  return value;
}

function readString(value: string | undefined): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function readInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  if (!/^\d+$/.test(value.trim())) {
    return null;
  }

  const parsed = Number.parseInt(value.trim(), 10);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }

  return parsed;
}

function readBoolean(value: string | undefined, fallback: boolean): boolean | null {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();

  if (normalized === "true") return true;
  if (normalized === "false") return false;

  return null;
}

function readCookieName(value: string | undefined, fallback: string): string | null {
  const candidate = value === undefined || value.trim() === "" ? fallback : value.trim();
  return /^[A-Za-z0-9_-]{3,64}$/.test(candidate) ? candidate : null;
}

function readOriginList(value: string | undefined): string[] | null {
  if (value === undefined || value.trim() === "") {
    return [];
  }

  const origins: string[] = [];

  for (const entry of value.split(",")) {
    const candidate = entry.trim();

    if (candidate === "") {
      continue;
    }

    if (candidate.includes("*")) {
      return null;
    }

    let parsed: URL;

    try {
      parsed = new URL(candidate);
    } catch {
      return null;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }

    if (!origins.includes(parsed.origin)) {
      origins.push(parsed.origin);
    }
  }

  return origins;
}

function readRedirectList(value: string | undefined): string[] | null {
  if (value === undefined || value.trim() === "") {
    return [];
  }

  const uris: string[] = [];

  for (const entry of value.split(",")) {
    const candidate = entry.trim();

    if (candidate === "") {
      continue;
    }

    /* Der Vergleich beim Login ist exakt; hier wird nur Wohlgeformtheit geprüft. */
    if (candidate.includes("*") || /\s/.test(candidate)) {
      return null;
    }

    let parsed: URL;

    try {
      parsed = new URL(candidate);
    } catch {
      return null;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }

    uris.push(candidate);
  }

  return uris;
}

function readBaseUrl(value: string | undefined, fallback: string): string | null {
  const candidate = value === undefined || value.trim() === "" ? fallback : value.trim();

  let parsed: URL;

  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

export function loadConfig(env: AccountEnv): ConfigResult {
  const apiBasePath = normalizeApiBasePath(env.API_BASE_PATH ?? DEFAULT_API_BASE_PATH);

  if (apiBasePath === null) {
    return { ok: false, reason: "API_BASE_PATH" };
  }

  const regionsEnabled = parseRegionList(env.REGIONS_ENABLED ?? "eu,world");

  if (regionsEnabled === null) {
    return { ok: false, reason: "REGIONS_ENABLED" };
  }

  const workerRegionRaw = (env.WORKER_REGION ?? "eu").trim().toLowerCase();
  const workerRegion = regionsEnabled.find((code) => code === workerRegionRaw);

  if (workerRegion === undefined) {
    return { ok: false, reason: "WORKER_REGION" };
  }

  const publicBaseUrl = readBaseUrl(env.PUBLIC_BASE_URL, "http://localhost:8787");

  if (publicBaseUrl === null) {
    return { ok: false, reason: "PUBLIC_BASE_URL" };
  }

  const sessionTtlSeconds = readInt(env.SESSION_TTL_SECONDS, 43_200, 300, 604_800);
  const verifyTokenTtlSeconds = readInt(env.VERIFY_TOKEN_TTL_SECONDS, 172_800, 900, 604_800);
  const loginMaxFailedAttempts = readInt(env.LOGIN_MAX_FAILED_ATTEMPTS, 5, 1, 100);
  const loginLockSeconds = readInt(env.LOGIN_LOCK_SECONDS, 900, 60, 86_400);
  const throttleWindowSeconds = readInt(env.REQUEST_THROTTLE_WINDOW_SECONDS, 300, 60, 86_400);
  const throttleMax = readInt(env.REQUEST_THROTTLE_MAX, 5, 1, 1000);
  const passwordMinLength = readInt(env.PASSWORD_MIN_LENGTH, 10, 8, 128);
  const authCodeTtlSeconds = readInt(env.AUTH_CODE_TTL_SECONDS, 60, 30, 300);
  const smtpPort = readInt(env.SMTP_PORT, 465, 1, 65_535);
  const homeAppUserCount = readInt(env.HOME_APP_USER_COUNT, 0, 0, 10_000);

  if (sessionTtlSeconds === null) return { ok: false, reason: "SESSION_TTL_SECONDS" };
  if (verifyTokenTtlSeconds === null) return { ok: false, reason: "VERIFY_TOKEN_TTL_SECONDS" };
  if (loginMaxFailedAttempts === null) return { ok: false, reason: "LOGIN_MAX_FAILED_ATTEMPTS" };
  if (loginLockSeconds === null) return { ok: false, reason: "LOGIN_LOCK_SECONDS" };
  if (throttleWindowSeconds === null) return { ok: false, reason: "REQUEST_THROTTLE_WINDOW_SECONDS" };
  if (throttleMax === null) return { ok: false, reason: "REQUEST_THROTTLE_MAX" };
  if (passwordMinLength === null) return { ok: false, reason: "PASSWORD_MIN_LENGTH" };
  if (authCodeTtlSeconds === null) return { ok: false, reason: "AUTH_CODE_TTL_SECONDS" };
  if (homeAppUserCount === null) return { ok: false, reason: "HOME_APP_USER_COUNT" };

  if (smtpPort === null || smtpPort === 25) {
    /* Port 25 ist auf Workers gesperrt. */
    return { ok: false, reason: "SMTP_PORT" };
  }

  const corsAllowedOrigins = readOriginList(env.CORS_ALLOWED_ORIGINS);

  if (corsAllowedOrigins === null) {
    return { ok: false, reason: "CORS_ALLOWED_ORIGINS" };
  }

  const appRedirectUris = readRedirectList(env.APP_REDIRECT_URIS);

  if (appRedirectUris === null) {
    return { ok: false, reason: "APP_REDIRECT_URIS" };
  }

  const sessionCookieName = readCookieName(env.SESSION_COOKIE_NAME, "myqr24_account_session");

  if (sessionCookieName === null) {
    return { ok: false, reason: "SESSION_COOKIE_NAME" };
  }

  const csrfCookieName = readCookieName(env.CSRF_COOKIE_NAME, "myqr24_account_csrf");

  if (csrfCookieName === null) {
    return { ok: false, reason: "CSRF_COOKIE_NAME" };
  }

  const sessionCookieSecure = readBoolean(env.SESSION_COOKIE_SECURE, true);

  if (sessionCookieSecure === null) {
    return { ok: false, reason: "SESSION_COOKIE_SECURE" };
  }

  const sameSiteRaw = (env.SESSION_COOKIE_SAME_SITE ?? "Lax").trim().toLowerCase();
  const sessionCookieSameSite: CookieSameSite | null =
    sameSiteRaw === "lax" ? "Lax" : sameSiteRaw === "none" ? "None" : null;

  if (sessionCookieSameSite === null) {
    return { ok: false, reason: "SESSION_COOKIE_SAME_SITE" };
  }

  if (sessionCookieSameSite === "None" && !sessionCookieSecure) {
    return { ok: false, reason: "SESSION_COOKIE_SAME_SITE_SECURE" };
  }

  const mailDeliveryRaw = (env.MAIL_DELIVERY ?? "smtp").trim().toLowerCase();

  if (mailDeliveryRaw !== "smtp" && mailDeliveryRaw !== "log") {
    return { ok: false, reason: "MAIL_DELIVERY" };
  }

  const smtpSecure = readBoolean(env.SMTP_SECURE, true);

  if (smtpSecure === null) {
    return { ok: false, reason: "SMTP_SECURE" };
  }

  const policyRaw = (env.CLIENT_TRANSPORT_POLICY ?? "browser-only").trim().toLowerCase();
  const clientTransportPolicy: ClientTransportPolicy | null =
    policyRaw === "browser-only"
      ? "browser-only"
      : policyRaw === "browser-and-native"
        ? "browser-and-native"
        : null;

  if (clientTransportPolicy === null) {
    return { ok: false, reason: "CLIENT_TRANSPORT_POLICY" };
  }

  return {
    ok: true,
    config: {
      apiBasePath,
      regionsEnabled,
      workerRegion,
      publicBaseUrl,
      sessionTtlSeconds,
      verifyTokenTtlSeconds,
      loginMaxFailedAttempts,
      loginLockSeconds,
      throttleWindowSeconds,
      throttleMax,
      passwordMinLength,
      corsAllowedOrigins,
      sessionCookieName,
      sessionCookieSecure,
      sessionCookieSameSite,
      csrfCookieName,
      mailDelivery: mailDeliveryRaw,
      smtpHost: readString(env.SMTP_HOST) ?? "web218.dogado.net",
      smtpPort,
      smtpSecure,
      smtpUser: readString(env.SMTP_USER) ?? "no-reply@myqr24.com",
      mailFrom: readString(env.MAIL_FROM) ?? "no-reply@myqr24.com",
      mailFromName: readString(env.MAIL_FROM_NAME) ?? "myQR24",
      siteName: readString(env.SITE_NAME) ?? "myQR24",
      appRedirectUris,
      authCodeTtlSeconds,
      clientTransportPolicy,
      homeAppUserCount,
    },
  };
}
