/**
 * Secret resolution for the myQR24 edge workers.
 *
 * Exactly one name per slot is accepted: the versioned name (`*_S01`). The
 * unversioned names of pre-versioning deployments (`FEISTEL_SECRET`,
 * `REDIRECT_SIGNING_SECRET`, …) are deliberately not read any more. A rename
 * carries the existing value over, so moving to the versioned name is never a
 * key rotation; a worker that lacks a slot fails closed because every resolver
 * returns an empty string.
 *
 * Cloudflare binds secrets per worker and per environment. There is no
 * inheritance between workers and no global secret store, so a missing value
 * in one worker can never be satisfied by another worker's secret.
 */
export interface SecretSource {
  FEISTEL_SECRET_S01?: unknown;
  REDIRECT_SIGNING_SECRET_S01?: unknown;
  APP_BOOTSTRAP_SECRET_S01?: unknown;
  TAG_CODEC_API_KEY_S01?: unknown;
}

/** A usable secret is a non-empty string; anything else yields `""`. */
function readSecret(value: unknown): string {
  return typeof value === "string" && value.length > 0 ? value : "";
}

export function resolveFeistelSecret(env: SecretSource): string {
  return readSecret(env.FEISTEL_SECRET_S01);
}

export function resolveRedirectSigningSecret(env: SecretSource): string {
  return readSecret(env.REDIRECT_SIGNING_SECRET_S01);
}

export function resolveAppBootstrapSecret(env: SecretSource): string {
  return readSecret(env.APP_BOOTSTRAP_SECRET_S01);
}

export function resolveCodecApiKey(env: SecretSource): string {
  return readSecret(env.TAG_CODEC_API_KEY_S01);
}

/**
 * The single accepted name per worker slot. Deployment scripts only *verify*
 * that the name exists; they never write or rotate secret values.
 */
export const REQUIRED_SECRET_NAMES = {
  scan: {
    feistel: ["FEISTEL_SECRET_S01"],
  },
  codec: {
    feistel: ["FEISTEL_SECRET_S01"],
    apiKey: ["TAG_CODEC_API_KEY_S01"],
  },
} as const;
