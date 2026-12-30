// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { attempt, countryCode, id, optionalAmount, text } from "$lib/server/merch/form";
import {
  compareSuppliers,
  deleteComparison,
  saveComparison,
  type Known,
} from "$lib/server/merch/pricing";
import { parseAmount } from "$lib/shared/merch/money";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const price = parseAmount(url.searchParams.get("price") ?? "", "USD") ?? 5000;
  const shipping = parseAmount(url.searchParams.get("shipping") ?? "", "USD") ?? 0;
  return { price, shipping, rows: compareSuppliers(price, shipping) };
};

export const actions: Actions = {
  save: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      const cost = (name: string, label: string) => {
        const value = optionalAmount(form, name, label);
        const known: Known =
          value === null
            ? "missing"
            : text(form, `${name}_known`) === "known"
              ? "known"
              : "estimated";
        return { value, known };
      };
      const [production, placements, shipping, tax] = [
        cost("production", "Production"),
        cost("placements", "Printing"),
        cost("shipping", "Shipping"),
        cost("supplier_tax", "Supplier tax"),
      ];
      const [item, supplier] = [text(form, "item", 100), text(form, "supplier", 100)];
      if (!item || !supplier) throw new Error("Write the item and the supplier");
      saveComparison(
        {
          item,
          supplier,
          spec: text(form, "spec", 200),
          country: countryCode(form),
          production: production.value,
          production_known: production.known,
          placements: placements.value,
          placements_known: placements.known,
          shipping: shipping.value,
          shipping_known: shipping.known,
          supplier_tax: tax.value,
          supplier_tax_known: tax.known,
          delivery_days: text(form, "delivery_days", 60),
          source: text(form, "source", 300),
        },
        actor
      );
      return "Saved";
    });
  },
  remove: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      deleteComparison(id(form, "id"), actor);
      return "Removed";
    });
  },
};
