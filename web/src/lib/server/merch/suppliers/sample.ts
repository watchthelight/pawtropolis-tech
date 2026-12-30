/**
 * Pawtropolis Tech -- web/src/lib/server/merch/suppliers/sample.ts
 * WHAT: Two fictional suppliers, Demo North and Demo South.
 * WHY: No supplier is chosen yet. Demo North answers like a service with an API,
 *      so orders, outages and unclear answers can be tried out. Demo South only
 *      has files, so everything about its orders is done by hand.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import {
  SupplierError,
  type SourceProduct,
  type SourceVariant,
  type SupplierConnector,
  type SupplierOrder,
  type SupplierOrderRequest,
} from "./types";

function variant(
  id: string,
  sku: string,
  color: string,
  size: string,
  cost: number,
  more: Partial<SourceVariant>
): SourceVariant {
  return {
    externalId: id,
    sku,
    color,
    size,
    cost,
    currency: "USD",
    retail: cost === 2100 ? 4400 : 4000,
    availability: "available",
    designRef: "DEMO-PAW-1",
    imageUrl: "",
    shippingProfile: "north-apparel",
    weightG: 620,
    originCountry: "US",
    hsCode: "6110.20",
    leadDays: 4,
    ...more,
  };
}

/** The same rows as the sample file of the plan. */
function northProducts(): SourceProduct[] {
  return [
    {
      externalId: "hoodie-01",
      title: "Pawtropolis Hoodie",
      kind: "designed",
      category: "Hoodies",
      description: "Heavy cotton blend hoodie with a front print.",
      printProvider: "Demo North print floor",
      sizeGuide: "Size,Chest cm,Length cm\nS,51,69\nM,56,72\nXL,66,79",
      variants: [
        variant("001", "N-PINE-S", "Pine", "S", 1800, {}),
        variant("002", "N-PINE-M", "Pine", "M", 1800, {}),
        variant("003", "N-PINE-XL", "Pine", "XL", 2100, { weightG: 720 }),
        variant("004", "N-INK-S", "Ink", "S", 1800, { availability: "unavailable" }),
        variant("005", "N-INK-M", "Ink", "M", 1800, {}),
        variant("006", "N-INK-XL", "Ink", "XL", 2100, { designRef: "", weightG: 720 }),
      ],
    },
  ];
}

export const SCENARIOS = [
  "normal",
  "cost_rise",
  "variant_gone",
  "outage",
  "half_page",
  "unclear_order",
] as const;
export type SampleScenario = (typeof SCENARIOS)[number];

export const SCENARIO_LABELS: Record<SampleScenario, string> = {
  normal: "Everything works",
  cost_rise: "The XL hoodie costs $4 more",
  variant_gone: "Pine M is no longer offered",
  outage: "The supplier does not answer",
  half_page: "Only half of the list arrives",
  unclear_order: "The answer to an order gets lost",
};

let scenario: SampleScenario = "normal";
const orders = new Map<string, SupplierOrder>();

export function setSampleScenario(next: SampleScenario): void {
  scenario = next;
}
export function sampleScenario(): SampleScenario {
  return scenario;
}
export function resetSampleSupplier(): void {
  scenario = "normal";
  orders.clear();
}

function answer(): void {
  if (scenario === "outage") {
    throw new SupplierError("temporary", "Demo North does not answer (simulated outage)");
  }
}

function listed(): { products: SourceProduct[]; complete: boolean } {
  const products = northProducts();
  const hoodie = products[0]!;
  if (scenario === "cost_rise") {
    for (const row of hoodie.variants) if (row.size === "XL") row.cost = 2500;
  }
  if (scenario === "variant_gone") {
    hoodie.variants = hoodie.variants.filter((row) => row.externalId !== "002");
  }
  if (scenario === "half_page") {
    hoodie.variants = hoodie.variants.slice(0, 3);
    return { products, complete: false };
  }
  return { products, complete: true };
}

export const demoNorth: SupplierConnector = {
  key: "demo-north",
  label: "Demo North (fictional)",
  sample: true,
  capabilities: new Set([
    "testConnection",
    "listProducts",
    "getAvailability",
    "submitOrder",
    "getOrder",
    "cancelOrder",
    "tracking",
  ]),
  async testConnection() {
    answer();
    return { storeName: "Demo North store", permissions: ["products: read", "orders: write"] };
  },
  async listProducts() {
    answer();
    return listed();
  },
  async getAvailability(_ctx, productId, variantId) {
    answer();
    const row = listed()
      .products.find((product) => product.externalId === productId)
      ?.variants.find((v) => v.externalId === variantId);
    return row?.availability ?? "unavailable";
  },
  async submitOrder(_ctx, order: SupplierOrderRequest) {
    answer();
    if (orders.has(order.externalRef)) {
      throw new SupplierError("invalid", "An order with this reference exists already");
    }
    const created: SupplierOrder = {
      supplierOrderId: `DN-${1000 + orders.size + 1}`,
      state: "submitted",
      costs: { production: null, shipping: null, currency: "USD" },
      shipments: [],
    };
    orders.set(order.externalRef, created);
    if (scenario === "unclear_order") {
      throw new SupplierError("unknown_result", "The connection broke after the order was sent");
    }
    return created;
  },
  async getOrder(_ctx, externalRef) {
    answer();
    return orders.get(externalRef) ?? null;
  },
  async cancelOrder(_ctx, externalRef) {
    answer();
    const order = orders.get(externalRef);
    if (!order) throw new SupplierError("not_found", "Demo North does not know this order");
    if (order.state !== "submitted") return { cancelled: false, note: "Production has started" };
    order.state = "cancelled";
    return { cancelled: true, note: "Cancelled before production" };
  },
};

export const demoSouth: SupplierConnector = {
  key: "demo-south",
  label: "Demo South (fictional, files only)",
  sample: true,
  capabilities: new Set(["listProducts"]),
  async listProducts() {
    return {
      complete: true,
      products: [
        {
          externalId: "shirt-01",
          title: "Pawtropolis Tee",
          kind: "designed",
          category: "T-shirts",
          description: "Mid-weight cotton tee with a front print.",
          printProvider: "Demo South studio",
          sizeGuide: "Size,Chest cm,Length cm\nM,53,74",
          variants: [
            variant("001", "S-INK-M", "Ink", "M", 1400, {
              retail: 3000,
              designRef: "DEMO-PAW-2",
              shippingProfile: "south-apparel",
              weightG: 190,
              originCountry: "MX",
              hsCode: "6109.10",
              leadDays: 5,
            }),
          ],
        },
      ],
    };
  },
};
