import { requireOwner, type AdminAuthEnv } from "./auth";
import { fail, json, notFound, readJsonBody } from "./http";
import { hashPin } from "../pin-hash";

/**
 * Freigabe eines TAGs für die Übernahme (Re-Claim, Tag-Claiming-Spezifikation
 * §6.3).
 *
 * Der Owner erzeugt eine **neue** Claim-PIN. Der Server speichert nur den Hash
 * (`tag_claim_credentials`), setzt `tag_routing.claim_state = 'claimable'` und
 * gibt die PIN genau einmal zurück. Bis zum erfolgreichen Claim behält der Owner
 * seinen Zugriff; der Claim selbst erhöht `access_version` und löscht die
 * Sitzungen des alten Owners (bereits in `POST /api/v1/claim` umgesetzt).
 *
 * Weg des neuen Besitzers: `POST /api/v1/claim { tagId, pin }` – der
 * Credential-Zweig des Claim-Handlers prüft Hash, Ablauf und `claim_state`.
 */

export interface HandoverEnv extends AdminAuthEnv {
  /** Pepper der PIN-Hashes (Pflicht; ohne ihn gibt es keine Freigabe). */
  APP_PIN_PEPPER_S01?: string;
  /** Gültigkeit der Übergabe-PIN in Tagen; Default 14, maximal 90. */
  HANDOVER_TTL_DAYS?: string;
  /** Injizierbar für deterministische Tests. */
  now?: () => Date;
}

const DEFAULT_TTL_DAYS = 14;
const MAX_TTL_DAYS = 90;
const DAY_MS = 86_400_000;
const PIN_MIN = 10_000_000;
const PIN_RANGE = 90_000_000;

interface RoutingStateRow {
  tag_id: string;
  status: string;
  claim_state: string | null;
}

interface HandoverStateRow {
  claim_state: string | null;
  credential_status: string | null;
  expires_at: string | null;
}

function ttlDays(env: HandoverEnv): number {
  const parsed = Number.parseInt(env.HANDOVER_TTL_DAYS ?? "", 10);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= MAX_TTL_DAYS ? parsed : DEFAULT_TTL_DAYS;
}

/** 8-stellige PIN aus kryptografischen Zufallswerten. */
function handoverPin(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(PIN_MIN + (bytes[0] % PIN_RANGE));
}

function nowOf(env: HandoverEnv): Date {
  return env.now?.() ?? new Date();
}

/** `GET /api/v1/tags/{tagId}/claim-pin` – Status ohne PIN und ohne Hash. */
export async function getTagClaimPin(
  request: Request,
  env: HandoverEnv,
  tagId: string | undefined,
): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await env.APP_DB.prepare(
    `SELECT r.claim_state, c.status AS credential_status, c.expires_at
       FROM tag_routing r
       LEFT JOIN tag_claim_credentials c ON c.tag_id = r.tag_id
      WHERE r.tag_id = ?1 LIMIT 1`,
  )
    .bind(tagId)
    .first<HandoverStateRow>();

  if (!row) return notFound();

  const open = row.credential_status === "open" && typeof row.expires_at === "string";
  const configured =
    row.claim_state === "claimable" && open && Date.parse(row.expires_at ?? "") > nowOf(env).getTime();

  return json({
    configured,
    ...(open ? { expiresAt: row.expires_at } : {}),
  });
}

/** `PUT /api/v1/tags/{tagId}/claim-pin` – PIN erzeugen (einmalige Anzeige). */
export async function createTagClaimPin(
  request: Request,
  env: HandoverEnv,
  tagId: string | undefined,
): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await env.APP_DB.prepare(
    "SELECT tag_id, status, claim_state FROM tag_routing WHERE tag_id = ?1 LIMIT 1",
  )
    .bind(tagId)
    .first<RoutingStateRow>();

  if (!row) return notFound();
  if (row.status !== "active") {
    return fail(409, "invalid_transition", "Nur ein aktives TAG kann übergeben werden.");
  }

  const pepper = env.APP_PIN_PEPPER_S01;
  if (!pepper) return fail(503, "config_invalid", "Die PIN-Erzeugung ist nicht konfiguriert.");

  // Optional: Der Owner darf eine eigene PIN vorgeben (4–20 Ziffern) und die
  // Laufzeit in Tagen bestimmen; sonst gelten Zufalls-PIN und Default-TTL.
  const body = (await readJsonBody(request)) ?? {};
  const requestedPin = typeof body.pin === "string" ? body.pin.replace(/\s+/g, "") : "";
  if (requestedPin && !/^\d{4,20}$/.test(requestedPin)) {
    return fail(400, "validation_failed", "Die PIN braucht 4 bis 20 Ziffern.", "pin");
  }
  const requestedDays = body.expiresInDays;
  const days =
    typeof requestedDays === "number" && Number.isSafeInteger(requestedDays) && requestedDays >= 1 && requestedDays <= MAX_TTL_DAYS
      ? requestedDays
      : ttlDays(env);

  const now = nowOf(env);
  const stamp = now.toISOString();
  const expiresAt = new Date(now.getTime() + days * DAY_MS).toISOString();
  const pin = requestedPin || handoverPin();
  const hash = await hashPin(tagId, pin, pepper);

  try {
    await env.APP_DB.batch([
      env.APP_DB.prepare(
        `INSERT INTO tag_claim_credentials
           (tag_id, claim_pin_hash, pin_version, status, expires_at, created_by_sub, created_at, updated_at)
         VALUES (?1, ?2, 1, 'open', ?3, ?4, ?5, ?5)
         ON CONFLICT(tag_id) DO UPDATE SET
           claim_pin_hash = excluded.claim_pin_hash,
           pin_version = tag_claim_credentials.pin_version + 1,
           status = 'open',
           expires_at = excluded.expires_at,
           created_by_sub = excluded.created_by_sub,
           updated_at = excluded.updated_at`,
      ).bind(tagId, hash, expiresAt, auth.context.identity.sub, stamp),
      env.APP_DB.prepare("UPDATE tag_routing SET claim_state = 'claimable', updated_at = ?2 WHERE tag_id = ?1").bind(
        tagId,
        stamp,
      ),
    ]);
  } catch {
    return fail(500, "handover_failed", "Die Übergabe konnte nicht freigegeben werden.");
  }

  // Die PIN verlässt den Server genau einmal; gespeichert ist nur der Hash.
  return json({ configured: true, pin, expiresAt }, 201);
}

/** `DELETE /api/v1/tags/{tagId}/claim-pin` – Freigabe widerrufen. */
export async function revokeTagClaimPin(
  request: Request,
  env: HandoverEnv,
  tagId: string | undefined,
): Promise<Response> {
  const auth = await requireOwner(request, env, tagId);
  if (!auth.ok) return auth.response;
  if (!tagId) return notFound();

  const row = await env.APP_DB.prepare("SELECT tag_id FROM tag_routing WHERE tag_id = ?1 LIMIT 1")
    .bind(tagId)
    .first<{ tag_id: string }>();

  if (!row) return notFound();

  const stamp = nowOf(env).toISOString();
  await env.APP_DB.batch([
    env.APP_DB.prepare(
      "UPDATE tag_claim_credentials SET status = 'revoked', updated_at = ?2 WHERE tag_id = ?1 AND status = 'open'",
    ).bind(tagId, stamp),
    env.APP_DB.prepare(
      "UPDATE tag_routing SET claim_state = NULL, updated_at = ?2 WHERE tag_id = ?1 AND claim_state = 'claimable'",
    ).bind(tagId, stamp),
  ]);

  return json({ configured: false });
}
