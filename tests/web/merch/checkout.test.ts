// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/checkout.test.ts
 * WHAT: What can be sold, where it ships, what a quote holds and when it ends.
 * WHY: A customer must never pay a price or a rate that is not true any more.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addressRule, checkAddress, normalizeAddress } from "$lib/shared/merch/countries";
import {
  acceptPrices,
  addToCart,
  readCart,
  resolveCart,
  setQuantity,
  writeCart,
} from "$lib/server/merch/cart";
import { merchDb } from "$lib/server/merch/db";
import { addRate } from "$lib/server/merch/fx";
import { findByToken, placeOrder } from "$lib/server/merch/orders";
import {
  allowBelowFloor,
  approveArtwork,
  changeSlug,
  checklist,
  getProduct,
  getVariant,
  isSellable,
  newArtworkRevision,
  priceHistory,
  publish,
  publishDue,
  setPrices,
  setReadyMade,
  setState,
  variantIssues,
} from "$lib/server/merch/products";
import {
  buildQuote,
  CheckoutError,
  confirmQuote,
  getQuote,
  purgeQuotes,
  saveQuote,
} from "$lib/server/merch/quotes";
import { saveSettings } from "$lib/server/merch/settings";
import { saveMarket, shopCountries, splitIntoPackages, taxFor } from "$lib/server/merch/shipping";
import {
  ACTOR,
  address,
  cartOf,
  closeShop,
  DEMO_FILE,
  draft,
  importText,
  openShop,
  sku,
  stockedShop,
} from "./_shop.js";

const code = (work: () => unknown) => {
  try {
    work();
  } catch (err) {
    if (err instanceof CheckoutError) return err.code;
    throw err;
  }
  return "no error";
};
const sql = (text: string, ...values: unknown[]) =>
  merchDb()
    .prepare(text)
    .run(...values);

afterAll(closeShop);

describe("what can be sold", () => {
  beforeEach(openShop);

  it("blocks the missing print file and the unavailable size of the plan's file", () => {
    importText(DEMO_FILE);
    draft("Pawtropolis Hoodie");
    approveArtwork("DEMO-PAW-1", true, ACTOR);
    const keys = (name: string) => variantIssues(getVariant(sku(name))!).map((issue) => issue.key);
    expect(keys("N-INK-S")).toEqual(["unavailable", "price"]);
    expect(keys("N-INK-XL")).toEqual(["artwork", "price"]);
    expect(keys("N-PINE-M")).toEqual(["price"]);
    setReadyMade(sku("N-INK-XL"), true, ACTOR);
    expect(keys("N-INK-XL")).toEqual(["price"]);
  });

  it("does not publish before the checklist is done, and says what is open", () => {
    importText(DEMO_FILE);
    const product = draft("Pawtropolis Tee");
    expect(() => publish(product, null, ACTOR)).toThrow(/Not ready/);
    expect(
      checklist(product)
        .filter((point) => !point.ok)
        .map((point) => point.key)
    ).toEqual(["texts", "artwork", "images", "price"]);
  });

  it("wants a reason for a price under the margin floor", () => {
    stockedShop();
    setPrices([{ variantId: sku("S-INK-M"), price: 1500 }], "Sale", ACTOR);
    expect(isSellable(getVariant(sku("S-INK-M"))!)).toBe(false);
    expect(() => allowBelowFloor(sku("S-INK-M"), " ", ACTOR)).toThrow();
    allowBelowFloor(sku("S-INK-M"), "Clearance", ACTOR);
    expect(isSellable(getVariant(sku("S-INK-M"))!)).toBe(true);
    expect(priceHistory()[0]).toMatchObject({
      old_price: 3000,
      new_price: 1500,
      reason: "Sale",
      actor: ACTOR,
    });
  });

  it("publishes on time, and a scheduled product that is not ready goes back to draft", () => {
    const { tee, hoodie } = stockedShop();
    for (const id of [tee, hoodie]) {
      setState(id, "draft", ACTOR);
      publish(id, Date.now() + 60_000, ACTOR);
    }
    approveArtwork("DEMO-PAW-2", false, ACTOR);
    publishDue();
    expect(getProduct(tee)!.state).toBe("scheduled");
    publishDue(Date.now() + 120_000);
    expect([getProduct(tee)!.state, getProduct(hoodie)!.state]).toEqual(["draft", "published"]);
  });

  it("changes a public address only with a yes", () => {
    const { tee } = stockedShop();
    expect(() => changeSlug(tee, "new tee", false, ACTOR)).toThrow(/public already/);
    expect(changeSlug(tee, "New Tee!", true, ACTOR)).toBe("new-tee");
    expect(() => changeSlug(tee, "pawtropolis-hoodie", true, ACTOR)).toThrow(/Another product/);
  });

  it("treats a cost in a currency without a rate as unknown", () => {
    stockedShop();
    sql("UPDATE source_variants SET currency = 'EUR' WHERE sku = 'S-INK-M'");
    expect(variantIssues(getVariant(sku("S-INK-M"))!).map((issue) => issue.key)).toContain("rate");
    addRate({ currency: "EUR", rate: "1.08", source: "test", as_of: Date.now() }, ACTOR);
    expect(variantIssues(getVariant(sku("S-INK-M"))!)).toEqual([]);
  });
});

