/**
 * Pawtropolis Tech -- web/src/lib/server/merch/ledger.ts
 * WHAT: The money entries of an order. They are added, never changed or deleted.
 * WHY: An estimate stays visible after the real number arrives. Income is a plus,
 *      a cost is a minus. For one cost of one package the actual entries replace
 *      the estimates, so nothing counts twice.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchDb } from "./db";

export const INCOME_KINDS = [
  "merchandise",
  "discount",
  "shipping_charged",
  "refund_merchandise",
  "refund_shipping",
] as const;
export const TAX_KINDS = ["tax", "refund_tax"] as const;
export const COST_KINDS = [
  "production",
  "shipping_cost",
  "packaging",
  "supplier_tax",
  "duties",
  "processor_fee",
  "fx_cost",
  "other_cost",
  "dispute_loss",
  "supplier_credit",
] as const;
export type LedgerKind =
  (typeof INCOME_KINDS)[number] | (typeof TAX_KINDS)[number] | (typeof COST_KINDS)[number];

export const KIND_LABELS: Record<LedgerKind, string> = {
  merchandise: "Items",
  discount: "Discount",
  shipping_charged: "Shipping charged",
  refund_merchandise: "Refund, items",
  refund_shipping: "Refund, shipping",
  tax: "Tax collected",
  refund_tax: "Refund, tax",
  production: "Production",
  shipping_cost: "Shipping paid",
  packaging: "Packaging",
  supplier_tax: "Supplier tax",
  duties: "Import duties",
  processor_fee: "Payment fee",
  fx_cost: "Currency exchange",
  other_cost: "Other cost",
  dispute_loss: "Lost dispute",
  supplier_credit: "Supplier credit",
};

/** Costs a supplier bills per package. These can be entered by hand from an invoice. */
export const INVOICE_KINDS = ["production", "shipping_cost", "supplier_tax", "duties"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export interface LedgerRow {
  id: number;
  order_id: number;
  package_id: number | null;
  kind: LedgerKind;
  amount: number;
  basis: "charged" | "estimate" | "actual";
  source: string;
  source_id: string;
  original_amount: number | null;
  original_currency: string | null;
  fx_rate: string | null;
  reason: string;
  receipt_ref: string;
  actor: string;
  occurred_at: number;
  created_at: number;
}

export interface NewEntry {
  orderId: number;
  packageId?: number | null;
  kind: LedgerKind;
  amount: number;
  basis: LedgerRow["basis"];
  source: string;
  sourceId: string;
  original?: { amount: number; currency: string; rate: string | null };
  reason?: string;
  receiptRef?: string;
  actor: string;
  at: number;
}

/** False when the same entry is there already. */
export function addEntry(entry: NewEntry): boolean {
  return (
    merchDb()
      .prepare(
        `INSERT INTO ledger (order_id, package_id, kind, amount, basis, source, source_id, original_amount, original_currency,
           fx_rate, reason, receipt_ref, actor, occurred_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (source, source_id, kind) DO NOTHING`
      )
      .run(
        entry.orderId,
        entry.packageId ?? null,
        entry.kind,
        entry.amount,
        entry.basis,
        entry.source,
        entry.sourceId,
        entry.original?.amount ?? null,
        entry.original?.currency ?? null,
        entry.original?.rate ?? null,
        entry.reason ?? "",
        entry.receiptRef ?? "",
        entry.actor,
        entry.at,
        Date.now()
      ).changes === 1
  );
}

export function entriesOf(orderId: number): LedgerRow[] {
  return merchDb()
    .prepare("SELECT * FROM ledger WHERE order_id = ? ORDER BY occurred_at, id")
    .all(orderId) as LedgerRow[];
}

const groupKey = (row: LedgerRow) => `${row.order_id}/${row.package_id ?? ""}/${row.kind}`;

export interface CountedRow extends LedgerRow {
  /** What the entry adds to the result. Zero for an estimate that was replaced. */
  counts: number;
}

/** For the total of an order: a group with actual entries ignores its estimates. */
export function settle(rows: LedgerRow[]): CountedRow[] {
  const actual = new Set(rows.filter((row) => row.basis === "actual").map(groupKey));
  return rows.map((row) => ({
    ...row,
    counts: row.basis === "estimate" && actual.has(groupKey(row)) ? 0 : row.amount,
  }));
}

/**
 * For a view by date: the estimate counts on its own day, and the first actual
 * entry of the group brings only the difference. Over all days it adds up to
 * the same as settle().
 */
export function settleByDate(rows: LedgerRow[]): CountedRow[] {
  const estimates = new Map<string, number>();
  for (const row of rows) {
    if (row.basis === "estimate")
      estimates.set(groupKey(row), (estimates.get(groupKey(row)) ?? 0) + row.amount);
  }
  const corrected = new Set<string>();
  return rows.map((row) => {
    const key = groupKey(row);
    if (row.basis !== "actual" || corrected.has(key)) return { ...row, counts: row.amount };
    corrected.add(key);
    return { ...row, counts: row.amount - (estimates.get(key) ?? 0) };
  });
}

export interface Totals {
  charged: number;
  netSales: number;
  taxHeld: number;
  variableCosts: number;
  contribution: number;
  fees: number;
  refunds: number;
  shippingCollected: number;
  shippingPaid: number;
}

const has = (kinds: readonly string[], kind: string) => kinds.includes(kind);

export function sumUp(rows: Array<{ kind: LedgerKind; counts: number }>): Totals {
  const sum = (kinds: readonly string[]) =>
    rows.reduce((total, row) => total + (has(kinds, row.kind) ? row.counts : 0), 0);
  const netSales = sum(INCOME_KINDS);
  const costs = sum(COST_KINDS);
  return {
    charged: sum(["merchandise", "discount", "shipping_charged", "tax"]),
    netSales,
    taxHeld: sum(TAX_KINDS),
    variableCosts: -costs || 0,
    contribution: netSales + costs,
    fees: -sum(["processor_fee"]) || 0,
    refunds: -sum(["refund_merchandise", "refund_shipping", "refund_tax"]) || 0,
    shippingCollected: sum(["shipping_charged", "refund_shipping"]),
    shippingPaid: -sum(["shipping_cost"]) || 0,
  };
}

/** How far the costs of an order are confirmed. */
export function settlementState(rows: LedgerRow[]): "estimated" | "partly" | "final" {
  const groups = new Map<string, boolean>();
  for (const row of rows) {
    if (row.basis === "charged") continue;
    groups.set(groupKey(row), (groups.get(groupKey(row)) ?? false) || row.basis === "actual");
  }
  // A dispute or a credit is always actual and says nothing about the open costs.
  const states = [...groups.values()];
  if (states.every(Boolean)) return "final";
  const bills = [...groups].filter(
    ([key, done]) => done && !/dispute_loss|supplier_credit/.test(key)
  );
  return bills.length > 0 ? "partly" : "estimated";
}
