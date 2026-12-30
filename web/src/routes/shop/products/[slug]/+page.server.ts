// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error, fail, redirect } from "@sveltejs/kit";
import { addToCart, MAX_QUANTITY } from "$lib/server/merch/cart";
import { shopOrigin } from "$lib/server/merch/config";
import { getVariant, isSellable } from "$lib/server/merch/products";
import { shopCountries, splitIntoPackages } from "$lib/server/merch/shipping";
import { getCart, saveCart } from "$lib/server/merch/shopRequest";
import { shopPackages, shopProduct } from "$lib/server/merch/storefront";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ params, url }) => {
  const product = shopProduct(params.slug);
  if (!product) error(404, "This product is not in the shop");
  const country = url.searchParams.get("country");
  const countries = shopCountries();
  const color = url.searchParams.get("color");
  // The rate can differ per variant. The estimate takes one that can be bought.
  const open = product.variants.filter((variant) => variant.available);
  const first = getVariant((open.find((variant) => variant.color === color) ?? open[0])?.id ?? 0);
  const estimate =
    country && first && isSellable(first) && countries.some((entry) => entry.code === country)
      ? shopPackages(
          splitIntoPackages([{ variant: first, quantity: 1 }], {
            country,
            region: "",
            postcode: "",
          })
        )[0]!
      : null;
  return {
    product,
    title: product.title,
    color,
    countries,
    country,
    estimate,
    maxQuantity: MAX_QUANTITY,
    origin: shopOrigin(),
  };
};

export const actions: Actions = {
  add: async ({ cookies, params, request }) => {
    const form = await request.formData();
    const variantId = Number(form.get("variant"));
    if (!shopProduct(params.slug)?.variants.some((variant) => variant.id === variantId))
      return fail(400, { message: "Choose a size first" });
    try {
      saveCart(cookies, addToCart(getCart(cookies), variantId, Number(form.get("quantity"))));
    } catch (err) {
      return fail(400, { message: (err as Error).message });
    }
    redirect(303, "/cart");
  },
};
