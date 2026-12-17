/**
 * Scanlist-Speicher des Geräts (Spezifikation 1.2, §3.6).
 *
 * Ablage in **IndexedDB `myqr24.tags`** (ein Eintrag je `tagId`). Gespeichert
 * werden ausschließlich Metadaten – keine Inhalte, keine Tokens, keine PINs.
 * Tokens liegen in `HttpOnly`-Cookies; die Scanlist ist **keine** Berechtigung.
 *
 * Ohne IndexedDB (Server-Rendering, Node-Tests, gesperrter Speicher) arbeitet
 * der Store rein im Speicher; die Oberfläche funktioniert dann für die Sitzung.
 */

import { SCAN_ORIGIN, resolveScanOrigin, scanTagUrl, type ScanOriginSignals } from "../../config/scanOrigin";
import { SCANS_STORE, openScanDatabase } from "./scanDb";

export type ScanMode = "pin" | "public";
export type ScanSort = "date" | "scanned";
export type ScanGrouping = "none" | "feature";

/** Position eines Scans; ausschließlich lokal (Spezifikation 1.9, §3.9). */
export interface ScanLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  /** Zeitpunkt der Erfassung (ISO). */
  capturedAt: string;
}

export interface ScanEntry {
  /** Gescannter TAG; Schlüssel des Eintrags. */
  tagId: string;
  /** Kanonischer Scan-Link (`https://s.myqr24.com/t/<tagId>`), erneut aufrufbar. */
  scanUrl?: string;
  displayName?: string;
  presentation?: string;
  /** Feature-Gruppierung; Reihenfolge siehe `FEATURE_ORDER`. */
  enabledFeatures: string[];
  art?: string;
  /**
   * Zugangsart; fehlt, solange der TAG nur gescannt und noch nicht geöffnet
   * wurde (z. B. Kamera-Scanner). Die Scanlist zeigt dann „unbekannt".
   */
  mode?: ScanMode;
  /** Zeitpunkt der Aufnahme in die Scanlist (ISO); wird nie überschrieben. */
  addedAt: string;
  /** Zeitpunkt des Scans (ISO). */
  scannedAt: string;
  /** Letzter Aufruf der Ansicht (ISO). */
  lastOpenedAt: string;
  /** Ende der Access-Session (ISO, Anzeige – keine Entscheidung). */
  sessionExpiresAt?: string;
  /** `true`, wenn das Gerät eine Scan-Quittung für den PIN-Reentry besitzt. */
  scanStored: boolean;
  /** Nur lokal gespeicherte Position (Opt-in, §3.9); nie serverseitig. */
  location?: ScanLocation;
}

export const FEATURE_ORDER = ["vault", "lost-found", "guestbook", "check-in"] as const;
const FEATURE_LABELS: Record<string, string> = {
  vault: "Vault",
  "lost-found": "Lost & Found",
  guestbook: "Gästebuch",
  "check-in": "Check-in",
};

type Listener = () => void;

const listeners = new Set<Listener>();
let entries: ScanEntry[] = [];
let loaded = false;

function isEntry(value: unknown): value is ScanEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Partial<ScanEntry>;
  return typeof entry.tagId === "string"
    && /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/.test(entry.tagId)
    && (entry.mode === undefined || entry.mode === "pin" || entry.mode === "public")
    && typeof entry.scannedAt === "string"
    && typeof entry.lastOpenedAt === "string";
}

/**
 * Nur ein kanonischer Scan-Link wird gespeichert: `https://<scan>/t/<tagId>`
 * (lokal auch `http://` auf Loopback). Erlaubt sind ausschließlich die
 * konfigurierten Scan-Origins (Production, Staging, aktuelle Ableitung) – ein
 * manipulierter Eintrag kann damit keinen fremden Link öffnen.
 */
function safeScanUrl(tagId: string, value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value.trim());
    const loopback = url.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
    if (url.protocol !== "https:" && !loopback) return undefined;
    if (url.pathname.replace(/\/+$/, "") !== `/t/${tagId}`) return undefined;
    if (!loopback && !allowedScanOrigins().has(url.origin)) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/** Konfigurierte Scan-Origins (Production, Staging, aktuelle Umgebung). */
