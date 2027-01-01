/**
 * Pawtropolis Tech -- web/src/lib/server/merch/shipping.ts
 * WHAT: Routes, open countries, and the split of a cart into packages with rates.
 * WHY: A country is shippable only when somebody has checked the rate and the
 *      rules. Everything unknown is unavailable. There is no fallback rate.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { countryName } from "$lib/shared/merch/countries";
import { includedTax, share } from "$lib/shared/merch/money";
import { audit } from "./audit";
import { inTransaction, merchDb } from "./db";
import { toReporting } from "./fx";
import type { VariantRow } from "./products";

export type Duties = "none" | "prepaid" | "recipient";

export interface RouteRow {
  id: number;
  profile_id: number;
  country: string;
  method: string;
  label: string;
  /** Currency of what the supplier charges. The customer's price is in the shop's currency. */
  currency: string;
  cost_first: number;
  cost_extra: number;
  charge_first: number;
  charge_extra: number;
  max_weight_g: number | null;
  tracked: number;
  make_min_days: number;
  make_max_days: number;
  transit_min_days: number;
  transit_max_days: number;
  duties: Duties;
  duties_cost: number;
  excluded_regions: string;
  excluded_postcodes: string;
  source: string;
  checked_at: number | null;
  checked_by: string | null;
  active: number;
}

export interface ProfileRow {
  id: number;
  supplier_id: number;
  supplier_name: string;
  key: string;
  name: string;
  ships_from: string;
}

export interface MarketRow {
  country: string;
  open: number;
  tax_mode: "none" | "added" | "included";
  tax_ppm: number;
  tax_on_shipping: number;
  region_tax: string;
  note: string;
  reviewed_at: number | null;
  reviewed_by: string | null;
}

export function listProfiles(): Array<ProfileRow & { routes: RouteRow[] }> {
  const profiles = merchDb()
    .prepare(
      "SELECT p.*, s.name AS supplier_name FROM shipping_profiles p JOIN suppliers s ON s.id = p.supplier_id ORDER BY s.name, p.key"
    )
    .all() as ProfileRow[];
  const routes = merchDb()
    .prepare("SELECT * FROM shipping_routes ORDER BY country, method")
    .all() as RouteRow[];
  return profiles.map((profile) => ({
    ...profile,
    routes: routes.filter((route) => route.profile_id === profile.id),
  }));
}

export type RouteInput = Omit<
  RouteRow,
  "id" | "checked_at" | "checked_by" | "active" | "excluded_regions" | "excluded_postcodes"
> & {
  excluded_regions: string[];
  excluded_postcodes: string[];
};

/** Saving a rate says that somebody looked at it now. */
export function saveRoute(route: RouteInput, active: boolean, actor: string): void {
  if (
    route.make_max_days < route.make_min_days ||
    route.transit_max_days < route.transit_min_days
  ) {
    throw new Error("The longest time is shorter than the shortest");
  }
  merchDb()
    .prepare(
      `INSERT INTO shipping_routes (profile_id, country, method, label, currency, cost_first, cost_extra, charge_first, charge_extra,
         max_weight_g, tracked, make_min_days, make_max_days, transit_min_days, transit_max_days, duties, duties_cost,
         excluded_regions, excluded_postcodes, source, checked_at, checked_by, active)
       VALUES (@profile_id, @country, @method, @label, @currency, @cost_first, @cost_extra, @charge_first, @charge_extra,
         @max_weight_g, @tracked, @make_min_days, @make_max_days, @transit_min_days, @transit_max_days, @duties, @duties_cost,
         @excluded_regions, @excluded_postcodes, @source, @now, @actor, @active)
       ON CONFLICT (profile_id, country, method) DO UPDATE SET label = excluded.label, currency = excluded.currency,
         cost_first = excluded.cost_first, cost_extra = excluded.cost_extra, charge_first = excluded.charge_first,
         charge_extra = excluded.charge_extra, max_weight_g = excluded.max_weight_g, tracked = excluded.tracked,
         make_min_days = excluded.make_min_days, make_max_days = excluded.make_max_days,
         transit_min_days = excluded.transit_min_days, transit_max_days = excluded.transit_max_days,
         duties = excluded.duties, duties_cost = excluded.duties_cost, excluded_regions = excluded.excluded_regions,
         excluded_postcodes = excluded.excluded_postcodes, source = excluded.source, checked_at = excluded.checked_at,
         checked_by = excluded.checked_by, active = excluded.active`
    )
    .run({
      ...route,
      excluded_regions: JSON.stringify(route.excluded_regions),
      excluded_postcodes: JSON.stringify(route.excluded_postcodes),
      now: Date.now(),
      actor,
      active: active ? 1 : 0,
    });
  audit(actor, "route.save", "route", `${route.profile_id}/${route.country}/${route.method}`, {
    active,
  });
}

