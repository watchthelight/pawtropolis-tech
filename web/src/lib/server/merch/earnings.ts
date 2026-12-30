/**
 * Pawtropolis Tech -- web/src/lib/server/merch/earnings.ts
 * WHAT: The figures of the Earnings page, from the ledger down to a single line.
 * WHY: Every total is a sum of ledger entries that are split over the lines of
 *      their order. The split leaves no cent over, so each view adds up to the
 *      same total. The definitions are in docs/merch/README.md.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { allocate } from "$lib/shared/merch/money";
import { marginOf } from "$lib/shared/merch/pricing";
import { merchDb } from "./db";
import { audit } from "./audit";
import {
  COST_KINDS,
  INVOICE_KINDS,
  KIND_LABELS,
  settle,
  settleByDate,
  settlementState,
  sumUp,
  type LedgerKind,
  type LedgerRow,
  type Totals,
} from "./ledger";
import type { OrderLineRow, OrderRow } from "./orders";
import type { LineSnapshot } from "./quotes";

/** order: everything about the orders paid in the range. activity: what was booked in the range. */
export type Basis = "order" | "activity";

export interface EarningsFilter {
  from: number;
  /** Not included. */
  to: number;
  basis: Basis;
  supplierId?: number;
  country?: string;
  productId?: number;
  variantId?: number;
  status?: "estimated" | "partly" | "final";
}

export interface Share {
  orderId: number;
  orderNumber: string;
  lineId: number;
  packageId: number;
  productId: number;
  variantId: number;
  supplierId: number;
  supplier: string;
  country: string;
  title: string;
  sku: string;
  kind: LedgerKind;
  counts: number;
  at: number;
}

/** What an entry is split by: the thing that caused it. Same weights, same split, every time. */
function weights(row: LedgerRow, lines: OrderLineRow[]): number[] {
  const value = (line: OrderLineRow) => line.unit_price * line.quantity - line.discount;
  if (row.kind === "production") return lines.map((line) => line.unit_cost * line.quantity);
  if (row.kind === "tax" || row.kind === "refund_tax") return lines.map((line) => line.tax);
  if (row.package_id !== null && row.kind !== "supplier_tax")
    return lines.map((line) => line.quantity);
  return lines.map(value);
}

interface OrderBooks {
  order: OrderRow;
  lines: Array<OrderLineRow & { item: LineSnapshot }>;
  rows: LedgerRow[];
  status: "estimated" | "partly" | "final";
}

function loadBooks(filter: EarningsFilter): OrderBooks[] {
  const inRange =
    filter.basis === "order"
      ? "o.paid_at >= @from AND o.paid_at < @to"
      : "o.id IN (SELECT order_id FROM ledger WHERE occurred_at >= @from AND occurred_at < @to)";
  const orders = merchDb()
    .prepare(
      `SELECT o.* FROM orders o WHERE o.paid_at IS NOT NULL AND ${inRange} AND (@country = '' OR o.country = @country) ORDER BY o.paid_at`
    )
    .all({ from: filter.from, to: filter.to, country: filter.country ?? "" }) as OrderRow[];
  const lines = merchDb().prepare("SELECT * FROM order_lines WHERE order_id = ? ORDER BY id");
  const ledger = merchDb().prepare(
    "SELECT * FROM ledger WHERE order_id = ? ORDER BY occurred_at, id"
  );
  return orders
    .map((order) => {
      const rows = ledger.all(order.id) as LedgerRow[];
      return {
        order,
        rows,
        status: settlementState(rows),
        lines: (lines.all(order.id) as OrderLineRow[]).map((line) => ({
          ...line,
          item: JSON.parse(line.snapshot) as LineSnapshot,
        })),
      };
    })
    .filter((books) => !filter.status || books.status === filter.status);
}

function split(books: OrderBooks, filter: EarningsFilter): Share[] {
  const { order, rows } = books;
  const counted =
    filter.basis === "order"
      ? settle(rows)
      : settleByDate(rows).filter(
          (row) => row.occurred_at >= filter.from && row.occurred_at < filter.to
        );
  const shares: Share[] = [];
  for (const row of counted) {
    if (row.counts === 0) continue;
    const lines =
      row.package_id === null
        ? books.lines
        : books.lines.filter((line) => line.package_id === row.package_id);
    const parts = allocate(row.counts, weights(row, lines));
    lines.forEach((line, index) => {
      if (filter.supplierId && line.item.supplierId !== filter.supplierId) return;
      if (filter.productId && line.product_id !== filter.productId) return;
      if (filter.variantId && line.variant_id !== filter.variantId) return;
      shares.push({
        orderId: order.id,
        orderNumber: order.number,
        lineId: line.id,
        packageId: line.package_id,
        productId: line.product_id,
        variantId: line.variant_id,
        supplierId: line.item.supplierId,
        supplier: line.item.supplier,
        country: order.country,
        title: line.item.title,
        sku: line.item.sku,
        kind: row.kind,
        counts: parts[index]!,
        at: filter.basis === "order" ? order.paid_at! : row.occurred_at,
      });
    });
  }
  return shares;
}

