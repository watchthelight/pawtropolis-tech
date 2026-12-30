// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import {
  decideChanges,
  getSupplier,
  importHistory,
  listSuppliers,
  openChanges,
} from "$lib/server/merch/catalog";
import { attempt, ids } from "$lib/server/merch/form";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params }) => {
  requireMerch(locals);
  const supplier = getSupplier(Number(params.id));
  if (!supplier) error(404, "There is no such supplier");
  return {
    supplier: listSuppliers().find((row) => row.id === supplier.id)!,
    changes: openChanges(supplier.id),
    history: importHistory(supplier.id),
  };
};

const changes = (count: number) => `${count} ${count === 1 ? "change" : "changes"}`;

export const actions: Actions = {
  accept: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(
      () =>
        `${changes(decideChanges(ids(form, "change"), "accepted", actor))} accepted. Your prices did not change.`
    );
  },
  dismiss: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(
      () => `${changes(decideChanges(ids(form, "change"), "dismissed", actor))} put aside`
    );
  },
};
