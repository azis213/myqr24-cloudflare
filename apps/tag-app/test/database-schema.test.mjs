import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const schema = readFileSync(fileURLToPath(new URL("../database/main.sql", import.meta.url)), "utf8");
const initialMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0001_initial_schema.sql", import.meta.url)), "utf8");
const adminMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0002_admin_verwaltung.sql", import.meta.url)), "utf8");
const contributionMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0003_guest_contributions.sql", import.meta.url)), "utf8");
const pinSessionMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0004_pin_session_policy.sql", import.meta.url)), "utf8");
const accountScansMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0005_account_tag_scans.sql", import.meta.url)), "utf8");
const collectionEntriesMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0006_collection_entries.sql", import.meta.url)), "utf8");

const EXPECTED_TABLES = [
  "account_collection_entries",
  "global_content", "payment_events", "payment_intents", "tag_access_sessions", "tag_addons",
  "tag_content", "tag_content_element_items", "tag_content_elements", "tag_content_items",
  "tag_content_media_variants", "tag_entitlements", "tag_issuance", "tag_issuance_counter",
  "tag_ownership", "tag_pin_credentials", "tag_pin_throttles", "tag_quota_usage",
  "tag_range_content", "tag_routing", "tag_scan_receipts", "tag_stats", "tag_test_slots",
];

function openDatabase(sql = initialMigration) {
  const db = new DatabaseSync(":memory:");
  db.exec(sql);
  return db;
}

/** Tabellen und Indizes samt normalisiertem DDL, um zwei Schemata zu vergleichen. */
function describeSchema(db) {
  // `ALTER TABLE … RENAME` schreibt den Tabellennamen in Anführungszeichen, und
  // `ADD COLUMN` hängt die Spalte vor die Tabellen-Constraints (mit anderem
  // Leerraum als in `main.sql`). Für den Vergleich bleibt die Struktur maßgeblich.
  const normalize = (sql) =>
    String(sql ?? "")
      .replaceAll('"', "")
      .replace(/\s+/g, " ")
      .replace(/\s+,/g, ",")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .trim();
  return db
    .prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL ORDER BY type, name")
    .all()
    .map((row) => `${row.type} ${row.name}: ${normalize(row.sql)}`);
}

function tableNames(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name);
}

