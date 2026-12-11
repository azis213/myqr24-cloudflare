/**
 * Zugangslimit für geschlossene Testphasen (`HOME_APP_USER_COUNT`).
 *
 * Zählt **verschiedene Konten**, die sich auf dieser Umgebung anmelden dürfen.
 * Die Aufnahme passiert einmalig beim ersten erfolgreichen Login; danach bleibt
 * der Zugang dauerhaft. `limit = 0` bedeutet unbegrenzt (Produktion).
 *
 * Die Prüfung ist absichtlich ein einziges `INSERT … SELECT`: Die Bedingung
 * „noch Platz und noch kein Mitglied" wird in derselben Anweisung ausgewertet,
 * deshalb kann auch ein paralleler Login das Limit nicht überschreiten.
 * KV ist ausdrücklich **nicht** beteiligt (KV ist Konfiguration, nicht Zustand).
 */
import type { RegionCode } from "../regions";

export interface QuotaClaimInput {
  accountSub: string;
  region: RegionCode;
  now: string;
  limit: number;
}

export interface QuotaClaimResult {
  allowed: boolean;
  used: number;
  limit: number;
}

/** Anzahl der bereits gezählten Konten in dieser Region-Datenbank. */
export async function countQuotaMembers(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS used FROM access_quota_members")
    .first<{ used: number }>();

  return row?.used ?? 0;
}

/** `true`, wenn das Limit erreicht ist und keine weiteren Konten aufgenommen werden. */
export async function isQuotaReached(db: D1Database, limit: number): Promise<boolean> {
  if (limit <= 0) {
    return false;
  }

  return (await countQuotaMembers(db)) >= limit;
}

/**
 * Nimmt das Konto in die Zugangsliste auf, wenn noch Platz ist.
 * Bereits aufgenommene Konten werden immer erlaubt (auch nach Absenkung des Limits).
 */
export async function claimQuotaSlot(
  db: D1Database,
  input: QuotaClaimInput,
): Promise<QuotaClaimResult> {
  if (input.limit <= 0) {
    return { allowed: true, used: 0, limit: 0 };
  }

  await db
    .prepare(
      `INSERT INTO access_quota_members (account_sub, region, first_login_at)
       SELECT ?1, ?2, ?3
        WHERE NOT EXISTS (SELECT 1 FROM access_quota_members WHERE account_sub = ?1)
          AND (SELECT COUNT(*) FROM access_quota_members) < ?4`,
    )
    .bind(input.accountSub, input.region, input.now, input.limit)
    .run();

  const member = await db
    .prepare("SELECT 1 AS present FROM access_quota_members WHERE account_sub = ?1")
    .bind(input.accountSub)
    .first<{ present: number }>();

  const used = await countQuotaMembers(db);

  return { allowed: member !== null && member !== undefined, used, limit: input.limit };
}

/** Gibt den Platz eines Kontos wieder frei (Support, Einzelfall). */
export async function releaseQuotaSlot(db: D1Database, accountSub: string): Promise<void> {
  await db
    .prepare("DELETE FROM access_quota_members WHERE account_sub = ?1")
    .bind(accountSub)
    .run();
}
