import { requireAccount, type AdminAuthEnv } from "./admin/auth";
import { fail, json, notFound, readJsonBody } from "./admin/http";

/**
 * Sammlung im Konto (Spezifikation 1.8, §3.7).
 *
 * Eine **Favoritenliste**, keine Scan-Verwaltung: Gespeichert wird jede URL
 * bzw. jeder Scan-Text bis 255 Zeichen – ohne Domain-, Schema- oder
 * Erreichbarkeitsprüfung. Fremde QR-Codes liefern damit nur URL + Zeitpunkt.
 *
 * Nur für **Plattform-URLs** (`p.`/`s.myqr24.com/t/<id>`, lokal Loopback) wird
 * zusätzlich die TAG-ID abgeleitet und `reachable` berechnet. Grundsatz:
 * **TAG-Löschung entfernt nie einen Sammlungseintrag** – er wird als nicht
 * erreichbar markiert. Deshalb gibt es hier bewusst keinen Fremdschlüssel.
 */

export interface CollectionScansEnv extends AdminAuthEnv {
  /** Exakte Umgebungsfreigabe; Production setzt den Wert nicht. */
  TAG_TEST_ADMIN_ENVIRONMENT?: string;
}

/** Länge eines Eintrags (URL oder Scan-Text). */
export const ENTRY_MAX_LENGTH = 255;
/** Obergrenze je Konto; später tarifabhängig erweiterbar (Antwort liefert `limit`). */
export const ENTRY_LIMIT = 500;

const SCAN_PATH = /^\/t\/([0-9a-z]{6}|[0-9a-z]{8}|[0-9a-z]{10})\/?$/;
const SCAN_ORIGINS = new Set(["https://p.myqr24.com", "https://s.myqr24.com"]);
const UNREACHABLE_STATUSES = new Set(["deactivated", "deletion_pending"]);
const MAX_URL_LENGTH = 2048;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const LOOKUP_CHUNK = 50;
const ENTRY_ID = /^[0-9a-f-]{8,64}$/i;

export interface CollectionScanItem {
  id: string;
  url: string;
  addedAt: string;
  /** Nur bei Plattform-URLs gesetzt (aus `/t/<tagId>` abgeleitet). */
  tagId?: string;
  /** Nur bei Plattform-URLs: TAG existiert und ist nicht deaktiviert/gelöscht. */
  reachable?: boolean;
}

interface EntryRow {
  id: string;
  url: string;
  added_at: string;
}

/** Loopback und private IPv4 (lokaler Edge-Router im Docker-Stack). */
function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  return /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

/**
 * Entfernt Steuerzeichen und begrenzt die Länge. Sonst wird **nichts** geprüft:
 * Jede URL und jeder Scan-Text ist erlaubt (Favoritenliste).
 */
export function normalizeEntryText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (text.length === 0 || text.length > ENTRY_MAX_LENGTH) return null;
  return text;
}

/**
 * Erkennt **nur** Plattform-Scan-URLs. Rückgabe `null` heißt: fremde URL –
 * sie wird gespeichert, aber ohne TAG-ID und ohne Erreichbarkeitsprüfung.
 */
export function platformTagId(
  value: string,
  env: { TAG_TEST_ADMIN_ENVIRONMENT?: string },
): string | null {
  if (value.length === 0 || value.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.username || url.password) return null;

  if (isLocalHost(url.hostname)) {
    if (env.TAG_TEST_ADMIN_ENVIRONMENT === "production") return null;
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } else if (url.protocol !== "https:" || !SCAN_ORIGINS.has(url.origin)) {
    return null;
  }
  return SCAN_PATH.exec(url.pathname)?.[1] ?? null;
}

function normalizeAddedAt(value: unknown, now: Date): string {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed <= now.getTime() + MAX_FUTURE_SKEW_MS) {
      return new Date(parsed).toISOString();
    }
  }
  return now.toISOString();
}

