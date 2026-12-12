import type { AccountSession } from "./session";

/**
 * Client der account-app: Token-Tausch, Session-Prüfung, Abmelden.
 *
 * Die TAG-App spricht für die Anmeldung direkt mit der account-app (eigene
 * Origin, ADR-004) und sonst ausschließlich mit der eigenen API. Deshalb steht
 * hier die **einzige** Stelle, die eine absolute Adresse der account-app baut.
 */

/** Basis-URL der account-app; im Betrieb über `VITE_ACCOUNT_URL` gesetzt. */
export function accountBaseUrl(): string {
  const configured = import.meta.env.VITE_ACCOUNT_URL;
  const base = typeof configured === "string" && configured.trim() !== ""
    ? configured.trim()
    : "https://account-staging.myqr24.com";
  return base.replace(/\/+$/, "");
}

/** Eigene Origin (leer, wenn kein Browser vorhanden ist – z. B. im Test). */
export function appOrigin(): string {
  if (typeof window === "undefined" || !window.location) return "";
  return window.location.origin;
}

/** Rückweg nach der Anmeldung; muss mit `APP_REDIRECT_URIS` der account-app übereinstimmen. */
export function callbackUrl(): string {
  return `${appOrigin()}/auth/callback`;
}

export interface TokenResponse {
  token?: string;
  expiresAt?: string;
  region?: string;
  user?: { id?: string; email?: string; region?: string };
}

/** Baut die App-Sitzung aus der Antwort der account-app. */
export function toAccountSession(payload: unknown): AccountSession | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = payload as TokenResponse;
  if (typeof value.token !== "string" || value.token.length === 0) return null;
  const user = value.user ?? {};
  return {
    token: value.token,
    ...(typeof user.id === "string" ? { sub: user.id } : {}),
    ...(typeof user.email === "string" ? { email: user.email } : {}),
    ...(typeof user.region === "string" ? { region: user.region } : typeof value.region === "string" ? { region: value.region } : {}),
    ...(typeof value.expiresAt === "string" ? { expiresAt: value.expiresAt } : {}),
  };
}

export class AccountApiError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
    this.name = "AccountApiError";
  }
}

async function errorCode(response: Response): Promise<string> {
  try {
    const value: unknown = await response.json();
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const error = (value as { error?: unknown }).error;
      if (error && typeof error === "object") {
        const code = (error as { code?: unknown }).code;
        if (typeof code === "string") return code;
      }
    }
  } catch {
    /* kein JSON */
  }
  return response.status === 401 ? "unauthorized" : `http_${response.status}`;
}

/** Tauscht den Einmal-Code gegen ein Session-Token (ohne API-Key). */
export async function exchangeCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<AccountSession> {
  const doFetch = input.fetchImpl ?? fetch;
  const response = await doFetch(`${accountBaseUrl()}/api/v1/token`, {
    method: "POST",
    credentials: "omit",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    }),
  });
  if (!response.ok) {
    throw new AccountApiError(await errorCode(response), "Der Anmelde-Code konnte nicht getauscht werden.", response.status);
  }
  const session = toAccountSession(await response.json());
  if (!session) throw new AccountApiError("invalid_response", "Die Anmeldung lieferte kein Token.", response.status);
  return session;
}

/** Prüft ein Token gegen `GET /api/v1/session`; `null` bei ungültiger Sitzung. */
export async function fetchAccountSession(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AccountSession | null> {
  const response = await fetchImpl(`${accountBaseUrl()}/api/v1/session`, {
    method: "GET",
    credentials: "omit",
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new AccountApiError(await errorCode(response), "Die Sitzung konnte nicht geprüft werden.", response.status);
  const payload = (await response.json()) as unknown;
  const session = toAccountSession({ token, ...(payload && typeof payload === "object" ? payload : {}) });
  return session;
}

/** Beendet die Sitzung bei der account-app (idempotent, Fehler werden geschluckt). */
export async function logoutAccount(token: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    // `POST /api/v1/logout` akzeptiert die Session auch als Bearer; ein
    // Cross-Origin-Cookie brauchen wir dafür nicht.
    await fetchImpl(`${accountBaseUrl()}/api/v1/logout`, {
      method: "POST",
      credentials: "omit",
      headers: { authorization: `Bearer ${token}` },
    });
  } catch {
    /* lokal ist abgemeldet; der Server räumt die Session beim Ablauf auf */
  }
}
