/**
 * Datenzugriff für Konten und Rollen. Reines SQL, keine HTTP-Kenntnis.
 * Jede Funktion arbeitet auf der Datenbank genau einer Region.
 */
import type { RegionCode } from "../regions";

export type AccountStatus = "unverified" | "active" | "locked" | "disabled";

export interface AccountRow {
  id: string;
  email: string;
  region: RegionCode;
  status: AccountStatus;
  password_hash: string;
  password_salt: string;
  email_verified_at: string | null;
  failed_login_count: number;
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = `id, email, region, status, password_hash, password_salt,
  email_verified_at, failed_login_count, locked_until, last_login_at, created_at, updated_at`;

export async function findAccountByEmail(
  db: D1Database,
  email: string,
): Promise<AccountRow | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM accounts WHERE email = ?1`)
    .bind(email)
    .first<AccountRow>();

  return row ?? null;
}

export async function findAccountById(db: D1Database, id: string): Promise<AccountRow | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM accounts WHERE id = ?1`)
    .bind(id)
    .first<AccountRow>();

  return row ?? null;
}

export interface CreateAccountInput {
  id: string;
  email: string;
  region: RegionCode;
  passwordHash: string;
  passwordSalt: string;
  now: string;
}

/**
 * Legt ein Konto mit Status `unverified` an. Eine `UNIQUE`-Verletzung wird
 * durchgereicht; Aufrufer prüfen vorher auf Existenz.
 */
export async function createAccount(db: D1Database, input: CreateAccountInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO accounts (
         id, email, region, status, password_hash, password_salt,
         email_verified_at, failed_login_count, locked_until, last_login_at,
         created_at, updated_at
       ) VALUES (?1, ?2, ?3, 'unverified', ?4, ?5, NULL, 0, NULL, NULL, ?6, ?6)`,
    )
    .bind(input.id, input.email, input.region, input.passwordHash, input.passwordSalt, input.now)
    .run();
}

export async function markEmailVerified(
  db: D1Database,
  accountId: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE accounts
          SET status = 'active', email_verified_at = ?2, updated_at = ?2
        WHERE id = ?1`,
    )
    .bind(accountId, now)
    .run();
}

export interface FailedLoginInput {
  accountId: string;
  maxAttempts: number;
  lockSeconds: number;
  now: string;
  nowMillis: number;
}

/** Zählt einen Fehlversuch und sperrt das Konto beim Erreichen der Schwelle. */
export async function recordFailedLogin(
  db: D1Database,
  input: FailedLoginInput,
): Promise<{ lockedUntil: string | null }> {
  const row = await db
    .prepare("SELECT failed_login_count FROM accounts WHERE id = ?1")
    .bind(input.accountId)
    .first<{ failed_login_count: number }>();

  const nextCount = (row?.failed_login_count ?? 0) + 1;

  if (nextCount >= input.maxAttempts) {
    const lockedUntil = new Date(input.nowMillis + input.lockSeconds * 1000).toISOString();

    await db
      .prepare(
        `UPDATE accounts
            SET failed_login_count = 0, locked_until = ?2, updated_at = ?3
          WHERE id = ?1`,
      )
      .bind(input.accountId, lockedUntil, input.now)
      .run();

    return { lockedUntil };
  }

  await db
    .prepare(
      `UPDATE accounts
          SET failed_login_count = ?2, updated_at = ?3
        WHERE id = ?1`,
    )
    .bind(input.accountId, nextCount, input.now)
    .run();

  return { lockedUntil: null };
}

export async function recordSuccessfulLogin(
  db: D1Database,
  accountId: string,
  now: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE accounts
          SET failed_login_count = 0, locked_until = NULL, last_login_at = ?2, updated_at = ?2
        WHERE id = ?1`,
    )
    .bind(accountId, now)
    .run();
}

/** Rollen des Kontos, sortiert und dedupliziert (Claim `roles`). */
export async function listAccountRoles(db: D1Database, accountId: string): Promise<string[]> {
  const result = await db
    .prepare("SELECT role FROM account_roles WHERE account_id = ?1 ORDER BY role")
    .bind(accountId)
    .all<{ role: string }>();

  const roles = (result.results ?? []).map((row) => row.role);

  return [...new Set(roles)].sort();
}
