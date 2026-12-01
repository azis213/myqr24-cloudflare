import type { CSSProperties } from "react";
import type { ViewTheme } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;
const SAFE_FONT = /^[\w ,'-]{1,80}$/;

/**
 * Löst einen Farbwert auf: Hex bleibt Hex, ein Token-Name (`surface`, `accent`, …)
 * wird aus den Theme-Farben aufgelöst, alles andere fällt auf den Default zurück.
 */
export function resolveColor(value: string | undefined, theme: ViewTheme | undefined, fallback: string): string {
  if (!value) return fallback;
  if (value.startsWith("#")) return HEX.test(value) ? value : fallback;
  const token = theme?.colors?.[value];
  return typeof token === "string" && HEX.test(token) ? token : fallback;
}

/**
 * Theme-Token → CSS-Variablen (`--tcv-*`).
 *
 * Alle Werte werden geprüft (Hex-Farbe, Zahlbereiche, Schriftname), damit ein
 * fehlerhaftes Dokument keine CSS-Injektion erzeugen kann.
 */
export function themeVariables(theme: ViewTheme | undefined): CSSProperties {
  const colors = theme?.colors ?? {};
  const color = (name: string, fallback: string) => {
    const value = colors[name];
    return typeof value === "string" && HEX.test(value) ? value : fallback;
  };
  const typography = theme?.typography ?? {};
  const dark = theme?.colorMode === "dark";
  const font =
    typeof typography.fontFamily === "string" && SAFE_FONT.test(typography.fontFamily) ? typography.fontFamily : undefined;

  return {
    "--tcv-bg": color("background", dark ? "#17211b" : "#f5f7f3"),
    "--tcv-surface": color("surface", dark ? "#222e26" : "#ffffff"),
    "--tcv-text": color("text", dark ? "#edf4ee" : "#1c2820"),
    "--tcv-muted": color("mutedText", dark ? "#bac8bd" : "#59675f"),
    "--tcv-heading": color("heading", dark ? "#ffffff" : "#12372a"),
    "--tcv-accent": color("accent", "#24543e"),
    "--tcv-accent-text": color("accentText", "#ffffff"),
    "--tcv-border": color("border", dark ? "#49594d" : "#dbe1da"),
    "--tcv-heading-scale":
      typeof typography.headingScale === "number" && typography.headingScale >= 0.8 && typography.headingScale <= 1.5
        ? typography.headingScale
        : 1,
    "--tcv-body-size":
      typeof typography.bodySize === "number" && typography.bodySize >= 12 && typography.bodySize <= 24
        ? `${typography.bodySize}px`
        : "1rem",
    "--tcv-line-height":
      typeof typography.lineHeight === "number" && typography.lineHeight >= 1 && typography.lineHeight <= 2
        ? typography.lineHeight
        : 1.6,
    ...(font ? { fontFamily: font } : {}),
  } as CSSProperties;
}
