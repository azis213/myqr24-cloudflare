import type { CSSProperties } from "react";
import type { RenderBreakpoint, RenderLayout, RenderPlacement } from "./types";

export function breakpointForWidth(width: number): RenderBreakpoint {
  return width < 640 ? "mobile" : width < 1024 ? "tablet" : "desktop";
}

function rem(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? amount * 16 : fallback;
}

/** Sichtbare Spalten des Rasters fuer die aktuelle Containerbreite. */
export function effectiveColumns(layout: RenderLayout | undefined, width: number): number {
  if (!layout) return 1;
  const breakpoint = breakpointForWidth(width);
  const maximum = Math.max(1, Math.min(12, layout.columns ?? 12));
  const preferred = Math.max(1, Math.min(maximum, layout.responsive?.preferredColumns?.[breakpoint] ?? maximum));
  const minWidth = rem(layout.responsive?.minColumnWidth?.[breakpoint], 18);
  const autoReflow = layout.responsive?.autoReflow !== false;
  const fit = autoReflow ? Math.max(1, Math.floor(width / minWidth)) : preferred;
  return Math.max(1, Math.min(preferred, fit, maximum));
}

/** Spaltenbreite eines Elements; ohne Angabe volle Breite. */
export function effectiveSpan(
  placement: RenderPlacement | undefined,
  columns: number,
  breakpoint: RenderBreakpoint,
  grid = 12,
): number {
  const span = placement?.span?.[breakpoint];
  if (!Number.isFinite(span) || !span || span <= 0) return columns;
  return Math.max(1, Math.min(columns, Math.round((span / grid) * columns)));
}

export function layoutGap(gap: RenderLayout["gap"]): number {
  return gap === "sm" ? 8 : gap === "lg" ? 24 : 16;
}

export function containerMaxWidth(layout: RenderLayout | undefined): string {
  const width = layout?.container?.maxWidth;
  return width === "narrow" ? "48rem" : width === "wide" ? "80rem" : "100%";
}

export function placementOrder(placement: RenderPlacement | undefined, breakpoint: RenderBreakpoint): number | undefined {
  const order = placement?.order?.[breakpoint];
  return typeof order === "number" && Number.isFinite(order) ? order : undefined;
}

/** Grid-Platzierung eines Elements inklusive `minWidth`-Schutz. */
export function gridItemStyle(
  span: number,
  align?: RenderPlacement["align"],
  minWidth?: string,
  order?: number,
): CSSProperties {
  return {
    gridColumn: `span ${span}`,
    ...(minWidth && /^\d{1,3}(?:\.\d)?rem$/.test(minWidth) ? { minWidth } : {}),
    ...(typeof order === "number" ? { order } : {}),
    alignSelf: align === "start" ? "start" : align === "center" ? "center" : "stretch",
  };
}