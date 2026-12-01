import type { Principal, TagContentDocument, TemplateElement } from "../domain/types";
import {
  galleryItems,
  maintenanceEntriesFor,
  resolveSlotDocuments,
  resolveSlotMedia,
  type SampleDocument,
  type SampleMedia,
  type TagSample,
} from "../preview/sample";
import type { ViewItem, ViewItemsByElement } from "../render/view";

/**
 * Brücke zwischen Beispieldaten (`preview/sample`, Editor-Kontext) und dem
 * Laufzeit-Renderer (`render/view`).
 *
 * Der Adapter liegt bewusst im UI-Layer: `render/**` darf nichts aus
 * `preview/` oder `domain/` importieren, damit es paketfähig bleibt.
 */

const mediaItem = (media: SampleMedia): ViewItem => ({
  id: media.contentId,
  kind: "image",
  url: media.variants.thumb,
  alt: media.alt,
  ...(media.caption ? { caption: media.caption } : {}),
});

const documentItem = (document: SampleDocument): ViewItem => ({
  id: document.contentId,
  kind: "document",
  title: document.title,
  ...(document.kind ? { description: document.kind } : {}),
  ...(document.availableLabel ? { availableLabel: document.availableLabel } : {}),
  ...(document.variant ? { url: document.variant } : {}),
});

function itemsFor(element: TemplateElement, sample: TagSample, principal: Principal): ViewItem[] {
  switch (element.elementType) {
    case "gallery":
      return galleryItems(element, sample, principal).map((entry) => mediaItem(entry.media));
    case "documents":
      return resolveSlotDocuments(element, "documents", sample).map(documentItem);
    case "image":
      return resolveSlotMedia(element, "image", sample).slice(0, 1).map(mediaItem);
    case "document":
      return resolveSlotDocuments(element, "document", sample).slice(0, 1).map(documentItem);
    case "maintenance-history":
      return maintenanceEntriesFor(element, sample).map((entry) => ({
        id: entry.contentId,
        kind: "maintenance",
        title: entry.title,
        date: entry.date,
        ...(entry.summary ? { summary: entry.summary } : {}),
        ...(entry.technician ? { technician: entry.technician } : {}),
        ...(entry.status ? { status: entry.status } : {}),
      }));
    case "finder-form":
    case "finder-notice":
    case "contact-channel":
      return (element.slots ?? []).flatMap((slot) => resolveSlotMedia(element, slot.slotId, sample)).map(mediaItem);
    default:
      return [];
  }
}

/** Items je Element für die Ausgabe-Vorschau (leere Elemente fallen weg). */
export function sampleItems(
  doc: TagContentDocument,
  sample: TagSample | null | undefined,
  principal: Principal,
): ViewItemsByElement {
  if (!sample) return {};
  const result: ViewItemsByElement = {};
  for (const element of doc.elements) {
    const items = itemsFor(element, sample, principal);
    if (items.length > 0) result[element.elementId] = items;
  }
  return result;
}
