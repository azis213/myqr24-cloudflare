import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { TagRenderDocument, TagRenderItem } from "./types";
import { buildRenderElements, renderLayout, summarizeRenderDocument } from "./document";
import { breakpointForWidth, effectiveColumns, effectiveSpan, gridItemStyle, layoutGap, placementOrder } from "./layout";
import { TagElementRenderer } from "./TagElementRenderer";
import { TagRenderFrame } from "./TagRenderFrame";
import { TagRenderContext } from "./TagRenderContext";
import { loadElementItems } from "../services/tagContentView";

const DEFAULT_WIDTH = 1280;

/**
 * Misst die Breite des Rasters, damit Spalten und Spans ohne CSS-Media-Queries
 * exakt zur Containerbreite passen. Ohne `ResizeObserver` (Testrender, alte
 * Browser) bleibt die Startbreite erhalten.
 */
export function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? DEFAULT_WIDTH : window.innerWidth));

  useEffect(() => {
    const target = ref.current;
    if (!target || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (typeof measured === "number" && measured > 0) setWidth(measured);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

export interface TagContentRendererProps {
  /** Antwort von `GET /api/v1/tags/{tagId}/content?elements=true&items=true`. */
  document: TagRenderDocument;
  /** Optionaler Diagnosebereich unterhalb des Panels. */
  statusSlot?: ReactNode;
  className?: string;
}

/**
 * Rendert ein vollstaendiges TAG-Dokument: Rahmen, Raster und alle Elemente in
 * der Reihenfolge ihrer `displayOrder`.
 */
export function TagContentRenderer({ document, statusSlot, className }: TagContentRendererProps) {
  const { ref, width } = useContainerWidth<HTMLDivElement>();
  // Nur das betroffene Element wird nach Upload/Moderation ersetzt (kein Reload).
  const [itemsByElement, setItemsByElement] = useState<Record<string, TagRenderItem[]>>({});
  const elements = useMemo(
    () => buildRenderElements(document).map((element) =>
      itemsByElement[element.elementId] ? { ...element, items: itemsByElement[element.elementId] } : element),
    [document, itemsByElement],
  );
  const refreshItems = useCallback(async (elementId: string) => {
    const { items } = await loadElementItems(document.tagId, elementId);
    setItemsByElement((previous) => ({ ...previous, [elementId]: items }));
  }, [document.tagId]);
  const contextValue = useMemo(() => ({ tagId: document.tagId, refreshItems }), [document.tagId, refreshItems]);
  const summary = useMemo(() => summarizeRenderDocument(document, elements), [document, elements]);
  const layout = renderLayout(document);
  const breakpoint = breakpointForWidth(width);
  const columns = Math.max(1, Math.min(12, layout?.columns ?? 12));
  const visibleColumns = effectiveColumns(layout, width);

  return (
    <TagRenderFrame document={document} summary={summary} layout={layout} statusSlot={statusSlot}>
      <TagRenderContext.Provider value={contextValue}>
        <div
          className={className ? `tag-panel-grid ${className}` : "tag-panel-grid"}
          data-breakpoint={breakpoint}
          data-columns={visibleColumns}
          ref={ref}
          style={{ gridTemplateColumns: `repeat(${visibleColumns}, minmax(0, 1fr))`, gap: `${layoutGap(layout?.gap)}px` }}
        >
          {elements.map((element, index) => (
            <div
              className="tag-panel-grid-item"
              data-element-id={element.elementId}
              data-element-type={element.elementType}
              key={element.elementId}
              style={gridItemStyle(
                effectiveSpan(element.placement, visibleColumns, breakpoint, columns),
                element.placement?.align,
                element.placement?.minWidth,
                placementOrder(element.placement, breakpoint) ?? index,
              )}
            >
              <TagElementRenderer element={element} />
            </div>
          ))}
          {elements.length === 0 && (
            <p className="empty-state">Für dieses TAG sind noch keine öffentlichen Inhalte veröffentlicht.</p>
          )}
        </div>
      </TagRenderContext.Provider>
    </TagRenderFrame>
  );
}