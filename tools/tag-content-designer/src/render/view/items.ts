import type {
  ViewActionEvent,
  ViewActionKind,
  ViewActionRule,
  ViewActions,
  ViewBlock,
  ViewBreakpoint,
  ViewItem,
  ViewItemFilter,
  ViewItemGrouping,
  ViewItemLayout,
  ViewItemOptions,
  ViewItemOrder,
  ViewPrincipal,
} from "./types";

/**
 * Reine Item-Logik des Renderers: Optionen aus `payload`, Rollenprüfung der
 * Aktionen, Filter, Sortierung und Gruppierung.
 *
 * Hier gibt es kein React und keine versteckten Zeitabhängigkeiten – die
 * Gruppierung ist damit testbar.
 */

export const DEFAULT_LAYOUT: Record<"gallery" | "documents", ViewItemLayout> = {
  gallery: "grid",
  documents: "list",
};
export const DEFAULT_GROUPING: ViewItemGrouping = "day";
export const DEFAULT_COLUMNS: Record<ViewBreakpoint, number> = { mobile: 2, tablet: 3, desktop: 4 };

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const FILTERS: ViewItemFilter[] = ["all", "mine"];
const ORDERS: ViewItemOrder[] = ["latest", "person"];
const GROUPINGS: ViewItemGrouping[] = ["hour", "day", "none"];
const LAYOUTS: ViewItemLayout[] = ["grid", "timeline", "list", "icons"];

function tokenList<T extends string>(value: unknown, allowed: T[]): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries = value.filter(
    (entry): entry is T => typeof entry === "string" && (allowed as string[]).includes(entry),
  );
  return entries.length > 0 ? entries : undefined;
}

export interface ResolvedItemOptions {
  toolbar: Required<NonNullable<ViewItemOptions["toolbar"]>>;
  layout: ViewItemLayout;
  groupBy: ViewItemGrouping;
  columns: Partial<Record<ViewBreakpoint, number>>;
  showCounts: boolean;
}

/** Liest die Item-Optionen aus `payload`; unbekannte/fehlende Werte fallen auf Defaults. */
export function itemOptions(block: ViewBlock): ResolvedItemOptions {
  const payload = isObject(block.payload) ? block.payload : {};
  const toolbarSource = isObject(payload.toolbar) ? payload.toolbar : {};
  const fallbackLayout: ViewItemLayout = block.type === "documents" ? DEFAULT_LAYOUT.documents : DEFAULT_LAYOUT.gallery;

  const filters = tokenList(toolbarSource.filters, FILTERS) ?? ["all"];
  const orders = tokenList(toolbarSource.orders, ORDERS) ?? ["latest"];
  const layout = tokenList([payload.layout], LAYOUTS)?.[0] ?? fallbackLayout;
  const groupBy = tokenList([payload.groupBy], GROUPINGS)?.[0] ?? DEFAULT_GROUPING;

  const columnsSource = isObject(payload.columns) ? payload.columns : {};
  const columns: Partial<Record<ViewBreakpoint, number>> = {};
  for (const breakpoint of ["mobile", "tablet", "desktop"] as const) {
    const value = columnsSource[breakpoint];
    if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6) columns[breakpoint] = value;
  }

  const requestedFilter = toolbarSource.defaultFilter as ViewItemFilter;
  const defaultFilter = filters.includes(requestedFilter) ? requestedFilter : filters[0];
  const requestedOrder = toolbarSource.defaultOrder as ViewItemOrder;
  const defaultOrder = orders.includes(requestedOrder) ? requestedOrder : orders[0];

  return {
    toolbar: { filters, orders, defaultFilter, defaultOrder },
    layout,
    groupBy,
    columns,
    showCounts: payload.showCounts !== false,
  };
}

export function columnsFor(
  columns: Partial<Record<ViewBreakpoint, number>>,
  breakpoint: ViewBreakpoint,
): number {
  return columns[breakpoint] ?? DEFAULT_COLUMNS[breakpoint];
}

