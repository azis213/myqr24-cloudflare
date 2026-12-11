/**
 * PKCE (RFC 7636) für öffentliche Clients (SPA, statische Seiten).
 *
 * Der Browser schickt beim Login nur `code_challenge = BASE64URL(SHA-256(verifier))`.
 * Der Verifier bleibt im Browser und wird erst beim Tausch von Code gegen Token
 * mitgeschickt. Damit ist ein abgefangener Code ohne Verifier wertlos – der
 * API-Key bleibt Server-Clients vorbehalten.
 */
export interface CodeChallengeRow {
  code_hash: string;
  method: "S256";
  challenge: string;
  created_at: string;
}

export async function saveCodeChallenge(
  db: D1Database,
  input: { codeHash: string; challenge: string; now: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account_pkce_challenges (code_hash, method, challenge, created_at)
       VALUES (?1, 'S256', ?2, ?3)
       ON CONFLICT(code_hash) DO UPDATE SET challenge = excluded.challenge`,
    )
    .bind(input.codeHash, input.challenge, input.now)
    .run();
}

export async function findCodeChallenge(
  db: D1Database,
  codeHash: string,
): Promise<CodeChallengeRow | null> {
  const row = await db
    .prepare(
      `SELECT code_hash, method, challenge, created_at
         FROM account_pkce_challenges
        WHERE code_hash = ?1`,
    )
    .bind(codeHash)
    .first<CodeChallengeRow>();

  return row ?? null;
}

export async function deleteCodeChallenge(db: D1Database, codeHash: string): Promise<void> {
  await db.prepare("DELETE FROM account_pkce_challenges WHERE code_hash = ?1").bind(codeHash).run();
}
