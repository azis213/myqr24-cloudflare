/**
 * Signiertes Session-Token (Spezifikation 8.2) – ohne D1- und Bindings-Zugriff,
 * damit andere Worker es unverändert importieren können.
 *
 * Format: `v1.<base64url(payload)>.<base64url(hmac-sha256)>`
 * Es gibt kein `alg`-Feld und keine JWT-Bibliothek; die Version steht fest im
 * Präfix. Unbekanntes Präfix → `wrong_version`.
 */
import { fromBase64Url, toBase64Url, timingSafeEqual } from "../http";

export const SESSION_TOKEN_VERSION = "v1";
const MAX_TOKEN_LENGTH = 4096;
const DEFAULT_CLOCK_SKEW_SECONDS = 60;

export type SessionFailureReason =
  | "malformed"
  | "wrong_version"
  | "bad_signature"
  | "expired"
  | "not_yet_valid";

export interface SessionClaims {
  sub: string;
  email: string;
  region: string;
  /** Immer vorhanden; reguläre Konten haben ein leeres Array (Abschnitt 8.2.1). */
  roles: string[];
  iat: number;
  exp: number;
  jti: string;
}

export type SessionVerification =
  | { valid: true; claims: SessionClaims }
  | { valid: false; reason: SessionFailureReason };

export interface SignSessionInput {
  sub: string;
  email: string;
  region: string;
  roles: string[];
  ttlSeconds: number;
  now?: number;
}

export interface VerifySessionOptions {
  previousSecret?: string;
  now?: number;
  clockSkewSeconds?: number;
}

async function hmac(secret: string, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));

  return new Uint8Array(signature);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function parseClaims(payloadJson: string): SessionClaims | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }

  const candidate = parsed as Record<string, unknown>;

  if (
    typeof candidate.sub !== "string" ||
    typeof candidate.email !== "string" ||
    typeof candidate.region !== "string" ||
    !isStringArray(candidate.roles) ||
    typeof candidate.iat !== "number" ||
    typeof candidate.exp !== "number" ||
    typeof candidate.jti !== "string"
  ) {
    return null;
  }

  return {
    sub: candidate.sub,
    email: candidate.email,
    region: candidate.region,
    roles: [...candidate.roles].sort(),
    iat: candidate.iat,
    exp: candidate.exp,
    jti: candidate.jti,
  };
}

export async function signSessionToken(
  input: SignSessionInput,
  secret: string,
): Promise<{ token: string; claims: SessionClaims }> {
  if (secret === "") {
    throw new Error("session signing secret is not configured");
  }

  const issuedAt = input.now ?? Math.floor(Date.now() / 1000);

  const claims: SessionClaims = {
    sub: input.sub,
    email: input.email,
    region: input.region,
    roles: [...new Set(input.roles)].sort(),
    iat: issuedAt,
    exp: issuedAt + input.ttlSeconds,
    jti: toBase64Url(crypto.getRandomValues(new Uint8Array(16))),
  };

  /* Feste Schlüsselreihenfolge: derselbe Input ergibt dasselbe Token. */
  const payload = JSON.stringify({
    sub: claims.sub,
    email: claims.email,
    region: claims.region,
    roles: claims.roles,
    iat: claims.iat,
    exp: claims.exp,
    jti: claims.jti,
  });

  const signingInput = `${SESSION_TOKEN_VERSION}.${toBase64Url(new TextEncoder().encode(payload))}`;
  const signature = toBase64Url(await hmac(secret, signingInput));

  return { token: `${signingInput}.${signature}`, claims };
}

export async function verifySessionToken(
  token: string,
  secret: string,
  options: VerifySessionOptions = {},
): Promise<SessionVerification> {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return { valid: false, reason: "malformed" };
  }

  const parts = token.split(".");

  if (parts.length !== 3 || parts[0] === "") {
    return { valid: false, reason: "malformed" };
  }

  if (parts[0] !== SESSION_TOKEN_VERSION) {
    return { valid: false, reason: "wrong_version" };
  }

  const payloadBytes = fromBase64Url(parts[1]);

  if (!payloadBytes) {
    return { valid: false, reason: "malformed" };
  }

  const claims = parseClaims(new TextDecoder().decode(payloadBytes));

  if (claims === null) {
    return { valid: false, reason: "malformed" };
  }

  if (secret === "") {
    return { valid: false, reason: "bad_signature" };
  }

  const signingInput = `${SESSION_TOKEN_VERSION}.${parts[1]}`;
  const expected = toBase64Url(await hmac(secret, signingInput));

  let signatureValid = timingSafeEqual(expected, parts[2]);

  if (!signatureValid && options.previousSecret) {
    const previous = toBase64Url(await hmac(options.previousSecret, signingInput));
    signatureValid = timingSafeEqual(previous, parts[2]);
  }

  if (!signatureValid) {
    return { valid: false, reason: "bad_signature" };
  }

  const now = options.now ?? Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? DEFAULT_CLOCK_SKEW_SECONDS;

  if (claims.exp <= now) {
    return { valid: false, reason: "expired" };
  }

  if (claims.iat > now + skew) {
    return { valid: false, reason: "not_yet_valid" };
  }

  return { valid: true, claims };
}
