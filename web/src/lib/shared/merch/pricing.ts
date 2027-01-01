/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/pricing.ts
 * WHAT: What is left of a sale, the lowest price for a target margin, break-even.
 * WHY: The pricing page, the checklist and the earnings use the same rules, on
 *      the server and in the browser. The definitions are in docs/merch/README.md.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { PPM, share } from "./money";

export interface FeeRule {
  /** Share of the whole charge, tax included, in parts per million. */
  ppm: number;
  /** Fixed part per charge, in cents. */
  fixed: number;
}

/** All amounts in cents of the reporting currency. Null means: not known. */
export interface SaleInput {
  merchandise: number;
  discount: number;
  shippingCharged: number;
  /** Tax collected from the customer. It is passed on and is never revenue. */
  tax: number;
  costs: {
    production: number | null;
    printing: number | null;
    shipping: number | null;
    packaging: number | null;
    supplierTax: number | null;
    duties: number | null;
    other: number | null;
  };
  fee: FeeRule;
  /** The fee that was really taken. Replaces the estimate. */
  actualFee?: number;
}

export interface SaleResult {
  charged: number;
  netSales: number;
  fee: number;
  variableCosts: number;
  contribution: number;
  /** Parts per million of net sales, null when there are no net sales. */
  margin: number | null;
  /** The costs nobody has entered. With any of them the result is too good. */
  missing: string[];
}

export function processingFee(charged: number, fee: FeeRule): number {
  return charged > 0 ? share(charged, fee.ppm) + fee.fixed : 0;
}

export function marginOf(contribution: number, netSales: number): number | null {
  return netSales > 0 ? Math.round((contribution / netSales) * PPM) : null;
}

export function calculateSale(input: SaleInput): SaleResult {
  const netSales = input.merchandise - input.discount + input.shippingCharged;
  const charged = netSales + input.tax;
  const fee = input.actualFee ?? processingFee(charged, input.fee);
  const missing: string[] = [];
  let direct = 0;
  for (const [name, value] of Object.entries(input.costs)) {
    if (value === null) missing.push(name);
    else direct += value;
  }
  const variableCosts = direct + fee;
  const contribution = netSales - variableCosts;
  return {
    charged,
    netSales,
    fee,
    variableCosts,
    contribution,
    margin: marginOf(contribution, netSales),
    missing,
  };
}

export interface PriceTarget {
  /** Everything but the payment fee, in cents. */
  costs: number;
  shippingCharged: number;
  tax: number;
  discount?: number;
  fee: FeeRule;
  /** Target margin in parts per million. 0 is break-even. */
  margin: number;
}

/**
 * The lowest price in cents that reaches the margin. The formula gives the
 * starting point. The fee is rounded to a cent, so the last cents are tried out.
 * Null when no price can reach it: fee share and margin take the whole sale.
 */
export function lowestPrice(target: PriceTarget): number | null {
  const { costs, shippingCharged, tax, fee, margin } = target;
  const discount = target.discount ?? 0;
  const rest = PPM - fee.ppm - margin;
  if (rest <= 0 || margin < 0) return null;
  const start = Math.ceil((costs + fee.fixed + (tax * fee.ppm) / PPM) / (rest / PPM));
  const reaches = (price: number) => {
    const netSales = price - discount + shippingCharged;
    if (netSales <= 0) return false;
    const contribution = netSales - costs - processingFee(netSales + tax, fee);
    // Compared as whole numbers, so 49.9999% does not pass as 50%.
    return contribution * PPM >= margin * netSales;
  };
  // The rounded fee moves the answer by a few cents at most, more at tiny margins.
  const slack = Math.ceil(PPM / rest) + 2;
  let price = Math.max(1, start - shippingCharged + discount - slack);
  while (!reaches(price)) price += 1;
  return price;
}
