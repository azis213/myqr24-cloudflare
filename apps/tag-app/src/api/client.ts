import { clearSession, sessionToken } from "../session/session";

/**
 * HTTP-Client der Verwaltung.
 *
 * Jeder Aufruf geht an die **eigene Origin** (`/api/…`) und trägt – wenn
 * vorhanden – das Bearer-Token der Benutzer-Session. Antworten sind
 * `no-store`; ein `401` beendet die lokale Sitzung, damit die Oberfläche nicht
 * mit einem toten Token weiterarbeitet.
 */

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface ErrorBody {
  error?: { code?: unknown; message?: unknown; field?: unknown };
}

async function readError(response: Response): Promise<ApiError> {
  let code = response.status === 401 ? "unauthenticated" : `http_${response.status}`;
  let message = "Die Anfrage konnte nicht abgeschlossen werden.";
  let field: string | undefined;
  try {
    const body = (await response.json()) as ErrorBody;
    const error = body?.error;
    if (error) {
      if (typeof error.code === "string") code = error.code;
      if (typeof error.message === "string") message = error.message;
      if (typeof error.field === "string") field = error.field;
    }
  } catch {
    /* kein JSON: Standardmeldung behalten */
  }
  return new ApiError(code, message, response.status, field);
}

export interface ApiRequestInit extends Omit<RequestInit, "body"> {
  body?: unknown;
}

export async function apiFetch<T>(path: string, init: ApiRequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  const token = sessionToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body !== undefined) headers.set("content-type", "application/json");

  const response = await fetchImpl(path, {
    ...init,
    headers,
    credentials: "omit",
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (!response.ok) {
    const error = await readError(response);
    if (error.status === 401) {
      // Token ungültig: lokal abmelden; die Anmeldung übernimmt `RequireSession`.
      clearSession();
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Bequemer GET-Aufruf mit Query-String. */
export function apiGet<T>(path: string, params?: Record<string, string | number | boolean | undefined>, fetchImpl: typeof fetch = fetch): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === "" || value === false) continue;
    query.set(key, String(value));
  }
  const suffix = query.toString();
  return apiFetch<T>(suffix ? `${path}?${suffix}` : path, { method: "GET" }, fetchImpl);
}
