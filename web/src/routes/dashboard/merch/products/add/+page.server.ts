// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { redirect } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { browse, listSuppliers, type BrowseFilter } from "$lib/server/merch/catalog";
import { attempt, ids } from "$lib/server/merch/form";
import { getSourceItem, saveDraft } from "$lib/server/merch/products";
import { addSamplePictures } from "$lib/server/merch/sampleArt";
import { shopCountries } from "$lib/server/merch/shipping";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const suppliers = listSuppliers().filter((supplier) => supplier.state === "connected");
  const query = url.searchParams;
  const chosen =
    suppliers.find((supplier) => supplier.id === Number(query.get("supplier"))) ?? suppliers[0];
  const filter: BrowseFilter = {
    q: query.get("q")?.trim() || undefined,
    category: query.get("category") || undefined,
    availability: query.get("availability") || undefined,
    imported:
      query.get("imported") === "yes" ? "yes" : query.get("imported") === "no" ? "no" : undefined,
    country: query.get("country") || undefined,
    page: Number(query.get("page")) || 1,
  };
  return {
    suppliers: suppliers.map(({ id, name }) => ({ id, name })),
    supplierId: chosen?.id ?? null,
    filter,
    countries: shopCountries(),
    result: chosen ? browse(chosen.id, filter) : null,
  };
};

export const actions: Actions = {
  drafts: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    const result = await attempt(async () => {
      const chosen = ids(form, "item");
      if (chosen.length === 0) throw new Error("Choose at least one product");
      for (const itemId of chosen) {
        const found = getSourceItem(itemId);
        if (!found) continue;
        const open = found.variants
          .filter((variant) => variant.removed_at === null)
          .map((variant) => variant.id);
        if (open.length > 0) await addSamplePictures(saveDraft(itemId, open, actor), itemId, actor);
      }
      return { saved: chosen.length };
    });
    if ("saved" in result) redirect(303, "/dashboard/merch/products");
    return result;
  },
};
