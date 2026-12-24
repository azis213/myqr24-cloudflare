/**
 * Vertrag des Rendering-Moduls.
 *
 * Das Modul rendert ausschliesslich die Laufzeitprojektion, die
 * `GET /api/v1/tags/{tagId}/content?elements=true&items=true` liefert
 * (`view` + `elements`). Es kennt weder KV, D1 noch Secrets, importiert nichts
 * aus `src/features/**` oder aus dem Designer und ist damit unabhängig
 * verschiebbar (später `packages/tag-content-view`).
 */

export type RenderVisibility = "public" | "shared" | "private" | "ownerOnly";

export type RenderBreakpoint = "mobile" | "tablet" | "desktop";

export type RenderDisplayMode = "single" | "all";

export type RenderItemType = "image" | "document";

export type RenderTone = "info" | "notice" | "safety";

/* ------------------------------------------------------------------ RichText */

export interface RichTextMark {
  type: string;
  href?: string;
  url?: string;
  color?: string;
  fontSize?: string;
  [key: string]: unknown;
}

export interface RichTextRun {
  text?: string;
  type?: string;
  marks?: RichTextMark[];
  [key: string]: unknown;
}

export interface RichTextParagraph {
  type?: string;
  heading?: number;
  runs?: RichTextRun[];
  align?: "start" | "center" | "end";
  indent?: number;
  lineHeight?: number;
  list?: { kind: "ordered" | "unordered"; level: number };
  [key: string]: unknown;
}

export interface RichTextTableCell {
  runs?: RichTextRun[];
  background?: string;
  [key: string]: unknown;
}

export interface RichTextTableRow {
  header?: boolean;
  cells?: RichTextTableCell[];
  [key: string]: unknown;
}

export interface RichTextTable {
  type: "table";
  columns?: Array<{ align?: string; width?: string }>;
  rows?: RichTextTableRow[];
  [key: string]: unknown;
}

export interface RichTextContent {
  /** Altbestand (schemaVersion 1): zusaetzlicher Dokumenttitel. */
  heading?: string;
  paragraphs?: Array<RichTextParagraph | RichTextTable>;
  [key: string]: unknown;
}

/* --------------------------------------------------------- Layout und Theme */

export interface RenderPlacement {
  span?: Partial<Record<RenderBreakpoint, number>>;
  order?: Partial<Record<RenderBreakpoint, number>>;
  minWidth?: string;
  align?: "start" | "stretch" | "center";
  hint?: string;
}

export interface RenderLayout {
  columns?: number;
  gap?: "sm" | "md" | "lg";
  container?: { maxWidth?: "narrow" | "wide" | "full"; padding?: string };
  responsive?: {
    minColumnWidth?: Partial<Record<RenderBreakpoint, string>>;
    preferredColumns?: Partial<Record<RenderBreakpoint, number>>;
    autoReflow?: boolean;
  };
  [key: string]: unknown;
}

export interface RenderTheme {
  colorMode?: "light" | "dark";
  colors?: Record<string, string>;
  typography?: Record<string, string | number>;
  [key: string]: unknown;
}

export interface RenderElementStyle {
  padding?: "none" | "sm" | "md" | "lg";
  background?: { color?: string };
  textColor?: string;
  headingColor?: string;
  align?: "start" | "center";
  [key: string]: unknown;
}

export interface RenderSlot {
  slotId?: string;
  accepts?: string[];
  min?: number;
  max?: number;
  required?: boolean;
  [key: string]: unknown;
}

/* -------------------------------------------------------------------- Items */

/**
 * Ein Item ist ein hochgeladener Inhalt eines Elements. `mediaUrl` ist der
 * API-Pfad derselben Origin (`/api/v1/tags/{tagId}/items/{contentId}/media`);
 * der Client baut keine Adresse selbst und prueft keine Signatur.
 */
export interface TagRenderItem {
  contentId: string;
  type: RenderItemType;
  title?: string | null;
  altText?: string | null;
  filename?: string | null;
  displayOrder?: number;
  createdAt?: string;
  visibility?: RenderVisibility | string;
  mediaUrl?: string;
  /** Vorhandene Medienvarianten; `small` für Kacheln, `medium` für die Großansicht. */
  variants?: { small?: string; medium?: string };
  /** Beitragender (Gästebeiträge): eigenes Item, Freigabestatus. */
  contributor?: { isOwn: boolean; label?: string; state: "pending" | "approved" | "rejected" };
}

