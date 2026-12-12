/**
 * Benutzer-Session der TAG-App.
 *
 * Die Sitzung ist ein Bearer-Token aus `POST /api/v1/token` (Authorization Code
 * + PKCE, ADR-004). Sie liegt in `sessionStorage` je Tab – nicht in einem
 * Cookie (das gehört der TAG-Zugangsprüfung) und nicht in `localStorage`
 * (kein Überleben des Tabs).
 *
 * Der Store ist bewusst **ohne React** und ohne DOM-Abhängigkeit: `useSession`
 * liest ihn über `useSyncExternalStore`, Tests und Server-Rendering können
 * ihn direkt setzen. Ohne `sessionStorage` (SSR, Node-Test) arbeitet er rein
 * im Speicher.
 */

export interface AccountSession {
  /** Bearer-Token der account-app. */
  token: string;
  /** `user.id` aus der account-app. */
  sub?: string;
  email?: string;
  region?: string;
  /** ISO-Zeitpunkt aus `expiresAt` der account-app. */
  expiresAt?: string;
}

const STORAGE_KEY = "myqr24.session";

type Listener = () => void;

const listeners = new Set<Listener>();

let current: AccountSession | null = null;
let loaded = false;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("sessionStorage" in window)) return null;
    return window.sessionStorage;
  } catch {
    // Privater Modus oder blockierter Speicher: die App funktioniert weiter,
    // die Sitzung gilt dann nur für den laufenden Tab im Speicher.
    return null;
  }
}

function isSession(value: unknown): value is AccountSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<AccountSession>;
  return typeof candidate.token === "string" && candidate.token.length > 0;
}

function decode(raw: string | null): AccountSession | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

function read(): AccountSession | null {
  if (loaded) return current;
  loaded = true;
  const store = storage();
  const raw = store?.getItem(STORAGE_KEY) ?? null;
  current = decode(raw);
  if (raw !== null && current === null) {
    // Kaputter Eintrag (Formatwechsel, abgebrochener Schreibvorgang).
    try {
      store?.removeItem(STORAGE_KEY);
    } catch {
      /* nichts zu tun */
    }
  }
  return current;
}

/** Gespeicherte Sitzung, auch wenn sie abgelaufen ist. */
export function getSession(): AccountSession | null {
  return read();
}

/** Sitzung setzen oder löschen; benachrichtigt alle Abonnenten. */
export function setSession(next: AccountSession | null): void {
  loaded = true;
  current = isSession(next) ? next : null;
  const store = storage();
  try {
    if (current) store?.setItem(STORAGE_KEY, JSON.stringify(current));
    else store?.removeItem(STORAGE_KEY);
  } catch {
    /* Speicher voll oder gesperrt: Sitzung gilt nur im Speicher */
  }
  emit();
}

export function clearSession(): void {
  setSession(null);
}

/** Abonnement für `useSyncExternalStore`. */
export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Snapshot für `useSyncExternalStore` (stabile Referenz je Zustand). */
export function sessionSnapshot(): AccountSession | null {
  return read();
}

/**
 * Abgelaufen? Ein fehlendes `expiresAt` gilt als gültig: die account-app
 * prüft bei jedem Aufruf selbst und antwortet `401 unauthorized`.
 */
export function isExpired(session: AccountSession | null, now = Date.now()): boolean {
  if (!session?.expiresAt) return false;
  const parsed = Date.parse(session.expiresAt);
  return Number.isFinite(parsed) && parsed <= now;
}

/** Sitzung nur zurückgeben, wenn sie nicht abgelaufen ist. */
export function getValidSession(now = Date.now()): AccountSession | null {
  const session = read();
  return session && !isExpired(session, now) ? session : null;
}

/** Token für `Authorization: Bearer …` oder `null`. */
export function sessionToken(now = Date.now()): string | null {
  return getValidSession(now)?.token ?? null;
}

/** Nur für Tests: Store vollständig zurücksetzen (auch das `loaded`-Flag). */
export function resetSessionStoreForTests(): void {
  listeners.clear();
  current = null;
  loaded = false;
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    /* nichts zu tun */
  }
}
