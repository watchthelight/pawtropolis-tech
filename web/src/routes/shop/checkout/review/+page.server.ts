// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { fail, redirect } from "@sveltejs/kit";
import { limitRate } from "$lib/server/merch/guard";
import { checkoutBlockers, findByToken, getOrder, placeOrder } from "$lib/server/merch/orders";
import {
  buildQuote,
  CheckoutError,
  getQuote,
  QUOTE_MINUTES,
  saveQuote,
  type Quote,
} from "$lib/server/merch/quotes";
import { getCart, ORDER_COOKIE, QUOTE_COOKIE, setShopCookie } from "$lib/server/merch/shopRequest";
import { shopPackages } from "$lib/server/merch/storefront";
import type { Cookies } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

/** A new offer for the same address, with these methods or the ones chosen before. */
function renew(cookies: Cookies, quote: Quote, methods?: string[]): Quote {
  const cart = getCart(cookies);
  const body = buildQuote(
    cart,
    quote.body.email,
    quote.body.address,
    methods ?? quote.body.packages.map((pack) => pack.chosen.method)
  );
  const fresh = saveQuote(cart, body);
  setShopCookie(cookies, QUOTE_COOKIE, fresh.id, QUOTE_MINUTES * 60 + 3600);
  return fresh;
}

/** The payment page ran out of time or the bank said no. The same offer may be paid again. */
function endedUnpaid(quote: Quote): boolean {
  const state = quote.usedByOrder === null ? null : getOrder(quote.usedByOrder)?.payment_state;
  return state === "expired" || state === "failed";
}

export const load: PageServerLoad = ({ cookies, url }) => {
  const quote = getQuote(cookies.get(QUOTE_COOKIE));
  if (!quote) redirect(303, "/checkout");
  const token = cookies.get(ORDER_COOKIE) ?? "";
  const placed = findByToken(token);
  if (placed && placed.id === quote.usedByOrder && placed.paid_at !== null)
    redirect(303, `/order/${token}`);
  const { body } = quote;
  const view = shopPackages(
    body.packages.map((pack) => ({
      ...pack,
      supplierName: "",
      items: body.lines
        .filter((line) => pack.variantIds.includes(line.variantId))
        .map(({ variantId, quantity }) => ({ variantId, quantity })),
      problem: null,
    })),
    quote.createdAt
  );
  return {
    title: "Check and pay",
    cancelled: url.searchParams.has("cancelled"),
    changed: url.searchParams.get("changed"),
    email: body.email,
    address: body.address,
    lines: body.lines.map(({ variantId, quantity, unitPrice, snapshot }) => ({
      variantId,
      quantity,
      unitPrice,
      title: snapshot.title,
      color: snapshot.color,
      size: snapshot.size,
      image: snapshot.image,
    })),
    packages: view.map((pack, index) => ({ ...pack, chosen: body.packages[index]!.chosen.method })),
    merchandise: body.merchandise,
    shipping: body.shipping,
    tax: body.tax,
    taxMode: body.taxMode,
    total: body.total,
    offer: quote.id,
    validUntil: quote.expiresAt,
    open: checkoutBlockers().length === 0,
  };
};

export const actions: Actions = {
  methods: async ({ cookies, request }) => {
    const form = await request.formData();
    const quote = getQuote(cookies.get(QUOTE_COOKIE));
    if (!quote) redirect(303, "/checkout");
    try {
      renew(
        cookies,
        quote,
        quote.body.packages.map((_, index) => String(form.get(`method${index}`) ?? ""))
      );
    } catch (err) {
      if (!(err instanceof CheckoutError)) throw err;
      redirect(303, err.code === "no_shipping" ? "/checkout" : "/cart");
    }
    redirect(303, "/checkout/review");
  },
  pay: async (event) => {
    limitRate(event, "pay", 10);
    const { cookies } = event;
    let quote = getQuote(cookies.get(QUOTE_COOKIE));
    // Another tab made a new offer. Show it before anybody pays it.
    if (quote && (await event.request.formData()).get("offer") !== quote.id)
      redirect(303, "/checkout/review?changed=1");
    let placed;
    try {
      if (quote && endedUnpaid(quote)) {
        const fresh = renew(cookies, quote);
        if (fresh.body.total !== quote.body.total)
          throw new CheckoutError("stale", "The total has changed");
        quote = fresh;
      }
      placed = await placeOrder(quote?.id, getCart(cookies), cookies.get(ORDER_COOKIE));
    } catch (err) {
      if (!(err instanceof CheckoutError)) throw err;
      if (err.code === "stale" && quote) {
        try {
          renew(cookies, quote);
        } catch {
          redirect(303, "/cart");
        }
        redirect(303, "/checkout/review?changed=1");
      }
      if (["empty", "unavailable", "price_changed"].includes(err.code)) redirect(303, "/cart");
      return fail(400, { message: err.message });
    }
    setShopCookie(cookies, ORDER_COOKIE, placed.token, 24 * 3600);
    redirect(303, placed.paymentUrl);
  },
};