/** Servergelieferte Fähigkeiten eines Elements (Spezifikation §8.4). */
export interface RenderElementActions {
  upload?: {
    allowed: boolean;
    afterUpload: "quarantine" | "ready";
    maxItems?: number;
    maxFileSizeMb?: number;
  };
  delete?: { allowed: boolean; ownOnly: boolean };
  moderate?: { allowed: boolean };
}

/** Statisches Bild aus dem Element-Payload (keine Upload-Items). */
export interface RenderMedia {
  id?: string;
  url: string;
  alt: string;
  caption?: string;
  downloadable?: boolean;
}

/** Statisches Dokument aus dem Element-Payload (keine Upload-Items). */
export interface RenderDocumentLink {
  id: string;
  title: string;
  kind?: string;
  url: string;
  description?: string;
  availableLabel?: string;
}

/** Wartungseintrag (Element `maintenance-history`). */
export interface RenderMaintenanceEntry {
  contentId?: string;
  date?: string;
  title?: string;
  technician?: string;
  summary?: string;
  status?: string;
  documentIds?: string[];
  [key: string]: unknown;
}

/* ---------------------------------------------------------------- Dokument */

/** Rohform eines Elements in der API-Antwort (`elements[]`). */
export interface ApiTagElement {
  id: string;
  type: string;
  displayOrder?: number;
  visibility?: RenderVisibility;
  displayMode?: RenderDisplayMode;
  payload?: Record<string, unknown>;
  items?: TagRenderItem[];
  /** Vom Server berechnete Fähigkeiten (Upload/Delete/Moderate). */
  actions?: RenderElementActions;
}

export interface ApiVaultBlock {
  type?: string;
  elementId?: string;
  visibility?: string;
  [key: string]: unknown;
}

export interface TagRenderView {
  tag: {
    id: string;
    displayName?: string;
    presentation?: string;
    /** TAG-Typ: redirect, text, content, lost-found, event; null = undefiniert. */
    tagType?: "redirect" | "text" | "content" | "lost-found" | "event" | null;
    /** Ziel-URL (redirect) oder Anzeigetext (text). */
    tagText?: string;
  };
  vault: { blocks?: ApiVaultBlock[]; layout?: RenderLayout };
  enabledFeatures?: string[];
  theme?: RenderTheme;
  layout?: RenderLayout;
  [key: string]: unknown;
}

/** Vollstaendiges Rendering-Dokument = API-Antwort von `/content`. */
export interface TagRenderDocument {
  schema?: string;
  tagId: string;
  revision?: number;
  view: TagRenderView;
  elements?: ApiTagElement[];
}

/**
 * Normalisiertes Element: Blockfelder aus `view.vault.blocks`, Typ, Anzeigemodus
 * und Items aus `elements[]`. Genau diese Form erwarten die Element-Renderer.
 */
export interface TagRenderElement {
  elementId: string;
  /** Designer-Typ (`hero`, `gallery`, `maintenance-history`, …). */
  elementType: string;
  /** Blocktyp der App-Projektion (`hero`, `gallery`, `notice`, `contact`, …). */
  blockType: string;
  displayMode: RenderDisplayMode;
  visibility: RenderVisibility;
  displayOrder: number;
  placement?: RenderPlacement;
  style?: RenderElementStyle;
  slots: RenderSlot[];
  content?: RichTextContent;
  options: Record<string, unknown>;
  items: TagRenderItem[];
  title?: string;
  subtitle?: string;
  text?: string;
  description?: string;
  tone?: RenderTone;
  label?: string;
  url?: string;
  imageUrl?: string;
  actions?: RenderElementActions;
  images: RenderMedia[];
  documents: RenderDocumentLink[];
  maintenance: RenderMaintenanceEntry[];
  [key: string]: unknown;
}

/** Kennzahlen fuer den Status-/Diagnosebereich der App. */
export interface TagRenderSummary {
  elementCount: number;
  itemCount: number;
  hiddenElementCount: number;
  elementTypes: string[];
  displayName?: string;
  presentation?: string;
  enabledFeatures: string[];
  schema?: string;
  revision?: number;
}