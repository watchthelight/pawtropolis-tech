// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { randomUUID } from "node:crypto";
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { orderBreakdown } from "$lib/server/merch/earnings";
import { amount, attempt, flag, id, optionalAmount, text } from "$lib/server/merch/form";
import {
  entriesOf,
  INVOICE_KINDS,
  KIND_LABELS,
  settle,
  settlementState,
  sumUp,
} from "$lib/server/merch/ledger";
import {
  addressOf,
  addShipment,
  fulfillmentState,
  getLines,
  getOrder,
  getPackage,
  getPackages,
  getShipments,
  listRefunds,
  nextStates,
  orderLink,
  recordActualCosts,
  recordAdjustment,
  recordManualOrder,
  recordReplacement,
  refundable,
  releaseHold,
  requestRefund,
  setPackageState,
  stopText,
  submissionProblem,
  updateShipment,
  type PackageState,
  type ShipmentRow,
} from "$lib/server/merch/orders";
import type { LineSnapshot } from "$lib/server/merch/quotes";
import {
  approveSubmission,
  cancelPackage,
  canSubmit,
  refreshPackage,
  runJobs,
} from "$lib/server/merch/worker";
import { connectorFor } from "$lib/server/merch/suppliers";
import { isCurrency } from "$lib/shared/merch/money";
import { marginOf } from "$lib/shared/merch/pricing";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params }) => {
  requireMerch(locals);
  const order = getOrder(Number(params.id));
  if (!order) error(404, "There is no such order");
  const lines = getLines(order.id).map((line) => ({
    ...line,
    item: JSON.parse(line.snapshot) as LineSnapshot,
  }));
  const shipments = getShipments(order.id);
  const entries = entriesOf(order.id);
  const totals = sumUp(settle(entries));
  return {
    order: {
      id: order.id,
      number: order.number,
      email: order.email,
      isTest: order.is_test === 1,
      country: order.country,
      merchandise: order.merchandise,
      discount: order.discount,
      shipping: order.shipping,
      tax: order.tax,
      taxIncluded: order.tax_included === 1,
      total: order.total,
      paymentState: order.payment_state,
      hold: order.hold_reason,
      createdAt: order.created_at,
      paidAt: order.paid_at,
    },
    fulfillment: fulfillmentState(getPackages(order.id).map((pack) => pack.state)),
    address: addressOf(order),
    link: orderLink(order.number),
    packages: getPackages(order.id).map((pack) => {
      const connector = connectorFor(pack.connector);
      return {
        ...pack,
        lines: lines.filter((line) => line.package_id === pack.id),
        shipments: shipments.filter((shipment) => shipment.package_id === pack.id),
        next: nextStates(pack.state),
        automatic: canSubmit(pack),
        canAsk: connector.getOrder !== undefined,
        stop: stopText(pack, connector.cancelOrder !== undefined),
        problem: pack.state === "ready" ? submissionProblem(pack.id) : null,
      };
    }),
    entries: settle(entries).map((entry) => ({ ...entry, label: KIND_LABELS[entry.kind] })),
    totals: { ...totals, margin: marginOf(totals.contribution, totals.netSales) },
    settlement: settlementState(entries),
    breakdown: orderBreakdown(order),
    refunds: listRefunds(order.id),
    refundable: refundable(order),
    refundKey: randomUUID(),
    invoiceKinds: INVOICE_KINDS.map((key) => ({ key, label: KIND_LABELS[key] })),
  };
};

type Event = Parameters<NonNullable<Actions[string]>>[0];
const act =
  (work: (form: FormData, orderId: number, actor: string) => string | Promise<string>) =>
  async (event: Event) => {
    const actor = requireMerch(event.locals).id;
    const form = await event.request.formData();
    return attempt(() => work(form, Number(event.params.id), actor));
  };
/** The package has to belong to the order on the page. */
const packageOf = (form: FormData, orderId: number) => {
  const pack = getPackage(id(form, "package"));
  if (pack.order_id !== orderId) throw new Error("The package belongs to another order");
  return pack;
};

