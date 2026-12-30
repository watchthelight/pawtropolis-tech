// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { previewProduct } from "$lib/server/merch/storefront";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params, url }) => {
  requireMerch(locals);
  const product = previewProduct(Number(params.id));
  if (!product) error(404, "There is no such product");
  return { product, id: Number(params.id), color: url.searchParams.get("color") };
};
