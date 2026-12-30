// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/safety.test.ts
 * WHAT: Cases in which the shop could order twice, charge twice, lose a cost or
 *      show something too early.
 * WHY: Each of these was once wrong. A review before the first pull request found them.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { recentAudit } from "$lib/server/merch/audit";
import { connectSample, decideChanges, openChanges, syncSupplier } from "$lib/server/merch/catalog";
import { merchDb } from "$lib/server/merch/db";
import { entriesOf, settle, sumUp } from "$lib/server/merch/ledger";
import {
  addShipment,
  fulfillmentState,
  getPackages,
  getShipments,
  listOrders,
  placeOrder,
  recordActualCosts,
  recordAdjustment,
  recordManualOrder,
  recordReplacement,
  setPackageState,
  stopText,
  updateShipment,
  type OrderRow,
} from "$lib/server/merch/orders";
import { openTasks } from "$lib/server/merch/overview";
import {
  addImage,
  allowBelowFloor,
  getImages,
  getVariant,
  isSellable,
  moveImage,
  setPrices,
  setReadyMade,
  variantIssues,
} from "$lib/server/merch/products";
import { buildQuote, saveQuote } from "$lib/server/merch/quotes";
import { saveSettings } from "$lib/server/merch/settings";
import { shopProduct, shopProducts } from "$lib/server/merch/storefront";
import { demoNorth, setSampleScenario } from "$lib/server/merch/suppliers/sample";
import { approveSubmission, cancelPackage, runJobs } from "$lib/server/merch/worker";
import { ACTOR, address, buy, cartOf, closeShop, place, sku, stockedShop } from "./_shop.js";

const sql = (text: string) => merchDb().prepare(text).run();
const pack = (order: OrderRow, position = 1) => getPackages(order.id)[position - 1]!;
const totals = (order: OrderRow) => sumUp(settle(entriesOf(order.id)));
const parcel = (number: string) => ({ carrier: "Post", number, url: "", coversAll: true });
let ids: { hoodie: number; tee: number };

beforeEach(() => {
  vi.restoreAllMocks();
  ids = stockedShop();
});
afterAll(closeShop);