function allowedScanOrigins(signals?: ScanOriginSignals): Set<string> {
  const origins = new Set<string>([SCAN_ORIGIN.production, SCAN_ORIGIN.staging]);
  try {
    origins.add(resolveScanOrigin(signals ?? currentSignals()));
  } catch {
    /* ohne Signale bleibt die feste Liste */
  }
  return origins;
}

function currentSignals(): ScanOriginSignals {
  if (typeof window === "undefined") return { hostname: "" };
  return { hostname: window.location.hostname, protocol: window.location.protocol };
}

/** Kanonischer Scan-Link der aktuellen Umgebung; ohne gültige ID kein Link. */
function defaultScanUrl(tagId: string): string | undefined {
  try {
    return scanTagUrl(tagId);
  } catch {
    return undefined;
  }
}

/** Prüft eine gespeicherte Position; kaputte Werte werden verworfen. */
export function normalizeScanLocation(value: unknown): ScanLocation | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const location = value as Partial<ScanLocation>;
  if (typeof location.latitude !== "number" || !Number.isFinite(location.latitude)) return undefined;
  if (typeof location.longitude !== "number" || !Number.isFinite(location.longitude)) return undefined;
  if (Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180) return undefined;
  if (typeof location.capturedAt !== "string") return undefined;
  const accuracy = typeof location.accuracyMeters === "number" && Number.isFinite(location.accuracyMeters)
    ? { accuracyMeters: location.accuracyMeters }
    : {};
  return {
    latitude: location.latitude,
    longitude: location.longitude,
    capturedAt: location.capturedAt,
    ...accuracy,
  };
}

function normalize(value: unknown): ScanEntry | null {
  if (!isEntry(value)) return null;
  const scanUrl = safeScanUrl(value.tagId, value.scanUrl) ?? defaultScanUrl(value.tagId);
  const location = normalizeScanLocation(value.location);
  return {
    tagId: value.tagId,
    ...(scanUrl ? { scanUrl } : {}),
    ...(typeof value.displayName === "string" ? { displayName: value.displayName } : {}),
    ...(typeof value.presentation === "string" ? { presentation: value.presentation } : {}),
    enabledFeatures: Array.isArray(value.enabledFeatures)
      ? value.enabledFeatures.filter((feature): feature is string => typeof feature === "string")
      : [],
    ...(typeof value.art === "string" ? { art: value.art } : {}),
    ...(value.mode === "pin" || value.mode === "public" ? { mode: value.mode } : {}),
    ...(location ? { location } : {}),
    // Altbestand ohne addedAt: der erste Scan war die Aufnahme in die Liste.
    addedAt: typeof value.addedAt === "string" && value.addedAt ? value.addedAt : value.scannedAt,
    scannedAt: value.scannedAt,
    lastOpenedAt: value.lastOpenedAt,
    ...(typeof value.sessionExpiresAt === "string" ? { sessionExpiresAt: value.sessionExpiresAt } : {}),
    scanStored: value.scanStored === true,
  };
}

function emit(): void {
  for (const listener of listeners) listener();
}

function openDatabase(): Promise<IDBDatabase | null> {
  return openScanDatabase();
}

async function readPersisted(): Promise<ScanEntry[]> {
  const database = await openDatabase();
  if (!database) return entries;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(SCANS_STORE, "readonly");
      const request = transaction.objectStore(SCANS_STORE).getAll();
      request.onsuccess = () => {
        const result = Array.isArray(request.result) ? request.result.map(normalize).filter((row): row is ScanEntry => row !== null) : [];
        resolve(result);
      };
      request.onerror = () => resolve(entries);
      transaction.oncomplete = () => database.close();
    } catch {
      database.close();
      resolve(entries);
    }
  });
}

