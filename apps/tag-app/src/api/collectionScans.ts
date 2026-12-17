import { apiFetch, apiGet } from "./client";

/**
 * Sammlung im Konto (Spezifikation 1.8, §3.7).
 *
 * Eine **Favoritenliste**: Jede URL und jeder Scan-Text bis 255 Zeichen wird
 * gespeichert – ohne Prüfung. Für Plattform-TAG-URLs liefert die API zusätzlich
 * `tagId` und `reachable`; fremde URLs haben beides nicht.
 */

/** Muss zur Worker-Konstante passen (`ENTRY_MAX_LENGTH`). */
export const COLLECTION_ENTRY_MAX_LENGTH = 255;

export interface CollectionScan {
  id: string;
  url: string;
  addedAt: string;
  /** Nur bei Plattform-URLs (`…/t/<tagId>`). */
  tagId?: string;
  /** Nur bei Plattform-URLs; `false` = TAG gelöscht/deaktiviert. */
  reachable?: boolean;
}

export interface CollectionScanList {
  items: CollectionScan[];
  used: number;
  limit: number;
}

function toItem(value: unknown): CollectionScan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Partial<CollectionScan>;
  if (typeof item.id !== "string" || typeof item.url !== "string" || typeof item.addedAt !== "string") {
    return null;
  }
  return {
    id: item.id,
    url: item.url,
    addedAt: item.addedAt,
    ...(typeof item.tagId === "string" ? { tagId: item.tagId } : {}),
    ...(typeof item.reachable === "boolean" ? { reachable: item.reachable } : {}),
  };
}

export async function fetchCollectionScans(fetchImpl: typeof fetch = fetch): Promise<CollectionScanList> {
  const body = await apiGet<{ items?: unknown; used?: unknown; limit?: unknown }>(
    "/api/v1/me/collections/scans",
    undefined,
    fetchImpl,
  );
  const items = Array.isArray(body.items)
    ? body.items.map(toItem).filter((item): item is CollectionScan => item !== null)
    : [];
  return {
    items,
    used: typeof body.used === "number" ? body.used : items.length,
    limit: typeof body.limit === "number" ? body.limit : 500,
  };
}

export async function addCollectionScan(
  input: { url: string; addedAt?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<CollectionScan & { created: boolean }> {
  const body = await apiFetch<{ created?: unknown } & Record<string, unknown>>(
    "/api/v1/me/collections/scans",
    {
      method: "POST",
      body: { url: input.url, ...(input.addedAt ? { addedAt: input.addedAt } : {}) },
    },
    fetchImpl,
  );
  const item = toItem(body);
  if (!item) throw new Error("Die Sammlung antwortete ohne Eintrag.");
  return { ...item, created: body.created === true };
}

export async function removeCollectionScan(id: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  await apiFetch<unknown>(
    `/api/v1/me/collections/scans/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    fetchImpl,
  );
}
