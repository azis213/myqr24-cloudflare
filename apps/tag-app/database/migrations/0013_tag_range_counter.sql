-- Migration 0013 – Range-Zähler (Ausgabe-Offset / Claim-Anzahl)
--
-- Ein Zähler, zwei Bedeutungen – abhängig von `range_type`:
--   free/issuance : Offset für die nächste TAG-ID (decoded = start + counter)
--   claimable     : Anzahl geclaimter TAGs
--   test          : unbenutzt
--
-- Die Spalte wird am Tabellenende angefügt (ALTER-Reihenfolge == main.sql).
-- Der DB-Default von `tag_ranges.tag_type` bleibt historisch 'redirect';
-- die API setzt den Starttyp immer explizit (Fallback 'text', siehe §2.1.2).

ALTER TABLE tag_ranges ADD COLUMN counter INTEGER NOT NULL DEFAULT 0 CHECK (counter >= 0);

-- Backfill: bereits geclaimte TAGs je Range.
UPDATE tag_ranges
   SET counter = (
     SELECT COUNT(*) FROM tag_routing r WHERE r.claim_range_id = tag_ranges.range_id
   )
 WHERE range_type = 'claimable';
