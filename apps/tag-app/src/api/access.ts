import { apiFetch, apiGet } from "./client";

/**
 * Gastzugang eines TAGs (Spezifikation 1.2, §7.8/§11): PIN und Sitzungsdauer.
 *
 * Der Owner bestimmt, wie lange eine Gäste-Sitzung ohne erneute Anmeldung gilt.
 * Ein PIN-Wechsel beendet alle PIN-Sitzungen sofort; die Scan-Quittungen der
 * Geräte bleiben bestehen (PIN-Reentry ohne neuen Scan).
 */

/** Erlaubte Stufen; müssen der Worker-Liste entsprechen. */
export const SESSION_TTL_OPTIONS = [
  { value: 3600, label: "1 Stunde" },
  { value: 21600, label: "6 Stunden" },
  { value: 86400, label: "24 Stunden" },
  { value: 604800, label: "7 Tage" },
  { value: 2592000, label: "30 Tage" },
  { value: 7776000, label: "90 Tage" },
] as const;

export const DEFAULT_SESSION_TTL_SECONDS = 2_592_000;

export interface TagAccessConfig {
  tagId: string;
  protectionMode: "public" | "pin_required" | "login_required" | "closed";
  pinConfigured: boolean;
  sessionTtlSeconds: number;
}

export async function fetchTagAccess(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagAccessConfig> {
  return apiGet<TagAccessConfig>(`/api/v1/tags/${encodeURIComponent(tagId)}/access`, undefined, fetchImpl);
}

export async function saveTagPin(
  tagId: string,
  input: { pin?: string; sessionTtlSeconds?: number },
  fetchImpl: typeof fetch = fetch,
): Promise<TagAccessConfig> {
  return apiFetch<TagAccessConfig>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/access/pin`,
    { method: "PUT", body: input },
    fetchImpl,
  );
}

export async function removeTagPin(tagId: string, fetchImpl: typeof fetch = fetch): Promise<TagAccessConfig> {
  return apiFetch<TagAccessConfig>(
    `/api/v1/tags/${encodeURIComponent(tagId)}/access/pin`,
    { method: "DELETE" },
    fetchImpl,
  );
}
