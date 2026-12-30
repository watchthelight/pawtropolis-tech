// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { merchMode, shopOrigin } from "$lib/server/merch/config";
import { checkoutBlockers } from "$lib/server/merch/orders";
import { getCart } from "$lib/server/merch/shopRequest";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ cookies }) => ({
  origin: shopOrigin(),
  test: merchMode() === "test",
  open: checkoutBlockers().length === 0,
  cartCount: getCart(cookies).reduce((sum, line) => sum + line.quantity, 0),
});
