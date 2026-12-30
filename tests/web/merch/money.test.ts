// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/money.test.ts
 * WHAT: Amounts, rounding, splitting, and the calculator with the plan's cases.
 * WHY: Every figure in the shop is built from these functions.
 */

import { describe, expect, it } from "vitest";
import {
  allocate,
  amountText,
  convert,
  includedTax,
  parseAmount,
  parsePercent,
  parseRate,
  share,
} from "$lib/shared/merch/money";
import { calculateSale, lowestPrice } from "$lib/shared/merch/pricing";
import { dayStart, dayText } from "$lib/shared/merch/days";

const CARD = { ppm: 29_000, fixed: 30 };
const NO_COSTS = {
  production: 0,
  printing: 0,
  shipping: 0,
  packaging: 0,
  supplierTax: 0,
  duties: 0,
  other: 0,
};

describe("amounts", () => {
  it("reads amounts and refuses what is not one", () => {
    expect(parseAmount("18.00", "USD")).toBe(1800);
    expect(parseAmount("18.5", "USD")).toBe(1850);
    expect(parseAmount("1200", "JPY")).toBe(1200);
    for (const wrong of ["", "18.005", "1,800.00", "$18", "abc", "1e3", "12.5.1"])
      expect(parseAmount(wrong, "USD")).toBeNull();
    expect(parseAmount("12.50", "JPY")).toBeNull();
    expect(amountText(5)).toBe("0.05");
    expect(amountText(-1234)).toBe("-12.34");
  });

  it("rounds half up, exactly", () => {
    expect(share(3000, 29_000)).toBe(87);
    expect(share(50, 10_000)).toBe(1);
    expect(share(-50, 10_000)).toBe(-1);
    expect(includedTax(12_000, 200_000)).toBe(2000);
    expect(parsePercent("2.9")).toBe(29_000);
    expect(parsePercent("8.875")).toBe(88_750);
    expect(parsePercent("2,9")).toBeNull();
  });

  it("converts with a decimal rate", () => {
    expect(convert(1000, "EUR", "USD", "1.0843")).toBe(1084);
    expect(convert(1500, "JPY", "USD", "0.0067")).toBe(1005);
    expect(parseRate("0")).toBeNull();
    expect(parseRate("0.000")).toBeNull();
    expect(parseRate("1.08")).toBe("1.08");
  });

  it("splits without losing a cent", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(allocate(5, [0, 0])).toEqual([3, 2]);
    for (let total = -50; total <= 50; total += 7) {
      const parts = allocate(total, [3, 0, 11, 7]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      expect(Math.abs(parts[1]!)).toBe(0);
    }
  });
});

describe("calculator, the plan's worked cases", () => {
  it("shirt at $30 with a cost of $14", () => {
    const sale = calculateSale({
      merchandise: 3000,
      discount: 0,
      shippingCharged: 0,
      tax: 0,
      costs: { ...NO_COSTS, production: 1400 },
      fee: CARD,
    });
    expect(sale).toMatchObject({ fee: 117, contribution: 1483, netSales: 3000 });
    expect(sale.margin! / 10_000).toBeCloseTo(49.43, 2);
  });

  it("needs $30.36 for a margin of 50%", () => {
    const target = { costs: 1400, shippingCharged: 0, tax: 0, fee: CARD, margin: 500_000 };
    expect(lowestPrice(target)).toBe(3036);
    const at = (price: number) =>
      calculateSale({
        merchandise: price,
        discount: 0,
        shippingCharged: 0,
        tax: 0,
        costs: { ...NO_COSTS, production: 1400 },
        fee: CARD,
      });
    expect(at(3036)).toMatchObject({ fee: 118, contribution: 1518 });
    expect(at(3035).contribution / 3035).toBeLessThan(0.5);
  });

  it("international sale keeps tax out of the result", () => {
    const sale = calculateSale({
      merchandise: 4000,
      discount: 0,
      shippingCharged: 1000,
      tax: 500,
      costs: { ...NO_COSTS, production: 1800, shipping: 1200 },
      fee: CARD,
      actualFee: 250,
    });
    expect(sale).toMatchObject({
      charged: 5500,
      netSales: 5000,
      contribution: 1750,
      margin: 350_000,
    });
  });

  it("finds the lowest price for many targets and refuses impossible ones", () => {
    for (const costs of [1, 99, 1400, 2137]) {
      for (const margin of [0, 100_000, 333_333, 700_000]) {
        for (const tax of [0, 137]) {
          const input = { costs, shippingCharged: 600, tax, fee: CARD, margin };
          const price = lowestPrice(input)!;
          const passes = (p: number) => {
            const sale = calculateSale({
              merchandise: p,
              discount: 0,
              shippingCharged: 600,
              tax,
              costs: { ...NO_COSTS, production: costs },
              fee: CARD,
            });
            return sale.contribution * 1_000_000 >= margin * sale.netSales;
          };
          expect(passes(price)).toBe(true);
          if (price > 1) expect(passes(price - 1)).toBe(false);
        }
      }
    }
    expect(
      lowestPrice({ costs: 100, shippingCharged: 0, tax: 0, fee: CARD, margin: 971_000 })
    ).toBeNull();
  });

  it("names a cost nobody knows and has no margin without sales", () => {
    const sale = calculateSale({
      merchandise: 0,
      discount: 0,
      shippingCharged: 0,
      tax: 0,
      costs: { ...NO_COSTS, shipping: null },
      fee: CARD,
    });
    expect(sale.missing).toEqual(["shipping"]);
    expect(sale.margin).toBeNull();
  });
});

describe("days in a time zone", () => {
  it("starts a day where the books are kept, also around a clock change", () => {
    expect(new Date(dayStart("2027-01-01", "America/New_York")!).toISOString()).toBe(
      "2027-01-01T05:00:00.000Z"
    );
    expect(new Date(dayStart("2027-03-14", "America/New_York")!).toISOString()).toBe(
      "2027-03-14T05:00:00.000Z"
    );
    expect(new Date(dayStart("2027-03-15", "America/New_York")!).toISOString()).toBe(
      "2027-03-15T04:00:00.000Z"
    );
    expect(new Date(dayStart("2027-01-01", "Asia/Tokyo")!).toISOString()).toBe(
      "2026-12-31T15:00:00.000Z"
    );
    expect(dayStart("2027-02-30", "UTC")).toBeNull();
    expect(dayText(Date.parse("2027-01-01T03:00:00Z"), "America/New_York")).toBe("2026-12-31");
  });
});
