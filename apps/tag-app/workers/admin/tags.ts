/**
 * „Meine Tags" (Umsetzungsplan T3, Spezifikation §5).
 *
 * Eine Antwort enthält alles, was die Liste braucht: Zeilen, Gruppenzähler und
 * den Cursor. Die Gruppierung passiert **serverseitig**, damit der Client keine
 * Zustandsregeln nachbaut und die Zähler nicht von einer zweiten Anfrage
 * abhängen.
 */

import { requireAccount, type AdminAuthEnv } from "./auth";
import { fail, json } from "./http";

export const TAG_STATUSES = [
  "draft",
  "active",
  "dormant",
  "limited",
  "expired",
  "deletion_pending",
  "deactivated",
  "suspended",
] as const;
export type TagStatus = (typeof TAG_STATUSES)[number];

export const TAG_TYPES = ["redirect", "text", "content", "lost-found", "event"] as const;
export type TagType = (typeof TAG_TYPES)[number];

export const TAG_TIERS = ["free", "starter", "standard", "comfort", "premium", "all"] as const;
export type TagTier = (typeof TAG_TIERS)[number];

export const TAG_REGIONS = ["eu", "world"] as const;
export type TagRegion = (typeof TAG_REGIONS)[number];

export const LIST_SORTS = ["updated", "created", "expiry", "name", "storage"] as const;
export type ListSort = (typeof LIST_SORTS)[number];

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export interface TagListQuery {
  q?: string;
  status: TagStatus[];
  tagType?: TagType;
  region?: TagRegion;
  freeOnly: boolean;
  sort: ListSort;
  limit: number;
  cursor?: { updatedAt: string; tagId: string };
}

export interface TagListRow {
  tag_id: string;
  tag_type: TagType | null;
  display_name: string | null;
  subtitle: string | null;
  status: TagStatus;
  tier: TagTier | null;
  entitlement_tier: TagTier | null;
  region: TagRegion | null;
  created_at: string;
  updated_at: string;
  valid_until: string | null;
  media_count: number | null;
  storage_bytes: number | null;
  storage_limit_bytes: number | null;
}

export interface TagListItem {
  tagId: string;
  tagType: TagType | null;
  displayName: string;
  subtitle?: string;
  status: TagStatus;
  tier: TagTier;
  region: TagRegion;
  createdAt: string;
  validUntil?: string;
  daysToExpiry?: number;
  mediaCount: number;
  storageBytes: number;
  storageLimitBytes?: number;
  action: "open" | "pay" | "details";
  /** Gruppe der Liste – vom Server bestimmt, nicht im Client. */
  group?: TagGroup;
}

