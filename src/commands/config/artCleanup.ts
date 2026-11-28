/**
 * Pawtropolis Tech -- src/commands/config/artCleanup.ts
 * WHAT: Handlers for /config art-cleanup: add a channel, remove one, list them.
 * WHY: Staff choose the art channels in which a member keeps only their newest
 *      post. The cleanup itself is in src/features/artPostCleanup.ts.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { PermissionFlagsBits } from "discord.js";
import {
  type ChatInputCommandInteraction,
  type CommandContext,
  replyOrEdit,
  ensureDeferred,
  withStep,
  withSql,
  logger,
} from "./shared.js";
import {
  addCleanupChannel,
  listCleanupChannels,
  removeCleanupChannel,
  POST_WINDOW_S,
} from "../../features/artPostCleanup.js";

const NO_MENTIONS = { parse: [] as [] };

const NEEDED_PERMISSIONS = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.ReadMessageHistory, "Read Message History"],
  [PermissionFlagsBits.ManageMessages, "Manage Messages"],
] as const;

export async function executeArtCleanupAddChannel(
  ctx: CommandContext<ChatInputCommandInteraction>
) {
  const { interaction } = ctx;

  await withStep(ctx, "defer", async () => {
    await ensureDeferred(interaction);
  });

  const channel = interaction.options.getChannel("channel", true);

  const mine = interaction.guild!.members.me?.permissionsIn(channel.id);
  const missing = NEEDED_PERMISSIONS.filter(([flag]) => !mine?.has(flag)).map(([, name]) => name);
  if (missing.length > 0) {
    await replyOrEdit(interaction, {
      content: `I can't clean up <#${channel.id}> yet. I am missing these permissions there: ${missing.join(", ")}. Nothing was changed.`,
    });
    return;
  }

  const result = await withStep(ctx, "add_channel", async () =>
    withSql(ctx, "INSERT art_cleanup_channel, seed art_cleanup_post from messages_archive", () =>
      addCleanupChannel(interaction.guildId!, channel.id, interaction.user.id)
    )
  );

  if (!result.added) {
    await replyOrEdit(interaction, { content: `Art cleanup is already on in <#${channel.id}>.` });
    return;
  }

  logger.info(
    {
      evt: "art_cleanup_channel_added",
      guildId: interaction.guildId,
      channelId: channel.id,
      staffId: interaction.user.id,
      posts: result.posts,
      members: result.members,
    },
    "[config] art cleanup channel added"
  );

  const onFile =
    result.posts > 0
      ? `Posts already in the channel: **${result.posts}** from **${result.members}** ${result.members === 1 ? "member" : "members"}. A member's old ones go the next time they post.`
      : "No earlier posts are on file for this channel.";

  await withStep(ctx, "reply", async () => {
    await replyOrEdit(interaction, {
      content: [
        `Art cleanup is on in <#${channel.id}>.`,
        "",
        `When a member posts there, their older posts in that channel are deleted. A post is a message with an image, a file or a link that is not a reply. Replies, plain text and pinned messages stay, and messages sent within ${POST_WINDOW_S / 60} minutes of the new one count as part of it.`,
        "",
        onFile,
      ].join("\n"),
    });
  });
}

export async function executeArtCleanupRemoveChannel(
  ctx: CommandContext<ChatInputCommandInteraction>
) {
  const { interaction } = ctx;

  await withStep(ctx, "defer", async () => {
    await ensureDeferred(interaction);
  });

  const channel = interaction.options.getChannel("channel", true);

  const removed = await withStep(ctx, "remove_channel", async () =>
    withSql(ctx, "DELETE art_cleanup_channel, art_cleanup_post", () =>
      removeCleanupChannel(interaction.guildId!, channel.id)
    )
  );

  if (!removed) {
    await replyOrEdit(interaction, { content: `Art cleanup was not on in <#${channel.id}>.` });
    return;
  }

  logger.info(
    {
      evt: "art_cleanup_channel_removed",
      guildId: interaction.guildId,
      channelId: channel.id,
      staffId: interaction.user.id,
    },
    "[config] art cleanup channel removed"
  );

  await withStep(ctx, "reply", async () => {
    await replyOrEdit(interaction, {
      content: `Art cleanup is off in <#${channel.id}>. Turning it off deleted nothing in the channel.`,
    });
  });
}

export async function executeArtCleanupList(ctx: CommandContext<ChatInputCommandInteraction>) {
  const { interaction } = ctx;

  await withStep(ctx, "defer", async () => {
    await ensureDeferred(interaction);
  });

  const channels = await withStep(ctx, "list_channels", async () =>
    withSql(ctx, "SELECT art_cleanup_channel", () => listCleanupChannels(interaction.guildId!))
  );

  const content =
    channels.length === 0
      ? "Art cleanup is not on in any channel. `/config art-cleanup add-channel` turns it on."
      : [
          `Art cleanup is on in ${channels.length} ${channels.length === 1 ? "channel" : "channels"}:`,
          ...channels.map(
            (row) =>
              `- <#${row.channel_id}>: ${row.posts} ${row.posts === 1 ? "post" : "posts"} on file, added by <@${row.added_by}> on <t:${row.added_at_s}:D>`
          ),
        ].join("\n");

  await withStep(ctx, "reply", async () => {
    await replyOrEdit(interaction, { content, allowedMentions: NO_MENTIONS });
  });
}
