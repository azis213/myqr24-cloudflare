-- Migration 0010 – einheitlicher `tag_type` (Registry)
--
-- Ziele:
--  * `tag_types` als Registry (neue Typen = INSERT, kein Tabellenneubau)
--  * `tag_routing.tag_type` wird die einzige Typ-Achse:
--      dynamic-link -> redirect, content-vault -> content, render_type=text -> text
--    `render_type` entfaellt.
--  * `tag_ranges.render_type` -> `tag_ranges.tag_type` (Default-Typ der Range)
--
-- Tabellenneubau, weil SQLite CHECK-Constraints nicht aendern kann und
-- `tag_type` jetzt auf `tag_types` verweist (Fremdschluessel).

PRAGMA foreign_keys = OFF;

CREATE TABLE tag_types (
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

CREATE TABLE tag_routing_v4 (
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
  tag_type TEXT NOT NULL DEFAULT 'redirect' REFERENCES tag_types(tag_type),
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
  tag_text TEXT NULL CHECK (tag_text IS NULL OR length(tag_text) <= 2048)
);

INSERT INTO tag_routing_v4 (
  tag_id, status, target_type, external_url, protection_mode, access_version,
  content_revision, schema_version, tag_type, region, display_name, subtitle,
  owner_sub, tier, created_at, updated_at, claim_range_id, claim_group_id,
  claim_state, tag_text
)
SELECT
  tag_id, status, target_type, external_url, protection_mode, access_version,
  content_revision, schema_version,
  CASE
    WHEN render_type = 'text' THEN 'text'
    WHEN tag_type = 'dynamic-link' THEN 'redirect'
    WHEN tag_type = 'content-vault' THEN 'content'
    WHEN tag_type = 'lost-found' THEN 'lost-found'
    WHEN tag_type = 'event' THEN 'event'
    ELSE 'redirect'
  END,
  region, display_name, subtitle, owner_sub, tier, created_at, updated_at,
  claim_range_id, claim_group_id, claim_state, tag_text
FROM tag_routing;

DROP TABLE tag_routing;
ALTER TABLE tag_routing_v4 RENAME TO tag_routing;

CREATE INDEX IF NOT EXISTS tag_routing_active_lookup_idx
  ON tag_routing (tag_id, status);
CREATE INDEX IF NOT EXISTS tag_routing_owner_idx
  ON tag_routing (owner_sub, status, updated_at);

PRAGMA foreign_keys = ON;

-- `tag_ranges`: render_type -> tag_type (Default-Typ der Range).
PRAGMA foreign_keys = OFF;

CREATE TABLE tag_ranges_v2 (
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
  CHECK (
    (range_type = 'claimable' AND pin_policy IS NOT NULL AND ((pin_policy = 'range_pin') = (claim_pin_hash IS NOT NULL)))
    OR (range_type != 'claimable' AND pin_policy IS NULL AND claim_pin_hash IS NULL)
  )
);

INSERT INTO tag_ranges_v2 (
  range_id, kv_range_id, name, description, range_type, length, start, end,
  pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at, tag_type
)
SELECT
  range_id, kv_range_id, name, description, range_type, length, start, end,
  pin_policy, claim_pin_hash, pin_version, status, created_at, updated_at, render_type
FROM tag_ranges;

DROP TABLE tag_ranges;
ALTER TABLE tag_ranges_v2 RENAME TO tag_ranges;

CREATE INDEX IF NOT EXISTS tag_ranges_area_idx
  ON tag_ranges (range_type, length, start, end);
CREATE INDEX IF NOT EXISTS tag_ranges_kv_idx
  ON tag_ranges (kv_range_id);

PRAGMA foreign_keys = ON;
