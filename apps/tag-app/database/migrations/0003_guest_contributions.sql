-- Migration 0003 – Gästebeiträge und Moderation (Spezifikation 1.2, §8.4)
--
-- `tag_content_element_items` bekommt den Beitragenden und den Moderationszustand.
-- Die Spalten werden per `ALTER TABLE … ADD COLUMN` angehängt (SQLite setzt sie vor
-- die Tabellen-Constraints); `main.sql` führt denselben Zielzustand.
--
-- Bestandszeilen bleiben unverändert sichtbar: `contributor_kind = 'owner'` und
-- `moderation_state = 'approved'` sind die Defaults. Die Fremdschlüsselspalte ist
-- absichtlich NULL-bar, damit das Löschen einer Session den Beitrag nicht entfernt.
ALTER TABLE tag_content_element_items ADD COLUMN contributor_kind TEXT NOT NULL DEFAULT 'owner' CHECK (contributor_kind IN ('owner', 'guest'));
ALTER TABLE tag_content_element_items ADD COLUMN contributor_session_id TEXT NULL REFERENCES tag_access_sessions(id) ON DELETE SET NULL;
ALTER TABLE tag_content_element_items ADD COLUMN contributor_label TEXT NULL CHECK (contributor_label IS NULL OR length(contributor_label) <= 40);
ALTER TABLE tag_content_element_items ADD COLUMN moderation_state TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_state IN ('pending', 'approved', 'rejected'));

-- „Meine Beiträge" und die Pro-Prinzipal-Zählung laufen über diesen Index.
CREATE INDEX IF NOT EXISTS tag_content_element_items_contributor_idx
  ON tag_content_element_items (tag_numeric_id, contributor_session_id, content_element_id);
