/**
 * Bindings und Variablen des Account-Workers.
 *
 * Secrets liegen als Secrets-Store-Binding vor. **Der Binding-Name ist
 * umgebungsunabhängig** (`ACCOUNT_…` ohne Suffix); nur `secret_name` in
 * `wrangler.toml` unterscheidet Staging (`*_S01`) und Production (`*_P01`).
 * Lokal trägt derselbe Binding-Name den Klartext aus `.dev.vars`
 * (siehe `SECRET_BINDINGS` in `secrets.ts`). Variablen sind immer Strings
 * (Wrangler `[vars]`).
 */
export interface SecretsStoreSecretBinding {
  get(): Promise<string>;
}

export type SecretValue = string | SecretsStoreSecretBinding | undefined;

export interface AccountEnv {
  /** Region `eu` (Jurisdiktion `eu`). */
  DB_EU?: D1Database;
  /** Region `world` (keine Jurisdiktion). */
  DB_WORLD?: D1Database;
  /** Region `us` (vorbereitet). */
  DB_US?: D1Database;

  ACCOUNT_SESSION_SIGNING_SECRET?: SecretValue;
  ACCOUNT_SESSION_SIGNING_SECRET_PREVIOUS?: SecretValue;
  ACCOUNT_EMAIL_ACCOUNT_PWD?: SecretValue;
  ACCOUNT_FRONTEND_API_KEY?: SecretValue;

  API_BASE_PATH?: string;
  REGIONS_ENABLED?: string;
  WORKER_REGION?: string;
  PUBLIC_BASE_URL?: string;
  SESSION_TTL_SECONDS?: string;
  VERIFY_TOKEN_TTL_SECONDS?: string;
  LOGIN_MAX_FAILED_ATTEMPTS?: string;
  LOGIN_LOCK_SECONDS?: string;
  REQUEST_THROTTLE_WINDOW_SECONDS?: string;
  REQUEST_THROTTLE_MAX?: string;
  PASSWORD_MIN_LENGTH?: string;
  CORS_ALLOWED_ORIGINS?: string;
  SESSION_COOKIE_NAME?: string;
  SESSION_COOKIE_SECURE?: string;
  SESSION_COOKIE_SAME_SITE?: string;
  CSRF_COOKIE_NAME?: string;
  MAIL_DELIVERY?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_SECURE?: string;
  SMTP_USER?: string;
  MAIL_FROM?: string;
  MAIL_FROM_NAME?: string;
  SITE_NAME?: string;
  APP_REDIRECT_URIS?: string;
  AUTH_CODE_TTL_SECONDS?: string;
  CLIENT_TRANSPORT_POLICY?: string;
  OAUTH_PROVIDERS?: string;
  OAUTH_GOOGLE_CLIENT_ID?: string;

  /**
   * Geschlossene Testphase: Anzahl verschiedener Konten, die sich auf dieser
   * Umgebung anmelden dürfen. `0`/nicht gesetzt = unbegrenzt (Produktion).
   * Staging setzt `10`. Geprüft in Login, Registrierung und Aktivierung.
   */
  HOME_APP_USER_COUNT?: string;

  /** Zugriff über Binding-Namen (Secret-Auflösung, siehe `secrets.ts`). */
  readonly [bindingName: string]: unknown;
}
