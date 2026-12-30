/**
 * Pawtropolis Tech -- web/src/lib/server/merch/pricing.ts
 * WHAT: The rows of the pricing table and the supplier comparison.
 * WHY: The page calculates in the browser with the same functions. The server
 *      gives it the known costs per country, and says which ones are missing.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { calculateSale, lowestPrice, processingFee } from "$lib/shared/merch/pricing";
import { audit } from "./audit";
import { inTransaction, merchDb } from "./db";
import { toReporting } from "./fx";
import { allVariants, getImages, getVariant, variantIssues, type PriceChange } from "./products";
import { feeRule, getSettings } from "./settings";
import { routeOption, taxFor, type RouteRow } from "./shipping";

export interface LaneCost {
  country: string;
  label: string;
  cost: number;
  costExtra: number;
  charge: number;
  chargeExtra: number;
  duties: number;
  taxPpm: number;
  taxMode: "none" | "added" | "included";
  taxOnShipping: boolean;
}

export interface PricingRow {
  variantId: number;
  productId: number;
  title: string;
  image: string | null;
  sku: string;
  color: string;
  size: string;
  supplier: string;
  state: string;
  included: boolean;
  /** Cents of the reporting currency. Null when unknown. */
  cost: number | null;
  costText: { amount: number | null; currency: string };
  approvedCost: number | null;
  price: number | null;
  retail: number | null;
  exception: string;
  issues: string[];
  profileId: number | null;
}

export function pricingRows(): PricingRow[] {
  const settings = getSettings();
  return allVariants().map((variant) => {
    const images = getImages(variant.product_id);
    return {
      variantId: variant.id,
      productId: variant.product_id,
      title: variant.product_title,
      image: (images.find((image) => image.color === variant.color) ?? images[0])?.file ?? null,
      sku: variant.sku,
      color: variant.color,
      size: variant.size,
      supplier: variant.supplier_name,
      state: variant.product_state,
      included: variant.included === 1,
      cost:
        variant.cost === null
          ? null
          : (toReporting(variant.cost, variant.currency)?.amount ?? null),
      costText: { amount: variant.cost, currency: variant.currency },
      approvedCost: variant.approved_cost,
      price: variant.price,
      retail:
        variant.retail === null
          ? null
          : (toReporting(variant.retail, variant.currency)?.amount ?? null),
      exception: variant.floor_exception,
      issues: variantIssues(variant, settings).map((issue) => issue.text),
      profileId: variant.profile_id,
    };
  });
}

/** The cheapest open route per country of each shipping profile. */
export function laneCosts(): Record<number, LaneCost[]> {
  const routes = merchDb()
    .prepare(
      "SELECT * FROM shipping_routes WHERE active = 1 AND checked_at IS NOT NULL ORDER BY charge_first DESC"
    )
    .all() as RouteRow[];
  const lanes: Record<number, Map<string, LaneCost>> = {};
  for (const route of routes) {
    const one = routeOption(route, 1);
    const two = routeOption(route, 2);
    if (!one || !two) continue;
    const to = { country: route.country, region: "", postcode: "" };
    const tax = taxFor(to, [1_000_000], 1_000_000);
    (lanes[route.profile_id] ??= new Map()).set(route.country, {
      country: route.country,
      label: route.label,
      cost: one.cost,
      costExtra: two.cost - one.cost,
      charge: one.charge,
      chargeExtra: two.charge - one.charge,
      duties: one.dutiesCost,
      taxPpm: tax.ppm,
      taxMode: tax.mode,
      taxOnShipping: tax.shipping > 0,
    });
  }
  return Object.fromEntries(
    Object.entries(lanes).map(([id, map]) => [
      id,
      [...map.values()].sort((a, b) => a.country.localeCompare(b.country)),
    ])
  );
}

/**
 * The price that reaches a margin for each variant, with shipping passed on at
 * cost. Null for a variant whose cost is unknown or a margin no price reaches.
 */
