/**
 * Secret resolution for the myQR24 edge workers.
 *
 * All secrets are Cloudflare **Secrets Store** bindings. The binding name is
 * identical in every environment; which account secret it points at is
 * deployment configuration in the Wrangler file:
 *
 *   [[env.staging.secrets_store_secrets]]
 *   binding     = "FEISTEL_SECRET"
 *   store_id    = "<account store id>"
 *   secret_name = "FEISTEL_SECRET_S01"
 *
 *   [[env.production.secrets_store_secrets]]
 *   binding     = "FEISTEL_SECRET"
 *   store_id    = "<account store id>"
 *   secret_name = "FEISTEL_SECRET_P01"
 *
 * So one code build serves every environment: Staging (`*_S01`) and Production
 * (`*_P01`) differ only in that file. The scan worker and the codec worker can
 * bind the *same* account secret, which makes key parity structural instead of
 * a per-deployment promise.
 *
 * Secrets Store bindings are asynchronous: the value is read with
 * `await env.FEISTEL_SECRET.get()`. The scan path runs this for every tag, so a
 * resolved value is cached per isolate; the first request of an isolate pays
 * the lookup, every later one reads memory.
 *
 * Local development and unit tests do not bind the store. There the same names
 * carry the plain value from the ignored `.dev.vars` file or from a test
 * fixture, so `readSecret` accepts both shapes. Anything else - a missing
 * binding, an empty value, a throwing `get()` - resolves to `""`, which every
 * caller treats as "unavailable" (fail closed).
 */
export interface SecretsStoreSecretBinding {
  get(): Promise<string>;
}

export interface SecretSource {
  /** Account secret holding the Feistel key of this environment. */
  FEISTEL_SECRET?: unknown;
  /** Account secret holding the redirect signing key of this environment. */
  REDIRECT_SIGNING_SECRET?: unknown;
  /** Optional account secret for the internal app bootstrap redirect. */
  APP_BOOTSTRAP_SECRET?: unknown;
  /** Account secret with the codec service key (codec worker only). */
  TAG_CODEC_API_KEY?: unknown;
  /** Wrangler merges vars and bindings into one flat object. */
  [name: string]: unknown;
}

/**
 * Resolved values per binding object. A binding is a stable object for the
 * lifetime of an isolate, so a WeakMap keeps the cache from outliving it.
 */
const resolvedSecrets = new WeakMap<object, string>();

function isSecretsStoreBinding(value: unknown): value is SecretsStoreSecretBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SecretsStoreSecretBinding).get === "function"
  );
}

async function readSecret(binding: unknown): Promise<string> {
  if (typeof binding === "string") {
    return binding;
  }

  if (!isSecretsStoreBinding(binding)) {
    return "";
  }

  const cached = resolvedSecrets.get(binding);

  if (cached !== undefined) {
    return cached;
  }

  try {
    const value = await binding.get();
    const resolved = typeof value === "string" ? value : "";

    resolvedSecrets.set(binding, resolved);

    return resolved;
  } catch {
    /* A failed lookup stays uncached so a transient error can recover. */
    return "";
  }
}

export async function resolveFeistelSecret(env: SecretSource): Promise<string> {
  return readSecret(env.FEISTEL_SECRET);
}

export async function resolveRedirectSigningSecret(
  env: SecretSource,
): Promise<string> {
  return readSecret(env.REDIRECT_SIGNING_SECRET);
}

export async function resolveAppBootstrapSecret(
  env: SecretSource,
): Promise<string> {
  return readSecret(env.APP_BOOTSTRAP_SECRET);
}

export async function resolveCodecApiKey(env: SecretSource): Promise<string> {
  return readSecret(env.TAG_CODEC_API_KEY);
}