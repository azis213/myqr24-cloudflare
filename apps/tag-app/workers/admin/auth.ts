import { resolveAccountSession, type AccountIdentity, type AccountSessionEnv } from "../account-session";
import { fail, isValidTagId, notFound } from "./http";

/**
 * Autorisierung der TAG-Verwaltung.
 *
 * Zwei getrennte Prüfungen, die nie vermischt werden:
 * 1. **Wer** ruft auf → Benutzer-Session gegen die account-app (E-03).
 * 2. **Was** darf er → Besitz des TAGs in `tag_ownership` (jede Anfrage neu).
 *
 * Fremde TAGs und unbekannte IDs antworten gleich (`404`), damit die API keine
 * Existenz verrät (Spezifikation §13).
 */

export interface AdminAuthEnv extends AccountSessionEnv {
  APP_DB: D1Database;
}

export interface AdminContext {
  identity: AccountIdentity;
  now: string;
}

export type AdminAuthResult = { ok: true; context: AdminContext } | { ok: false; response: Response };

interface OwnershipRow {
  tag_id: string;
  account_sub: string;
}

/** Prüft nur die Sitzung (`401 unauthenticated` bei fehlender/ungültiger Sitzung). */
export async function requireAccount(
  request: Request,
  env: AdminAuthEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminAuthResult> {
  const identity = await resolveAccountSession(request, env, fetchImpl);
  if (!identity) {
    return { ok: false, response: fail(401, "unauthenticated", "Bitte melde dich an.") };
  }
  return { ok: true, context: { identity, now: new Date().toISOString() } };
}

/** Prüft Sitzung **und** Besitz (`404` bei fremdem oder unbekanntem TAG). */
export async function requireOwner(
  request: Request,
  env: AdminAuthEnv,
  tagId: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminAuthResult> {
  if (!isValidTagId(tagId)) return { ok: false, response: notFound() };

  const account = await requireAccount(request, env, fetchImpl);
  if (!account.ok) return account;

  const row = await env.APP_DB.prepare(
    "SELECT tag_id, account_sub FROM tag_ownership WHERE tag_id = ?1 AND account_sub = ?2 AND revoked_at IS NULL LIMIT 1",
  )
    .bind(tagId, account.context.identity.sub)
    .first<OwnershipRow>();

  if (!row || row.tag_id !== tagId || row.account_sub !== account.context.identity.sub) {
    return { ok: false, response: notFound() };
  }
  return account;
}
