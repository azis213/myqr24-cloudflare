import { itemsFromElements, toViewDocument } from "../render/projection";
import type { ViewDocument, ViewItemsByElement } from "../render/view";

/**
 * Client der Live-Ansicht: holt das **veröffentlichte** TAG über den Dev-Proxy
 * (`/__tag-content/view`) und macht daraus ein Render-Dokument.
 *
 * Der Proxy hält die Secrets und die Medien-Session; hier gibt es keine
 * Zugangsdaten – nur relative Pfade.
 */

export type LiveRole = "scanner" | "guest" | "owner";
export type LiveEnvironment = "local" | "staging";

/** Medien-Lage der Session – unabhängig von der Testrolle. */
export interface LiveMedia {
  /** Bytes sind mit der aktuellen Session abrufbar. */
  available: boolean;
  /** Der TAG verlangt einen PIN; ohne Sitzung bleibt `shared` (Dokumente) 404. */
  requiresPin: boolean;
  mode: "public" | "pin" | "pin_required" | "login_required" | "closed" | "unknown";
  reason?: string;
}

export interface LiveMeta {
  environment: LiveEnvironment;
  tagId: string;
  role: LiveRole;
  /** Schema der Quelle: `v2` = so schreibt der Worker heute. */
  source: "v2" | "v3";
  revision?: number;
  etag?: string;
  bytes: number;
  blockCount: number;
  itemCount: number;
  durationMs: number;
  warnings: string[];
  /** Medien-Lage der Session (unabhängig von `role`). */
  media: LiveMedia;
}

export interface LiveViewResult {
  document: ViewDocument;
  items: ViewItemsByElement;
  meta: LiveMeta;
}

const MEDIA_PATH = /^\/api\/v1\/tags\/([0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})\/items\/([1-9][0-9]{0,15})\/media$/u;

/** Medien-URL der Lese-Route → Proxy-Pfad (das Cookie bleibt im Dev-Server). */
export function mediaProxyUrl(environment: LiveEnvironment, tagId: string, mediaUrl: string): string | undefined {
  const match = MEDIA_PATH.exec(mediaUrl);
  if (!match) return undefined;
  const params = new URLSearchParams({ environment, tagId, contentId: match[2] });
  return `/__tag-content/media?${params.toString()}`;
}

function errorMessage(status: number, payload: unknown): string {
  const message =
    payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
      ? (payload as { error: string }).error
      : undefined;
  // 404 der Lese-Route heißt: kein (passender) Content – die API antwortet dort bewusst neutral.
  if (status === 404) return "Für diesen TAG ist in dieser Umgebung kein Content veröffentlicht.";
  if (status === 403) return message ?? "Lesezugriff wurde abgelehnt.";
  if (status === 503) return message ?? "Der Lesezugriff ist serverseitig nicht konfiguriert.";
  return message ?? `Lese-API antwortete mit HTTP ${status}.`;
}

const MEDIA_MODES: LiveMedia["mode"][] = ["public", "pin", "pin_required", "login_required", "closed", "unknown"];

/** Antwortfeld `media` des Proxys – unbekannte Werte fallen auf `unknown` zurück. */
export function toLiveMedia(value: unknown): LiveMedia {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { available: false, requiresPin: false, mode: "unknown" };
  }
  const raw = value as Record<string, unknown>;
  const mode = MEDIA_MODES.find((entry) => entry === raw.mode) ?? "unknown";
  return {
    available: raw.available === true,
    requiresPin: raw.requiresPin === true,
    mode,
    ...(typeof raw.reason === "string" ? { reason: raw.reason } : {}),
  };
}

