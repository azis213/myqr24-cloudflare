import { requireOwner, type AdminAuthEnv } from "./auth";
import { fail, json, notFound, readJsonBody } from "./http";
import type { TagType, TagRegion, TagStatus, TagTier } from "./tags";
import { isAllowedRedirectTarget } from "../tag-text";
import { resolveFeatureLimits } from "./tag-features";

/**
 * TAG-Detail, Kennzahlen, Ändern und Löschen (Umsetzungsplan T6).
 *
 * Jeder Endpunkt prüft Besitz serverseitig (`requireOwner`) und antwortet für
 * fremde TAGs neutral mit `404`. Kennzahlen kommen aus `tag_stats` und
 * `tag_quota_usage`; fehlen sie, sind die Werte `0` – keine erfundenen Zahlen.
 */

export interface DetailEnv extends AdminAuthEnv {
  /** `staging` = keine Feature-/Quota-Grenzen. */
  TAG_ENTITLEMENTS_MODE?: string;
}

interface RoutingRow {
  tag_id: string;
  tag_type: TagType | null;
  display_name: string | null;
  subtitle: string | null;
  status: TagStatus;
  tier: TagTier | null;
  region: TagRegion | null;
  created_at: string;
  updated_at: string;
  external_url: string | null;
  valid_until: string | null;
  entitlement_tier: TagTier | null;
  tag_text: string | null;
  tag_details: string | null;
}

interface StatsRow {
  media_count: number | null;
  item_count: number | null;
  open_reports: number | null;
  participants: number | null;
  days_to_event: number | null;
}

interface QuotaRow {
  bytes: number | null;
  limit_value: number | null;
}

function daysUntil(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.ceil((parsed - now) / 86_400_000);
}

async function loadRouting(env: DetailEnv, tagId: string): Promise<RoutingRow | null> {
  return env.APP_DB.prepare(
    `SELECT r.tag_id, r.tag_type, r.display_name, r.subtitle, r.status, r.tier, r.region,
            r.created_at, r.updated_at, r.external_url, r.tag_text, r.tag_details,
            e.valid_until, e.tier AS entitlement_tier
       FROM tag_routing r
       LEFT JOIN tag_entitlements e ON e.tag_id = r.tag_id
      WHERE r.tag_id = ?1 LIMIT 1`,
  )
    .bind(tagId)
    .first<RoutingRow>();
}

/** `GET /api/v1/tags/{tagId}` */
export async function getTagDetail(request: Request, env: DetailEnv, tagId: string | undefined): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await loadRouting(env, tagId);
  if (!row) return notFound();

  const daysToExpiry = daysUntil(row.valid_until);
  let details: Record<string, unknown> | undefined;
  if (row.tag_details) {
    try {
      const parsed: unknown = JSON.parse(row.tag_details);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        details = parsed as Record<string, unknown>;
      }
    } catch {
      /* ungueltiges JSON bleibt unsichtbar */
    }
  }
  return json({
    tagId: row.tag_id,
    tagType: row.tag_type,
    ...(row.tag_text ? { tagText: row.tag_text } : {}),
    ...(details ? { details } : {}),
    displayName: row.display_name ?? row.tag_id,
    ...(row.subtitle ? { subtitle: row.subtitle } : {}),
    status: row.status,
    tier: (row.entitlement_tier ?? row.tier ?? "free") as TagTier,
    region: (row.region ?? "eu") as TagRegion,
    createdAt: row.created_at,
    ...(row.valid_until ? { validUntil: row.valid_until } : {}),
    ...(daysToExpiry !== undefined ? { daysToExpiry } : {}),
    ...(row.external_url ? { targetUrl: row.external_url } : {}),
  });
}

