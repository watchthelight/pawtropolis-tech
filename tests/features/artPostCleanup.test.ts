/**
 * Pawtropolis Tech -- tests/features/artPostCleanup.test.ts
 * WHAT: Tests for the art channel cleanup: which messages count as a post, which
 *       older ones are deleted when a member posts again, and the channel list.
 * WHY: The feature deletes members' messages. It has to delete the right ones
 *      and nothing else: no reply, no pinned message, nothing in a channel staff
 *      did not pick, nothing of another member.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { MessageType, type Message } from "discord.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/logger.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { db } from "../../src/db/db.js";
import {
  POST_WINDOW_S,
  addCleanupChannel,
  cleanupOldArtPosts,
  isArtPost,
  isCleanupChannel,
  listCleanupChannels,
  removeCleanupChannel,
} from "../../src/features/artPostCleanup.js";
import { logger } from "../../src/lib/logger.js";

const STAFF_ID = "720000000000000001";
const T0 = 1_780_000_000;
const DAY = 86_400;

// Every test gets ids of its own, so no test sees another one's rows or the
// channel list a test before it left in memory.
let counter = 0;
const nextId = () => String(710_000_000_000_000_000n + BigInt(++counter));

interface FakeChannel {
  id: string;
  guildId: string;
  store: Map<string, FakeMessage>;
  messages: { fetch: ReturnType<typeof vi.fn> };
}

type FakeMessage = Message & { delete: ReturnType<typeof vi.fn> };

/** A channel that holds its messages by id, the way Discord answers a fetch. */
function makeChannel(guildId: string = nextId()): FakeChannel {
  const store = new Map<string, FakeMessage>();
  return {
    id: nextId(),
    guildId,
    store,
    messages: {
      fetch: vi.fn(async ({ message }: { message: string }) => {
        const found = store.get(message);
        if (!found) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
        return found;
      }),
    },
  };
}

/** A member's message with one image, sent in the channel at the given second. */
function post(
  channel: FakeChannel,
  authorId: string,
  atS: number,
  over: Record<string, unknown> = {}
): FakeMessage {
  const id = (over.id as string | undefined) ?? nextId();
  const message = {
    id,
    guildId: channel.guildId,
    channelId: channel.id,
    channel,
    author: { id: authorId, bot: false },
    type: MessageType.Default,
    content: "",
    attachments: { size: 1 },
    embeds: [],
    pinned: false,
    createdTimestamp: atS * 1000,
    delete: vi.fn(async () => {
      channel.store.delete(id);
    }),
    ...over,
  } as unknown as FakeMessage;
  channel.store.set(id, message);
  return message;
}

const cleanupChannel = () => {
  const channel = makeChannel();
  addCleanupChannel(channel.guildId, channel.id, STAFF_ID);
  return channel;
};

const tracked = (channelId: string) =>
  (
    db
      .prepare(
        `SELECT message_id FROM art_cleanup_post WHERE channel_id = ? ORDER BY created_at_s, message_id`
      )
      .all(channelId) as { message_id: string }[]
  ).map((row) => row.message_id);

interface ArchiveRow {
  channelId: string;
  authorId: string;
  atS: number;
  bot?: boolean;
  deleted?: boolean;
  content?: string;
  attachments?: string | null;
  embeds?: string | null;
  replyTo?: string | null;
}

