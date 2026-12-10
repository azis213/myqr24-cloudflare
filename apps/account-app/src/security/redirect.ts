/**
 * `redirect_uri`-Allowlist für Muster B (Spezifikation 6.4).
 *
 * Der Vergleich ist exakt: keine Präfix-, Suffix- oder Wildcard-Prüfung. Die
 * Liste stammt aus `APP_REDIRECT_URIS` und wird nur per Deployment gepflegt.
 */
import { randomToken } from "../http";

export function isAllowedRedirectUri(uri: string, allowlist: readonly string[]): boolean {
  if (typeof uri !== "string" || uri === "" || /\s/.test(uri)) {
    return false;
  }

  return allowlist.includes(uri);
}

/** Baut den Rücksprung mit Einmal-Code und unverändertem `state`. */
export function buildRedirectUrl(redirectUri: string, code: string, state: string | null): string {
  const target = new URL(redirectUri);
  target.searchParams.set("code", code);

  if (state !== null && state !== "") {
    target.searchParams.set("state", state);
  }

  return target.toString();
}

const STATE_PATTERN = /^[A-Za-z0-9._~-]{1,128}$/;

/** `state` ist opak; ein ungültiges Format wird verworfen statt weitergereicht. */
export function normalizeState(raw: string | null): string | null {
  if (typeof raw !== "string" || raw === "") {
    return null;
  }

  return STATE_PATTERN.test(raw) ? raw : null;
}

/** Einmal-Code für den Rücksprung (32 Byte Zufall, base64url). */
export function createRedirectCode(): string {
  return randomToken(32);
}