describe("addresses", () => {
  it("asks for what the country has", () => {
    for (const country of ["US", "CA", "GB", "DE", "AU", "HK"])
      expect(checkAddress(normalizeAddress(address(country)))).toEqual({});
    expect(checkAddress(normalizeAddress(address("US", { region: "georgia" })))).toEqual({});
    expect(checkAddress(normalizeAddress(address("US", { postcode: "M5V" })))).toHaveProperty(
      "postcode"
    );
    expect(checkAddress(normalizeAddress(address("US", { region: "" })))).toHaveProperty("region");
    expect(checkAddress(normalizeAddress(address("CA", { name: "  " })))).toHaveProperty("name");
    expect(checkAddress(normalizeAddress(address("DE", { name: "Łukasz 山田 Ödön" })))).toEqual({});
    expect(addressRule("HK").postcode).toBe("none");
    expect(normalizeAddress(address("CA", { postcode: " m5v  3l9 " })).postcode).toBe("M5V 3L9");
  });
});

describe("shipping", () => {
  beforeEach(() => void stockedShop());
  const split = (items: Record<string, number>, to = address()) =>
    splitIntoPackages(resolveCart(cartOf(items)), to);

  it("makes one package per supplier and prices further items lower", () => {
    const groups = split({ "N-PINE-M": 2, "N-INK-M": 1, "S-INK-M": 1 });
    expect(
      groups.map((group) => [group.supplierName, group.options[0]!.charge, group.options[0]!.cost])
    ).toEqual([
      ["Demo North", 1000 + 2 * 400, 1200 + 2 * 400],
      ["Demo South", 900, 900],
    ]);
  });

  it("has no rate for a closed country, an excluded state or an unchecked route", () => {
    expect(split({ "N-PINE-M": 1 }, address("FR"))[0]).toMatchObject({
      options: [],
      problem: expect.stringContaining("France"),
    });
    expect(
      split({ "N-PINE-M": 1 }, address("US", { region: "AK", postcode: "99501" }))[0]!.problem
    ).toMatch(/region/);
    sql("UPDATE shipping_routes SET checked_at = NULL WHERE country = 'CA'");
    expect(split({ "N-PINE-M": 1 })[0]!.problem).toMatch(/does not ship to Canada/);
    expect(shopCountries().map((country) => country.code)).not.toContain("CA");
  });

  it("stops at the weight limit, and at a weight nobody knows", () => {
    sql("UPDATE shipping_routes SET max_weight_g = 1000");
    expect(split({ "N-PINE-M": 1 })[0]!.problem).toMatch(/weight .* not known/);
    sql("UPDATE source_variants SET weight_g = 600");
    expect(split({ "N-PINE-M": 1 })[0]!.problem).toBeNull();
    expect(split({ "N-PINE-M": 2 })[0]!.problem).toMatch(/too heavy/);
  });

  it("knows tax on top, tax inside and tax per region", () => {
    expect(taxFor(address("CA"), [4000], 1000)).toMatchObject({
      mode: "added",
      lines: [520],
      shipping: 130,
      total: 650,
    });
    expect(taxFor(address("CA", { region: "AB" }), [4000], 1000)).toMatchObject({ total: 250 });
    expect(taxFor(address("GB"), [12_000], 1200)).toMatchObject({
      mode: "included",
      lines: [2000],
      shipping: 200,
    });
    expect(taxFor(address("HK"), [4000], 1000).total).toBe(0);
  });

  it("opens a country only after its review", () => {
    const market = {
      country: "FR",
      open: true,
      tax_mode: "included" as const,
      tax_ppm: 200_000,
      tax_on_shipping: true,
      region_tax: {},
      note: "Checked",
    };
    expect(() => saveMarket(market, false, ACTOR)).toThrow(/review/);
    expect(() => saveMarket({ ...market, note: "" }, true, ACTOR)).toThrow(/what was reviewed/);
    saveMarket(market, true, ACTOR);
    expect(shopCountries().map((country) => country.code)).not.toContain("FR");
  });
});

