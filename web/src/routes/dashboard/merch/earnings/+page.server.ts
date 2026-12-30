// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { listSuppliers } from "$lib/server/merch/catalog";
import {
  addExpense,
  cashPosition,
  listExpenses,
  report,
  voidExpense,
} from "$lib/server/merch/earnings";
import { readEarningsQuery } from "$lib/server/merch/earningsQuery";
import { amount, attempt, id, text } from "$lib/server/merch/form";
import { allVariants } from "$lib/server/merch/products";
import { getSettings } from "$lib/server/merch/settings";
import { dayStart } from "$lib/shared/merch/days";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireMerch(locals);
  const { timeZone, marginFloorPpm } = getSettings();
  const query = readEarningsQuery(url.searchParams, timeZone);
  const { payouts, ...cash } = cashPosition();
  const variants = allVariants();
  return {
    from: query.from,
    to: query.to,
    filter: query.filter,
    timeZone,
    marginFloorPpm,
    report: report(query.filter, timeZone),
    previous: report(query.previous, timeZone).totals,
    cash,
    payouts,
    expenses: listExpenses(query.filter.from, query.filter.to),
    suppliers: listSuppliers().map(({ id, name }) => ({ id, name })),
    products: [
      ...new Map(variants.map((variant) => [variant.product_id, variant.product_title])),
    ].map(([id, title]) => ({ id, title })),
    variants: variants.map(({ id, sku, product_id }) => ({ id, sku, productId: product_id })),
  };
};

export const actions: Actions = {
  expense: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      const spentAt = dayStart(text(form, "day"), getSettings().timeZone);
      if (spentAt === null) throw new Error("Choose the day");
      addExpense(
        {
          spentAt,
          category: text(form, "category", 60),
          amount: amount(form, "amount", "Amount"),
          note: text(form, "note", 300),
          receiptRef: text(form, "receipt", 200),
        },
        actor
      );
      return "Expense saved";
    });
  },
  void: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      voidExpense(id(form, "id"), actor);
      return "The expense no longer counts";
    });
  },
};
