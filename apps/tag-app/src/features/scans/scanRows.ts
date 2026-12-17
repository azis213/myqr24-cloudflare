import type { CollectionScan } from "../../api/collectionScans";
import { captureCollectionText, type CaptureKind, type ScanCapture } from "../scanner/captureStore";
import type { ScanEntry, ScanLocation, ScanMode } from "../tagAccess/scanStore";
import { scanOpenTarget, type ScanOpenTarget } from "../tagAccess/scanOpen";

/**
 * Zusammenführung von Sammlung und Geräte-Cache (Spezifikation 1.8, §3.7).
 *
 * Die Sammlung ist eine **Favoritenliste**: Sie kann beliebige URLs enthalten.
 * Nur Einträge mit `tagId` (Plattform-Scan-URLs) werden mit dem Cache
 * zusammengeführt; fremde Links bleiben eigenständige Zeilen mit „nur URL und
 * Zeitpunkt". `reachable === false` heißt: TAG gelöscht/deaktiviert – der
 * Eintrag bleibt in der Sammlung.
 */
export type ScanScope = "all" | "account" | "cache";
export type ScanRowSort = "added" | "scanned" | "opened";

export interface ScanRow {
  /** Stabile Zeile: `id` (Sammlung) → `tagId` (Cache) → URL. */
  key: string;
  /** Sammlungseintrag (für Entfernen). */
  id?: string;
  tagId?: string;
  url: string;
  addedAt: string;
  scannedAt?: string;
  lastOpenedAt?: string;
  displayName?: string;
  mode?: ScanMode;
  enabledFeatures: string[];
  sessionExpiresAt?: string;
  scanStored: boolean;
  inAccount: boolean;
  inCache: boolean;
  reachable?: boolean;
  /** Anzeigename aus einem Cache-Eintrag (WLAN-SSID, Textvorschau). */
  label?: string;
  /** Gesetzt, wenn die Zeile aus `captures` stammt (Link/Text/WLAN). */
  captureKind?: CaptureKind;
  /** Sammlungstext eines Captures; `null` = zu lang (Schalter gesperrt). */
  collectionText?: string | null;
  /** Nur lokal gespeicherte Position (Opt-in, §3.9). */
  location?: ScanLocation;
}

export function mergeScanRows(
  account: CollectionScan[],
  cache: ScanEntry[],
  captures: ScanCapture[] = [],
): ScanRow[] {
  const byTagId = new Map(cache.map((entry) => [entry.tagId, entry]));
  const consumed = new Set<string>();
  const rows: ScanRow[] = [];

  for (const item of account) {
    const entry = item.tagId ? byTagId.get(item.tagId) : undefined;
    if (!entry) {
      rows.push({
        key: item.id,
        id: item.id,
        ...(item.tagId ? { tagId: item.tagId } : {}),
        url: item.url,
        addedAt: item.addedAt,
        ...(item.reachable !== undefined ? { reachable: item.reachable } : {}),
        enabledFeatures: [],
        scanStored: false,
        inAccount: true,
        inCache: false,
      });
      continue;
    }
    consumed.add(entry.tagId);
    rows.push({
      key: item.id,
      id: item.id,
      tagId: entry.tagId,
      url: entry.scanUrl || item.url,
      addedAt: item.addedAt,
      scannedAt: entry.scannedAt,
      lastOpenedAt: entry.lastOpenedAt,
      ...(entry.displayName ? { displayName: entry.displayName } : {}),
      mode: entry.mode,
      enabledFeatures: entry.enabledFeatures,
      ...(entry.sessionExpiresAt ? { sessionExpiresAt: entry.sessionExpiresAt } : {}),
      scanStored: entry.scanStored,
      ...(item.reachable !== undefined ? { reachable: item.reachable } : {}),
      ...(entry.location ? { location: entry.location } : {}),
      inAccount: true,
      inCache: true,
    });
  }

  for (const entry of cache) {
    if (consumed.has(entry.tagId)) continue;
    rows.push({
      key: entry.tagId,
      tagId: entry.tagId,
      url: entry.scanUrl ?? "",
      addedAt: entry.addedAt,
      scannedAt: entry.scannedAt,
      lastOpenedAt: entry.lastOpenedAt,
      ...(entry.displayName ? { displayName: entry.displayName } : {}),
      mode: entry.mode,
      enabledFeatures: entry.enabledFeatures,
      ...(entry.sessionExpiresAt ? { sessionExpiresAt: entry.sessionExpiresAt } : {}),
      scanStored: entry.scanStored,
      inAccount: false,
      inCache: true,
    });
  }

  // Weitere Scans (Link/Text/WLAN): nur im Cache, sofern nicht schon in der
  // Sammlung – dort gewinnt der Account-Eintrag.
  const accountUrls = new Set(account.map((item) => item.url));
  for (const capture of captures) {
    const text = captureCollectionText(capture);
    if (text && accountUrls.has(text)) continue;
    rows.push({
      key: capture.id,
      id: capture.id,
      url: text ?? capture.label,
      addedAt: capture.addedAt,
      scannedAt: capture.scannedAt,
      lastOpenedAt: capture.lastOpenedAt,
      label: capture.label,
      captureKind: capture.kind,
      collectionText: text,
      enabledFeatures: [],
      scanStored: false,
      inAccount: false,
      inCache: true,
      ...(capture.location ? { location: capture.location } : {}),
    });
  }

  return rows;
}