describe("cart and quote", () => {
  beforeEach(() => void stockedShop());

  it("trusts nothing in the cookie", () => {
    for (const bad of [
      undefined,
      "",
      "x",
      "{}",
      '[["1",1,1]]',
      "[[1,-1,5]]",
      "[[1,1.5,5]]",
      "[[1,1]]",
    ])
      expect(readCart(bad)).toEqual([]);
    expect(readCart("[[1,999,5],[1,2,5]]")).toEqual([{ variantId: 1, quantity: 10, seenPrice: 5 }]);
    const lines = addToCart(addToCart([], sku("N-PINE-M"), 2), sku("N-PINE-M"), 1);
    expect(readCart(writeCart(lines))).toEqual([
      { variantId: sku("N-PINE-M"), quantity: 3, seenPrice: 4400 },
    ]);
    expect(setQuantity(lines, sku("N-PINE-M"), 0)).toEqual([]);
    expect(() => addToCart([], sku("N-INK-S"), 1)).toThrow(/not available/);
  });

  it("adds up, with tax outside and inside the price", () => {
    const quote = (country: string) =>
      buildQuote(cartOf({ "N-PINE-M": 1, "S-INK-M": 1 }), "a@example.com", address(country));
    expect(quote("CA")).toMatchObject({
      merchandise: 7400,
      shipping: 1900,
      tax: 962 + 247,
      total: 7400 + 1900 + 1209,
    });
    expect(quote("GB")).toMatchObject({ merchandise: 7400, shipping: 2500, total: 9900 });
    const uk = quote("GB");
    expect(uk.tax).toBe(
      uk.lines.reduce((sum, line) => sum + line.tax, 0) +
        uk.packages.reduce((sum, group) => sum + group.tax, 0)
    );
    expect(uk.packages[0]!.chosen.duties).toBe("recipient");
    expect(uk.packages[0]!.deliveryTo).toBeGreaterThan(uk.packages[0]!.deliveryFrom);
  });

  it("lets the customer choose a faster method", () => {
    const cart = cartOf({ "N-PINE-M": 1 });
    expect(buildQuote(cart, "a@example.com", address("US")).packages[0]!.chosen.method).toBe(
      "standard"
    );
    expect(buildQuote(cart, "a@example.com", address("US"), ["express"]).shipping).toBe(1600);
    expect(buildQuote(cart, "a@example.com", address("US"), ["rocket"]).shipping).toBe(600);
  });

  it("names the item that stops the order", () => {
    try {
      buildQuote(cartOf({ "N-PINE-M": 1, "S-INK-M": 1 }), "a@example.com", address("HK"));
      expect.unreachable();
    } catch (err) {
      expect(err).toMatchObject({
        code: "no_shipping",
        variantIds: [sku("S-INK-M")],
        message: expect.stringContaining("Pawtropolis Tee"),
      });
    }
    const cart = cartOf({ "N-PINE-M": 1 });
    setPrices([{ variantId: sku("N-PINE-M"), price: 4500 }], "Up", ACTOR);
    expect(code(() => buildQuote(cart, "a@example.com", address()))).toBe("price_changed");
    expect(code(() => buildQuote(acceptPrices(cart), "a@example.com", address()))).toBe("no error");
    sql("UPDATE source_variants SET availability = 'unavailable'");
    expect(code(() => buildQuote(acceptPrices(cart), "a@example.com", address()))).toBe(
      "unavailable"
    );
    expect(code(() => buildQuote([], "a@example.com", address()))).toBe("empty");
  });

  it("ends a quote with time, another cart, a new cost, a new rate or new artwork", () => {
    const cart = cartOf({ "N-PINE-M": 1 });
    const fresh = () => saveQuote(cart, buildQuote(cart, "a@example.com", address()));
    expect(code(() => confirmQuote(fresh(), cart))).toBe("no error");
    expect(code(() => confirmQuote(fresh(), cart, Date.now() + 31 * 60_000))).toBe("stale");
    expect(code(() => confirmQuote(fresh(), cartOf({ "N-PINE-M": 2 })))).toBe("stale");
    const changes = [
      () => sql("UPDATE shipping_routes SET charge_first = charge_first + 1 WHERE country = 'CA'"),
      () => sql("UPDATE source_variants SET cost = cost + 1"),
      () => sql("UPDATE markets SET region_tax = '{}' WHERE country = 'CA'"),
      () => (newArtworkRevision("DEMO-PAW-1", ACTOR), approveArtwork("DEMO-PAW-1", true, ACTOR)),
    ];
    for (const change of changes) {
      const quote = fresh();
      change();
      expect(code(() => confirmQuote(quote, cart))).toBe("stale");
    }
  });

  it("opens one payment page for two presses, and none when the shop is shut", async () => {
    const cart = cartOf({ "N-PINE-M": 1 });
    const quote = saveQuote(cart, buildQuote(cart, "a@example.com", address()));
    const first = await placeOrder(quote.id, cart);
    expect(await placeOrder(quote.id, cart)).toEqual(first);
    expect(merchDb().prepare("SELECT COUNT(*) FROM orders").pluck().get()).toBe(1);
    expect(findByToken(first.token)!.payment_state).toBe("pending");
    expect(findByToken(first.token, Date.now() + 181 * 86_400_000)).toBeNull();
    expect(findByToken("guess")).toBeNull();
    saveSettings({ checkoutOpen: false }, ACTOR);
    await expect(placeOrder(quote.id, cart)).rejects.toMatchObject({ code: "closed" });
  });

  it("deletes the addresses of offers nobody used", () => {
    const cart = cartOf({ "N-PINE-M": 1 });
    const quote = saveQuote(cart, buildQuote(cart, "a@example.com", address()));
    expect(purgeQuotes()).toBe(0);
    expect(purgeQuotes(Date.now() + 2 * 86_400_000)).toBe(1);
    expect(getQuote(quote.id)).toBeNull();
  });
});
