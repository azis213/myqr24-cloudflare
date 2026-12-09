/**
 * Kleine, seiteneffektfreie Normalisierer. Sie ersetzen jede Form von
 * `as any` und halten unbekannte API-Felder aus dem Rendering heraus.
 */

const EXTERNAL_URL = /^https:\/\//i;

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asTrimmedText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Nur absolute HTTPS-Ziele; `javascript:`, `data:` und Protokoll-Relatives fallen weg. */
export function externalUrl(value: unknown): string | undefined {
  return typeof value === "string" && EXTERNAL_URL.test(value) ? value : undefined;
}

/** Absolute HTTPS-Adresse oder same-origin Pfad (Medien-API des App-API). */
export function mediaUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (EXTERNAL_URL.test(value)) return value;
  return value.startsWith("/") && !value.startsWith("//") ? value : undefined;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}