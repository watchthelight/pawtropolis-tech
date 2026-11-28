/**
 * Pawtropolis Tech -- tests/commands/age.test.ts
 * WHAT: Tests for /age, the staff lookup of the age a user gave when applying.
 * WHY: The answer is personal data: only staff may ask, only the caller may see it,
 *      and it has to be the right answer of the right user.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { MessageFlags, type Guild, type User } from "discord.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/logger.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../src/lib/config.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/config.js")>()),
  requireStaff: vi.fn(() => true),
}));

import { data, execute } from "../../src/commands/age.js";
import { db } from "../../src/db/db.js";
import { requireStaff } from "../../src/lib/config.js";
import { shortCode } from "../../src/lib/ids.js";
import { logger } from "../../src/lib/logger.js";
import { createTestCommandContext } from "../utils/contextFactory.js";
import { createMockGuild, createMockInteraction, createMockUser } from "../utils/discordMocks.js";

const GUILD_ID = "310000000000000001";
const OTHER_GUILD_ID = "310000000000000002";
const STAFF_ID = "410000000000000008";
const TARGET_ID = "410000000000000001";
const OTHER_USER_ID = "410000000000000002";
const REVIEW_CHANNEL_ID = "510000000000000001";

const DEFAULT_ANSWERS: Array<[string, string]> = [
  ["What is your age?", "19"],
  ["How did you find this server?", "a friend told me"],
  ["What is the password stated in our rules?", "secret-password"],
];

interface SeedApplication {
  id: string;
  guildId?: string;
  userId?: string;
  status?: string;
  submittedAt?: string | null;
  answers?: Array<[string, string]>;
  cardMessageId?: string;
}

function seed(app: SeedApplication): void {
  db.prepare(
    `INSERT INTO application (id, guild_id, user_id, status, submitted_at) VALUES (?, ?, ?, ?, ?)`
  ).run(
    app.id,
    app.guildId ?? GUILD_ID,
    app.userId ?? TARGET_ID,
    app.status ?? "approved",
    app.submittedAt === undefined ? "2026-03-05 14:30:00" : app.submittedAt
  );
  (app.answers ?? DEFAULT_ANSWERS).forEach(([question, answer], index) => {
    db.prepare(
      `INSERT INTO application_response (app_id, q_index, question, answer) VALUES (?, ?, ?, ?)`
    ).run(app.id, index, question, answer);
  });
  if (app.cardMessageId) {
    db.prepare(`INSERT INTO review_card (app_id, channel_id, message_id) VALUES (?, ?, ?)`).run(
      app.id,
      REVIEW_CHANNEL_ID,
      app.cardMessageId
    );
  }
}

function setup(targetId: string | null = TARGET_ID, guild: "none" | undefined = undefined) {
  const interaction = createMockInteraction({
    user: createMockUser({ id: STAFF_ID } as Partial<User>),
    guild: guild === "none" ? null : createMockGuild({ id: GUILD_ID } as Partial<Guild>),
    options: {
      getUser: { user: targetId ? createMockUser({ id: targetId } as Partial<User>) : null },
    },
  } as unknown as Parameters<typeof createMockInteraction>[0]);
  return { interaction, ctx: createTestCommandContext(interaction) };
}

/** The one reply the handler sent. Fails the test when there is not exactly one. */
function onlyReply(interaction: ReturnType<typeof setup>["interaction"]) {
  const calls = vi.mocked(interaction.reply).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][0] as { content: string; flags: number; allowedMentions: unknown };
}

