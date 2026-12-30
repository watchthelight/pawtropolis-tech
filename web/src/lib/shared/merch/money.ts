/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/money.ts
 * WHAT: Amounts in whole minor units (cents), rates in parts per million.
 * WHY: A price, a fee or a tax must never be a floating point number. Every
 *      rounding of the shop happens in this file, half up, once.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

/** Digits after the point, for the currencies the shop accepts as a cost or a price. */
const DECIMALS: Record<string, number> = {
  USD: 2,
  CAD: 2,
  EUR: 2,
  GBP: 2,
  AUD: 2,
  NZD: 2,
  CHF: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  PLN: 2,
  CZK: 2,
  JPY: 0,
};

export const CURRENCIES = Object.keys(DECIMALS);
export const PPM = 1_000_000;

export function isCurrency(code: string): boolean {
  return Object.hasOwn(DECIMALS, code);
}

function decimalsOf(currency: string): number {
  const digits = DECIMALS[currency];
  if (digits === undefined) throw new Error(`Unknown currency: ${currency}`);
  return digits;
}

/** Reads "18.00". Null when it is no plain amount or has more decimals than the currency. */
export function parseAmount(text: string, currency: string): number | null {
  const match = /^(-?)(\d{1,10})(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const digits = decimalsOf(currency);
  const fraction = match[3] ?? "";
  if (fraction.length > digits) return null;
  const minor = Number(match[2]! + fraction.padEnd(digits, "0"));
  return match[1] ? -minor || 0 : minor;
}

/** "18.00", without a currency sign. The counterpart of parseAmount. */
export function amountText(minor: number, currency = "USD"): string {
  const digits = decimalsOf(currency);
  const sign = minor < 0 ? "-" : "";
  const raw = String(Math.abs(minor)).padStart(digits + 1, "0");
  return digits === 0 ? sign + raw : `${sign}${raw.slice(0, -digits)}.${raw.slice(-digits)}`;
}

export function formatMoney(minor: number, currency = "USD"): string {
  const digits = decimalsOf(currency);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}

/** Integer division, half away from zero. */
function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const rounded = (abs * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** A share of an amount, the share in parts per million. 2.9% is 29000. */
export function share(minor: number, ppm: number): number {
  return Number(divideHalfUp(BigInt(minor) * BigInt(ppm), BigInt(PPM)));
}

/** The tax inside a price that already includes it. */
export function includedTax(gross: number, ppm: number): number {
  return Number(divideHalfUp(BigInt(gross) * BigInt(ppm), BigInt(PPM + ppm)));
}

/** "2.9" to 29000. Null when it is no percentage with at most four decimals. */
export function parsePercent(text: string): number | null {
  const match = /^(-?)(\d{1,5})(?:\.(\d{1,4}))?$/.exec(text.trim());
  if (!match) return null;
  const ppm = Number(match[2]) * 10_000 + Number((match[3] ?? "").padEnd(4, "0"));
  return match[1] ? -ppm || 0 : ppm;
}

export function percentText(ppm: number, decimals = 2): string {
  return (ppm / 10_000).toFixed(decimals);
}

/** An exchange rate as written, for example "1.0843". Null when it is not positive. */
export function parseRate(text: string): string | null {
  const clean = text.trim();
  if (!/^\d{1,6}(\.\d{1,10})?$/.test(clean) || !/[1-9]/.test(clean)) return null;
  return clean;
}

/** Converts with an exact decimal rate: one unit of `from` is `rate` units of `to`. */
export function convert(minor: number, from: string, to: string, rate: string): number {
  const [whole, fraction = ""] = rate.split(".");
  const scaled = BigInt(whole! + fraction);
  const shift = decimalsOf(to) - decimalsOf(from);
  let numerator = BigInt(minor) * scaled;
  let denominator = 10n ** BigInt(fraction.length);
  if (shift >= 0) numerator *= 10n ** BigInt(shift);
  else denominator *= 10n ** BigInt(-shift);
  return Number(divideHalfUp(numerator, denominator));
}

/**
 * Splits an amount by weight. The parts always add up to the amount: what
 * rounding leaves over goes to the largest remainders, the earlier line first.
 * With no weight at all the split is even.
 */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  if (weights.some((w) => w < 0)) throw new Error("Weights must not be negative");
  const sum = weights.reduce((a, b) => a + b, 0);
  const used = sum > 0 ? weights.map(BigInt) : weights.map(() => 1n);
  const base = sum > 0 ? BigInt(sum) : BigInt(weights.length);
  const sign = total < 0 ? -1 : 1;
  const amount = BigInt(Math.abs(total));
  const parts = used.map((w) => (amount * w) / base);
  const remainders = used.map((w, index) => ({ index, rest: (amount * w) % base }));
  let left = Number(amount - parts.reduce((a, b) => a + b, 0n));
  remainders.sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1));
  for (const { index } of remainders) {
    if (left === 0) break;
    parts[index]! += 1n;
    left -= 1;
  }
  return parts.map((part) => Number(part) * sign || 0);
}
