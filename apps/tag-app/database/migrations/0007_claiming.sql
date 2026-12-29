-- TAG Claiming (Refinement E1-E13, apps/tag-app/docs/Tag-Claiming-Spezifikation.md).
--
-- Modell B: eine Range-Zeile traegt die Claim-PIN fuer eine Charge.
-- Modell A bleibt als TAG-Credential nur fuer Re-Claim (Weitergabe).
-- Kein Zaehler: max_claims wird ueber COUNT(*) aus tag_routing.claim_range_id
-- bestimmt (immer korrekt, kein Drift).

CREATE TABLE IF NOT EXISTS tag_claim_ranges (
  claim_range_id TEXT PRIMARY KEY,
  kv_range_id TEXT NOT NULL,
  name TEXT NOT NULL,
  length INTEGER NOT NULL CHECK (length IN (6, 8, 10)),
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  pin_policy TEXT NOT NULL CHECK (pin_policy IN ('range_pin', 'none')),
  claim_pin_hash TEXT NULL,
  pin_version INTEGER NOT NULL DEFAULT 1 CHECK (pin_version >= 1),
  max_claims INTEGER NOT NULL CHECK (max_claims > 0),
  max_claims_per_account INTEGER NULL
    CHECK (max_claims_per_account IS NULL OR max_claims_per_account > 0),
  valid_until TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'limited', 'closed', 'revoked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((pin_policy = 'range_pin') = (claim_pin_hash IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS tag_claim_ranges_area_idx
  ON tag_claim_ranges (length, start, end);

CREATE INDEX IF NOT EXISTS tag_claim_ranges_kv_idx
  ON tag_claim_ranges (kv_range_id);

CREATE TABLE IF NOT EXISTS tag_claim_credentials (
  tag_id TEXT PRIMARY KEY,
  claim_pin_hash TEXT NOT NULL,
  pin_version INTEGER NOT NULL DEFAULT 1 CHECK (pin_version >= 1),
  status TEXT NOT NULL CHECK (status IN ('open', 'consumed', 'revoked')),
  expires_at TEXT NOT NULL,
  created_by_sub TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS tag_claim_credentials_status_idx
  ON tag_claim_credentials (status, expires_at);

CREATE TABLE IF NOT EXISTS tag_claim_throttles (
  claim_key TEXT NOT NULL,
  client_key TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (claim_key, client_key)
);

-- Herkunft und Claim-Zustand am TAG. Der bestehende status-CHECK bleibt
-- unveraendert (SQLite kann CHECK-Constraints nicht erweitern); der Edge-Router
-- liest diese Spalten nicht.
ALTER TABLE tag_routing ADD COLUMN claim_range_id TEXT NULL;
ALTER TABLE tag_routing ADD COLUMN claim_group_id TEXT NULL;
ALTER TABLE tag_routing ADD COLUMN claim_state TEXT NULL
  CHECK (claim_state IS NULL OR claim_state IN ('claimable'));
