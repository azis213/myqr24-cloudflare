-- Migration 0012 – Account-Eigenschaften und Features (Account-Pool + TAG)
--
--  * `tag_accounts` traegt TAG-seitige Account-Eigenschaften (`plan`,
--    `status`, `valid_until`). `account_sub` ist die ID der account-app.
--  * `tag_features` traegt Features mit Zeitraum (`valid_from`/`valid_until`)
--    und Wert (`value`/`unit`), entweder fuer einen Account (Pool) oder ein
--    TAG (eigenes Limit). Genau eine Ebene ist gesetzt.
--
-- Idempotent, weil `main.sql` die Tabellen ebenfalls mit `IF NOT EXISTS` fuehrt.

CREATE TABLE IF NOT EXISTS tag_accounts (
  account_sub TEXT PRIMARY KEY,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  valid_until TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS tag_accounts_plan_idx
  ON tag_accounts (plan, status, valid_until);

CREATE TABLE IF NOT EXISTS tag_features (
  id TEXT PRIMARY KEY,
  account_sub TEXT NULL REFERENCES tag_accounts(account_sub) ON DELETE CASCADE,
  tag_id TEXT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK (feature <> '' AND length(feature) <= 64),
  value INTEGER NULL CHECK (value IS NULL OR value >= 0),
  unit TEXT NULL CHECK (unit IS NULL OR unit IN ('bytes', 'count', 'bool')),
  valid_from TEXT NOT NULL,
  valid_until TEXT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'canceled')),
  source TEXT NOT NULL CHECK (source IN ('purchase', 'free', 'manual', 'addon')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((account_sub IS NOT NULL) <> (tag_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS tag_features_account_idx
  ON tag_features (account_sub, feature, valid_from)
  WHERE account_sub IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS tag_features_tag_idx
  ON tag_features (tag_id, feature, valid_from)
  WHERE tag_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS tag_features_active_idx
  ON tag_features (feature, status, valid_from, valid_until);
