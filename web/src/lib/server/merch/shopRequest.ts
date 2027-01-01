/**
 * Pawtropolis Tech -- web/src/lib/server/merch/shopRequest.ts
 * WHAT: The shop's cookies: the cart, the offer in progress and the open order.
 * WHY: They belong to the shop's host only. No script can read them, and none of
 *      them holds a name or an address.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import type { Cookies } from "@sveltejs/kit";
import { CART_COOKIE, readCart, writeCart, type CartLine } from "./cart";
import { shopOrigin } from "./config";

export const QUOTE_COOKIE = "paw_quote";
export const ORDER_COOKIE = "paw_order";
const DAY = 24 * 60 * 60;

export function setShopCookie(cookies: Cookies, name: string, value: string, maxAge: number): void {
  // A test shop on http://merch.localhost has no TLS.
  cookies.set(name, value, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: shopOrigin().startsWith("https:"),
    maxAge,
  });
}

export const getCart = (cookies: Cookies): CartLine[] => readCart(cookies.get(CART_COOKIE));

export function saveCart(cookies: Cookies, cart: CartLine[]): void {
  if (cart.length === 0) dropShopCookie(cookies, CART_COOKIE);
  else setShopCookie(cookies, CART_COOKIE, writeCart(cart), 30 * DAY);
}

export function dropShopCookie(cookies: Cookies, name: string): void {
  cookies.delete(name, { path: "/" });
}
