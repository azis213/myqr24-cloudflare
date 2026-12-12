import { bearerToken } from "./admin/http";

/**
 * Prüfung der Benutzer-Session gegen die account-app (Umsetzungsplan E-03).
 *
 * Der TAG-API-Worker vertraut keinem Token, das er nicht selbst geprüft hat.
 * Er fragt `GET {ACCOUNT_API}/api/v1/session` mit dem Bearer-Token und merkt
 * sich das Ergebnis **60 Sekunden**. So kostet eine Liste nicht pro Zeile eine
 * Netzwerkrunde, und ein Widerruf greift trotzdem schnell.
 *
 * Fehlkonfiguration und Serverfehler führen zu `null` (fail closed): ohne
 * bestätigte Sitzung gibt es keine Verwaltungsantwort.
 */

export interface AccountIdentity {
  /** `user.id` der account-app; Grundlage der Besitzprüfung. */
  sub: string;
  email?: string;
  region?: string;
  expiresAt?: string;
}

export interface AccountSessionEnv {
  /** Basis-URL der account-app, z. B. `https://account-staging.myqr24.com`. */
  ACCOUNT_API?: string;
}

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  identity: AccountIdentity | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

/** Nur für Tests und nach Konfigurationswechsel. */
export function clearAccountSessionCache(): void {
  cache.clear();
}

async function cacheKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function parseIdentity(payload: unknown): AccountIdentity | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = payload as {
    user?: { id?: unknown; email?: unknown; region?: unknown };
    region?: unknown;
    expiresAt?: unknown;
  };
  const id = value.user?.id;
  const sub = typeof id === "string" ? id : typeof id === "number" ? String(id) : undefined;
  if (!sub) return null;
  const region =
    typeof value.user?.region === "string"
      ? value.user.region
      : typeof value.region === "string"
        ? value.region
        : undefined;
  return {
    sub,
    ...(typeof value.user?.email === "string" ? { email: value.user.email } : {}),
    ...(region ? { region } : {}),
    ...(typeof value.expiresAt === "string" ? { expiresAt: value.expiresAt } : {}),
  };
}

/**
 * Löst die Benutzer-Session eines Requests auf.
 *
 * `null` bedeutet immer „keine gültige Sitzung" – ohne Unterschied zwischen
 * fehlendem Token, abgelaufener Sitzung und Fehlkonfiguration (keine
 * Informationspreisgabe nach außen).
 */
export async function resolveAccountSession(
  request: Request,
  env: AccountSessionEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<AccountIdentity | null> {
  const token = bearerToken(request);
  if (!token) return null;

  const base = env.ACCOUNT_API?.replace(/\/+$/, "");
  if (!base) return null;

  const key = await cacheKey(token);
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return cached.identity;

  let identity: AccountIdentity | null = null;
  let cacheable = false;
  try {
    const response = await fetchImpl(`${base}/api/v1/session`, {
      method: "GET",
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (response.status === 200) {
      identity = parseIdentity(await response.json());
      cacheable = identity !== null;
    } else if (response.status === 401 || response.status === 403) {
      // Ungültige Sitzung: kurz merken, damit ein manipulierter Client die
      // account-app nicht mit Wiederholungen flutet.
      cacheable = true;
    }
  } catch {
    // Netzwerkfehler: nicht cachen, beim nächsten Aufruf erneut versuchen.
    return null;
  }

  if (cacheable) {
    cache.set(key, { identity, expiresAt: now + CACHE_TTL_MS });
  }
  return identity;
}
