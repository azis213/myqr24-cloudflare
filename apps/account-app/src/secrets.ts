/**
 * Secret-Auflösung für den Account-Worker.
 *
 * Konvention (wie `apps/edge-router`): **Binding-Name ist umgebungsunabhängig**,
 * `secret_name` in `wrangler.toml` ist es nicht.
 *
 *   [[env.staging.secrets_store_secrets]]
 *   binding     = "ACCOUNT_SESSION_SIGNING_SECRET"
 *   secret_name = "ACCOUNT_SESSION_SIGNING_SECRET_S01"
 *
 *   [[env.production.secrets_store_secrets]]
 *   binding     = "ACCOUNT_SESSION_SIGNING_SECRET"
 *   secret_name = "ACCOUNT_SESSION_SIGNING_SECRET_P01"
 *
 * Damit ist der Code für alle Umgebungen identisch und eine Rotation ist ein
 * Store-Schreibvorgang ohne Deployment. Lokal trägt derselbe Binding-Name den
 * Klartext aus `.dev.vars`.
 *
 * Secrets-Store-Bindings sind asynchron (`await binding.get()`). Alles, was nicht
 * auflösbar ist – fehlendes Binding, `undefined`, leerer Wert, werfendes `get()` –
 * ergibt `""`, was jeder Aufrufer als "nicht konfiguriert" behandelt (fail closed).
 */
import type { AccountEnv, SecretValue, SecretsStoreSecretBinding } from "./env";

/** Umgebungsunabhängige Binding-Namen je Secret-Slot. */
export const SECRET_BINDINGS = {
  sessionSigning: "ACCOUNT_SESSION_SIGNING_SECRET",
  sessionSigningPrevious: "ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS",
  emailAccountPwd: "ACCOUNT_EMAIL_ACCOUNT_PWD",
  frontendApiKey: "ACCOUNT_FRONTEND_API_KEY",
} as const;

export type SecretSlot = keyof typeof SECRET_BINDINGS;

const resolvedSecrets = new WeakMap<object, string>();

function isSecretsStoreBinding(value: unknown): value is SecretsStoreSecretBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SecretsStoreSecretBinding).get === "function"
  );
}

export async function readSecret(binding: SecretValue): Promise<string> {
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
    /* Ein fehlgeschlagener Lookup bleibt uncached, damit ein transienter Fehler sich erholt. */
    return "";
  }
}

/** Liest den Wert des Slots über seinen umgebungsunabhängigen Binding-Namen. */
export async function readSecretSlot(env: AccountEnv, slot: SecretSlot): Promise<string> {
  return readSecret(env[SECRET_BINDINGS[slot]] as SecretValue);
}

export async function resolveSessionSigningSecret(env: AccountEnv): Promise<string> {
  return readSecretSlot(env, "sessionSigning");
}

export async function resolveSessionSigningSecretPrevious(env: AccountEnv): Promise<string> {
  return readSecretSlot(env, "sessionSigningPrevious");
}

export async function resolveEmailAccountPassword(env: AccountEnv): Promise<string> {
  return readSecretSlot(env, "emailAccountPwd");
}

export async function resolveFrontendApiKey(env: AccountEnv): Promise<string> {
  return readSecretSlot(env, "frontendApiKey");
}
