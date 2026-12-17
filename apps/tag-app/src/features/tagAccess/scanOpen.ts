import { isOpenable, type ScanEntry } from "./scanStore";

/**
 * Wie öffnet die Scanlist einen Eintrag? (Spezifikation 1.4, §3.6)
 *
 * 1. gültige Access-Session → interner Weg `/tag/{tagId}` – **kein** erneuter PIN
 * 2. Scan-Quittung → PIN-Reentry ohne neuen Scan
 * 3. Scan-Link → frische Signatur über die Scan-Domain (PIN bleibt möglich)
 * 4. sonst nicht öffenbar
 */
export type ScanOpenTarget =
  | { kind: "session" }
  | { kind: "receipt" }
  | { kind: "scan"; url: string }
  | { kind: "unavailable" };

export function scanOpenTarget(entry: ScanEntry, now = Date.now()): ScanOpenTarget {
  const expiresAt = entry.sessionExpiresAt ? Date.parse(entry.sessionExpiresAt) : NaN;
  if (Number.isFinite(expiresAt) && expiresAt > now) return { kind: "session" };
  if (isOpenable(entry, now)) return { kind: "receipt" };
  if (entry.scanUrl) return { kind: "scan", url: entry.scanUrl };
  return { kind: "unavailable" };
}
