/**
 * Pawtropolis Tech -- web/src/hooks.ts
 * WHAT: Sends every path of the shop's host to the shop's routes.
 * WHY: merch.pawtropolis.tech/cart is served from routes/shop/cart. The dashboard
 *      cannot be reached there: its paths all land inside /shop and end in a 404.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import type { Reroute } from "@sveltejs/kit";
import { env } from "$env/dynamic/public";
import { isShopHost, shopPath } from "$lib/shared/merch/host";

export const reroute: Reroute = ({ url }) => {
  if (isShopHost(url, env.PUBLIC_MERCH_ORIGIN)) return shopPath(url.pathname);
};
