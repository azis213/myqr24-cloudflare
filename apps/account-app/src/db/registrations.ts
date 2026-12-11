/**
 * Offene Registrierungen (Spezifikation 5.3/5.4).
 *
 * Eine Registrierung ist noch kein Konto: gespeichert werden nur die
 * normalisierte E-Mail, die Region und der SHA-256-Hash des Einmal-Tokens.
 * Der `accounts`-Datensatz entsteht erst beim Einlösen des Tokens, zusammen mit
 * dem Passwort. Der Klartext-Token wird nie gespeichert.
 */
import type { RegionCode } from "../regions";

export interface RegistrationRow {
  id: string;
  email: string;
  region: RegionCode;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

const COLUMNS = "id, email, region, token_hash, expires_at, used_at, created_at";

export interface CreateRegistrationInput {
  id: string;
  email: string;
  region: RegionCode;
  tokenHash: string;
  expiresAt: string;
  now: string;
}

/**
 * Legt eine offene Registrierung an oder rotiert den Token einer bestehenden.
 *
 * Pro Adresse existiert genau eine Zeile (`UNIQUE(email)`). Ein erneuter Aufruf
 * – egal ob über `POST /register` oder `POST /resend-verification` – ersetzt
 * deshalb `token_hash`, `expires_at` und `created_at` und setzt `used_at` auf
 * NULL. Damit gilt immer nur der zuletzt versendete Link, und `UNIQUE(email)`
 * verhindert nebenläufige Doppelanlagen.
 */
export async function upsertRegistration(
  db: D1Database,
  input: CreateRegistrationInput,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account_registrations (id, email, region, token_hash, expires_at, used_at, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)
       ON CONFLICT(email) DO UPDATE SET
         region      = excluded.region,
         token_hash  = excluded.token_hash,
         expires_at  = excluded.expires_at,
         used_at     = NULL,
         created_at  = excluded.created_at`,
    )
    .bind(input.id, input.email, input.region, input.tokenHash, input.expiresAt, input.now)
    .run();
}

export async function findRegistrationByTokenHash(
  db: D1Database,
  tokenHash: string,
): Promise<RegistrationRow | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM account_registrations WHERE token_hash = ?1`)
    .bind(tokenHash)
    .first<RegistrationRow>();

  return row ?? null;
}

export async function findRegistrationByEmail(
  db: D1Database,
  email: string,
): Promise<RegistrationRow | null> {
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM account_registrations WHERE email = ?1`)
    .bind(email)
    .first<RegistrationRow>();

  return row ?? null;
}

/** Markiert den eingelösten Token als verbraucht (Einmalnutzung). */
export async function markRegistrationUsed(
  db: D1Database,
  registrationId: string,
  now: string,
): Promise<void> {
  await db
    .prepare("UPDATE account_registrations SET used_at = ?2 WHERE id = ?1")
    .bind(registrationId, now)
    .run();
}

/** Entfernt abgelaufene, nie eingelöste Registrierungen (Datensparsamkeit, 7.4). */
export async function deleteExpiredRegistrations(
  db: D1Database,
  now: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM account_registrations WHERE used_at IS NULL AND expires_at <= ?1")
    .bind(now)
    .run();
}
