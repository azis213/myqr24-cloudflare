import type { AccountScan } from "../../api/tagScans";
import type { ScanEntry, ScanMode } from "../tagAccess/scanStore";
import { scanOpenTarget, type ScanOpenTarget } from "../tagAccess/scanOpen";

/**
 * Zusammenführung von Account und Geräte-Cache (Spezifikation 1.6, §3.7).
 *
 * Regeln:
 * - Der **Account ist führend**: `addedAt` und `scanUrl` kommen von dort.
 * - `scannedAt`/`lastOpenedAt` und die Anzeige-Details stammen **nur** aus dem
 *   Cache – fehlt der Eintrag, bleiben die Zeiten leer (kein Rückschluss).
 * - Join-Schlüssel ist die TAG-ID; eine andere Scan-Origin desselben TAGs
 *   erzeugt deshalb keine zweite Zeile.
 * - Ohne Account-Eintrag bleibt ein Cache-Eintrag sichtbar („Nur im Cache").
 */
export type ScanScope = "all" | "account" | "cache";
export type ScanRowSort = "added" | "scanned" | "opened";

export interface ScanRow {
  tagId: string;
  scanUrl: string;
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
}

export function mergeScanRows(account: AccountScan[], cache: ScanEntry[]): ScanRow[] {
  const byTagId = new Map(cache.map((entry) => [entry.tagId, entry]));
  const rows: ScanRow[] = [];
  const used = new Set<string>();

  for (const item of account) {
    used.add(item.tagId);
    const entry = byTagId.get(item.tagId);
    if (!entry) {
      rows.push({
        tagId: item.tagId,
        scanUrl: item.scanUrl,
        addedAt: item.addedAt,
        enabledFeatures: [],
        scanStored: false,
        inAccount: true,
        inCache: false,
      });
      continue;
    }
    rows.push({
      tagId: item.tagId,
      scanUrl: item.scanUrl || entry.scanUrl || "",
      addedAt: item.addedAt,
      scannedAt: entry.scannedAt,
      lastOpenedAt: entry.lastOpenedAt,
      ...(entry.displayName ? { displayName: entry.displayName } : {}),
      mode: entry.mode,
      enabledFeatures: entry.enabledFeatures,
      ...(entry.sessionExpiresAt ? { sessionExpiresAt: entry.sessionExpiresAt } : {}),
      scanStored: entry.scanStored,
      inAccount: true,
      inCache: true,
    });
  }

  for (const entry of cache) {
    if (used.has(entry.tagId)) continue;
    rows.push({
      tagId: entry.tagId,
      scanUrl: entry.scanUrl ?? "",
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

  return rows;
}

const SORT_VALUE: Record<ScanRowSort, (row: ScanRow) => string | undefined> = {
  added: (row) => row.addedAt,
  scanned: (row) => row.scannedAt,
  opened: (row) => row.lastOpenedAt,
};

/** Absteigend; fehlende Werte (Account ohne Cache) stehen am Ende. */
export function sortScanRows(rows: ScanRow[], sort: ScanRowSort): ScanRow[] {
  const value = SORT_VALUE[sort];
  return rows.slice().sort((left, right) => {
    const a = value(left);
    const b = value(right);
    if (a && b && a !== b) return b.localeCompare(a);
    if (a && !b) return -1;
    if (!a && b) return 1;
    if (left.addedAt !== right.addedAt) return right.addedAt.localeCompare(left.addedAt);
    return left.tagId.localeCompare(right.tagId);
  });
}

/** „cache" meint: auf diesem Gerät, aber **nicht** im Konto. */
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
 * Öffnen wie in der Scanlist – mit einer Einschränkung: Ohne Cache-Eintrag
 * gibt es weder Session noch Quittung, also bleibt nur der Scan-Link.
 */
export function scanRowOpenTarget(row: ScanRow, now = Date.now()): ScanOpenTarget {
  if (!row.inCache) {
    return row.scanUrl ? { kind: "scan", url: row.scanUrl } : { kind: "unavailable" };
  }
  return scanOpenTarget(
    {
      tagId: row.tagId,
      ...(row.scanUrl ? { scanUrl: row.scanUrl } : {}),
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
