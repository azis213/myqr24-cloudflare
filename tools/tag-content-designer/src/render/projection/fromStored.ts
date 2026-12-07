import type { JsonObject } from "./types";
import type {
  ViewBlock,
  ViewContent,
  ViewDocument,
  ViewItem,
  ViewItemsByElement,
  ViewLayout,
  ViewSlot,
  ViewSpan,
  ViewStyle,
  ViewTag,
  ViewTheme,
} from "../view/types";

/**
 * Brücke zwischen **gespeicherten** Dokumenten und dem Renderer-Format.
 *
 * - `myqr24-tag-content-v2` (was der Worker heute schreibt): Blöcke aus
 *   `view.vault.blocks`, Items aus `elements[].items`.
 * - `myqr24-tag-content-v3` (Ziel): wird unverändert übernommen.
 *
 * Die Normalisierung eines Blocks ist **eine** Wahrheit für den Publish
 * (`v3.ts`) und für die Live-Ansicht (`toViewDocument`).
 */

export const SCHEMA_V2 = "myqr24-tag-content-v2";
export const SCHEMA_V3 = "myqr24-tag-content-v3";

const BREAKPOINTS = ["mobile", "tablet", "desktop"] as const;
const NON_PUBLIC_VISIBILITIES = ["shared", "private", "ownerOnly"] as const;

export const isObject = (value: unknown): value is JsonObject =>
  !!value && typeof value === "object" && !Array.isArray(value);

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

/** `theme.layout` war im Renderer wirkungslos (Breite kommt aus `layout.container`). */
export function stripThemeLayout(value: unknown): ViewTheme | undefined {
  if (!isObject(value)) return undefined;
  const { layout: _ignored, ...rest } = value;
  const theme = rest as ViewTheme;
  return Object.keys(theme).length > 0 ? theme : undefined;
}

/** Baut das `tag`-Objekt aus den verstreuten Quellen (v2: `tagId` + `view.tag` + `enabledFeatures`). */
export function buildTag(parts: {
  id?: unknown;
  displayName?: unknown;
  presentation?: unknown;
  features?: unknown;
}): ViewTag | undefined {
  const tag: ViewTag = {};
  const id = asString(parts.id);
  if (id) tag.id = id;
  const displayName = asString(parts.displayName);
  if (displayName) tag.displayName = displayName;
  const presentation = asString(parts.presentation);
  if (presentation) tag.presentation = presentation;
  if (Array.isArray(parts.features)) {
    const features = parts.features.filter((entry): entry is string => typeof entry === "string");
    if (features.length > 0) tag.features = features;
  }
  return Object.keys(tag).length > 0 ? tag : undefined;
}

export function normalizeBlocks(blocks: unknown, columns = 12): ViewBlock[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.filter(isObject).map((block) => normalizeBlock(block, columns));
}

