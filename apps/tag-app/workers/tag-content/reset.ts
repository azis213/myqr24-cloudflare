import { CONTENT_ROOT } from "../content-paths";

/** Minimaler Env-Ausschnitt fuer den Reset (D1 + R2). */
export interface TagResetEnv {
  APP_DB: D1Database;
  PRIVATE_CONTENT: R2Bucket;
}

/** Loescht alle R2-Objekte eines TAGs (Content, Elemente, Items, Templates). */
async function deleteTagObjects(env: TagResetEnv, tagNumericId: number): Promise<void> {
  const prefix = `${CONTENT_ROOT}/tags/${tagNumericId}/`;
  let cursor: string | undefined;
  do {
    const listed = await env.PRIVATE_CONTENT.list({ prefix, ...(cursor ? { cursor } : {}) });
    if (listed.objects.length > 0) {
      await env.PRIVATE_CONTENT.delete(listed.objects.map((object) => object.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

/**
 * Setzt einen TAG auf „undefiniert“ zurueck: alle Inhalte und Dateien werden
 * geloescht, `tag_type`/`tag_text`/`tag_details`/`external_url` geleert.
 * Besitz, Tarif und Issuance bleiben erhalten; `display_name`/`subtitle` bleiben
 * als Identitaet in der Liste.
 */
export async function resetTagContent(env: TagResetEnv, tagId: string): Promise<void> {
  const contentRow = await env.APP_DB.prepare(
    "SELECT tag_numeric_id FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1",
  ).bind(tagId).first<{ tag_numeric_id: number }>();
  const tagNumericId = contentRow?.tag_numeric_id;
  if (typeof tagNumericId === "number" && Number.isSafeInteger(tagNumericId) && tagNumericId > 0) {
    await deleteTagObjects(env, tagNumericId);
  }

  const now = new Date().toISOString();
  const statements = [
    // Kaskadiert Elemente und Element-Items.
    env.APP_DB.prepare("DELETE FROM tag_content WHERE tag_base36_id = ?1").bind(tagId),
    // Items erst nach dem Cascade (RESTRICT auf tag_content_items).
    ...(tagNumericId ? [env.APP_DB.prepare("DELETE FROM tag_content_items WHERE owner_tag_numeric_id = ?1").bind(tagNumericId)] : []),
    env.APP_DB.prepare("DELETE FROM tag_quota_usage WHERE tag_id = ?1").bind(tagId),
    env.APP_DB.prepare(
      "UPDATE tag_stats SET media_count = 0, item_count = 0, open_reports = 0, participants = 0, updated_at = ?1 WHERE tag_id = ?2",
    ).bind(now, tagId),
    env.APP_DB.prepare(
      "UPDATE tag_routing SET tag_type = NULL, tag_text = NULL, tag_details = NULL, external_url = NULL, protection_mode = 'public', content_revision = content_revision + 1, updated_at = ?1 WHERE tag_id = ?2",
    ).bind(now, tagId),
  ];
  await env.APP_DB.batch(statements);
}
