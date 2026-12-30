// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/orders.test.ts
 * WHAT: From the payment message to the last cent: booking, refunds, sending to
 *      suppliers, parcels, and the figures on the Earnings page.
 * WHY: Money counts once and a supplier gets an order once, whatever is repeated,
 *      late, lost or out of order.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { merchDb } from "$lib/server/merch/db";
import {
  addExpense,
  cashPosition,
  listExpenses,
  orderBreakdown,
  report,
  voidExpense,
  type EarningsFilter,
} from "$lib/server/merch/earnings";
import { addEntry, entriesOf, settle, settlementState, sumUp } from "$lib/server/merch/ledger";
import { listMails } from "$lib/server/merch/mail";
import {
  addShipment,
  applyPaymentEvent,
  closeEndedSessions,
  getOrder,
  getPackages,
  getShipments,
  listRefunds,
  placeOrder,
  recordActualCosts,
  recordAdjustment,
  recordManualOrder,
  refundable,
  releaseHold,
  requestRefund,
  setPackageState,
  updateShipment,
  type OrderRow,
} from "$lib/server/merch/orders";
import { simulatedEvent } from "$lib/server/merch/payments/simulator";
import { openTasks } from "$lib/server/merch/overview";
import type { PaymentEvent } from "$lib/server/merch/payments/types";
import { openJobs, takeJob } from "$lib/server/merch/queue";
import { buildQuote, saveQuote } from "$lib/server/merch/quotes";
import { saveSettings } from "$lib/server/merch/settings";
import { demoNorth, setSampleScenario } from "$lib/server/merch/suppliers/sample";
import {
  approveSubmission,
  cancelPackage,
  refreshPackage,
  runJobs,
  tick,
} from "$lib/server/merch/worker";
import { ACTOR, address, buy, cartOf, closeShop, place, stockedShop } from "./_shop.js";

const sql = (text: string, ...values: unknown[]) =>
  merchDb()
    .prepare(text)
    .run(...values);
const totals = (order: OrderRow) => sumUp(settle(entriesOf(order.id)));
const paid = (sessionId: string, change: Partial<Extract<PaymentEvent, { type: "paid" }>> = {}) =>
  ({ ...simulatedEvent(sessionId, "paid"), ...change }) as PaymentEvent;
const wholeTime: EarningsFilter = { from: 0, to: Number.MAX_SAFE_INTEGER, basis: "order" };
const state = (order: OrderRow, position = 1) => getPackages(order.id)[position - 1]!.state;
const pack = (order: OrderRow, position = 1) => getPackages(order.id)[position - 1]!.id;

beforeEach(() => {
  stockedShop();
  vi.useRealTimers();
});
afterAll(closeShop);

