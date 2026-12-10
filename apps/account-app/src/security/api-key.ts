/**
 * API-Key-Prüfung für Server-zu-Server-Aufrufe (Spezifikation 8.5).
 *
 * Der Key steht als Secret im Worker (`FRONTEND_API_KEY`) und darf mehrere,
 * kommaseparierte Schlüssel enthalten – Rotation ohne Ausfall. Vergleich
 * konstantzeitig; ohne konfigurierten Key ist der Endpunkt fail-closed.
 */
import { bearerToken, timingSafeEqual } from "../http";

export function parseApiKeys(secret: string): string[] {
  return secret
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

export function hasValidApiKey(request: Request, secret: string): boolean {
  const keys = parseApiKeys(secret);

  if (keys.length === 0) {
    return false;
  }

  const provided = request.headers.get("x-api-key") ?? bearerToken(request);

  if (!provided) {
    return false;
  }

  return keys.some((key) => timingSafeEqual(provided, key));
}
