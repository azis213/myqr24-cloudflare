-- Canonical D1 schema of the myQR24 Account-App (single source of truth).
-- Idempotent: applied with `wrangler d1 execute <db> --file database/main.sql`.
-- Migrations are introduced only when a change cannot be expressed idempotently.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id                 TEXT PRIMARY KEY,
  email              TEXT NOT NULL UNIQUE,
  region             TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  status             TEXT NOT NULL CHECK (status IN ('unverified', 'active', 'locked', 'disabled')),
  password_hash      TEXT NOT NULL,
  password_salt      TEXT NOT NULL,
  email_verified_at  TEXT NULL,
  failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until       TEXT NULL,
  last_login_at      TEXT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS accounts_status_idx ON accounts(status);
CREATE INDEX IF NOT EXISTS accounts_region_idx ON accounts(region);

-- Offene Registrierungen (Abschnitt 5.3 der Spezifikation).
-- Der Konto-Datensatz in `accounts` entsteht erst, wenn der Aktivierungslink
-- geoeffnet und das Passwort festgelegt wurde. Bis dahin liegt hier nur die
-- Adresse, die Region und der SHA-256-Hash des Einmal-Tokens.
CREATE TABLE IF NOT EXISTS account_registrations (
  id         TEXT PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  region     TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at    TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS account_registrations_token_idx
  ON account_registrations(token_hash, used_at);

-- Abloesung der frueheren E-Mail-Verifikation am bestehenden Konto: Tokens
-- gehoerten zu einem bereits angelegten `accounts`-Datensatz. Idempotent, weil
-- `IF EXISTS`; auf einer frischen Datenbank entsteht die Tabelle nie.
DROP TABLE IF EXISTS account_email_verifications;

-- Rollen werden im Session-Token als `roles` mitgefuehrt (Abschnitt 8.2).
-- Bewusst ohne feste Werteliste im CHECK, damit neue Rollen keine Migration brauchen.
CREATE TABLE IF NOT EXISTS account_roles (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role <> '' AND length(role) <= 32),
  granted_at TEXT NOT NULL,
  granted_by TEXT NULL,
  PRIMARY KEY (account_id, role)
);

-- Einmal-Codes fuer den Ruecksprung in eine aufrufende App (Muster B, Abschnitt 15.2).
CREATE TABLE IF NOT EXISTS account_auth_codes (
  code_hash    TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  region       TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  redirect_uri TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  used_at      TEXT NULL,
  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS account_auth_codes_account_idx
  ON account_auth_codes(account_id, used_at);

-- PKCE-Challenges zu Einmal-Codes (RFC 7636). Getrennte Tabelle, damit das
-- Schema idempotent bleibt (kein ALTER TABLE). Eintrag entsteht mit dem Code
-- und wird beim Tausch geloescht; der Code selbst bleibt unveraendert.
CREATE TABLE IF NOT EXISTS account_pkce_challenges (
  code_hash  TEXT PRIMARY KEY,
  method     TEXT NOT NULL CHECK (method IN ('S256')),
  challenge  TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Vorbereitung fuer externe Identitaetsanbieter (Abschnitt 16). Im MVP ungenutzt.
CREATE TABLE IF NOT EXISTS account_identities (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider   TEXT NOT NULL CHECK (provider IN ('google')),
  subject    TEXT NOT NULL,
  email      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (provider, subject)
);

CREATE INDEX IF NOT EXISTS account_identities_account_idx
  ON account_identities(account_id);

CREATE TABLE IF NOT EXISTS auth_request_throttles (
  throttle_key  TEXT PRIMARY KEY,
  window_start  TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  updated_at    TEXT NOT NULL
);

-- Zugangslimit fuer geschlossene Testphasen (`HOME_APP_USER_COUNT`, 0 = unbegrenzt).
-- Ein Eintrag pro Konto, entsteht beim ersten erfolgreichen Login und bleibt
-- bestehen. Bewusst ohne E-Mail und ohne IP: nur das Pseudonym `sub`, die Region
-- und der Zeitpunkt. Je Region-Datenbank eigenstaendig.
CREATE TABLE IF NOT EXISTS access_quota_members (
  account_sub    TEXT PRIMARY KEY,
  region         TEXT NOT NULL CHECK (region IN ('eu', 'us', 'world')),
  first_login_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS access_quota_members_region_idx
  ON access_quota_members(region);
