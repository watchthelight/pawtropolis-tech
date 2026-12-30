/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/calculator.ts
 * WHAT: One sale to one country: several items, discount, tax in or on top of the
 *      price, and the lowest price that reaches a margin.
 * WHY: The closed formula in pricing.ts holds for one item with a fixed tax. Here
 *      the tax moves with the price, so the price is found by trying.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { includedTax, share } from "./money";
import { calculateSale, type SaleResult } from "./pricing";

export interface Scenario {
  quantity: number;
  /** For the whole order, in cents. */
  discount: number;
  shippingCharged: number;
  shippingPaid: number;
  /** Per item, in cents. Null means nobody knows it. */
  production: number | null;
  printing: number | null;
  duties: number;
  /** Per order, in cents. */
  packaging: number;
  supplierTax: number;
  taxPpm: number;
  taxMode: "none" | "added" | "included";
  taxOnShipping: boolean;
  /** Share of the charge: the card fee plus what converting the currency costs. */
  feePpm: number;
  feeFixed: number;
}

export interface ScenarioResult extends SaleResult {
  tax: number;
}

export function sellAt(price: number, s: Scenario): ScenarioResult {
  const goods = price * s.quantity - s.discount;
  const taxedShipping = s.taxOnShipping ? s.shippingCharged : 0;
  const taxOf = (amount: number) =>
    s.taxMode === "added"
      ? share(amount, s.taxPpm)
      : s.taxMode === "included"
        ? includedTax(amount, s.taxPpm)
        : 0;
  const goodsTax = taxOf(goods);
  const shippingTax = taxOf(taxedShipping);
  const tax = goodsTax + shippingTax;
  const inside = s.taxMode === "included";
  const each = (cost: number | null) => (cost === null ? null : cost * s.quantity);
  return {
    tax,
    ...calculateSale({
      merchandise: price * s.quantity - (inside ? goodsTax : 0),
      discount: s.discount,
      shippingCharged: s.shippingCharged - (inside ? shippingTax : 0),
      tax,
      costs: {
        production: each(s.production),
        printing: each(s.printing),
        shipping: s.shippingPaid,
        packaging: s.packaging,
        supplierTax: s.supplierTax,
        duties: s.duties * s.quantity,
        other: 0,
      },
      fee: { ppm: s.feePpm, fixed: s.feeFixed },
    }),
  };
}

const HIGHEST = 100_000_00;

/** Null when no price up to $100,000 reaches the margin. */
export function lowestScenarioPrice(s: Scenario, marginPpm: number): number | null {
  const reaches = (price: number) => {
    const { contribution, netSales } = sellAt(price, s);
    return netSales > 0 && contribution * 1_000_000 >= marginPpm * netSales;
  };
  if (!reaches(HIGHEST)) return null;
  let low = 0;
  let high = HIGHEST;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (reaches(middle)) high = middle;
    else low = middle;
  }
  // Rounding can let a slightly lower price pass as well.
  for (let price = Math.max(1, high - 60); price < high; price++) if (reaches(price)) return price;
  return high;
}
