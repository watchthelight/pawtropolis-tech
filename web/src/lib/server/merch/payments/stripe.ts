/**
 * Pawtropolis Tech -- web/src/lib/server/merch/payments/stripe.ts
 * WHAT: Stripe Checkout behind the shop's payment contract.
 * WHY: The address and the shipping price are fixed in our checkout first, so the
 *      hosted page gets one shipping amount and asks for no second address. Only a
 *      signed message books money. The page the customer returns to books nothing.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import Stripe from "stripe";
import { stripeConfig } from "../config";
import type { PaymentEvent, PaymentProvider } from "./types";

export const STRIPE = "stripe";

let client: Stripe | undefined;
function stripe(): Stripe {
  const config = stripeConfig();
  if (!config) throw new Error("Stripe is not set up");
  // Repeats are safe: every request that moves money carries an idempotency key.
  client ??= new Stripe(config.secretKey, { maxNetworkRetries: 2, timeout: 15_000 });
  return client;
}

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  value === null || value === undefined ? null : typeof value === "string" ? value : value.id;

/** The fee Stripe took, once the balance entry exists. Only counted in the currency of the shop. */
async function feeOf(paymentIntent: string, currency: string): Promise<number | null> {
  const intent = await stripe().paymentIntents.retrieve(paymentIntent, {
    expand: ["latest_charge.balance_transaction"],
  });
  const charge = intent.latest_charge;
  const entry = charge && typeof charge !== "string" ? charge.balance_transaction : null;
  if (!entry || typeof entry === "string" || entry.currency.toUpperCase() !== currency) return null;
  return entry.fee;
}

async function sessionEvent(
  session: Stripe.Checkout.Session,
  eventId: string,
  at: number
): Promise<PaymentEvent[]> {
  const base = { provider: STRIPE, eventId, at, sessionId: session.id };
  if (session.status === "expired") return [{ ...base, type: "expired" }];
  const paymentRef = idOf(session.payment_intent);
  // "complete" with an unpaid session is a slow payment method. Its result comes in a later message.
  if (session.payment_status !== "paid" || !paymentRef) return [];
  const currency = (session.currency ?? "").toUpperCase();
  let fee: number | null = null;
  try {
    fee = await feeOf(paymentRef, currency);
  } catch {
    // The payment counts without it. A job asks for the fee later.
  }
  return [
    {
      ...base,
      type: "paid",
      paymentRef,
      amount: session.amount_total ?? 0,
      currency,
      orderRevision: Number(session.metadata?.order_revision ?? 0),
      fee,
    },
  ];
}

export async function toEvents(event: Stripe.Event): Promise<PaymentEvent[]> {
  const base = { provider: STRIPE, eventId: event.id, at: event.created * 1000 };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired":
      return sessionEvent(event.data.object, event.id, base.at);
    case "checkout.session.async_payment_failed":
      return [{ ...base, type: "failed", sessionId: event.data.object.id }];
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const refund = event.data.object;
      const paymentRef = idOf(refund.payment_intent);
      if (!paymentRef) return [];
      const common = {
        ...base,
        paymentRef,
        refundId: refund.id,
        requestKey: refund.metadata?.request_key ?? null,
      };
      if (refund.status === "succeeded")
        return [{ ...common, type: "refunded", amount: refund.amount }];
      if (refund.status === "failed" || refund.status === "canceled")
        return [{ ...common, type: "refund_failed" }];
      return [];
    }
    case "charge.dispute.created":
    case "charge.dispute.closed": {
      const dispute = event.data.object;
      const paymentRef = idOf(dispute.payment_intent);
      if (!paymentRef) return [];
      const common = { ...base, paymentRef, disputeId: dispute.id };
      if (event.type === "charge.dispute.created")
        return [{ ...common, type: "disputed", amount: dispute.amount }];
      if (dispute.status !== "lost") return [{ ...common, type: "dispute_won" }];
      // The balance entries hold the amount and the dispute fee, both negative.
      const loss = -dispute.balance_transactions.reduce((sum, entry) => sum + entry.net, 0);
      return [{ ...common, type: "dispute_lost", loss: loss > 0 ? loss : dispute.amount }];
    }
    case "payout.paid":
    case "payout.failed":
    case "payout.created": {
      const payout = event.data.object;
      return [
        {
          ...base,
          type: "payout",
          payoutId: payout.id,
          amount: payout.amount,
          currency: payout.currency.toUpperCase(),
          state: payout.status,
          arrivesAt: payout.arrival_date * 1000,
        },
      ];
    }
    default:
      return [];
  }
}

