/**
 * Einmal-Codes für den Rücksprung in eine aufrufende App (Muster B, 15.2).
 * Gespeichert wird nur `SHA-256(code)`; der Code ist an `redirect_uri` gebunden
 * und wird beim Tausch verbraucht.
 */
import type { RegionCode } from "../regions";

export interface AuthCodeRow {
  code_hash: string;
  account_id: string;
  region: RegionCode;
  redirect_uri: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface CreateAuthCodeInput {
  codeHash: string;
  accountId: string;
  region: RegionCode;
  redirectUri: string;
  expiresAt: string;
  now: string;
}

export async function createAuthCode(db: D1Database, input: CreateAuthCodeInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account_auth_codes
         (code_hash, account_id, region, redirect_uri, expires_at, used_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)`,
    )
    .bind(input.codeHash, input.accountId, input.region, input.redirectUri, input.expiresAt, input.now)
    .run();
}

export type ConsumeAuthCodeResult =
  | { ok: true; row: AuthCodeRow }
  | { ok: false; reason: "code_invalid" | "code_expired" | "code_used" | "invalid_redirect_uri" };

export interface ConsumeAuthCodeInput {
  codeHash: string;
  redirectUri: string;
  now: string;
  nowMillis: number;
}

export async function consumeAuthCode(
  db: D1Database,
  input: ConsumeAuthCodeInput,
): Promise<ConsumeAuthCodeResult> {
  const row = await db
    .prepare(
      `SELECT code_hash, account_id, region, redirect_uri, expires_at, used_at, created_at
         FROM account_auth_codes
        WHERE code_hash = ?1`,
    )
    .bind(input.codeHash)
    .first<AuthCodeRow>();

  if (!row) {
    return { ok: false, reason: "code_invalid" };
  }

  if (row.redirect_uri !== input.redirectUri) {
    return { ok: false, reason: "invalid_redirect_uri" };
  }

  if (row.used_at !== null) {
    return { ok: false, reason: "code_used" };
  }

  const expiresMillis = Date.parse(row.expires_at);

  if (!Number.isFinite(expiresMillis) || expiresMillis <= input.nowMillis) {
    return { ok: false, reason: "code_expired" };
  }

  await db
    .prepare("UPDATE account_auth_codes SET used_at = ?2 WHERE code_hash = ?1")
    .bind(input.codeHash, input.now)
    .run();

  return { ok: true, row };
}