async function writePersisted(entry: ScanEntry | null, tagId?: string): Promise<void> {
  const database = await openDatabase();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = database.transaction(SCANS_STORE, "readwrite");
      const store = transaction.objectStore(SCANS_STORE);
      if (entry) store.put(entry);
      else if (tagId) store.delete(tagId);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

/** Lädt die Einträge einmalig (IndexedDB) und benachrichtigt die Oberfläche. */
export async function loadScans(): Promise<ScanEntry[]> {
  if (loaded) return entries;
  const persisted = await readPersisted();
  entries = sortScans(persisted, "date");
  loaded = true;
  emit();
  return entries;
}

/** Stabile Referenz für `useSyncExternalStore`. */
export function scanSnapshot(): ScanEntry[] {
  return entries;
}

export function subscribeScans(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getScan(tagId: string): Promise<ScanEntry | undefined> {
  await loadScans();
  return entries.find((entry) => entry.tagId === tagId);
}

/** Legt einen Eintrag an oder ersetzt ihn (ein Eintrag je `tagId`). */
export async function upsertScan(entry: ScanEntry): Promise<ScanEntry> {
  await loadScans();
  const normalized = normalize(entry);
  if (!normalized) throw new Error("Der Scan-Eintrag ist unvollständig.");
  entries = sortScans([...entries.filter((row) => row.tagId !== normalized.tagId), normalized], "date");
  await writePersisted(normalized);
  emit();
  return normalized;
}

/** Aktualisiert einen bestehenden Eintrag; `lastOpenedAt` ist standardmäßig „jetzt". */
export async function touchScan(
  tagId: string,
  patch: Partial<Omit<ScanEntry, "tagId">> = {},
): Promise<ScanEntry | undefined> {
  await loadScans();
  const existing = entries.find((entry) => entry.tagId === tagId);
  if (!existing) return undefined;
  const next: ScanEntry = {
    ...existing,
    ...patch,
    tagId,
    lastOpenedAt: patch.lastOpenedAt ?? new Date().toISOString(),
  };
  entries = sortScans([...entries.filter((entry) => entry.tagId !== tagId), next], "date");
  await writePersisted(next);
  emit();
  return next;
}

export async function removeScan(tagId: string): Promise<void> {
  await loadScans();
  entries = entries.filter((entry) => entry.tagId !== tagId);
  await writePersisted(null, tagId);
  emit();
}

/** „Gerät vergessen": löscht die Scanlist restlos. */
export async function clearScans(): Promise<void> {
  entries = [];
  loaded = true;
  const database = await openDatabase();
  if (database) {
    await new Promise<void>((resolve) => {
      try {
        const transaction = database.transaction(SCANS_STORE, "readwrite");
        transaction.objectStore(SCANS_STORE).clear();
        transaction.oncomplete = () => {
          database.close();
          resolve();
        };
        transaction.onerror = () => {
          database.close();
          resolve();
        };
      } catch {
        database.close();
        resolve();
      }
    });
  }
  emit();
}

/**
 * Öffenbar? Entweder eine gültige Access-Session **oder** ein PIN-TAG mit
 * Scan-Quittung (dann führt der Weg über die PIN-Eingabe, ohne neuen Scan).
 */
export function isOpenable(entry: ScanEntry, now = Date.now()): boolean {
  const expiresAt = entry.sessionExpiresAt ? Date.parse(entry.sessionExpiresAt) : NaN;
  if (Number.isFinite(expiresAt) && expiresAt > now) return true;
  return entry.mode === "pin" && entry.scanStored;
}

export function sortScans(list: ScanEntry[], sort: ScanSort): ScanEntry[] {
  return list.slice().sort((left, right) => {
    const primary = sort === "scanned"
      ? right.scannedAt.localeCompare(left.scannedAt)
      : right.lastOpenedAt.localeCompare(left.lastOpenedAt);
    if (primary !== 0) return primary;
    return right.scannedAt.localeCompare(left.scannedAt) || left.tagId.localeCompare(right.tagId);
  });
}

export interface ScanGroup {
  key: string;
  label: string;
  entries: ScanEntry[];
}

/**
 * Gruppen nach Features in fester Reihenfolge; ein TAG mit mehreren Features
 * erscheint in der Gruppe seines **ersten** Features (Spezifikation §3.6).
 */
export function groupScans(list: ScanEntry[]): ScanGroup[] {
  const groups = new Map<string, ScanEntry[]>();
  for (const entry of list) {
    const feature = FEATURE_ORDER.find((value) => entry.enabledFeatures.includes(value)) ?? "other";
    groups.set(feature, [...(groups.get(feature) ?? []), entry]);
  }
  return [...FEATURE_ORDER, "other"]
    .filter((key) => groups.has(key))
    .map((key) => ({
      key,
      label: key === "other" ? "Ohne Feature" : FEATURE_LABELS[key] ?? key,
      entries: groups.get(key) ?? [],
    }));
}

/** Nur für Tests: In-Memory-Zustand vollständig zurücksetzen. */
export function resetScanStoreForTests(): void {
  listeners.clear();
  entries = [];
  loaded = false;
}