export function setRouteActive(id: number, active: boolean, actor: string): void {
  merchDb()
    .prepare("UPDATE shipping_routes SET active = ? WHERE id = ?")
    .run(active ? 1 : 0, id);
  audit(actor, active ? "route.open" : "route.close", "route", id);
}

export function listMarkets(): MarketRow[] {
  return merchDb().prepare("SELECT * FROM markets ORDER BY country").all() as MarketRow[];
}

function getMarket(country: string): MarketRow | null {
  return (
    (merchDb().prepare("SELECT * FROM markets WHERE country = ?").get(country) as
      MarketRow | undefined) ?? null
  );
}

export interface MarketInput {
  country: string;
  open: boolean;
  tax_mode: MarketRow["tax_mode"];
  tax_ppm: number;
  tax_on_shipping: boolean;
  region_tax: Record<string, number>;
  note: string;
}

/** `reviewed` is the operator's word that tax, import and consumer rules were looked at. */
export function saveMarket(market: MarketInput, reviewed: boolean, actor: string): void {
  if (market.open && !reviewed) throw new Error("A country opens only after its review");
  if (market.open && !market.note.trim())
    throw new Error("Write what was reviewed, so it can be checked later");
  inTransaction(() => {
    merchDb()
      .prepare(
        `INSERT INTO markets (country, open, tax_mode, tax_ppm, tax_on_shipping, region_tax, note, reviewed_at, reviewed_by)
         VALUES (@country, @open, @tax_mode, @tax_ppm, @tax_on_shipping, @region_tax, @note, @at, @by)
         ON CONFLICT (country) DO UPDATE SET open = excluded.open, tax_mode = excluded.tax_mode, tax_ppm = excluded.tax_ppm,
           tax_on_shipping = excluded.tax_on_shipping, region_tax = excluded.region_tax, note = excluded.note,
           reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by`
      )
      .run({
        ...market,
        open: market.open ? 1 : 0,
        tax_on_shipping: market.tax_on_shipping ? 1 : 0,
        region_tax: JSON.stringify(market.region_tax),
        at: reviewed ? Date.now() : null,
        by: reviewed ? actor : null,
      });
    audit(actor, "market.save", "market", market.country, { open: market.open, reviewed });
  });
}

export function isOpenMarket(country: string): boolean {
  const market = getMarket(country);
  return !!market && market.open === 1 && market.reviewed_at !== null;
}

