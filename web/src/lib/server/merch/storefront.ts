/**
 * Pawtropolis Tech -- web/src/lib/server/merch/storefront.ts
 * WHAT: What the shop's pages may know about products, carts and orders.
 * WHY: Costs, margins and supplier names never leave the server. Every shop page
 *      gets its data from here, so there is one place to check for that.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { readSizeGuide } from "$lib/shared/merch/sizeGuide";
import { merchDb } from "./db";
import { resolveCart, type CartLine } from "./cart";
import {
  getLines,
  getPackages,
  getShipments,
  listRefunds,
  addressOf,
  type OrderRow,
} from "./orders";
import {
  getImages,
  getProduct,
  getVariants,
  isSellable,
  type ImageRow,
  type ProductRow,
  type VariantRow,
} from "./products";
import type { LineSnapshot } from "./quotes";
import { getSettings } from "./settings";
import {
  addWorkDays,
  splitIntoPackages,
  type Destination,
  type MethodOption,
  type PackageQuote,
} from "./shipping";

export interface ShopCard {
  slug: string;
  title: string;
  collection: string;
  image: { file: string; alt: string; width: number; height: number } | null;
  priceFrom: number;
  priceTo: number;
  colors: string[];
  soldOut: boolean;
}

export function shopProducts(): ShopCard[] {
  const settings = getSettings();
  const rows = merchDb()
    .prepare("SELECT * FROM products WHERE state = 'published' ORDER BY published_at DESC, id DESC")
    .all() as ProductRow[];
  return rows.flatMap((product) => {
    const variants = getVariants(product.id).filter(
      (variant) => variant.included && variant.price !== null
    );
    if (variants.length === 0) return [];
    const open = variants.filter((variant) => isSellable(variant, settings));
    const prices = (open.length > 0 ? open : variants).map((variant) => variant.price!);
    const [image] = publicImages(product.id);
    return {
      slug: product.slug,
      title: product.title,
      collection: product.collection,
      image: image
        ? { file: image.file, alt: image.alt, width: image.width, height: image.height }
        : null,
      priceFrom: Math.min(...prices),
      priceTo: Math.max(...prices),
      colors: [...new Set(variants.map((variant) => variant.color))],
      soldOut: open.length === 0,
    };
  });
}

export interface ShopProduct {
  slug: string;
  title: string;
  description: string;
  collection: string;
  materials: string;
  care: string;
  returnsNote: string;
  sizeGuide: ReturnType<typeof readSizeGuide>;
  sizeText: string;
  images: Array<{
    file: string;
    alt: string;
    color: string;
    width: number;
    height: number;
    sample: boolean;
  }>;
  variants: Array<{
    id: number;
    color: string;
    size: string;
    price: number | null;
    available: boolean;
  }>;
  /** Working days to make it, over all routes. Null when nobody has said. */
  makeDays: [number, number] | null;
}

/** A picture added to a live product stays inside until it has a text and we may use it. */
const publicImages = (productId: number) =>
  getImages(productId).filter((image) => image.alt && image.rights_confirmed === 1);

function shopView(
  product: ProductRow,
  images: ImageRow[],
  sellable: (variant: VariantRow) => boolean
): ShopProduct {
  const variants = getVariants(product.id).filter((variant) => variant.included);
  const profiles = [...new Set(variants.flatMap((variant) => variant.profile_id ?? []))];
  const make = profiles.length
    ? (merchDb()
        .prepare(
          `SELECT MIN(make_min_days) AS low, MAX(make_max_days) AS high FROM shipping_routes WHERE active = 1 AND profile_id IN (${profiles.map(() => "?").join(",")})`
        )
        .get(...profiles) as { low: number | null; high: number | null })
    : { low: null, high: null };
  return {
    slug: product.slug,
    title: product.title,
    description: product.description,
    collection: product.collection,
    materials: product.materials,
    care: product.care,
    returnsNote: product.returns_note,
    sizeGuide: readSizeGuide(product.size_guide),
    sizeText: product.size_guide,
    images: images.map(({ file, alt, color, width, height, is_sample }) => ({
      file,
      alt,
      color,
      width,
      height,
      sample: is_sample === 1,
    })),
    variants: variants.map((variant) => ({
      id: variant.id,
      color: variant.color,
      size: variant.size,
      price: variant.price,
      available: sellable(variant),
    })),
    makeDays: make.low === null || make.high === null ? null : [make.low, make.high],
  };
}

