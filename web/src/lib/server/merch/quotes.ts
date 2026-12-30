/**
 * Pawtropolis Tech -- web/src/lib/server/merch/quotes.ts
 * WHAT: Turns a cart and an address into a fixed offer, and checks it again later.
 * WHY: What the customer agreed to is stored, with the costs behind it. It ends
 *      after half an hour, and it is worked out again before any payment starts.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { createHash, randomBytes } from "node:crypto";
import type { Address } from "$lib/shared/merch/countries";
import { allocate } from "$lib/shared/merch/money";
import { cartHash, resolveCart, type CartLine } from "./cart";
import { merchDb } from "./db";
import { REPORTING_CURRENCY, toReporting } from "./fx";
import { getImages } from "./products";
import { addWorkDays, splitIntoPackages, taxFor, type MethodOption } from "./shipping";

export const QUOTE_MINUTES = 30;

export interface LineSnapshot {
  title: string;
  slug: string;
  sku: string;
  color: string;
  size: string;
  image: string | null;
  supplierId: number;
  supplier: string;
  sourceProductId: string;
  sourceVariantId: string;
  designRef: string;
  designRevision: number;
  printProvider: string;
  originCountry: string;
  hsCode: string;
  weightG: number | null;
}

export interface QuoteLine {
  variantId: number;
  productId: number;
  quantity: number;
  unitPrice: number;
  tax: number;
  unitCost: number;
  unitCostOriginal: number;
  costCurrency: string;
  fxRate: string | null;
  snapshot: LineSnapshot;
}

export interface QuotePackage {
  supplierId: number;
  supplier: string;
  profileId: number;
  variantIds: number[];
  options: MethodOption[];
  chosen: MethodOption;
  /** Tax on this package's shipping. */
  tax: number;
  deliveryFrom: number;
  deliveryTo: number;
}

export interface QuoteBody {
  email: string;
  address: Address;
  lines: QuoteLine[];
  packages: QuotePackage[];
  taxMode: "none" | "added" | "included";
  taxPpm: number;
  /** Prices as shown. With included tax, the tax is inside them. */
  merchandise: number;
  shipping: number;
  tax: number;
  total: number;
}

export interface Quote {
  id: string;
  body: QuoteBody;
  currency: string;
  createdAt: number;
  expiresAt: number;
  cartHash: string;
  usedByOrder: number | null;
}