/**
 * Rollenprüfung ohne Eigenbesitz: „darf diese Rolle die Aktion grundsätzlich?"
 * (`guestScope: "ownOnly"` wird hier bewusst nicht geprüft – es gilt je Item.)
 */
export function actionEnabled(rule: ViewActionRule | undefined, principal: ViewPrincipal): boolean {
  if (!rule || rule.enabled !== true) return false;
  const principals = rule.principals;
  if (Array.isArray(principals) && principals.length > 0 && !principals.includes(principal)) return false;
  return true;
}

/**
 * Rollenprüfung einer Aktionsregel. `enabled` muss true sein; fehlt `principals`,
 * gilt die Aktion für alle Rollen. `guestScope: "ownOnly"` verlangt ein eigenes
 * Item (heute nur aus Beispieldaten bekannt).
 */
export function actionAllowed(
  rule: ViewActionRule | undefined,
  principal: ViewPrincipal,
  options: { isOwn?: boolean } = {},
): boolean {
  if (!actionEnabled(rule, principal)) return false;
  if (rule?.guestScope === "ownOnly" && options.isOwn !== true) return false;
  return true;
}

/** Welche Aktionen der Block für diese Rolle überhaupt anbietet (ohne Item-Bezug). */
export function visibleActions(actions: ViewActions | undefined, principal: ViewPrincipal): ViewActionKind[] {
  const kinds: ViewActionKind[] = [];
  if (actionEnabled(actions?.upload, principal)) kinds.push("upload");
  if (actionEnabled(actions?.download, principal)) kinds.push("download");
  if (actionEnabled(actions?.delete, principal)) kinds.push("delete");
  return kinds;
}

/** Ereignis für die Hülle – enthält die Grenzen aus der Regel. */
export function actionEvent(block: ViewBlock, kind: ViewActionKind, contentId?: string): ViewActionEvent {
  const rule = block.actions?.[kind];
  return {
    kind,
    elementId: block.elementId,
    ...(contentId ? { contentId } : {}),
    ...(rule?.acceptedTypes ? { acceptedTypes: rule.acceptedTypes } : {}),
    ...(typeof rule?.maxItemsPerPrincipal === "number" ? { maxItemsPerPrincipal: rule.maxItemsPerPrincipal } : {}),
    ...(typeof rule?.maxFileSizeMb === "number" ? { maxFileSizeMb: rule.maxFileSizeMb } : {}),
  };
}

/** „Meine" nur anbieten, wenn mindestens ein Item als eigenes markiert ist. */
export function availableFilters(filters: ViewItemFilter[], items: ViewItem[]): ViewItemFilter[] {
  return filters.filter((filter) => filter !== "mine" || items.some((item) => item.contributor?.isOwn === true));
}

export function applyFilter(items: ViewItem[], filter: ViewItemFilter): ViewItem[] {
  return filter === "mine" ? items.filter((item) => item.contributor?.isOwn === true) : items;
}

const timestamp = (item: ViewItem): number => {
  const value = item.createdAt ?? item.date;
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
};

/** Neueste zuerst; Items ohne Zeitstempel rutschen nach hinten. */
export function sortByLatest(items: ViewItem[]): ViewItem[] {
  return [...items].sort((left, right) => timestamp(right) - timestamp(left));
}

export interface ViewItemGroup {
  /** Stabiler Schlüssel (`2026-06-13T18`, Personenname, `all`). */
  key: string;
  label: string;
  items: ViewItem[];
}

const PERSON_UNKNOWN = "Ohne Angabe";

const dayFormat = (date: Date) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long" }).format(date);
const timeFormat = (date: Date) => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(date);