export interface TagCounts {
  limit: number;
  freeTest: number;
  active: number;
  draft: number;
  expired: number;
  suspended: number;
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T | undefined {
  return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** Einzelwert aus dem Query-String; leere Werte bedeuten „nicht gesetzt". */
function single(params: URLSearchParams, name: string): string | undefined {
  const value = params.get(name)?.trim();
  return value ? value : undefined;
}

/**
 * Parst und validiert `?q=&status=&art=&region=&free=&sort=&limit=&cursor=`.
 *
 * Unbekannte Filterwerte werden ignoriert (kein Fehler), ein ungültiger Cursor
 * führt zu `invalid_cursor` – sonst würde eine kaputte URL stillschweigend die
 * erste Seite liefern.
 */
export function parseListQuery(url: URL): TagListQuery | "invalid_cursor" {
  const params = url.searchParams;
  const status = (single(params, "status") ?? "")
    .split(",")
    .map((value) => oneOf(value.trim(), TAG_STATUSES))
    .filter((value): value is TagStatus => value !== undefined);

  const limitText = single(params, "limit");
  const parsedLimit = limitText ? Number.parseInt(limitText, 10) : DEFAULT_LIMIT;
  const limit = Number.isFinite(parsedLimit) ? Math.min(MAX_LIMIT, Math.max(1, parsedLimit)) : DEFAULT_LIMIT;

  let cursor: TagListQuery["cursor"];
  const cursorText = single(params, "cursor");
  if (cursorText) {
    const parsed = decodeCursor(cursorText);
    if (!parsed) return "invalid_cursor";
    cursor = parsed;
  }

  const tagType = single(params, "tagType") ?? single(params, "art");
  const region = single(params, "region");
  const sort = single(params, "sort");

  return {
    ...(single(params, "q") ? { q: single(params, "q") } : {}),
    status,
    ...(tagType && oneOf(tagType, TAG_TYPES) ? { tagType: oneOf(tagType, TAG_TYPES) } : {}),
    ...(region && oneOf(region, TAG_REGIONS) ? { region: oneOf(region, TAG_REGIONS) } : {}),
    freeOnly: single(params, "free") === "true",
    sort: (sort ? oneOf(sort, LIST_SORTS) : undefined) ?? "updated",
    limit,
    ...(cursor ? { cursor } : {}),
  };
}

export function encodeCursor(row: { updatedAt: string; tagId: string }): string {
  return btoa(JSON.stringify({ u: row.updatedAt, t: row.tagId }));
}

export function decodeCursor(value: string): { updatedAt: string; tagId: string } | null {
  try {
    const parsed: unknown = JSON.parse(atob(value));
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as { u?: unknown; t?: unknown };
    if (typeof candidate.u !== "string" || typeof candidate.t !== "string") return null;
    return { updatedAt: candidate.u, tagId: candidate.t };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------- Gruppierung */

export type TagGroup = "limit" | "freeTest" | "active" | "draft" | "expired" | "suspended";

/** Ordnung der Gruppen in der Liste (Spezifikation §5.1). */
export const GROUP_ORDER: TagGroup[] = ["limit", "freeTest", "active", "draft", "expired", "suspended"];

/** Zählt ein TAG als „Limit erreicht"? Nur bei bezahlter Stufe und ≥ 80 % Speicher. */
export function isOverLimit(
  row: Pick<TagListRow, "status" | "tier" | "storage_bytes" | "storage_limit_bytes">,
): boolean {
  if (row.status !== "active" || row.tier === "free" || row.tier === null) return false;
  const used = row.storage_bytes ?? 0;
  const limit = row.storage_limit_bytes ?? 0;
  return limit > 0 && used * 100 >= limit * 80;
}

export function groupForRow(row: TagListRow): TagGroup {
  // `suspended` (Support) und `deactivated` (vom Eigentuemer pausiert) stehen
  // beide in der Gruppe „gesperrt“; das Status-Label unterscheidet sie.
  if (row.status === "suspended" || row.status === "deactivated") return "suspended";
  if (row.status === "active") {
    if (row.tier === "free") return "freeTest";
    return isOverLimit(row) ? "limit" : "active";
  }
  if (row.status === "draft" || row.status === "dormant") return "draft";
  return "expired";
}

export function emptyCounts(): TagCounts {
  return { limit: 0, freeTest: 0, active: 0, draft: 0, expired: 0, suspended: 0 };
}

export function countRows(rows: TagListRow[]): TagCounts {
  const counts = emptyCounts();
  for (const row of rows) counts[groupForRow(row)] += 1;
  return counts;
}

/* ------------------------------------------------------------------ Abbildung */

export function daysUntil(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.ceil((parsed - now) / 86_400_000);
}

export function toListItem(row: TagListRow, now = Date.now()): TagListItem {
  const daysToExpiry = daysUntil(row.valid_until, now);
  const action: TagListItem["action"] =
    row.status === "draft" ? "pay" : row.status === "suspended" ? "details" : "open";
  return {
    tagId: row.tag_id,
    tagType: row.tag_type,
    displayName: row.display_name ?? row.tag_id,
    ...(row.subtitle ? { subtitle: row.subtitle } : {}),
    status: row.status,
    tier: (row.entitlement_tier ?? row.tier ?? "free") as TagTier,
    region: (row.region ?? "eu") as TagRegion,
    createdAt: row.created_at,
    ...(row.valid_until ? { validUntil: row.valid_until } : {}),
    ...(daysToExpiry !== undefined ? { daysToExpiry } : {}),
    mediaCount: row.media_count ?? 0,
    storageBytes: row.storage_bytes ?? 0,
    ...(row.storage_limit_bytes ? { storageLimitBytes: row.storage_limit_bytes } : {}),
    action,
    group: groupForRow(row),
  };
}

/* --------------------------------------------------------------- SQL-Aufbau */

const SORT_SQL: Record<ListSort, string> = {
  updated: "r.updated_at DESC, r.tag_id DESC",
  created: "r.created_at DESC, r.tag_id DESC",
  expiry: "COALESCE(e.valid_until, '9999-12-31T23:59:59Z') ASC, r.tag_id ASC",
  name: "COALESCE(r.display_name, r.tag_id) ASC, r.tag_id ASC",
  // MVP: Speicher wird über die Medienanzahl angenähert; die Byte-Summe steht
  // in `tag_quota_usage`, wird angezeigt aber nicht sortiert.
  storage: "COALESCE(s.media_count, 0) DESC, r.tag_id DESC",
};

const BASE_FROM = `
  FROM tag_routing r
  JOIN tag_ownership o ON o.tag_id = r.tag_id AND o.account_sub = ?1 AND o.revoked_at IS NULL
  LEFT JOIN tag_entitlements e ON e.tag_id = r.tag_id
  LEFT JOIN tag_stats s ON s.tag_id = r.tag_id
  LEFT JOIN tag_quota_usage q ON q.tag_id = r.tag_id AND q.feature = 'storage'
`;

const SELECT_COLUMNS = `
  r.tag_id, r.tag_type, r.display_name, r.subtitle, r.status, r.tier, r.region,
  r.created_at, r.updated_at, e.valid_until, e.tier AS entitlement_tier,
  s.media_count, q.bytes AS storage_bytes, q.limit_value AS storage_limit_bytes
`;

export interface BuiltQuery {
  sql: string;
  /** Werte **ohne** das Konto; das Konto bleibt `?1`. */
  values: unknown[];
}

/** Baut die Listenabfrage; `?1` ist immer das Konto. */
export function buildListQuery(query: TagListQuery): BuiltQuery {
  const where: string[] = [];
  const values: unknown[] = [];

  // Platzhalter zählen ab ?2, weil ?1 das Konto ist. `next()` wird **nach**
  // dem Push aufgerufen: `values.length + 1` ist damit der nächste Index.
  const next = () => `?${values.length + 1}`;

  if (query.q) {
    values.push(`%${query.q.toLowerCase()}%`);
    const placeholder = next();
    where.push(`(LOWER(COALESCE(r.display_name, '')) LIKE ${placeholder} OR LOWER(r.tag_id) LIKE ${placeholder})`);
  }
  if (query.status.length > 0) {
    const placeholders = query.status.map((status) => {
      values.push(status);
      return next();
    });
    where.push(`r.status IN (${placeholders.join(", ")})`);
  }
  if (query.tagType) {
    values.push(query.tagType);
    where.push(`r.tag_type = ${next()}`);
  }
  if (query.region) {
    values.push(query.region);
    where.push(`r.region = ${next()}`);
  }
  if (query.freeOnly) where.push("r.tier = 'free'");
  if (query.cursor) {
    values.push(query.cursor.tagId);
    const tagPlaceholder = next();
    values.push(query.cursor.updatedAt);
    const updatedPlaceholder = next();
    // Keyset statt Offset: gleiche Sortierung, keine Lücke bei Änderungen.
    where.push(`(r.updated_at < ${updatedPlaceholder} OR (r.updated_at = ${updatedPlaceholder} AND r.tag_id < ${tagPlaceholder}))`);
  }

  values.push(query.limit + 1);
  const limitPlaceholder = next();
  const sql = `SELECT ${SELECT_COLUMNS}${BASE_FROM}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY ${SORT_SQL[query.sort]} LIMIT ${limitPlaceholder}`;
  return { sql, values };
}


/* ----------------------------------------------------------------- Endpunkt */

export interface TagsListEnv extends AdminAuthEnv {
  /** Injizierbar für deterministische Tests. */
  now?: () => number;
}

export interface TagsListResult {
  items: TagListItem[];
  counts: TagCounts;
  nextCursor: string | null;
}

/** Lädt die Liste für ein Konto; auch von anderen Endpunkten nutzbar. */
export async function loadTagList(
  env: Pick<AdminAuthEnv, "APP_DB">,
  identity: { sub: string },
  query: TagListQuery,
  now = Date.now(),
): Promise<TagsListResult> {
  const built = buildListQuery(query);
  const statement = env.APP_DB.prepare(built.sql).bind(identity.sub, ...built.values);
  const rows = (await statement.all<TagListRow>()).results ?? [];

  const page = rows.slice(0, query.limit);
  const hasMore = rows.length > query.limit;
  const last = page[page.length - 1];

  return {
    items: page.map((row) => toListItem(row, now)),
    counts: countRows(page),
    nextCursor: hasMore && last ? encodeCursor({ updatedAt: last.updated_at, tagId: last.tag_id }) : null,
  };
}

/** `GET /api/v1/tags` */
export async function listTags(request: Request, env: TagsListEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const query = parseListQuery(new URL(request.url));
  if (query === "invalid_cursor") {
    return fail(400, "invalid_cursor", "Der Cursor ist ungültig.");
  }

  const result = await loadTagList(env, auth.context.identity, query, env.now?.() ?? Date.now());
  return json(result);
}

