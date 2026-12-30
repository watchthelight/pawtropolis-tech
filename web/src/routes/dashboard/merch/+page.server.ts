// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { cashPosition, report } from "$lib/server/merch/earnings";
import { listOrders } from "$lib/server/merch/orders";
import { getSettings } from "$lib/server/merch/settings";
import type { PageServerLoad } from "./$types";

const DAY = 86_400_000;

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  const now = Date.now();
  const { totals } = report(
    { from: now - 30 * DAY, to: now + 1, basis: "order" },
    getSettings().timeZone
  );
  const cash = cashPosition();
  return {
    totals,
    owed: cash.owedToSuppliers,
    pending: cash.pending,
    orders: listOrders({}).rows.slice(0, 6),
  };
};
