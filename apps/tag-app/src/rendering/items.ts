import type { RenderDisplayMode, RenderItemType, RenderSlot, TagRenderItem } from "./types";
import { asArray } from "./values";

/**
 * Items eines Elements in Anzeigereihenfolge.
 *
 * `displayMode === "single"` (Bild/Dokument) zeigt genau ein Item: das zuletzt
 * hochgeladene. `all` zeigt alle, sortiert nach `displayOrder` und danach nach
 * Upload-Zeitpunkt.
 */
export function selectItems(
  items: TagRenderItem[],
  type: RenderItemType,
  displayMode: RenderDisplayMode,
): TagRenderItem[] {
  const matching = asArray<TagRenderItem>(items).filter((item) => item && item.type === type);
  const sorted = matching.slice().sort((left, right) => {
    const leftOrder = typeof left.displayOrder === "number" ? left.displayOrder : 0;
    const rightOrder = typeof right.displayOrder === "number" ? right.displayOrder : 0;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return (right.createdAt ?? "").localeCompare(left.createdAt ?? "");
  });
  return displayMode === "single" ? sorted.slice(0, 1) : sorted;
}

/** Maximale Anzahl Items, die das Template fuer einen Slot erlaubt. */
export function slotCapacity(slots: RenderSlot[], accepts: string, fallback: number): number {
  const match = asArray<RenderSlot>(slots).find((slot) => asArray<string>(slot.accepts).includes(accepts));
  const max = match?.max;
  return typeof max === "number" && Number.isFinite(max) ? Math.max(1, Math.min(24, max)) : fallback;
}