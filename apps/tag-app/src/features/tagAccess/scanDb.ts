/**
 * Gemeinsame IndexedDB der TAG-App (Spezifikation 1.9, §3.6/§3.9).
 *
 * Ein Datenbankname, zwei Stores:
 * - `scans` (v1): myQR24-TAGs, Schlüssel `tagId`
 * - `captures` (v2): alle übrigen Scans (Link/Text/WLAN), Schlüssel `id`
 *
 * Beide Stores teilen sich die Verbindung, weil zwei Module mit
 * unterschiedlichen Versionen dieselbe Datenbank öffnen sonst in einen
 * `VersionError` laufen. Ohne IndexedDB (Tests, gesperrter Speicher) liefert
 * `openScanDatabase()` `null`; die Stores arbeiten dann rein im Speicher.
 */
export const SCAN_DB_NAME = "myqr24.tags";
export const SCAN_DB_VERSION = 2;
export const SCANS_STORE = "scans";
export const CAPTURES_STORE = "captures";

export function openScanDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(SCAN_DB_NAME, SCAN_DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SCANS_STORE)) {
        database.createObjectStore(SCANS_STORE, { keyPath: "tagId" });
      }
      if (!database.objectStoreNames.contains(CAPTURES_STORE)) {
        database.createObjectStore(CAPTURES_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}