describe("payment", () => {
  it("books a sale once, with two packages", async () => {
    const { order, sessionId } = await buy({ "N-PINE-M": 1, "S-INK-M": 1 });
    expect(order.payment_state).toBe("paid");
    expect(getPackages(order.id).map((row) => [row.supplier_name, row.state])).toEqual([
      ["Demo North", "ready"],
      ["Demo South", "ready"],
    ]);
    const before = entriesOf(order.id);
    expect(applyPaymentEvent(paid(sessionId))).toBe("repeated");
    expect(applyPaymentEvent(paid(sessionId, { eventId: "another-message" }))).toBe("repeated");
    expect(entriesOf(order.id)).toEqual(before);
    expect(totals(order)).toMatchObject({
      charged: order.total,
      netSales: 7400 + 1900,
      taxHeld: 1209,
    });
    expect(listMails()).toHaveLength(1);
  });

  it("keeps included tax out of the sales", async () => {
    const { order } = await buy({ "S-INK-M": 2 }, address("GB"));
    expect(order.total).toBe(6000 + 1450);
    expect(totals(order)).toMatchObject({
      charged: order.total,
      netSales: order.total - order.tax,
      taxHeld: order.tax,
    });
  });

  it("holds a wrong amount or currency and books nothing", async () => {
    for (const change of [{ amount: 1 }, { currency: "EUR" }]) {
      const { order, sessionId } = await place({ "N-PINE-M": 1 });
      expect(applyPaymentEvent(paid(sessionId, change))).toBe("held");
      expect(getOrder(order.id)).toMatchObject({
        payment_state: "pending",
        hold_reason: expect.stringContaining("amount"),
      });
      expect(entriesOf(order.id)).toEqual([]);
    }
  });

  it("holds an order that was replaced and paid anyway", async () => {
    const first = await place({ "N-PINE-M": 1 });
    const cart = cartOf({ "N-PINE-M": 2 });
    const quote = saveQuote(cart, buildQuote(cart, "buyer@example.com", address()));
    await placeOrder(quote.id, cart, first.token);
    expect(getOrder(first.order.id)!.payment_state).toBe("expired");
    expect(applyPaymentEvent(paid(first.sessionId, { orderRevision: 1 }))).toBe("held");
    const late = getOrder(first.order.id)!;
    expect(late).toMatchObject({
      payment_state: "paid",
      hold_reason: expect.stringContaining("after it had ended"),
    });
    expect(() => approveSubmission(pack(late), ACTOR)).toThrow(/on hold/);
    releaseHold(late.id, ACTOR);
    expect(() => approveSubmission(pack(late), ACTOR)).not.toThrow();
  });

  it("takes failure, expiry and success in any order", async () => {
    const { order, sessionId } = await place({ "N-PINE-M": 1 });
    expect(applyPaymentEvent(simulatedEvent(sessionId, "paid"))).toBe("applied");
    expect(applyPaymentEvent(simulatedEvent(sessionId, "expired"))).toBe("applied");
    expect(getOrder(order.id)!.payment_state).toBe("paid");
    const other = await place({ "N-PINE-M": 1 });
    applyPaymentEvent(simulatedEvent(other.sessionId, "failed"));
    expect(getOrder(other.order.id)!.payment_state).toBe("failed");
    expect(
      applyPaymentEvent({
        ...simulatedEvent(sessionId, "paid"),
        eventId: "x",
        sessionId: "nobody",
      } as PaymentEvent)
    ).toBe("unknown_payment");
  });

  it("closes an order whose payment page has ended", async () => {
    const { order } = await place({ "N-PINE-M": 1 });
    await closeEndedSessions();
    expect(getOrder(order.id)!.payment_state).toBe("pending");
    await closeEndedSessions(Date.now() + 60 * 60_000);
    expect(getOrder(order.id)!.payment_state).toBe("expired");
  });

  it("replaces an estimated fee by the real one", async () => {
    const { order, sessionId } = await place({ "N-PINE-M": 1 });
    applyPaymentEvent(paid(sessionId, { fee: null }));
    const estimate = totals(order).fees;
    expect(estimate).toBeGreaterThan(0);
    expect(openJobs().map((job) => job.kind)).toEqual(["fetch_fee"]);
    applyPaymentEvent({
      type: "fee",
      provider: "simulator",
      eventId: "f1",
      at: Date.now(),
      paymentRef: `simpay_${sessionId}`,
      fee: 321,
    });
    expect(totals(order).fees).toBe(321);
    expect(entriesOf(order.id).filter((row) => row.kind === "processor_fee")).toHaveLength(2);
  });

  it("books a lost dispute and keeps a won one free", async () => {
    const { order, sessionId } = await buy({ "N-PINE-M": 1 });
    const base = {
      provider: "simulator",
      at: Date.now(),
      paymentRef: `simpay_${sessionId}`,
      disputeId: "d1",
    };
    applyPaymentEvent({ ...base, type: "disputed", eventId: "e1", amount: order.total });
    expect(getOrder(order.id)).toMatchObject({
      payment_state: "disputed",
      hold_reason: expect.stringContaining("bank"),
    });
    applyPaymentEvent({ ...base, type: "dispute_won", eventId: "e2" });
    expect(getOrder(order.id)!.payment_state).toBe("paid");
    const before = totals(order).contribution;
    applyPaymentEvent({ ...base, type: "dispute_lost", eventId: "e3", loss: 9000 });
    expect(totals(order).contribution).toBe(before - 9000);
  });
});

