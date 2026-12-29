-- Canonical TAG Application D1 schema source.
-- Update this file first for schema changes, then generate the next numbered
-- migration from the reviewed schema change. The initial migration is copied
-- from this file when starting a clean environment.
PRAGMA foreign_keys = ON;

-- table: tag_types
-- Registry der TAG-Typen. Ein neuer Typ ist ein INSERT, kein Tabellenneubau.
-- `family`/`render_kind` steuern die gemeinsame Darstellung, `panel_set` die
-- typspezifischen Struktur-Panels (event ist ein spezieller content-Typ).
CREATE TABLE IF NOT EXISTS tag_types (
  tag_type TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  family TEXT NOT NULL CHECK (family IN ('link', 'text', 'content')),
  render_kind TEXT NOT NULL CHECK (render_kind IN ('redirect', 'text', 'content')),
  panel_set TEXT NOT NULL,
  feature_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO tag_types (
  tag_type, label, family, render_kind, panel_set, feature_key, sort_order, active, created_at, updated_at
) VALUES
  ('redirect',   'Weiterleitung', 'link',    'redirect', 'redirect',   'redirect',   10, 1, '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'),
  ('text',       'Text',          'text',    'text',     'text',       'text',       20, 1, '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'),
  ('content',    'Inhalte',       'content', 'content',  'content',    'content',    30, 1, '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'),
  ('lost-found', 'Lost & Found',  'content', 'content',  'lost-found', 'lost-found', 40, 1, '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z'),
  ('event',      'Veranstaltung', 'content', 'content',  'event',      'event',      50, 1, '1970-01-01T00:00:00.000Z', '1970-01-01T00:00:00.000Z');

-- table: tag_accounts
-- TAG-seitige Account-Eigenschaften. `account_sub` ist die ID der account-app;
-- die account-app bleibt unabhaengig (keine Fremdschluessel ueber DBs).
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

-- table: global_content
CREATE TABLE IF NOT EXISTS global_content (
  content_id TEXT PRIMARY KEY,
  content_revision INTEGER NOT NULL CHECK (content_revision >= 1),
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  content_file TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  content_bytes INTEGER NOT NULL CHECK (content_bytes > 0),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/json')),
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- table: tag_access_sessions
CREATE TABLE IF NOT EXISTS tag_access_sessions (
  id TEXT PRIMARY KEY,
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  access_version INTEGER NOT NULL CHECK (access_version >= 1),
  scope TEXT NOT NULL CHECK (scope IN ('public', 'pin', 'login')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NULL,
  pin_version INTEGER NOT NULL DEFAULT 0 CHECK (pin_version >= 0)
);

-- table: tag_content
CREATE TABLE IF NOT EXISTS tag_content (
  tag_numeric_id INTEGER PRIMARY KEY CHECK (tag_numeric_id > 0),
  tag_base36_id TEXT NOT NULL UNIQUE,
  content_revision INTEGER NOT NULL CHECK (content_revision >= 1),
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  content_file TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  content_bytes INTEGER NOT NULL CHECK (content_bytes > 0),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/json')),
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- table: tag_content_element_items
CREATE TABLE IF NOT EXISTS "tag_content_element_items" (
  tag_numeric_id INTEGER NOT NULL,
  content_element_id TEXT NOT NULL,
  content_id INTEGER NOT NULL
    REFERENCES tag_content_items(content_id) ON DELETE RESTRICT,
  item_scope TEXT NOT NULL CHECK (item_scope IN ('tag', 'global')),
  filename_key TEXT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  visibility TEXT NOT NULL CHECK (
    visibility IN ('public', 'shared', 'private', 'ownerOnly')
  ),
  contributor_kind TEXT NOT NULL DEFAULT 'owner' CHECK (contributor_kind IN ('owner', 'guest')),
  contributor_session_id TEXT NULL REFERENCES tag_access_sessions(id) ON DELETE SET NULL,
  contributor_label TEXT NULL CHECK (contributor_label IS NULL OR length(contributor_label) <= 40),
  moderation_state TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_state IN ('pending', 'approved', 'rejected')),
  PRIMARY KEY (tag_numeric_id, content_element_id, content_id),
  FOREIGN KEY (tag_numeric_id, content_element_id)
    REFERENCES tag_content_elements(tag_numeric_id, content_element_id)
    ON DELETE CASCADE
);

-- table: tag_content_elements
CREATE TABLE IF NOT EXISTS "tag_content_elements" (
  tag_numeric_id INTEGER NOT NULL
    REFERENCES tag_content(tag_numeric_id) ON DELETE CASCADE,
  content_element_id TEXT NOT NULL,
  content_element_type TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  visibility TEXT NOT NULL CHECK (
    visibility IN ('public', 'shared', 'private', 'ownerOnly')
  ),
  PRIMARY KEY (tag_numeric_id, content_element_id)
);

-- table: tag_content_items
CREATE TABLE IF NOT EXISTS tag_content_items (
  content_id INTEGER PRIMARY KEY CHECK (content_id > 0),
  content_item_type TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('tag', 'global')),
  owner_tag_numeric_id INTEGER NULL,
  owner_tag_base36_id TEXT NULL,
  title TEXT NULL,
  alt_text TEXT NULL,
  original_filename TEXT NULL,
  filename_key TEXT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'ready', 'quarantined', 'revoked')
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  CHECK (
    (scope = 'tag'
      AND owner_tag_numeric_id IS NOT NULL
      AND owner_tag_base36_id IS NOT NULL)
    OR (scope = 'global'
      AND owner_tag_numeric_id IS NULL
      AND owner_tag_base36_id IS NULL)
  ),
  CHECK (
    (filename_key IS NULL AND original_filename IS NULL)
    OR (filename_key IS NOT NULL AND original_filename IS NOT NULL)
  ),
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);

-- table: tag_content_media_variants
CREATE TABLE IF NOT EXISTS tag_content_media_variants (
  content_id INTEGER NOT NULL
    REFERENCES tag_content_items(content_id) ON DELETE CASCADE,
  variant TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL,
  width INTEGER NULL CHECK (width IS NULL OR width > 0),
  height INTEGER NULL CHECK (height IS NULL OR height > 0),
  duration_ms INTEGER NULL CHECK (duration_ms IS NULL OR duration_ms > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (content_id, variant)
);

-- table: tag_pin_credentials
CREATE TABLE IF NOT EXISTS tag_pin_credentials (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  pin_version INTEGER NOT NULL CHECK (pin_version >= 1),
  updated_at TEXT NOT NULL,
  session_ttl_seconds INTEGER NOT NULL DEFAULT 2592000 CHECK (session_ttl_seconds BETWEEN 300 AND 7776000)
);

-- table: tag_pin_throttles
CREATE TABLE IF NOT EXISTS tag_pin_throttles (
  tag_id TEXT NOT NULL,
  client_key TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, client_key)
);

-- table: tag_ranges
-- Allgemeine Range-Registry (fachlich). `kv_range_id` ist gesetzt, wenn die
-- Range im Edge-KV veroeffentlicht ist; PIN-Felder nur fuer `range_type='claimable'`.
CREATE TABLE IF NOT EXISTS tag_ranges (
  range_id TEXT PRIMARY KEY,
  kv_range_id TEXT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  range_type TEXT NOT NULL CHECK (range_type IN ('claimable', 'free', 'issuance', 'test')),
  length INTEGER NOT NULL CHECK (length IN (6, 8, 10)),
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  pin_policy TEXT NULL CHECK (pin_policy IS NULL OR pin_policy IN ('range_pin', 'none')),
  claim_pin_hash TEXT NULL,
  pin_version INTEGER NOT NULL DEFAULT 1 CHECK (pin_version >= 1),
  status TEXT NOT NULL CHECK (status IN ('open', 'limited', 'closed', 'revoked')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  tag_type TEXT NOT NULL DEFAULT 'redirect' REFERENCES tag_types(tag_type),
  counter INTEGER NOT NULL DEFAULT 0 CHECK (counter >= 0),
  CHECK (
    (range_type = 'claimable' AND pin_policy IS NOT NULL AND ((pin_policy = 'range_pin') = (claim_pin_hash IS NOT NULL)))
    OR (range_type != 'claimable' AND pin_policy IS NULL AND claim_pin_hash IS NULL)
  )
);

-- table: tag_claim_credentials
-- TAG-Credential (Modell A), ausschliesslich fuer Re-Claim/Weitergabe.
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

-- table: tag_claim_throttles
-- Fehlversuche je Credential und Client (Claim-API, Sperren).
CREATE TABLE IF NOT EXISTS tag_claim_throttles (
  claim_key TEXT NOT NULL,
  client_key TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (claim_key, client_key)
);

-- index: tag_ranges_area_idx
CREATE INDEX IF NOT EXISTS tag_ranges_area_idx
  ON tag_ranges (range_type, length, start, end);

-- index: tag_ranges_kv_idx
CREATE INDEX IF NOT EXISTS tag_ranges_kv_idx
  ON tag_ranges (kv_range_id);

-- index: tag_claim_credentials_status_idx
CREATE INDEX IF NOT EXISTS tag_claim_credentials_status_idx
  ON tag_claim_credentials (status, expires_at);

-- table: tag_scan_receipts
-- Scan-Quittung für den PIN-Reentry (Spezifikation 1.2, §2.6). Gespeichert wird nur
-- der Hash; das Token liegt ausschließlich im HttpOnly-Cookie.
CREATE TABLE IF NOT EXISTS tag_scan_receipts (
  id TEXT PRIMARY KEY,
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  access_version INTEGER NOT NULL CHECK (access_version >= 1),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  last_used_at TEXT NULL
);

-- table: tag_range_content
CREATE TABLE IF NOT EXISTS tag_range_content (
  range_id TEXT PRIMARY KEY,
  content_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL CHECK (content_revision >= 1),
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  content_file TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  content_bytes INTEGER NOT NULL CHECK (content_bytes > 0),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/json')),
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- table: tag_routing
-- Stand ab Migration 0002 (Umsetzungsplan T2): Lebenszyklus der Verwaltung
-- (`draft`, `dormant`, `limited`, `deletion_pending`) und Fachfelder
-- (`art`, `region`, `display_name`, `owner_sub`, `tier`).
--
-- Die alten Spalten und Werte bleiben unverändert, damit Scan-Pfad, Publish und
-- `tag_access_sessions`/`tag_pin_credentials` weiter funktionieren. Neue
-- Spalten sind absichtlich NULL-fähig: bestehende Zeilen werden durch die
-- Migration nicht verändert.
--
-- Claiming (Migration 0007): `claim_range_id`, `claim_group_id` und
-- `claim_state` (nur 'claimable') dokumentieren die Herkunft aus einer
-- Claim-Range und eine offene Weitergabe. Der Edge-Router liest sie nicht; der
-- bestehende status-CHECK bleibt unveraendert. Die Spalten stehen am Ende, weil
-- `ALTER TABLE … ADD COLUMN` sie dort anfügt (Schema-Paritätstest).
CREATE TABLE IF NOT EXISTS tag_routing (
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
  tag_type TEXT NULL DEFAULT 'redirect' REFERENCES tag_types(tag_type),
  region TEXT NULL CHECK (region IS NULL OR region IN ('eu', 'world')),
  display_name TEXT NULL,
  subtitle TEXT NULL,
  owner_sub TEXT NULL,
  tier TEXT NULL CHECK (tier IS NULL OR tier IN ('free', 'starter', 'standard', 'comfort', 'premium', 'all')),
  created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z',
  updated_at TEXT NOT NULL,
  claim_range_id TEXT NULL,
  claim_group_id TEXT NULL,
  claim_state TEXT NULL CHECK (claim_state IS NULL OR claim_state IN ('claimable')),
  tag_text TEXT NULL CHECK (tag_text IS NULL OR length(tag_text) <= 2048),
  tag_details TEXT NULL CHECK (tag_details IS NULL OR length(tag_details) <= 4096)
);

-- table: tag_features
-- Features mit Zeitraum und Wert, entweder fuer einen Account (Pool) oder ein
-- TAG (eigenes Limit). Genau eine Ebene ist gesetzt.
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

-- table: tag_ownership
-- Besitz eines TAGs. Der Verlauf bleibt erhalten (`revoked_at`), damit
-- Übergaben nachvollziehbar sind.
CREATE TABLE IF NOT EXISTS tag_ownership (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  account_sub TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('created', 'claim', 'transfer')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT NULL,
  PRIMARY KEY (tag_id, account_sub)
);

-- table: tag_entitlements
-- Stufe und Laufzeit; `config_version` friert die Preislogik ein (Bestandsschutz).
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

-- table: tag_quota_usage
-- Verbrauch je Feature; die Grenze wird bei jeder Änderung serverseitig
-- aufgelöst (Stufe + Erweiterungen) und hier mitgeschrieben.
CREATE TABLE IF NOT EXISTS tag_quota_usage (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
  limit_value INTEGER NULL CHECK (limit_value IS NULL OR limit_value >= 0),
  bytes INTEGER NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, feature)
);

-- table: tag_stats
-- Kennzahlen der Übersicht. Nur Summen, keine Personenbezüge.
CREATE TABLE IF NOT EXISTS tag_stats (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  media_count INTEGER NOT NULL DEFAULT 0 CHECK (media_count >= 0),
  item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  open_reports INTEGER NOT NULL DEFAULT 0 CHECK (open_reports >= 0),
  participants INTEGER NOT NULL DEFAULT 0 CHECK (participants >= 0),
  days_to_event INTEGER NULL,
  updated_at TEXT NOT NULL
);

-- table: tag_addons
-- Erweiterungen (Speicher, Laufzeit, Event-Boost) je TAG.
CREATE TABLE IF NOT EXISTS tag_addons (
  tag_id TEXT NOT NULL REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  addon_id TEXT NOT NULL,
  active_until TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, addon_id)
);

-- table: tag_test_slots
-- Genau ein aktiver Free-Test je Konto (Spezifikation 4.9, D-29).
CREATE TABLE IF NOT EXISTS tag_test_slots (
  account_sub TEXT PRIMARY KEY,
  tag_id TEXT NOT NULL UNIQUE REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL
);

-- table: tag_issuance
-- Ausgabeprotokoll je TAG (Block, Quelle, Zeitpunkt).
CREATE TABLE IF NOT EXISTS tag_issuance (
  tag_id TEXT PRIMARY KEY REFERENCES tag_routing(tag_id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('free', 'selfprint', 'manual')),
  issued_at TEXT NOT NULL
);

-- table: tag_issuance_counter
-- Verbrauch je Vorratsblock. KV bleibt Definition, D1 bleibt Zähler (D-13).
CREATE TABLE IF NOT EXISTS tag_issuance_counter (
  block_id TEXT PRIMARY KEY,
  consumed INTEGER NOT NULL DEFAULT 0 CHECK (consumed >= 0),
  updated_at TEXT NOT NULL
);

-- table: payment_intents
-- Beleg eines Kaufs. `amount_cents` und `config_version` werden beim Anlegen
-- eingefroren; der Client sendet nie einen Preis (Umsetzungsplan Startseite 12).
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

-- table: payment_events
-- Ereignisse zum Intent; `event_id` ist der Idempotenzschlüssel.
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

-- index: tag_access_sessions_lookup_idx
CREATE INDEX IF NOT EXISTS tag_access_sessions_lookup_idx
  ON tag_access_sessions (tag_id, token_hash, expires_at);

-- index: tag_access_sessions_tag_scope_idx
CREATE INDEX IF NOT EXISTS tag_access_sessions_tag_scope_idx
  ON tag_access_sessions (tag_id, scope, revoked_at);

-- index: tag_content_element_items_contributor_idx
CREATE INDEX IF NOT EXISTS tag_content_element_items_contributor_idx
  ON tag_content_element_items (tag_numeric_id, contributor_session_id, content_element_id);

-- index: tag_scan_receipts_lookup_idx
CREATE INDEX IF NOT EXISTS tag_scan_receipts_lookup_idx
  ON tag_scan_receipts (tag_id, token_hash);

-- index: tag_content_element_items_content_idx
CREATE INDEX IF NOT EXISTS tag_content_element_items_content_idx
  ON tag_content_element_items (tag_numeric_id, content_id);

-- index: tag_content_element_items_order_idx
CREATE INDEX IF NOT EXISTS tag_content_element_items_order_idx
  ON tag_content_element_items (tag_numeric_id, content_element_id, display_order, content_id);

-- index: tag_content_elements_order_idx
CREATE INDEX IF NOT EXISTS tag_content_elements_order_idx
  ON tag_content_elements (tag_numeric_id, display_order, content_element_id);

-- index: tag_content_items_owner_idx
CREATE INDEX IF NOT EXISTS tag_content_items_owner_idx
  ON tag_content_items (owner_tag_numeric_id, status, created_at);

-- index: tag_content_items_status_idx
CREATE INDEX IF NOT EXISTS tag_content_items_status_idx
  ON tag_content_items (status, updated_at);

-- index: tag_routing_active_lookup_idx
CREATE INDEX IF NOT EXISTS tag_routing_active_lookup_idx
  ON tag_routing (tag_id, status);

-- index: tag_routing_owner_idx
CREATE INDEX IF NOT EXISTS tag_routing_owner_idx
  ON tag_routing (owner_sub, status, updated_at);

-- index: tag_ownership_account_idx
CREATE INDEX IF NOT EXISTS tag_ownership_account_idx
  ON tag_ownership (account_sub, revoked_at);

-- index: tag_entitlements_validity_idx
CREATE INDEX IF NOT EXISTS tag_entitlements_validity_idx
  ON tag_entitlements (valid_until, status);

-- index: tag_addons_expiry_idx
CREATE INDEX IF NOT EXISTS tag_addons_expiry_idx
  ON tag_addons (active_until);

-- index: payment_intents_idem_idx
CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_idem_idx
  ON payment_intents (idempotency_key);

-- index: payment_intents_tag_idx
CREATE INDEX IF NOT EXISTS payment_intents_tag_idx
  ON payment_intents (tag_id, created_at);

-- index: payment_events_intent_idx
CREATE INDEX IF NOT EXISTS payment_events_intent_idx
  ON payment_events (intent_id, received_at);

-- table: account_collection_entries
-- Sammlung als Favoritenliste (Spezifikation 1.8, §3.7): URL/Scan-Text bis 255
-- Zeichen, festes `added_at`, stabile `id`. Keine TAG-ID-Spalte, keine
-- Scan-/Öffnungszeiten, kein Fremdschlüssel (TAG-Löschung berührt die Sammlung nicht).
CREATE TABLE IF NOT EXISTS account_collection_entries (
  id          TEXT PRIMARY KEY,
  account_sub TEXT NOT NULL,
  url         TEXT NOT NULL,
  added_at    TEXT NOT NULL,
  UNIQUE (account_sub, url),
  CHECK (length(url) BETWEEN 1 AND 255)
);

-- index: account_collection_entries_account_idx
CREATE INDEX IF NOT EXISTS account_collection_entries_account_idx
  ON account_collection_entries (account_sub, added_at DESC);
