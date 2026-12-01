import type { JsonObject, Projection } from "./types";

/**
 * Die Hülle, die der Publish tatsächlich in R2 schreibt
 * (`apps/tag-app/workers/tag-content/publish.ts`):
 *
 * ```ts
 * canonicalize({ schema, tagNumericId, tagId, view, elements, revision })
 * ```
 *
 * `elements` enthält nur die Nutzlast (`elementId`, `elementType`, `payload`);
 * `displayOrder`/`visibility`/`items` bleiben in D1 bzw. in der App-Sicht.
 */
export const CONTENT_SCHEMA = "myqr24-tag-content-v2";

const TAG_ID_PATTERN = /^(?:[0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})$/i;
const NUMERIC_ID_PATTERN = /^[1-9][0-9]{0,15}$/;

export interface PublishDocumentInput {
  projection: Projection;
  tagId?: string;
  tagNumericId?: string;
  /** Revision, die dieser Publish erzeugt (aktueller Stand + 1). */
  revision?: number;
}

export interface PublishDocument {
  document: JsonObject;
  /**
   * `true`, wenn TAG-ID, Numeric-ID und Revision vorliegen. Nur dann sind
   * `content_bytes` und `content_sha256` mit dem Publish vergleichbar.
   */
  complete: boolean;
}

export function buildPublishDocument(input: PublishDocumentInput): PublishDocument {
  const { projection, tagId, tagNumericId, revision } = input;
  const complete =
    typeof tagId === "string" && TAG_ID_PATTERN.test(tagId)
    && typeof tagNumericId === "string" && NUMERIC_ID_PATTERN.test(tagNumericId)
    && typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0;

  const document: JsonObject = {
    schema: CONTENT_SCHEMA,
    view: projection.view,
    elements: projection.elements.map(({ elementId, elementType, payload }) => ({ elementId, elementType, payload })),
  };
  if (complete) {
    document.tagId = tagId;
    document.tagNumericId = tagNumericId;
    document.revision = revision;
  }

  return { document, complete };
}
