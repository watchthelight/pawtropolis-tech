// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/db/migration087.test.ts
 * WHAT: Verifies migration 087 creates the two tables of the art channel
 *       cleanup, is safe to run twice, and matches the test fixture schema.
 * WHY: The tests build their database from the fixture, not from the
 *      migrations, so a migration and a fixture that disagree would go
 *      unnoticed until the host.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  migrate087ArtPostCleanup,
  verify087ArtPostCleanup,
} from "../../migrations/087_art_post_cleanup.js";

type Db = InstanceType<typeof Database>;

const OBJECTS = ["art_cleanup_channel", "art_cleanup_post", "idx_art_cleanup_post_author"];

function freshDb(): Db {
  const d = new Database(":memory:");
  d.exec(
    `CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, name TEXT, applied_at INTEGER DEFAULT (strftime('%s','now')));`
  );
  return d;
}

/** The CREATE statements of the cleanup's objects, with whitespace and IF NOT EXISTS evened out. */
function definitions(d: Db): Record<string, string> {
  const rows = d
    .prepare(
      `SELECT name, sql FROM sqlite_master WHERE name IN (${OBJECTS.map(() => "?").join(", ")})`
    )
    .all(...OBJECTS) as { name: string; sql: string }[];
  return Object.fromEntries(
    rows.map((row) => [
      row.name,
      row.sql
        .replace(/IF NOT EXISTS /i, "")
        .replace(/\s+/g, " ")
        .trim(),
    ])
  );
}

describe("migration 087: art channel cleanup tables", () => {
  it("creates both tables and the index, and records itself", () => {
    const d = freshDb();
    expect(verify087ArtPostCleanup(d)).toBe(false);

    migrate087ArtPostCleanup(d);

    expect(Object.keys(definitions(d)).sort()).toEqual(OBJECTS);
    expect(verify087ArtPostCleanup(d)).toBe(true);
    expect(d.prepare(`SELECT name FROM schema_migrations WHERE version = '087'`).get()).toEqual({
      name: "art_post_cleanup",
    });
    d.close();
  });

  it("keeps a channel once per guild and a message once", () => {
    const d = freshDb();
    migrate087ArtPostCleanup(d);
    const channel = d.prepare(
      `INSERT OR IGNORE INTO art_cleanup_channel (guild_id, channel_id, added_by) VALUES (?, ?, ?)`
    );
    const post = d.prepare(
      `INSERT OR IGNORE INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES (?, ?, ?, ?)`
    );

    expect(channel.run("g1", "c1", "staff").changes).toBe(1);
    expect(channel.run("g1", "c1", "someone else").changes).toBe(0);
    expect(post.run("m1", "c1", "a1", 1).changes).toBe(1);
    expect(post.run("m1", "c1", "a1", 2).changes).toBe(0);
    expect(
      d.prepare(`SELECT added_by, added_at_s > 1700000000 AS dated FROM art_cleanup_channel`).get()
    ).toEqual({ added_by: "staff", dated: 1 });
    d.close();
  });

  it("is safe to run twice and keeps the rows", () => {
    const d = freshDb();
    migrate087ArtPostCleanup(d);
    d.prepare(
      `INSERT INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES ('m1', 'c1', 'a1', 1)`
    ).run();

    expect(() => migrate087ArtPostCleanup(d)).not.toThrow();

    expect(d.prepare(`SELECT COUNT(*) AS n FROM art_cleanup_post`).get()).toEqual({ n: 1 });
    expect(d.prepare(`SELECT COUNT(*) AS n FROM schema_migrations`).get()).toEqual({ n: 1 });
    d.close();
  });

  it("matches the test fixture schema", () => {
    const migrated = freshDb();
    migrate087ArtPostCleanup(migrated);
    const fixture = new Database(":memory:");
    fixture.pragma("foreign_keys = OFF");
    fixture.exec(readFileSync(path.join("tests", "fixtures", "schema.sql"), "utf8"));

    expect(definitions(fixture)).toEqual(definitions(migrated));
    migrated.close();
    fixture.close();
  });
});
