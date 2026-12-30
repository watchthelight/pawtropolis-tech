// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { redirect } from "@sveltejs/kit";
import { acceptPrices, MAX_QUANTITY, setQuantity } from "$lib/server/merch/cart";
import { shopCountries } from "$lib/server/merch/shipping";
import { getCart, saveCart } from "$lib/server/merch/shopRequest";
import { shopCart } from "$lib/server/merch/storefront";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ cookies, url }) => {
  const countries = shopCountries();
  const wanted = url.searchParams.get("country");
  const country = countries.some((entry) => entry.code === wanted) ? wanted : null;
  return {
    title: "Cart",
    ...shopCart(getCart(cookies), country ? { country, region: "", postcode: "" } : null),
    countries,
    country,
    maxQuantity: MAX_QUANTITY,
  };
};

export const actions: Actions = {
  quantity: async ({ cookies, request, url }) => {
    const form = await request.formData();
    const quantity = form.has("remove") ? 0 : Number(form.get("quantity"));
    if (Number.isSafeInteger(quantity))
      saveCart(cookies, setQuantity(getCart(cookies), Number(form.get("variant")), quantity));
    const country = url.searchParams.get("country");
    redirect(303, country ? `/cart?country=${encodeURIComponent(country)}` : "/cart");
  },
  accept: ({ cookies }) => {
    saveCart(cookies, acceptPrices(getCart(cookies)));
    redirect(303, "/cart");
  },
};
