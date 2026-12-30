// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import {
  connectSample,
  disconnectSupplier,
  importHistory,
  listSuppliers,
  reconnectSupplier,
  syncSupplier,
  testSupplier,
} from "$lib/server/merch/catalog";
import { attempt, id, text } from "$lib/server/merch/form";
import { connectorFor, connectors } from "$lib/server/merch/suppliers";
import { CAPABILITIES, MANUAL_STEP } from "$lib/server/merch/suppliers/types";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  const suppliers = listSuppliers();
  return {
    suppliers: suppliers.map((supplier) => {
      const connector = connectorFor(supplier.connector);
      return {
        ...supplier,
        connectorLabel: connector.label,
        abilities: CAPABILITIES.map((name) => ({
          name,
          has: connector.capabilities.has(name),
          manual: MANUAL_STEP[name],
        })),
      };
    }),
    samples: connectors()
      .filter(
        (connector) =>
          connector.sample && !suppliers.some((supplier) => supplier.connector === connector.key)
      )
      .map(({ key, label }) => ({ key, label })),
    history: importHistory().slice(0, 12),
  };
};

export const actions: Actions = {
  connect: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => `${connectSample(text(form, "key"), actor).name} is connected`);
  },
  test: async ({ locals, request }) => {
    requireMerch(locals);
    const form = await request.formData();
    return attempt(async () => {
      const result = await testSupplier(id(form, "id"));
      if (!result.ok) throw new Error(result.message);
      return result.message;
    });
  },
  sync: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(async () => {
      const counts = await syncSupplier(id(form, "id"), actor);
      return `Synced: ${counts.created} new, ${counts.changed} changed, ${counts.unchanged} unchanged, ${counts.removed} gone.${counts.complete ? "" : " Not every page could be read, so nothing was marked as gone."}`;
    });
  },
  disconnect: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(
      () =>
        `Disconnected. ${disconnectSupplier(id(form, "id"), actor)} published products stopped selling.`
    );
  },
  reconnect: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      reconnectSupplier(id(form, "id"), actor);
      return "Connected again. Sync or import a file before you sell.";
    });
  },
};