function archive(row: ArchiveRow): string {
  const id = nextId();
  db.prepare(
    `INSERT INTO messages_archive
       (message_id, guild_id, channel_id, author_id, author_name, author_is_bot, content,
        attachments_json, embeds_json, reply_to_id, is_deleted, created_at_s)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    "730000000000000001",
    row.channelId,
    row.authorId,
    "someone",
    row.bot ? 1 : 0,
    row.content ?? "",
    row.attachments ?? null,
    row.embeds ?? null,
    row.replyTo ?? null,
    row.deleted ? 1 : 0,
    row.atS
  );
  return id;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("isArtPost", () => {
  const channel = makeChannel();
  const author = nextId();

  it("counts a message with an attachment, a link or an embed", () => {
    expect(isArtPost(post(channel, author, T0))).toBe(true);
    expect(
      isArtPost(
        post(channel, author, T0, {
          attachments: { size: 0 },
          content: "Commissions open: https://example.com/sheet",
        })
      )
    ).toBe(true);
    expect(isArtPost(post(channel, author, T0, { attachments: { size: 0 }, embeds: [{}] }))).toBe(
      true
    );
  });

  it("does not count plain text, a reply, a bot or a system message", () => {
    expect(
      isArtPost(post(channel, author, T0, { attachments: { size: 0 }, content: "still open!" }))
    ).toBe(false);
    expect(isArtPost(post(channel, author, T0, { type: MessageType.Reply }))).toBe(false);
    expect(isArtPost(post(channel, author, T0, { author: { id: author, bot: true } }))).toBe(false);
    expect(isArtPost(post(channel, author, T0, { type: MessageType.ChannelPinnedMessage }))).toBe(
      false
    );
  });
});

describe("cleanupOldArtPosts", () => {
  it("REGRESSION: deletes a member's older post when they post again in a cleanup channel", async () => {
    const channel = cleanupChannel();
    const author = nextId();

    const first = post(channel, author, T0);
    expect(await cleanupOldArtPosts(first)).toBe(0);
    expect(tracked(channel.id)).toEqual([first.id]);

    const second = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(second)).toBe(1);

    expect(first.delete).toHaveBeenCalledTimes(1);
    expect(second.delete).not.toHaveBeenCalled();
    expect([...channel.store.keys()]).toEqual([second.id]);
    expect(tracked(channel.id)).toEqual([second.id]);
  });

  it("deletes every older post of the member, not only the last one", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const old = [0, 1, 2].map((i) => post(channel, author, T0 + i * DAY));
    const ids = old.map((m) => m.id);
    db.prepare(
      `INSERT INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)`
    ).run(...old.flatMap((m, i) => [m.id, channel.id, author, T0 + i * DAY]));

    const fresh = post(channel, author, T0 + 9 * DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(3);

    for (const m of old) expect(m.delete).toHaveBeenCalledTimes(1);
    expect(tracked(channel.id)).toEqual([fresh.id]);
    expect(channel.messages.fetch.mock.calls.map(([arg]) => arg)).toEqual(
      ids.map((id) => ({ message: id, force: true }))
    );
  });

  it("does nothing in a channel staff did not add", async () => {
    const channel = makeChannel();
    const author = nextId();

    const first = post(channel, author, T0);
    const second = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(first)).toBe(0);
    expect(await cleanupOldArtPosts(second)).toBe(0);

    expect(first.delete).not.toHaveBeenCalled();
    expect(channel.messages.fetch).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([]);
  });

  it("REGRESSION: a reply, plain text or a bot message never removes the member's post", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const ad = post(channel, author, T0);
    await cleanupOldArtPosts(ad);

    const others = [
      post(channel, author, T0 + DAY, { type: MessageType.Reply }),
      post(channel, author, T0 + 2 * DAY, { attachments: { size: 0 }, content: "bump" }),
      post(channel, author, T0 + 3 * DAY, { author: { id: author, bot: true } }),
    ];
    for (const message of others) expect(await cleanupOldArtPosts(message)).toBe(0);

    expect(ad.delete).not.toHaveBeenCalled();
    expect(channel.messages.fetch).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([ad.id]);
  });

  it("treats messages inside the window as one post and deletes them together later", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const partOne = post(channel, author, T0);
    const partTwo = post(channel, author, T0 + POST_WINDOW_S);
    await cleanupOldArtPosts(partOne);
    expect(await cleanupOldArtPosts(partTwo)).toBe(0);
    expect(partOne.delete).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([partOne.id, partTwo.id]);

    const later = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(later)).toBe(2);
    expect(partOne.delete).toHaveBeenCalledTimes(1);
    expect(partTwo.delete).toHaveBeenCalledTimes(1);
    expect(tracked(channel.id)).toEqual([later.id]);
  });

  it("deletes the older message once the window has passed", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const old = post(channel, author, T0);
    await cleanupOldArtPosts(old);

    const fresh = post(channel, author, T0 + POST_WINDOW_S + 1);
    expect(await cleanupOldArtPosts(fresh)).toBe(1);
    expect(old.delete).toHaveBeenCalledTimes(1);
    expect(tracked(channel.id)).toEqual([fresh.id]);
  });

  it("never deletes a pinned post and stops keeping track of it", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const pinned = post(channel, author, T0, { pinned: true });
    await cleanupOldArtPosts(pinned);

    const fresh = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(0);

    expect(pinned.delete).not.toHaveBeenCalled();
    expect(channel.store.has(pinned.id)).toBe(true);
    expect(tracked(channel.id)).toEqual([fresh.id]);
  });

  it("keeps a message on file that turns out not to be a post", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    // On file as a post, but the message itself is a reply.
    const reply = post(channel, author, T0, { type: MessageType.Reply });
    db.prepare(
      `INSERT INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES (?, ?, ?, ?)`
    ).run(reply.id, channel.id, author, T0);

    const fresh = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(0);

    expect(reply.delete).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([fresh.id]);
  });

  it("forgets a post that is already gone, without a warning", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const gone = post(channel, author, T0);
    await cleanupOldArtPosts(gone);
    channel.store.delete(gone.id);

    const fresh = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(0);

    expect(tracked(channel.id)).toEqual([fresh.id]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("stops at a failed delete and keeps the rest on file for the next post", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const denied = Object.assign(new Error("Missing Permissions"), { code: 50013 });
    const one = post(channel, author, T0, { delete: vi.fn().mockRejectedValue(denied) });
    const two = post(channel, author, T0 + DAY);
    await cleanupOldArtPosts(one);
    db.prepare(
      `INSERT INTO art_cleanup_post (message_id, channel_id, author_id, created_at_s) VALUES (?, ?, ?, ?)`
    ).run(two.id, channel.id, author, T0 + DAY);

    const fresh = post(channel, author, T0 + 3 * DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(0);

    expect(channel.messages.fetch).toHaveBeenCalledTimes(1);
    expect(two.delete).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([one.id, two.id, fresh.id]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        evt: "art_post_cleanup_failed",
        channelId: channel.id,
        err: denied,
      }),
      expect.any(String)
    );
  });

  it("leaves other members and other channels alone", async () => {
    const channel = cleanupChannel();
    const elsewhere = makeChannel(channel.guildId);
    addCleanupChannel(elsewhere.guildId, elsewhere.id, STAFF_ID);
    const author = nextId();
    const neighbor = nextId();

    const mine = post(channel, author, T0);
    const theirs = post(channel, neighbor, T0);
    const mineElsewhere = post(elsewhere, author, T0);
    for (const message of [mine, theirs, mineElsewhere]) await cleanupOldArtPosts(message);

    const fresh = post(channel, author, T0 + DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(1);

    expect(mine.delete).toHaveBeenCalledTimes(1);
    expect(theirs.delete).not.toHaveBeenCalled();
    expect(mineElsewhere.delete).not.toHaveBeenCalled();
    expect(tracked(channel.id)).toEqual([theirs.id, fresh.id]);
    expect(tracked(elsewhere.id)).toEqual([mineElsewhere.id]);
  });

  it("logs what it did with ids and counts only", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    await cleanupOldArtPosts(
      post(channel, author, T0, { content: "my old ad https://example.com" })
    );
    await cleanupOldArtPosts(post(channel, author, T0 + DAY, { content: "my new ad" }));

    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logger.info).mock.calls[0][0]).toEqual({
      evt: "art_post_cleanup",
      guildId: channel.guildId,
      channelId: channel.id,
      authorId: author,
      found: 1,
      deleted: 1,
    });
  });
});

describe("the channel list", () => {
  it("follows add and remove without a restart", () => {
    const channel = makeChannel();
    expect(isCleanupChannel(channel.guildId, channel.id)).toBe(false);

    expect(addCleanupChannel(channel.guildId, channel.id, STAFF_ID)).toEqual({
      added: true,
      posts: 0,
      members: 0,
    });
    expect(isCleanupChannel(channel.guildId, channel.id)).toBe(true);
    expect(isCleanupChannel(nextId(), channel.id)).toBe(false);

    expect(removeCleanupChannel(channel.guildId, channel.id)).toBe(true);
    expect(isCleanupChannel(channel.guildId, channel.id)).toBe(false);
    expect(removeCleanupChannel(channel.guildId, channel.id)).toBe(false);
  });

  it("REGRESSION: takes over the posts the archive holds, so the first new post clears the old ones", async () => {
    const channel = makeChannel();
    const artist = nextId();
    const other = nextId();
    const at = { channelId: channel.id, authorId: artist, atS: T0 };

    const image = archive({ ...at, attachments: '["https://cdn.example/a.png"]' });
    const link = archive({ ...at, atS: T0 + 10, content: "sheet: https://example.com/prices" });
    const embed = archive({ ...at, authorId: other, embeds: '[{"type":"image"}]' });
    archive({ ...at, attachments: '["https://cdn.example/b.png"]', replyTo: image });
    archive({ ...at, content: "thank you!" });
    archive({ ...at, attachments: '["https://cdn.example/c.png"]', bot: true });
    archive({ ...at, attachments: '["https://cdn.example/d.png"]', deleted: true });
    archive({ ...at, channelId: nextId(), attachments: '["https://cdn.example/e.png"]' });

    expect(addCleanupChannel(channel.guildId, channel.id, STAFF_ID)).toEqual({
      added: true,
      posts: 3,
      members: 2,
    });
    expect(tracked(channel.id).sort()).toEqual([image, link, embed].sort());

    const oldImage = post(channel, artist, T0, { id: image });
    const oldLink = post(channel, artist, T0 + 10, { id: link });
    const fresh = post(channel, artist, T0 + DAY);
    expect(await cleanupOldArtPosts(fresh)).toBe(2);

    expect(oldImage.delete).toHaveBeenCalledTimes(1);
    expect(oldLink.delete).toHaveBeenCalledTimes(1);
    expect(tracked(channel.id).sort()).toEqual([embed, fresh.id].sort());
  });

  it("changes nothing when the channel is already on the list", () => {
    const channel = makeChannel();
    const artist = nextId();
    archive({ channelId: channel.id, authorId: artist, atS: T0, attachments: '["x"]' });
    addCleanupChannel(channel.guildId, channel.id, STAFF_ID);
    archive({ channelId: channel.id, authorId: artist, atS: T0 + 1, attachments: '["y"]' });

    expect(addCleanupChannel(channel.guildId, channel.id, nextId())).toEqual({
      added: false,
      posts: 1,
      members: 1,
    });
    expect(listCleanupChannels(channel.guildId)).toEqual([
      expect.objectContaining({ channel_id: channel.id, added_by: STAFF_ID, posts: 1 }),
    ]);
  });

  it("forgets a channel's posts when it is removed and touches no message", async () => {
    const channel = cleanupChannel();
    const author = nextId();
    const ad = post(channel, author, T0);
    await cleanupOldArtPosts(ad);

    expect(removeCleanupChannel(channel.guildId, channel.id)).toBe(true);

    expect(tracked(channel.id)).toEqual([]);
    expect(ad.delete).not.toHaveBeenCalled();
    expect(await cleanupOldArtPosts(post(channel, author, T0 + DAY))).toBe(0);
    expect(ad.delete).not.toHaveBeenCalled();
  });

  it("lists the channels of one guild with their post counts", async () => {
    const first = cleanupChannel();
    const second = makeChannel(first.guildId);
    addCleanupChannel(second.guildId, second.id, STAFF_ID);
    cleanupChannel();
    await cleanupOldArtPosts(post(second, nextId(), T0));
    await cleanupOldArtPosts(post(second, nextId(), T0));

    const rows = listCleanupChannels(first.guildId);

    expect(rows.map((row) => [row.channel_id, row.posts]).sort()).toEqual(
      [
        [first.id, 0],
        [second.id, 2],
      ].sort()
    );
    for (const row of rows) {
      expect(row.added_by).toBe(STAFF_ID);
      expect(row.added_at_s).toBeGreaterThan(1_700_000_000);
    }
  });
});
