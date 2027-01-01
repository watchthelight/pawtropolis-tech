/**
 * Pawtropolis Tech -- web/src/lib/server/merch/payments/types.ts
 * WHAT: The contract between the shop and a payment service.
 * WHY: The simulator and Stripe report what happened in the same words, so the
 *      code that books money is the same for both and is tested without a network.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import type { QuoteBody } from "../quotes";

export interface PaymentRequest {
  orderNumber: string;
  orderRevision: number;
  currency: string;
  body: QuoteBody;
  returnUrl: string;
  cancelUrl: string;
}

export interface PaymentSession {
  id: string;
  url: string;
  expiresAt: number;
}

interface EventBase {
  provider: string;
  eventId: string;
  at: number;
}

export type PaymentEvent = EventBase &
  (
    | {
        type: "paid";
        sessionId: string;
        paymentRef: string;
        amount: number;
        currency: string;
        orderRevision: number;
        /** Null when the service has not told it yet. */
        fee: number | null;
      }
    | { type: "failed"; sessionId: string }
    | { type: "expired"; sessionId: string }
    | { type: "fee"; paymentRef: string; fee: number }
    | {
        type: "refunded";
        paymentRef: string;
        refundId: string;
        requestKey: string | null;
        amount: number;
      }
    | { type: "refund_failed"; paymentRef: string; refundId: string; requestKey: string | null }
    | { type: "disputed"; paymentRef: string; disputeId: string; amount: number }
    | { type: "dispute_won"; paymentRef: string; disputeId: string }
    | { type: "dispute_lost"; paymentRef: string; disputeId: string; loss: number }
    | {
        type: "payout";
        payoutId: string;
        amount: number;
        currency: string;
        state: string;
        arrivesAt: number;
      }
  );

export interface PaymentProvider {
  readonly key: string;
  readonly label: string;
  createSession(request: PaymentRequest): Promise<PaymentSession>;
  /** Closes a payment page that must not be used any more. */
  expireSession(sessionId: string): Promise<void>;
  /** Sends money back. The same key never sends it twice. */
  refund(paymentRef: string, amount: number, requestKey: string): Promise<PaymentEvent[]>;
  /** What the service knows about a session, for one whose message never came. */
  lookUp(sessionId: string): Promise<PaymentEvent[]>;
}
