// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- src/features/artPostCleanup.ts
 * WHAT: In the channels staff pick with /config art-cleanup, a member keeps only
 *       their newest post. When they post again, their older posts are deleted.
 * WHY: Artists repost their commission sheet, and the same ad fills the channel.
 * RULES:
 *  - A post is a member's message that is not a reply and carries an attachment,
 *    a link or an embed. Replies and plain text stay: about half of what is
 *    written in these channels is talk under somebody's post.
 *  - Messages within POST_WINDOW_S of the new one are part of the same post.
 *  - A pinned message is never deleted.
 * HOW: Posts are kept per channel and author in art_cleanup_post. The posts a
 *      channel already holds are read from messages_archive once, when staff add
 *      it. Each of them is fetched and checked again before it is deleted,
 *      because a row can be months old.
 */

import { MessageType, type Message } from "discord.js";
import { db } from "../db/db.js";
import { logger } from "../lib/logger.js";

export const POST_WINDOW_S = 5 * 60;

const UNKNOWN_MESSAGE = 10008;
const LINK = /https?:\/\//i;

/**
 * The same rule as isArtPost, over the archive. It has no index on channel_id,
 * so this reads the whole table: fine once per channel, never per message.
 */
const SEED_FROM_ARCHIVE_SQL = `
  INSERT OR IGNORE INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s)
  SELECT message_id, channel_id, author_id, created_at_s
  FROM messages_archive
  WHERE channel_id = ?
    AND author_is_bot = 0
    AND is_deleted = 0
    AND reply_to_id IS NULL
    AND (
      attachments_json IS NOT NULL
      OR embeds_json IS NOT NULL
      OR content LIKE '%http://%'
      OR content LIKE '%https://%'
    )
`;

export interface CleanupChannel {
  channel_id: string;
  added_by: string;
  added_at_s: number;
  posts: number;
}

interface PostCounts {
  posts: number;
  members: number;
}

// The check runs for every guild message, so the channel list is held in memory.
// This process is the only writer and drops a guild's entry on each change.
const channelsByGuild = new Map<string, Set<string>>();

export function isCleanupChannel(guildId: string, channelId: string): boolean {
  let channels = channelsByGuild.get(guildId);
  if (!channels) {
    const rows = db
      .prepare<[string], { channel_id: string }>(
        `SELECT channel_id FROM art_cleanup_channel WHERE guild_id = ?`
      )
      .all(guildId);
    channels = new Set(rows.map((row) => row.channel_id));
    channelsByGuild.set(guildId, channels);
  }
  return channels.has(channelId);
}

export function listCleanupChannels(guildId: string): CleanupChannel[] {
  return db
    .prepare<[string], CleanupChannel>(
      `SELECT c.channel_id, c.added_by, c.added_at_s,
              (SELECT COUNT(*) FROM art_cleanup_post p WHERE p.channel_id = c.channel_id) AS posts
       FROM art_cleanup_channel c
       WHERE c.guild_id = ?
       ORDER BY c.added_at_s, c.channel_id`
    )
    .all(guildId);
}

/** Turns the cleanup on in a channel and takes over the posts it already holds. */
export function addCleanupChannel(
  guildId: string,
  channelId: string,
  addedBy: string
): PostCounts & { added: boolean } {
  const added = db.transaction(() => {
    const inserted = db
      .prepare(
        `INSERT OR IGNORE INTO art_cleanup_channel (guild_id, channel_id, added_by) VALUES (?, ?, ?)`
      )
      .run(guildId, channelId, addedBy);
    if (inserted.changes === 0) return false;
    db.prepare(SEED_FROM_ARCHIVE_SQL).run(channelId);
    return true;
  })();
  channelsByGuild.delete(guildId);

  const counts = db
    .prepare<[string], PostCounts>(
      `SELECT COUNT(*) AS posts, COUNT(DISTINCT author_id) AS members FROM art_cleanup_post WHERE channel_id = ?`
    )
    .get(channelId);
  return { added, posts: counts?.posts ?? 0, members: counts?.members ?? 0 };
}

/** Turns the cleanup off in a channel. No message is touched. */
export function removeCleanupChannel(guildId: string, channelId: string): boolean {
  const removed = db.transaction(() => {
    const result = db
      .prepare(`DELETE FROM art_cleanup_channel WHERE guild_id = ? AND channel_id = ?`)
      .run(guildId, channelId);
    if (result.changes === 0) return false;
    db.prepare(`DELETE FROM art_cleanup_post WHERE channel_id = ?`).run(channelId);
    return true;
  })();
  channelsByGuild.delete(guildId);
  return removed;
}

export function isArtPost(message: Message): boolean {
  // A reply has a message type of its own, so Default leaves replies out.
  if (message.author.bot || message.type !== MessageType.Default) return false;
  return message.attachments.size > 0 || message.embeds.length > 0 || LINK.test(message.content);
}

/**
 * Records a new post and deletes the same member's older posts in that channel.
 * Resolves to the number of messages deleted.
 */
export async function cleanupOldArtPosts(message: Message): Promise<number> {
  if (!message.guildId || !isCleanupChannel(message.guildId, message.channelId)) return 0;
  if (!isArtPost(message)) return 0;

  const createdAtS = Math.floor(message.createdTimestamp / 1000);
  const older = db
    .prepare<[string, string, number], { message_id: string }>(
      `SELECT message_id FROM art_cleanup_post
       WHERE channel_id = ? AND author_id = ? AND created_at_s < ?
       ORDER BY created_at_s`
    )
    .all(message.channelId, message.author.id, createdAtS - POST_WINDOW_S);
  db.prepare(
    `INSERT OR IGNORE INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES (?, ?, ?, ?)`
  ).run(message.id, message.channelId, message.author.id, createdAtS);
  if (older.length === 0) return 0;

  const forget = db.prepare(`DELETE FROM art_cleanup_post WHERE message_id = ?`);
  let deleted = 0;
  for (const { message_id: oldId } of older) {
    try {
      const old = await message.channel.messages.fetch({ message: oldId, force: true });
      if (!old.pinned && isArtPost(old)) {
        await old.delete();
        deleted += 1;
      }
      forget.run(oldId);
    } catch (err) {
      if ((err as { code?: unknown }).code === UNKNOWN_MESSAGE) {
        forget.run(oldId);
        continue;
      }
      // Most likely a missing permission, which would fail for the rest as well.
      // What is left stays on file and is tried again on the member's next post.
      logger.warn(
        {
          err,
          evt: "art_post_cleanup_failed",
          guildId: message.guildId,
          channelId: message.channelId,
        },
        "[artPostCleanup] could not remove an older post"
      );
      break;
    }
  }

  logger.info(
    {
      evt: "art_post_cleanup",
      guildId: message.guildId,
      channelId: message.channelId,
      authorId: message.author.id,
      found: older.length,
      deleted,
    },
    "[artPostCleanup] older posts handled"
  );
  return deleted;
}
