/**
 * Minimale D1-Teilmenge über `node:sqlite`, damit Tests gegen das echte
 * `database/main.sql` laufen statt gegen gemockte SQL-Strings.
 */
import { DatabaseSync } from "node:sqlite";

class SqliteStatement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new SqliteStatement(this.db, this.sql, params);
  }

  async first(column) {
    const row = this.db.prepare(this.sql).get(...this.params);

    if (row === undefined || row === null) {
      return null;
    }

    return column === undefined ? row : row[column];
  }

  async all() {
    const rows = this.db.prepare(this.sql).all(...this.params);
    return { results: rows, success: true, meta: {} };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    return {
      success: true,
      results: [],
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    };
  }
}

export class TestD1 {
  constructor(schemaSql) {
    this.db = new DatabaseSync(":memory:");
    this.db.exec(schemaSql);
  }

  prepare(sql) {
    return new SqliteStatement(this.db, sql);
  }

  async batch(statements) {
    return Promise.all(statements.map((statement) => statement.run()));
  }

  async exec(sql) {
    this.db.exec(sql);
    return { count: 0, duration: 0 };
  }

  /** Direkter Lesezugriff für Assertions. */
  rows(sql, ...params) {
    return this.db.prepare(sql).all(...params);
  }

  count(table) {
    return this.db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;
  }
}
