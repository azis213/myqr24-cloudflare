/**
 * Eingabevertrag des Laufzeit-Renderers (`view/`).
 *
 * Bewusst eigene, strukturelle Typen: Der Renderer darf nichts aus `domain/`
 * importieren (Architektur-Test), damit er später unverändert in die TAG-App
 * wandern kann. Die Typen beschreiben genau das v3-Dokument aus
 * `projection/v3.ts`.
 */

export type ViewJson = Record<string, unknown>;

export type ViewVisibility = "public" | "shared" | "private" | "ownerOnly";

export type ViewBreakpoint = "mobile" | "tablet" | "desktop";

/** Laufzeit-Rollen (`scanner` = öffentlich, `guest` = PIN/Login, `owner`). */
export type ViewPrincipal = "scanner" | "guest" | "owner";

/** Filter-Chips der Item-Leiste. */
export type ViewItemFilter = "all" | "mine";
/** Sortierung/Gruppierung der Item-Leiste. */
export type ViewItemOrder = "latest" | "person";
/** Darstellung: `grid`/`timeline` (Galerie), `list`/`icons`/`timeline` (Dokumente). */
export type ViewItemLayout = "grid" | "timeline" | "list" | "icons";
export type ViewItemGrouping = "hour" | "day" | "none";

export interface ViewToolbar {
  filters?: ViewItemFilter[];
  orders?: ViewItemOrder[];
  defaultFilter?: ViewItemFilter;
  defaultOrder?: ViewItemOrder;
}

/** Optionen aus `payload` (nur Galerie und Dokumentenliste nutzen sie). */
export interface ViewItemOptions {
  toolbar?: ViewToolbar;
  layout?: ViewItemLayout;
  groupBy?: ViewItemGrouping;
  columns?: Partial<Record<ViewBreakpoint, number>>;
  showCounts?: boolean;
}

/**
 * Aktionsregel aus `element.actions`. Fehlt `principals`, gilt die Aktion für
 * alle Rollen; `enabled: true` ist Voraussetzung.
 */
export interface ViewActionRule {
  enabled?: boolean;
  principals?: ViewPrincipal[];
  acceptedTypes?: string[];
  maxItemsPerPrincipal?: number;
  maxFileSizeMb?: number;
  afterUpload?: "quarantine" | "ready";
  guestScope?: "ownOnly";
}

export interface ViewActions {
  upload?: ViewActionRule;
  download?: ViewActionRule;
  delete?: ViewActionRule;
}

export type ViewActionKind = "upload" | "delete" | "download";

/** Was der Renderer meldet; die Hülle entscheidet, was passiert (Upload, Simulation). */
export interface ViewActionEvent {
  kind: ViewActionKind;
  elementId: string;
  contentId?: string;
  acceptedTypes?: string[];
  maxItemsPerPrincipal?: number;
  maxFileSizeMb?: number;
}

export interface ViewRun {
  text: string;
  marks?: Array<{ type: string }>;
  color?: string;
  background?: string;
  fontSize?: number;
  fontFamily?: string;
  link?: { href?: string };
}

export interface ViewParagraph {
  runs?: ViewRun[];
  heading?: number;
  align?: string;
  lineHeight?: number;
  indent?: number;
  list?: { kind: "bullet" | "ordered"; level: number };
}

export interface ViewCell {
  runs?: ViewRun[];
  background?: string;
}

export interface ViewTable {
  type: "table";
  columns?: Array<{ align?: string }>;
  rows?: Array<{ header?: boolean; cells?: ViewCell[] }>;
  border?: { color?: string; style?: string; width?: number };
}

export type ViewContentBlock = ViewParagraph | ViewTable;

export interface ViewContent {
  /** Altbestand (schemaVersion 1); wird als Überschrift 3 gerendert. */
  heading?: string;
  paragraphs?: ViewContentBlock[];
}

export interface ViewSlot {
  slotId: string;
  accepts?: string[];
  min?: number;
  max?: number;
  required?: boolean;
}

export interface ViewItems {
  mode: "none" | "dynamic";
  slotIds?: string[];
}

export interface ViewStyle {
  background?: { color?: string };
  headingColor?: string;
  textColor?: string;
  padding?: "none" | "sm" | "md" | "lg";
  align?: "start" | "center";
}

/** Span/Order je Breakpoint; fehlende Werte fallen auf die Defaults zurück. */
export type ViewSpan = Partial<Record<ViewBreakpoint, number>>;

export interface ViewBlock {
  elementId: string;
  type: string;
  /** Fehlt = `public` (Publisher schreibt Nicht-Öffentliches immer). */
  visibility?: ViewVisibility;
  /** Fehlt = volle Breite. */
  span?: ViewSpan;
  /** Fehlt = Position im `blocks`-Array. */
  order?: ViewSpan;
  payload?: ViewJson;
  content?: ViewContent;
  style?: ViewStyle;
  /** Fehlt = `{ mode: "none" }`. */
  items?: ViewItems;
  slots?: ViewSlot[];
  actions?: ViewActions;
}

export interface ViewTheme {
  colorMode?: "light" | "dark";
  colors?: Record<string, unknown>;
  typography?: Record<string, unknown>;
}

export interface ViewLayout {
  columns?: number;
  gap?: "sm" | "md" | "lg";
  container?: { maxWidth?: "narrow" | "wide" | "full"; padding?: string };
  responsive?: {
    autoReflow?: boolean;
    minColumnWidth?: Partial<Record<ViewBreakpoint, string>>;
    preferredColumns?: Partial<Record<ViewBreakpoint, number>>;
  };
}

export interface ViewTag {
  id?: string;
  displayName?: string;
  presentation?: string;
  features?: string[];
}

/** Das gespeicherte Laufzeitdokument (`myqr24-tag-content-v3`). */
export interface ViewDocument {
  schema: string;
  revision?: number;
  tag?: ViewTag;
  theme?: ViewTheme;
  layout?: ViewLayout;
  blocks: ViewBlock[];
}

/** Ein Element-Item (Bild, Dokument oder Wartungseintrag) aus D1 bzw. Beispieldaten. */
export interface ViewItem {
  id: string;
  kind: "image" | "document" | "maintenance";
  url?: string;
  title?: string;
  alt?: string;
  caption?: string;
  description?: string;
  availableLabel?: string;
  downloadable?: boolean;
  /** Aufnahme-/Upload-Zeitpunkt (ISO); Basis für Sortierung und Zeitleiste. */
  createdAt?: string;
  /** Beitragender (Person) – fehlt, solange die tag-api kein Eigentum kennt. */
  contributor?: ViewItemContributor;
  date?: string;
  summary?: string;
  technician?: string;
  status?: "done" | "open";
}

export interface ViewItemContributor {
  label?: string;
  /** Markiert Beiträge der simulierten bzw. angemeldeten Person („Meine"). */
  isOwn?: boolean;
  /** `pending` = wartet auf Freigabe (`afterUpload: quarantine`). */
  state?: "ready" | "pending";
}

/** Items je `elementId`; fehlt ein Eintrag, rendert der Block seinen Leerzustand. */
export type ViewItemsByElement = Record<string, ViewItem[] | undefined>;

export type ViewMediaResolver = (item: ViewItem) => string | undefined;
