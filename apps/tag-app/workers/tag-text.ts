import type { TagType } from "./admin/tags";

/** Darstellung eines TAGs: Redirect, Text oder Content. */
export { type TagType } from "./admin/tags";

/**
 * Default-Inhalt fuer neue TAGs.
 *
 * `text`: Willkommenstext mit der TAG-ID. Alle anderen Typen: Info-Seite der
 * App (`/info/<tagId>`), absolut wenn eine Origin konfiguriert ist.
 */
export function defaultTagText(origin: string | undefined, tagId: string, tagType: TagType): string {
  if (tagType === "text") return `Willkommen bei TAG ${tagId}`;
  const base = (origin ?? "").replace(/\/+$/, "");
  return `${base}/info/${tagId}`;
}

/**
 * Nur `https:` oder same-origin-relative Pfade (`/info/...`); verhindert offene
 * Redirects (`javascript:`, `data:`, `//host`).
 */
export function isAllowedRedirectTarget(value: string): boolean {
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > 2048) return false;
  if (candidate.startsWith("/") && !candidate.startsWith("//")) return true;
  try {
    return new URL(candidate).protocol === "https:";
  } catch {
    return false;
  }
}
