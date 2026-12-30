// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { attempt, amount, ids, percent, text } from "$lib/server/merch/form";
import { laneCosts, pricingRows, proposePrices, underFloor } from "$lib/server/merch/pricing";
import { setPrices } from "$lib/server/merch/products";
import { getSettings } from "$lib/server/merch/settings";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const product = Number(url.searchParams.get("product")) || null;
  const { feePpm, feeFixed, feeForeignPpm, packagingCost, marginFloorPpm, marginTargetPpm } =
    getSettings();
  const rows = pricingRows();
  return {
    rows: product ? rows.filter((row) => row.productId === product) : rows,
    product: product ? (rows.find((row) => row.productId === product)?.title ?? null) : null,
    lanes: laneCosts(),
    rules: { feePpm, feeFixed, feeForeignPpm, packagingCost, marginFloorPpm, marginTargetPpm },
  };
};

export const actions: Actions = {
  /** Works the new prices out. Nothing is saved. */
  propose: async ({ locals, request }) => {
    requireMerch(locals);
    const form = await request.formData();
    return attempt(() => {
      const chosen = ids(form, "variant");
      if (chosen.length === 0) throw new Error("Choose at least one variant");
      const rows = new Map(pricingRows().map((row) => [row.variantId, row]));
      const way = text(form, "way");
      const raw =
        way === "margin"
          ? proposePrices(chosen, percent(form, "value", "Margin"))
          : chosen.map((variantId) => {
              const now = rows.get(variantId)?.price ?? null;
              const value = amount(form, "value", "Amount");
              if (way === "fixed") return { variantId, price: value };
              return {
                variantId,
                price: now === null ? null : way === "less" ? now - value : now + value,
              };
            });
      const ending = text(form, "ending");
      const changes = raw.map(({ variantId, price }) => ({
        variantId,
        // Always up, so the margin that was asked for is still reached.
        price:
          price === null || ending === ""
            ? price
            : Math.ceil((price - Number(ending)) / 100) * 100 + Number(ending),
      }));
      const good = changes.filter(
        (change): change is { variantId: number; price: number } =>
          change.price !== null && change.price > 0
      );
      if (good.length === 0)
        throw new Error(
          "No price could be worked out. A cost or a current price is missing, or no price reaches the margin."
        );
      return {
        message: "",
        proposal: {
          changes: good.map((change) => ({
            ...change,
            before: rows.get(change.variantId)?.price ?? null,
          })),
          skipped: changes.length - good.length,
          underFloor: underFloor(good),
        },
      };
    });
  },
  save: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      const changes = [...form.keys()]
        .filter((name) => /^price\.\d+$/.test(name))
        .map((name) => ({ variantId: Number(name.slice(6)), price: amount(form, name, "Price") }));
      const before = new Map(pricingRows().map((row) => [row.variantId, row.price]));
      for (const { variantId } of changes) {
        const seen = text(form, `before.${variantId}`);
        if (seen !== String(before.get(variantId) ?? ""))
          throw new Error("A price changed in the meantime. Look at the numbers again.");
      }
      return `${setPrices(changes, text(form, "reason", 200) || "pricing page", actor)} prices saved`;
    });
  },
};