/** Throws when the signature does not fit the raw body. */
export async function readStripeMessage(
  rawBody: string,
  signature: string
): Promise<PaymentEvent[]> {
  const config = stripeConfig();
  if (!config) throw new Error("Stripe is not set up");
  return toEvents(stripe().webhooks.constructEvent(rawBody, signature, config.webhookSecret));
}

export async function stripeFee(paymentRef: string, currency: string): Promise<number | null> {
  return feeOf(paymentRef, currency);
}

export function createStripe(): PaymentProvider {
  return {
    key: STRIPE,
    label: "Stripe Checkout",
    async createSession({ orderNumber, orderRevision, currency, body, returnUrl, cancelUrl }) {
      const money = currency.toLowerCase();
      const address = body.address;
      const items: Stripe.Checkout.SessionCreateParams.LineItem[] = body.lines.map((line) => ({
        quantity: line.quantity,
        price_data: {
          currency: money,
          unit_amount: line.unitPrice,
          product_data: {
            name: `${line.snapshot.title} (${line.snapshot.color}, ${line.snapshot.size})`,
          },
        },
      }));
      if (body.taxMode === "added" && body.tax > 0) {
        items.push({
          quantity: 1,
          price_data: { currency: money, unit_amount: body.tax, product_data: { name: "Tax" } },
        });
      }
      const session = await stripe().checkout.sessions.create(
        {
          mode: "payment",
          line_items: items,
          shipping_options: [
            {
              shipping_rate_data: {
                type: "fixed_amount",
                display_name:
                  body.packages.length === 1
                    ? body.packages[0]!.chosen.label
                    : `Shipping, ${body.packages.length} packages`,
                fixed_amount: { amount: body.shipping, currency: money },
              },
            },
          ],
          customer_email: body.email,
          client_reference_id: orderNumber,
          metadata: { order_number: orderNumber, order_revision: String(orderRevision) },
          payment_intent_data: {
            metadata: { order_number: orderNumber },
            shipping: {
              name: address.name,
              ...(address.phone ? { phone: address.phone } : {}),
              address: {
                line1: address.line1,
                line2: address.line2,
                city: address.city,
                state: address.region,
                postal_code: address.postcode,
                country: address.country,
              },
            },
          },
          // Stripe wants at least 30 minutes, counted when the request arrives there.
          expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
          success_url: returnUrl,
          cancel_url: cancelUrl,
        },
        { idempotencyKey: `order-${orderNumber}-${orderRevision}` }
      );
      if (!session.url) throw new Error("Stripe sent no payment page");
      return { id: session.id, url: session.url, expiresAt: session.expires_at * 1000 };
    },
    async expireSession(sessionId) {
      try {
        await stripe().checkout.sessions.expire(sessionId);
      } catch (err) {
        // A session that is paid or closed cannot be closed again. Its message decides.
        if (!(err instanceof Stripe.errors.StripeInvalidRequestError)) throw err;
      }
    },
    async refund(paymentRef, amount, requestKey) {
      const refund = await stripe().refunds.create(
        { payment_intent: paymentRef, amount, metadata: { request_key: requestKey } },
        { idempotencyKey: `refund-${requestKey}` }
      );
      if (refund.status !== "succeeded") return [];
      return [
        {
          type: "refunded",
          provider: STRIPE,
          eventId: `answer_${refund.id}`,
          at: refund.created * 1000,
          paymentRef,
          refundId: refund.id,
          requestKey,
          amount: refund.amount,
        },
      ];
    },
    async lookUp(sessionId) {
      const session = await stripe().checkout.sessions.retrieve(sessionId);
      return sessionEvent(session, `lookup_${session.status}_${sessionId}`, Date.now());
    },
  };
}
