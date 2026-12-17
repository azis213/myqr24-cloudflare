-- Migration 0006 – Sammlung als Favoritenliste (Spezifikation 1.8, §3.7)
--
-- Die Sammlung ist keine reine TAG-Scan-Liste mehr: Gespeichert wird jede URL
-- bzw. jeder Scan-Text bis 255 Zeichen. Deshalb bekommt jeder Eintrag eine
-- stabile `id` (Löschen, späteres Umbenennen/Zuordnen) und die Tabelle einen
-- passenden Namen.
--
-- Bewusst weiterhin:
-- - **keine** TAG-ID-Spalte (wird nur für Plattform-URLs abgeleitet)
-- - **keine** Scan-/Öffnungszeiten (stammen aus dem Geräte-Cache)
-- - **kein** Fremdschlüssel: TAG-Löschung entfernt nie einen Sammlungseintrag
CREATE TABLE IF NOT EXISTS account_collection_entries (
  id          TEXT PRIMARY KEY,
  account_sub TEXT NOT NULL,
  url         TEXT NOT NULL,
  added_at    TEXT NOT NULL,
  UNIQUE (account_sub, url),
  CHECK (length(url) BETWEEN 1 AND 255)
);

CREATE INDEX IF NOT EXISTS account_collection_entries_account_idx
  ON account_collection_entries (account_sub, added_at DESC);

-- Bestand übernehmen (id aus Zufallsbytes, weil SQLite kein UUID() kennt).
INSERT OR IGNORE INTO account_collection_entries (id, account_sub, url, added_at)
  SELECT lower(hex(randomblob(16))), account_sub, scan_url, added_at
  FROM account_tag_scans
  WHERE length(scan_url) BETWEEN 1 AND 255;

DROP TABLE account_tag_scans;