describe("the plan's international case, from booking to refund", () => {
  /** $40 item, $10 shipping, $5 tax, $18 production, $12 shipping paid, $2.50 fee. */
  async function planOrder(): Promise<{ order: OrderRow; sessionId: string }> {
    sql("UPDATE variants SET price = 4000");
    sql("UPDATE markets SET tax_ppm = 100000, region_tax = '{}' WHERE country = 'CA'");
    const { order, sessionId } = await place({ "N-PINE-M": 1 });
    expect(order.total).toBe(5500);
    applyPaymentEvent(paid(sessionId, { fee: 250 }));
    return { order: getOrder(order.id)!, sessionId };
  }

  it("gives $17.50, then $16.50, then $8.50, and a repeat changes nothing", async () => {
    const { order } = await planOrder();
    expect(totals(order)).toMatchObject({ charged: 5500, netSales: 5000, contribution: 1750 });
    expect(report(wholeTime, "UTC").totals.margin).toBe(350_000);

    recordActualCosts(
      pack(order),
      [{ kind: "shipping_cost", amount: 1300, currency: "USD" }],
      "INV-1",
      "Carrier surcharge",
      ACTOR
    );
    expect(totals(order).contribution).toBe(1650);
    expect(
      entriesOf(order.id)
        .filter((row) => row.kind === "shipping_cost")
        .map((row) => [row.basis, row.amount])
    ).toEqual([
      ["estimate", -1200],
      ["actual", -1300],
    ]);

    expect(
      await requestRefund(
        order.id,
        { merchandise: 800, shipping: 0, tax: 100 },
        "Misprint",
        "refund-key-1",
        ACTOR
      )
    ).toBe("applied");
    const after = totals(order);
    expect(after).toMatchObject({ netSales: 4200, contribution: 850, taxHeld: 400, refunds: 900 });
    expect(after.charged - after.refunds).toBe(4600);
    expect(report(wholeTime, "UTC").totals.margin! / 10_000).toBeCloseTo(20.24, 2);

    expect(
      await requestRefund(
        order.id,
        { merchandise: 800, shipping: 0, tax: 100 },
        "Misprint",
        "refund-key-1",
        ACTOR
      )
    ).toBe("repeated");
    const refund = listRefunds(order.id)[0]!;
    applyPaymentEvent({
      type: "refunded",
      provider: "simulator",
      eventId: "later",
      at: Date.now(),
      paymentRef: "",
      refundId: refund.provider_id!,
      requestKey: "refund-key-1",
      amount: 900,
    });
    expect(totals(order)).toEqual(after);
    expect(getOrder(order.id)!.payment_state).toBe("partly_refunded");
  });

  it("shows the same sum by order and by day, and counts each change on its day", async () => {
    const { order } = await planOrder();
    const nextMonth = Date.now() + 40 * 86_400_000;
    addEntry({
      orderId: order.id,
      packageId: pack(order),
      kind: "shipping_cost",
      amount: -1300,
      basis: "actual",
      source: "invoice",
      sourceId: "late",
      actor: ACTOR,
      at: nextMonth,
    });
    const all = { ...wholeTime, basis: "activity" as const };
    expect(report(all, "UTC").totals.contribution).toBe(1650);
    expect(report({ ...all, to: nextMonth - 1 }, "UTC").totals.contribution).toBe(1750);
    expect(report({ ...all, from: nextMonth }, "UTC").totals).toMatchObject({
      contribution: -100,
      orders: 0,
      units: 0,
      margin: null,
    });
  });
});

