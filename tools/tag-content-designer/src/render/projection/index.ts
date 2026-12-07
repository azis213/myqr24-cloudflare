/**
 * Öffentliche API des Render-Moduls.
 *
 * Nur hier importieren (`../render/projection`), nie aus den Einzeldateien –
 * damit der spätere Umzug nach `packages/tag-content-projection` ein
 * Import-Wechsel bleibt.
 */

export { canonicalize, byteLength, canonicalByteLength, sha256Hex } from "./canonical";
export { buildBlock, buildProjection, contentTexts, itemElementIds } from "./project";
export { CONTENT_SCHEMA, buildPublishDocument } from "./publish";
export { CONTENT_SCHEMA_V3, buildPublishedDocument } from "./v3";
export type { PublishedDocumentInput } from "./v3";
export {
  SCHEMA_V2,
  SCHEMA_V3,
  buildTag,
  itemsFromElements,
  normalizeBlock,
  normalizeBlocks,
  stripThemeLayout,
  toViewDocument,
} from "./fromStored";
export type { StoredViewResult } from "./fromStored";
export type { PublishDocument, PublishDocumentInput } from "./publish";
export { allowedPrincipalsForScope, isVisibleToPrincipal, principalFromScope } from "./principal";
export type {
  ItemMode,
  JsonObject,
  Principal,
  Projection,
  ProjectionDocumentInput,
  ProjectionElement,
  ProjectionElementInput,
  ProjectionItems,
  ProjectionSlot,
  Visibility,
} from "./types";
