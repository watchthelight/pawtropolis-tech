// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import {
  amount,
  attempt,
  countryCode,
  flag,
  id,
  optionalAmount,
  percent,
  text,
  whole,
} from "$lib/server/merch/form";
import { allVariants, getVariant } from "$lib/server/merch/products";
import {
  listMarkets,
  listProfiles,
  saveMarket,
  saveRoute,
  setRouteActive,
  splitIntoPackages,
  taxFor,
  type Duties,
  type MarketRow,
} from "$lib/server/merch/shipping";
import { isCurrency, parsePercent } from "$lib/shared/merch/money";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  return {
    profiles: listProfiles(),
    markets: listMarkets().map((market) => ({
      ...market,
      regions: JSON.parse(market.region_tax) as Record<string, number>,
    })),
    variants: allVariants().map(({ id, sku, product_title, color, size }) => ({
      id,
      label: `${product_title}, ${color} ${size} (${sku})`,
    })),
  };
};

const list = (value: string) =>
  value
    .split(/[\s,]+/)
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);

type Event = Parameters<NonNullable<Actions[string]>>[0];
const act =
  <T extends object>(
    work: (form: FormData, actor: string) => string | (T & { message?: string })
  ) =>
  async (event: Event) => {
    const actor = requireMerch(event.locals).id;
    const form = await event.request.formData();
    return attempt<T>(() => work(form, actor));
  };

export const actions: Actions = {
  market: act((form, actor) => {
    const country = countryCode(form);
    const mode = text(form, "tax_mode") as MarketRow["tax_mode"];
    if (!["none", "added", "included"].includes(mode)) throw new Error("Choose how tax works");
    const region_tax: Record<string, number> = {};
    for (const line of text(form, "region_tax")
      .split("\n")
      .filter((part) => part.trim())) {
      const [region, rate] = line.trim().split(/[\s:=]+/);
      const ppm = parsePercent((rate ?? "").replace("%", ""));
      if (!region || ppm === null)
        throw new Error(`Regional tax: "${line.trim()}" should look like ON 13`);
      region_tax[region.toUpperCase()] = ppm;
    }
    saveMarket(
      {
        country,
        open: flag(form, "open"),
        tax_mode: mode,
        tax_ppm: percent(form, "tax", "Tax"),
        tax_on_shipping: flag(form, "tax_on_shipping"),
        region_tax,
        note: text(form, "note", 1000),
      },
      flag(form, "reviewed"),
      actor
    );
    return `${country} is saved`;
  }),
  route: act((form, actor) => {
    const currency = text(form, "currency").toUpperCase();
    if (!isCurrency(currency)) throw new Error("This currency is not known");
    const label = text(form, "label", 60);
    if (!label) throw new Error("Write a name for the method");
    const duties = text(form, "duties") as Duties;
    if (!["none", "prepaid", "recipient"].includes(duties))
      throw new Error("Choose who pays import charges");
    const days = (name: string, title: string) => whole(form, name, title, 120);
    const country = countryCode(form);
    saveRoute(
      {
        profile_id: id(form, "profile"),
        country,
        currency,
        label,
        duties,
        method:
          text(form, "method", 40)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-") || "standard",
        cost_first: amount(form, "cost_first", "Cost, first item", currency),
        cost_extra: amount(form, "cost_extra", "Cost, more items", currency),
        charge_first: amount(form, "charge_first", "Charge, first item"),
        charge_extra: amount(form, "charge_extra", "Charge, more items"),
        max_weight_g:
          text(form, "max_weight_g") === "" ? null : whole(form, "max_weight_g", "Weight limit"),
        tracked: flag(form, "tracked") ? 1 : 0,
        make_min_days: days("make_min_days", "Production days"),
        make_max_days: days("make_max_days", "Production days"),
        transit_min_days: days("transit_min_days", "Transit days"),
        transit_max_days: days("transit_max_days", "Transit days"),
        duties_cost: optionalAmount(form, "duties_cost", "Prepaid charges", currency) ?? 0,
        excluded_regions: list(text(form, "excluded_regions")),
        excluded_postcodes: list(text(form, "excluded_postcodes")),
        source: text(form, "source", 300),
      },
      flag(form, "active"),
      actor
    );
    return `The rate to ${country} is saved and counts as checked today`;
  }),
  toggle: act((form, actor) => {
    setRouteActive(id(form, "id"), flag(form, "on"), actor);
    return flag(form, "on") ? "The rate is in use again" : "The rate is switched off";
  }),
  quote: act((form) => {
    const items = [1, 2, 3].flatMap((n) => {
      const variant = getVariant(Number(form.get(`variant${n}`)));
      return variant ? [{ variant, quantity: whole(form, `quantity${n}`, "Count", 99) || 1 }] : [];
    });
    if (items.length === 0) throw new Error("Choose at least one item");
    const to = {
      country: countryCode(form),
      region: text(form, "region").toUpperCase(),
      postcode: text(form, "postcode"),
    };
    const packages = splitIntoPackages(items, to);
    const shipping = packages.reduce((sum, pack) => sum + (pack.options[0]?.charge ?? 0), 0);
    const tax = taxFor(
      to,
      items.map(({ variant, quantity }) => (variant.price ?? 0) * quantity),
      shipping
    );
    const names = new Map(items.map(({ variant }) => [variant.id, variant.sku]));
    return {
      message: "",
      quote: {
        country: to.country,
        tax,
        packages: packages.map((pack) => ({
          ...pack,
          items: pack.items.map((item) => `${item.quantity} x ${names.get(item.variantId)}`),
        })),
      },
    };
  }),
};
