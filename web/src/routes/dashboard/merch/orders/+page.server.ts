// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { listOrders } from "$lib/server/merch/orders";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const state = url.searchParams.get("state") ?? "";
  const q = url.searchParams.get("q") ?? "";
  return {
    state,
    q,
    ...listOrders({
      state: state || undefined,
      q: q || undefined,
      page: Number(url.searchParams.get("page")) || 1,
    }),
  };
};