/** Routing-Status je TAG-ID (Chunks wegen D1-Parameterlimit). */
async function routingStatuses(env: CollectionScansEnv, tagIds: string[]): Promise<Map<string, string>> {
  const statuses = new Map<string, string>();
  for (let index = 0; index < tagIds.length; index += LOOKUP_CHUNK) {
    const chunk = tagIds.slice(index, index + LOOKUP_CHUNK);
    const placeholders = chunk.map((_, position) => `?${position + 1}`).join(", ");
    const result = await env.APP_DB.prepare(
      `SELECT tag_id, status FROM tag_routing WHERE tag_id IN (${placeholders})`,
    )
      .bind(...chunk)
      .all<{ tag_id: string; status: string }>();
    for (const row of result.results ?? []) statuses.set(row.tag_id, row.status);
  }
  return statuses;
}

/** `GET /api/v1/me/collections/scans` – Account-Einträge plus `used`/`limit`. */
export async function listCollectionScans(request: Request, env: CollectionScansEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const result = await env.APP_DB.prepare(
    "SELECT id, url, added_at FROM account_collection_entries WHERE account_sub = ?1 ORDER BY added_at DESC, id ASC",
  )
    .bind(auth.context.identity.sub)
    .all<EntryRow>();
  const rows = result.results ?? [];

  const tagIds = rows
    .map((row) => platformTagId(row.url, env))
    .filter((tagId): tagId is string => tagId !== null);
  const statuses = await routingStatuses(env, [...new Set(tagIds)]);

  const items: CollectionScanItem[] = rows.map((row) => {
    const tagId = platformTagId(row.url, env);
    if (!tagId) return { id: row.id, url: row.url, addedAt: row.added_at };
    const status = statuses.get(tagId);
    return {
      id: row.id,
      url: row.url,
      addedAt: row.added_at,
      tagId,
      // Fehlende Zeile (TAG gelöscht) und deaktivierte TAGs bleiben sichtbar,
      // gelten aber als nicht erreichbar – nichts wird automatisch entfernt.
      reachable: status !== undefined && !UNREACHABLE_STATUSES.has(status),
    };
  });

  return json({ items, used: items.length, limit: ENTRY_LIMIT });
}

/** `POST /api/v1/me/collections/scans` – idempotent je `(Konto, URL)`. */
export async function addCollectionScan(request: Request, env: CollectionScansEnv): Promise<Response> {
  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  const text = normalizeEntryText(body?.url);
  if (!text) {
    return fail(400, "invalid_entry", `Bitte eine URL oder einen Text mit maximal ${ENTRY_MAX_LENGTH} Zeichen eingeben.`, "url");
  }

  const accountSub = auth.context.identity.sub;
  const existing = await env.APP_DB.prepare(
    "SELECT id, url, added_at FROM account_collection_entries WHERE account_sub = ?1 AND url = ?2 LIMIT 1",
  )
    .bind(accountSub, text)
    .first<EntryRow>();
  if (existing) {
    return json({ id: existing.id, url: existing.url, addedAt: existing.added_at, created: false });
  }

  const countRow = await env.APP_DB.prepare(
    "SELECT COUNT(*) AS count FROM account_collection_entries WHERE account_sub = ?1",
  )
    .bind(accountSub)
    .first<{ count: number }>();
  if ((countRow?.count ?? 0) >= ENTRY_LIMIT) {
    return fail(409, "limit_reached", `Die Sammlung ist voll (${ENTRY_LIMIT} Einträge). Entferne zuerst einen Eintrag.`);
  }

  const id = crypto.randomUUID();
  const addedAt = normalizeAddedAt(body?.addedAt, new Date());
  await env.APP_DB.prepare(
    "INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES (?1, ?2, ?3, ?4)",
  )
    .bind(id, accountSub, text, addedAt)
    .run();
  return json({ id, url: text, addedAt, created: true });
}

/** `DELETE /api/v1/me/collections/scans/{id}` – idempotent, nur eigene Einträge. */
export async function removeCollectionScan(
  request: Request,
  env: CollectionScansEnv,
  id: string | undefined,
): Promise<Response> {
  if (typeof id !== "string" || !ENTRY_ID.test(id)) return notFound();

  const auth = await requireAccount(request, env);
  if (!auth.ok) return auth.response;

  const result = await env.APP_DB.prepare(
    "DELETE FROM account_collection_entries WHERE account_sub = ?1 AND id = ?2",
  )
    .bind(auth.context.identity.sub, id)
    .run();
  const removed = Number(result.meta?.changes ?? 0) > 0;
  return json({ id, removed });
}
