// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/contract.test.ts
 * WHAT: The promises every supplier connector makes, checked on each one.
 * WHY: The rest of the shop trusts them. A new connector is tested by being in the list.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectors } from "$lib/server/merch/suppliers";
import { setSampleScenario } from "$lib/server/merch/suppliers/sample";
import { CAPABILITIES, MANUAL_STEP, SupplierError } from "$lib/server/merch/suppliers/types";
import { isCurrency } from "$lib/shared/merch/money";
import { closeShop, openShop } from "./_shop.js";

process.env.MERCH_MODE = "test";
const ALL = connectors();
const context = { account: "contract", storeId: "contract" };

beforeAll(openShop);
afterAll(closeShop);

describe.each(ALL.map((connector) => [connector.key, connector] as const))("%s", (_key, one) => {
  it("does what it says it can, and names a step by hand for the rest", () => {
    for (const capability of CAPABILITIES) {
      const method = capability === "tracking" ? "getOrder" : capability;
      if (one.capabilities.has(capability))
        expect(typeof (one as never)[method], capability).toBe("function");
      else expect(MANUAL_STEP[capability]).not.toBe("");
    }
  });

  it("lists items in the shop's own form", async () => {
    if (!one.listProducts) return;
    setSampleScenario("normal");
    const { products, complete } = await one.listProducts(context);
    expect(complete).toBe(true);
    const seen = new Set<string>();
    for (const product of products) {
      expect(["designed", "blank"]).toContain(product.kind);
      for (const variant of product.variants) {
        const key = `${product.externalId}/${variant.externalId}`;
        expect(seen.has(key), `${key} is there twice`).toBe(false);
        seen.add(key);
        expect(typeof variant.externalId).toBe("string");
        expect(variant.cost === null || Number.isSafeInteger(variant.cost)).toBe(true);
        expect(isCurrency(variant.currency)).toBe(true);
        expect(["available", "unavailable", "unknown"]).toContain(variant.availability);
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it("says that it does not know an order, and fails with an error of a known kind", async () => {
    if (!one.getOrder) return;
    setSampleScenario("normal");
    expect(await one.getOrder(context, "PAW-NOTHING-1")).toBeNull();
    if (!one.sample) return;
    setSampleScenario("outage");
    const failed = await one.getOrder(context, "PAW-NOTHING-1").catch((err: unknown) => err);
    expect(failed).toBeInstanceOf(SupplierError);
    expect((failed as SupplierError).kind).toBe("temporary");
  });
});
