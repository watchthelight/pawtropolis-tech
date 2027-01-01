// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error, redirect } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { attempt, ids } from "$lib/server/merch/form";
import { getSourceItem, saveDraft } from "$lib/server/merch/products";
import { addSamplePictures } from "$lib/server/merch/sampleArt";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params }) => {
  requireMerch(locals);
  const found = getSourceItem(Number(params.item));
  if (!found) error(404, "The supplier's item is gone");
  return found;
};

export const actions: Actions = {
  default: async ({ locals, params, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    const itemId = Number(params.item);
    const result = await attempt(async () => {
      const productId = saveDraft(itemId, ids(form, "variant"), actor);
      await addSamplePictures(productId, itemId, actor);
      return { productId };
    });
    if ("productId" in result) redirect(303, `/dashboard/merch/products/${result.productId}`);
    return result;
  },
};
