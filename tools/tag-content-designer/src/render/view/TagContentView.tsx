import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { isVisibleToPrincipal } from "../projection/principal";
import { breakpointForWidth, containerMaxWidth, effectiveColumns, effectiveSpan, layoutGap, placementOrder } from "./layout";
import { BlockBody } from "./blocks";
import { themeVariables, resolveColor } from "./theme";
import type { Principal } from "../projection/types";
import type { ViewActionEvent, ViewBlock, ViewBreakpoint, ViewDocument, ViewItemsByElement, ViewMediaResolver } from "./types";

const PADDING: Record<string, string> = { none: "0", sm: "0.5rem", md: "1rem", lg: "1.5rem" };

function useWidth(explicit: number | undefined, ref: RefObject<HTMLDivElement | null>): number {
  const [measured, setMeasured] = useState(() => explicit ?? (typeof window === "undefined" ? 390 : window.innerWidth));
  useEffect(() => {
    if (explicit !== undefined) return;
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number" && width > 0) setMeasured(width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [explicit, ref]);
  return explicit ?? measured;
}

export interface TagContentViewProps {
  /** Das gespeicherte Laufzeitdokument (`myqr24-tag-content-v3`). */
  document: ViewDocument;
  /** Items je `elementId` (Galerie, Dokumente, Einzelbild, Wartung). */
  items?: ViewItemsByElement;
  /** Löst eine Item-URL auf (signierte URL bzw. Beispieldaten); sonst gilt `item.url`. */
  mediaResolver?: ViewMediaResolver;
  /** Simulierte Breite (Designer). Fehlt sie, wird die Container-Breite gemessen. */
  widthPx?: number;
  /** Simulierte Rolle: filtert Blöcke nach `visibility` (fehlt = keine Filterung). */
  principal?: Principal;
  /** Meldet Aktionswünsche (Upload/Download/Löschen); die Hülle führt sie aus. */
  onAction?: (event: ViewActionEvent) => void;
  className?: string;
}

/**
 * Der **einzige** Laufzeit-Renderer: liest ausschließlich das v3-Dokument
 * (`blocks[]`, `theme`, `layout`, `tag`) und ist frei von Editor-Wissen.
 *
 * Regeln, die hier gelten (und in `view.test.tsx` geprüft werden):
 * - Reihenfolge = Array-Position; `order` nur als Breakpoint-Ausnahme.
 * - `span` fehlt = volle Breite; `visibility` fehlt = öffentlich.
 * - Texte kommen ausschließlich aus `content` (kein `title`/`paragraphs`).
 * - Keine Netzwerkzugriffe: Items und Medien kommen über Props.
 */
export function TagContentView({
  document,
  items,
  mediaResolver,
  widthPx,
  principal,
  onAction,
  className,
}: TagContentViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const width = useWidth(widthPx, rootRef);
  const breakpoint: ViewBreakpoint = breakpointForWidth(width);
  const columns = effectiveColumns(document.layout, width);
  const gap = layoutGap(document.layout?.gap);

  const blocks = useMemo(
    () =>
      document.blocks.filter(
        (block) => !principal || isVisibleToPrincipal(block.visibility ?? "public", principal),
      ),
    [document.blocks, principal],
  );

  const ordered = useMemo(
    () =>
      blocks
        .map((block, index) => ({ block, index }))
        .sort(
          (left, right) =>
            (placementOrder(left.block.order, breakpoint) ?? left.index) -
            (placementOrder(right.block.order, breakpoint) ?? right.index),
        ),
    [blocks, breakpoint],
  );

  return (
    <div
      ref={rootRef}
      className={className ? `tcv ${className}` : "tcv"}
      data-breakpoint={breakpoint}
      data-schema={document.schema}
      style={{ ...themeVariables(document.theme), background: "var(--tcv-bg)", color: "var(--tcv-text)" }}
    >
      <div className="tcv-inner" style={{ maxWidth: containerMaxWidth(document.layout) }}>
        <div className="tcv-grid" style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}>
          {ordered.map(({ block }) =>
            block.type === "divider" ? (
              <hr
                key={block.elementId}
                className="tcv-divider"
                style={{ gridColumn: `span ${effectiveSpan(block.span, columns, breakpoint)}` }}
              />
            ) : (
              <BlockSurface key={block.elementId} block={block} columns={columns} breakpoint={breakpoint} document={document}>
                <BlockBody
                  block={block}
                  document={document}
                  items={items?.[block.elementId] ?? []}
                  mediaResolver={mediaResolver}
                  principal={principal ?? "scanner"}
                  breakpoint={breakpoint}
                  onAction={onAction}
                />
              </BlockSurface>
            ),
          )}
        </div>
        {blocks.length === 0 ? <p className="tcv-empty">Keine sichtbaren Inhalte.</p> : null}
      </div>
    </div>
  );
}

function BlockSurface({
  block,
  columns,
  breakpoint,
  document,
  children,
}: {
  block: ViewBlock;
  columns: number;
  breakpoint: ViewBreakpoint;
  document: ViewDocument;
  children: ReactNode;
}) {
  const style = block.style ?? {};
  const background = style.background?.color
    ? resolveColor(style.background.color, document.theme, "var(--tcv-surface)")
    : "var(--tcv-surface)";
  const headingSource = style.headingColor ?? style.textColor;
  const surface: CSSProperties = {
    gridColumn: `span ${effectiveSpan(block.span, columns, breakpoint)}`,
    alignSelf: style.align === "center" ? "center" : "stretch",
    background,
    padding: PADDING[style.padding ?? "md"] ?? PADDING.md,
    textAlign: style.align === "center" ? "center" : "start",
    ...(style.textColor ? { color: resolveColor(style.textColor, document.theme, "inherit") } : {}),
    // Nur setzen, wenn der Block wirklich eine eigene Überschriftenfarbe hat
    // (sonst würde die Variable auf sich selbst zeigen).
    ...(headingSource ? { ["--tcv-heading" as string]: resolveColor(headingSource, document.theme, "var(--tcv-heading)") } : {}),
  };
  return (
    <section className="tcv-block" data-type={block.type} data-element-id={block.elementId} style={surface}>
      {children}
    </section>
  );
}