describe("ordering", () => {
  it("asks the supplier before it sends again, also after a person said ready", async () => {
    const send = vi.spyOn(demoNorth, "submitOrder");
    const { order } = await buy({ "N-PINE-M": 1 });
    setSampleScenario("unclear_order");
    approveSubmission(pack(order).id, ACTOR);
    await runJobs();
    setSampleScenario("outage");
    for (let run = 0; run < 6; run++) {
      sql("UPDATE jobs SET run_at = 0");
      await runJobs();
    }
    expect(pack(order).state).toBe("attention");
    setPackageState(pack(order).id, "ready", ACTOR);
    setSampleScenario("normal");
    approveSubmission(pack(order).id, ACTOR);
    await runJobs();
    expect(pack(order).state).toBe("submitted");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("asks before it cancels a package whose answer was lost", async () => {
    const stop = vi.spyOn(demoNorth, "cancelOrder");
    const { order } = await buy({ "N-PINE-M": 1 });
    setSampleScenario("unclear_order");
    approveSubmission(pack(order).id, ACTOR);
    await runJobs();
    setPackageState(pack(order).id, "attention", ACTOR);
    setSampleScenario("normal");
    await cancelPackage(pack(order).id, ACTOR);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(pack(order).state).toBe("cancelled");
  });

  it("stops a waiting automatic order when the switch goes off, but not one a person sent", async () => {
    const send = vi.spyOn(demoNorth, "submitOrder");
    saveSettings({ automaticOrders: true }, ACTOR);
    const { order } = await buy({ "N-PINE-M": 1 });
    saveSettings({ automaticOrders: false }, ACTOR);
    await runJobs();
    expect(pack(order).state).toBe("ready");
    expect(send).not.toHaveBeenCalled();
    approveSubmission(pack(order).id, ACTOR);
    await runJobs();
    expect(pack(order).state).toBe("submitted");
  });

  it("makes one order from one offer, also when Pay arrives twice at once", async () => {
    const first = await place({ "N-PINE-M": 1 });
    const cart = cartOf({ "N-PINE-S": 1 });
    const quote = saveQuote(cart, buildQuote(cart, "buyer@example.com", address()));
    const results = await Promise.allSettled([
      placeOrder(quote.id, cart, first.token),
      placeOrder(quote.id, cart, first.token),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      merchDb().prepare("SELECT COUNT(*) FROM orders WHERE quote_id = ?").pluck().get(quote.id)
    ).toBe(1);
  });
});

describe("costs", () => {
  it("keeps the costs of a package that was made, and drops them for one that was not", async () => {
    const lost = (await buy({ "S-INK-M": 1 })).order;
    const before = totals(lost).variableCosts;
    recordManualOrder(pack(lost).id, "S-1", ACTOR);
    addShipment(pack(lost).id, parcel("T1"), ACTOR);
    updateShipment(getShipments(lost.id)[0]!.id, "lost", ACTOR);
    expect(stopText(pack(lost), false)).toMatch(/cannot be stopped/);
    setPackageState(pack(lost).id, "cancelled", ACTOR);
    expect(totals(lost).variableCosts).toBe(before);

    const early = (await buy({ "S-INK-M": 1 })).order;
    expect(stopText(pack(early), false)).toMatch(/costs nothing/);
    setPackageState(pack(early).id, "cancelled", ACTOR);
    expect(totals(early).variableCosts).toBeLessThan(before);
  });

  it("books a replacement as a cost and no sale, and the package can arrive", async () => {
    const { order } = await buy({ "S-INK-M": 1 });
    const change = { supplierOrderId: "S-2", cost: 1400, receiptRef: "INV-9", reason: "Lost" };
    expect(() => recordReplacement(pack(order).id, change, ACTOR)).toThrow(/was sent/);
    recordManualOrder(pack(order).id, "S-1", ACTOR);
    addShipment(pack(order).id, parcel("T1"), ACTOR);
    updateShipment(getShipments(order.id)[0]!.id, "lost", ACTOR);
    const before = totals(order);
    recordReplacement(pack(order).id, change, ACTOR);
    expect(totals(order)).toMatchObject({
      netSales: before.netSales,
      contribution: before.contribution - 1400,
    });
    expect(pack(order)).toMatchObject({
      state: "submitted",
      supplier_order_id: "S-1, replacement S-2",
    });
    addShipment(pack(order).id, parcel("T2"), ACTOR);
    updateShipment(getShipments(order.id)[1]!.id, "delivered", ACTOR);
    expect(pack(order).state).toBe("delivered");
    // The bill for the first one still counts as the first bill.
    recordActualCosts(
      pack(order).id,
      [{ kind: "production", amount: 1200, currency: "USD" }],
      "INV-1",
      "",
      ACTOR
    );
    expect(entriesOf(order.id).filter((row) => row.kind === "other_cost")).toHaveLength(1);
  });

  it("wants a receipt, and a reason for a correction", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    const bill = (amount: number, receipt: string, reason: string) =>
      recordActualCosts(
        pack(order).id,
        [{ kind: "production", amount, currency: "USD" }],
        receipt,
        reason,
        ACTOR
      );
    expect(() => bill(1800, " ", "")).toThrow(/invoice number/);
    bill(1800, "INV-1", "");
    expect(() => bill(1900, "INV-1", "")).toThrow(/why it changes/);
    expect(() =>
      recordAdjustment(order.id, null, "supplier_credit", 5, "", "Goodwill", ACTOR)
    ).toThrow(/receipt/);
  });
});

describe("the shop", () => {
  it("keeps a new picture inside until it has a text and we may use it", () => {
    for (const [alt, rights] of [
      ["", true],
      ["A tee", false],
    ] as const)
      addImage(
        ids.tee,
        {
          file: `${"b".repeat(32)}.webp`,
          width: 9,
          height: 9,
          alt,
          rights,
          sample: false,
        },
        ACTOR
      );
    expect(getImages(ids.tee)).toHaveLength(3);
    expect(shopProduct("pawtropolis-tee")!.images).toHaveLength(1);
    expect(shopProducts().every((card) => card.image?.file.startsWith("a"))).toBe(true);
  });

  it("sells a blank only when somebody said that it needs no print", () => {
    sql("UPDATE source_products SET kind = 'blank' WHERE title = 'Pawtropolis Tee'");
    expect(isSellable(getVariant(sku("S-INK-M"))!)).toBe(false);
    setReadyMade(sku("S-INK-M"), true, ACTOR);
    expect(isSellable(getVariant(sku("S-INK-M"))!)).toBe(true);
  });

  it("asks again when an item with a price exception gets dearer", async () => {
    const supplier = connectSample("demo-north", ACTOR);
    const xl = sku("N-PINE-XL");
    setPrices([{ variantId: xl, price: 2300 }], "Clearance", ACTOR);
    allowBelowFloor(xl, "Last ones", ACTOR);
    expect(isSellable(getVariant(xl)!)).toBe(true);
    setSampleScenario("cost_rise");
    await syncSupplier(supplier.id, ACTOR);
    const floor = () => variantIssues(getVariant(xl)!).some((issue) => issue.key === "floor");
    expect(floor()).toBe(true);
    decideChanges(
      openChanges().map((change) => change.id),
      "accepted",
      ACTOR
    );
    expect(floor()).toBe(true);
    expect(openTasks().map((task) => task.text)).toContain(
      "1 price in the shop is under the margin floor"
    );
  });
});

describe("lists and log", () => {
  it("works out the state of an order from its packages", () => {
    expect(fulfillmentState(["shipped", "ready"])).toBe("partly_shipped");
    expect(fulfillmentState(["delivered", "cancelled"])).toBe("delivered");
    expect(fulfillmentState(["delivered", "attention"])).toBe("attention");
    expect(fulfillmentState(["submitted", "ready"])).toBe("ready");
    expect(fulfillmentState(["in_production", "in_production"])).toBe("in_production");
    expect(fulfillmentState(["cancelled"])).toBe("cancelled");
  });

  it("filters orders by supplier and country", async () => {
    await buy({ "N-PINE-M": 1 }, address("US"));
    await buy({ "N-PINE-M": 1, "S-INK-M": 1 }, address("DE"));
    const south = merchDb()
      .prepare("SELECT id FROM suppliers WHERE name LIKE '%South%'")
      .pluck()
      .get() as number;
    expect(listOrders({}).total).toBe(2);
    expect(listOrders({ supplierId: south }).total).toBe(1);
    expect(listOrders({ country: "US" }).total).toBe(1);
    expect(listOrders({ supplierId: south, country: "US" }).total).toBe(0);
  });

  it("logs each change, without the support address", () => {
    saveSettings({ supportEmail: "someone@example.com" }, ACTOR);
    addImage(
      ids.tee,
      { file: "c.webp", width: 9, height: 9, alt: "x", rights: true, sample: false },
      ACTOR
    );
    moveImage(ids.tee, getImages(ids.tee)[1]!.id, -1, ACTOR);
    const log = recentAudit();
    expect(log.map((row) => row.action)).toEqual(
      expect.arrayContaining(["settings.change", "image.move", "price.change"])
    );
    expect(JSON.stringify(log)).not.toContain("someone@example.com");
  });
});
