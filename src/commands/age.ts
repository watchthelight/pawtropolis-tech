/**
 * Pawtropolis Tech -- src/commands/age.ts
 * WHAT: /age command: shows a staff member the age a user gave when they applied.
 * WHY: Staff found an age by searching the answers channel for the user's ID.
 * FLOWS:
 *  - /age user:@User -> ephemeral list of the user's age answers, newest application first
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from "discord.js";
import { db } from "../db/db.js";
import { type CommandContext, withSql, withStep } from "../lib/cmdWrap.js";
import { requireStaff } from "../lib/config.js";
import { shortCode } from "../lib/ids.js";
import { logger } from "../lib/logger.js";

const MAX_APPLICATIONS = 5;
const MAX_ANSWER_LENGTH = 100;
const NO_MENTIONS = { parse: [] as [] };

/** Matches the gate's default question, "What is your age?", and a reworded one. */
const AGE_QUESTION = /\bage\b|\bhow old\b/i;

const AGE_ANSWERS_SQL = `
  SELECT a.id, a.status, a.submitted_at, a.created_at, r.question, r.answer, rc.channel_id, rc.message_id
  FROM application a
  JOIN application_response r ON r.app_id = a.id
  LEFT JOIN review_card rc ON rc.app_id = a.id
  WHERE a.guild_id = ? AND a.user_id = ? AND a.status != 'draft'
  ORDER BY COALESCE(a.submitted_at, a.created_at) DESC, r.q_index ASC
`;

interface AnswerRow {
  id: string;
  status: string;
  submitted_at: string | null;
  created_at: string;
  question: string;
  answer: string;
  channel_id: string | null;
  message_id: string | null;
}

export const data = new SlashCommandBuilder()
  .setName("age")
  .setDescription("Show the age a user gave in their application (staff only)")
  .addUserOption((option) =>
    option
      .setName("user")
      .setDescription("A member, or the ID of someone who left")
      .setRequired(true)
  )
  .setDefaultMemberPermissions(null)
  .setDMPermission(false);

// SQLite's datetime('now') is UTC without a zone marker, which Date.parse reads as local time.
function toEpochSeconds(value: string): number | null {
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}

// The answer is free text from the applicant and is shown inside inline code.
function quoteAnswer(answer: string): string {
  const text = answer.replace(/`/g, "'").replace(/\s+/g, " ").trim();
  if (text.length === 0) return "(blank)";
  return text.length > MAX_ANSWER_LENGTH ? `${text.slice(0, MAX_ANSWER_LENGTH - 3)}...` : text;
}

function describe(row: AnswerRow, guildId: string): string {
  const seconds = toEpochSeconds(row.submitted_at ?? row.created_at);
  const when = seconds === null ? "date unknown" : `<t:${seconds}:D> (<t:${seconds}:R>)`;
  const card =
    row.channel_id && row.message_id
      ? `, [review card](https://discord.com/channels/${guildId}/${row.channel_id}/${row.message_id})`
      : "";
  return `- \`${quoteAnswer(row.answer)}\` on ${when}: application #${shortCode(row.id)}, ${row.status}${card}`;
}

export async function execute(ctx: CommandContext<ChatInputCommandInteraction>): Promise<void> {
  const { interaction } = ctx;
  const guildId = interaction.guildId;

  if (!guildId) {
    await interaction.reply({
      content: "This command can only be used in a server.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (
    !requireStaff(interaction, {
      command: "age",
      description: "Shows the age a user gave in their application.",
      requirements: [
        { type: "config", field: "mod_role_ids" },
        { type: "config", field: "reviewer_role_id" },
        { type: "permission", permission: "ManageGuild" },
      ],
    })
  ) {
    return;
  }

  const target = interaction.options.getUser("user", true);

  const answers = await withStep(ctx, "fetch_age_answers", async () => {
    const rows = withSql(
      ctx,
      AGE_ANSWERS_SQL,
      () => db.prepare(AGE_ANSWERS_SQL).all(guildId, target.id) as AnswerRow[]
    );
    const seen = new Set<string>();
    return rows.filter((row) => {
      if (seen.has(row.id) || !AGE_QUESTION.test(row.question)) return false;
      seen.add(row.id);
      return true;
    });
  });

  await withStep(ctx, "reply", async () => {
    const who = `<@${target.id}> (\`${target.id}\`)`;
    const lines =
      answers.length === 0
        ? [
            `No age on file for ${who}: none of their submitted applications here answers the age question.`,
          ]
        : [
            `**Age given by ${who}**`,
            ...answers.slice(0, MAX_APPLICATIONS).map((row) => describe(row, guildId)),
            ...(answers.length > MAX_APPLICATIONS
              ? [`Showing the ${MAX_APPLICATIONS} most recent of ${answers.length} applications.`]
              : []),
            "-# This is what they wrote when they applied. It is not a verified age.",
          ];

    await interaction.reply({
      content: lines.join("\n"),
      flags: MessageFlags.Ephemeral,
      allowedMentions: NO_MENTIONS,
    });
  });

  logger.info(
    {
      evt: "age_lookup",
      guildId,
      staffId: interaction.user.id,
      targetUserId: target.id,
      applications: answers.length,
    },
    "[age] staff looked up the age a user gave when applying"
  );
}
