/**
 * Pawtropolis Tech -- web/src/lib/server/merch/orders.ts
 * WHAT: Orders: place one, book what the payment service reports, ship, refund.
 * WHY: Every message is stored with its ID in the same transaction as its effect,
 *      so a repeat does nothing. Anything that does not fit puts the order on hold
 *      for a person. It is never guessed.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { allocate } from "$lib/shared/merch/money";
import { processingFee } from "$lib/shared/merch/pricing";
import type { Address } from "$lib/shared/merch/countries";
import { audit } from "./audit";
import type { CartLine } from "./cart";
import { merchMode, shopOrigin } from "./config";
import { inTransaction, merchDb } from "./db";
import { toReporting } from "./fx";
import { enqueue } from "./queue";
import { addEntry, entriesOf, INVOICE_KINDS, type InvoiceKind, type LedgerKind } from "./ledger";
import { sendMail } from "./mail";
import { paymentProvider, providerByKey } from "./payments";
import type { PaymentEvent } from "./payments/types";
import { CheckoutError, confirmQuote, getQuote, type LineSnapshot } from "./quotes";
import { feeRule, getSettings, POLICY_PAGES } from "./settings";

const TOKEN_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;

export type PaymentState =
  "pending" | "paid" | "failed" | "expired" | "partly_refunded" | "refunded" | "disputed";
export type PackageState =
  | "awaiting_payment"
  | "ready"
  | "submitting"
  | "submitted"
  | "in_production"
  | "partly_shipped"
  | "shipped"
  | "delivered"
  | "attention"
  | "cancelled";

export interface OrderRow {
  id: number;
  number: string;
  token_expires_at: number;
  revision: number;
  quote_id: string;
  is_test: number;
  email: string;
  address: string;
  country: string;
  currency: string;
  merchandise: number;
  discount: number;
  shipping: number;
  tax: number;
  tax_included: number;
  total: number;
  payment_state: PaymentState;
  hold_reason: string | null;
  created_at: number;
  paid_at: number | null;
}

export interface PackageRow {
  id: number;
  order_id: number;
  supplier_id: number;
  supplier_name: string;
  connector: string;
  position: number;
  external_ref: string;
  method: string;
  method_label: string;
  duties: string;
  shipping_charged: number;
  delivery_from: number | null;
  delivery_to: number | null;
  state: PackageState;
  attention_reason: string | null;
  supplier_order_id: string | null;
  submitted_at: number | null;
}

export interface OrderLineRow {
  id: number;
  order_id: number;
  package_id: number;
  variant_id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  discount: number;
  tax: number;
  unit_cost: number;
  unit_cost_original: number;
  cost_currency: string;
  fx_rate: string | null;
  snapshot: string;
}

export interface ShipmentRow {
  id: number;
  package_id: number;
  carrier: string;
  tracking_number: string;
  tracking_url: string;
  state: "shipped" | "delayed" | "delivered" | "returned" | "lost";
  covers_all: number;
  shipped_at: number;
  updated_at: number;
}

export function getOrder(id: number): OrderRow | null {
  return (
    (merchDb().prepare("SELECT * FROM orders WHERE id = ?").get(id) as OrderRow | undefined) ?? null
  );
}

export function getPackages(orderId: number): PackageRow[] {
  return merchDb()
    .prepare(
      `SELECT p.*, s.name AS supplier_name, s.connector FROM packages p JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.order_id = ? ORDER BY p.position`
    )
    .all(orderId) as PackageRow[];
}

export function getPackage(id: number): PackageRow {
  const row = merchDb()
    .prepare(
      "SELECT p.*, s.name AS supplier_name, s.connector FROM packages p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?"
    )
    .get(id) as PackageRow | undefined;
  if (!row) throw new Error("There is no such package");
  return row;
}

export function getLines(orderId: number): OrderLineRow[] {
  return merchDb()
    .prepare("SELECT * FROM order_lines WHERE order_id = ? ORDER BY id")
    .all(orderId) as OrderLineRow[];
}

export function getShipments(orderId: number): ShipmentRow[] {
  return merchDb()
    .prepare(
      "SELECT s.* FROM shipments s JOIN packages p ON p.id = s.package_id WHERE p.order_id = ? ORDER BY s.id"
    )
    .all(orderId) as ShipmentRow[];
}

/** The link is worked out from a secret in the database, so a later mail can hold it again. */
function orderToken(number: string): string {
  const db = merchDb();
  db.prepare(
    "INSERT INTO merch_meta (key, value) VALUES ('order_link_key', ?) ON CONFLICT DO NOTHING"
  ).run(randomBytes(32).toString("hex"));
  const key = db
    .prepare("SELECT value FROM merch_meta WHERE key = 'order_link_key'")
    .pluck()
    .get() as string;
  return createHmac("sha256", Buffer.from(key, "hex")).update(number).digest("base64url");
}
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function orderLink(number: string): string {
  return `${shopOrigin()}/order/${orderToken(number)}`;
}

export function findByToken(token: string, now = Date.now()): OrderRow | null {
  const row = merchDb()
    .prepare("SELECT * FROM orders WHERE token_hash = ? AND token_expires_at > ?")
    .get(hashToken(token), now);
  return (row as OrderRow | undefined) ?? null;
}

/** What stops the checkout, for the settings page and the shop. Empty means open. */
export function checkoutBlockers(): string[] {
  const settings = getSettings();
  const reasons: string[] = [];
  if (!settings.checkoutOpen) reasons.push("The checkout switch is off");
  if (!paymentProvider()) reasons.push("No payment service is set up");
  if (merchMode() === "live") {
    if (!settings.sellerName || !settings.supportEmail)
      reasons.push("Seller name or support address is missing");
    for (const page of POLICY_PAGES)
      if (!settings.policies[page].approved) reasons.push(`The ${page} page is not approved`);
  }
  return reasons;
}

