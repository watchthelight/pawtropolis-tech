// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { listSuppliers } from "$lib/server/merch/catalog";
import { listOrders, orderCountries } from "$lib/server/merch/orders";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const state = url.searchParams.get("state") ?? "";
  const q = url.searchParams.get("q") ?? "";
  const supplierId = Number(url.searchParams.get("supplier")) || undefined;
  const country = url.searchParams.get("country") ?? "";
  return {
    supplierId: supplierId ?? null,
    country,
    suppliers: listSuppliers().map(({ id, name }) => ({ id, name })),
    countries: orderCountries(),
    state,
    q,
    ...listOrders({
      state: state || undefined,
      q: q || undefined,
      supplierId,
      country: country || undefined,
      page: Number(url.searchParams.get("page")) || 1,
    }),
  };
};
