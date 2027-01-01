/**
 * Pawtropolis Tech -- web/src/lib/server/merch/payments/simulator.ts
 * WHAT: A payment service that moves no money.
 * WHY: The whole way from cart to earnings can be tried without an account. It is
 *      refused in live mode, and it asks for no card number, not even a test one.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { randomUUID } from "node:crypto";
import { processingFee } from "$lib/shared/merch/pricing";
import { merchMode, shopOrigin } from "../config";
import { merchDb } from "../db";
import { feeRule, getSettings } from "../settings";
import type { PaymentEvent, PaymentProvider } from "./types";

export const SIMULATOR = "simulator";

interface SessionRow {
  id: string;
  order_revision: number;
  amount: number;
  currency: string;
  country: string;
}

function session(id: string): SessionRow {
  const row = merchDb()
    .prepare(
      `SELECT s.id, s.order_revision, s.amount, s.currency, o.country FROM payment_sessions s
       JOIN orders o ON o.id = s.order_id WHERE s.id = ? AND s.provider = ?`
    )
    .get(id, SIMULATOR) as SessionRow | undefined;
  if (!row) throw new Error("There is no such test payment");
  return row;
}

export type SimulatedOutcome = "paid" | "failed" | "expired";

/** The message a real service would send. The event ID is fixed, so sending it twice is a repeat. */
export function simulatedEvent(sessionId: string, outcome: SimulatedOutcome): PaymentEvent {
  const row = session(sessionId);
  const base = {
    provider: SIMULATOR,
    eventId: `sim_${outcome}_${sessionId}`,
    at: Date.now(),
    sessionId,
  };
  if (outcome === "failed") return { ...base, type: "failed" };
  if (outcome === "expired") return { ...base, type: "expired" };
  return {
    ...base,
    type: "paid",
    paymentRef: `simpay_${sessionId}`,
    amount: row.amount,
    currency: row.currency,
    orderRevision: row.order_revision,
    fee: processingFee(row.amount, feeRule(getSettings(), row.country)),
  };
}

export function createSimulator(): PaymentProvider {
  if (merchMode() === "live")
    throw new Error("The payment simulator does not exist in a live shop");
  return {
    key: SIMULATOR,
    label: "Payment simulator",
    async createSession() {
      const id = randomUUID();
      return { id, url: `${shopOrigin()}/pay/${id}`, expiresAt: Date.now() + 30 * 60_000 };
    },
    async expireSession() {},
    async refund(paymentRef, amount, requestKey) {
      return [
        {
          type: "refunded",
          provider: SIMULATOR,
          eventId: `sim_refund_${requestKey}`,
          at: Date.now(),
          paymentRef,
          refundId: `simre_${requestKey}`,
          requestKey,
          amount,
        },
      ];
    },
    async lookUp() {
      return [];
    },
  };
}
