import { CAPTURES_STORE, openScanDatabase } from "../tagAccess/scanDb";
import { normalizeScanLocation, type ScanLocation } from "../tagAccess/scanStore";

/**
 * Cache für alle Scans, die **kein** myQR24-TAG sind (Spezifikation 1.9, §3.9):
 * fremde Links, reiner Text und WLAN-QR-Codes.
 *
 * Ablage in IndexedDB `myqr24.tags`, Store `captures` (Schlüssel `id`). Der
 * TAG-Store `scans` bleibt unverändert; beide teilen sich die Verbindung
 * (`scanDb.ts`). Gespeichert werden Metadaten und – bei WLAN – **kein Passwort**
 * (nur die Info, dass eines vorhanden ist). Ohne IndexedDB arbeitet der Store
 * rein im Speicher.
 */

export type CaptureKind = "link" | "text" | "wlan";

export type WlanSecurity = "WPA" | "WEP" | "nopass" | "unbekannt";

export interface WlanInfo {
  ssid: string;
  security: WlanSecurity;
  hidden: boolean;
  /** `true`, wenn der QR-Code ein Passwort enthielt (wird nicht gespeichert). */
  hasPassword: boolean;
}

export interface ScanCapture {
  id: string;
  kind: CaptureKind;
  /** Anzeigename: Hostname, SSID oder Textvorschau. */
  label: string;
  /** Nur `kind === "link"`: ausschließlich `http(s)`. */
  url?: string;
  host?: string;
  /** Rohinhalt für `link`/`text` (max. 2048 Zeichen), bei WLAN bewusst leer. */
  value?: string;
  wlan?: WlanInfo;
  addedAt: string;
  scannedAt: string;
  lastOpenedAt: string;
  location?: ScanLocation;
}

/** Weiches Limit; der älteste Eintrag (nach `lastOpenedAt`) fällt heraus. */
export const MAX_CAPTURES = 500;
const MAX_VALUE_LENGTH = 2048;

type Listener = () => void;

const listeners = new Set<Listener>();
let captures: ScanCapture[] = [];
let loaded = false;

/** Stabiler Schlüssel für Dedupe: Link = URL, Text = Wert, WLAN = SSID + Sicherheit. */
export function captureKey(capture: Pick<ScanCapture, "kind" | "url" | "value" | "wlan">): string {
  if (capture.kind === "wlan") return `wlan:${capture.wlan?.ssid ?? ""}|${capture.wlan?.security ?? ""}`;
  if (capture.kind === "link") return `link:${capture.url ?? ""}`;
  return `text:${capture.value ?? ""}`;
}

/**
 * Text für die Konto-Sammlung (max. 255 Zeichen): Link-URL, `WLAN: <ssid>`
 * oder der Rohtext. Ein WLAN-Passwort wird nie übernommen.
 */
export function captureCollectionText(capture: ScanCapture): string | null {
  const candidate = capture.kind === "link"
    ? capture.url ?? ""
    : capture.kind === "wlan"
      ? `WLAN: ${capture.wlan?.ssid ?? capture.label}`
      : capture.value ?? "";
  const value = candidate.trim();
  return value.length > 0 && value.length <= 255 ? value : null;
}

function isWlan(value: unknown): value is WlanInfo {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const wlan = value as Partial<WlanInfo>;
  return typeof wlan.ssid === "string"
    && wlan.ssid.length > 0
    && typeof wlan.hidden === "boolean"
    && typeof wlan.hasPassword === "boolean"
    && (wlan.security === "WPA" || wlan.security === "WEP" || wlan.security === "nopass" || wlan.security === "unbekannt");
}

function normalize(value: unknown): ScanCapture | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const capture = value as Partial<ScanCapture>;
  if (typeof capture.id !== "string" || capture.id.length === 0) return null;
  if (capture.kind !== "link" && capture.kind !== "text" && capture.kind !== "wlan") return null;
  if (typeof capture.label !== "string" || typeof capture.addedAt !== "string") return null;
  if (typeof capture.scannedAt !== "string" || typeof capture.lastOpenedAt !== "string") return null;
  const location = normalizeScanLocation(capture.location);
  const payload = typeof capture.value === "string" ? capture.value.slice(0, MAX_VALUE_LENGTH) : undefined;
  const url = capture.kind === "link" && typeof capture.url === "string" ? capture.url : undefined;
  return {
    id: capture.id,
    kind: capture.kind,
    label: capture.label.slice(0, 120),
    ...(url ? { url } : {}),
    ...(typeof capture.host === "string" ? { host: capture.host } : {}),
    ...(payload ? { value: payload } : {}),
    ...(isWlan(capture.wlan) ? { wlan: capture.wlan } : {}),
    addedAt: capture.addedAt,
    scannedAt: capture.scannedAt,
    lastOpenedAt: capture.lastOpenedAt,
    ...(location ? { location } : {}),
  };
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function sortCaptures(list: ScanCapture[]): ScanCapture[] {
  return list.slice().sort((left, right) => {
    const primary = right.lastOpenedAt.localeCompare(left.lastOpenedAt);
    if (primary !== 0) return primary;
    return right.scannedAt.localeCompare(left.scannedAt) || left.id.localeCompare(right.id);
  });
}

