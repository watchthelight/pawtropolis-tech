/**
 * Pawtropolis Tech -- web/src/lib/server/merch/fx.ts
 * WHAT: Exchange rates to the reporting currency, entered by hand with a source.
 * WHY: A cost in another currency is unknown until there is a rate. A guessed or
 *      missing rate must block a price, never count as zero.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { convert } from "$lib/shared/merch/money";
import { audit } from "./audit";
import { merchDb } from "./db";

export const REPORTING_CURRENCY = "USD";
const OLD_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export interface FxRate {
  currency: string;
  /** One unit of the currency in the reporting currency. */
  rate: string;
  source: string;
  as_of: number;
}

export function latestRate(currency: string): FxRate | null {
  return (
    (merchDb()
      .prepare(
        "SELECT currency, rate, source, as_of FROM fx_rates WHERE currency = ? ORDER BY as_of DESC, id DESC LIMIT 1"
      )
      .get(currency) as FxRate | undefined) ?? null
  );
}

export function rateIsOld(rate: FxRate, now = Date.now()): boolean {
  return now - rate.as_of > OLD_AFTER_MS;
}

export function listRates(): FxRate[] {
  return merchDb()
    .prepare(
      `SELECT currency, rate, source, as_of FROM fx_rates r
       WHERE id = (SELECT id FROM fx_rates WHERE currency = r.currency ORDER BY as_of DESC, id DESC LIMIT 1)
       ORDER BY currency`
    )
    .all() as FxRate[];
}

export function addRate(rate: FxRate, actor: string): void {
  merchDb()
    .prepare(
      "INSERT INTO fx_rates (currency, rate, source, as_of, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(rate.currency, rate.rate, rate.source, rate.as_of, Date.now(), actor);
  audit(actor, "fx.add", "fx", rate.currency, { rate: rate.rate, source: rate.source });
}

/** The amount in the reporting currency with the rate used, or null without a rate. */
export function toReporting(
  amount: number,
  currency: string
): { amount: number; rate: string | null } | null {
  if (currency === REPORTING_CURRENCY) return { amount, rate: null };
  const rate = latestRate(currency);
  if (!rate) return null;
  return { amount: convert(amount, currency, REPORTING_CURRENCY, rate.rate), rate: rate.rate };
}
