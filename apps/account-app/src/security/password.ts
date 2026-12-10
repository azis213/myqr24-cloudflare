/**
 * Passwort-Hashing mit PBKDF2-HMAC-SHA-256 (Spezifikation 8.1).
 *
 * Format: `pbkdf2-sha256$<iterationen>$<digest-base64url>`; der Salt steht
 * separat in `accounts.password_salt`. Die Iterationszahl wird im Hash
 * mitgeschrieben und ist damit ohne Migration erhöhbar.
 */
import { fromBase64Url, toBase64Url } from "../http";

export const PASSWORD_HASH_ALGORITHM = "pbkdf2-sha256";
export const PASSWORD_HASH_ITERATIONS = 100_000;

const SALT_BYTES = 16;
const HASH_BITS = 256;
const MIN_ITERATIONS = 10_000;
const MAX_ITERATIONS = 1_000_000;

async function derive(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as unknown as BufferSource,
      iterations,
    },
    key,
    HASH_BITS,
  );

  return new Uint8Array(bits);
}

function equalConstantTime(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) {
    return false;
  }

  let mismatch = 0;

  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left[index] ^ right[index];
  }

  return mismatch === 0;
}

export interface PasswordHash {
  hash: string;
  salt: string;
}

export async function hashPassword(
  password: string,
  iterations: number = PASSWORD_HASH_ITERATIONS,
): Promise<PasswordHash> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);

  const digest = await derive(password, salt, iterations);

  return {
    hash: `${PASSWORD_HASH_ALGORITHM}$${iterations}$${toBase64Url(digest)}`,
    salt: toBase64Url(salt),
  };
}

/**
 * Prüft ein Passwort gegen den gespeicherten Hash. Unbekannte Formate, fehlende
 * Felder und unplausible Iterationen ergeben `false` (fail closed).
 */
export async function verifyPassword(
  password: string,
  hash: string,
  salt: string,
): Promise<boolean> {
  const parts = hash.split("$");

  if (parts.length !== 3 || parts[0] !== PASSWORD_HASH_ALGORITHM) {
    return false;
  }

  const iterations = Number.parseInt(parts[1], 10);

  if (!Number.isSafeInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return false;
  }

  const saltBytes = fromBase64Url(salt);
  const expected = fromBase64Url(parts[2]);

  if (!saltBytes || !expected) {
    return false;
  }

  const digest = await derive(password, saltBytes, iterations);

  return equalConstantTime(digest, expected);
}

const DUMMY_SALT = new Uint8Array(SALT_BYTES);

/**
 * Verbrennt die Rechenzeit einer echten Prüfung. Wird bei unbekannter E-Mail
 * aufgerufen, damit die Antwort nicht schneller ist als bei falschem Passwort.
 */
export async function burnPasswordTime(password: string): Promise<void> {
  await derive(password, DUMMY_SALT, PASSWORD_HASH_ITERATIONS);
}