export interface Group extends Totals {
  key: string;
  label: string;
  orders: number;
  units: number;
  margin: number | null;
}

function groupBy(
  shares: Share[],
  units: Map<number, number>,
  key: (share: Share) => string,
  label: (share: Share) => string
): Group[] {
  const groups = new Map<string, Share[]>();
  for (const share of shares) groups.set(key(share), [...(groups.get(key(share)) ?? []), share]);
  return [...groups.entries()].map(([name, inside]) => {
    const totals = sumUp(inside);
    return {
      key: name,
      label: label(inside[0]!),
      ...totals,
      margin: marginOf(totals.contribution, totals.netSales),
      orders: new Set(inside.map((share) => share.orderId)).size,
      units: [...new Set(inside.map((share) => share.lineId))].reduce(
        (sum, id) => sum + (units.get(id) ?? 0),
        0
      ),
    };
  });
}

export interface Report {
  totals: Totals & {
    margin: number | null;
    orders: number;
    units: number;
    averageOrder: number | null;
    overhead: number;
    operating: number;
  };
  /** What suppliers will still bill for the orders in view. */
  openSupplierCosts: number;
  days: Array<{ day: string; netSales: number; contribution: number }>;
  products: Group[];
  variants: Group[];
  suppliers: Group[];
  countries: Group[];
  orders: Array<
    Group & { orderId: number; status: OrderBooks["status"]; paidAt: number; country: string }
  >;
  byKind: Array<{ kind: LedgerKind; label: string; amount: number }>;
}

