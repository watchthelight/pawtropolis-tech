/**
 * Pawtropolis Tech -- tests/commands/config/artCleanup.test.ts
 * WHAT: Tests for /config art-cleanup: add-channel, remove-channel and list.
 * WHY: Adding a channel lets the bot delete members' messages there, so the
 *      command must refuse a channel it cannot work in, say what will happen,
 *      and stay inside Discord's size limit for one command.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { ChannelType, PermissionFlagsBits, type Guild, type User } from "discord.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/lib/logger.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../../src/lib/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/config.js")>()),
  requireMinRole: vi.fn(() => true),
}));

import {
  executeArtCleanupAddChannel,
  executeArtCleanupList,
  executeArtCleanupRemoveChannel,
} from "../../../src/commands/config/artCleanup.js";
import { data } from "../../../src/commands/config/data.js";
import { execute } from "../../../src/commands/config/index.js";
import { db } from "../../../src/db/db.js";
import { addCleanupChannel, isCleanupChannel } from "../../../src/features/artPostCleanup.js";
import { requireMinRole } from "../../../src/lib/config.js";
import { createTestCommandContext } from "../../utils/contextFactory.js";
import {
  createMockGuild,
  createMockInteraction,
  createMockUser,
} from "../../utils/discordMocks.js";

const STAFF_ID = "820000000000000001";
const ALL_NEEDED = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.ManageMessages,
];

let counter = 0;
const nextId = () => String(810_000_000_000_000_000n + BigInt(++counter));

interface SetupOptions {
  guildId?: string;
  channelId?: string;
  granted?: bigint[];
  group?: string;
  subcommand?: string;
}

function setup(options: SetupOptions = {}) {
  const guildId = options.guildId ?? nextId();
  const channelId = options.channelId ?? nextId();
  const granted = new Set(options.granted ?? ALL_NEEDED);
  const permissionsIn = vi.fn(() => ({ has: (flag: bigint) => granted.has(flag) }));
  const interaction = createMockInteraction({
    user: createMockUser({ id: STAFF_ID } as Partial<User>),
    guild: createMockGuild({
      id: guildId,
      members: { me: { permissionsIn } },
    } as unknown as Partial<Guild>),
    options: {
      getChannel: { channel: { id: channelId } },
      getSubcommandGroup: options.group ?? "art-cleanup",
      getSubcommand: options.subcommand ?? "list",
    },
  } as unknown as Parameters<typeof createMockInteraction>[0]);
  return {
    guildId,
    channelId,
    interaction,
    permissionsIn,
    ctx: createTestCommandContext(interaction),
  };
}

/** The one answer the handler sent after deferring. */
function answer(interaction: ReturnType<typeof setup>["interaction"]) {
  expect(interaction.deferReply).toHaveBeenCalledTimes(1);
  const calls = vi.mocked(interaction.editReply).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][0] as { content: string; allowedMentions?: unknown };
}

function archivePost(channelId: string, authorId: string): void {
  db.prepare(
    `INSERT INTO messages_archive
       (message_id, guild_id, channel_id, author_id, author_name, attachments_json, created_at_s)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(nextId(), "830000000000000001", channelId, authorId, "someone", '["x"]', 1_780_000_000);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireMinRole).mockReturnValue(true);
});

describe("/config art-cleanup add-channel", () => {
  it("turns the cleanup on and says what will be deleted", async () => {
    const { interaction, ctx, guildId, channelId, permissionsIn } = setup();

    await executeArtCleanupAddChannel(ctx);

    expect(permissionsIn).toHaveBeenCalledWith(channelId);
    expect(isCleanupChannel(guildId, channelId)).toBe(true);
    expect(answer(interaction).content).toBe(
      [
        `Art cleanup is on in <#${channelId}>.`,
        "",
        "When a member posts there, their older posts in that channel are deleted. A post is a message with an image, a file or a link that is not a reply. Replies, plain text and pinned messages stay, and messages sent within 5 minutes of the new one count as part of it.",
        "",
        "No earlier posts are on file for this channel.",
      ].join("\n")
    );
  });

  it("reports the posts it found in the channel", async () => {
    const { interaction, ctx, channelId } = setup();
    const artist = nextId();
    archivePost(channelId, artist);
    archivePost(channelId, artist);
    archivePost(channelId, nextId());

    await executeArtCleanupAddChannel(ctx);

    expect(answer(interaction).content).toContain(
      "Posts already in the channel: **3** from **2** members. A member's old ones go the next time they post."
    );
  });

  it("writes one member in the singular", async () => {
    const { interaction, ctx, channelId } = setup();
    archivePost(channelId, nextId());

    await executeArtCleanupAddChannel(ctx);

    expect(answer(interaction).content).toContain("**1** from **1** member.");
  });

  it("REGRESSION: refuses a channel the bot cannot delete in and names what is missing", async () => {
    const { interaction, ctx, guildId, channelId } = setup({
      granted: [PermissionFlagsBits.ViewChannel],
    });

    await executeArtCleanupAddChannel(ctx);

    expect(isCleanupChannel(guildId, channelId)).toBe(false);
    expect(answer(interaction).content).toBe(
      `I can't clean up <#${channelId}> yet. I am missing these permissions there: Read Message History, Manage Messages. Nothing was changed.`
    );
  });

  it("says so when the channel is already on the list", async () => {
    const { interaction, ctx, guildId, channelId } = setup();
    addCleanupChannel(guildId, channelId, STAFF_ID);

    await executeArtCleanupAddChannel(ctx);

    expect(answer(interaction).content).toBe(`Art cleanup is already on in <#${channelId}>.`);
  });
});