describe("TAG Application D1 schema", () => {
  it("keeps 0001 unverändert und main.sql als Summe 0001 … 0006", () => {
    // 0001 ist unveränderlich; main.sql beschreibt den Zielzustand nach 0006.
    expect(initialMigration).toContain("CREATE TABLE IF NOT EXISTS tag_routing");
    expect(initialMigration).not.toContain("tag_ownership");
    expect(schema).toContain("CREATE TABLE IF NOT EXISTS tag_ownership");
    expect(schema).toContain("CREATE TABLE IF NOT EXISTS account_collection_entries");
    expect(schema).not.toContain("account_tag_scans");
    expect(adminMigration).toContain("CREATE TABLE IF NOT EXISTS tag_ownership");
    expect(contributionMigration).toContain("ALTER TABLE tag_content_element_items");
    expect(pinSessionMigration).toContain("CREATE TABLE IF NOT EXISTS tag_scan_receipts");
    expect(accountScansMigration).toContain("CREATE TABLE IF NOT EXISTS account_tag_scans");
    expect(collectionEntriesMigration).toContain("CREATE TABLE IF NOT EXISTS account_collection_entries");
    expect(collectionEntriesMigration).toContain("DROP TABLE account_tag_scans");
  });

  it("applies 0001 bis 0006 to the same schema as main.sql", () => {
    const migrated = openDatabase();
    try {
      migrated.exec(adminMigration);
      migrated.exec(contributionMigration);
      migrated.exec(pinSessionMigration);
      migrated.exec(accountScansMigration);
      migrated.exec(collectionEntriesMigration);
      const fresh = openDatabase(schema);
      try {
        expect(describeSchema(migrated)).toEqual(describeSchema(fresh));
      } finally {
        fresh.close();
      }
    } finally {
      migrated.close();
    }
  });

  it("creates all expected tables with foreign keys enabled and no triggers", () => {
    const db = openDatabase(schema);
    try {
      expect(db.prepare("PRAGMA foreign_keys").get().foreign_keys).toBe(1);
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
      expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()).toEqual([]);
      expect(tableNames(db)).toEqual(EXPECTED_TABLES);
    } finally {
      db.close();
    }
  });

  it("can be reapplied without dropping existing tables or data", () => {
    const db = openDatabase(schema);
    try {
      db.exec(`INSERT INTO global_content (
        content_id, content_revision, schema_version, content_file,
        content_sha256, content_bytes, content_type, published_at, updated_at
      ) VALUES ('existing-content', 1, 1, 'content.json', 'hash', 1,
        'application/json', 'now', 'now')`);

      expect(() => db.exec(schema)).not.toThrow();
      expect(db.prepare("SELECT content_id FROM global_content").get()).toEqual({
        content_id: "existing-content",
      });
      expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'tag_routing_active_lookup_idx'").get()).toEqual({
        name: "tag_routing_active_lookup_idx",
      });
    } finally {
      db.close();
    }
  });

  it("keeps simple keys, enum lists, value bounds and state invariants", () => {
    const db = openDatabase(schema);
    try {
      expect(() => db.exec(`INSERT INTO tag_content (
        tag_numeric_id, tag_base36_id, content_revision, schema_version,
        content_file, content_sha256, content_bytes, content_type, published_at, updated_at
      ) VALUES (1, 'arbitrary-id', 1, 1, '../name', 'not-a-hash', 1,
        'application/json', 'now', 'now')`)).not.toThrow();

      expect(() => db.exec(`INSERT INTO tag_content_items (
        content_id, content_item_type, scope, status, created_at, updated_at
      ) VALUES (0, 'image', 'global', 'ready', 'now', 'now')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_content_items (
        content_id, content_item_type, scope, status, created_at, updated_at
      ) VALUES (1, 'image', 'invalid', 'ready', 'now', 'now')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_content_items (
        content_id, content_item_type, scope, status, created_at, updated_at, revoked_at
      ) VALUES (1, 'image', 'global', 'revoked', 'now', 'now', NULL)`)).toThrow();

      db.exec(`INSERT INTO tag_content_items (
        content_id, content_item_type, scope, status, created_at, updated_at, revoked_at
      ) VALUES (1, 'image', 'global', 'revoked', 'now', 'now', 'now')`);
      expect(db.prepare("SELECT status, revoked_at FROM tag_content_items WHERE content_id = 1").get()).toEqual({
        status: "revoked",
        revoked_at: "now",
      });
    } finally {
      db.close();
    }
  });

  it("enforces unique keys and declared foreign keys", () => {
    const db = openDatabase(schema);
    try {
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version,
        content_revision, updated_at
      ) VALUES ('tag-a', 'active', 'internal', 'public', 1, 1, 'now')`);
      db.exec(`INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at)
        VALUES ('tag-a', 'hash', 1, 'now')`);
      expect(() => db.exec(`INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at)
        VALUES ('tag-a', 'another-hash', 1, 'now')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at)
        VALUES ('missing-tag', 'hash', 1, 'now')`)).toThrow();
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("accepts the lifecycle states of the administration and rejects unknown ones", () => {
    const db = openDatabase(schema);
    try {
      for (const status of ["draft", "active", "dormant", "limited", "expired", "deletion_pending", "deactivated", "suspended"]) {
        db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
          VALUES ('tag-${status}', '${status}', 'internal', 'public', 1, 1, 'now')`);
      }
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
        VALUES ('tag-bad', 'unknown', 'internal', 'public', 1, 1, 'now')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, art)
        VALUES ('tag-bad-art', 'active', 'internal', 'public', 1, 1, 'now', 'poi')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tier)
        VALUES ('tag-bad-tier', 'active', 'internal', 'public', 1, 1, 'now', 'gold')`)).toThrow();
    } finally {
      db.close();
    }
  });

  it("migrates existing routing rows and their children without loss", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, schema_version, updated_at)
        VALUES ('keep-me', 'active', 'internal', 'pin_required', 7, 4, 2, '2026-12-01T10:00:00Z')`);
      db.exec(`INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at)
        VALUES ('keep-me', 'hash', 1, 'now')`);
      db.exec(`INSERT INTO tag_access_sessions (id, tag_id, token_hash, access_version, scope, expires_at, created_at)
        VALUES ('session-1', 'keep-me', 'token-hash', 7, 'pin', '2027-01-01T00:00:00Z', 'now')`);

      db.exec(adminMigration);

      expect(db.prepare("SELECT tag_id, status, protection_mode, access_version, content_revision, schema_version, art, owner_sub, tier FROM tag_routing").get()).toEqual({
        tag_id: "keep-me",
        status: "active",
        protection_mode: "pin_required",
        access_version: 7,
        content_revision: 4,
        schema_version: 2,
        art: null,
        owner_sub: null,
        tier: null,
      });
      // Die Kinder überleben den Tabellenneubau, ihre Fremdschlüssel zeigen weiter.
      expect(db.prepare("SELECT COUNT(*) AS count FROM tag_pin_credentials").get()).toEqual({ count: 1 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM tag_access_sessions").get()).toEqual({ count: 1 });
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

      // Neue Statuswerte sind erlaubt, alte bleiben gültig.
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
        VALUES ('draft-tag', 'draft', 'internal', 'public', 1, 1, 'now')`)).not.toThrow();
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
        VALUES ('old-tag', 'deactivated', 'internal', 'public', 1, 1, 'now')`)).not.toThrow();
    } finally {
      db.close();
    }
  });

  it("keeps ownership, entitlement and payment rows bound to the routing row", () => {
    const db = openDatabase(schema);
    try {
      db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, owner_sub, art, tier)
        VALUES ('tag-owned', 'active', 'internal', 'public', 1, 1, 'now', 'user-1', 'event', 'comfort')`);
      db.exec(`INSERT INTO tag_ownership (tag_id, account_sub, source, granted_at) VALUES ('tag-owned', 'user-1', 'created', 'now')`);
      db.exec(`INSERT INTO tag_entitlements (tag_id, tier, source, config_version, valid_from, valid_until, status)
        VALUES ('tag-owned', 'comfort', 'manual', 4, 'now', '2028-12-12T00:00:00Z', 'active')`);
      db.exec(`INSERT INTO tag_test_slots (account_sub, tag_id, granted_at) VALUES ('user-1', 'tag-owned', 'now')`);
      db.exec(`INSERT INTO payment_intents (intent_id, account_sub, tag_id, product, tier, amount_cents, provider, status, config_version, idempotency_key, created_at)
        VALUES ('intent-1', 'user-1', 'tag-owned', 'tier', 'comfort', 1500, 'simulator', 'succeeded', 4, 'idem-1', 'now')`);
      db.exec(`INSERT INTO payment_events (event_id, intent_id, type, source, signature_valid, payload, received_at)
        VALUES ('event-1', 'intent-1', 'payment.succeeded', 'simulator', 1, '{}', 'now')`);

      // Ein zweiter Beleg mit derselben Idempotenz ist verboten.
      expect(() => db.exec(`INSERT INTO payment_intents (intent_id, account_sub, tag_id, product, amount_cents, provider, status, config_version, idempotency_key, created_at)
        VALUES ('intent-2', 'user-1', 'tag-owned', 'tier', 1500, 'simulator', 'succeeded', 4, 'idem-1', 'now')`)).toThrow();

      // Löschen des TAGs räumt Besitz, Anspruch und Belege mit ab.
      db.exec("DELETE FROM tag_routing WHERE tag_id = 'tag-owned'");
      expect(db.prepare("SELECT COUNT(*) AS count FROM tag_ownership").get()).toEqual({ count: 0 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM tag_entitlements").get()).toEqual({ count: 0 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM payment_intents").get()).toEqual({ count: 0 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM payment_events").get()).toEqual({ count: 0 });
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("adds guest contribution columns and the PIN session policy with safe defaults", () => {
    const db = openDatabase(schema);
    try {
      db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
        VALUES ('tag-contrib', 'active', 'internal', 'public', 1, 1, 'now')`);
      db.exec(`INSERT INTO tag_content (tag_numeric_id, tag_base36_id, content_revision, schema_version, content_file, content_sha256, content_bytes, content_type, published_at, updated_at)
        VALUES (1, 'tag-contrib', 1, 1, 'tag-rev1.json', 'hash', 1, 'application/json', 'now', 'now')`);
      db.exec(`INSERT INTO tag_content_elements (tag_numeric_id, content_element_id, content_element_type, display_order, visibility)
        VALUES (1, 'cel_gallery', 'gallery', 0, 'public')`);
      db.exec(`INSERT INTO tag_content_items (content_id, content_item_type, scope, owner_tag_numeric_id, owner_tag_base36_id, original_filename, filename_key, status, created_at, updated_at)
        VALUES (1, 'image', 'tag', 1, 'tag-contrib', 'bild.jpg', 'bild.jpg', 'ready', 'now', 'now')`);

      // Bestandszeilen bekommen Beitragenden „owner" und Freigabe „approved".
      db.exec("INSERT INTO tag_content_element_items (tag_numeric_id, content_element_id, content_id, item_scope, display_order, visibility) VALUES (1, 'cel_gallery', 1, 'tag', 0, 'public')");
      expect(db.prepare("SELECT contributor_kind, contributor_session_id, contributor_label, moderation_state FROM tag_content_element_items").get()).toEqual({
        contributor_kind: "owner",
        contributor_session_id: null,
        contributor_label: null,
        moderation_state: "approved",
      });
      expect(() => db.exec("UPDATE tag_content_element_items SET moderation_state = 'unknown'")).toThrow();
      expect(() => db.exec("UPDATE tag_content_element_items SET contributor_label = '12345678901234567890123456789012345678901'")).toThrow();

      // PIN-Session-Policy: Default 30 Tage, Grenzen 300 s … 90 Tage.
      db.exec("INSERT INTO tag_pin_credentials (tag_id, pin_hash, pin_version, updated_at) VALUES ('tag-contrib', 'hash', 1, 'now')");
      expect(db.prepare("SELECT session_ttl_seconds FROM tag_pin_credentials").get()).toEqual({ session_ttl_seconds: 2_592_000 });
      expect(() => db.exec("UPDATE tag_pin_credentials SET session_ttl_seconds = 299")).toThrow();
      expect(() => db.exec("UPDATE tag_pin_credentials SET session_ttl_seconds = 7776001")).toThrow();

      db.exec("INSERT INTO tag_access_sessions (id, tag_id, token_hash, access_version, scope, expires_at, created_at) VALUES ('session-1', 'tag-contrib', 'hash-1', 1, 'pin', '2027-01-01T00:00:00Z', 'now')");
      expect(db.prepare("SELECT pin_version FROM tag_access_sessions").get()).toEqual({ pin_version: 0 });

      // Scan-Quittungen: ein Hash darf nur einmal existieren.
      db.exec("INSERT INTO tag_scan_receipts (id, tag_id, token_hash, access_version, created_at, expires_at) VALUES ('r1', 'tag-contrib', 'receipt-hash', 1, 'now', '2027-06-01T00:00:00Z')");
      expect(() => db.exec("INSERT INTO tag_scan_receipts (id, tag_id, token_hash, access_version, created_at, expires_at) VALUES ('r2', 'tag-contrib', 'receipt-hash', 1, 'now', '2027-06-01T00:00:00Z')")).toThrow();

      // Sammlung: eine URL je Konto nur einmal, maximal 255 Zeichen.
      db.exec("INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES ('c1', 'user-1', 'https://example.com/x', 'now')");
      expect(() => db.exec("INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES ('c2', 'user-1', 'https://example.com/x', 'now')")).toThrow();
      db.exec(`INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES ('c3', 'user-2', 'https://example.com/x', 'now')`);
      expect(() => db.exec(`INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES ('c4', 'user-1', '${"a".repeat(256)}', 'now')`)).toThrow();
      db.exec(`INSERT INTO account_collection_entries (id, account_sub, url, added_at) VALUES ('c5', 'user-1', '${"a".repeat(255)}', 'now')`);

      // Eine gelöschte Session entfernt keinen Beitrag (SET NULL).
      db.exec("DELETE FROM tag_access_sessions WHERE id = 'session-1'");
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });
});