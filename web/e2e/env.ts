// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import os from "node:os";
import path from "node:path";

/** Made-up values for a throwaway server on this computer. None of them opens anything. */
export const DASHBOARD = "http://localhost:4310";
export const SHOP = "http://merch.localhost:4311";
/** Only browsers know that *.localhost is this computer. Plain requests use the address. */
export const SHOP_DIRECT = "http://127.0.0.1:4311";
export const FOLDER = path.join(os.tmpdir(), "pawtropolis-merch-e2e");
export const OPERATOR = "100000000000000001";
const SECRET = "only-for-the-browser-tests";

const common = (port: number, origin: string) => ({
  PORT: String(port),
  HOST: "127.0.0.1",
  ORIGIN: origin,
  BODY_SIZE_LIMIT: "12M",
  NODE_ENV: "production",
  MERCH_DB_PATH: path.join(FOLDER, "merch.db"),
  MERCH_MODE: "test",
  PUBLIC_MERCH_ORIGIN: SHOP,
});

/** The shop gets no key of the dashboard. If it ever needs one, these tests stop working. */
export const shopEnv = () => common(4311, SHOP);

export const dashboardEnv = () => ({
  ...common(4310, DASHBOARD),
  SESSION_SECRET: SECRET,
  INTERNAL_SECRET: SECRET,
  BOT_API_SECRET: SECRET,
  BOT_API_URL: "http://127.0.0.1:9",
  GUILD_ID: "100000000000000000",
  DISCORD_CLIENT_ID: "100000000000000000",
  DISCORD_CLIENT_SECRET: SECRET,
  OAUTH2_REDIRECT_URI: `${DASHBOARD}/auth/callback`,
  DB_PATH: path.join(FOLDER, "bot.db"),
  MERCH_ADMIN_IDS: OPERATOR,
});

/** A dashboard session, sealed the way session.ts does it. */
export function sessionCookie(userId: string, tier: string) {
  const session = {
    userId,
    tier,
    username: "tester",
    globalName: "Tester",
    avatar: null,
    banner: null,
    accentColor: null,
    avatarUrl: "/paw-logo.png",
    bannerUrl: null,
    roles: [],
    accessToken: "none",
    refreshToken: "none",
    expiresAt: Date.now() + 86_400_000,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(SECRET).digest(), iv);
  const sealed = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()]);
  const value = Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
  return {
    name: "pawtropolis_session",
    value: encodeURIComponent(value),
    domain: "localhost",
    path: "/",
    httpOnly: true,
    secure: false,
    sameSite: "Lax" as const,
  };
}
