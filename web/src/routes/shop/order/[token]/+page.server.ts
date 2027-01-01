// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { CART_COOKIE } from "$lib/server/merch/cart";
import { limitRate } from "$lib/server/merch/guard";
import { findByToken } from "$lib/server/merch/orders";
import { getSettings } from "$lib/server/merch/settings";
import { dropShopCookie, ORDER_COOKIE } from "$lib/server/merch/shopRequest";
import { orderStatus } from "$lib/server/merch/storefront";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = (event) => {
  limitRate(event, "order", 60);
  const order = findByToken(event.params.token);
  if (!order) error(404, "This order link is not valid any more");
  // Coming back from the payment service with a paid order. The cart is done.
  if (order.paid_at !== null && event.cookies.get(ORDER_COOKIE) === event.params.token) {
    dropShopCookie(event.cookies, CART_COOKIE);
    dropShopCookie(event.cookies, ORDER_COOKIE);
  }
  return {
    title: `Order ${order.number}`,
    order: orderStatus(order),
    supportEmail: getSettings().supportEmail,
  };
};
