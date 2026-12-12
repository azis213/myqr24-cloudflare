import { PENDING_KEY, isPendingFresh, type PendingAuthorization } from "./pkce";

/**
 * Laufender Anmeldevorgang (Verifier, `state`, Rückweg).
 *
 * Liegt in `sessionStorage`, nicht in `localStorage`: ein begonnener Login
 * gehört zu diesem Tab und soll einen neuen Tab nicht in einen fremden
 * `state` zwingen. Nach dem Tausch wird der Eintrag gelöscht.
 */

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("sessionStorage" in window)) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isPending(value: unknown): value is PendingAuthorization {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<PendingAuthorization>;
  return (
    typeof candidate.verifier === "string" &&
    candidate.verifier.length >= 43 &&
    typeof candidate.state === "string" &&
    candidate.state.length > 0 &&
    typeof candidate.returnTo === "string" &&
    typeof candidate.createdAt === "number"
  );
}

/** Frischen Vorgang lesen; abgelaufene oder kaputte Einträge werden entfernt. */
export function readPending(now = Date.now()): PendingAuthorization | null {
  const store = storage();
  const raw = store?.getItem(PENDING_KEY) ?? null;
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPending(parsed)) {
      store?.removeItem(PENDING_KEY);
      return null;
    }
    if (!isPendingFresh(parsed, now)) {
      store?.removeItem(PENDING_KEY);
      return null;
    }
    return parsed;
  } catch {
    store?.removeItem(PENDING_KEY);
    return null;
  }
}

export function writePending(pending: PendingAuthorization): void {
  try {
    storage()?.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Ohne Speicher ist kein Rückweg möglich; die Auth-Seite zeigt dann einen
    // Fehler statt stillschweigend zu scheitern.
  }
}

export function clearPending(): void {
  try {
    storage()?.removeItem(PENDING_KEY);
  } catch {
    /* nichts zu tun */
  }
}