/** Nur `http(s)` wird als Link geöffnet; alles andere bleibt Text. */
export function isLinkUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Anzeigename: Cache-Name → Capture-Label → `TAG <id>` → Hostname → Rohtext. */
export function scanRowLabel(row: ScanRow): string {
  const name = row.displayName?.trim() || row.label?.trim();
  if (name) return name;
  if (row.tagId) return `TAG ${row.tagId}`;
  try {
    return new URL(row.url).hostname.replace(/^www\./, "") || row.url;
  } catch {
    return row.url;
  }
}

const SORT_VALUE: Record<ScanRowSort, (row: ScanRow) => string | undefined> = {
  added: (row) => row.addedAt,
  scanned: (row) => row.scannedAt,
  opened: (row) => row.lastOpenedAt,
};

/** Absteigend; fehlende Werte (Sammlung ohne Cache) stehen am Ende. */
export function sortScanRows(rows: ScanRow[], sort: ScanRowSort): ScanRow[] {
  const value = SORT_VALUE[sort];
  return rows.slice().sort((left, right) => {
    const a = value(left);
    const b = value(right);
    if (a && b && a !== b) return b.localeCompare(a);
    if (a && !b) return -1;
    if (!a && b) return 1;
    if (left.addedAt !== right.addedAt) return right.addedAt.localeCompare(left.addedAt);
    return left.key.localeCompare(right.key);
  });
}

/** „cache" meint: auf diesem Gerät, aber **nicht** in der Sammlung. */
export function filterScanRows(rows: ScanRow[], scope: ScanScope): ScanRow[] {
  if (scope === "account") return rows.filter((row) => row.inAccount);
  if (scope === "cache") return rows.filter((row) => !row.inAccount);
  return rows;
}

export function parseScanScope(value: string | null): ScanScope {
  return value === "account" || value === "cache" ? value : "all";
}

export function parseScanRowSort(value: string | null): ScanRowSort {
  return value === "scanned" || value === "opened" ? value : "added";
}

/**
 * Öffnen: mit Cache-Treffer wie in der Scanlist (Session → Quittung → Link),
 * ohne Cache nur der Link – und nur, wenn er `http(s)` ist.
 */
export function scanRowOpenTarget(row: ScanRow, now = Date.now()): ScanOpenTarget {
  if (row.captureKind) {
    return row.captureKind === "link" && isLinkUrl(row.url) ? { kind: "scan", url: row.url } : { kind: "unavailable" };
  }
  if (!row.inCache) {
    return isLinkUrl(row.url) ? { kind: "scan", url: row.url } : { kind: "unavailable" };
  }
  return scanOpenTarget(
    {
      tagId: row.tagId ?? "",
      ...(row.url ? { scanUrl: row.url } : {}),
      enabledFeatures: row.enabledFeatures,
      mode: row.mode ?? "public",
      addedAt: row.addedAt,
      scannedAt: row.scannedAt ?? row.addedAt,
      lastOpenedAt: row.lastOpenedAt ?? row.addedAt,
      ...(row.sessionExpiresAt ? { sessionExpiresAt: row.sessionExpiresAt } : {}),
      scanStored: row.scanStored,
    },
    now,
  );
}