/** The countries a customer can choose: open, reviewed, and with at least one checked route. */
export function shopCountries(): Array<{ code: string; name: string }> {
  const codes = merchDb()
    .prepare(
      `SELECT DISTINCT m.country FROM markets m JOIN shipping_routes r ON r.country = m.country
       WHERE m.open = 1 AND m.reviewed_at IS NOT NULL AND r.active = 1 AND r.checked_at IS NOT NULL`
    )
    .pluck()
    .all() as string[];
  return codes
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface CartItem {
  variant: VariantRow;
  quantity: number;
}

export interface Destination {
  country: string;
  region: string;
  postcode: string;
}

export interface MethodOption {
  method: string;
  label: string;
  /** What the customer pays for this package, in cents. */
  charge: number;
  /** What the supplier takes, in cents of the reporting currency. */
  cost: number;
  dutiesCost: number;
  tracked: boolean;
  duties: Duties;
  makeDays: [number, number];
  transitDays: [number, number];
}

export interface PackageQuote {
  supplierId: number;
  supplierName: string;
  profileId: number;
  items: Array<{ variantId: number; quantity: number }>;
  options: MethodOption[];
  /** Set when this package cannot go to the address. Names what stops it. */
  problem: string | null;
}

export function routeOption(route: RouteRow, units: number): MethodOption | null {
  const cost = toReporting(route.cost_first + route.cost_extra * (units - 1), route.currency);
  const duties = toReporting(route.duties_cost * units, route.currency);
  if (!cost || !duties) return null;
  return {
    method: route.method,
    label: route.label,
    charge: route.charge_first + route.charge_extra * (units - 1),
    cost: cost.amount,
    dutiesCost: route.duties === "prepaid" ? duties.amount : 0,
    tracked: route.tracked === 1,
    duties: route.duties,
    makeDays: [route.make_min_days, route.make_max_days],
    transitDays: [route.transit_min_days, route.transit_max_days],
  };
}

function excluded(route: RouteRow, to: Destination): boolean {
  const regions = JSON.parse(route.excluded_regions) as string[];
  const postcodes = JSON.parse(route.excluded_postcodes) as string[];
  const postcode = to.postcode.replaceAll(" ", "").toUpperCase();
  return (
    (to.region !== "" && regions.includes(to.region)) ||
    (postcode !== "" &&
      postcodes.some((prefix) => postcode.startsWith(prefix.replaceAll(" ", "").toUpperCase())))
  );
}

/** One package per supplier and shipping profile, cheapest method first. */
export function splitIntoPackages(items: CartItem[], to: Destination): PackageQuote[] {
  const groups = new Map<string, { first: VariantRow; items: CartItem[] }>();
  for (const item of items) {
    const key = `${item.variant.supplier_id}/${item.variant.profile_id}`;
    const group = groups.get(key) ?? { first: item.variant, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  const marketOpen = isOpenMarket(to.country);
  return [...groups.values()].map(({ first, items: inside }) => {
    const units = inside.reduce((sum, item) => sum + item.quantity, 0);
    const base = {
      supplierId: first.supplier_id,
      supplierName: first.supplier_name,
      profileId: first.profile_id ?? 0,
      items: inside.map((item) => ({ variantId: item.variant.id, quantity: item.quantity })),
    };
    const stop = (problem: string): PackageQuote => ({ ...base, options: [], problem });
    if (!marketOpen) return stop(`We do not ship to ${countryName(to.country)} yet`);
    if (first.profile_id === null) return stop("There is no shipping rate for this item");
    const routes = merchDb()
      .prepare(
        "SELECT * FROM shipping_routes WHERE profile_id = ? AND country = ? AND active = 1 AND checked_at IS NOT NULL"
      )
      .all(first.profile_id, to.country) as RouteRow[];
    if (routes.length === 0) return stop(`This item does not ship to ${countryName(to.country)}`);
    const reachable = routes.filter((route) => !excluded(route, to));
    if (reachable.length === 0)
      return stop("This item does not ship to that region or postal code");
    const weights = inside.map((item) =>
      item.variant.weight_g === null ? null : item.variant.weight_g * item.quantity
    );
    const weight = weights.includes(null) ? null : weights.reduce<number>((sum, w) => sum + w!, 0);
    const fitting = reachable.filter(
      (route) => route.max_weight_g === null || (weight !== null && weight <= route.max_weight_g)
    );
    if (fitting.length === 0) {
      return stop(
        weight === null
          ? "The weight of this item is not known, so the rate is not either"
          : "The package is too heavy for this country. Order fewer items"
      );
    }
    const options = fitting
      .flatMap((route) => routeOption(route, units) ?? [])
      .sort((a, b) => a.charge - b.charge);
    if (options.length === 0)
      return stop("The rate for this country cannot be worked out right now");
    return { ...base, options, problem: null };
  });
}

export interface TaxResult {
  mode: MarketRow["tax_mode"];
  ppm: number;
  /** Per line, in the order given. */
  lines: number[];
  shipping: number;
  total: number;
}

/** Tax per line and on shipping, each rounded once. `included` takes it out of the shown price. */
export function taxFor(to: Destination, lineAmounts: number[], shipping: number): TaxResult {
  const market = getMarket(to.country);
  const mode = market?.tax_mode ?? "none";
  const regional = market
    ? (JSON.parse(market.region_tax) as Record<string, number>)[to.region]
    : undefined;
  const ppm = mode === "none" ? 0 : (regional ?? market!.tax_ppm);
  const of = (amount: number) =>
    mode === "included" ? includedTax(amount, ppm) : share(amount, ppm);
  const lines = lineAmounts.map(of);
  const onShipping = market?.tax_on_shipping ? of(shipping) : 0;
  return {
    mode,
    ppm,
    lines,
    shipping: onShipping,
    total: lines.reduce((a, b) => a + b, 0) + onShipping,
  };
}

/** Counts only Monday to Friday, like carriers do. */
export function addWorkDays(from: number, days: number): number {
  const date = new Date(from);
  for (let left = days; left > 0;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) left--;
  }
  return date.getTime();
}
