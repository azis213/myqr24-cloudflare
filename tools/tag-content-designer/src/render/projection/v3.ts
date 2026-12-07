import type { Projection } from "./types";
import type { ViewDocument, ViewLayout } from "../view/types";
import { buildTag, isObject, normalizeBlock, stripThemeLayout } from "./fromStored";

/**
 * Schlankes Laufzeitdokument (`myqr24-tag-content-v3`).
 *
 * Unterschiede zu v2 – jede Zeile ist eine bewusste Entscheidung:
 *
 * | v2 | v3 | Grund |
 * | --- | --- | --- |
 * | `view.vault.blocks` + `elements[]` | nur `blocks[]` | `elements[]` war eine 1:1-Kopie der Blöcke |
 * | `title`/`paragraphs`/`text`/`description` | entfällt | Ableitung aus `content` im Renderer |
 * | `urgency`/`channel`/`method` (oben) | nur in `payload` | Doppelung |
 * | `options` | `payload` | gleicher Name wie im Template |
 * | `visibility: "public"`, `items.mode: "none"`, `span: 12`, `order` | weggelassen | Defaults stehen im Vertrag |
 * | `view.tag` + `enabledFeatures` + `tagId` | `tag: { id, displayName, presentation, features }` | ein Objekt statt drei Orte |
 * | `theme.layout` | entfällt | hatte keine Wirkung (Breite kommt aus `layout.container`) |
 * | `editability`, `template.*`, `schemaVersion` | entfällt | Editor-/Katalog-Metadaten |
 */
export const CONTENT_SCHEMA_V3 = "myqr24-tag-content-v3";

export interface PublishedDocumentInput {
  projection: Projection;
  /** Base36-TAG-ID; fehlt sie, bleibt `tag.id` weg (Designer-Vorschau ohne Publish-Dialog). */
  tagId?: string;
  /** Revision, die dieser Publish erzeugt. */
  revision?: number;
}

export function buildPublishedDocument(input: PublishedDocumentInput): ViewDocument {
  const { projection, tagId, revision } = input;
  const view = projection.view as {
    tag?: { displayName?: unknown; presentation?: unknown };
    vault?: { blocks?: unknown };
    enabledFeatures?: unknown;
    theme?: unknown;
    layout?: unknown;
  };

  const rawBlocks = Array.isArray(view.vault?.blocks) ? (view.vault?.blocks as unknown[]).filter(isObject) : [];
  const layout = isObject(view.layout) ? (view.layout as ViewLayout) : undefined;
  const columns = typeof layout?.columns === "number" && layout.columns > 0 ? layout.columns : 12;

  const tag = buildTag({
    id: tagId,
    displayName: view.tag?.displayName,
    presentation: view.tag?.presentation,
    features: view.enabledFeatures,
  });

  const theme = stripThemeLayout(view.theme);
  const document: ViewDocument = {
    schema: CONTENT_SCHEMA_V3,
    blocks: rawBlocks.map((block) => normalizeBlock(block, columns)),
  };
  if (typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0) document.revision = revision;
  if (tag) document.tag = tag;
  if (theme) document.theme = theme;
  if (layout) document.layout = layout;
  return document;
}

