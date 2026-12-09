/**
 * PIN-Hashing fuer Cloudflare Workers.
 *
 * `hash-wasm` (Argon2id) ist hier **nicht** verwendbar: die Workers-Runtime
 * verbietet das Kompilieren von WebAssembly zur Laufzeit
 * (`CompileError: WebAssembly.compile(): Wasm code generation disallowed by
 * embedder`). Ein Argon2-Pfad antwortet deshalb mit HTTP 500 und der PIN liesse
 * sich nie pruefen.
 *
 * Der PIN wird stattdessen mit PBKDF2-HMAC-SHA-256 ueber Web Crypto abgeleitet.
 * Der Pepper ist Teil des Passwortmaterials, damit ein Abfluss der D1-Daten
 * allein keine Offline-Bruteforce eines 4- bis 20-stelligen PINs erlaubt; die
 * TAG-ID bindet den Hash an genau ein TAG.
 *
 * Format: `pbkdf2-sha256$<iterationen>$<salt-base64url>$<hash-base64url>`
 */

export const PIN_HASH_ALGORITHM = "pbkdf2-sha256";

/**
 * Kalibrierung: hoch genug fuer einen kurzen PIN, niedrig genug fuer das
 * CPU-Budget einer Anfrage. Wird im Hash mitgeschrieben und ist damit ohne
 * Migration erhoehbar.
 */
export const PIN_HASH_ITERATIONS = 100_000;

const SALT_BYTES = 16;
const HASH_BITS = 256;
const MIN_ITERATIONS = 10_000;
const MAX_ITERATIONS = 1_000_000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function passwordMaterial(tagId: string, pin: string, pepper: string) {
  return new TextEncoder().encode(`${pepper}\u0000${tagId}\u0000${pin}`);
}

async function derive(tagId: string, pin: string, pepper: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", passwordMaterial(tagId, pin, pepper), "PBKDF2", false, ["deriveBits"]);
  const algorithm = { name: "PBKDF2" as const, hash: "SHA-256" as const, salt: salt as unknown as BufferSource, iterations };
  const bits = await crypto.subtle.deriveBits(algorithm, key, HASH_BITS);
  return new Uint8Array(bits);
}

function equalConstantTime(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

/** Erzeugt einen neuen PIN-Hash mit frischem Salt. */
export async function hashPin(
  tagId: string,
  pin: string,
  pepper: string,
  iterations: number = PIN_HASH_ITERATIONS,
): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derive(tagId, pin, pepper, salt, iterations);
  return `${PIN_HASH_ALGORITHM}$${iterations}$${toBase64Url(salt)}$${toBase64Url(derived)}`;
}

/**
 * Prueft einen PIN gegen den gespeicherten Hash. Unbekannte Formate, fehlende
 * Felder und unplausible Iterationen liefern `false` (fail closed).
 */
export async function verifyPinHash(tagId: string, pin: string, pepper: string, encoded: string): Promise<boolean> {
  const parts = encoded.split("$");
  if (parts.length !== 4 || parts[0] !== PIN_HASH_ALGORITHM) return false;
  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isSafeInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) return false;
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  if (!salt || !expected) return false;
  const derived = await derive(tagId, pin, pepper, salt, iterations);
  return equalConstantTime(derived, expected);
}