import type {
  ApiTagElement,
  ApiVaultBlock,
  RenderDocumentLink,
  RenderLayout,
  RenderMaintenanceEntry,
  RenderMedia,
  RenderPlacement,
  RenderSlot,
  RenderTone,
  RenderVisibility,
  RichTextContent,
  TagRenderDocument,
  TagRenderElement,
  TagRenderItem,
  TagRenderSummary,
} from "./types";
import { asArray, asRecord, asText, asTrimmedText } from "./values";

const VISIBILITIES = new Set<RenderVisibility>(["public", "shared", "private", "ownerOnly"]);

function visibility(value: unknown, fallback: RenderVisibility): RenderVisibility {
  return typeof value === "string" && VISIBILITIES.has(value as RenderVisibility) ? (value as RenderVisibility) : fallback;
}

function itemOf(value: unknown): TagRenderItem | null {
  const item = asRecord(value);
  const rawId = item.contentId ?? item.content_id;
  const contentId = typeof rawId === "number" ? String(rawId) : typeof rawId === "string" ? rawId : undefined;
  const type = item.type === "image" || item.type === "document" ? item.type : undefined;
  if (!contentId || !type) return null;
  return {
    contentId,
    type,
    title: asTrimmedText(item.title) ?? null,
    altText: asTrimmedText(item.altText) ?? null,
    filename: asTrimmedText(item.filename) ?? null,
    displayOrder: typeof item.displayOrder === "number" ? item.displayOrder : 0,
    createdAt: asText(item.createdAt),
    visibility: asText(item.visibility, "public"),
    ...(typeof item.mediaUrl === "string" ? { mediaUrl: item.mediaUrl } : {}),
  };
}

function mediaOf(value: unknown): RenderMedia | null {
  const media = asRecord(value);
  const url = asTrimmedText(media.url);
  if (!url) return null;
  return {
    ...(typeof media.id === "string" ? { id: media.id } : {}),
    url,
    alt: asText(media.alt),
    ...(asTrimmedText(media.caption) ? { caption: asTrimmedText(media.caption) } : {}),
    ...(media.downloadable === true ? { downloadable: true } : {}),
  };
}

function documentOf(value: unknown): RenderDocumentLink | null {
  const entry = asRecord(value);
  const id = asTrimmedText(entry.id);
  const url = asTrimmedText(entry.url);
  const title = asTrimmedText(entry.title);
  if (!id || !url || !title) return null;
  return {
    id,
    title,
    url,
    ...(asTrimmedText(entry.kind) ? { kind: asTrimmedText(entry.kind) } : {}),
    ...(asTrimmedText(entry.description) ? { description: asTrimmedText(entry.description) } : {}),
    ...(asTrimmedText(entry.availableLabel) ? { availableLabel: asTrimmedText(entry.availableLabel) } : {}),
  };
}

function toneOf(value: unknown): RenderTone {
  return value === "notice" || value === "safety" ? value : "info";
}

function placementOf(value: unknown): RenderPlacement | undefined {
  const placement = asRecord(value);
  return Object.keys(placement).length > 0 ? (placement as RenderPlacement) : undefined;
}

/**
 * Verbindet `view.vault.blocks` (bereits nach Prinzipal gefiltert) mit
 * `elements[]` (Typ, Anzeigemodus, Items). Bloecke ohne passendes Element
 * bleiben sichtbar, Elemente ohne Block werden **nicht** gerendert: die
 * Sichtbarkeitsentscheidung der API liegt ausschliesslich im `view`.
 */