async function readPersisted(): Promise<ScanCapture[]> {
  const database = await openScanDatabase();
  if (!database) return captures;
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(CAPTURES_STORE, "readonly");
      const request = transaction.objectStore(CAPTURES_STORE).getAll();
      request.onsuccess = () => {
        const result = Array.isArray(request.result)
          ? request.result.map(normalize).filter((row): row is ScanCapture => row !== null)
          : [];
        resolve(result);
      };
      request.onerror = () => resolve(captures);
      transaction.oncomplete = () => database.close();
    } catch {
      database.close();
      resolve(captures);
    }
  });
}

async function writePersisted(capture: ScanCapture | null, id?: string): Promise<void> {
  const database = await openScanDatabase();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = database.transaction(CAPTURES_STORE, "readwrite");
      const store = transaction.objectStore(CAPTURES_STORE);
      if (capture) store.put(capture);
      else if (id) store.delete(id);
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

export async function loadCaptures(): Promise<ScanCapture[]> {
  if (loaded) return captures;
  captures = sortCaptures(await readPersisted());
  loaded = true;
  emit();
  return captures;
}

export function captureSnapshot(): ScanCapture[] {
  return captures;
}

export function subscribeCaptures(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Legt einen Scan an oder aktualisiert ihn (Dedupe über `captureKey`).
 * `addedAt`/`scannedAt` bleiben beim ersten Wert, `lastOpenedAt` ist „jetzt".
 */
export async function upsertCapture(
  input: Omit<ScanCapture, "id" | "addedAt" | "scannedAt" | "lastOpenedAt"> & { addedAt?: string },
): Promise<ScanCapture> {
  await loadCaptures();
  const now = new Date().toISOString();
  const key = captureKey(input);
  const existing = captures.find((row) => captureKey(row) === key);
  const next = normalize({
    ...input,
    id: existing?.id ?? crypto.randomUUID(),
    addedAt: existing?.addedAt ?? input.addedAt ?? now,
    scannedAt: existing?.scannedAt ?? now,
    lastOpenedAt: now,
    location: input.location ?? existing?.location,
  });
  if (!next) throw new Error("Der Scan ist unvollständig.");
  const merged = sortCaptures([...captures.filter((row) => row.id !== next.id), next]);
  captures = merged.slice(0, MAX_CAPTURES);
  const dropped = merged.slice(MAX_CAPTURES);
  await writePersisted(next);
  for (const row of dropped) await writePersisted(null, row.id);
  emit();
  return next;
}

export async function touchCapture(
  id: string,
  patch: Partial<Omit<ScanCapture, "id">>,
): Promise<ScanCapture | undefined> {
  await loadCaptures();
  const existing = captures.find((row) => row.id === id);
  if (!existing) return undefined;
  const next = normalize({ ...existing, ...patch, id });
  if (!next) return undefined;
  captures = sortCaptures([...captures.filter((row) => row.id !== id), next]);
  await writePersisted(next);
  emit();
  return next;
}

export async function removeCapture(id: string): Promise<void> {
  await loadCaptures();
  captures = captures.filter((row) => row.id !== id);
  await writePersisted(null, id);
  emit();
}

export async function clearCaptures(): Promise<void> {
  captures = [];
  loaded = true;
  const database = await openScanDatabase();
  if (database) {
    await new Promise<void>((resolve) => {
      try {
        const transaction = database.transaction(CAPTURES_STORE, "readwrite");
        transaction.objectStore(CAPTURES_STORE).clear();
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

/** Nur für Tests: In-Memory-Zustand vollständig zurücksetzen. */
export function resetCaptureStoreForTests(): void {
  listeners.clear();
  captures = [];
  loaded = false;
}
