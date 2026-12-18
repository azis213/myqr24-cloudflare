/**
 * Gemeinsame Typen der home-app.
 *
 * Die Seite wird zur Build-Zeit gerendert; alle Werte kommen aus
 * `.env.<env>` bzw. aus `content.ts`. Die Typen halten Render-Funktionen und
 * Daten zusammen, damit `tsc --noEmit` Tippfehler vor dem Deploy findet.
 */

export interface Operator {
  name: string;
  address: string;
  email: string;
  phone: string;
  vatId: string;
}

export interface Site {
  env: string;
  isStaging: boolean;
  siteUrl: string;
  accountBaseUrl: string;
  appBaseUrl: string;
  callbackUrl: string;
  appTagsUrl: string;
  scanBaseUrl: string;
  exampleTagId: string;
  exampleTagUrl: string;
  noindex: boolean;
  langs: string[];
  buildDate: string;
  operator: Operator;
}

/** Gehashte Pfade der gebündelten Ressourcen (`/assets/site.<hash>.css|js`). */
export interface AssetPaths {
  css: string;
  js: string;
}

export interface Page {
  /** Öffentlicher Pfad; `/de/preise` wird zu `dist/de/preise/index.html`. */
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
  bodyClass?: string;
  headExtra?: string;
  render(site: Site): string | Promise<string>;
}

export interface SectionOptions {
  id?: string;
  /** Kapitelnummer wie im Brand-Sheet (`01`, `02`, …); leer = keine Nummer. */
  index?: string;
  eyebrow?: string;
  title?: string;
  lead?: string;
  content?: string;
  tone?: string;
  level?: 1 | 2;
}

export interface LayoutOptions {
  site: Site;
  path: string;
  title: string;
  description: string;
  body: string;
  bodyClass?: string;
  scripts?: boolean;
  noindex?: boolean;
  headExtra?: string;
  assets?: AssetPaths;
}

export interface CardItem {
  title: string;
  text: string;
  /** Optionales Label, z. B. „14 Tage testbar". */
  test?: string;
  /** Optionaler Zähler für nummerierte Karten. */
  n?: string | number;
}

export interface AuthLinkOptions {
  className: string;
  label: string;
}
