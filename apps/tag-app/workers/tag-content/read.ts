import { tagContentFileKey, tagContentSourceKey } from "../content-paths";
import { byteLength, sha256Hex } from "./canonical";
import { fail, NO_STORE, publisherDenied, type PublisherEnv } from "./http";
import { TAG_ID } from "./limits";

interface ContentRow {
  tag_numeric_id: number;
  tag_base36_id: string;
  content_revision: number;
  content_file: string;
  content_sha256: string;
  content_bytes: number;
}

interface ContentSourceRow {
  tag_numeric_id: number;
  tag_base36_id: string;
  content_revision: number;
}

/**
 * `GET /api/v1/tags/{tagId}/content/document`
 *
 * Gibt das veröffentlichte Tag-Dokument **byte-identisch** zurück (inkl.
 * `elements[]`), damit ein `GET → PUT`-Roundtrip stabil bleibt. Nur für den
 * Publisher: Das Dokument enthält vollständige Nutzlasten, Theme und Layout.
 */
export async function getTagContentDocument(
  request: Request,
  env: PublisherEnv,
  pathTagId: string,
): Promise<Response> {
  const denied = publisherDenied(request, env);
  if (denied) return denied;
  if (!TAG_ID.test(pathTagId)) return fail(400, "invalid_request", "tagId ist ungültig.");

  const row = await env.APP_DB.prepare(
    "SELECT tag_numeric_id, tag_base36_id, content_revision, content_file, content_sha256, content_bytes FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1",
  ).bind(pathTagId).first<ContentRow>();

  if (!row
    || row.tag_base36_id !== pathTagId
    || !Number.isSafeInteger(row.tag_numeric_id)
    || row.tag_numeric_id < 1) {
    return fail(404, "content_not_found", "Für diesen TAG ist kein Content veröffentlicht.");
  }

  let text: string | null = null;
  try {
    const object = await env.PRIVATE_CONTENT.get(tagContentFileKey(row.tag_numeric_id, row.content_file));
    if (object) text = await object.text();
  } catch {
    return fail(500, "internal", "Content konnte nicht gelesen werden.");
  }
  if (text === null) return fail(404, "content_not_found", "Für diesen TAG ist kein Content veröffentlicht.");
  if (byteLength(text) !== row.content_bytes) {
    return fail(500, "internal", "Content ist inkonsistent.");
  }

  const etag = `"${row.content_sha256}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ...NO_STORE, etag } });
  }

  return new Response(text, {
    status: 200,
    headers: {
      ...NO_STORE,
      "content-type": "application/json; charset=utf-8",
      etag,
      "x-content-revision": String(row.content_revision),
      "x-content-bytes": String(row.content_bytes),
    },
  });
}

/**
 * `GET /api/v1/tags/{tagId}/content/template[?revision=N]`
 *
 * Liefert das Original-Template einer Revision (Designer-Quelle) byte-identisch
 * zurück. Ohne `revision` gilt die aktuelle Revision aus `tag_content`. Eine
 * eigene Revisionsverwaltung gibt es nicht: Die Quelle wird aus der Revision
 * abgeleitet (`tag-rev{N}.template.json`).
 */
export async function getTagContentSource(
  request: Request,
  env: PublisherEnv,
  pathTagId: string,
  revisionText?: string,
): Promise<Response> {
  const denied = publisherDenied(request, env);
  if (denied) return denied;
  if (!TAG_ID.test(pathTagId)) return fail(400, "invalid_request", "tagId ist ungültig.");

  let requestedRevision: number | undefined;
  if (revisionText !== undefined && revisionText !== "") {
    if (!/^[1-9][0-9]{0,8}$/u.test(revisionText)) {
      return fail(400, "invalid_request", "revision muss eine positive Ganzzahl sein.");
    }
    requestedRevision = Number(revisionText);
    if (!Number.isSafeInteger(requestedRevision)) {
      return fail(400, "invalid_request", "revision muss eine positive Ganzzahl sein.");
    }
  }

  const row = await env.APP_DB.prepare(
    "SELECT tag_numeric_id, tag_base36_id, content_revision FROM tag_content WHERE tag_base36_id = ?1 LIMIT 1",
  ).bind(pathTagId).first<ContentSourceRow>();
  if (!row
    || row.tag_base36_id !== pathTagId
    || !Number.isSafeInteger(row.tag_numeric_id)
    || row.tag_numeric_id < 1
    || !Number.isSafeInteger(row.content_revision)
    || row.content_revision < 1) {
    return fail(404, "content_not_found", "Für diesen TAG ist kein Content veröffentlicht.");
  }

  const revision = requestedRevision ?? row.content_revision;
  let text: string | null = null;
  try {
    const object = await env.PRIVATE_CONTENT.get(tagContentSourceKey(row.tag_numeric_id, revision));
    if (object) text = await object.text();
  } catch {
    return fail(500, "internal", "Original-Template konnte nicht gelesen werden.");
  }
  if (text === null) {
    return fail(404, "template_not_found", "Für diesen Stand ist keine Original-Quelle gespeichert.");
  }

  const etag = `"${await sha256Hex(text)}"`;
  const headers = { ...NO_STORE, etag, "x-content-revision": String(revision) };
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(text, {
    status: 200,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
  });
}

