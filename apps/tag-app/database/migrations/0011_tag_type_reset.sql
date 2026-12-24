-- Migration 0011 – TAG-Typ zuruecksetzen und typspezifische Details
--
--  * `tag_routing.tag_type` wird NULL-faehig: NULL = "undefiniert" (Reset).
--  * `tag_routing.tag_details` (JSON, max. 4096 Zeichen) traegt die
--    typspezifischen Wizard-Felder (Datum, Ort, Kategorie, ...).
--
-- Tabellenneubau, weil SQLite `NOT NULL` nicht per ALTER entfernen kann.

PRAGMA foreign_keys = OFF;

CREATE TABLE tag_routing_v5 (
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

INSERT INTO tag_routing_v5 (
  tag_id, status, target_type, external_url, protection_mode, access_version,
  content_revision, schema_version, tag_type, region, display_name, subtitle,
  owner_sub, tier, created_at, updated_at, claim_range_id, claim_group_id,
  claim_state, tag_text, tag_details
)
SELECT
  tag_id, status, target_type, external_url, protection_mode, access_version,
  content_revision, schema_version, tag_type, region, display_name, subtitle,
  owner_sub, tier, created_at, updated_at, claim_range_id, claim_group_id,
  claim_state, tag_text, NULL
FROM tag_routing;

DROP TABLE tag_routing;
ALTER TABLE tag_routing_v5 RENAME TO tag_routing;

CREATE INDEX IF NOT EXISTS tag_routing_active_lookup_idx
  ON tag_routing (tag_id, status);
CREATE INDEX IF NOT EXISTS tag_routing_owner_idx
  ON tag_routing (owner_sub, status, updated_at);

PRAGMA foreign_keys = ON;
