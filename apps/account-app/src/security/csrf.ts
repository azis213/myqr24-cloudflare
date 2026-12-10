/**
 * Herkunfts- und CSRF-Prüfung (Spezifikation 8.3).
 *
 * CSRF ist nur dort möglich, wo der Browser Credentials automatisch mitsendet.
 * Deshalb: Transport-Policy → Origin/Referer → Double-Submit.
 */
import type { AccountConfig } from "../config";
import { fail, readCookie, timingSafeEqual } from "../http";
import { isOriginlessRequest, isTransportAllowed } from "./client-transport";

export type GuardResult = { ok: true } | { ok: false; response: Response };

function requestOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");

  if (origin) {
    return origin;
  }

  const referer = request.headers.get("referer");

  if (!referer) {
    return null;
  }

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * Prüft eine zustandsändernde Anfrage der Public-/Session-Klasse.
 * `submittedCsrf` ist `X-CSRF-Token` (JSON) oder das Formularfeld `_csrf`.
 */
export function guardWriteRequest(
  request: Request,
  config: AccountConfig,
  submittedCsrf: string | null,
): GuardResult {
  if (!isTransportAllowed(request, config.clientTransportPolicy)) {
    return {
      ok: false,
      response: fail(
        403,
        "client_transport_forbidden",
        "Dieser Client-Typ ist auf dieser Umgebung nicht zugelassen.",
      ),
    };
  }

  const candidate = requestOrigin(request);

  if (candidate !== null) {
    const ownOrigin = new URL(request.url).origin;
    const allowed = candidate === ownOrigin || config.corsAllowedOrigins.includes(candidate);

    if (!allowed) {
      return {
        ok: false,
        response: fail(403, "origin_forbidden", "Herkunft nicht zugelassen."),
      };
    }
  } else if (!isOriginlessRequest(request)) {
    /* `Sec-Fetch-Site` vorhanden, aber kein auswertbarer Origin/Referer. */
    return {
      ok: false,
      response: fail(403, "origin_forbidden", "Herkunft nicht zugelassen."),
    };
  }

  const cookie = readCookie(request, config.csrfCookieName);

  if (!cookie || !submittedCsrf || !timingSafeEqual(cookie, submittedCsrf)) {
    return {
      ok: false,
      response: fail(403, "csrf_invalid", "Sicherheits-Token fehlt oder ist ungültig."),
    };
  }

  return { ok: true };
}