describe("refunds", () => {
  it("never gives back more than was paid", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    const left = refundable(order);
    await expect(
      requestRefund(order.id, { ...left, shipping: left.shipping + 1 }, "x", "refund-key-2", ACTOR)
    ).rejects.toThrow(/not that much/);
    await expect(
      requestRefund(order.id, { merchandise: 0, shipping: 0, tax: 0 }, "x", "refund-key-3", ACTOR)
    ).rejects.toThrow(/over zero/);
    await expect(requestRefund(order.id, left, " ", "refund-key-4", ACTOR)).rejects.toThrow(/why/);
    await requestRefund(order.id, left, "All of it", "refund-key-5", ACTOR);
    expect(getOrder(order.id)!.payment_state).toBe("refunded");
    expect(totals(order)).toMatchObject({ netSales: 0, taxHeld: 0 });
    // Production and fee are still paid: a refund does not bring them back.
    expect(totals(order).contribution).toBeLessThan(-1800);
    await expect(
      requestRefund(order.id, { merchandise: 1, shipping: 0, tax: 0 }, "x", "refund-key-6", ACTOR)
    ).rejects.toThrow();
  });

  it("splits a refund made at the payment service itself", async () => {
    const { order, sessionId } = await buy({ "N-PINE-M": 1 });
    const event: PaymentEvent = {
      type: "refunded",
      provider: "simulator",
      eventId: "o1",
      at: Date.now(),
      paymentRef: `simpay_${sessionId}`,
      refundId: "re_outside",
      requestKey: null,
      amount: 1000,
    };
    expect(applyPaymentEvent(event)).toBe("applied");
    expect(applyPaymentEvent({ ...event, eventId: "o2" })).toBe("repeated");
    expect(totals(order).refunds).toBe(1000);
  });
});

describe("sending to suppliers", () => {
  it("sends a package once and takes the supplier's number", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    const send = vi.spyOn(demoNorth, "submitOrder");
    approveSubmission(pack(order), ACTOR);
    await runJobs();
    expect(getPackages(order.id)[0]).toMatchObject({
      state: "submitted",
      supplier_order_id: expect.stringMatching(/^DN-/),
    });
    expect(() => approveSubmission(pack(order), ACTOR)).toThrow();
    await runJobs();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1]).toMatchObject({
      externalRef: `${order.number}-1`,
      lines: [{ variantId: "002", quantity: 1 }],
    });
  });

  it("asks after a lost answer instead of sending again", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    const send = vi.spyOn(demoNorth, "submitOrder");
    setSampleScenario("unclear_order");
    approveSubmission(pack(order), ACTOR);
    await runJobs();
    expect(state(order)).toBe("submitting");
    sql("UPDATE jobs SET run_at = 0");
    await runJobs();
    expect(state(order)).toBe("submitted");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("goes on after a worker died in the middle", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    approveSubmission(pack(order), ACTOR);
    expect(takeJob()).not.toBeNull();
    expect(takeJob()).toBeNull();
    sql("UPDATE packages SET state = 'submitting'");
    sql("UPDATE jobs SET locked_until = 1");
    await runJobs();
    expect(state(order)).toBe("submitted");
  });

  it("gives up after five outages and asks a person", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    setSampleScenario("outage");
    approveSubmission(pack(order), ACTOR);
    for (let run = 0; run < 6; run++) {
      sql("UPDATE jobs SET run_at = 0");
      await runJobs();
    }
    expect(state(order)).toBe("attention");
    expect(openJobs()[0]).toMatchObject({ state: "review", attempts: 5 });
  });

  it("stops when cost, stock, artwork, payment or supplier changed", async () => {
    const changes: Array<[string, RegExp]> = [
      ["UPDATE source_variants SET cost = cost + 1", /costs more/],
      ["UPDATE source_variants SET availability = 'unavailable'", /not available/],
      ["UPDATE artworks SET revision = revision + 1", /artwork/],
      ["UPDATE source_variants SET external_id = external_id || 'x'", /another supplier item/],
      ["UPDATE suppliers SET state = 'disconnected'", /disconnected/],
      ["UPDATE orders SET payment_state = 'partly_refunded'", /payment is/],
    ];
    for (const [change, reason] of changes) {
      stockedShop();
      const { order } = await buy({ "N-PINE-M": 1 });
      sql(change);
      expect(() => approveSubmission(pack(order), ACTOR)).toThrow(reason);
    }
  });

  it("sends by itself only when the switch is on", async () => {
    const first = await buy({ "N-PINE-M": 1 });
    await tick();
    expect(state(first.order)).toBe("ready");
    saveSettings({ automaticOrders: true }, ACTOR);
    const second = await buy({ "N-PINE-M": 1, "S-INK-M": 1 });
    await tick();
    expect([state(second.order), state(second.order, 2)]).toEqual(["submitted", "attention"]);
  });

  it("walks a package of a supplier with files by hand", async () => {
    const { order } = await buy({ "S-INK-M": 1 });
    expect(() => approveSubmission(pack(order), ACTOR)).toThrow(/takes no orders/);
    expect(() =>
      addShipment(pack(order), { carrier: "Post", number: "1", url: "", coversAll: true }, ACTOR)
    ).toThrow();
    recordManualOrder(pack(order), "SOUTH-77", ACTOR);
    addShipment(
      pack(order),
      { carrier: "Post", number: "T1", url: "https://example.com/T1", coversAll: false },
      ACTOR
    );
    expect(state(order)).toBe("partly_shipped");
    addShipment(pack(order), { carrier: "Post", number: "T2", url: "", coversAll: true }, ACTOR);
    addShipment(pack(order), { carrier: "Post", number: "T2", url: "", coversAll: true }, ACTOR);
    const [one, two] = getShipments(order.id);
    updateShipment(one!.id, "delayed", ACTOR);
    updateShipment(one!.id, "delivered", ACTOR);
    expect(state(order)).toBe("shipped");
    updateShipment(two!.id, "delivered", ACTOR);
    expect(state(order)).toBe("delivered");
    expect(listMails().map((mail) => mail.subject.split(" ").at(-1))).toHaveLength(6);
    updateShipment(two!.id, "lost", ACTOR);
    expect(state(order)).toBe("attention");
    expect(() => setPackageState(pack(order), "ready", ACTOR)).toThrow(/Do not send it again/);
  });

  it("cancels before production and takes the estimated costs back, but no money moves", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    approveSubmission(pack(order), ACTOR);
    await runJobs();
    expect(await refreshPackage(pack(order), ACTOR)).toMatch(/submitted/);
    await cancelPackage(pack(order), ACTOR);
    expect(state(order)).toBe("cancelled");
    expect(totals(order)).toMatchObject({ shippingPaid: 0, refunds: 0 });
    expect(getOrder(order.id)!.payment_state).toBe("paid");
  });
});

