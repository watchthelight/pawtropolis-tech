/**
 * Pawtropolis Tech -- web/src/lib/server/merch/suppliers/types.ts
 * WHAT: The contract between the shop and a supplier.
 * WHY: The rest of the shop never sees a supplier's own data format. A connector
 *      says what it can do. For everything else the shop shows the step a person
 *      has to take.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

export type Availability = "available" | "unavailable" | "unknown";

/** One sellable variant as the supplier describes it. IDs are text, always. */
export interface SourceVariant {
  externalId: string;
  sku: string;
  color: string;
  size: string;
  /** Whole minor units. Null when the supplier does not tell. */
  cost: number | null;
  currency: string;
  retail: number | null;
  availability: Availability;
  designRef: string;
  imageUrl: string;
  shippingProfile: string;
  weightG: number | null;
  originCountry: string;
  hsCode: string;
  leadDays: number | null;
}

export interface SourceProduct {
  externalId: string;
  title: string;
  /** designed: ready to sell with our art. blank: catalog item, never sellable by itself. */
  kind: "designed" | "blank";
  category: string;
  description: string;
  printProvider: string;
  sizeGuide: string;
  variants: SourceVariant[];
}

export const CAPABILITIES = [
  "testConnection",
  "listProducts",
  "getAvailability",
  "estimateCosts",
  "quoteShipping",
  "submitOrder",
  "getOrder",
  "cancelOrder",
  "tracking",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** What a person does when the connector cannot. */
export const MANUAL_STEP: Record<Capability, string> = {
  testConnection: "There is nothing to test. Import a current file to check the data.",
  listProducts: "Export the product list at the supplier and import the file here.",
  getAvailability: "Import a current file, or ask the supplier before you order.",
  estimateCosts: "Costs come from the last file. Check them against the supplier's price list.",
  quoteShipping: "Shipping comes from the table on the Shipping page.",
  submitOrder: "Place the order at the supplier yourself, then enter its order number.",
  getOrder: "Look the order up at the supplier.",
  cancelOrder: "Ask the supplier to cancel, then record the answer here.",
  tracking: "Enter the tracking number from the supplier's mail.",
};

export type SupplierErrorKind =
  | "auth"
  | "rate_limit"
  | "not_found"
  | "invalid"
  | "temporary"
  /** The request may or may not have gone through. Never repeat it blindly. */
  | "unknown_result";

export class SupplierError extends Error {
  constructor(
    readonly kind: SupplierErrorKind,
    message: string,
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = "SupplierError";
  }
}

export interface SupplierOrderRequest {
  /** Our reference. The supplier must refuse a second order with the same one. */
  externalRef: string;
  lines: Array<{
    productId: string;
    variantId: string;
    sku: string;
    designRef: string;
    designRevision: number;
    quantity: number;
  }>;
  address: ShipTo;
  method: string;
}

export interface ShipTo {
  name: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postcode: string;
  country: string;
  phone: string;
}

export interface SupplierOrder {
  supplierOrderId: string;
  state: "draft" | "submitted" | "in_production" | "shipped" | "cancelled";
  /** What the supplier charges, when it is known already. */
  costs: { production: number | null; shipping: number | null; currency: string };
  shipments: Array<{ carrier: string; number: string; url: string }>;
}

/** What a connector works for: one store of one account. */
export interface SupplierContext {
  account: string;
  storeId: string;
}

export interface SupplierConnector {
  readonly key: string;
  readonly label: string;
  /** Fictional. Only allowed in a test database. */
  readonly sample: boolean;
  readonly capabilities: ReadonlySet<Capability>;
  testConnection?(ctx: SupplierContext): Promise<{ storeName: string; permissions: string[] }>;
  /** `complete` is false when not every page could be read. Then nothing counts as removed. */
  listProducts?(ctx: SupplierContext): Promise<{ products: SourceProduct[]; complete: boolean }>;
  getAvailability?(
    ctx: SupplierContext,
    productId: string,
    variantId: string
  ): Promise<Availability>;
  submitOrder?(ctx: SupplierContext, order: SupplierOrderRequest): Promise<SupplierOrder>;
  /** Looks an order up by our reference. Null when the supplier does not know it. */
  getOrder?(ctx: SupplierContext, externalRef: string): Promise<SupplierOrder | null>;
  cancelOrder?(
    ctx: SupplierContext,
    externalRef: string
  ): Promise<{ cancelled: boolean; note: string }>;
}
