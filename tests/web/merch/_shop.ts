// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/_shop.ts
 * WHAT: A shop in a temporary file: both sample suppliers, priced and published.
 * WHY: The merch tests run against the real schema and the real code, from the
 *      plan's CSV file up to a paid order. Only the payment service is simulated.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Address } from "$lib/shared/merch/countries";
import { importFile, type FileResult } from "$lib/server/merch/catalog";
import { type CartLine } from "$lib/server/merch/cart";
import { guessMapping, parseCsv, readRows } from "$lib/server/merch/csv";
import { closeMerchDb, merchDb } from "$lib/server/merch/db";
import {
  applyPaymentEvent,
  findByToken,
  placeOrder,
  type OrderRow,
} from "$lib/server/merch/orders";
import { simulatedEvent } from "$lib/server/merch/payments/simulator";
import {
  addImage,
  allVariants,
  approveArtwork,
  publish,
  saveDraft,
  setIncluded,
  setPrices,
  updateTexts,
} from "$lib/server/merch/products";
import { buildQuote, saveQuote } from "$lib/server/merch/quotes";
import { resetSampleSupplier } from "$lib/server/merch/suppliers/sample";

export const ACTOR = "100000000000000001";
export const DEMO_FILE = readFileSync(path.resolve("tests/fixtures/merch-supplier-demo.csv"));

let folder: string | undefined;

export function openShop(): void {
  closeShop();
  folder = mkdtempSync(path.join(tmpdir(), "paw-merch-"));
  process.env.MERCH_DB_PATH = path.join(folder, "merch.db");
  process.env.MERCH_MODE = "test";
  process.env.PUBLIC_MERCH_ORIGIN = "http://merch.localhost:5173";
  delete process.env.MERCH_STRIPE_SECRET_KEY;
  delete process.env.MERCH_STRIPE_WEBHOOK_SECRET;
  resetSampleSupplier();
}

export function closeShop(): void {
  closeMerchDb();
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = undefined;
  delete process.env.MERCH_DB_PATH;
  delete process.env.MERCH_MODE;
  delete process.env.PUBLIC_MERCH_ORIGIN;
}

export function importText(
  text: string | Uint8Array,
  options: { dryRun?: boolean; fullList?: boolean } = {}
): FileResult {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  const table = parseCsv(new TextDecoder().decode(bytes));
  return importFile(readRows(table, guessMapping(table.header)), {
    fileName: "demo.csv",
    bytes,
    fullList: options.fullList ?? false,
    dryRun: options.dryRun ?? false,
    actor: ACTOR,
  });
}

export function sourceId(title: string): number {
  return merchDb()
    .prepare("SELECT id FROM source_products WHERE title = ?")
    .pluck()
    .get(title) as number;
}

export function draft(title: string): number {
  const id = sourceId(title);
  const variants = merchDb()
    .prepare("SELECT id FROM source_variants WHERE source_product_id = ?")
    .pluck()
    .all(id) as number[];
  return saveDraft(id, variants, ACTOR);
}

/** Variant ID by SKU. */
export function sku(name: string): number {
  const found = allVariants().find((variant) => variant.sku === name);
  if (!found) throw new Error(`No variant ${name}`);
  return found.id;
}

/** Hoodie $44/$48, tee $30, both on sale. */
export function stockedShop(): { hoodie: number; tee: number } {
  openShop();
  importText(DEMO_FILE);
  const hoodie = draft("Pawtropolis Hoodie");
  const tee = draft("Pawtropolis Tee");
  approveArtwork("DEMO-PAW-1", true, ACTOR);
  approveArtwork("DEMO-PAW-2", true, ACTOR);
  setIncluded(hoodie, [sku("N-PINE-S"), sku("N-PINE-M"), sku("N-PINE-XL"), sku("N-INK-M")], ACTOR);
  setPrices(
    [
      ...["N-PINE-S", "N-PINE-M", "N-INK-M"].map((name) => ({ variantId: sku(name), price: 4400 })),
      { variantId: sku("N-PINE-XL"), price: 4800 },
      { variantId: sku("S-INK-M"), price: 3000 },
    ],
    "Opening prices",
    ACTOR
  );
  for (const [id, title] of [
    [hoodie, "Pawtropolis Hoodie"],
    [tee, "Pawtropolis Tee"],
  ] as const) {
    updateTexts(
      id,
      {
        title,
        description: "Soft and warm.",
        collection: "",
        materials: "",
        care: "",
        size_guide: "",
        returns_note: "",
      },
      ACTOR
    );
    addImage(
      id,
      {
        file: `${"a".repeat(32)}.webp`,
        width: 800,
        height: 800,
        alt: "Sample picture",
        rights: true,
        sample: true,
      },
      ACTOR
    );
    publish(id, null, ACTOR);
  }
  return { hoodie, tee };
}

export function address(country = "CA", change: Partial<Address> = {}): Address {
  const places: Record<string, Partial<Address>> = {
    US: { city: "Atlanta", region: "GA", postcode: "30303" },
    CA: { city: "Toronto", region: "ON", postcode: "M5V 3L9" },
    GB: { city: "London", region: "", postcode: "SW1A 1AA" },
    DE: { city: "Berlin", region: "", postcode: "10115" },
    AU: { city: "Melbourne", region: "VIC", postcode: "3000" },
    HK: { city: "Hong Kong", region: "", postcode: "" },
  };
  return {
    name: "Sample Person",
    line1: "1 Example Street",
    line2: "",
    phone: "",
    country,
    city: "Somewhere",
    region: "",
    postcode: "",
    ...places[country],
    ...change,
  };
}

export function cartOf(items: Record<string, number>): CartLine[] {
  return Object.entries(items).map(([name, quantity]) => {
    const variant = allVariants().find((row) => row.sku === name)!;
    return { variantId: variant.id, quantity, seenPrice: variant.price! };
  });
}

export async function place(
  items: Record<string, number>,
  to: Address = address()
): Promise<{ order: OrderRow; token: string; sessionId: string }> {
  const cart = cartOf(items);
  const quote = saveQuote(cart, buildQuote(cart, "buyer@example.com", to));
  const { token, paymentUrl } = await placeOrder(quote.id, cart);
  return { order: findByToken(token)!, token, sessionId: paymentUrl.split("/").at(-1)! };
}

export async function buy(
  items: Record<string, number>,
  to: Address = address()
): Promise<{ order: OrderRow; token: string; sessionId: string }> {
  const placed = await place(items, to);
  applyPaymentEvent(simulatedEvent(placed.sessionId, "paid"));
  return { ...placed, order: findByToken(placed.token)! };
}