export async function loadLiveView(input: {
  environment: LiveEnvironment;
  tagId: string;
  role: LiveRole;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<LiveViewResult> {
  const { environment, tagId, role } = input;
  const doFetch = input.fetchImpl ?? fetch;
  const now = input.now ?? (() => Date.now());
  const started = now();

  const response = await doFetch("/__tag-content/view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ environment, tagId, viewAs: role }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(response.status, payload));

  const wrapper = (payload ?? {}) as { document?: unknown; etag?: unknown; media?: unknown };
  const view = toViewDocument(wrapper.document);
  const items = itemsFromElements(view.elements, (url) => mediaProxyUrl(environment, tagId, url) ?? "");
  // Fehlt die gespeicherte `mediaUrl`, bleibt ein Eintrag trotzdem abrufbar:
  // die Medien-Route ist aus TAG- und Content-ID eindeutig.
  for (const entries of Object.values(items)) {
    for (const item of entries ?? []) {
      if (item.url) continue;
      const fallback = mediaProxyUrl(environment, tagId, `/api/v1/tags/${tagId}/items/${item.id}/media`);
      if (fallback) item.url = fallback;
    }
  }
  const itemCount = Object.values(items).reduce((total, entries) => total + (entries?.length ?? 0), 0);

  return {
    document: view.document,
    items,
    meta: {
      environment,
      tagId,
      role,
      source: view.source,
      ...(typeof view.document.revision === "number" ? { revision: view.document.revision } : {}),
      ...(typeof wrapper.etag === "string" ? { etag: wrapper.etag } : {}),
      bytes: new TextEncoder().encode(JSON.stringify(wrapper.document ?? null)).byteLength,
      blockCount: view.document.blocks.length,
      itemCount,
      durationMs: Math.max(0, now() - started),
      warnings: view.warnings,
      media: toLiveMedia(wrapper.media),
    },
  };
}

function uploadError(status: number, payload: unknown): string {
  const message =
    payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
      ? (payload as { error: string }).error
      : undefined;
  if (status === 413) return "Datei ist zu groß (max. 25 MiB).";
  if (status === 415) return "Dateiformat passt nicht zum Slot (jpg/png/gif/webp/pdf/txt).";
  if (status === 409) return message ?? "Der Slot ist voll.";
  if (status === 404) return message ?? "Element oder TAG nicht verfügbar.";
  return message ?? `Upload fehlgeschlagen (HTTP ${status}).`;
}

/** Ein Item hochladen – Rohkörper + `x-file-name`, der Proxy hält den Schlüssel. */
export async function uploadItem(input: {
  environment: LiveEnvironment;
  tagId: string;
  elementId: string;
  file: File;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const doFetch = input.fetchImpl ?? fetch;
  const params = new URLSearchParams({
    environment: input.environment,
    tagId: input.tagId,
    elementId: input.elementId,
  });
  const response = await doFetch(`/__tag-content/upload?${params.toString()}`, {
    method: "POST",
    headers: {
      "content-type": input.file.type || "application/octet-stream",
      "x-file-name": input.file.name,
    },
    body: input.file,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(uploadError(response.status, payload));
}

/** Eigenes Item löschen (heute nur mit Owner-Rechten über den API-Key). */
export async function deleteItem(input: {
  environment: LiveEnvironment;
  tagId: string;
  contentId: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const doFetch = input.fetchImpl ?? fetch;
  const params = new URLSearchParams({
    environment: input.environment,
    tagId: input.tagId,
    contentId: input.contentId,
  });
  const response = await doFetch(`/__tag-content/item?${params.toString()}`, { method: "DELETE" });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `Löschen fehlgeschlagen (HTTP ${response.status}).`;
    throw new Error(message);
  }
}

function sessionError(status: number, payload: unknown): string {
  const message =
    payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
      ? (payload as { error: string }).error
      : undefined;
  if (status === 401) return "PIN wurde abgelehnt.";
  if (status === 409) return message ?? "Dieser TAG hat keinen PIN-Schutz.";
  if (status === 413) return "PIN-Anfrage ist zu groß.";
  if (status === 429) return "Zu viele Fehlversuche – bitte kurz warten.";
  if (status === 503) return message ?? "Serverseitig fehlt das Bootstrap-Secret.";
  return message ?? `PIN-Prüfung fehlgeschlagen (HTTP ${status}).`;
}

/**
 * PIN-Sitzung des Dev-Proxys. Der PIN steht ausschließlich im Body – nie im
 * Query, damit er nicht in Logs oder der History landet.
 */
export async function connectSession(input: {
  environment: LiveEnvironment;
  tagId: string;
  pin: string;
  fetchImpl?: typeof fetch;
}): Promise<LiveMedia> {
  const doFetch = input.fetchImpl ?? fetch;
  const params = new URLSearchParams({ environment: input.environment, tagId: input.tagId });
  const response = await doFetch(`/__tag-content/session?${params.toString()}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin: input.pin }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(sessionError(response.status, payload));
  const mode = payload && typeof payload === "object" ? (payload as { mode?: unknown }).mode : undefined;
  return { available: true, requiresPin: false, mode: mode === "pin" ? "pin" : "public" };
}

/** Sitzung vergessen – der nächste Medienabruf baut sie neu auf. */
export async function disconnectSession(input: {
  environment: LiveEnvironment;
  tagId: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const doFetch = input.fetchImpl ?? fetch;
  const params = new URLSearchParams({ environment: input.environment, tagId: input.tagId });
  const response = await doFetch(`/__tag-content/session?${params.toString()}`, { method: "DELETE" });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(sessionError(response.status, payload));
}
