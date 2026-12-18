import type { CSSProperties } from "react";
import type { RenderElementStyle, RenderTheme } from "./types";
import { BRAND_PALETTE } from "./palette";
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
  // Ohne TAG-Theme gilt die Markenpalette (identisch mit den CSS-Tokens).
  const palette = BRAND_PALETTE[dark ? "dark" : "light"].colors;

  return {
    "--tag-bg": color(colors.background, palette.background),
    "--tag-surface": color(colors.surface, palette.surface),
    "--tag-text": color(colors.text, palette.text),
    "--tag-muted": color(colors.mutedText, palette.mutedText),
    "--tag-heading": color(colors.heading, palette.heading),
    "--tag-accent": color(colors.accent, palette.accent),
    "--tag-accent-text": color(colors.accentText, palette.accentText),
    "--tag-border": color(colors.border, palette.border),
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