import { useSyncExternalStore } from "react";
import { scannerPrefs, subscribeScannerPrefs, type ScannerPrefs } from "./prefs";

/** Geräte-Optionen des Scanners; reagiert auf Änderungen im Options-Panel. */
export function useScannerPrefs(): ScannerPrefs {
  return useSyncExternalStore(subscribeScannerPrefs, scannerPrefs, scannerPrefs);
}
