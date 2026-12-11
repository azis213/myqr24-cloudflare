/**
 * HTTP-Hilfen an der Worker-Grenze: einheitliche Antworten, Header, Cookies,
 * konstantzeitiger Vergleich und Zufalls-/Hash-Helfer.
 */
import type { AccountConfig } from "./config";

export const NO_STORE_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
} as const;

/** Kein Inline-Skript, kein externes Asset; das CSS liegt im `<style>`-Block der Seite. */
export const HTML_CSP =
  "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/**
 * CSP für HTML-Seiten mit erlaubten Rücksprungzielen.
 *
 * Wichtig: Browser prüfen `form-action` **auch für die Weiterleitung nach einem
 * Formular-POST**. Ohne die Ziel-Origin hier blockiert der Browser den Sprung
 * zurück in die aufrufende Anwendung stumm – der Login gelingt, die Seite bleibt
 * aber stehen. Deshalb werden die konfigurierten Rücksprung-Origins ergänzt.
 */
export function htmlCsp(formActionOrigins: readonly string[] = []): string {
  const origins = new Set<string>();

  for (const entry of formActionOrigins) {
    try {
      const origin = new URL(entry).origin;

      if (origin.startsWith("https://") || origin.startsWith("http://")) {
        origins.add(origin);
      }
    } catch {
      /* Ungültige Einträge werden von der Konfiguration bereits abgewiesen. */
    }
  }

  const extra = origins.size === 0 ? "" : ` ${[...origins].join(" ")}`;

  return (
    "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
    `form-action 'self'${extra}; base-uri 'none'; frame-ancestors 'none'`
  );
}

export interface ErrorDetails {
  [key: string]: unknown;
}

/**
 * Baut die Antwort-Header. `HeadersInit` wird über `new Headers()` übernommen,
 * damit mehrere `Set-Cookie`-Werte erhalten bleiben (ein Spread über `Headers`
 * würde sie verlieren).
 */
function mergeHeaders(extra: HeadersInit = {}): Headers {
  const merged = new Headers(extra);

  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) {
    if (!merged.has(name)) {
      merged.set(name, value);
    }
  }

  return merged;
}

export function json(
  body: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return Response.json(body, { status, headers: mergeHeaders(headers) });
}

export function fail(
  status: number,
  code: string,
  message: string,
  details?: ErrorDetails,
  headers: HeadersInit = {},
): Response {
  return json({ error: { code, message, ...(details ?? {}) } }, status, headers);
}

export function html(body: string, status = 200, headers: HeadersInit = {}): Response {
  const merged = mergeHeaders(headers);

  if (!merged.has("content-type")) {
    merged.set("content-type", "text/html; charset=utf-8");
  }

  if (!merged.has("content-security-policy")) {
    merged.set("content-security-policy", HTML_CSP);
  }

  return new Response(body, { status, headers: merged });
}

export function redirect(location: string, status = 303, headers: HeadersInit = {}): Response {
  const merged = mergeHeaders(headers);
  merged.set("location", location);

  return new Response(null, { status, headers: merged });
}

export function notFound(): Response {
  return fail(404, "not_found", "Nicht gefunden.");
}

export function methodNotAllowed(allowed: string[]): Response {
  return fail(405, "method_not_allowed", "Methode nicht erlaubt.", undefined, {
    allow: allowed.join(", "),
  });
}

export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false;
  }

  let result = 0;

  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return result === 0;
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");

  if (!header) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());

  return match ? match[1].trim() : null;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");

  if (!header) {
    return null;
  }

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }

  return null;
}

export interface CookieOptions {
  maxAgeSeconds?: number;
  sameSite?: "Lax" | "None" | "Strict";
  secure?: boolean;
  httpOnly?: boolean;
  path?: string;
}

export function buildCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? "/"}`);

  if (options.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${options.maxAgeSeconds}`);
  }

  if (options.httpOnly !== false) {
    parts.push("HttpOnly");
  }

  parts.push(`SameSite=${options.sameSite ?? "Lax"}`);

  if (options.secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

export function clearCookie(name: string, config: AccountConfig): string {
  return buildCookie(name, "", {
    maxAgeSeconds: 0,
    sameSite: config.sessionCookieSameSite,
    secure: config.sessionCookieSecure,
    httpOnly: true,
  });
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  const padded = value
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return null;
  }
}

/** Kryptografisch zufälliger Token in base64url. */
export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * SHA-256 in base64url – die Form, die PKCE für `code_challenge` (S256) verlangt.
 */
export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toBase64Url(new Uint8Array(digest));
}

/** PKCE nach RFC 7636: Verifier 43…128 Zeichen, Challenge base64url(SHA-256(Verifier)). */
export const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
export const PKCE_CHALLENGE_PATTERN = /^[A-Za-z0-9\-_]{43,128}$/;

export function nowIso(now: number = Date.now()): string {
  return new Date(now).toISOString();
}

/**
 * Stabile, datensparsame Client-Kennung für Limits: Hash aus IP und UTC-Tag.
 * Die rohe IP-Adresse wird nie gespeichert.
 */
export async function clientKey(request: Request, now: number = Date.now()): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const day = new Date(now).toISOString().slice(0, 10);
  return sha256Hex(`${ip}:${day}`);
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