/**
 * Gruppen für die Anzeige:
 * - `order: "person"` → nach Beitragenden (unabhängig vom Layout),
 * - `layout: "timeline"` → nach Zeit (`hour` = „13. Juni · 18:00", `day` = „13. Juni"),
 * - sonst eine Gruppe ohne Kopf.
 */
export function groupItems(
  items: ViewItem[],
  options: { layout: ViewItemLayout; groupBy: ViewItemGrouping; order: ViewItemOrder },
): ViewItemGroup[] {
  const sorted = sortByLatest(items);

  if (options.order === "person") {
    const groups: ViewItemGroup[] = [];
    for (const item of sorted) {
      const label = item.contributor?.label?.trim() || PERSON_UNKNOWN;
      const group = groups.find((entry) => entry.label === label);
      if (group) group.items.push(item);
      else groups.push({ key: `person:${label}`, label, items: [item] });
    }
    return groups;
  }

  if (options.layout !== "timeline" || options.groupBy === "none") {
    return sorted.length > 0 ? [{ key: "all", label: "", items: sorted }] : [];
  }

  const groups: ViewItemGroup[] = [];
  for (const item of sorted) {
    const value = item.createdAt ?? item.date;
    const parsed = value ? new Date(value) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      const fallback = groups.find((entry) => entry.key === "unknown");
      if (fallback) fallback.items.push(item);
      else groups.push({ key: "unknown", label: "Ohne Datum", items: [item] });
      continue;
    }
    const key = options.groupBy === "hour"
      ? `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}T${String(parsed.getHours()).padStart(2, "0")}`
      : `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
    const label = options.groupBy === "hour"
      ? `${dayFormat(parsed)} · ${timeFormat(parsed)}`
      : dayFormat(parsed);
    const group = groups.find((entry) => entry.key === key);
    if (group) group.items.push(item);
    else groups.push({ key, label, items: [item] });
  }
  return groups;
}

/** „1 Foto" / „12 Fotos" bzw. „1 Dokument" / „3 Dokumente". */
export function countLabel(count: number, kind: "image" | "document"): string {
  if (kind === "image") return count === 1 ? "1 Foto" : `${count} Fotos`;
  return count === 1 ? "1 Dokument" : `${count} Dokumente`;
}

/** Datei-Auswahl für `<input type="file">` aus den erlaubten Medientypen. */
export function acceptFor(acceptedTypes: string[] | undefined): string | undefined {
  if (!acceptedTypes || acceptedTypes.length === 0) return undefined;
  const map: Record<string, string> = {
    image: "image/jpeg,image/png,image/gif,image/webp",
    document: "application/pdf,text/plain",
    audio: "audio/*",
  };
  const values = acceptedTypes.map((entry) => map[entry]).filter((entry): entry is string => !!entry);
  return values.length > 0 ? values.join(",") : undefined;
}

/** Endungs-Allowlist der tag-api (`items.ts`: jpg/png/gif/webp/pdf/txt). */
export function isUploadCandidate(name: string, acceptedTypes?: string[]): boolean {
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  const images = ["jpg", "jpeg", "png", "gif", "webp"];
  const documents = ["pdf", "txt"];
  if (acceptedTypes && acceptedTypes.length > 0) {
    return acceptedTypes.some((type) =>
      type === "image" ? images.includes(extension) : type === "document" ? documents.includes(extension) : false,
    );
  }
  return [...images, ...documents].includes(extension);
}

/** Nur `https://` oder absolute Pfade – keine `javascript:`/`data:`-URLs. */
export function safeMediaUrl(value: unknown): string | undefined {
  return typeof value === "string" &&
    (/^https:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//")))
    ? value
    : undefined;
}

/** Medien-URL eines Items: `mediaResolver` (signiert/Proxy) vor der gespeicherten URL. */
export function itemUrl(item: ViewItem, resolver?: (item: ViewItem) => string | undefined): string | undefined {
  return safeMediaUrl(resolver?.(item)) ?? safeMediaUrl(item.url);
}
