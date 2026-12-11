import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { TestD1 } from "./support/sqlite-d1.mjs";

const schema = readFileSync(new URL("../database/main.sql", import.meta.url), "utf8");

function open() {
  return new TestD1(schema);
}

describe("D1-Schema (ACC-TC-SCHEMA-001…007)", () => {
  it("ist idempotent: zweites Anwenden verliert keine Daten (SCHEMA-001)", () => {
    const db = new TestD1(schema);

    db.rows(
      `INSERT INTO accounts (id, email, region, status, password_hash, password_salt, created_at, updated_at)
       VALUES ('a1', 'anna@example.com', 'eu', 'active', 'h', 's', 'now', 'now')`,
    );

    /* Zweiter Lauf über dieselbe Datei darf nicht werfen. */
    expect(() => db.db.exec(schema)).not.toThrow();
    expect(db.count("accounts")).toBe(1);
    expect(
      db.rows("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'accounts_status_idx'"),
    ).toHaveLength(1);
  });

  it("legt alle Tabellen und Indizes an (SCHEMA-002)", () => {
    const db = open();

    const tables = db
      .rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .map((row) => row.name);

    expect(tables).toEqual([
      "access_quota_members",
      "account_auth_codes",
      "account_identities",
      "account_pkce_challenges",
      "account_registrations",
      "account_roles",
      "accounts",
      "auth_request_throttles",
    ]);

    const indexes = db
      .rows("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .map((row) => row.name);

    expect(indexes).toEqual([
      "access_quota_members_region_idx",
      "account_auth_codes_account_idx",
      "account_identities_account_idx",
      "account_registrations_token_idx",
      "accounts_region_idx",
      "accounts_status_idx",
    ]);
  });

  it("erzwingt Enums, Unique und Checks (SCHEMA-003/004)", () => {
    const db = open();
    const insert = (id, email, region, status) =>
      db.rows(
        `INSERT INTO accounts (id, email, region, status, password_hash, password_salt, created_at, updated_at)
         VALUES ('${id}', '${email}', '${region}', '${status}', 'h', 's', 'now', 'now')`,
      );

    expect(() => insert("a1", "anna@example.com", "eu", "active")).not.toThrow();
    expect(() => insert("a2", "anna@example.com", "eu", "active")).toThrow();
    expect(() => insert("a3", "b@example.com", "mars", "active")).toThrow();
    expect(() => insert("a4", "c@example.com", "eu", "unknown")).toThrow();
  });

  it("bindet Einmal-Codes an ein Konto und cascadiert (SCHEMA-005)", () => {
    const db = open();

    db.rows(
      `INSERT INTO accounts (id, email, region, status, password_hash, password_salt, created_at, updated_at)
       VALUES ('a1', 'anna@example.com', 'eu', 'active', 'h', 's', 'now', 'now')`,
    );
    db.rows(
      `INSERT INTO account_auth_codes (code_hash, account_id, region, redirect_uri, expires_at, created_at)
       VALUES ('hash', 'a1', 'eu', 'https://app.test/auth/callback', 'later', 'now')`,
    );

    expect(() =>
      db.rows(
        `INSERT INTO account_auth_codes (code_hash, account_id, region, redirect_uri, expires_at, created_at)
         VALUES ('hash2', 'missing', 'eu', 'https://app.test/auth/callback', 'later', 'now')`,
      ),
    ).toThrow();

    db.rows("DELETE FROM accounts WHERE id = 'a1'");
    expect(db.count("account_auth_codes")).toBe(0);
  });

  it("erzwingt Provider und Subject-Eindeutigkeit (SCHEMA-006)", () => {
    const db = open();

    db.rows(
      `INSERT INTO accounts (id, email, region, status, password_hash, password_salt, created_at, updated_at)
       VALUES ('a1', 'anna@example.com', 'eu', 'active', 'h', 's', 'now', 'now')`,
    );
    db.rows(
      `INSERT INTO account_identities (id, account_id, provider, subject, email, created_at)
       VALUES ('i1', 'a1', 'google', 'sub-1', 'anna@example.com', 'now')`,
    );

    expect(() =>
      db.rows(
        `INSERT INTO account_identities (id, account_id, provider, subject, email, created_at)
         VALUES ('i2', 'a1', 'google', 'sub-1', 'x@example.com', 'now')`,
      ),
    ).toThrow();
    expect(() =>
      db.rows(
        `INSERT INTO account_identities (id, account_id, provider, subject, email, created_at)
         VALUES ('i3', 'a1', 'github', 'sub-2', 'x@example.com', 'now')`,
      ),
    ).toThrow();
  });

  it("bindet offene Registrierungen an Adresse und Token (SCHEMA-008)", () => {
    const db = open();
    const insert = (id, email, tokenHash, region = "eu") =>
      db.rows(
        `INSERT INTO account_registrations (id, email, region, token_hash, expires_at, created_at)
         VALUES ('${id}', '${email}', '${region}', '${tokenHash}', 'later', 'now')`,
      );

    expect(() => insert("r1", "anna@example.com", "h1")).not.toThrow();
    /* Eine Adresse hat genau eine offene Registrierung … */
    expect(() => insert("r2", "anna@example.com", "h2")).toThrow();
    /* … und ein Token gehört zu genau einer Registrierung. */
    expect(() => insert("r3", "bob@example.com", "h1")).toThrow();
    expect(() => insert("r4", "carl@example.com", "h4", "mars")).toThrow();

    /* Der Konto-Datensatz entsteht erst bei der Aktivierung. */
    expect(db.count("accounts")).toBe(0);
  });

  it("erzwingt Rollen-Primärschlüssel und Länge (SCHEMA-007)", () => {
    const db = open();

    db.rows(
      `INSERT INTO accounts (id, email, region, status, password_hash, password_salt, created_at, updated_at)
       VALUES ('a1', 'anna@example.com', 'eu', 'active', 'h', 's', 'now', 'now')`,
    );
    db.rows("INSERT INTO account_roles (account_id, role, granted_at) VALUES ('a1', 'owner', 'now')");

    expect(() =>
      db.rows("INSERT INTO account_roles (account_id, role, granted_at) VALUES ('a1', 'owner', 'now')"),
    ).toThrow();
    expect(() =>
      db.rows("INSERT INTO account_roles (account_id, role, granted_at) VALUES ('a1', '', 'now')"),
    ).toThrow();
    expect(() =>
      db.rows(
        `INSERT INTO account_roles (account_id, role, granted_at) VALUES ('a1', '${"x".repeat(33)}', 'now')`,
      ),
    ).toThrow();
  });
});
