-- Allgemeine Range-Registry (Refinement D-R, Tag-Claiming-Spezifikation).
--
-- Ersetzt tag_claim_ranges: keine max_claims/max_claims_per_account/valid_until;
-- dafuer description, type und eine optionale KV-Referenz. PIN-Felder sind nur
-- fuer claimable-Ranges zulaessig.

CREATE TABLE IF NOT EXISTS tag_ranges (
  range_id TEXT PRIMARY KEY,
  kv_range_id TEXT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  type TEXT NOT NULL CHECK (type IN ('claimable', 'free', 'issuance', 'test')),
  length INTEGER NOT NULL CHECK (length IN (6, 8, 10)),
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  pin_policy TEXT NULL CHECK (pin_policy IS NULL OR pin_policy IN ('range_pin', 'none')),
  claim_pin_hash TEXT NULL,
  pin_version INTEGER NOT NULL DEFAULT 1 CHECK (pin_version >= 1),
  status TEXT NOT NULL CHECK (status IN ('open', 'limited', 'closed', 'revoked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (type = 'claimable' AND pin_policy IS NOT NULL AND ((pin_policy = 'range_pin') = (claim_pin_hash IS NOT NULL)))
    OR (type != 'claimable' AND pin_policy IS NULL AND claim_pin_hash IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS tag_ranges_area_idx
  ON tag_ranges (type, length, start, end);

CREATE INDEX IF NOT EXISTS tag_ranges_kv_idx
  ON tag_ranges (kv_range_id);

INSERT INTO tag_ranges (
  range_id, kv_range_id, name, description, type, length, start, end,
  pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at
)
SELECT
  claim_range_id, kv_range_id, name, name, 'claimable', length, start, end,
  pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at
FROM tag_claim_ranges;

DROP TABLE tag_claim_ranges;
