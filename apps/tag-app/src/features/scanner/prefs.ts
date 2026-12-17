import type { ScanLocation } from "../tagAccess/scanStore";

/**
 * Geräte-Optionen des Scanners (Spezifikation 1.9, §3.9).
 *
 * Beide Opt-ins sind standardmäßig **aus** und liegen nur in `localStorage`.
 * Es sind Komfort-Einstellungen, keine Kontodaten – sie gelten je Gerät/Browser.
 */
export interface ScannerPrefs {
  /** Scan automatisch in die Konto-Sammlung übernehmen (nur angemeldet). */
  autoAddToAccount: boolean;
  /** Position beim Scannen lokal mitspeichern (nie serverseitig). */
  rememberLocation: boolean;
}

export const SCANNER_PREFS_KEY = "myqr24.scanner.prefs.v1";

const DEFAULTS: ScannerPrefs = { autoAddToAccount: false, rememberLocation: false };

type Listener = () => void;

const listeners = new Set<Listener>();
let prefs: ScannerPrefs = DEFAULTS;
let loaded = false;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(): ScannerPrefs {
  const raw = storage()?.getItem(SCANNER_PREFS_KEY);
  if (!raw) return DEFAULTS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return DEFAULTS;
    const value = parsed as Partial<ScannerPrefs>;
    return {
      autoAddToAccount: value.autoAddToAccount === true,
      rememberLocation: value.rememberLocation === true,
    };
  } catch {
    return DEFAULTS;
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Aktueller Stand; liest beim ersten Aufruf aus `localStorage`. */
export function scannerPrefs(): ScannerPrefs {
  if (!loaded) {
    prefs = read();
    loaded = true;
  }
  return prefs;
}

export function subscribeScannerPrefs(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setScannerPref(key: keyof ScannerPrefs, value: boolean): void {
  prefs = { ...scannerPrefs(), [key]: value };
  try {
    storage()?.setItem(SCANNER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* Komfort, kein Muss */
  }
  emit();
}

/** Auto-Übernahme ist nur mit Sitzung wirksam (Schalter bleibt sonst grau). */
export function canAutoAdd(status: "authenticated" | "anonymous" | "expired"): boolean {
  return status === "authenticated";
}

/** Position nur anbieten, wenn das Gerät sie kennt. */
export function supportsGeolocation(): boolean {
  return typeof navigator !== "undefined" && "geolocation" in navigator;
}

/** Position des Geräts holen; Fehler und Ablehnung ergeben `undefined`. */
export function requestLocation(timeout = 5_000): Promise<ScanLocation | undefined> {
  if (!supportsGeolocation()) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          ...(Number.isFinite(position.coords.accuracy) ? { accuracyMeters: position.coords.accuracy } : {}),
          capturedAt: new Date().toISOString(),
        }),
        () => resolve(undefined),
        { timeout, maximumAge: 60_000, enableHighAccuracy: false },
      );
    } catch {
      resolve(undefined);
    }
  });
}

/** Nur für Tests: Zustand und Abonnenten zurücksetzen. */
export function resetScannerPrefsForTests(): void {
  listeners.clear();
  prefs = DEFAULTS;
  loaded = false;
  try {
    storage()?.removeItem(SCANNER_PREFS_KEY);
  } catch {
    /* nichts zu tun */
  }
}
