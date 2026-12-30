// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/site.test.ts
 * WHAT: Who may open what, what leaves the server, and the numbers pages work out.
 * WHY: The shop and the staff dashboard are one build. The wall between them is code.
 */

import type { RequestEvent } from "@sveltejs/kit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lowestScenarioPrice, sellAt, type Scenario } from "$lib/shared/merch/calculator";
import { inside, isShopHost, scrubReport, shopPath } from "$lib/shared/merch/host";
import { readSizeGuide } from "$lib/shared/merch/sizeGuide";
import { readEarningsQuery } from "$lib/server/merch/earningsQuery";
import { guardMerch, limitRate, merchHeaders } from "$lib/server/merch/guard";
import {
  orderStatus,
  previewProduct,
  shopCart,
  shopProduct,
  shopProducts,
} from "$lib/server/merch/storefront";
import { setIncluded, setState } from "$lib/server/merch/products";
import { buy, cartOf, closeShop, sku, stockedShop, ACTOR } from "./_shop";

const marginOf = (sale: { contribution: number; netSales: number }) =>
  (sale.contribution * 1_000_000) / sale.netSales;
const SHOP = "https://merch.pawtropolis.tech";

function visit(route: string | null, userId?: string, ip = "192.0.2.1"): RequestEvent {
  return {
    route: { id: route },
    locals: { user: userId ? { id: userId } : null },
    getClientAddress: () => ip,
  } as unknown as RequestEvent;
}

const statusOf = (run: () => void): number => {
  try {
    run();
    return 200;
  } catch (err) {
    return (err as { status: number }).status;
  }
};

describe("two hosts, one build", () => {
  beforeEach(() => {
    stockedShop();
    process.env.MERCH_ADMIN_IDS = ACTOR;
  });
  afterEach(() => {
    closeShop();
    delete process.env.MERCH_ADMIN_IDS;
  });

  it("knows the shop by its host only", () => {
    expect(isShopHost(new URL(`${SHOP}/cart`), SHOP)).toBe(true);
    expect(isShopHost(new URL("https://pawtropolis.tech/shop"), SHOP)).toBe(false);
    expect(isShopHost(new URL("https://merch.pawtropolis.tech.example.com/"), SHOP)).toBe(false);
    expect(isShopHost(new URL(SHOP), undefined)).toBe(false);
    expect(shopPath("/")).toBe("/shop");
    expect(shopPath("/cart")).toBe("/shop/cart");
    expect(inside("/shopping", "/shop")).toBe(false);
  });

  it("keeps every staff page off the shop's host", () => {
    for (const route of ["/dashboard", "/dashboard/merch", "/auth/login", "/api/sse"])
      expect(
        statusOf(() => guardMerch(visit(route, ACTOR), true)),
        route
      ).toBe(404);
    expect(statusOf(() => guardMerch(visit("/shop/cart"), true))).toBe(200);
    expect(statusOf(() => guardMerch(visit("/shop/cart", ACTOR), false))).toBe(404);
  });

  it("lets only listed people into the workspace", () => {
    const open = (id?: string) =>
      statusOf(() => guardMerch(visit("/dashboard/merch/orders/[id]", id), false));
    expect(open(ACTOR)).toBe(200);
    expect(open("100000000000000009")).toBe(403);
    expect(open()).not.toBe(200);
    process.env.MERCH_ADMIN_IDS = "";
    expect(open(ACTOR)).toBe(403);
  });

  it("marks personal pages as private and keeps form posts working", () => {
    const headers = new Headers();
    merchHeaders(visit("/shop/order/[token]"), headers, true);
    expect(headers.get("cache-control")).toContain("no-store");
    // "no-referrer" turns the Origin header into "null", and every form is refused.
    expect(headers.get("referrer-policy")).toBe("same-origin");
    const open = new Headers();
    merchHeaders(visit("/shop"), open, true);
    expect(open.get("cache-control")).toBeNull();
    expect(open.get("x-frame-options")).toBe("DENY");
  });

  it("slows down one address without touching another", () => {
    for (let i = 0; i < 3; i++) limitRate(visit(null), "test", 3);
    expect(statusOf(() => limitRate(visit(null), "test", 3))).toBe(429);
    expect(statusOf(() => limitRate(visit(null, undefined, "192.0.2.2"), "test", 3))).toBe(200);
  });

  it("takes order links and addresses out of error reports", () => {
    const report = {
      request: {
        url: `${SHOP}/order/secret-token?x=1`,
        data: "name=Sample",
        cookies: "paw_cart=1",
      },
      user: { id: "1" },
    };
    const text = JSON.stringify(scrubReport(report, SHOP));
    expect(text).not.toMatch(/secret-token|Sample|paw_cart|"id"/);
    const other = { request: { url: "https://pawtropolis.tech/dashboard" }, user: { id: "1" } };
    expect(scrubReport(other, SHOP)).toBe(other);
  });
});

