import { createContext, useContext } from "react";
import type { TagRenderItem } from "./types";

/**
 * Laufzeit-Kontext des Renderings: TAG-ID und die Erlaubnis, **nur das betroffene
 * Element** nach einem Upload neu zu laden (Spezifikation §6.1/§8.4).
 *
 * Der Kontext enthält bewusst keine Rechte: Ob hochgeladen, gelöscht oder
 * moderiert werden darf, steht ausschließlich in `element.actions` und kommt
 * damit aus der API.
 */
export interface TagRenderContextValue {
  tagId?: string;
  /** Ersetzt die Items eines Elements lokal (nach Upload/Löschen/Moderation). */
  onItemsChanged?: (elementId: string, items: TagRenderItem[]) => void;
  /** Lädt die Items eines Elements neu (Serverwahrheit, kein Voll-Reload). */
  refreshItems?: (elementId: string) => Promise<void>;
}

export const TagRenderContext = createContext<TagRenderContextValue>({});

export function useTagRenderContext(): TagRenderContextValue {
  return useContext(TagRenderContext);
}
