/**
 * Pawtropolis Tech -- web/src/lib/server/merch/db.ts
 * WHAT: Opens the merch database and brings its schema up to date.
 * WHY: Orders and money live in a file of their own. The bot's database stays
 *      query-only for the dashboard and never holds a customer's address.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { merchDbPath, merchMode, type MerchMode } from "./config";
import { MIGRATIONS } from "./migrations";

export type MerchDb = Database.Database;

/**
 * Applies the missing steps. A database remembers whether it is a test or a live
 * one, so sample orders can never end up in the real books or the other way round.
 */
export function prepareMerchDb(conn: MerchDb, mode: MerchMode): number {
  conn.pragma("foreign_keys = ON");
  conn.pragma("busy_timeout = 5000");
  const migrate = conn.transaction(() => {
    conn.exec(`CREATE TABLE IF NOT EXISTS merch_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS merch_migrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL) STRICT;`);
    const known = conn.prepare("SELECT value FROM merch_meta WHERE key = 'mode'").pluck().get();
    if (known === undefined) {
      conn.prepare("INSERT INTO merch_meta (key, value) VALUES ('mode', ?)").run(mode);
    } else if (known !== mode) {
      throw new Error(`This merch database is a ${String(known)} database, MERCH_MODE is ${mode}`);
    }
    const last = conn
      .prepare("SELECT COALESCE(MAX(version), 0) FROM merch_migrations")
      .pluck()
      .get() as number;
    const newest = MIGRATIONS.at(-1)!.version;
    if (last > newest) {
      throw new Error(`This merch database is at version ${last}, the app knows ${newest}`);
    }
    const missing = MIGRATIONS.filter((step) => step.version > last);
    for (const step of missing) {
      conn.exec(step.sql);
      conn
        .prepare("INSERT INTO merch_migrations (version, name, applied_at) VALUES (?, ?, ?)")
        .run(step.version, step.name, Date.now());
    }
    return missing.length;
  });
  // Two processes may start at the same moment. The second waits, then finds nothing to do.
  return migrate.immediate();
}

let connection: MerchDb | undefined;

export function merchDb(): MerchDb {
  if (!connection) {
    const file = merchDbPath();
    if (!file) throw new Error("MERCH_DB_PATH is not set");
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const conn = new Database(file);
    try {
      conn.pragma("journal_mode = WAL");
      conn.pragma("synchronous = FULL");
      prepareMerchDb(conn, merchMode());
    } catch (err) {
      conn.close();
      throw err;
    }
    connection = conn;
  }
  return connection;
}

/** Runs the function in a write transaction, or inside the one that is already open. */
export function inTransaction<T>(work: () => T): T {
  return merchDb().transaction(work).immediate();
}

/** For tests and for a clean stop. The next call opens the file again. */
export function closeMerchDb(): void {
  connection?.close();
  connection = undefined;
}
