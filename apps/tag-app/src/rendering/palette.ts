/**
 * Markenpalette der TAG-Darstellung.
 *
 * Die Werte sind identisch mit den CSS-Tokens in `src/styles.css` und mit
 * `docs/50-Design/app-design/tokens.md`. TAG-Themes aus Nutzdaten überschreiben
 * sie zur Laufzeit (`themeVariables`); eigene TAG-Paletten kommen später als
 * Presets dazu und ändern das App-Chrome nicht.
 */
export interface PaletteColors {
  background: string;
  surface: string;
  text: string;
  mutedText: string;
  heading: string;
  accent: string;
  accentText: string;
  border: string;
}

export interface Palette {
  colors: PaletteColors;
}

export const BRAND_PALETTE: { light: Palette; dark: Palette } = {
  light: {
    colors: {
      background: "#F4F7FC",
      surface: "#FFFFFF",
      text: "#0F1B2D",
      mutedText: "#5A6B84",
      heading: "#0A2540",
      accent: "#0066FF",
      accentText: "#FFFFFF",
      border: "#DCE4F0",
    },
  },
  dark: {
    colors: {
      background: "#081726",
      surface: "#0F2438",
      text: "#E6EEF8",
      mutedText: "#A9BACF",
      heading: "#FFFFFF",
      accent: "#338BFF",
      accentText: "#04121F",
      border: "#24384F",
    },
  },
};