export function shopProduct(slug: string): ShopProduct | null {
  const row = merchDb()
    .prepare("SELECT * FROM products WHERE slug = ? AND state = 'published'")
    .get(slug) as ProductRow | undefined;
  const settings = getSettings();
  return row
    ? shopView(row, publicImages(row.id), (variant) => isSellable(variant, settings))
    : null;
}

/** The same page for the operator, before anybody can buy. */
export function previewProduct(id: number): ShopProduct | null {
  const row = getProduct(id);
  const settings = getSettings();
  return row
    ? shopView(row, getImages(id), (variant) =>
        isSellable({ ...variant, product_state: "published" }, settings)
      )
    : null;
}

export interface ShopPackage {
  items: Array<{ variantId: number; quantity: number }>;
  options: Array<
    Pick<MethodOption, "method" | "label" | "charge" | "tracked" | "duties"> & {
      from: number;
      to: number;
    }
  >;
  problem: string | null;
}

export function shopPackages(groups: PackageQuote[], now = Date.now()): ShopPackage[] {
  return groups.map(({ items, options, problem }) => ({
    items,
    problem,
    options: options.map(({ method, label, charge, tracked, duties, makeDays, transitDays }) => ({
      method,
      label,
      charge,
      tracked,
      duties,
      from: addWorkDays(now, makeDays[0] + transitDays[0]),
      to: addWorkDays(now, makeDays[1] + transitDays[1]),
    })),
  }));
}

export interface ShopLine {
  variantId: number;
  title: string;
  slug: string;
  color: string;
  size: string;
  quantity: number;
  price: number;
  seenPrice: number;
  priceChanged: boolean;
  sellable: boolean;
  image: string | null;
}

export function shopCart(cart: CartLine[], to: Destination | null) {
  const lines = resolveCart(cart);
  const open = lines.filter((line) => line.sellable);
  const view: ShopLine[] = lines.map((line) => {
    const images = getImages(line.variant.product_id);
    return {
      variantId: line.variantId,
      title: line.variant.product_title,
      slug: line.variant.slug,
      color: line.variant.color,
      size: line.variant.size,
      quantity: line.quantity,
      price: line.variant.price ?? line.seenPrice,
      seenPrice: line.seenPrice,
      priceChanged: line.priceChanged,
      sellable: line.sellable,
      image:
        (images.find((image) => image.color === line.variant.color) ?? images[0])?.file ?? null,
    };
  });
  return {
    lines: view,
    subtotal: view
      .filter((line) => line.sellable)
      .reduce((sum, line) => sum + line.price * line.quantity, 0),
    packages: to && open.length > 0 ? shopPackages(splitIntoPackages(open, to)) : [],
  };
}

/** What an order link shows. No full address and no e-mail: a link can be passed on. */
export function orderStatus(order: OrderRow) {
  const address = addressOf(order);
  const lines = getLines(order.id).map((line) => ({
    ...line,
    item: JSON.parse(line.snapshot) as LineSnapshot,
  }));
  const shipments = getShipments(order.id);
  const items = lines.reduce(
    (sum, line) => sum + line.unit_price * line.quantity - line.discount,
    0
  );
  return {
    items,
    number: order.number,
    isTest: order.is_test === 1,
    paymentState: order.payment_state,
    createdAt: order.created_at,
    currency: order.currency,
    total: order.total,
    tax: order.tax,
    taxIncluded: order.tax_included === 1,
    // Booked without included tax. Customers see what they were shown before.
    shipping: order.total - items - (order.tax_included ? 0 : order.tax),
    to: { city: address.city, country: address.country },
    packages: getPackages(order.id).map((pack) => ({
      position: pack.position,
      state: pack.state,
      method: pack.method_label,
      duties: pack.duties,
      from: pack.delivery_from,
      to: pack.delivery_to,
      lines: lines
        .filter((line) => line.package_id === pack.id)
        .map((line) => ({
          title: line.item.title,
          color: line.item.color,
          size: line.item.size,
          image: line.item.image,
          quantity: line.quantity,
          price: line.unit_price,
        })),
      shipments: shipments
        .filter((shipment) => shipment.package_id === pack.id)
        .map(({ carrier, tracking_number, tracking_url, state, shipped_at }) => ({
          carrier,
          number: tracking_number,
          url: tracking_url,
          state,
          shippedAt: shipped_at,
        })),
    })),
    refunded: listRefunds(order.id)
      .filter((refund) => refund.state === "done")
      .reduce((sum, refund) => sum + refund.merchandise + refund.shipping + refund.tax, 0),
  };
}