// No 0, O, 1 or I: a customer reads this to somebody.
const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
function newNumber(): string {
  return `PAW-${Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;
}

/**
 * Makes the order and opens its payment page. Pressing Pay twice gives the same
 * page. An order this browser started before and did not pay is closed.
 */
export async function placeOrder(
  quoteId: string | undefined,
  cart: CartLine[],
  previousToken?: string
): Promise<{ paymentUrl: string; token: string }> {
  if (checkoutBlockers().length > 0)
    throw new CheckoutError("closed", "The checkout is closed at the moment. Your cart is kept.");
  const quote = getQuote(quoteId);
  if (!quote) throw new CheckoutError("stale", "This offer is gone. Enter the address again.");
  if (quote.usedByOrder !== null) {
    const open = merchDb()
      .prepare(
        `SELECT s.url, o.number FROM payment_sessions s JOIN orders o ON o.id = s.order_id
         WHERE s.order_id = ? AND s.state = 'open' AND s.expires_at > ? AND o.payment_state = 'pending'`
      )
      .get(quote.usedByOrder, Date.now()) as { url: string; number: string } | undefined;
    if (open) return { paymentUrl: open.url, token: orderToken(open.number) };
    throw new CheckoutError("stale", "This offer was used already. Check the new total.");
  }
  const previous = previousToken ? findByToken(previousToken) : null;
  if (previous?.payment_state === "pending") await closeOrder(previous.id, "superseded");

  const order = inTransaction(() => {
    // Asked again: another tab may have paid with this offer while the old order was closed.
    if (getQuote(quote.id)?.usedByOrder !== null)
      throw new CheckoutError("stale", "This offer was used already. Check the new total.");
    confirmQuote(quote, cart);
    const number = newNumber();
    const { body } = quote;
    const now = Date.now();
    const included = body.taxMode === "included";
    const lineTax = body.lines.reduce((sum, line) => sum + line.tax, 0);
    const orderId = Number(
      merchDb()
        .prepare(
          `INSERT INTO orders (number, token_hash, token_expires_at, quote_id, is_test, email, address, country, currency,
             merchandise, shipping, tax, tax_included, total, payment_state, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
        )
        .run(
          number,
          hashToken(orderToken(number)),
          now + TOKEN_DAYS * DAY,
          quote.id,
          merchMode() === "test" ? 1 : 0,
          body.email,
          JSON.stringify(body.address),
          body.address.country,
          quote.currency,
          // Booked without tax. The customer's pages show the prices of the lines.
          body.merchandise - (included ? lineTax : 0),
          body.shipping - (included ? body.tax - lineTax : 0),
          body.tax,
          included ? 1 : 0,
          body.total,
          now
        ).lastInsertRowid
    );
    body.packages.forEach((group, index) => {
      const packageId = Number(
        merchDb()
          .prepare(
            `INSERT INTO packages (order_id, supplier_id, position, external_ref, method, method_label, duties, shipping_charged,
               delivery_from, delivery_to, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment')`
          )
          .run(
            orderId,
            group.supplierId,
            index + 1,
            `${number}-${index + 1}`,
            group.chosen.method,
            group.chosen.label,
            group.chosen.duties,
            group.chosen.charge - (included ? group.tax : 0),
            group.deliveryFrom,
            group.deliveryTo
          ).lastInsertRowid
      );
      for (const line of body.lines.filter((candidate) =>
        group.variantIds.includes(candidate.variantId)
      )) {
        merchDb()
          .prepare(
            `INSERT INTO order_lines (order_id, package_id, variant_id, product_id, quantity, unit_price, tax, unit_cost,
               unit_cost_original, cost_currency, fx_rate, snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            orderId,
            packageId,
            line.variantId,
            line.productId,
            line.quantity,
            line.unitPrice,
            line.tax,
            line.unitCost,
            line.unitCostOriginal,
            line.costCurrency,
            line.fxRate,
            JSON.stringify(line.snapshot)
          );
      }
    });
    merchDb().prepare("UPDATE quotes SET used_by_order = ? WHERE id = ?").run(orderId, quote.id);
    return { id: orderId, number, token: orderToken(number) };
  });

  const provider = paymentProvider()!;
  try {
    const session = await provider.createSession({
      orderNumber: order.number,
      orderRevision: 1,
      currency: quote.currency,
      body: quote.body,
      returnUrl: `${shopOrigin()}/order/${order.token}`,
      cancelUrl: `${shopOrigin()}/checkout/review?cancelled=1`,
    });
    merchDb()
      .prepare(
        `INSERT INTO payment_sessions (id, provider, order_id, order_revision, amount, currency, state, url, expires_at, created_at)
         VALUES (?, ?, ?, 1, ?, ?, 'open', ?, ?, ?)`
      )
      .run(
        session.id,
        provider.key,
        order.id,
        quote.body.total,
        quote.currency,
        session.url,
        session.expiresAt,
        Date.now()
      );
    return { paymentUrl: session.url, token: order.token };
  } catch {
    inTransaction(() => {
      merchDb().prepare("UPDATE orders SET payment_state = 'failed' WHERE id = ?").run(order.id);
      merchDb().prepare("UPDATE packages SET state = 'cancelled' WHERE order_id = ?").run(order.id);
      merchDb().prepare("UPDATE quotes SET used_by_order = NULL WHERE id = ?").run(quote.id);
    });
    throw new CheckoutError(
      "payment",
      "The payment service does not answer. Nothing was charged. Try again in a minute."
    );
  }
}

/** Ends an unpaid order. Money that still arrives for it later puts it on hold. */
async function closeOrder(orderId: number, why: "superseded" | "expired"): Promise<void> {
  const open = merchDb()
    .prepare("SELECT id, provider FROM payment_sessions WHERE order_id = ? AND state = 'open'")
    .all(orderId) as Array<{ id: string; provider: string }>;
  for (const session of open) {
    try {
      await providerByKey(session.provider).expireSession(session.id);
    } catch {
      // The page may stay open at the service. The revision below no longer fits it.
    }
  }
  inTransaction(() => {
    const closed = merchDb()
      .prepare(
        "UPDATE orders SET payment_state = 'expired', revision = revision + 1 WHERE id = ? AND payment_state = 'pending'"
      )
      .run(orderId).changes;
    if (closed === 0) return;
    merchDb()
      .prepare("UPDATE payment_sessions SET state = ? WHERE order_id = ? AND state = 'open'")
      .run(why, orderId);
    merchDb().prepare("UPDATE packages SET state = 'cancelled' WHERE order_id = ?").run(orderId);
  });
}

function hold(orderId: number, reason: string): void {
  merchDb()
    .prepare(
      "UPDATE orders SET hold_reason = CASE WHEN hold_reason IS NULL THEN ? ELSE hold_reason || '. ' || ? END WHERE id = ?"
    )
    .run(reason, reason, orderId);
  audit("system", "order.hold", "order", orderId, { reason });
}

export type EventResult = "applied" | "repeated" | "held" | "unknown_payment";

/** Books one message of a payment service. The only way money gets into an order. */
export function applyPaymentEvent(event: PaymentEvent): EventResult {
  return inTransaction(() => {
    const isNew = merchDb()
      .prepare(
        "INSERT INTO event_receipts (provider, event_id, type, result, received_at) VALUES (?, ?, ?, '', ?) ON CONFLICT DO NOTHING"
      )
      .run(event.provider, event.eventId, event.type, Date.now()).changes;
    if (!isNew) return "repeated";
    const result = book(event);
    merchDb()
      .prepare("UPDATE event_receipts SET result = ? WHERE provider = ? AND event_id = ?")
      .run(result, event.provider, event.eventId);
    return result;
  });
}

function orderOfPayment(event: { provider: string }, paymentRef: string): OrderRow | null {
  const id = merchDb()
    .prepare("SELECT order_id FROM payment_sessions WHERE provider = ? AND payment_ref = ?")
    .pluck()
    .get(event.provider, paymentRef) as number | undefined;
  return id === undefined ? null : getOrder(id);
}

function book(event: PaymentEvent): EventResult {
  const db = merchDb();
  if (event.type === "payout") {
    db.prepare(
      `INSERT INTO payouts (id, amount, currency, state, arrives_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET state = excluded.state, arrives_at = excluded.arrives_at
       WHERE payouts.state NOT IN ('paid','failed') OR excluded.state = 'failed'`
    ).run(event.payoutId, event.amount, event.currency, event.state, event.arrivesAt, event.at);
    return "applied";
  }
  if (event.type === "paid") return bookPayment(event);
  if (event.type === "failed" || event.type === "expired") {
    const session = db
      .prepare("SELECT order_id FROM payment_sessions WHERE id = ? AND provider = ?")
      .get(event.sessionId, event.provider) as { order_id: number } | undefined;
    if (!session) return "unknown_payment";
    db.prepare("UPDATE payment_sessions SET state = ? WHERE id = ? AND state = 'open'").run(
      event.type,
      event.sessionId
    );
    const changed = db
      .prepare("UPDATE orders SET payment_state = ? WHERE id = ? AND payment_state = 'pending'")
      .run(event.type, session.order_id).changes;
    if (changed)
      db.prepare("UPDATE packages SET state = 'cancelled' WHERE order_id = ?").run(
        session.order_id
      );
    return "applied";
  }

  const order = orderOfPayment(event, event.paymentRef);
  if (!order) return "unknown_payment";
  const actor = event.provider;
  switch (event.type) {
    case "fee":
      addEntry({
        orderId: order.id,
        kind: "processor_fee",
        amount: -event.fee,
        basis: "actual",
        source: event.provider,
        sourceId: `fee:${event.paymentRef}`,
        actor,
        at: event.at,
      });
      return "applied";
    case "refunded":
      return bookRefund(order, event);
    case "refund_failed": {
      const done = db
        .prepare("SELECT state FROM refunds WHERE provider_id = ?")
        .pluck()
        .get(event.refundId);
      db.prepare(
        "UPDATE refunds SET state = 'failed' WHERE (request_key = ? OR provider_id = ?) AND state = 'requested'"
      ).run(event.requestKey, event.refundId);
      hold(
        order.id,
        done === "done"
          ? "A refund that was booked has failed at the payment service"
          : "A refund has failed at the payment service"
      );
      return "held";
    }
    case "disputed":
      db.prepare("UPDATE orders SET payment_state = 'disputed' WHERE id = ?").run(order.id);
      hold(order.id, "The customer disputes the payment at their bank");
      return "held";
    case "dispute_won":
      setRefundState(order.id);
      audit(actor, "dispute.won", "order", order.id);
      return "applied";
    case "dispute_lost":
      addEntry({
        orderId: order.id,
        kind: "dispute_loss",
        amount: -event.loss,
        basis: "actual",
        source: event.provider,
        sourceId: `dispute:${event.disputeId}`,
        reason: "Lost dispute with its fee",
        actor,
        at: event.at,
      });
      return "applied";
  }
}

function bookPayment(event: Extract<PaymentEvent, { type: "paid" }>): EventResult {
  const db = merchDb();
  const session = db
    .prepare("SELECT * FROM payment_sessions WHERE id = ? AND provider = ?")
    .get(event.sessionId, event.provider) as
    | { order_id: number; order_revision: number; amount: number; currency: string; state: string }
    | undefined;
  if (!session) return "unknown_payment";
  const order = getOrder(session.order_id)!;
  if (session.state === "paid") return "repeated";
  if (order.paid_at !== null) {
    hold(
      order.id,
      `A second payment arrived (${event.paymentRef}). Send it back at the payment service`
    );
    return "held";
  }
  if (event.amount !== order.total || event.currency !== order.currency) {
    hold(
      order.id,
      "The amount paid is not the amount of the order. Check the payment at the payment service"
    );
    return "held";
  }
  const late = order.payment_state !== "pending" || event.orderRevision !== order.revision;
  db.prepare("UPDATE payment_sessions SET state = 'paid', payment_ref = ? WHERE id = ?").run(
    event.paymentRef,
    event.sessionId
  );
  db.prepare("UPDATE orders SET payment_state = 'paid', paid_at = ? WHERE id = ?").run(
    event.at,
    order.id
  );
  db.prepare("UPDATE packages SET state = 'ready' WHERE order_id = ?").run(order.id);
  bookSale(order, event);
  if (late)
    hold(
      order.id,
      "This order was paid after it had ended. Check price and stock, then release it or refund it"
    );
  sendMail("confirmation", getOrder(order.id)!);
  if (event.fee === null)
    enqueue(
      "fetch_fee",
      `fee:${order.id}`,
      { orderId: order.id, paymentRef: event.paymentRef, currency: event.currency },
      60_000
    );
  if (!late && getSettings().automaticOrders) queueSubmissions(order.id);
  return late ? "held" : "applied";
}

function bookSale(order: OrderRow, event: Extract<PaymentEvent, { type: "paid" }>): void {
  const settings = getSettings();
  const quote = getQuote(order.quote_id)!;
  const lines = getLines(order.id);
  const base = { orderId: order.id, actor: "system", at: event.at, source: "sale" };
  addEntry({
    ...base,
    kind: "merchandise",
    amount: order.merchandise,
    basis: "charged",
    sourceId: order.number,
  });
  if (order.discount)
    addEntry({
      ...base,
      kind: "discount",
      amount: -order.discount,
      basis: "charged",
      sourceId: order.number,
    });
  if (order.tax)
    addEntry({ ...base, kind: "tax", amount: order.tax, basis: "charged", sourceId: order.number });
  for (const pack of getPackages(order.id)) {
    const inside = lines.filter((line) => line.package_id === pack.id);
    const chosen = quote.body.packages[pack.position - 1]!.chosen;
    const own = { ...base, packageId: pack.id, sourceId: pack.external_ref };
    addEntry({ ...own, kind: "shipping_charged", amount: pack.shipping_charged, basis: "charged" });
    addEntry({
      ...own,
      kind: "production",
      amount: -inside.reduce((sum, line) => sum + line.unit_cost * line.quantity, 0) || 0,
      basis: "estimate",
    });
    addEntry({ ...own, kind: "shipping_cost", amount: -chosen.cost || 0, basis: "estimate" });
    if (chosen.dutiesCost)
      addEntry({ ...own, kind: "duties", amount: -chosen.dutiesCost, basis: "estimate" });
    // Packaging is our own fixed price, so there is no bill to wait for.
    if (settings.packagingCost)
      addEntry({ ...own, kind: "packaging", amount: -settings.packagingCost, basis: "actual" });
  }
  if (event.fee !== null) {
    addEntry({
      ...base,
      kind: "processor_fee",
      amount: -event.fee,
      basis: "actual",
      source: event.provider,
      sourceId: `fee:${event.paymentRef}`,
    });
  } else {
    addEntry({
      ...base,
      kind: "processor_fee",
      amount: -processingFee(order.total, feeRule(settings, order.country)),
      basis: "estimate",
      sourceId: order.number,
    });
  }
}

export interface RefundParts {
  merchandise: number;
  shipping: number;
  tax: number;
}

/** What was charged and has not gone back yet. Requested refunds count as gone. */
export function refundable(order: OrderRow): RefundParts {
  const gone = merchDb()
    .prepare(
      `SELECT COALESCE(SUM(merchandise), 0) AS merchandise, COALESCE(SUM(shipping), 0) AS shipping, COALESCE(SUM(tax), 0) AS tax
       FROM refunds WHERE order_id = ? AND state <> 'failed'`
    )
    .get(order.id) as RefundParts;
  return {
    merchandise: order.merchandise - order.discount - gone.merchandise,
    shipping: order.shipping - gone.shipping,
    tax: order.tax - gone.tax,
  };
}

function setRefundState(orderId: number): void {
  const order = getOrder(orderId)!;
  const back = merchDb()
    .prepare(
      "SELECT COALESCE(SUM(merchandise + shipping + tax), 0) FROM refunds WHERE order_id = ? AND state = 'done'"
    )
    .pluck()
    .get(orderId) as number;
  const state: PaymentState =
    back === 0 ? "paid" : back >= order.total ? "refunded" : "partly_refunded";
  merchDb().prepare("UPDATE orders SET payment_state = ? WHERE id = ?").run(state, orderId);
}

function bookRefund(
  order: OrderRow,
  event: Extract<PaymentEvent, { type: "refunded" }>
): EventResult {
  const db = merchDb();
  if (
    db.prepare("SELECT 1 FROM refunds WHERE provider_id = ? AND state = 'done'").get(event.refundId)
  )
    return "repeated";
  type Row = RefundParts & { id: number; reason: string; actor: string };
  let refund = db.prepare("SELECT * FROM refunds WHERE request_key = ?").get(event.requestKey) as
    Row | undefined;
  let fits = true;
  if (!refund || refund.merchandise + refund.shipping + refund.tax !== event.amount) {
    // Somebody refunded at the payment service itself. It is split like the rest of the order.
    const left = refundable(order);
    const [merchandise, shipping, tax] = allocate(
      event.amount,
      [left.merchandise, left.shipping, left.tax].map((part) => Math.max(0, part))
    );
    fits = event.amount <= left.merchandise + left.shipping + left.tax;
    refund = db
      .prepare(
        `INSERT INTO refunds (order_id, request_key, merchandise, shipping, tax, reason, state, actor, created_at)
         VALUES (?, ?, ?, ?, ?, 'Refunded at the payment service', 'requested', ?, ?) RETURNING *`
      )
      .get(
        order.id,
        `outside:${event.refundId}`,
        merchandise,
        shipping,
        tax,
        event.provider,
        event.at
      ) as Row;
  }
  db.prepare("UPDATE refunds SET state = 'done', provider_id = ? WHERE id = ?").run(
    event.refundId,
    refund.id
  );
  const base = {
    orderId: order.id,
    basis: "charged" as const,
    source: event.provider,
    sourceId: `refund:${event.refundId}`,
    reason: refund.reason,
    actor: refund.actor,
    at: event.at,
  };
  if (refund.merchandise)
    addEntry({ ...base, kind: "refund_merchandise", amount: -refund.merchandise });
  if (refund.shipping) addEntry({ ...base, kind: "refund_shipping", amount: -refund.shipping });
  if (refund.tax) addEntry({ ...base, kind: "refund_tax", amount: -refund.tax });
  if (order.payment_state !== "disputed") setRefundState(order.id);
  sendMail("refund", getOrder(order.id)!, { key: event.refundId, amount: event.amount });
  if (!fits) {
    hold(order.id, "More was refunded than was left of this order");
    return "held";
  }
  return "applied";
}

/** Sends money back. It does not stop production: that is a separate step. */
export async function requestRefund(
  orderId: number,
  parts: RefundParts,
  reason: string,
  requestKey: string,
  actor: string
): Promise<EventResult | "waiting"> {
  const amount = parts.merchandise + parts.shipping + parts.tax;
  if (!reason.trim()) throw new Error("Write why the money goes back");
  if (!/^[\w-]{8,64}$/.test(requestKey))
    throw new Error("The form is out of date. Open the order again.");
  if (Object.values(parts).some((part) => !Number.isSafeInteger(part) || part < 0) || amount <= 0)
    throw new Error("Enter an amount over zero");
  const payment = inTransaction(() => {
    const order = getOrder(orderId);
    if (!order || order.paid_at === null) throw new Error("This order is not paid");
    const known = merchDb()
      .prepare("SELECT state FROM refunds WHERE request_key = ?")
      .pluck()
      .get(requestKey);
    if (known === "done") return null;
    if (known === undefined) {
      const left = refundable(order);
      for (const part of ["merchandise", "shipping", "tax"] as const) {
        if (parts[part] > left[part])
          throw new Error(
            `There is not that much ${part === "merchandise" ? "item value" : part} left to refund`
          );
      }
      merchDb()
        .prepare(
          `INSERT INTO refunds (order_id, request_key, merchandise, shipping, tax, reason, state, actor, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'requested', ?, ?)`
        )
        .run(
          orderId,
          requestKey,
          parts.merchandise,
          parts.shipping,
          parts.tax,
          reason.trim(),
          actor,
          Date.now()
        );
      audit(actor, "refund.request", "order", orderId, { ...parts });
    }
    return merchDb()
      .prepare(
        "SELECT provider, payment_ref FROM payment_sessions WHERE order_id = ? AND state = 'paid'"
      )
      .get(orderId) as { provider: string; payment_ref: string };
  });
  if (!payment) return "repeated";
  // When this fails nobody knows whether the money moved. The row stays, and the same key asks again safely.
  const events = await providerByKey(payment.provider).refund(
    payment.payment_ref,
    amount,
    requestKey
  );
  if (events.length === 0) return "waiting";
  return events.map(applyPaymentEvent).at(-1)!;
}

export function listRefunds(orderId: number) {
  return merchDb()
    .prepare("SELECT * FROM refunds WHERE order_id = ? ORDER BY id")
    .all(orderId) as Array<
    RefundParts & {
      id: number;
      request_key: string;
      state: string;
      reason: string;
      actor: string;
      created_at: number;
      provider_id: string | null;
    }
  >;
}

export function releaseHold(orderId: number, actor: string): void {
  const order = getOrder(orderId);
  if (!order || order.paid_at === null) throw new Error("Only a paid order can be released");
  merchDb().prepare("UPDATE orders SET hold_reason = NULL WHERE id = ?").run(orderId);
  audit(actor, "order.release", "order", orderId, { reason: order.hold_reason });
}

// -- Packages ---------------------------------------------------------------

/** What may follow what when a person sets the state. Everything may need attention. */
const NEXT: Record<PackageState, PackageState[]> = {
  awaiting_payment: [],
  ready: ["submitted", "cancelled", "attention"],
  submitting: ["attention"],
  submitted: ["in_production", "shipped", "partly_shipped", "cancelled", "attention"],
  in_production: ["shipped", "partly_shipped", "cancelled", "attention"],
  partly_shipped: ["shipped", "attention"],
  shipped: ["delivered", "attention"],
  delivered: ["attention"],
  attention: [
    "ready",
    "submitted",
    "in_production",
    "partly_shipped",
    "shipped",
    "delivered",
    "cancelled",
  ],
  cancelled: [],
};
export const nextStates = (state: PackageState) => NEXT[state];

export function setPackageState(
  id: number,
  state: PackageState,
  actor: string,
  reason?: string
): void {
  inTransaction(() => {
    const pack = getPackage(id);
    if (pack.state === state && state !== "attention") return;
    if (!NEXT[pack.state].includes(state) && state !== pack.state)
      throw new Error(
        `A package that is ${pack.state.replace("_", " ")} cannot become ${state.replace("_", " ")}`
      );
    if (state === "ready" && pack.supplier_order_id)
      throw new Error("The supplier has this order already. Do not send it again");
    merchDb()
      .prepare("UPDATE packages SET state = ?, attention_reason = ? WHERE id = ?")
      .run(state, state === "attention" ? (reason ?? "Needs a look") : null, id);
    if (state === "cancelled") reverseCosts(pack, actor);
    audit(actor, `package.${state}`, "package", id, reason ? { reason } : {});
  });
}

/** True once the supplier has started, as far as the shop has heard. */
function wasProduced(pack: PackageRow): boolean {
  if (["in_production", "partly_shipped", "shipped", "delivered"].includes(pack.state)) return true;
  return (
    merchDb()
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM shipments WHERE package_id = @id) OR EXISTS (SELECT 1 FROM audit_log
           WHERE entity = 'package' AND entity_id = CAST(@id AS TEXT) AND action = 'package.in_production')`
      )
      .pluck()
      .get({ id: pack.id }) === 1
  );
}

/** What cancelling can still reach, in words for the operator. */
export function stopText(pack: PackageRow, canAskToCancel: boolean): string {
  if (pack.state === "cancelled") return "This package is cancelled.";
  if (wasProduced(pack))
    return "Production has started or is done. It cannot be stopped from here, and its costs stay.";
  if (pack.supplier_order_id === null && pack.submitted_at === null)
    return "It is not ordered yet. Cancelling costs nothing.";
  return canAskToCancel
    ? "It is ordered, and production has not been reported. The supplier is asked to stop it."
    : "It is ordered, and production has not been reported. Ask the supplier to stop it first.";
}

/** A package cancelled before production costs nothing. Later, the estimate stays until the bill comes. */
function reverseCosts(pack: PackageRow, actor: string): void {
  if (wasProduced(pack)) return;
  const rows = entriesOf(pack.order_id).filter((row) => row.package_id === pack.id);
  for (const kind of new Set(
    rows.filter((row) => row.basis === "estimate").map((row) => row.kind)
  )) {
    if (rows.some((row) => row.kind === kind && row.basis === "actual")) continue;
    addEntry({
      orderId: pack.order_id,
      packageId: pack.id,
      kind,
      amount: 0,
      basis: "actual",
      source: "cancel",
      sourceId: pack.external_ref,
      reason: "Cancelled before production",
      actor,
      at: Date.now(),
    });
  }
}

/** Why a paid package may not go to its supplier now. Null means it may. */
export function submissionProblem(id: number): string | null {
  const pack = getPackage(id);
  const order = getOrder(pack.order_id)!;
  if (order.payment_state !== "paid")
    return `The payment is ${order.payment_state.replace("_", " ")}`;
  if (order.hold_reason) return `The order is on hold: ${order.hold_reason}`;
  if (pack.supplier_order_id) return "The supplier has this order already";
  for (const line of getLines(order.id).filter((row) => row.package_id === id)) {
    const was = JSON.parse(line.snapshot) as LineSnapshot;
    const now = merchDb()
      .prepare(
        `SELECT sv.external_id, sv.availability, sv.removed_at, sv.cost, sv.currency, sv.design_ref, p.external_id AS product, p.supplier_id,
           s.state AS supplier_state, a.revision, a.approved, v.ready_made
         FROM variants v JOIN source_variants sv ON sv.id = v.source_variant_id JOIN source_products p ON p.id = sv.source_product_id
         JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN artworks a ON a.ref = sv.design_ref WHERE v.id = ?`
      )
      .get(line.variant_id) as {
      external_id: string;
      availability: string;
      removed_at: number | null;
      cost: number | null;
      currency: string;
      design_ref: string;
      product: string;
      supplier_id: number;
      supplier_state: string;
      revision: number | null;
      approved: number | null;
      ready_made: number;
    };
    if (now.supplier_state !== "connected") return `${was.supplier} is disconnected`;
    if (
      now.external_id !== was.sourceVariantId ||
      now.product !== was.sourceProductId ||
      now.supplier_id !== was.supplierId
    )
      return `${was.sku} points to another supplier item than when it was sold`;
    if (now.removed_at !== null || now.availability !== "available")
      return `${was.sku} is not available at the supplier any more`;
    if (
      !now.ready_made &&
      (now.design_ref !== was.designRef ||
        (now.revision ?? 0) !== was.designRevision ||
        !now.approved)
    )
      return `The artwork of ${was.sku} has changed since it was sold`;
    if (
      now.cost === null ||
      now.currency !== line.cost_currency ||
      now.cost > line.unit_cost_original
    )
      return `${was.sku} costs more than when it was sold`;
  }
  return null;
}

export function queueSubmissions(orderId: number): void {
  for (const pack of getPackages(orderId))
    if (pack.state === "ready")
      enqueue("submit_package", `submit:${pack.id}`, { packageId: pack.id, automatic: true });
}

export interface InvoiceAmount {
  kind: InvoiceKind;
  /** The new total for this cost, in cents of the currency. */
  amount: number;
  currency: string;
}

/** Books what the supplier really charged. A later correction is a new entry with the difference. */
export function recordActualCosts(
  packageId: number,
  amounts: InvoiceAmount[],
  receiptRef: string,
  reason: string,
  actor: string,
  key: string = randomBytes(8).toString("hex")
): void {
  if (!receiptRef.trim())
    throw new Error("Enter the invoice number or where the amount comes from");
  inTransaction(() => {
    const pack = getPackage(packageId);
    const rows = entriesOf(pack.order_id).filter(
      (row) => row.package_id === packageId && row.basis === "actual"
    );
    for (const { kind, amount, currency } of amounts) {
      if (!INVOICE_KINDS.includes(kind) || !Number.isSafeInteger(amount) || amount < 0)
        throw new Error("A cost has to be zero or more");
      const cost = toReporting(amount, currency);
      if (!cost)
        throw new Error(`There is no exchange rate for ${currency}. Add one in Settings first`);
      const known = rows.filter((row) => row.kind === kind);
      const booked = known.reduce((sum, row) => sum + row.amount, 0);
      const difference = -cost.amount - booked;
      if (known.length > 0 && difference === 0) continue;
      if (known.length > 0 && !reason.trim())
        throw new Error("This cost was confirmed before. Write in the note why it changes");
      addEntry({
        orderId: pack.order_id,
        packageId,
        kind: kind as LedgerKind,
        amount: difference || 0,
        basis: "actual",
        source: "invoice",
        sourceId: `${packageId}:${key}`,
        original: { amount, currency, rate: cost.rate },
        reason: reason.trim(),
        receiptRef: receiptRef.trim(),
        actor,
        at: Date.now(),
      });
    }
    audit(actor, "costs.record", "package", packageId, {
      kinds: amounts.map((row) => row.kind),
      receipt: receiptRef.trim(),
    });
  });
}

/** Money a supplier gives back, or a cost that belongs to no invoice. */
export function recordAdjustment(
  orderId: number,
  packageId: number | null,
  kind: "supplier_credit" | "other_cost",
  amount: number,
  receiptRef: string,
  reason: string,
  actor: string
): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Enter an amount over zero");
  if (!reason.trim()) throw new Error("Write what this is for");
  if (!receiptRef.trim()) throw new Error("Enter the receipt or where the amount comes from");
  inTransaction(() => {
    if (packageId !== null && getPackage(packageId).order_id !== orderId)
      throw new Error("The package belongs to another order");
    addEntry({
      orderId,
      packageId,
      kind,
      amount: kind === "supplier_credit" ? amount : -amount,
      basis: "actual",
      source: "manual",
      sourceId: randomBytes(8).toString("hex"),
      reason: reason.trim(),
      receiptRef: receiptRef.trim(),
      actor,
      at: Date.now(),
    });
    audit(actor, `costs.${kind}`, "order", orderId, { amount });
  });
}

/** A person placed the order at the supplier and brings its number back. */
export function recordManualOrder(packageId: number, supplierOrderId: string, actor: string): void {
  inTransaction(() => {
    const pack = getPackage(packageId);
    const id = supplierOrderId.trim();
    if (!id || id.length > 100) throw new Error("Enter the supplier's order number");
    if (pack.state !== "ready" && pack.state !== "attention")
      throw new Error("This package is not waiting for an order");
    if (pack.state === "ready") {
      const problem = submissionProblem(packageId);
      if (problem) throw new Error(problem);
    }
    markSubmitted(packageId, id);
    audit(actor, "package.submitted", "package", packageId, { by: "hand" });
  });
}

export function markSubmitted(packageId: number, supplierOrderId: string): void {
  merchDb()
    .prepare(
      "UPDATE packages SET state = 'submitted', supplier_order_id = ?, submitted_at = COALESCE(submitted_at, ?), attention_reason = NULL WHERE id = ?"
    )
    .run(supplierOrderId, Date.now(), packageId);
}

/**
 * The supplier sends the items again. It costs money and is no new sale: the price
 * of the replacement is a cost of the same order, next to the first bill.
 */
export function recordReplacement(
  packageId: number,
  replacement: { supplierOrderId: string; cost: number; receiptRef: string; reason: string },
  actor: string
): void {
  inTransaction(() => {
    const pack = getPackage(packageId);
    const id = replacement.supplierOrderId.trim();
    if (!id || id.length > 100) throw new Error("Enter the supplier's number for the replacement");
    if (!replacement.reason.trim()) throw new Error("Write why it is sent again");
    if (!Number.isSafeInteger(replacement.cost) || replacement.cost < 0)
      throw new Error("A cost has to be zero or more");
    if (
      pack.supplier_order_id === null ||
      !["partly_shipped", "shipped", "delivered", "attention"].includes(pack.state)
    )
      throw new Error("Only a package that was sent can be replaced");
    if (replacement.cost > 0)
      recordAdjustment(
        pack.order_id,
        packageId,
        "other_cost",
        replacement.cost,
        replacement.receiptRef.trim() || id,
        `Replacement ${id}: ${replacement.reason.trim()}`,
        actor
      );
    merchDb()
      .prepare(
        "UPDATE packages SET state = 'submitted', attention_reason = NULL, supplier_order_id = ? WHERE id = ?"
      )
      .run(`${pack.supplier_order_id}, replacement ${id}`, packageId);
    audit(actor, "package.replace", "package", packageId, { reason: replacement.reason.trim() });
  });
}

export function addShipment(
  packageId: number,
  shipment: { carrier: string; number: string; url: string; coversAll: boolean },
  actor: string
): void {
  inTransaction(() => {
    const pack = getPackage(packageId);
    const carrier = shipment.carrier.trim();
    const number = shipment.number.trim();
    if (!carrier || !number) throw new Error("Enter the carrier and the tracking number");
    if (shipment.url && !/^https:\/\/[^\s]+$/.test(shipment.url))
      throw new Error("The tracking link has to start with https://");
    if (
      !["submitted", "in_production", "partly_shipped", "shipped", "attention"].includes(pack.state)
    )
      throw new Error("Only a package the supplier has can ship");
    const now = Date.now();
    const added = merchDb()
      .prepare(
        `INSERT INTO shipments (package_id, carrier, tracking_number, tracking_url, state, covers_all, shipped_at, updated_at)
         VALUES (?, ?, ?, ?, 'shipped', ?, ?, ?) ON CONFLICT DO NOTHING`
      )
      .run(packageId, carrier, number, shipment.url, shipment.coversAll ? 1 : 0, now, now);
    if (added.changes === 0) return;
    merchDb()
      .prepare("UPDATE packages SET state = ?, attention_reason = NULL WHERE id = ?")
      .run(shipment.coversAll ? "shipped" : "partly_shipped", packageId);
    audit(actor, "shipment.add", "package", packageId, { carrier });
    sendMail("shipped", getOrder(pack.order_id)!, {
      key: `${packageId}:${carrier}:${number}`,
      position: pack.position,
    });
  });
}

export function updateShipment(id: number, state: ShipmentRow["state"], actor: string): void {
  inTransaction(() => {
    const shipment = merchDb().prepare("SELECT * FROM shipments WHERE id = ?").get(id) as
      ShipmentRow | undefined;
    if (!shipment) throw new Error("There is no such shipment");
    if (shipment.state === state) return;
    merchDb()
      .prepare("UPDATE shipments SET state = ?, updated_at = ? WHERE id = ?")
      .run(state, Date.now(), id);
    const pack = getPackage(shipment.package_id);
    const all = merchDb()
      .prepare("SELECT state FROM shipments WHERE package_id = ?")
      .pluck()
      .all(pack.id) as string[];
    if (state === "lost" || state === "returned")
      setPackageState(pack.id, "attention", actor, `A parcel was ${state}`);
    else if (
      pack.state === "shipped" &&
      // A lost parcel that was replaced does not hold the package open.
      all.every((value) => ["delivered", "lost", "returned"].includes(value))
    )
      setPackageState(pack.id, "delivered", actor);
    audit(actor, `shipment.${state}`, "shipment", id);
    if (state === "delayed" || state === "delivered")
      sendMail(state, getOrder(pack.order_id)!, { key: `${id}`, position: pack.position });
  });
}

// -- Lists and upkeep -------------------------------------------------------

/** The state of the whole order, worked out from its packages. The one that needs most comes first. */
export function fulfillmentState(states: PackageState[]): PackageState {
  const open = states.filter((state) => state !== "cancelled");
  if (open.length === 0) return "cancelled";
  const all = (...wanted: PackageState[]) => open.every((state) => wanted.includes(state));
  if (open.includes("attention")) return "attention";
  if (all("delivered")) return "delivered";
  if (all("shipped", "delivered")) return "shipped";
  if (open.some((state) => ["partly_shipped", "shipped", "delivered"].includes(state)))
    return "partly_shipped";
  for (const state of ["awaiting_payment", "ready", "submitting", "submitted"] as const)
    if (open.includes(state)) return state;
  return "in_production";
}

const DAYS = (count: number) => Date.now() - count * DAY;
/** Conditions on a package `p`. The overview counts them and the list shows them. */
export const LATE = () =>
  `((p.state IN ('submitting','submitted','in_production') AND p.delivery_to < ${DAYS(1)}) OR (p.state IN ('partly_shipped','shipped') AND p.delivery_to < ${DAYS(5)}))`;
export const UNBILLED = () =>
  `(p.state IN ('shipped','delivered','cancelled') AND p.submitted_at < ${DAYS(14)} AND EXISTS (SELECT 1 FROM ledger l WHERE l.package_id = p.id AND l.kind = 'production')
    AND NOT EXISTS (SELECT 1 FROM ledger l WHERE l.package_id = p.id AND l.kind = 'production' AND l.basis = 'actual'))`;

export const orderCountries = () =>
  merchDb().prepare("SELECT DISTINCT country FROM orders ORDER BY 1").pluck().all() as string[];

export interface OrderFilter {
  state?: string;
  q?: string;
  page?: number;
  supplierId?: number;
  country?: string;
}

export function listOrders(filter: OrderFilter) {
  const where = ["1 = 1"];
  if (filter.state === "open")
    where.push(
      "o.paid_at IS NOT NULL AND EXISTS (SELECT 1 FROM packages p WHERE p.order_id = o.id AND p.state IN ('ready','attention','submitting'))"
    );
  else if (filter.state === "hold") where.push("o.hold_reason IS NOT NULL");
  else if (filter.state === "unpaid") where.push("o.paid_at IS NULL");
  else if (filter.state === "late" || filter.state === "unbilled")
    where.push(
      `EXISTS (SELECT 1 FROM packages p WHERE p.order_id = o.id AND ${filter.state === "late" ? LATE() : UNBILLED()})`
    );
  else if (filter.state === "refund_open")
    where.push(
      "EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = o.id AND r.state = 'requested')"
    );
  else if (filter.state === "refunded")
    where.push("o.payment_state IN ('partly_refunded','refunded')");
  else if (filter.state && filter.state !== "all")
    where.push("EXISTS (SELECT 1 FROM packages p WHERE p.order_id = o.id AND p.state = @state)");
  else if (filter.state !== "all") where.push("o.paid_at IS NOT NULL");
  if (filter.q) where.push("(o.number LIKE @like ESCAPE '\\' OR o.email LIKE @like ESCAPE '\\')");
  if (filter.supplierId)
    where.push(
      "EXISTS (SELECT 1 FROM packages p WHERE p.order_id = o.id AND p.supplier_id = @supplier)"
    );
  if (filter.country) where.push("o.country = @country");
  const values = {
    supplier: filter.supplierId ?? 0,
    country: filter.country ?? "",
    state: filter.state ?? "",
    like: `%${(filter.q ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`,
  };
  const size = 25;
  const page = Math.max(1, filter.page ?? 1);
  const total = merchDb()
    .prepare(`SELECT COUNT(*) FROM orders o WHERE ${where.join(" AND ")}`)
    .pluck()
    .get(values) as number;
  const rows = merchDb()
    .prepare(
      `SELECT o.* FROM orders o WHERE ${where.join(" AND ")} ORDER BY o.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`
    )
    .all(values) as OrderRow[];
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / size)),
    rows: rows.map((order) => ({
      fulfillment: fulfillmentState(getPackages(order.id).map((pack) => pack.state)),
      id: order.id,
      number: order.number,
      country: order.country,
      total: order.total,
      currency: order.currency,
      paymentState: order.payment_state,
      held: order.hold_reason !== null,
      isTest: order.is_test === 1,
      createdAt: order.created_at,
      packages: getPackages(order.id).map((pack) => ({
        supplier: pack.supplier_name,
        state: pack.state,
      })),
    })),
  };
}

/** Closes orders whose payment page has ended, after asking the service one last time. */
export async function closeEndedSessions(now = Date.now()): Promise<void> {
  const ended = merchDb()
    .prepare(
      "SELECT id, provider, order_id FROM payment_sessions WHERE state = 'open' AND expires_at < ? LIMIT 20"
    )
    .all(now - 5 * 60_000) as Array<{ id: string; provider: string; order_id: number }>;
  for (const session of ended) {
    let events: PaymentEvent[];
    try {
      events = await providerByKey(session.provider).lookUp(session.id);
    } catch {
      continue;
    }
    events.forEach(applyPaymentEvent);
    if (getOrder(session.order_id)!.payment_state === "pending")
      await closeOrder(session.order_id, "expired");
  }
}

export function addressOf(order: OrderRow): Address {
  return JSON.parse(order.address) as Address;
}
