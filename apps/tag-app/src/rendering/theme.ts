import type { CSSProperties } from "react";
import type { RenderElementStyle, RenderTheme } from "./types";
import { isHexColor, asFiniteNumber } from "./values";

/** Innenabstand je Element-Stil (`style.padding`). */
export const PADDING: Record<NonNullable<RenderElementStyle["padding"]>, string> = {
  none: "0",
  sm: "0.75rem",
  md: "1.25rem",
  lg: "2rem",
};

function color(value: unknown, fallback: string): string {
  return isHexColor(value) ? value : fallback;
}

/**
 * Theme-Farben als CSS-Variablen. Die Namen `--tag-*` sind identisch mit dem
 * bestehenden Stylesheet, damit ein TAG-Theme ohne Änderung der App-Farben
 * wirkt.
 */
export function themeVariables(theme: RenderTheme | undefined): CSSProperties {
  const colors = theme?.colors ?? {};
  const dark = theme?.colorMode === "dark";
  const typography = theme?.typography ?? {};
  const font = typeof typography.fontFamily === "string" && /^[\w ,'-]{1,80}$/.test(typography.fontFamily)
    ? typography.fontFamily
    : undefined;
  const headingScale = asFiniteNumber(typography.headingScale);
  const bodySize = asFiniteNumber(typography.bodySize);
  const lineHeight = asFiniteNumber(typography.lineHeight);

  return {
    "--tag-bg": color(colors.background, dark ? "#17211b" : "#f5f7f3"),
    "--tag-surface": color(colors.surface, dark ? "#222e26" : "#ffffff"),
    "--tag-text": color(colors.text, dark ? "#edf4ee" : "#1c2820"),
    "--tag-muted": color(colors.mutedText, dark ? "#bac8bd" : "#59675f"),
    "--tag-heading": color(colors.heading, dark ? "#ffffff" : "#12372a"),
    "--tag-accent": color(colors.accent, "#24543e"),
    "--tag-accent-text": color(colors.accentText, "#ffffff"),
    "--tag-border": color(colors.border, dark ? "#49594d" : "#dbe1da"),
    "--tag-heading-scale": headingScale && headingScale >= 0.8 && headingScale <= 1.5 ? headingScale : 1,
    "--tag-body-size": bodySize && bodySize >= 12 && bodySize <= 24 ? `${bodySize}px` : "1rem",
    "--tag-line-height": lineHeight && lineHeight >= 1 && lineHeight <= 2 ? lineHeight : 1.6,
    ...(font ? { fontFamily: font } : {}),
  } as CSSProperties;
}

/**
 * Innenabstand, Hintergrund und Textfarbe eines einzelnen Elements. Nicht
 * gesetzte Werte bleiben offen, damit das Stylesheet greift.
 */
export function elementSurfaceStyle(style: RenderElementStyle | undefined): CSSProperties {
  const result: CSSProperties = {};
  if (style?.padding && style.padding in PADDING) result.padding = PADDING[style.padding];
  if (isHexColor(style?.background?.color)) result.background = style.background.color;
  if (isHexColor(style?.textColor)) result.color = style.textColor;
  if (style?.align === "center") result.textAlign = "center";
  return result;
}

/** Überschriftenfarbe eines Elements, falls das Template sie vorgibt. */
export function headingStyle(style: RenderElementStyle | undefined): CSSProperties {
  return isHexColor(style?.headingColor) ? { color: style.headingColor } : {};
}