import { requireOwner, type AdminAuthEnv } from "./auth";
import { fail, notFound, readJsonBody } from "./http";
import { getTagDetail } from "./detail";

/**
 * Betriebszustand eines TAGs (`PUT /api/v1/tags/{tagId}/status`).
 *
 * Erlaubt ist nur der Wechsel zwischen `active` und `deactivated` – also
 * „TAG pausieren“ (Scan antwortet neutral) und „wieder einschalten“. Alle
 * anderen Zustaende entstehen aus Zahlung (`draft`), Laufzeit (`limited`,
 * `expired`), Support (`suspended`) oder Loeschung (`deletion_pending`) und
 * sind hier gesperrt (`409 invalid_transition`).
 *
 * Der Wechsel ist eine Sofort-Aktion (Spezifikation §7.5, Block „Betrieb“):
 * keine Inhalte werden geloescht, Besitz und Tarif bleiben unberuehrt.
 */
export interface TagStatusEnv extends AdminAuthEnv {}

const OPERATING_STATUSES = ["active", "deactivated"] as const;
type OperatingStatus = (typeof OPERATING_STATUSES)[number];

export async function setTagStatus(
  request: Request,
  env: TagStatusEnv,
  tagId: string | undefined,
): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await env.APP_DB.prepare("SELECT status FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId)
    .first<{ status: string }>();

  if (!row) return notFound();

  const body = await readJsonBody(request);
  if (!body) return fail(400, "validation_failed", "Bitte sende JSON.");

  const value = body.status;
  if (typeof value !== "string" || !(OPERATING_STATUSES as readonly string[]).includes(value)) {
    return fail(400, "validation_failed", "Erlaubt sind active und deactivated.", "status");
  }

  const status = value as OperatingStatus;

  // Derselbe Zustand: No-op, aber die Detailansicht bleibt die Antwort.
  if (row.status === status) return getTagDetail(request, env, tagId);

  if (!(OPERATING_STATUSES as readonly string[]).includes(row.status)) {
    return fail(
      409,
      "invalid_transition",
      "Nur ein aktives oder inaktives TAG kann im Betrieb umgeschaltet werden.",
    );
  }

  const now = new Date().toISOString();
  await env.APP_DB.prepare("UPDATE tag_routing SET status = ?1, updated_at = ?2 WHERE tag_id = ?3")
    .bind(status, now, tagId)
    .run();

  return getTagDetail(request, env, tagId);
}
