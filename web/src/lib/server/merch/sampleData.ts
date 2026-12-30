/**
 * Pawtropolis Tech -- web/src/lib/server/merch/sampleData.ts
 * WHAT: Made-up shipping rates, countries and comparison numbers for the two
 *      fictional suppliers.
 * WHY: The demo has to quote real-looking lanes. Every row says that it is a
 *      sample, and a live database never gets here.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchMode } from "./config";
import { merchDb } from "./db";

const SOURCE = "Sample data, not a real rate";

// country, cost first/extra, charge first/extra, transit min/max, duties, duties cost
type Lane = [
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  "none" | "prepaid" | "recipient",
  number,
];
const NORTH: Lane[] = [
  ["US", 550, 200, 600, 200, 3, 5, "none", 0],
  ["CA", 1200, 400, 1000, 400, 6, 12, "recipient", 0],
  ["GB", 1350, 450, 1400, 450, 7, 14, "recipient", 0],
  ["DE", 1400, 450, 1500, 450, 7, 14, "prepaid", 250],
  ["AU", 1700, 600, 1800, 600, 9, 18, "recipient", 0],
  ["HK", 1600, 550, 1700, 550, 8, 16, "none", 0],
];
const SOUTH: Lane[] = [
  ["US", 450, 150, 500, 150, 4, 7, "none", 0],
  ["CA", 900, 300, 900, 300, 7, 14, "recipient", 0],
  ["GB", 1000, 350, 1100, 350, 8, 16, "recipient", 0],
  ["DE", 1050, 350, 1100, 350, 8, 16, "recipient", 0],
  ["AU", 1300, 450, 1400, 450, 10, 20, "recipient", 0],
];
const LANES: Record<
  string,
  { profile: string; name: string; from: string; make: [number, number]; lanes: Lane[] }
> = {
  "demo-north": {
    profile: "north-apparel",
    name: "Apparel from Demo North",
    from: "US",
    make: [2, 5],
    lanes: NORTH,
  },
  "demo-south": {
    profile: "south-apparel",
    name: "Apparel from Demo South",
    from: "MX",
    make: [3, 6],
    lanes: SOUTH,
  },
};
// country, tax mode, rate in ppm, tax on shipping, tax per region
const MARKETS: Array<
  [string, "none" | "added" | "included", number, number, Record<string, number>]
> = [
  ["US", "added", 0, 0, { GA: 40_000, NY: 88_750 }],
  ["CA", "added", 50_000, 1, { ON: 130_000 }],
  ["GB", "included", 200_000, 1, {}],
  ["DE", "included", 190_000, 1, {}],
  ["AU", "included", 100_000, 1, {}],
  ["HK", "none", 0, 0, {}],
];

type Known = "known" | "estimated" | "missing";
type Compared = [
  string,
  string,
  number | null,
  Known,
  number | null,
  Known,
  number | null,
  Known,
  number | null,
  Known,
  string,
];
// supplier, country, production, extra placement, shipping, supplier tax, delivery
const COMPARED: Compared[] = [
  ["Demo North", "US", 1800, "known", 350, "known", 550, "known", 0, "known", "5 to 10 days"],
  ["Demo North", "CA", 1800, "known", 350, "known", 1200, "known", 90, "estimated", "8 to 17 days"],
  [
    "Demo North",
    "DE",
    1800,
    "known",
    350,
    "known",
    1400,
    "estimated",
    null,
    "missing",
    "9 to 19 days",
  ],
  ["Demo South", "US", 1950, "known", 200, "known", 450, "known", 0, "known", "7 to 13 days"],
  ["Demo South", "CA", 1950, "known", 200, "known", 900, "known", 98, "estimated", "10 to 20 days"],
  [
    "Demo South",
    "DE",
    1950,
    "known",
    200,
    "known",
    1050,
    "estimated",
    371,
    "estimated",
    "11 to 22 days",
  ],
];

export function seedSampleSupplier(supplierId: number, account: string): void {
  if (merchMode() === "live") throw new Error("Sample data does not belong in a live shop");
  const set = LANES[account];
  if (!set) return;
  const db = merchDb();
  const now = Date.now();
  db.prepare(
    "INSERT INTO shipping_profiles (supplier_id, key, name, ships_from) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING"
  ).run(supplierId, set.profile, set.name, set.from);
  const profileId = db
    .prepare("SELECT id FROM shipping_profiles WHERE supplier_id = ? AND key = ?")
    .pluck()
    .get(supplierId, set.profile);
  const route = db.prepare(
    `INSERT INTO shipping_routes (profile_id, country, method, label, currency, cost_first, cost_extra, charge_first, charge_extra,
       max_weight_g, make_min_days, make_max_days, transit_min_days, transit_max_days, duties, duties_cost, excluded_regions,
       source, checked_at, checked_by, active)
     VALUES (?, ?, ?, ?, 'USD', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, '${SOURCE}', ?, 'sample data', 1) ON CONFLICT DO NOTHING`
  );
  for (const [
    country,
    costFirst,
    costExtra,
    first,
    extra,
    min,
    max,
    duties,
    dutiesCost,
  ] of set.lanes) {
    const skip = country === "US" ? '["AK","HI","PR"]' : "[]";
    route.run(
      profileId,
      country,
      "standard",
      "Standard, tracked",
      costFirst,
      costExtra,
      first,
      extra,
      ...set.make,
      min,
      max,
      duties,
      dutiesCost,
      skip,
      now
    );
    if (country === "US" && account === "demo-north") {
      route.run(
        profileId,
        country,
        "express",
        "Express, tracked",
        1500,
        500,
        1600,
        500,
        ...set.make,
        1,
        2,
        "none",
        0,
        skip,
        now
      );
    }
  }
  const market = db.prepare(
    `INSERT INTO markets (country, open, tax_mode, tax_ppm, tax_on_shipping, region_tax, note, reviewed_at, reviewed_by)
     VALUES (?, 1, ?, ?, ?, ?, 'Sample data. No tax or import rule was reviewed.', ?, 'sample data') ON CONFLICT DO NOTHING`
  );
  for (const [country, mode, ppm, onShipping, regions] of MARKETS)
    market.run(country, mode, ppm, onShipping, JSON.stringify(regions), now);
  const compare = db.prepare(
    `INSERT INTO comparison_rows (item, spec, supplier, country, production, production_known, placements, placements_known,
       shipping, shipping_known, supplier_tax, supplier_tax_known, delivery_days, is_sample, source, updated_at)
     VALUES ('Hoodie', 'Size M, front print, one extra placement', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '${SOURCE}', ?) ON CONFLICT DO NOTHING`
  );
  for (const row of COMPARED) compare.run(...row, now);
}
