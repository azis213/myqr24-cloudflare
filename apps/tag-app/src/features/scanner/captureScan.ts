import {
  getScan,
  touchScan,
  upsertScan,
  type ScanEntry,
  type ScanLocation,
} from "../tagAccess/scanStore";
import { touchCapture, upsertCapture } from "./captureStore";
import type { ClassifiedScan } from "./scanPayload";

/**
 * Scan **vor** dem Öffnen in den Geräte-Cache schreiben (Spezifikation 1.9, §3.9).
 *
 * - myQR24-TAG → `scans` (`mode` bleibt offen, bis die TAG-Ansicht ihn kennt)
 * - Link/Text/WLAN → `captures` (Dedupe im Store)
 *
 * Die Position wird nur übergeben, wenn der Opt-in aktiv ist. Ein später
 * eintreffender Standort wird über `attachLocation` nachgezogen, damit die
 * Ergebnisanzeige nicht auf das GPS wartet.
 */
export type ScanRef = { kind: "tag"; tagId: string } | { kind: "capture"; id: string };

export function buildTagEntry(scan: ClassifiedScan, location?: ScanLocation, now = new Date().toISOString()): ScanEntry {
  if (scan.kind !== "tag" || !scan.tagId) throw new Error("Kein Plattform-TAG.");
  return {
    tagId: scan.tagId,
    ...(scan.scanUrl ? { scanUrl: scan.scanUrl } : {}),
    enabledFeatures: [],
    addedAt: now,
    scannedAt: now,
    lastOpenedAt: now,
    scanStored: false,
    ...(location ? { location } : {}),
  };
}

export async function persistScan(
  scan: ClassifiedScan,
  options: { location?: ScanLocation } = {},
): Promise<ScanRef> {
  const location = options.location;

  if (scan.kind === "tag" && scan.tagId) {
    const existing = await getScan(scan.tagId).catch(() => undefined);
    if (existing) {
      await touchScan(scan.tagId, {
        ...(scan.scanUrl ? { scanUrl: scan.scanUrl } : {}),
        ...(location ? { location } : {}),
      });
    } else {
      await upsertScan(buildTagEntry(scan, location));
    }
    return { kind: "tag", tagId: scan.tagId };
  }

  const saved = await upsertCapture({
    kind: scan.kind === "link" ? "link" : scan.kind === "wlan" ? "wlan" : "text",
    label: scan.label,
    ...(scan.url ? { url: scan.url } : {}),
    ...(scan.host ? { host: scan.host } : {}),
    ...(scan.kind === "link" || scan.kind === "text" ? { value: scan.raw } : {}),
    ...(scan.wlan ? { wlan: scan.wlan } : {}),
    ...(location ? { location } : {}),
  });
  return { kind: "capture", id: saved.id };
}

/** Position nachziehen, sobald sie vorliegt (Opt-in vorausgesetzt). */
export async function attachLocation(ref: ScanRef, location: ScanLocation): Promise<void> {
  if (ref.kind === "tag") {
    await touchScan(ref.tagId, { location });
  } else {
    await touchCapture(ref.id, { location });
  }
}
