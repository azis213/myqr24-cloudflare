-- Migration 0005 – Merkliste im Konto (Spezifikation 1.6, §3.7)
--
-- Ein Account-Eintrag ist die Erinnerung an einen Scan: die kanonische Scan-URL
-- und das **erste** Scan-Datum. Bewusst ohne TAG-ID-Spalte: Die ID wird beim
-- Lesen/Schreiben aus dem Pfad `/t/<tagId>` abgeleitet und dient nur als
-- Join-/Dedupe-Schlüssel. Aus demselben Grund gibt es keinen Fremdschlüssel –
-- verwaiste Einträge (TAG gelöscht) räumt der Lesepfad auf.
--
-- `last_scanned_at` und `last_opened_at` stehen hier absichtlich nicht: Beide
-- stammen ausschließlich aus dem Geräte-Cache und werden erst in der Ansicht
-- zusammengeführt. Der Cache darf unvollständig sein.
CREATE TABLE IF NOT EXISTS account_tag_scans (
  account_sub TEXT NOT NULL,
  scan_url    TEXT NOT NULL,
  added_at    TEXT NOT NULL,
  PRIMARY KEY (account_sub, scan_url)
);

CREATE INDEX IF NOT EXISTS account_tag_scans_account_idx
  ON account_tag_scans (account_sub, added_at DESC);
