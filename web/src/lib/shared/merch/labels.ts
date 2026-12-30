/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/labels.ts
 * WHAT: The words and colors for the states of products, payments and packages.
 * WHY: The same state reads the same on every page.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

export type Tone = "good" | "warn" | "bad" | "info" | "";

const STATES: Record<string, [string, Tone]> = {
  // products
  draft: ["Draft", ""],
  scheduled: ["Scheduled", "info"],
  published: ["Published", "good"],
  paused: ["Paused", "warn"],
  archived: ["Archived", ""],
  // payments
  pending: ["Not paid", ""],
  paid: ["Paid", "good"],
  failed: ["Payment failed", "bad"],
  expired: ["Not paid, ended", ""],
  partly_refunded: ["Partly refunded", "warn"],
  refunded: ["Refunded", "warn"],
  disputed: ["Disputed", "bad"],
  // packages
  awaiting_payment: ["Waiting for payment", ""],
  ready: ["Ready to order", "warn"],
  submitting: ["Being sent", "info"],
  submitted: ["Submitted", "info"],
  in_production: ["In production", "info"],
  partly_shipped: ["Partially shipped", "info"],
  shipped: ["Shipped", "good"],
  delivered: ["Delivered", "good"],
  attention: ["Needs attention", "bad"],
  cancelled: ["Cancelled", ""],
  // parcels
  delayed: ["Delayed", "warn"],
  returned: ["Returned", "bad"],
  lost: ["Lost", "bad"],
  // imports and syncs
  complete: ["Complete", "good"],
  partial: ["Incomplete", "warn"],
  // settlement
  estimated: ["Estimated", ""],
  partly: ["Partly confirmed", "info"],
  final: ["Final", "good"],
};

export const stateLabel = (state: string): string => STATES[state]?.[0] ?? state;
export const stateTone = (state: string): Tone => STATES[state]?.[1] ?? "";

const dates = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const times = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
export const showDate = (at: number | null): string => (at === null ? "never" : dates.format(at));
export const showTime = (at: number | null): string =>
  at === null ? "never" : `${times.format(at)} UTC`;