describe("earnings", () => {
  it("adds up in every view, to the order and to the cent", async () => {
    await buy({ "N-PINE-M": 2, "N-PINE-XL": 1, "S-INK-M": 3 });
    const { order } = await buy({ "S-INK-M": 1, "N-INK-M": 1 }, address("DE"));
    await buy({ "N-PINE-S": 1 }, address("US"));
    await requestRefund(
      order.id,
      { merchandise: 777, shipping: 111, tax: 33 },
      "Partly",
      "refund-key-7",
      ACTOR
    );
    recordAdjustment(order.id, null, "supplier_credit", 251, "CR-1", "Goodwill", ACTOR);
    recordAdjustment(order.id, pack(order), "other_cost", 99, "R-1", "Relabel", ACTOR);
    const ledger = sumUp(settle(merchDb().prepare("SELECT * FROM ledger").all() as never));
    const view = report(wholeTime, "UTC");
    for (const groups of [
      view.products,
      view.variants,
      view.suppliers,
      view.countries,
      view.orders,
    ]) {
      for (const field of [
        "netSales",
        "contribution",
        "taxHeld",
        "variableCosts",
        "charged",
      ] as const) {
        expect(groups.reduce((sum, group) => sum + group[field], 0)).toBe(ledger[field]);
      }
    }
    expect(view.totals).toMatchObject({ orders: 3, units: 9, contribution: ledger.contribution });
    expect(view.days.reduce((sum, day) => sum + day.contribution, 0)).toBe(ledger.contribution);
    const own = sumUp(settle(entriesOf(order.id)));
    expect(orderBreakdown(order).reduce((sum, line) => sum + line.contribution, 0)).toBe(
      own.contribution
    );
    const parts = view.suppliers.map(
      (group) => report({ ...wholeTime, supplierId: Number(group.key) }, "UTC").totals.contribution
    );
    expect(parts.reduce((a, b) => a + b, 0)).toBe(ledger.contribution);
  });

  it("knows what is still an estimate and what suppliers will bill", async () => {
    const { order } = await buy({ "N-PINE-M": 1 }, address("US"));
    expect(settlementState(entriesOf(order.id))).toBe("partly");
    expect(cashPosition().owedToSuppliers).toBe(1800 + 550);
    recordActualCosts(
      pack(order),
      [
        { kind: "production", amount: 1800, currency: "USD" },
        { kind: "shipping_cost", amount: 500, currency: "USD" },
      ],
      "INV",
      "",
      ACTOR
    );
    expect(settlementState(entriesOf(order.id))).toBe("final");
    expect(cashPosition().owedToSuppliers).toBe(0);
    recordActualCosts(
      pack(order),
      [{ kind: "shipping_cost", amount: 650, currency: "USD" }],
      "INV-2",
      "Corrected",
      ACTOR
    );
    expect(totals(order).shippingPaid).toBe(650);
    expect(() =>
      recordActualCosts(
        pack(order),
        [{ kind: "production", amount: 5, currency: "EUR" }],
        "INV-3",
        "Corrected",
        ACTOR
      )
    ).toThrow(/exchange rate/);
  });

  it("never counts a payout as income", async () => {
    await buy({ "N-PINE-M": 1 });
    const before = report(wholeTime, "UTC").totals;
    const { pending } = cashPosition();
    applyPaymentEvent({
      type: "payout",
      provider: "simulator",
      eventId: "p1",
      at: Date.now(),
      payoutId: "po_1",
      amount: 2000,
      currency: "USD",
      state: "paid",
      arrivesAt: Date.now(),
    });
    expect(report(wholeTime, "UTC").totals).toEqual(before);
    expect(cashPosition()).toMatchObject({ pending: pending - 2000, paidOut: 2000 });
  });

  it("takes overhead off the operating result and keeps a crossed out one", async () => {
    await buy({ "N-PINE-M": 1 });
    addExpense(
      { spentAt: Date.now(), category: "Samples", amount: 500, note: "", receiptRef: "" },
      ACTOR
    );
    const { totals: sum } = report(wholeTime, "UTC");
    expect(sum.operating).toBe(sum.contribution - 500);
    const list = () => listExpenses(0, Number.MAX_SAFE_INTEGER);
    voidExpense(list()[0]!.id, ACTOR);
    expect(report(wholeTime, "UTC").totals.overhead).toBe(0);
    expect(list()).toHaveLength(1);
  });

  it("keeps old orders as they were sold", async () => {
    const { order } = await buy({ "N-PINE-M": 1 });
    const before = totals(order);
    sql("UPDATE source_variants SET cost = 9999");
    sql("UPDATE variants SET price = 1");
    sql("UPDATE products SET title = 'Other'");
    expect(totals(order)).toEqual(before);
    expect(report(wholeTime, "UTC").products[0]!.label).toBe("Pawtropolis Hoodie");
    expect(() => sql("UPDATE ledger SET amount = 0")).toThrow(/never changed/);
    expect(() => sql("DELETE FROM ledger")).toThrow(/never deleted/);
  });
});

describe("what waits for the operator", () => {
  it("names a late package and a bill nobody entered", async () => {
    const { order } = await buy({ "S-INK-M": 1 });
    const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const set = (state: string) =>
      merchDb()
        .prepare(
          "UPDATE packages SET state = ?, submitted_at = ?, delivery_to = ? WHERE order_id = ?"
        )
        .run(state, old, old, order.id);
    const says = () =>
      openTasks()
        .map((task) => task.text)
        .join("; ");
    set("in_production");
    expect(says()).toContain("1 package should have arrived by now");
    set("shipped");
    expect(says()).toContain("1 package was ordered two weeks ago and its bill is not entered");
  });
});
