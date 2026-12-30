/**
 * Pawtropolis Tech -- web/src/lib/server/merch/config.ts
 * WHAT: The settings of the shop that come from the environment.
 * WHY: One place decides whether the shop exists on this host, in which mode it
 *      runs and who may manage it. Without MERCH_DB_PATH there is no shop.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import path from "node:path";

/** test: sample suppliers and simulated or test payments. live: neither. */
export type MerchMode = "test" | "live";

export function merchDbPath(): string | null {
  return process.env.MERCH_DB_PATH?.trim() || null;
}

export function merchEnabled(): boolean {
  return merchDbPath() !== null;
}

export function merchMode(): MerchMode {
  const mode = process.env.MERCH_MODE?.trim() || "test";
  if (mode !== "test" && mode !== "live") throw new Error("MERCH_MODE must be test or live");
  return mode;
}

/** Discord IDs that may open the merch workspace. Empty lets nobody in. */
export function merchAdminIds(): string[] {
  return (process.env.MERCH_ADMIN_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^\d{15,22}$/.test(id));
}

/** Address of the shop, for example https://merch.pawtropolis.tech. */
export function shopOrigin(): string {
  const origin = process.env.PUBLIC_MERCH_ORIGIN?.trim();
  if (!origin) throw new Error("Missing required environment variable: PUBLIC_MERCH_ORIGIN");
  return new URL(origin).origin;
}

/** Product pictures. Next to the database by default, never inside a release. */
export function mediaDir(): string {
  const configured = process.env.MERCH_MEDIA_DIR?.trim();
  if (configured) return configured;
  const db = merchDbPath();
  if (!db) throw new Error("MERCH_DB_PATH is not set");
  return path.join(path.dirname(db), "merch-media");
}

/** Hosts that supplier pictures may be fetched from. */
export function imageHosts(): string[] {
  return (process.env.MERCH_IMAGE_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
}

/**
 * The Stripe keys, or null when there are none. A key of the other mode stops
 * the shop: a live key in a test shop would take real money.
 */
export function stripeConfig(): StripeConfig | null {
  const secretKey = process.env.MERCH_STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.MERCH_STRIPE_WEBHOOK_SECRET?.trim();
  if (!secretKey && !webhookSecret) return null;
  if (!secretKey || !webhookSecret) {
    throw new Error("MERCH_STRIPE_SECRET_KEY and MERCH_STRIPE_WEBHOOK_SECRET belong together");
  }
  const keyMode = /^(?:sk|rk)_(test|live)_/.exec(secretKey)?.[1];
  if (keyMode !== merchMode()) {
    throw new Error(`The Stripe key is not a ${merchMode()} key`);
  }
  return { secretKey, webhookSecret };
}