export function report(filter: EarningsFilter, timeZone: string): Report {
  const books = loadBooks(filter);
  const byOrder = new Map(books.map((entry) => [entry.order.id, entry]));
  const shares = books.flatMap((entry) => split(entry, filter));
  // Units count for orders paid in the range, so a refund in a later month sells nothing twice.
  const units = new Map(
    books.flatMap(({ order, lines }) =>
      lines.map(
        (line) =>
          [
            line.id,
            order.paid_at! >= filter.from && order.paid_at! < filter.to ? line.quantity : 0,
          ] as const
      )
    )
  );
  const totals = sumUp(shares);
  const sold = [...new Set(shares.map((share) => share.orderId))].filter((id) => {
    const paid = byOrder.get(id)!.order.paid_at!;
    return paid >= filter.from && paid < filter.to;
  });
  const overhead = merchDb()
    .prepare(
      "SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE voided_at IS NULL AND spent_at >= ? AND spent_at < ?"
    )
    .pluck()
    .get(filter.from, filter.to) as number;
  const largestFirst = (a: Group, b: Group) => b.contribution - a.contribution;
  const dayOf = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days = groupBy(
    shares,
    units,
    (share) => dayOf.format(share.at),
    (share) => dayOf.format(share.at)
  );
  const kinds = new Map<LedgerKind, number>();
  for (const share of shares) kinds.set(share.kind, (kinds.get(share.kind) ?? 0) + share.counts);

  const openSupplierCosts = books.reduce((sum, entry) => {
    const own = split({ ...entry, rows: openEstimates(entry.rows) }, { ...filter, basis: "order" });
    return sum - own.reduce((inner, share) => inner + share.counts, 0);
  }, 0);

  return {
    totals: {
      ...totals,
      margin: marginOf(totals.contribution, totals.netSales),
      orders: sold.length,
      units: [...new Set(shares.map((share) => share.lineId))].reduce(
        (sum, id) => sum + (units.get(id) ?? 0),
        0
      ),
      averageOrder: sold.length > 0 ? Math.round(totals.netSales / sold.length) : null,
      overhead,
      operating: totals.contribution - overhead,
    },
    openSupplierCosts,
    days: days
      .map(({ key, netSales, contribution }) => ({ day: key, netSales, contribution }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    products: groupBy(
      shares,
      units,
      (share) => String(share.productId),
      (share) => share.title
    ).sort(largestFirst),
    variants: groupBy(
      shares,
      units,
      (share) => String(share.variantId),
      (share) => share.sku
    ).sort(largestFirst),
    suppliers: groupBy(
      shares,
      units,
      (share) => String(share.supplierId),
      (share) => share.supplier
    ).sort(largestFirst),
    countries: groupBy(
      shares,
      units,
      (share) => share.country,
      (share) => share.country
    ).sort(largestFirst),
    orders: groupBy(
      shares,
      units,
      (share) => String(share.orderId),
      (share) => share.orderNumber
    )
      .map((group) => {
        const { order, status } = byOrder.get(Number(group.key))!;
        return {
          ...group,
          orderId: order.id,
          status,
          paidAt: order.paid_at!,
          country: order.country,
        };
      })
      .sort((a, b) => b.paidAt - a.paidAt || b.orderId - a.orderId),
    byKind: [...kinds].map(([kind, amount]) => ({ kind, label: KIND_LABELS[kind], amount })),
  };
}

/** Estimates of supplier costs with no bill yet. */
function openEstimates(rows: LedgerRow[]): LedgerRow[] {
  const billed = new Set(
    rows.filter((row) => row.basis === "actual").map((row) => `${row.package_id}/${row.kind}`)
  );
  return rows.filter(
    (row) =>
      row.basis === "estimate" &&
      (INVOICE_KINDS as readonly string[]).includes(row.kind) &&
      !billed.has(`${row.package_id}/${row.kind}`)
  );
}

/** The full account of one order, per line. Its parts add up to the order. */
export function orderBreakdown(order: OrderRow): Group[] {
  const filter: EarningsFilter = {
    from: order.paid_at ?? 0,
    to: (order.paid_at ?? 0) + 1,
    basis: "order",
  };
  const books = loadBooks(filter).find((entry) => entry.order.id === order.id);
  if (!books) return [];
  const units = new Map(books.lines.map((line) => [line.id, line.quantity]));
  return groupBy(
    split(books, filter),
    units,
    (share) => String(share.lineId),
    (share) => `${share.title}, ${share.sku}`
  );
}

/**
 * Money at the payment service and money suppliers will ask for. A payout only
 * moves money that was counted already, so it is no income here or anywhere.
 */
export function cashPosition() {
  const rows = merchDb()
    .prepare("SELECT l.* FROM ledger l ORDER BY l.occurred_at, l.id")
    .all() as LedgerRow[];
  const counted = settle(rows);
  const atService = counted
    .filter(
      (row) =>
        !(COST_KINDS as readonly string[]).includes(row.kind) ||
        row.kind === "processor_fee" ||
        row.kind === "dispute_loss"
    )
    .reduce((sum, row) => sum + row.counts, 0);
  const paidOut = merchDb()
    .prepare("SELECT COALESCE(SUM(amount), 0) FROM payouts WHERE state = 'paid'")
    .pluck()
    .get() as number;
  const byOrder = new Map<number, LedgerRow[]>();
  for (const row of rows) byOrder.set(row.order_id, [...(byOrder.get(row.order_id) ?? []), row]);
  const owed =
    -[...byOrder.values()].flatMap(openEstimates).reduce((sum, row) => sum + row.amount, 0) || 0;
  return {
    pending: atService - paidOut,
    paidOut,
    owedToSuppliers: owed,
    /** Suppliers want their money before the payment service pays out. */
    neededNow: owed,
    payouts: merchDb()
      .prepare("SELECT * FROM payouts ORDER BY arrives_at DESC LIMIT 20")
      .all() as Array<{
      id: string;
      amount: number;
      currency: string;
      state: string;
      arrives_at: number;
    }>,
    lastReconciled: merchDb()
      .prepare("SELECT MAX(created_at) FROM ledger WHERE basis = 'actual'")
      .pluck()
      .get() as number | null,
  };
}

// -- Overhead -----------------------------------------------------------------

export function listExpenses(from: number, to: number) {
  return merchDb()
    .prepare(
      "SELECT * FROM expenses WHERE spent_at >= ? AND spent_at < ? ORDER BY spent_at DESC, id DESC"
    )
    .all(from, to) as Array<{
    id: number;
    spent_at: number;
    category: string;
    amount: number;
    note: string;
    receipt_ref: string;
    actor: string;
    voided_at: number | null;
  }>;
}

export function addExpense(
  expense: { spentAt: number; category: string; amount: number; note: string; receiptRef: string },
  actor: string
): void {
  if (!Number.isSafeInteger(expense.amount) || expense.amount <= 0)
    throw new Error("Enter an amount over zero");
  if (!expense.category.trim()) throw new Error("Choose what it was for");
  const id = merchDb()
    .prepare(
      "INSERT INTO expenses (spent_at, category, amount, note, receipt_ref, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(
      expense.spentAt,
      expense.category.trim(),
      expense.amount,
      expense.note.trim(),
      expense.receiptRef.trim(),
      actor,
      Date.now()
    ).lastInsertRowid;
  audit(actor, "expense.add", "expense", Number(id), { amount: expense.amount });
}

/** A wrong expense stays in the list, crossed out. */
export function voidExpense(id: number, actor: string): void {
  merchDb()
    .prepare("UPDATE expenses SET voided_at = ?, voided_by = ? WHERE id = ? AND voided_at IS NULL")
    .run(Date.now(), actor, id);
  audit(actor, "expense.void", "expense", id);
}