export function proposePrices(
  variantIds: number[],
  margin: number
): Array<{ variantId: number; price: number | null }> {
  const settings = getSettings();
  return variantIds.map((variantId) => {
    const variant = getVariant(variantId);
    const cost =
      variant?.cost === null || !variant ? null : toReporting(variant.cost, variant.currency);
    return {
      variantId,
      price: cost
        ? lowestPrice({
            costs: cost.amount + settings.packagingCost,
            shippingCharged: 0,
            tax: 0,
            fee: feeRule(settings, "US"),
            margin,
          })
        : null,
    };
  });
}

export function underFloor(changes: PriceChange[]): string[] {
  const settings = getSettings();
  return changes.flatMap(({ variantId, price }) => {
    const variant = getVariant(variantId);
    if (!variant || price === null) return [];
    return variantIssues({ ...variant, price, floor_exception: "" }, settings).some(
      (issue) => issue.key === "floor"
    )
      ? [variant.sku]
      : [];
  });
}

export type Known = "known" | "estimated" | "missing";
export interface ComparisonRow {
  id: number;
  item: string;
  spec: string;
  supplier: string;
  country: string;
  production: number | null;
  production_known: Known;
  placements: number | null;
  placements_known: Known;
  shipping: number | null;
  shipping_known: Known;
  supplier_tax: number | null;
  supplier_tax_known: Known;
  delivery_days: string;
  is_sample: number;
  source: string;
  updated_at: number;
}

/** The same item from each supplier at one retail price. A missing cost is named, never counted as zero. */
export function compareSuppliers(price: number, shippingCharged: number) {
  const settings = getSettings();
  const rows = merchDb()
    .prepare("SELECT * FROM comparison_rows ORDER BY item, spec, country, supplier")
    .all() as ComparisonRow[];
  return rows.map((row) => {
    const fee = feeRule(settings, row.country);
    const sale = calculateSale({
      merchandise: price,
      discount: 0,
      shippingCharged,
      tax: 0,
      fee,
      costs: {
        production: row.production,
        printing: row.placements,
        shipping: row.shipping,
        packaging: settings.packagingCost,
        supplierTax: row.supplier_tax,
        duties: 0,
        other: 0,
      },
    });
    return {
      ...row,
      fee: processingFee(sale.charged, fee),
      totalCost: sale.variableCosts,
      contribution: sale.contribution,
      margin: sale.margin,
      missing: sale.missing,
    };
  });
}

export function saveComparison(
  row: Omit<ComparisonRow, "id" | "is_sample" | "updated_at">,
  actor: string
): void {
  inTransaction(() => {
    merchDb()
      .prepare(
        `INSERT INTO comparison_rows (item, spec, supplier, country, production, production_known, placements, placements_known, shipping,
           shipping_known, supplier_tax, supplier_tax_known, delivery_days, source, updated_at)
         VALUES (@item, @spec, @supplier, @country, @production, @production_known, @placements, @placements_known, @shipping,
           @shipping_known, @supplier_tax, @supplier_tax_known, @delivery_days, @source, @now)
         ON CONFLICT (item, spec, supplier, country) DO UPDATE SET production = excluded.production, production_known = excluded.production_known,
           placements = excluded.placements, placements_known = excluded.placements_known, shipping = excluded.shipping,
           shipping_known = excluded.shipping_known, supplier_tax = excluded.supplier_tax, supplier_tax_known = excluded.supplier_tax_known,
           delivery_days = excluded.delivery_days, source = excluded.source, is_sample = 0, updated_at = excluded.updated_at`
      )
      .run({ ...row, now: Date.now() });
    audit(actor, "comparison.save", "comparison", `${row.item}/${row.supplier}/${row.country}`);
  });
}

export function deleteComparison(id: number, actor: string): void {
  merchDb().prepare("DELETE FROM comparison_rows WHERE id = ?").run(id);
  audit(actor, "comparison.delete", "comparison", id);
}
