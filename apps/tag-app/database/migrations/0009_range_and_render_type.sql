-- Migration 0009 – Range- und TAG-Naming (Refinement Tag-App-Aufräumen)
--
-- Ziele:
--  * `tag_ranges.type`       -> `range_type` (Vertriebstyp bleibt inhaltlich gleich)
--  * `tag_ranges.render_type` (neu): Default fuer die Darstellung (`redirect`/`text`)
--  * `tag_routing.art`       -> `tag_type` (nur Rename; die TAG-Art bleibt erhalten)
--  * `tag_routing.render_type` (neu): konkrete Darstellung (`redirect`/`text`)
--  * `tag_routing.tag_text`    (neu): Ziel-URL (redirect) oder Anzeigetext (text)
--
-- Warum kein Tabellenneubau: Die CHECK-Listen von `tag_ranges.range_type` und
-- `tag_routing.tag_type` bleiben inhaltlich unveraendert; SQLite schreibt die
-- Constraint beim RENAME COLUMN automatisch um. Neue Spalten kommen per
-- ADD COLUMN hinzu (Spalte steht dann vor dem Tabellen-CHECK, siehe main.sql).

ALTER TABLE tag_ranges RENAME COLUMN type TO range_type;

ALTER TABLE tag_ranges ADD COLUMN render_type TEXT NOT NULL DEFAULT 'redirect'
  CHECK (render_type IN ('redirect', 'text'));

ALTER TABLE tag_routing RENAME COLUMN art TO tag_type;

ALTER TABLE tag_routing ADD COLUMN render_type TEXT NOT NULL DEFAULT 'redirect'
  CHECK (render_type IN ('redirect', 'text'));

ALTER TABLE tag_routing ADD COLUMN tag_text TEXT NULL
  CHECK (tag_text IS NULL OR length(tag_text) <= 2048);

-- Bestand: bisherige Ziel-URL als TAG-Text uebernehmen, sonst relative
-- Standard-Info-Seite. Bestehende TAGs bleiben `redirect`.
UPDATE tag_routing SET tag_text = external_url
 WHERE tag_text IS NULL AND external_url IS NOT NULL;

UPDATE tag_routing SET tag_text = '/info/' || tag_id
 WHERE tag_text IS NULL;
