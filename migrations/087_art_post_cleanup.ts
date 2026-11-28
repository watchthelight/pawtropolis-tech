/**
 * Pawtropolis Tech -- migrations/087_art_post_cleanup.ts
 * WHAT: Storage for the art channel cleanup: the channels staff turned it on in
 *       and the posts the bot knows of in those channels.
 * WHY: In a cleanup channel a member keeps only their newest post. The bot has
 *      to find a member's earlier posts without reading the channel back on
 *      every message, so it keeps their message ids.
 *
 * TABLES:
 *  - art_cleanup_channel   one row per channel the cleanup is on in
 *  - art_cleanup_post      one row per post in such a channel: message, channel, author, time. No text.
 *
 * SAFETY: Idempotent (CREATE TABLE IF NOT EXISTS), additive only, no data loss.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import type { Database } from "better-sqlite3";
import { logger } from "../src/lib/logger.js";
import { recordMigration } from "./lib/helpers.js";

export function migrate087ArtPostCleanup(db: Database): void {
  logger.info("[migration 087] Starting: art channel cleanup tables");

  db.exec(`
    CREATE TABLE IF NOT EXISTS art_cleanup_channel (
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      added_by TEXT NOT NULL,
      added_at_s INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (guild_id, channel_id)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS art_cleanup_post (
      message_id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      created_at_s INTEGER NOT NULL
    )
  `);

  // Every new post looks up the same member's earlier ones in that channel.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_art_cleanup_post_author
    ON art_cleanup_post(channel_id, author_id)
  `);

  recordMigration(db, "087", "art_post_cleanup");
  logger.info("[migration 087] Complete: art channel cleanup tables");
}

/** Post-condition: the runner rolls the migration back when this returns false. */
export function verify087ArtPostCleanup(db: Database): boolean {
  for (const table of ["art_cleanup_channel", "art_cleanup_post"]) {
    const row = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
      .get(table);
    if (!row) return false;
  }
  return true;
}
