// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { fail, redirect } from "@sveltejs/kit";
import { limitRate } from "$lib/server/merch/guard";
import { checkoutBlockers } from "$lib/server/merch/orders";
import {
  buildQuote,
  CheckoutError,
  getQuote,
  QUOTE_MINUTES,
  saveQuote,
} from "$lib/server/merch/quotes";
import { isOpenMarket, shopCountries } from "$lib/server/merch/shipping";
import { getCart, QUOTE_COOKIE, setShopCookie } from "$lib/server/merch/shopRequest";
import { shopCart } from "$lib/server/merch/storefront";
import {
  addressRule,
  checkAddress,
  normalizeAddress,
  type Address,
} from "$lib/shared/merch/countries";
import type { Actions, PageServerLoad } from "./$types";

const FIELDS = [
  "name",
  "line1",
  "line2",
  "city",
  "region",
  "postcode",
  "country",
  "phone",
] as const;

export const load: PageServerLoad = ({ cookies, url }) => {
  const cart = shopCart(getCart(cookies), null);
  if (cart.lines.length === 0) redirect(303, "/cart");
  const countries = shopCountries();
  const wanted = url.searchParams.get("country");
  const before = getQuote(cookies.get(QUOTE_COOKIE));
  // An offer that became an order is over. A shared computer must not show its address again.
  const known =
    before && before.usedByOrder === null && before.expiresAt > Date.now() ? before.body : null;
  return {
    title: "Checkout",
    countries,
    rules: Object.fromEntries(
      countries.map(({ code }) => [code, { ...addressRule(code), postcodePattern: undefined }])
    ),
    country: countries.find((entry) => entry.code === wanted)?.code ?? known?.address.country ?? "",
    known: known ? { email: known.email, ...known.address } : null,
    lines: cart.lines,
    subtotal: cart.subtotal,
  };
};

export const actions: Actions = {
  default: async (event) => {
    limitRate(event, "checkout", 20);
    const form = await event.request.formData();
    const field = (name: string) => String(form.get(name) ?? "").slice(0, 300);
    const values = Object.fromEntries(
      FIELDS.map((name) => [name, field(name)])
    ) as unknown as Address;
    const email = field("email").trim();
    const address = normalizeAddress(values);
    const errors: Partial<Record<keyof Address | "email", string>> = checkAddress(address);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)
      errors.email = "Enter an e-mail address like name@example.com";
    if (!errors.country && !isOpenMarket(address.country))
      errors.country = "We do not ship there yet";
    if (Object.keys(errors).length > 0)
      return fail(400, {
        errors,
        values: { ...address, email },
        message: "Some fields need another look",
      });
    if (checkoutBlockers().length > 0)
      return fail(400, {
        errors,
        values: { ...address, email },
        message: "The checkout is closed at the moment. Your cart is kept.",
      });
    try {
      const cart = getCart(event.cookies);
      const quote = saveQuote(cart, buildQuote(cart, email, address));
      setShopCookie(event.cookies, QUOTE_COOKIE, quote.id, QUOTE_MINUTES * 60 + 3600);
    } catch (err) {
      if (!(err instanceof CheckoutError)) throw err;
      if (err.code === "no_shipping")
        return fail(400, { errors, values: { ...address, email }, message: err.message });
      redirect(303, "/cart");
    }
    redirect(303, "/checkout/review");
  },
};
