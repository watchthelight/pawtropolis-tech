/**
 * Pawtropolis Tech -- web/src/lib/server/merch/cart.ts
 * WHAT: The cart: a cookie with variant IDs, quantities and the price last seen.
 * WHY: Nothing private is in it and nothing in it is trusted. Prices and
 *      availability always come from the database. The seen price only serves to
 *      tell the customer that a price has changed.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { createHash } from "node:crypto";
import { getVariant, isSellable, type VariantRow } from "./products";

export const CART_COOKIE = "paw_cart";
export const MAX_QUANTITY = 10;
const MAX_LINES = 20;

export interface CartLine {
  variantId: number;
  quantity: number;
  seenPrice: number;
}

const positive = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;

export function readCart(cookie: string | undefined): CartLine[] {
  if (!cookie) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(cookie);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const lines: CartLine[] = [];
  for (const entry of raw.slice(0, MAX_LINES)) {
    if (!Array.isArray(entry)) continue;
    const [variantId, quantity, seenPrice] = entry as unknown[];
    if (!positive(variantId) || !positive(quantity) || !positive(seenPrice)) continue;
    if (lines.some((line) => line.variantId === variantId)) continue;
    lines.push({ variantId, quantity: Math.min(quantity, MAX_QUANTITY), seenPrice });
  }
  return lines;
}

export function writeCart(lines: CartLine[]): string {
  return JSON.stringify(lines.map((line) => [line.variantId, line.quantity, line.seenPrice]));
}

export function addToCart(lines: CartLine[], variantId: number, quantity: number): CartLine[] {
  const variant = getVariant(variantId);
  if (!variant || !isSellable(variant)) throw new Error("This one is not available right now");
  if (!positive(quantity)) throw new Error("Choose a quantity");
  const existing = lines.find((line) => line.variantId === variantId);
  if (!existing && lines.length >= MAX_LINES) throw new Error("The cart is full");
  const total = Math.min((existing?.quantity ?? 0) + quantity, MAX_QUANTITY);
  const line = { variantId, quantity: total, seenPrice: variant.price! };
  return existing ? lines.map((old) => (old === existing ? line : old)) : [...lines, line];
}

export function setQuantity(lines: CartLine[], variantId: number, quantity: number): CartLine[] {
  if (quantity <= 0) return lines.filter((line) => line.variantId !== variantId);
  return lines.map((line) =>
    line.variantId === variantId ? { ...line, quantity: Math.min(quantity, MAX_QUANTITY) } : line
  );
}

export interface ResolvedLine extends CartLine {
  variant: VariantRow;
  /** False for a variant that was sold when it was added and is not any more. */
  sellable: boolean;
  priceChanged: boolean;
}

/** Lines of variants that no longer exist at all are left out. */
export function resolveCart(lines: CartLine[]): ResolvedLine[] {
  return lines.flatMap((line) => {
    const variant = getVariant(line.variantId);
    if (!variant) return [];
    return {
      ...line,
      variant,
      sellable: isSellable(variant),
      priceChanged: variant.price !== line.seenPrice,
    };
  });
}

/** The customer has seen the new prices. */
export function acceptPrices(lines: CartLine[]): CartLine[] {
  return lines.map((line) => ({
    ...line,
    seenPrice: getVariant(line.variantId)?.price ?? line.seenPrice,
  }));
}

export function cartHash(lines: CartLine[]): string {
  const sorted = [...lines].sort((a, b) => a.variantId - b.variantId);
  return createHash("sha256").update(writeCart(sorted)).digest("hex");
}