describe("/config art-cleanup remove-channel", () => {
  it("turns the cleanup off", async () => {
    const { interaction, ctx, guildId, channelId } = setup();
    addCleanupChannel(guildId, channelId, STAFF_ID);

    await executeArtCleanupRemoveChannel(ctx);

    expect(isCleanupChannel(guildId, channelId)).toBe(false);
    expect(answer(interaction).content).toBe(
      `Art cleanup is off in <#${channelId}>. Turning it off deleted nothing in the channel.`
    );
  });

  it("says so when the channel was not on the list", async () => {
    const { interaction, ctx, channelId } = setup();

    await executeArtCleanupRemoveChannel(ctx);

    expect(answer(interaction).content).toBe(`Art cleanup was not on in <#${channelId}>.`);
  });
});

describe("/config art-cleanup list", () => {
  it("says how to turn it on when no channel is on the list", async () => {
    const { interaction, ctx } = setup();

    await executeArtCleanupList(ctx);

    expect(answer(interaction).content).toBe(
      "Art cleanup is not on in any channel. `/config art-cleanup add-channel` turns it on."
    );
  });

  it("lists each channel with its post count and pings nobody", async () => {
    const { interaction, ctx, guildId, channelId } = setup();
    archivePost(channelId, nextId());
    addCleanupChannel(guildId, channelId, STAFF_ID);

    await executeArtCleanupList(ctx);

    const reply = answer(interaction);
    expect(reply.content).toMatch(
      new RegExp(
        `^Art cleanup is on in 1 channel:\\n- <#${channelId}>: 1 post on file, added by <@${STAFF_ID}> on <t:\\d+:D>$`
      )
    );
    expect(reply.allowedMentions).toEqual({ parse: [] });
  });
});

describe("/config wiring", () => {
  it("routes the group to its handlers", async () => {
    const { interaction, ctx } = setup({ group: "art-cleanup", subcommand: "list" });

    await execute(ctx);

    expect(requireMinRole).toHaveBeenCalledTimes(1);
    expect(answer(interaction).content).toContain("Art cleanup is not on in any channel.");
  });

  it("does nothing for someone below the required role", async () => {
    vi.mocked(requireMinRole).mockReturnValue(false);
    const { interaction, ctx, guildId, channelId } = setup({
      group: "art-cleanup",
      subcommand: "add-channel",
    });

    await execute(ctx);

    expect(isCleanupChannel(guildId, channelId)).toBe(false);
    expect(interaction.deferReply).not.toHaveBeenCalled();
  });

  it("offers the three subcommands and only text channels to add", () => {
    type Option = { name: string; options?: Option[]; channel_types?: number[] };
    const group = (data.toJSON().options as Option[]).find((o) => o.name === "art-cleanup");

    expect(group?.options?.map((o) => o.name)).toEqual(["add-channel", "remove-channel", "list"]);
    expect(group?.options?.[0]?.options?.[0]?.channel_types).toEqual([
      ChannelType.GuildText,
      ChannelType.GuildAnnouncement,
    ]);
  });

  // Discord rejects a command whose names, descriptions and choice values add up
  // to more than 8000 characters, and the commands are registered in one request.
  it("keeps /config inside the size Discord accepts", () => {
    type Node = {
      name?: string;
      description?: string;
      options?: Node[];
      choices?: { name: string; value: string | number }[];
    };
    const size = (node: Node): number =>
      (node.name?.length ?? 0) +
      (node.description?.length ?? 0) +
      (node.choices ?? []).reduce((n, c) => n + c.name.length + String(c.value).length, 0) +
      (node.options ?? []).reduce((n, o) => n + size(o), 0);

    expect(size(data.toJSON() as Node)).toBeLessThanOrEqual(8000);
  });
});
