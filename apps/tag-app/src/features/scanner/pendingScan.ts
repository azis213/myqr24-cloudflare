import { MAX_SCAN_LENGTH } from "./scanPayload";

/**
 * Ein einzelner Scan, der einen Login überbrückt (Spezifikation 1.9, §3.9).
 *
 * „TAG speichern" ohne Sitzung legt den Inhalt in `sessionStorage` ab und
 * schickt den Nutzer zur Anmeldung. Nach der Rückkehr wird genau dieser eine
 * Eintrag übernommen und gelöscht. Kein Verlauf, keine Sammlung.
 */
export const PENDING_SCAN_KEY = "myqr24.scanner.pending";
export const PENDING_TTL_MS = 15 * 60 * 1000;
const MAX_PENDING_LENGTH = 255;

interface PendingScan {
  text: string;
  createdAt: number;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("sessionStorage" in window)) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readPendingScan(now = Date.now()): string | null {
  const store = storage();
  const raw = store?.getItem(PENDING_SCAN_KEY) ?? null;
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      store?.removeItem(PENDING_SCAN_KEY);
      return null;
    }
    const pending = parsed as Partial<PendingScan>;
    if (typeof pending.text !== "string" || typeof pending.createdAt !== "number") {
      store?.removeItem(PENDING_SCAN_KEY);
      return null;
    }
    if (now - pending.createdAt > PENDING_TTL_MS) {
      store?.removeItem(PENDING_SCAN_KEY);
      return null;
    }
    return pending.text;
  } catch {
    store?.removeItem(PENDING_SCAN_KEY);
    return null;
  }
}

export function writePendingScan(text: string, now = Date.now()): boolean {
  const value = text.trim();
  if (value.length === 0 || value.length > Math.min(MAX_PENDING_LENGTH, MAX_SCAN_LENGTH)) return false;
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(PENDING_SCAN_KEY, JSON.stringify({ text: value, createdAt: now }));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingScan(): void {
  try {
    storage()?.removeItem(PENDING_SCAN_KEY);
  } catch {
    /* nichts zu tun */
  }
}
