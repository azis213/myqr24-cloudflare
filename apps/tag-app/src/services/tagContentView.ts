import type { PublicTagView } from "../features/vault/types";
import type { ApiVaultBlock, TagRenderDocument, TagRenderItem } from "../rendering/types";
import { sessionToken } from "../session/session";

export class TagContentViewError extends Error {
  constructor(message = "Der TAG-Inhalt konnte nicht geladen werden.") {
    super(message);
    this.name = "TagContentViewError";
  }
}

const TAG_ID = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/;
const ELEMENT_ID = /^cel_[A-Za-z0-9_-]{1,120}$/;

/** Fixture-Modus: lokale Entwicklung und Tests ohne laufende Application API. */
export function usesFixtureData(): boolean {
  return import.meta.env.MODE === "test" || import.meta.env.VITE_TAG_APP_DATA_SOURCE === "fixtures";
}

/**
 * Minimale Vertragspruefung der API-Antwort. Nur ein Dokument mit gueltiger
 * TAG-ID und `view`-Objekt erreicht das Rendering.
 */
export function parseTagRenderDocument(value: unknown): TagRenderDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as { tagId?: unknown; view?: unknown };
  if (typeof candidate.tagId !== "string" || !TAG_ID.test(candidate.tagId)) return null;
  if (!candidate.view || typeof candidate.view !== "object" || Array.isArray(candidate.view)) return null;
  return value as TagRenderDocument;
}

async function readJson(response: Response, url: string): Promise<unknown> {
  if (!response.ok) {
    throw new TagContentViewError(response.status === 404
      ? "Diese TAG-Ansicht ist nicht verfuegbar oder die Sitzung fehlt."
      : `Der TAG-Inhalt konnte nicht geladen werden (HTTP ${response.status}).`);
  }
  try {
    return await response.json();
  } catch {
    throw new TagContentViewError(`Die Antwort von ${url} ist kein gueltiges JSON.`);
  }
}

/**
 * Laedt das Rendering-Dokument inklusive Items. Die Sitzung wird als Cookie
 * gesendet (`credentials: include`); es gibt keinen Client-Token.
 */
export async function loadTagRenderDocument(tagId: string, options: { viewAs?: string } = {}): Promise<TagRenderDocument> {
  const normalized = tagId.toLowerCase();
  if (!TAG_ID.test(normalized)) throw new TagContentViewError("Die TAG-ID ist ungueltig.");

  const query = new URLSearchParams({ elements: "true", items: "true" });
  if (options.viewAs) query.set("viewAs", options.viewAs);
  const url = `/api/v1/tags/${encodeURIComponent(normalized)}/content?${query.toString()}`;
  // Benutzer-Session (Besitzer-Weg) als Bearer; das Access-Cookie (Scan-Weg)
  // fliesst über `credentials: "include"`. Der Server wertet das Cookie zuerst.
  const token = sessionToken();
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });

  const document = parseTagRenderDocument(await readJson(response, url));
  if (!document) throw new TagContentViewError("Der TAG-Inhaltsvertrag ist ungueltig.");
  return document;
}

/**
 * Items eines einzelnen Elements neu laden (z. B. nach Upload im Owner-Bereich).
 * Der Endpunkt liefert `{ elementId, elementType, displayMode, items, itemsEtag }`.
 */
export async function loadElementItems(tagId: string, elementId: string): Promise<{ elementId: string; items: TagRenderItem[] }> {
  const normalized = tagId.toLowerCase();
  if (!TAG_ID.test(normalized) || !ELEMENT_ID.test(elementId)) throw new TagContentViewError("Die Element-Referenz ist ungueltig.");

  const url = `/api/v1/tags/${encodeURIComponent(normalized)}/elements/${encodeURIComponent(elementId)}/items`;
  const token = sessionToken();
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const value = await readJson(response, url);
  const items = value && typeof value === "object" && !Array.isArray(value) ? (value as { items?: unknown }).items : undefined;
  return { elementId, items: Array.isArray(items) ? (items as TagRenderItem[]) : [] };
}

/** Ergebnis einer leichten Serverprüfung für einen Scanlist-Eintrag. */
export interface TagContentProbe {
  status: number;
  displayName?: string;
  presentation?: string;
  enabledFeatures?: string[];
}

/**
 * Prüft mit einem minimalen Aufruf, ob die gespeicherte Session eines Scans noch
 * gilt, und liefert gleich die Anzeige-Metadaten. `status: 0` bedeutet Netzfehler
 * (die Scanlist bleibt dann lesbar, das Öffnen bleibt Sache der Ansicht).
 */
export async function probeTagContent(tagId: string): Promise<TagContentProbe> {
  const normalized = tagId.toLowerCase();
  if (!TAG_ID.test(normalized)) return { status: 400 };
  const token = sessionToken();
  try {
    const response = await fetch(`/api/v1/tags/${encodeURIComponent(normalized)}/content`, {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    if (!response.ok) return { status: response.status };
    const value = (await response.json()) as unknown;
    const view = value && typeof value === "object" ? (value as { view?: unknown }).view : undefined;
    const tag = view && typeof view === "object" ? (view as { tag?: unknown }).tag : undefined;
    const record = tag && typeof tag === "object" ? (tag as Record<string, unknown>) : {};
    const features = view && typeof view === "object" ? (view as { enabledFeatures?: unknown }).enabledFeatures : undefined;
    return {
      status: 200,
      ...(typeof record.displayName === "string" ? { displayName: record.displayName } : {}),
      ...(typeof record.presentation === "string" ? { presentation: record.presentation } : {}),
      ...(Array.isArray(features) ? { enabledFeatures: features.filter((feature): feature is string => typeof feature === "string") } : {}),
    };
  } catch {
    return { status: 0 };
  }
}

/**
 * Adapter fuer die Fixture-Sicht (`features/vault/types`) auf den
 * Rendering-Vertrag. Damit rendert die App auch offline mit denselben
 * Komponenten wie im Betrieb.
 */
export function documentFromPublicTagView(view: PublicTagView, tagId: string): TagRenderDocument {
  const blocks = (view.vault.blocks ?? []).map((block, index) => ({
    ...block,
    elementId: (block as { elementId?: string }).elementId ?? `fixture-${index}`,
  }));

  return {
    schema: "fixture",
    tagId: tagId.toLowerCase(),
    revision: 0,
    view: {
      tag: { id: tagId.toLowerCase(), displayName: view.tag.displayName, presentation: view.tag.presentation },
      vault: { blocks: blocks as ApiVaultBlock[], layout: view.layout ?? view.vault.layout },
      enabledFeatures: view.enabledFeatures,
      ...(view.theme ? { theme: view.theme } : {}),
    },
    elements: [],
  };
}