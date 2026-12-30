// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { json } from "@sveltejs/kit";
import { stripeConfig } from "$lib/server/merch/config";
import { applyPaymentEvent } from "$lib/server/merch/orders";
import { readStripeMessage } from "$lib/server/merch/payments/stripe";
import type { PaymentEvent } from "$lib/server/merch/payments/types";
import type { RequestHandler } from "./$types";

/** Stripe repeats a message until it gets a 200, so a fault here loses nothing. */
export const POST: RequestHandler = async ({ request }) => {
  if (!stripeConfig()) return json({ error: "not set up" }, { status: 404 });
  let events: PaymentEvent[];
  try {
    events = await readStripeMessage(
      await request.text(),
      request.headers.get("stripe-signature") ?? ""
    );
  } catch {
    return json({ error: "bad message" }, { status: 400 });
  }
  events.forEach(applyPaymentEvent);
  return json({ received: true });
};
