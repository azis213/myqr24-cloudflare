import type { JsonObject, Projection } from "./types";
import type { ViewBlock, ViewContent, ViewDocument, ViewLayout, ViewSlot, ViewSpan, ViewStyle, ViewTag, ViewTheme } from "../view/types";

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

const BREAKPOINTS = ["mobile", "tablet", "desktop"] as const;
const NON_PUBLIC_VISIBILITIES = ["shared", "private", "ownerOnly"] as const;

const isObject = (value: unknown): value is JsonObject =>
  !!value && typeof value === "object" && !Array.isArray(value);

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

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

  const tag: ViewTag = {};
  const id = asString(tagId);
  if (id) tag.id = id;
  const displayName = asString(view.tag?.displayName);
  if (displayName) tag.displayName = displayName;
  const presentation = asString(view.tag?.presentation);
  if (presentation) tag.presentation = presentation;
  if (Array.isArray(view.enabledFeatures)) {
    const features = view.enabledFeatures.filter((entry): entry is string => typeof entry === "string");
    if (features.length > 0) tag.features = features;
  }

  const theme = stripThemeLayout(view.theme);
  const document: ViewDocument = {
    schema: CONTENT_SCHEMA_V3,
    blocks: rawBlocks.map((block) => publishedBlock(block, columns)),
  };
  if (typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0) document.revision = revision;
  if (Object.keys(tag).length > 0) document.tag = tag;
  if (theme) document.theme = theme;
  if (layout) document.layout = layout;
  return document;
}

/** `theme.layout` war im Renderer wirkungslos (Breite kommt aus `layout.container`). */
function stripThemeLayout(value: unknown): ViewTheme | undefined {
  if (!isObject(value)) return undefined;
  const { layout: _ignored, ...rest } = value;
  const theme = rest as ViewTheme;
  return Object.keys(theme).length > 0 ? theme : undefined;
}

function publishedBlock(raw: JsonObject, columns: number): ViewBlock {
  const block: ViewBlock = { elementId: String(raw.elementId ?? ""), type: String(raw.type ?? "") };

  // Fehlt = öffentlich. Nicht-öffentliche Werte schreibt der Publisher immer.
  if (NON_PUBLIC_VISIBILITIES.includes(raw.visibility as (typeof NON_PUBLIC_VISIBILITIES)[number])) {
    block.visibility = raw.visibility as ViewBlock["visibility"];
  }

  const placement = isObject(raw.placement) ? raw.placement : undefined;
  const span = deviationSpan(placement?.span, columns);
  if (span) block.span = span;
  const order = deviationOrder(placement?.order);
  if (order) block.order = order;

  const payload = payloadOf(raw);
  if (payload) block.payload = payload;
  if (isObject(raw.content)) block.content = raw.content as ViewContent;
  if (isObject(raw.style)) block.style = raw.style as ViewStyle;

  // Fehlt = statisch: nur `dynamic` erzeugt eine D1-Zeile und einen Items-Fetch.
  const items = raw.items;
  if (isObject(items) && items.mode === "dynamic") {
    const slotIds = Array.isArray(items.slotIds)
      ? items.slotIds.filter((entry): entry is string => typeof entry === "string")
      : undefined;
    block.items = slotIds && slotIds.length > 0 ? { mode: "dynamic", slotIds } : { mode: "dynamic" };
  }

  if (Array.isArray(raw.slots) && raw.slots.length > 0) block.slots = raw.slots as ViewSlot[];
  if (isObject(raw.actions)) block.actions = raw.actions;
  return block;
}

/** `span` nur, wenn er von der vollen Breite abweicht. */
function deviationSpan(value: unknown, columns: number): ViewSpan | undefined {
  if (!isObject(value)) return undefined;
  const span: ViewSpan = {};
  for (const breakpoint of BREAKPOINTS) {
    const entry = value[breakpoint];
    if (typeof entry === "number" && Number.isFinite(entry) && entry > 0) span[breakpoint] = entry;
  }
  if (Object.keys(span).length === 0) return undefined;
  return Object.values(span).every((entry) => entry === columns) ? undefined : span;
}

/** `order` nur, wenn sich die Breakpoints unterscheiden – sonst gilt die Array-Reihenfolge. */
function deviationOrder(value: unknown): ViewSpan | undefined {
  if (!isObject(value)) return undefined;
  const order: ViewSpan = {};
  for (const breakpoint of BREAKPOINTS) {
    const entry = value[breakpoint];
    if (typeof entry === "number" && Number.isFinite(entry)) order[breakpoint] = entry;
  }
  const values = Object.values(order);
  if (values.length === 0) return undefined;
  return new Set(values).size === 1 ? undefined : order;
}

/**
 * Ein Options-Bag pro Block. `label`/`url` stammen im Template aus `copy` und
 * werden hier hineingezogen, damit es keine Sonderfelder auf Blockebene gibt.
 */
function payloadOf(raw: JsonObject): JsonObject | undefined {
  const payload: JsonObject = isObject(raw.options) ? { ...raw.options } : {};
  if (raw.type === "external-link") {
    const label = asString(raw.label);
    const url = asString(raw.url);
    if (label) payload.label = label;
    if (url) payload.url = url;
  }
  return Object.keys(payload).length > 0 ? payload : undefined;
}
