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
const claimingMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0007_claiming.sql", import.meta.url)), "utf8");
const rangesMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0008_tag_ranges.sql", import.meta.url)), "utf8");
const renderTypeMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0009_range_and_render_type.sql", import.meta.url)), "utf8");
const tagTypeMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0010_tag_type_registry.sql", import.meta.url)), "utf8");
const tagDetailsMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0011_tag_type_reset.sql", import.meta.url)), "utf8");
const accountFeaturesMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0012_account_features.sql", import.meta.url)), "utf8");
const tagRangeCounterMigration = readFileSync(fileURLToPath(new URL("../database/migrations/0013_tag_range_counter.sql", import.meta.url)), "utf8");

const EXPECTED_TABLES = [
  "account_collection_entries",
  "global_content", "payment_events", "payment_intents", "tag_access_sessions", "tag_accounts", "tag_addons",
  "tag_claim_credentials", "tag_claim_throttles",
  "tag_content", "tag_content_element_items", "tag_content_elements", "tag_content_items",
  "tag_content_media_variants", "tag_entitlements", "tag_features", "tag_issuance", "tag_issuance_counter",
  "tag_ownership", "tag_pin_credentials", "tag_pin_throttles", "tag_quota_usage",
  "tag_range_content", "tag_ranges", "tag_routing", "tag_scan_receipts", "tag_stats", "tag_test_slots", "tag_types",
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
  it("keeps 0001 unverändert und main.sql als Summe 0001 … 0013", () => {
    // 0001 ist unveränderlich; main.sql beschreibt den Zielzustand nach 0012.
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
    expect(claimingMigration).toContain("CREATE TABLE IF NOT EXISTS tag_claim_ranges");
    expect(claimingMigration).toContain("ALTER TABLE tag_routing ADD COLUMN claim_state");
    expect(rangesMigration).toContain("CREATE TABLE IF NOT EXISTS tag_ranges");
    expect(rangesMigration).toContain("DROP TABLE tag_claim_ranges");
    expect(renderTypeMigration).toContain("RENAME COLUMN type TO range_type");
    expect(renderTypeMigration).toContain("RENAME COLUMN art TO tag_type");
    expect(tagTypeMigration).toContain("CREATE TABLE tag_types");
    expect(tagTypeMigration).toContain("render_type");
    expect(tagDetailsMigration).toContain("tag_details");
    expect(accountFeaturesMigration).toContain("CREATE TABLE IF NOT EXISTS tag_accounts");
    expect(accountFeaturesMigration).toContain("CREATE TABLE IF NOT EXISTS tag_features");
    expect(tagRangeCounterMigration).toContain("ADD COLUMN counter INTEGER NOT NULL DEFAULT 0");
    expect(tagRangeCounterMigration).toContain("claim_range_id");
    expect(schema).toContain("CREATE TABLE IF NOT EXISTS tag_ranges");
    expect(schema).not.toContain("tag_claim_ranges");
    expect(schema).toContain("range_type");
    expect(schema).toContain("tag_text");
    expect(schema).toContain("tag_details");
    expect(schema).toContain("tag_types");
    expect(schema).toContain("tag_accounts");
    expect(schema).toContain("tag_features");
    expect(schema).not.toContain("render_type");
  });

  it("applies 0001 bis 0013 to the same schema as main.sql", () => {
    const migrated = openDatabase();
    try {
      migrated.exec(adminMigration);
      migrated.exec(contributionMigration);
      migrated.exec(pinSessionMigration);
      migrated.exec(accountScansMigration);
      migrated.exec(collectionEntriesMigration);
      migrated.exec(claimingMigration);
      migrated.exec(rangesMigration);
      migrated.exec(renderTypeMigration);
      migrated.exec(tagTypeMigration);
      migrated.exec(tagDetailsMigration);
      migrated.exec(accountFeaturesMigration);
      migrated.exec(tagRangeCounterMigration);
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
      expect(() => db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type)
        VALUES ('tag-bad-type', 'active', 'internal', 'public', 1, 1, 'now', 'poi')`)).toThrow();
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
      db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, owner_sub, tag_type, tier)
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

  it("enforces tag ranges, credentials and claim state", () => {
    const db = openDatabase(schema);
    try {
      // claimable verlangt eine pin_policy; range_pin verlangt einen Hash.
      expect(() => db.exec(`INSERT INTO tag_ranges (
        range_id, kv_range_id, name, range_type, length, start, end, status, created_at, updated_at
      ) VALUES ('r1', 'kv1', 'Charge', 'claimable', 10, '1', '2', 'open', 'now', 'now')`)).toThrow();

      db.exec(`INSERT INTO tag_ranges (
        range_id, kv_range_id, name, description, range_type, length, start, end,
        pin_policy, claim_pin_hash, status, created_at, updated_at
      ) VALUES ('r1', 'kv1', 'Charge', 'Beschreibung', 'claimable', 10, '1', '2',
        'range_pin', 'hash', 'open', 'now', 'now')`);

      // Nicht-claimable Ranges duerfen keine PIN-Felder tragen.
      expect(() => db.exec(`INSERT INTO tag_ranges (
        range_id, name, range_type, length, start, end, pin_policy, status, created_at, updated_at
      ) VALUES ('r2', 'Free', 'free', 10, '3', '4', 'range_pin', 'open', 'now', 'now')`)).toThrow();

      db.exec(`INSERT INTO tag_ranges (
        range_id, kv_range_id, name, description, range_type, length, start, end, status, created_at, updated_at
      ) VALUES ('r3', 'kv3', 'Free', 'Freemium', 'free', 10, '5', '6', 'open', 'now', 'now')`);

      // TAG-Credential: Status ist begrenzt.
      db.exec(`INSERT INTO tag_claim_credentials (tag_id, claim_pin_hash, status, expires_at, created_by_sub, created_at, updated_at)
        VALUES ('tag-a', 'hash', 'open', '2027-01-01T00:00:00Z', 'user-1', 'now', 'now')`);
      expect(() => db.exec(`INSERT INTO tag_claim_credentials (tag_id, claim_pin_hash, status, expires_at, created_by_sub, created_at, updated_at)
        VALUES ('tag-b', 'hash', 'unknown', '2027-01-01T00:00:00Z', 'user-1', 'now', 'now')`)).toThrow();

      // claim_state ist auf 'claimable' begrenzt.
      db.exec(`INSERT INTO tag_routing (tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at)
        VALUES ('tag-a', 'active', 'internal', 'public', 1, 1, 'now')`);
      expect(() => db.exec("UPDATE tag_routing SET claim_state = 'unknown' WHERE tag_id = 'tag-a'")).toThrow();
      db.exec("UPDATE tag_routing SET claim_state = 'claimable' WHERE tag_id = 'tag-a'");
      expect(db.prepare("SELECT claim_state FROM tag_routing WHERE tag_id = 'tag-a'").get()).toEqual({
        claim_state: "claimable",
      });
    } finally {
      db.close();
    }
  });

  it("renames range_type/tag_type and adds render_type with tag_text", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(adminMigration);
      db.exec(contributionMigration);
      db.exec(pinSessionMigration);
      db.exec(accountScansMigration);
      db.exec(collectionEntriesMigration);
      db.exec(claimingMigration);
      db.exec(rangesMigration);
      db.exec(renderTypeMigration);

      // Ranges: range_type + render_type (Default redirect).
      db.exec(`INSERT INTO tag_ranges (
        range_id, kv_range_id, name, range_type, length, start, end, status, created_at, updated_at
      ) VALUES ('r9', 'kv9', 'Charge', 'free', 10, '10', '20', 'open', 'now', 'now')`);
      expect(db.prepare("SELECT range_type, render_type FROM tag_ranges WHERE range_id = 'r9'").get()).toEqual({
        range_type: "free",
        render_type: "redirect",
      });
      expect(() => db.exec("UPDATE tag_ranges SET render_type = 'video' WHERE range_id = 'r9'")).toThrow();
      db.exec("UPDATE tag_ranges SET render_type = 'text' WHERE range_id = 'r9'");

      // TAG: tag_type (Art), render_type, tag_text.
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type
      ) VALUES ('tag-9', 'active', 'internal', 'public', 1, 1, 'now', 'lost-found')`);
      expect(db.prepare("SELECT tag_type, render_type, tag_text FROM tag_routing WHERE tag_id = 'tag-9'").get()).toEqual({
        tag_type: "lost-found",
        render_type: "redirect",
        tag_text: null,
      });
      db.exec("UPDATE tag_routing SET render_type = 'text', tag_text = 'Willkommen bei TAG tag-9' WHERE tag_id = 'tag-9'");
      expect(db.prepare("SELECT render_type, tag_text FROM tag_routing WHERE tag_id = 'tag-9'").get()).toEqual({
        render_type: "text",
        tag_text: "Willkommen bei TAG tag-9",
      });
      expect(() => db.exec("UPDATE tag_routing SET render_type = 'video' WHERE tag_id = 'tag-9'")).toThrow();
      expect(() => db.exec(`UPDATE tag_routing SET tag_text = '${"a".repeat(2049)}' WHERE tag_id = 'tag-9'`)).toThrow();
      expect(() => db.exec(`UPDATE tag_routing SET tag_text = '${"a".repeat(2048)}' WHERE tag_id = 'tag-9'`)).not.toThrow();
    } finally {
      db.close();
    }
  });

  it("backfills tag_text from external_url and the info page", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(adminMigration);
      db.exec(contributionMigration);
      db.exec(pinSessionMigration);
      db.exec(accountScansMigration);
      db.exec(collectionEntriesMigration);
      db.exec(claimingMigration);
      db.exec(rangesMigration);
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, external_url, protection_mode, access_version, content_revision, updated_at
      ) VALUES ('legacy-target', 'active', 'external', 'https://example.com/x', 'public', 1, 1, 'now')`);
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at
      ) VALUES ('legacy-plain', 'active', 'internal', 'public', 1, 1, 'now')`);
      db.exec(renderTypeMigration);
      expect(db.prepare("SELECT tag_text FROM tag_routing WHERE tag_id = 'legacy-target'").get()).toEqual({
        tag_text: "https://example.com/x",
      });
      expect(db.prepare("SELECT tag_text FROM tag_routing WHERE tag_id = 'legacy-plain'").get()).toEqual({
        tag_text: "/info/legacy-plain",
      });
    } finally {
      db.close();
    }
  });


  it("unifies tag_type with the registry and maps legacy values", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(adminMigration);
      db.exec(contributionMigration);
      db.exec(pinSessionMigration);
      db.exec(accountScansMigration);
      db.exec(collectionEntriesMigration);
      db.exec(claimingMigration);
      db.exec(rangesMigration);
      db.exec(renderTypeMigration);

      // Vor 0010: Art + render_type (nach 0009 heisst die Art tag_type).
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, external_url, protection_mode, access_version,
        content_revision, updated_at, tag_type, render_type
      ) VALUES ('legacy-link', 'active', 'external', 'https://example.com/x', 'public', 1, 1, 'now', 'dynamic-link', 'redirect')`);
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type, render_type
      ) VALUES ('legacy-content', 'active', 'internal', 'public', 1, 1, 'now', 'content-vault', 'redirect')`);
      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type, render_type
      ) VALUES ('legacy-text', 'active', 'internal', 'public', 1, 1, 'now', 'content-vault', 'text')`);
      db.exec(`INSERT INTO tag_ranges (
        range_id, name, range_type, length, start, end, status, created_at, updated_at, render_type
      ) VALUES ('range-legacy', 'Charge', 'free', 10, '1', '2', 'open', 'now', 'now', 'text')`);

      db.exec(tagTypeMigration);

      expect(db.prepare("SELECT tag_id, tag_type FROM tag_routing ORDER BY tag_id").all()).toEqual([
        { tag_id: "legacy-content", tag_type: "content" },
        { tag_id: "legacy-link", tag_type: "redirect" },
        { tag_id: "legacy-text", tag_type: "text" },
      ]);
      expect(db.prepare("SELECT tag_type FROM tag_ranges WHERE range_id = 'range-legacy'").get()).toEqual({
        tag_type: "text",
      });
      expect(db.prepare("SELECT COUNT(*) AS count FROM tag_types").get()).toEqual({ count: 5 });
      expect(db.prepare("SELECT label, family, render_kind FROM tag_types WHERE tag_type = 'event'").get()).toEqual({
        label: "Veranstaltung",
        family: "content",
        render_kind: "content",
      });
      expect(() => db.exec("UPDATE tag_routing SET tag_type = 'unknown' WHERE tag_id = 'legacy-link'")).toThrow();
      expect(() => db.exec("SELECT render_type FROM tag_routing")).toThrow();
      expect(() => db.exec("SELECT render_type FROM tag_ranges")).toThrow();
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });


  it("allows an undefined tag_type and stores tag details", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(adminMigration);
      db.exec(contributionMigration);
      db.exec(pinSessionMigration);
      db.exec(accountScansMigration);
      db.exec(collectionEntriesMigration);
      db.exec(claimingMigration);
      db.exec(rangesMigration);
      db.exec(renderTypeMigration);
      db.exec(tagTypeMigration);
      db.exec(tagDetailsMigration);

      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at, tag_type
      ) VALUES ('reset-tag', 'active', 'internal', 'public', 1, 1, 'now', NULL)`);
      expect(db.prepare("SELECT tag_type FROM tag_routing WHERE tag_id = 'reset-tag'").get()).toEqual({
        tag_type: null,
      });

      db.exec(`UPDATE tag_routing SET tag_details = '{"date":"2026-12-31"}' WHERE tag_id = 'reset-tag'`);
      expect(db.prepare("SELECT tag_details FROM tag_routing WHERE tag_id = 'reset-tag'").get()).toEqual({
        tag_details: '{"date":"2026-12-31"}',
      });
      expect(() => db.exec(`UPDATE tag_routing SET tag_details = '${"a".repeat(4097)}' WHERE tag_id = 'reset-tag'`)).toThrow();
      expect(() => db.exec("UPDATE tag_routing SET tag_type = 'unknown' WHERE tag_id = 'reset-tag'")).toThrow();
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });


  it("adds account properties and account/tag features with validity", () => {
    const db = openDatabase(initialMigration);
    try {
      db.exec(adminMigration);
      db.exec(contributionMigration);
      db.exec(pinSessionMigration);
      db.exec(accountScansMigration);
      db.exec(collectionEntriesMigration);
      db.exec(claimingMigration);
      db.exec(rangesMigration);
      db.exec(renderTypeMigration);
      db.exec(tagTypeMigration);
      db.exec(tagDetailsMigration);
      db.exec(accountFeaturesMigration);
      db.exec(tagRangeCounterMigration);

      db.exec(`INSERT INTO tag_accounts (account_sub, plan, status, created_at, updated_at)
        VALUES ('user-1', 'premium', 'active', 'now', 'now')`);
      expect(db.prepare("SELECT plan, status FROM tag_accounts WHERE account_sub = 'user-1'").get()).toEqual({
        plan: "premium",
        status: "active",
      });
      expect(() => db.exec(`INSERT INTO tag_accounts (account_sub, plan, status, created_at, updated_at)
        VALUES ('user-2', 'gold', 'active', 'now', 'now')`)).toThrow();

      db.exec(`INSERT INTO tag_routing (
        tag_id, status, target_type, protection_mode, access_version, content_revision, updated_at
      ) VALUES ('tag-1', 'active', 'internal', 'public', 1, 1, 'now')`);

      db.exec(`INSERT INTO tag_features (
        id, account_sub, feature, value, unit, valid_from, valid_until, status, source, created_at, updated_at
      ) VALUES ('f1', 'user-1', 'storage', 53687091200, 'bytes',
        '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z', 'active', 'purchase', 'now', 'now')`);
      expect(db.prepare("SELECT feature, value, unit, valid_until FROM tag_features WHERE id = 'f1'").get()).toEqual({
        feature: "storage",
        value: 53687091200,
        unit: "bytes",
        valid_until: "2027-01-01T00:00:00Z",
      });

      db.exec(`INSERT INTO tag_features (
        id, tag_id, feature, value, unit, valid_from, status, source, created_at, updated_at
      ) VALUES ('f2', 'tag-1', 'storage', 10737418240, 'bytes',
        '2026-01-01T00:00:00Z', 'active', 'manual', 'now', 'now')`);
      expect(db.prepare("SELECT tag_id, account_sub, valid_until FROM tag_features WHERE id = 'f2'").get()).toEqual({
        tag_id: "tag-1",
        account_sub: null,
        valid_until: null,
      });

      // Genau eine Ebene und Unique je Ebene/Feature/valid_from.
      expect(() => db.exec(`INSERT INTO tag_features (
        id, account_sub, tag_id, feature, valid_from, status, source, created_at, updated_at
      ) VALUES ('f3', 'user-1', 'tag-1', 'storage', '2026-01-01T00:00:00Z', 'active', 'manual', 'now', 'now')`)).toThrow();
      expect(() => db.exec(`INSERT INTO tag_features (
        id, account_sub, feature, valid_from, status, source, created_at, updated_at
      ) VALUES ('f4', 'user-1', 'storage', '2026-01-01T00:00:00Z', 'active', 'manual', 'now', 'now')`)).toThrow();
      expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });

});