/** Normalisiert einen Block aus einer beliebigen Quelle (Projektion oder gespeichertes v2). */
export function normalizeBlock(raw: JsonObject, columns: number): ViewBlock {
  const block: ViewBlock = { elementId: String(raw.elementId ?? ""), type: String(raw.type ?? "") };

  // Fehlt = öffentlich. Nicht-öffentliche Werte werden immer geschrieben.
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

export interface StoredViewResult {
  /** Renderfertiges Dokument (immer im v3-Format). */
  document: ViewDocument;
  /** Schema der Quelle – `v2` heißt: der Worker schreibt noch v2. */
  source: "v2" | "v3";
  /** Elemente der Read-Route (`id`, `type`, `displayMode`, `items`, …). */
  elements: JsonObject[];
  /** Nicht blockierende Befunde für die Diagnosezeile. */
  warnings: string[];
}

/**
 * Wandelt eine Antwort von `GET /api/v1/tags/{tagId}/content` in ein
 * Render-Dokument. Wirft nur bei unbekanntem Schema – alles andere wird
 * bestmöglich abgebildet und als Warnung gemeldet.
 */
export function toViewDocument(raw: unknown): StoredViewResult {
  if (!isObject(raw)) throw new Error("Antwort ist kein JSON-Objekt.");
  const elements = Array.isArray(raw.elements) ? raw.elements.filter(isObject) : [];
  if (raw.schema === SCHEMA_V3) {
    const blocks = Array.isArray(raw.blocks) ? raw.blocks.filter(isObject).map(toViewBlock) : [];
    const document: ViewDocument = { schema: SCHEMA_V3, blocks };
    if (typeof raw.revision === "number" && Number.isFinite(raw.revision)) document.revision = raw.revision;
    if (isObject(raw.tag)) document.tag = buildTag(raw.tag);
    if (isObject(raw.theme)) document.theme = raw.theme as ViewTheme;
    if (isObject(raw.layout)) document.layout = raw.layout as ViewLayout;
    const warnings = blocks.length === 0 ? ["no-blocks"] : [];
    return { document, source: "v3", elements, warnings };
  }
  if (raw.schema !== SCHEMA_V2) {
    const found = typeof raw.schema === "string" ? raw.schema : "ohne schema";
    throw new Error(`Unbekanntes Content-Schema (${found}); erwartet ${SCHEMA_V2} oder ${SCHEMA_V3}.`);
  }

  const view = isObject(raw.view) ? raw.view : {};
  const tagSource = isObject(view.tag) ? view.tag : {};
  const layout = isObject(view.layout) ? (view.layout as ViewLayout) : undefined;
  const columns = typeof layout?.columns === "number" && layout.columns > 0 ? layout.columns : 12;
  const vault = isObject(view.vault) ? view.vault : {};
  const blocks = normalizeBlocks(vault.blocks, columns);

  const document: ViewDocument = { schema: SCHEMA_V3, blocks };
  if (typeof raw.revision === "number" && Number.isFinite(raw.revision)) document.revision = raw.revision;
  const tag = buildTag({
    id: raw.tagId,
    displayName: tagSource.displayName,
    presentation: tagSource.presentation,
    features: view.enabledFeatures,
  });
  if (tag) document.tag = tag;
  const theme = stripThemeLayout(view.theme);
  if (theme) document.theme = theme;
  if (layout) document.layout = layout;

  const warnings: string[] = [];
  if (blocks.length === 0) warnings.push("no-blocks");
  if (elements.length === 0) warnings.push("no-elements");
  return { document, source: "v2", elements, warnings };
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

/** v3-Blöcke werden nur übernommen, nicht neu abgeleitet (Whitelist statt Umbau). */
function toViewBlock(raw: JsonObject): ViewBlock {
  const block: ViewBlock = { elementId: String(raw.elementId ?? ""), type: String(raw.type ?? "") };
  if (NON_PUBLIC_VISIBILITIES.includes(raw.visibility as (typeof NON_PUBLIC_VISIBILITIES)[number])) {
    block.visibility = raw.visibility as ViewBlock["visibility"];
  }
  const span = pickBreakpoints(raw.span);
  if (span) block.span = span;
  const order = pickBreakpoints(raw.order);
  if (order) block.order = order;
  if (isObject(raw.payload)) block.payload = raw.payload;
  if (isObject(raw.content)) block.content = raw.content as ViewContent;
  if (isObject(raw.style)) block.style = raw.style as ViewStyle;
  if (isObject(raw.items)) {
    const slotIds = Array.isArray(raw.items.slotIds)
      ? raw.items.slotIds.filter((entry): entry is string => typeof entry === "string")
      : undefined;
    block.items = {
      mode: raw.items.mode === "dynamic" ? "dynamic" : "none",
      ...(slotIds && slotIds.length > 0 ? { slotIds } : {}),
    };
  }
  if (Array.isArray(raw.slots)) block.slots = raw.slots as ViewSlot[];
  if (isObject(raw.actions)) block.actions = raw.actions;
  return block;
}

function pickBreakpoints(value: unknown): ViewSpan | undefined {
  if (!isObject(value)) return undefined;
  const span: ViewSpan = {};
  for (const breakpoint of BREAKPOINTS) {
    const entry = value[breakpoint];
    if (typeof entry === "number" && Number.isFinite(entry)) span[breakpoint] = entry;
  }
  return Object.keys(span).length > 0 ? span : undefined;
}

/**
 * `elements[].items` → Items je `elementId`.
 *
 * `displayMode: "single"` (Bild/Dokument) zeigt genau **ein** Item – das
 * neueste, also das letzte in `displayOrder`-Reihenfolge der Route.
 * `rewriteUrl` ersetzt die relative Medien-URL (Dev-Proxy).
 */
export function itemsFromElements(
  elements: unknown,
  rewriteUrl?: (url: string) => string,
): ViewItemsByElement {
  const result: ViewItemsByElement = {};
  if (!Array.isArray(elements)) return result;

  for (const raw of elements) {
    if (!isObject(raw)) continue;
    const elementId = asString(raw.id) ?? asString(raw.elementId);
    if (!elementId) continue;
    const elementType = asString(raw.type) ?? asString(raw.elementType);
    const list = Array.isArray(raw.items) ? raw.items.filter(isObject) : [];

    const mapped: ViewItem[] = [];
    for (const item of list) {
      const id = asString(item.contentId);
      if (!id) continue;
      const mediaUrl = asString(item.mediaUrl);
      const url = mediaUrl ? (rewriteUrl ? rewriteUrl(mediaUrl) : mediaUrl) : undefined;
      const title = asString(item.title) ?? asString(item.filename);
      const createdAt = asString(item.createdAt);

      // Wartungseinträge sind in D1 Dokumente; der Renderer gruppiert sie nach Jahr.
      if (elementType === "maintenance-history") {
        mapped.push({
          id,
          kind: "maintenance",
          ...(url ? { url } : {}),
          ...(title ? { title } : {}),
          ...(createdAt ? { date: createdAt.slice(0, 10) } : {}),
        });
        continue;
      }

      const kind: ViewItem["kind"] = item.type === "document" ? "document" : "image";
      const alt = asString(item.altText);
      mapped.push({
        id,
        kind,
        ...(url ? { url } : {}),
        ...(title ? { title } : {}),
        ...(alt ? { alt } : {}),
      });
    }

    const selected = raw.displayMode === "single" ? mapped.slice(-1) : mapped;
    if (selected.length > 0) result[elementId] = selected;
  }

  return result;
}