export function buildRenderElements(document: TagRenderDocument): TagRenderElement[] {
  const blocks = asArray<ApiVaultBlock>(document.view?.vault?.blocks);
  const byId = new Map<string, ApiTagElement>();
  for (const element of asArray<ApiTagElement>(document.elements)) {
    if (element && typeof element.id === "string") byId.set(element.id, element);
  }

  const result: TagRenderElement[] = blocks.map((rawBlock, index) => {
    const block = asRecord(rawBlock);
    const elementId = asText(block.elementId, `block-${index}`);
    const source = byId.get(elementId);
    const payload = asRecord(source?.payload);
    const blockType = asText(block.type, asText(source?.type, "unknown"));
    // Klartext-Absaetze der Projektion: Fallback, wenn kein RichText vorliegt.
    const paragraphs = asArray<unknown>(block.paragraphs).filter((value): value is string => typeof value === "string" && value.trim().length > 0);

    return {
      elementId,
      elementType: asText(source?.type, blockType),
      blockType,
      displayMode: source?.displayMode === "single" ? "single" : "all",
      visibility: visibility(source?.visibility ?? block.visibility, "public"),
      displayOrder: typeof source?.displayOrder === "number" ? source.displayOrder : index,
      ...(placementOf(block.placement ?? payload.placement) ? { placement: placementOf(block.placement ?? payload.placement) } : {}),
      ...(asRecord(block.style ?? payload.style).padding !== undefined || Object.keys(asRecord(block.style ?? payload.style)).length > 0
        ? { style: asRecord(block.style ?? payload.style) as TagRenderElement["style"] }
        : {}),
      slots: asArray<RenderSlot>(block.slots ?? payload.slots),
      ...(block.content && typeof block.content === "object" ? { content: block.content as RichTextContent } : {}),
      options: { ...asRecord(payload.options), ...asRecord(block.options) },
      items: asArray(source?.items).map(itemOf).filter((item): item is TagRenderItem => item !== null),
      ...(asTrimmedText(block.title) ? { title: asTrimmedText(block.title) } : {}),
      ...(asTrimmedText(block.subtitle) ? { subtitle: asTrimmedText(block.subtitle) } : {}),
      ...(asTrimmedText(block.text) ? { text: asTrimmedText(block.text) } : {}),
      ...(asTrimmedText(block.description) ? { description: asTrimmedText(block.description) } : {}),
      ...(paragraphs.length > 0 ? { paragraphs } : {}),
      ...(block.tone !== undefined || blockType === "callout" ? { tone: toneOf(block.tone) } : {}),
      ...(asTrimmedText(block.label) ? { label: asTrimmedText(block.label) } : {}),
      ...(asTrimmedText(block.url) ? { url: asTrimmedText(block.url) } : {}),
      ...(asTrimmedText(block.imageUrl) ? { imageUrl: asTrimmedText(block.imageUrl) } : {}),
      images: asArray(block.images).map(mediaOf).filter((media): media is RenderMedia => media !== null),
      documents: asArray(block.documents).map(documentOf).filter((entry): entry is RenderDocumentLink => entry !== null),
      maintenance: asArray<RenderMaintenanceEntry>(block.maintenance ?? payload.maintenance),
    } as TagRenderElement;
  });

  return result.sort((left, right) => left.displayOrder - right.displayOrder || left.elementId.localeCompare(right.elementId));
}

/** Layout des Dokuments (`view.layout` gewinnt vor `view.vault.layout`). */
export function renderLayout(document: TagRenderDocument): RenderLayout | undefined {
  return document.view?.layout ?? document.view?.vault?.layout;
}

/** Kennzahlen fuer den Diagnosebereich; zaehlt keine nicht gerenderten Elemente mit. */
export function summarizeRenderDocument(
  document: TagRenderDocument,
  elements: TagRenderElement[] = buildRenderElements(document),
): TagRenderSummary {
  return {
    elementCount: elements.length,
    itemCount: elements.reduce((total, element) => total + element.items.length, 0),
    hiddenElementCount: Math.max(0, asArray<ApiTagElement>(document.elements).length - elements.length),
    elementTypes: [...new Set(elements.map((element) => element.elementType))],
    ...(asTrimmedText(document.view?.tag?.displayName) ? { displayName: asTrimmedText(document.view?.tag?.displayName) } : {}),
    ...(asTrimmedText(document.view?.tag?.presentation) ? { presentation: asTrimmedText(document.view?.tag?.presentation) } : {}),
    enabledFeatures: asArray<string>(document.view?.enabledFeatures),
    ...(asTrimmedText(document.schema) ? { schema: asTrimmedText(document.schema) } : {}),
    ...(typeof document.revision === "number" ? { revision: document.revision } : {}),
  };
}