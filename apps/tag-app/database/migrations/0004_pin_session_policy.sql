-- Migration 0004 – PIN-Session-Policy und Scan-Quittungen (Spezifikation 1.2, §2.5/2.6)
--
-- Drei Änderungen, die zusammengehören:
-- 1. Der Owner bestimmt die Sitzungsdauer des Gastzugangs (`session_ttl_seconds`).
-- 2. PIN-Sessions merken sich die `pin_version`; ein PIN-Wechsel entwertet sie sofort,
--    ohne die `access_version` (globale Sperre) anzufassen.
-- 3. Scan-Quittungen erlauben die PIN-Eingabe ohne neuen Scan. Gespeichert wird nur
--    der Hash des Zufallstokens; das Token selbst liegt ausschließlich im
--    HttpOnly-Cookie `myqr24_tag_scan_<tagId>`.
ALTER TABLE tag_pin_credentials ADD COLUMN session_ttl_seconds INTEGER NOT NULL DEFAULT 2592000 CHECK (session_ttl_seconds BETWEEN 300 AND 7776000);
ALTER TABLE tag_access_sessions ADD COLUMN pin_version INTEGER NOT NULL DEFAULT 0 CHECK (pin_version >= 0);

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

-- Widerruf und Aufräumen je TAG/Session-Art.
CREATE INDEX IF NOT EXISTS tag_access_sessions_tag_scope_idx
  ON tag_access_sessions (tag_id, scope, revoked_at);

-- Auflösung einer Quittung beim PIN-Reentry.
CREATE INDEX IF NOT EXISTS tag_scan_receipts_lookup_idx
  ON tag_scan_receipts (tag_id, token_hash);