/** `GET /api/v1/tags/{tagId}/dashboard` */
export async function getTagDashboard(request: Request, env: DetailEnv, tagId: string | undefined): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const [stats, quota] = await Promise.all([
    env.APP_DB.prepare(
      "SELECT media_count, item_count, open_reports, participants, days_to_event FROM tag_stats WHERE tag_id = ?1 LIMIT 1",
    )
      .bind(tagId)
      .first<StatsRow>(),
    env.APP_DB.prepare(
      "SELECT bytes, limit_value FROM tag_quota_usage WHERE tag_id = ?1 AND feature = 'storage' LIMIT 1",
    )
      .bind(tagId)
      .first<QuotaRow>(),
  ]);
  const limits = await resolveFeatureLimits(env, auth.context.identity.sub, tagId, "storage");
  const storageLimit = limits.effective ?? quota?.limit_value ?? null;

  return json({
    mediaCount: stats?.media_count ?? 0,
    photos: stats?.media_count ?? 0,
    itemCount: stats?.item_count ?? 0,
    openReports: stats?.open_reports ?? 0,
    participants: stats?.participants ?? 0,
    ...(typeof stats?.days_to_event === "number" ? { daysToEvent: stats.days_to_event } : {}),
    storageBytes: quota?.bytes ?? 0,
    ...(typeof storageLimit === "number" ? { storageLimitBytes: storageLimit } : {}),
  });
}

/** `PATCH /api/v1/tags/{tagId}` – Name, Untertitel, Ziel-URL und TAG-Text. */
export async function patchTag(request: Request, env: DetailEnv, tagId: string | undefined): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await loadRouting(env, tagId);
  if (!row) return notFound();

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const name = typeof body.displayName === "string" ? body.displayName.trim() : undefined;
  if (name !== undefined && (name.length < 3 || name.length > 60)) {
    return fail(400, "validation_failed", "Höchstens 60 Zeichen.", "displayName");
  }
  const subtitle = typeof body.subtitle === "string" ? body.subtitle.trim() : undefined;
  if (subtitle !== undefined && subtitle.length > 80) {
    return fail(400, "validation_failed", "Höchstens 80 Zeichen.", "subtitle");
  }
  const targetUrl =
    body.details && typeof body.details === "object" && !Array.isArray(body.details)
      ? (body.details as { targetUrl?: unknown }).targetUrl
      : undefined;
  if (targetUrl !== undefined && (typeof targetUrl !== "string" || !/^https:\/\/[^/\s]+/i.test(targetUrl))) {
    return fail(400, "validation_failed", "Nur HTTPS-Adressen sind erlaubt.", "targetUrl");
  }
  const tagText = typeof body.tagText === "string" ? body.tagText.trim() : undefined;
  if (tagText !== undefined) {
    if (tagText.length === 0 || tagText.length > 2048) {
      return fail(400, "validation_failed", "Der TAG-Text braucht 1 bis 2048 Zeichen.", "tagText");
    }
    if (row.tag_type === "redirect" && !isAllowedRedirectTarget(tagText)) {
      return fail(400, "validation_failed", "Nur HTTPS-Adressen oder /info-Pfade sind erlaubt.", "tagText");
    }
  }
  const details = body.details && typeof body.details === "object" && !Array.isArray(body.details)
    ? (body.details as Record<string, unknown>)
    : undefined;
  const detailsJson = details ? JSON.stringify(details) : undefined;
  if (detailsJson !== undefined && detailsJson.length > 4096) {
    return fail(400, "validation_failed", "Die Details sind zu gross.", "details");
  }

  if (name === undefined && subtitle === undefined && targetUrl === undefined && tagText === undefined && detailsJson === undefined) {
    return fail(400, "validation_failed", "Es wurde nichts zum Ändern übermittelt.");
  }

  await env.APP_DB.prepare(
    `UPDATE tag_routing
        SET display_name = COALESCE(?2, display_name),
            subtitle = COALESCE(?3, subtitle),
            external_url = COALESCE(?4, external_url),
            tag_text = COALESCE(?5, tag_text),
            tag_details = COALESCE(?6, tag_details),
            updated_at = ?7
      WHERE tag_id = ?1`,
  )
    .bind(
      tagId,
      name ?? null,
      subtitle ?? null,
      typeof targetUrl === "string" ? targetUrl : null,
      tagText ?? null,
      detailsJson ?? null,
      new Date().toISOString(),
    )
    .run();

  return getTagDetail(request, env, tagId);
}

/** `DELETE /api/v1/tags/{tagId}` – nur Entwürfe sofort, sonst `409`. */
export async function deleteTag(request: Request, env: DetailEnv, tagId: string | undefined): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await loadRouting(env, tagId);
  if (!row) return notFound();
  if (row.status !== "draft") {
    return fail(409, "tag_not_deletable", "Nur ein TAG mit offener Zahlung lässt sich sofort löschen.");
  }

  await env.APP_DB.prepare("DELETE FROM tag_routing WHERE tag_id = ?1").bind(tagId).run();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

