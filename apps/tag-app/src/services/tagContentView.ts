import type { PublicTagView } from "../features/vault/types";
import type { ApiVaultBlock, TagRenderDocument, TagRenderItem } from "../rendering/types";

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
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: { accept: "application/json" },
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
  const response = await fetch(url, { method: "GET", credentials: "include", headers: { accept: "application/json" } });
  const value = await readJson(response, url);
  const items = value && typeof value === "object" && !Array.isArray(value) ? (value as { items?: unknown }).items : undefined;
  return { elementId, items: Array.isArray(items) ? (items as TagRenderItem[]) : [] };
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