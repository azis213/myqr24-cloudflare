/**
 * HTTP-Bausteine der TAG-Verwaltung.
 *
 * Einheitlich für alle Verwaltungsendpunkte:
 * - `cache-control: no-store` und `x-content-type-options: nosniff`
 * - Fehlerformat `{ error: { code, message, field? } }` (Spezifikation §11)
 * - neutrale `404` ohne Body, wenn ein TAG nicht dem Konto gehört
 */

export const NO_STORE = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
} as const;

export interface AdminErrorBody {
  error: {
    code: string;
    message: string;
    field?: string;
  };
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...NO_STORE, "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function fail(status: number, code: string, message: string, field?: string): Response {
  const body: AdminErrorBody = { error: { code, message, ...(field ? { field } : {}) } };
  return json(body, status);
}

/** Neutrale Antwort für „nicht vorhanden" und „gehört jemand anderem". */
export function notFound(): Response {
  return new Response("Not Found", { status: 404, headers: NO_STORE });
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token && token.length > 0 ? token : null;
}

/** Nur `application/json` wird als Body akzeptiert. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  try {
    const value: unknown = await request.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Tag-IDs der Plattform: 6, 8 oder 10 Zeichen aus `[0-9a-z]`. */
export const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;

export function isValidTagId(value: string | undefined): value is string {
  return typeof value === "string" && TAG_ID.test(value);
}
