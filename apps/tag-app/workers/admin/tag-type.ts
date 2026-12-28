import { requireOwner, type AdminAuthEnv } from "./auth";
import { fail, notFound, readJsonBody } from "./http";
import { TAG_TYPES, type TagType } from "./tags";
import { defaultTagText } from "../tag-text";
import { resetTagContent, type TagResetEnv } from "../tag-content/reset";
import { getTagDetail } from "./detail";
import { accountPlanPremium, featureEnabled } from "./tag-features";

/**
 * TAG-Typ aendern (Refinement „TAG-Aufraeumen“).
 *
 * Der Wechsel ist nur ueber „undefiniert“ erlaubt:
 *   1. `POST /api/v1/tags/:tagId/type/reset` loescht Inhalte/Dateien und setzt
 *      `tag_type = NULL`.
 *   2. `PUT /api/v1/tags/:tagId/type` setzt einen der fuenf Typen, aber nur
 *      solange `tag_type IS NULL`.
 *
 * Premium-Gate: `TAG_TYPE_CHANGE_MODE` (`all` fuer Staging, `premium` fuer
 * Produktion). Premium ist der aktive TAG-Tarif `premium` oder `all`.
 * Account-Tarife kommen spaeter als zusaetzliche Bedingung dazu.
 */
export interface TagTypeChangeEnv extends AdminAuthEnv, TagResetEnv {
  TAG_APP_ORIGIN?: string;
  TAG_TYPE_CHANGE_MODE?: string;
  /** `staging` = keine Feature-Grenzen, alle Accounts Premium. */
  TAG_ENTITLEMENTS_MODE?: string;
}

async function premiumAllowed(env: TagTypeChangeEnv, accountSub: string, tagId: string): Promise<boolean> {
  const mode = env.TAG_TYPE_CHANGE_MODE ?? "premium";
  if (mode === "all") return true;
  if (env.TAG_ENTITLEMENTS_MODE === "staging") return true;
  if (await accountPlanPremium(env, accountSub)) return true;
  if (await featureEnabled(env, accountSub, tagId, "tag_type_change")) return true;

  const now = new Date().toISOString();
  const row = await env.APP_DB.prepare(
    "SELECT tier FROM tag_entitlements WHERE tag_id = ?1 AND status = 'active' AND valid_until > ?2 LIMIT 1",
  ).bind(tagId, now).first<{ tier: string | null }>();
  return row?.tier === "premium" || row?.tier === "all";
}

async function requireTypeChange(
  request: Request,
  env: TagTypeChangeEnv,
  tagId: string | undefined,
): Promise<{ ok: true; tagId: string } | { ok: false; response: Response }> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return { ok: false, response: auth.response };
  if (!tagId) return { ok: false, response: notFound() };
  if (!(await premiumAllowed(env, auth.context.identity.sub, tagId))) {
    return {
      ok: false,
      response: fail(403, "tag_type_change_premium_required", "Der Typ-Wechsel ist ein Premium-Feature."),
    };
  }
  return { ok: true, tagId };
}

/** `POST /api/v1/tags/{tagId}/type/reset` */
export async function resetTagType(
  request: Request,
  env: TagTypeChangeEnv,
  tagId: string | undefined,
): Promise<Response> {
  const gate = await requireTypeChange(request, env, tagId);
  if (!gate.ok) return gate.response;

  await resetTagContent(env, gate.tagId);
  return getTagDetail(request, env, gate.tagId);
}

/** `PUT /api/v1/tags/{tagId}/type` */
export async function setTagType(
  request: Request,
  env: TagTypeChangeEnv,
  tagId: string | undefined,
): Promise<Response> {
  const gate = await requireTypeChange(request, env, tagId);
  if (!gate.ok) return gate.response;

  const row = await env.APP_DB.prepare("SELECT tag_type FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(gate.tagId).first<{ tag_type: string | null }>();
  if (!row) return notFound();
  if (row.tag_type !== null) {
    return fail(409, "tag_type_locked", "Bitte den TAG zuerst auf undefiniert zuruecksetzen.");
  }

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const value = body.tagType ?? body.tag_type;
  if (typeof value !== "string" || !(TAG_TYPES as readonly string[]).includes(value)) {
    return fail(400, "validation_failed", "Bitte waehle einen gueltigen TAG-Typ.", "tagType");
  }

  const tagType = value as TagType;
  const now = new Date().toISOString();
  await env.APP_DB.prepare(
    "UPDATE tag_routing SET tag_type = ?1, tag_text = ?2, content_revision = content_revision + 1, updated_at = ?3 WHERE tag_id = ?4 AND tag_type IS NULL",
  ).bind(tagType, defaultTagText(env.TAG_APP_ORIGIN, gate.tagId, tagType), now, gate.tagId).run();

  return getTagDetail(request, env, gate.tagId);
}