beforeAll(() => {
  for (const guildId of [GUILD_ID, OTHER_GUILD_ID]) {
    db.prepare(`INSERT OR IGNORE INTO guild_config (guild_id) VALUES (?)`).run(guildId);
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockReturnValue(true);
});

afterEach(() => {
  db.prepare(`DELETE FROM application WHERE guild_id IN (?, ?)`).run(GUILD_ID, OTHER_GUILD_ID);
});

afterAll(() => {
  db.prepare(`DELETE FROM guild_config WHERE guild_id IN (?, ?)`).run(GUILD_ID, OTHER_GUILD_ID);
});

describe("/age command", () => {
  describe("data", () => {
    it("is named age, takes one required user and is guild-only", () => {
      const json = data.toJSON();
      expect(json.name).toBe("age");
      expect(json.options).toHaveLength(1);
      expect(json.options?.[0]).toMatchObject({ name: "user", required: true });
      expect(json.dm_permission).toBe(false);
    });
  });

  describe("who may ask", () => {
    it("refuses outside a server before anything else", async () => {
      const { interaction, ctx } = setup(TARGET_ID, "none");

      await execute(ctx);

      expect(onlyReply(interaction)).toEqual({
        content: "This command can only be used in a server.",
        flags: MessageFlags.Ephemeral,
      });
      expect(requireStaff).not.toHaveBeenCalled();
    });

    it("REGRESSION: a caller who is not staff gets no answer", async () => {
      seed({ id: "age-app-denied" });
      vi.mocked(requireStaff).mockReturnValue(false);
      const { interaction, ctx } = setup();

      await execute(ctx);

      expect(requireStaff).toHaveBeenCalledWith(
        interaction,
        expect.objectContaining({ command: "age" })
      );
      expect(interaction.options.getUser).not.toHaveBeenCalled();
      expect(interaction.reply).not.toHaveBeenCalled();
      expect(interaction.followUp).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalled();
    });
  });

  describe("the answer", () => {
    it("REGRESSION: shows the age answer to the caller only, and no other answer", async () => {
      seed({ id: "age-app-one", cardMessageId: "610000000000000001" });
      const { interaction, ctx } = setup();

      await execute(ctx);

      const reply = onlyReply(interaction);
      expect(reply.flags).toBe(MessageFlags.Ephemeral);
      expect(reply.allowedMentions).toEqual({ parse: [] });

      const seconds = Date.UTC(2026, 2, 5, 14, 30, 0) / 1000;
      expect(reply.content.split("\n")).toEqual([
        `**Age given by <@${TARGET_ID}> (\`${TARGET_ID}\`)**`,
        `- \`19\` on <t:${seconds}:D> (<t:${seconds}:R>): application #${shortCode("age-app-one")}, approved, ` +
          `[review card](https://discord.com/channels/${GUILD_ID}/${REVIEW_CHANNEL_ID}/610000000000000001)`,
        "-# This is what they wrote when they applied. It is not a verified age.",
      ]);
      expect(reply.content).not.toContain("secret-password");
      expect(reply.content).not.toContain("a friend told me");
    });

    it("lists the newest application first and stops at five", async () => {
      for (let month = 1; month <= 7; month += 1) {
        seed({
          id: `age-app-month-${month}`,
          status: "rejected",
          submittedAt: `2026-0${month}-10 12:00:00`,
          answers: [["What is your age?", String(10 + month)]],
        });
      }
      const { interaction, ctx } = setup();

      await execute(ctx);

      const lines = onlyReply(interaction).content.split("\n");
      expect(lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(3, 5))).toEqual(
        ["17", "16", "15", "14", "13"]
      );
      expect(lines).toContain("Showing the 5 most recent of 7 applications.");
    });

    it("leaves out drafts, other users and other servers", async () => {
      seed({ id: "age-app-mine", answers: [["What is your age?", "21"]] });
      seed({ id: "age-app-draft", status: "draft", answers: [["What is your age?", "31"]] });
      seed({
        id: "age-app-other-user",
        userId: OTHER_USER_ID,
        answers: [["What is your age?", "41"]],
      });
      seed({
        id: "age-app-other-guild",
        guildId: OTHER_GUILD_ID,
        answers: [["What is your age?", "51"]],
      });
      const { interaction, ctx } = setup();

      await execute(ctx);

      const content = onlyReply(interaction).content;
      expect(content).toContain("`21`");
      for (const other of ["`31`", "`41`", "`51`"]) expect(content).not.toContain(other);
    });

    it("reads a reworded age question and not one that only contains the letters", async () => {
      seed({
        id: "age-app-reworded",
        status: "rejected",
        submittedAt: "2026-02-01 08:00:00",
        answers: [
          ["What language do you speak?", "english"],
          ["Leave a message for staff", "hello"],
          ["How old are you?", "twenty"],
        ],
      });
      const { interaction, ctx } = setup();

      await execute(ctx);

      const content = onlyReply(interaction).content;
      expect(content).toContain("`twenty`");
      expect(content).not.toContain("english");
      expect(content).not.toContain("hello");
    });

    it("shows free text as inline code, on one line, cut at 100 characters", async () => {
      seed({
        id: "age-app-long",
        answers: [["What is your age?", `I am \`19\`\n@everyone ${"x".repeat(200)}`]],
      });
      const { interaction, ctx } = setup();

      await execute(ctx);

      const line = onlyReply(interaction)
        .content.split("\n")
        .find((candidate) => candidate.startsWith("- "));
      const quoted = line?.match(/^- `([^`]*)` on /)?.[1];
      expect(quoted).toHaveLength(100);
      expect(quoted?.startsWith("I am '19' @everyone xxx")).toBe(true);
      expect(quoted?.endsWith("...")).toBe(true);
    });

    it("says so when there is no age on file", async () => {
      seed({ id: "age-app-no-age", answers: [["Test Question", "44"]] });
      const { interaction, ctx } = setup();

      await execute(ctx);

      expect(onlyReply(interaction)).toEqual({
        content: `No age on file for <@${TARGET_ID}> (\`${TARGET_ID}\`): none of their submitted applications here answers the age question.`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    });

    it("logs who looked up whom, without the answer", async () => {
      seed({ id: "age-app-logged", answers: [["What is your age?", "twenty-three"]] });
      const { ctx } = setup();

      await execute(ctx);

      expect(logger.info).toHaveBeenCalledTimes(1);
      const [fields] = vi.mocked(logger.info).mock.calls[0];
      expect(fields).toEqual({
        evt: "age_lookup",
        guildId: GUILD_ID,
        staffId: STAFF_ID,
        targetUserId: TARGET_ID,
        applications: 1,
      });
      expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain("twenty-three");
    });
  });
});