/** Something the customer can fix. `variantIds` are the items that cause it. */
export class CheckoutError extends Error {
  constructor(
    readonly code:
      "empty" | "unavailable" | "price_changed" | "no_shipping" | "stale" | "closed" | "payment",
    message: string,
    readonly variantIds: number[] = []
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

/** Method per package, in the order of the packages. Missing ones take the cheapest. */
export function buildQuote(
  cart: CartLine[],
  email: string,
  address: Address,
  methods: string[] = []
): QuoteBody {
  const lines = resolveCart(cart);
  if (lines.length === 0) throw new CheckoutError("empty", "Your cart is empty");
  const gone = lines.filter((line) => !line.sellable);
  if (gone.length > 0) {
    const names = gone
      .map((line) => `${line.variant.product_title} (${line.variant.color}, ${line.variant.size})`)
      .join(", ");
    throw new CheckoutError(
      "unavailable",
      `Not available any more: ${names}. Remove it to go on.`,
      gone.map((l) => l.variantId)
    );
  }
  const repriced = lines.filter((line) => line.priceChanged);
  if (repriced.length > 0) {
    throw new CheckoutError(
      "price_changed",
      "A price in your cart has changed. Look at the cart again.",
      repriced.map((l) => l.variantId)
    );
  }

  const now = Date.now();
  const split = splitIntoPackages(lines, address);
  const stuck = split.filter((group) => group.problem !== null);
  if (stuck.length > 0) {
    const ids = stuck.flatMap((group) => group.items.map((item) => item.variantId));
    const names = lines
      .filter((line) => ids.includes(line.variantId))
      .map((line) => line.variant.product_title);
    throw new CheckoutError(
      "no_shipping",
      `${[...new Set(names)].join(", ")}: ${stuck[0]!.problem}. Remove it or use another address.`,
      ids
    );
  }
  const chosen = split.map(
    (group, index) =>
      group.options.find((option) => option.method === methods[index]) ?? group.options[0]!
  );
  const shipping = chosen.reduce((sum, option) => sum + option.charge, 0);
  const amounts = lines.map((line) => line.variant.price! * line.quantity);
  const merchandise = amounts.reduce((a, b) => a + b, 0);
  const tax = taxFor(address, amounts, shipping);
  // Shipping tax is worked out on the sum, then split, so the packages add up to it.
  const shippingTax = allocate(
    tax.shipping,
    chosen.map((option) => option.charge)
  );

  return {
    email,
    address,
    lines: lines.map(({ variant, quantity, variantId }, index) => {
      const cost = toReporting(variant.cost!, variant.currency)!;
      const images = getImages(variant.product_id);
      return {
        variantId,
        productId: variant.product_id,
        quantity,
        unitPrice: variant.price!,
        tax: tax.lines[index]!,
        unitCost: cost.amount,
        unitCostOriginal: variant.cost!,
        costCurrency: variant.currency,
        fxRate: cost.rate,
        snapshot: {
          title: variant.product_title,
          slug: variant.slug,
          sku: variant.sku,
          color: variant.color,
          size: variant.size,
          image: (images.find((image) => image.color === variant.color) ?? images[0])?.file ?? null,
          supplierId: variant.supplier_id,
          supplier: variant.supplier_name,
          sourceProductId: variant.source_product_external_id,
          sourceVariantId: variant.external_id,
          designRef: variant.design_ref,
          designRevision: variant.artwork_revision ?? 0,
          printProvider: variant.print_provider,
          originCountry: variant.origin_country,
          hsCode: variant.hs_code,
          weightG: variant.weight_g,
        },
      };
    }),
    packages: split.map((group, index) => {
      const option = chosen[index]!;
      return {
        supplierId: group.supplierId,
        supplier: group.supplierName,
        profileId: group.profileId,
        variantIds: group.items.map((item) => item.variantId),
        options: group.options,
        chosen: option,
        tax: shippingTax[index]!,
        deliveryFrom: addWorkDays(now, option.makeDays[0] + option.transitDays[0]),
        deliveryTo: addWorkDays(now, option.makeDays[1] + option.transitDays[1]),
      };
    }),
    taxMode: tax.mode,
    taxPpm: tax.ppm,
    merchandise,
    shipping,
    tax: tax.total,
    total: merchandise + shipping + (tax.mode === "included" ? 0 : tax.total),
  };
}

export function saveQuote(cart: CartLine[], body: QuoteBody): Quote {
  const now = Date.now();
  const quote: Quote = {
    id: randomBytes(24).toString("base64url"),
    body,
    currency: REPORTING_CURRENCY,
    createdAt: now,
    expiresAt: now + QUOTE_MINUTES * 60_000,
    cartHash: cartHash(cart),
    usedByOrder: null,
  };
  merchDb()
    .prepare(
      `INSERT INTO quotes (id, cart_hash, address_hash, country, currency, body, total, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      quote.id,
      quote.cartHash,
      addressHash(body),
      body.address.country,
      quote.currency,
      JSON.stringify(body),
      body.total,
      now,
      quote.expiresAt
    );
  return quote;
}

function addressHash(body: QuoteBody): string {
  return createHash("sha256")
    .update(JSON.stringify([body.email, body.address]))
    .digest("hex");
}

export function getQuote(id: string | undefined): Quote | null {
  if (!id) return null;
  const row = merchDb().prepare("SELECT * FROM quotes WHERE id = ?").get(id) as
    | {
        id: string;
        cart_hash: string;
        currency: string;
        body: string;
        created_at: number;
        expires_at: number;
        used_by_order: number | null;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        body: JSON.parse(row.body) as QuoteBody,
        currency: row.currency,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        cartHash: row.cart_hash,
        usedByOrder: row.used_by_order,
      }
    : null;
}

/** Works the offer out again. Any difference in a price, a cost or a rate makes it stale. */
export function confirmQuote(quote: Quote, cart: CartLine[], now = Date.now()): void {
  if (quote.expiresAt <= now)
    throw new CheckoutError("stale", "This offer is older than 30 minutes. Check the new one.");
  if (quote.cartHash !== cartHash(cart))
    throw new CheckoutError("stale", "Your cart has changed. Check the new total.");
  const { email, address, packages } = quote.body;
  const fresh = buildQuote(
    cart,
    email,
    address,
    packages.map((group) => group.chosen.method)
  );
  const essence = (body: QuoteBody) =>
    JSON.stringify([
      body.total,
      body.tax,
      body.lines.map((line) => [
        line.variantId,
        line.unitPrice,
        line.unitCost,
        line.snapshot.designRevision,
        line.snapshot.sourceVariantId,
      ]),
      body.packages.map((group) => [group.supplierId, group.chosen]),
    ]);
  if (essence(fresh) !== essence(quote.body))
    throw new CheckoutError(
      "stale",
      "A price or a shipping rate has changed. Check the new total."
    );
}

/** Offers nobody used hold an address. They go after a day. */
export function purgeQuotes(now = Date.now()): number {
  return merchDb()
    .prepare(
      "DELETE FROM quotes WHERE used_by_order IS NULL AND expires_at < ? AND id NOT IN (SELECT quote_id FROM orders)"
    )
    .run(now - 24 * 60 * 60 * 1000).changes;
}
