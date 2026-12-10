/**
 * Verifikations-Tokens (Spezifikation 5.4). Gespeichert wird nur der
 * SHA-256-Hash des Klartext-Tokens; jedes Token ist einmal verwendbar.
 */

export interface EmailVerificationRow {
  id: string;
  account_id: string;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface CreateVerificationInput {
  id: string;
  accountId: string;
  tokenHash: string;
  expiresAt: string;
  now: string;
}

export async function createEmailVerification(
  db: D1Database,
  input: CreateVerificationInput,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account_email_verifications (id, account_id, token_hash, expires_at, used_at, created_at)
       VALUES (?1, ?2, ?3, ?4, NULL, ?5)`,
    )
    .bind(input.id, input.accountId, input.tokenHash, input.expiresAt, input.now)
    .run();
}

export async function findEmailVerification(
  db: D1Database,
  tokenHash: string,
): Promise<EmailVerificationRow | null> {
  const row = await db
    .prepare(
      `SELECT id, account_id, token_hash, expires_at, used_at, created_at
         FROM account_email_verifications
        WHERE token_hash = ?1`,
    )
    .bind(tokenHash)
    .first<EmailVerificationRow>();

  return row ?? null;
}

export async function markEmailVerificationUsed(
  db: D1Database,
  verificationId: string,
  now: string,
): Promise<void> {
  await db
    .prepare("UPDATE account_email_verifications SET used_at = ?2 WHERE id = ?1")
    .bind(verificationId, now)
    .run();
}

/** Entwertet offene Tokens, damit immer nur der neueste Link gilt. */
export async function invalidateOpenVerifications(
  db: D1Database,
  accountId: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE account_email_verifications
          SET used_at = ?2
        WHERE account_id = ?1 AND used_at IS NULL`,
    )
    .bind(accountId, now)
    .run();
}