export const actions: Actions = {
  release: act((_form, order, actor) => {
    releaseHold(order, actor);
    return "The hold is lifted";
  }),
  approve: act(async (form, order, actor) => {
    const pack = packageOf(form, order);
    approveSubmission(pack.id, actor);
    await runJobs();
    const now = getPackage(pack.id);
    return now.state === "attention"
      ? `Sent, but it needs a look: ${now.attention_reason}`
      : now.supplier_order_id
        ? `${pack.supplier_name} has the order: ${now.supplier_order_id}`
        : "Waiting to be sent. The shop tries again by itself.";
  }),
  manual: act((form, order, actor) => {
    recordManualOrder(packageOf(form, order).id, text(form, "supplierOrder", 100), actor);
    return "Order number saved";
  }),
  refresh: act((form, order, actor) => refreshPackage(packageOf(form, order).id, actor)),
  cancel: act((form, order, actor) => cancelPackage(packageOf(form, order).id, actor)),
  state: act((form, order, actor) => {
    setPackageState(
      packageOf(form, order).id,
      text(form, "state") as PackageState,
      actor,
      text(form, "reason", 300) || undefined
    );
    return "State changed";
  }),
  ship: act((form, order, actor) => {
    addShipment(
      packageOf(form, order).id,
      {
        carrier: text(form, "carrier", 60),
        number: text(form, "number", 100),
        url: text(form, "url", 500),
        coversAll: flag(form, "coversAll"),
      },
      actor
    );
    return "Shipment saved. The customer gets a mail.";
  }),
  shipment: act((form, order, actor) => {
    const shipment = getShipments(order).find((row) => row.id === id(form, "shipment"));
    const state = text(form, "state") as ShipmentRow["state"];
    if (!shipment || !["shipped", "delayed", "delivered", "returned", "lost"].includes(state))
      throw new Error("There is no such shipment");
    updateShipment(shipment.id, state, actor);
    return "Shipment changed";
  }),
  costs: act((form, order, actor) => {
    const pack = packageOf(form, order);
    const currency = text(form, "currency").toUpperCase() || "USD";
    if (!isCurrency(currency)) throw new Error("This currency is not known");
    const amounts = INVOICE_KINDS.flatMap((kind) => {
      const value = optionalAmount(form, kind, KIND_LABELS[kind], currency);
      return value === null ? [] : [{ kind, amount: value, currency }];
    });
    if (amounts.length === 0) throw new Error("Enter at least one amount");
    recordActualCosts(
      pack.id,
      amounts,
      text(form, "receipt", 200),
      text(form, "reason", 300),
      actor,
      text(form, "key", 64) || undefined
    );
    return "Costs saved. The estimate stays visible below.";
  }),
  replace: act((form, order, actor) => {
    recordReplacement(
      packageOf(form, order).id,
      {
        supplierOrderId: text(form, "supplierOrder", 100),
        cost: optionalAmount(form, "cost", "Cost") ?? 0,
        receiptRef: text(form, "receipt", 200),
        reason: text(form, "reason", 300),
      },
      actor
    );
    return "The replacement is booked. Add its tracking when it is on the way.";
  }),
  adjust: act((form, order, actor) => {
    const kind = text(form, "kind");
    if (kind !== "supplier_credit" && kind !== "other_cost") throw new Error("Choose what it is");
    recordAdjustment(
      order,
      form.get("package") ? packageOf(form, order).id : null,
      kind,
      amount(form, "amount", "Amount"),
      text(form, "receipt", 200),
      text(form, "reason", 300),
      actor
    );
    return "Saved";
  }),
  refund: act(async (form, order, actor) => {
    if (!flag(form, "sure")) throw new Error("Tick the box to confirm the refund");
    const part = (name: string, label: string) => optionalAmount(form, name, label) ?? 0;
    const result = await requestRefund(
      order,
      {
        merchandise: part("merchandise", "Items"),
        shipping: part("shipping", "Shipping"),
        tax: part("tax", "Tax"),
      },
      text(form, "reason", 300),
      text(form, "key", 64),
      actor
    );
    return result === "waiting"
      ? "The refund is requested. It counts when the payment service confirms it."
      : "Refunded";
  }),
};
