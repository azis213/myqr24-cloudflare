import type { TagRenderDocument } from "../../rendering/types";
import type { TagSessionInfo } from "../../services/tagAccessService";
import { getScan, upsertScan, type ScanMode } from "./scanStore";
import { scanTagUrl } from "../../config/scanOrigin";

function defaultScanUrl(tagId: string): string | undefined {
  try {
    return scanTagUrl(tagId);
  } catch {
    return undefined;
  }
}

/**
 * Schreibt einen geöffneten Scan in die Scanlist (Metadaten, keine Inhalte).
 * Ein erneuter Scan aktualisiert den Eintrag: `scannedAt` bleibt der erste Wert,
 * `lastOpenedAt` und die Session-Angaben werden aufgefrischt.
 *
 * `scanUrl` ist der kanonische Scan-Link des TAGs; er wird beim ersten Speichern
 * aus der Scan-Origin abgeleitet und bleibt danach erhalten.
 */
export async function rememberScan(input: {
  info: TagSessionInfo;
  document?: TagRenderDocument;
  mode: ScanMode;
  scanStored: boolean;
  scanUrl?: string;
}): Promise<void> {
  const existing = await getScan(input.info.tagId);
  const now = new Date().toISOString();
  const tag = input.document?.view?.tag;
  const features = input.document?.view?.enabledFeatures;
  const scanUrl = input.scanUrl ?? existing?.scanUrl ?? defaultScanUrl(input.info.tagId);

  await upsertScan({
    tagId: input.info.tagId,
    ...(scanUrl ? { scanUrl } : {}),
    ...(tag?.displayName
      ? { displayName: tag.displayName }
      : existing?.displayName
        ? { displayName: existing.displayName }
        : {}),
    ...(tag?.presentation
      ? { presentation: tag.presentation }
      : existing?.presentation
        ? { presentation: existing.presentation }
        : {}),
    enabledFeatures: Array.isArray(features) ? features : existing?.enabledFeatures ?? [],
    ...(existing?.art ? { art: existing.art } : {}),
    mode: input.mode,
    addedAt: existing?.addedAt ?? existing?.scannedAt ?? now,
    scannedAt: existing?.scannedAt ?? now,
    lastOpenedAt: now,
    ...(input.info.expiresAt
      ? { sessionExpiresAt: input.info.expiresAt }
      : existing?.sessionExpiresAt
        ? { sessionExpiresAt: existing.sessionExpiresAt }
        : {}),
    scanStored: input.scanStored || existing?.scanStored === true,
  });
}