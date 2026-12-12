-- Migration 0002 – TAG-Verwaltung (Umsetzungsplan T2)
--
-- Ziel: `tag_routing` um den Lebenszyklus der Verwaltung und die Fachfelder
-- erweitern und die Tabellen für Besitz, Stufe, Quoten, Kennzahlen,
-- Erweiterungen, Test-Slot, Ausgabe und Zahlungen anlegen.
--
-- Warum ein Tabellenneubau: SQLite kann `CHECK`-Constraints nicht ändern, und
-- `status` bekommt neue Werte. Der Neubau läuft mit abgeschalteten
-- Fremdschlüsseln, damit `tag_access_sessions` und `tag_pin_credentials` beim
-- `DROP` nicht kaskadierend gelöscht werden; nach dem `RENAME` zeigen ihre
-- Fremdschlüssel wieder auf `tag_routing`.
--
-- Bestehende Zeilen werden vollständig übernommen; alle neuen Spalten bleiben
-- NULL (außer `created_at` mit einem neutralen Startwert), damit sich am
-- Scan- und Publish-Verhalten nichts ändert.

PRAGMA foreign_keys = OFF;

CREATE TABLE tag_routing_v2 (
  tag_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'active', 'dormant', 'limited', 'expired', 'deletion_pending',
    'deactivated', 'suspended'
  )),
  target_type TEXT NOT NULL CHECK (target_type IN ('internal', 'external')),
  external_url TEXT NULL,
  protection_mode TEXT NOT NULL CHECK (protection_mode IN ('public', 'pin_required', 'login_required', 'closed')),
  access_version INTEGER NOT NULL CHECK (access_version >= 1),
  content_revision INTEGER NOT NULL CHECK (content_revision >= 1),
  schema_version INTEGER NOT NULL DEFAULT 1,
  art TEXT NULL CHECK (art IS NULL OR art IN ('dynamic-link', 'lost-found', 'content-vault', 'event')),
  region TEXT NULL CHECK (region IS NULL OR region IN ('eu', 'world')),
  display_name TEXT NULL,
  subtitle TEXT NULL,
  owner_sub TEXT NULL,
  tier TEXT NULL CHECK (tier IS NULL OR tier IN ('free', 'starter', 'standard', 'comfort', 'premium', 'all')),
  created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z',
  updated_at TEXT NOT NULL
);

INSERT INTO tag_routing_v2 (
  tag_id, status, target_type, external_url, protection_mode,
  access_version, content_revision, schema_version, created_at, updated_at
)
SELECT
  tag_id, status, target_type, external_url, protection_mode,
  access_version, content_revision, COALESCE(schema_version, 1),
  '1970-01-01T00:00:00.000Z', updated_at
FROM tag_routing;

DROP TABLE tag_routing;
ALTER TABLE tag_routing_v2 RENAME TO tag_routing;

CREATE INDEX IF NOT EXISTS tag_routing_active_lookup_idx
  ON tag_routing (tag_id, status);
CREATE INDEX IF NOT EXISTS tag_routing_owner_idx
  ON tag_routing (owner_sub, status, updated_at);

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tag_ownership (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  account_sub TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('created', 'claim', 'transfer')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  PRIMARY KEY (tag_id, account_sub)
);

CREATE TABLE IF NOT EXISTS tag_entitlements (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('free', 'starter', 'standard', 'comfort', 'premium', 'all')),
  source TEXT NOT NULL CHECK (source IN ('free_block', 'selfprint_block', 'upgrade', 'renewal', 'manual', 'addon')),
  config_version INTEGER NOT NULL CHECK (config_version >= 1),
  valid_from TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  renewal_count INTEGER NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'canceled'))
);

CREATE TABLE IF NOT EXISTS tag_quota_usage (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  limit_value INTEGER NULL CHECK (limit_value IS NULL OR limit_value >= 0),
  bytes INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, feature)
);

CREATE TABLE IF NOT EXISTS tag_stats (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  media_count INTEGER NOT NULL DEFAULT 0 CHECK (media_count >= 0),
  item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  open_reports INTEGER NOT NULL DEFAULT 0 CHECK (open_reports >= 0),
  participants INTEGER NOT NULL DEFAULT 0 CHECK (participants >= 0),
  days_to_event INTEGER NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_addons (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  addon_id TEXT NOT NULL,
  active_until TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, addon_id)
);

CREATE TABLE IF NOT EXISTS tag_test_slots (
  account_sub TEXT PRIMARY KEY,
  tag_id TEXT NOT NULL UNIQUE REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_issuance (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('free', 'selfprint', 'manual')),
  issued_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_issuance_counter (
  block_id TEXT PRIMARY KEY,
  consumed INTEGER NOT NULL DEFAULT 0 CHECK (consumed >= 0),
  updated_at TEXT NOT NULL
);


CREATE TABLE IF NOT EXISTS payment_intents (
  intent_id TEXT PRIMARY KEY,
  account_sub TEXT NOT NULL,
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  product TEXT NOT NULL CHECK (product IN
    ('tier', 'upgrade', 'renewal', 'storage_pack', 'duration_extension', 'event_boost')),
  tier TEXT NULL,
  addon_id TEXT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  provider TEXT NOT NULL CHECK (provider IN ('simulator', 'manual', 'provider')),
  provider_ref TEXT NULL,
  status TEXT NOT NULL CHECK (status IN
    ('created', 'pending', 'succeeded', 'declined', 'canceled', 'refunded')),
  simulation_case TEXT NULL,
  config_version INTEGER NOT NULL CHECK (config_version >= 1),
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  settled_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS payment_events (
  event_id TEXT PRIMARY KEY,
  intent_id TEXT NOT NULL REFERENCES payment_intents(intent_id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN
    ('payment.succeeded', 'payment.pending', 'payment.declined',
     'payment.canceled', 'payment.refunded')),
  source TEXT NOT NULL CHECK (source IN ('simulator', 'provider', 'manual')),
  signature_valid INTEGER NOT NULL CHECK (signature_valid IN (0, 1)),
  payload TEXT NOT NULL,
  received_at TEXT NOT NULL,
  applied_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS tag_ownership_account_idx
  ON tag_ownership (account_sub, revoked_at);
CREATE INDEX IF NOT EXISTS tag_entitlements_validity_idx
  ON tag_entitlements (valid_until, status);
CREATE INDEX IF NOT EXISTS tag_addons_expiry_idx
  ON tag_addons (active_until);
CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_idem_idx
  ON payment_intents (idempotency_key);
CREATE INDEX IF NOT EXISTS payment_intents_tag_idx
  ON payment_intents (tag_id, created_at);
CREATE INDEX IF NOT EXISTS payment_events_intent_idx
  ON payment_events (intent_id, received_at);