describe("what customers can see", () => {
  let ids: { hoodie: number; tee: number };
  beforeEach(() => {
    ids = stockedShop();
  });
  afterEach(closeShop);

  it("never holds a cost or a supplier", async () => {
    const { order } = await buy({ "N-PINE-S": 1, "S-INK-M": 1 });
    const seen = JSON.stringify([
      shopProducts(),
      shopProduct("pawtropolis-hoodie"),
      shopCart(cartOf({ "N-PINE-S": 2, "S-INK-M": 1 }), {
        country: "CA",
        region: "ON",
        postcode: "M5V 3L9",
      }),
      orderStatus(order),
    ]);
    expect(seen).not.toMatch(/cost|margin|supplier|Demo North|Demo South|N-PINE|hoodie-01/i);
    expect(seen).not.toMatch(/Example Street|buyer@example\.com|M5V/);
  });

  it("adds up on the order page", async () => {
    const { order } = await buy({ "N-PINE-S": 2, "S-INK-M": 1 });
    const view = orderStatus(order);
    expect(view.items + view.shipping + (view.taxIncluded ? 0 : view.tax)).toBe(view.total);
    expect(view.packages).toHaveLength(2);
  });

  it("shows drafts in the preview only", () => {
    setState(ids.tee, "draft", ACTOR);
    expect(shopProduct("pawtropolis-tee")).toBeNull();
    expect(shopProducts().map((card) => card.slug)).toEqual(["pawtropolis-hoodie"]);
    expect(previewProduct(ids.tee)?.variants[0]?.available).toBe(true);
  });

  it("shows a size the supplier is out of as not available", () => {
    setIncluded(ids.hoodie, [sku("N-PINE-S"), sku("N-INK-S")], ACTOR);
    const variants = shopProduct("pawtropolis-hoodie")!.variants;
    expect(variants.find((variant) => variant.color === "Ink")?.available).toBe(false);
    expect(variants.find((variant) => variant.color === "Pine")?.available).toBe(true);
  });
});

describe("calculator", () => {
  const base: Scenario = {
    quantity: 1,
    discount: 0,
    shippingCharged: 0,
    shippingPaid: 0,
    production: 1800,
    printing: 0,
    duties: 0,
    packaging: 0,
    supplierTax: 0,
    taxPpm: 0,
    taxMode: "none",
    taxOnShipping: false,
    feePpm: 29_000,
    feeFixed: 30,
  };

  it("matches a sale worked out by hand", () => {
    // 44.00 - 18.00 - (44.00 x 2.9% + 0.30 = 1.58) = 24.42
    expect(sellAt(4400, base).contribution).toBe(2442);
    // Tax on top: the fee is taken from 44.00 + 5.72, the tax itself is passed on.
    expect(sellAt(4400, { ...base, taxMode: "added", taxPpm: 130_000 }).contribution).toBe(
      4400 - 1800 - 174
    );
    // 19% inside 44.00 is 7.03.
    expect(sellAt(4400, { ...base, taxMode: "included", taxPpm: 190_000 }).tax).toBe(703);
  });

  it("finds the lowest price that reaches a margin", () => {
    for (const margin of [0, 200_000, 400_000]) {
      const price = lowestScenarioPrice(
        { ...base, shippingPaid: 1200, shippingCharged: 1000 },
        margin
      )!;
      const at = (value: number) =>
        marginOf(sellAt(value, { ...base, shippingPaid: 1200, shippingCharged: 1000 }));
      expect(at(price)).toBeGreaterThanOrEqual(margin);
      expect(at(price - 1)).toBeLessThan(margin);
    }
    expect(lowestScenarioPrice(base, 980_000)).toBeNull();
  });
});

describe("page helpers", () => {
  it("reads a size guide and adds inches", () => {
    const guide = readSizeGuide("Size | Chest\nM | 106\nL | 112-114")!;
    expect(guide.inches).toEqual([
      ["M", "41.5"],
      ["L", "44-45"],
    ]);
    expect(readSizeGuide("Runs large.")).toBeNull();
    expect(readSizeGuide("Size | Chest\nM")).toBeNull();
  });

  it("reads the earnings filters in the shop's time zone", () => {
    const now = Date.parse("2026-12-30T03:00:00Z");
    const plain = readEarningsQuery(new URLSearchParams(), "America/New_York", now);
    expect([plain.from, plain.to]).toEqual(["2026-11-30", "2026-12-29"]);
    expect(new Date(plain.filter.from!).toISOString()).toBe("2026-11-30T05:00:00.000Z");
    expect(plain.previous.to).toBe(plain.filter.from);
    const swapped = readEarningsQuery(
      new URLSearchParams("from=2026-02-10&to=2026-02-01&country=xx&status=odd"),
      "UTC",
      now
    );
    expect([swapped.from, swapped.to]).toEqual(["2026-02-01", "2026-02-10"]);
    expect([swapped.filter.country, swapped.filter.status]).toEqual([undefined, undefined]);
  });
});
