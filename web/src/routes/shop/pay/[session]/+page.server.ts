// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error, fail, redirect } from "@sveltejs/kit";
import { CART_COOKIE } from "$lib/server/merch/cart";
import { merchMode } from "$lib/server/merch/config";
import { merchDb } from "$lib/server/merch/db";
import { limitRate } from "$lib/server/merch/guard";
import { applyPaymentEvent, findByToken } from "$lib/server/merch/orders";
import {
  SIMULATOR,
  simulatedEvent,
  type SimulatedOutcome,
} from "$lib/server/merch/payments/simulator";
import { dropShopCookie, ORDER_COOKIE } from "$lib/server/merch/shopRequest";
import type { RequestEvent } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** Stands in for the payment service's own page. A live shop has no such page. */
function openSession({ cookies, params }: Pick<RequestEvent, "cookies" | "params">) {
  if (merchMode() !== "test") error(404, "Not found");
  const order = findByToken(cookies.get(ORDER_COOKIE) ?? "");
  const session = merchDb()
    .prepare(
      "SELECT id, amount, currency, state, expires_at FROM payment_sessions WHERE id = ? AND provider = ? AND order_id = ?"
    )
    .get(params.session, SIMULATOR, order?.id ?? 0) as
    { id: string; amount: number; currency: string; state: string; expires_at: number } | undefined;
  if (!order || !session) error(404, "This test payment does not exist");
  return { order, session };
}

export const load: PageServerLoad = (event) => {
  const { order, session } = openSession(event);
  return {
    title: "Test payment",
    number: order.number,
    amount: session.amount,
    currency: session.currency,
    state: session.state,
    paymentState: order.payment_state,
  };
};

export const actions: Actions = {
  default: async (event) => {
    limitRate(event, "simulator", 30);
    const { session } = openSession(event);
    const outcome = String((await event.request.formData()).get("outcome"));
    if (outcome === "cancel") redirect(303, "/checkout/review?cancelled=1");
    // A declined card ends nothing at a real service either. The customer tries another one.
    if (outcome === "declined")
      return fail(402, {
        message: "The card was declined. Nothing was charged. Try again or go back.",
      });
    if (!["paid", "failed", "expired"].includes(outcome))
      return fail(400, { message: "Unknown answer" });
    applyPaymentEvent(simulatedEvent(session.id, outcome as SimulatedOutcome));
    if (outcome === "expired") redirect(303, "/checkout/review?cancelled=1");
    if (outcome === "paid") dropShopCookie(event.cookies, CART_COOKIE);
    redirect(303, `/order/${event.cookies.get(ORDER_COOKIE)}`);
  },
};
