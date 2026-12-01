import type { ViewBreakpoint, ViewLayout, ViewSpan } from "./types";

/**
 * Raster-Mathematik des Renderers (identisch zu `apps/tag-app/src/features/vault/layout.ts`).
 * Bewusst kopiert, damit `render/**` paketfähig bleibt.
 */

export function breakpointForWidth(width: number): ViewBreakpoint {
  return width < 640 ? "mobile" : width < 1024 ? "tablet" : "desktop";
}

function rem(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? amount * 16 : fallback;
}

export function effectiveColumns(layout: ViewLayout | undefined, width: number): number {
  if (!layout) return 1;
  const breakpoint = breakpointForWidth(width);
  const maximum = Math.max(1, Math.min(12, layout.columns ?? 12));
  const preferred = Math.max(1, Math.min(maximum, layout.responsive?.preferredColumns?.[breakpoint] ?? maximum));
  const minWidth = rem(layout.responsive?.minColumnWidth?.[breakpoint], 18);
  const autoReflow = layout.responsive && "autoReflow" in layout.responsive ? layout.responsive.autoReflow !== false : true;
  const fit = autoReflow ? Math.max(1, Math.floor(width / minWidth)) : preferred;
  return Math.max(1, Math.min(preferred, fit, maximum));
}

/** `grid` ist die Rasterbreite, auf die sich `span` bezieht (12 wie im Template). */
export function effectiveSpan(span: ViewSpan | undefined, columns: number, breakpoint: ViewBreakpoint, grid = 12): number {
  const value = span?.[breakpoint];
  if (!Number.isFinite(value) || !value || value <= 0) return columns;
  return Math.max(1, Math.min(columns, Math.round((value / grid) * columns)));
}

export function layoutGap(gap: ViewLayout["gap"]): number {
  return gap === "sm" ? 8 : gap === "lg" ? 24 : 16;
}

export function containerMaxWidth(layout: ViewLayout | undefined): string {
  const width = layout?.container?.maxWidth;
  return width === "narrow" ? "48rem" : width === "wide" ? "80rem" : "100%";
}

export function placementOrder(order: ViewSpan | undefined, breakpoint: ViewBreakpoint): number | undefined {
  return order?.[breakpoint];
}
