import { apiFetch, apiGet } from "./client";

/**
 * Merkliste „Meine Scans" im Konto (Spezifikation 1.6, §3.7).
 *
 * Der Account kennt nur **Scan-URL** und **erstes Scan-Datum**. Die TAG-ID
 * liefert die API abgeleitet zurück; `lastOpenedAt`/`scannedAt` gehören
 * ausschließlich zum Geräte-Cache und werden hier nie übertragen.
 */
export interface AccountScan {
  tagId: string;
  scanUrl: string;
  addedAt: string;
}

function toAccountScan(value: unknown): AccountScan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Partial<AccountScan>;
  if (typeof item.tagId !== "string" || typeof item.scanUrl !== "string" || typeof item.addedAt !== "string") {
    return null;
  }
  return { tagId: item.tagId, scanUrl: item.scanUrl, addedAt: item.addedAt };
}

export async function fetchTagScans(fetchImpl: typeof fetch = fetch): Promise<AccountScan[]> {
  const body = await apiGet<{ items?: unknown }>("/api/v1/me/tag-scans", undefined, fetchImpl);
  const items = Array.isArray(body.items) ? body.items : [];
  return items.map(toAccountScan).filter((item): item is AccountScan => item !== null);
}

export async function saveTagScan(
  input: { tagId: string; scanUrl: string; addedAt: string },
  fetchImpl: typeof fetch = fetch,
): Promise<AccountScan> {
  const body = await apiFetch<unknown>(
    `/api/v1/me/tag-scans/${encodeURIComponent(input.tagId)}`,
    { method: "PUT", body: { scanUrl: input.scanUrl, addedAt: input.addedAt } },
    fetchImpl,
  );
  const saved = toAccountScan(body);
  if (!saved) throw new Error("Die Merkliste antwortete ohne Eintrag.");
  return saved;
}

export async function removeTagScan(tagId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  await apiFetch<unknown>(`/api/v1/me/tag-scans/${encodeURIComponent(tagId)}`, { method: "DELETE" }, fetchImpl);
}
