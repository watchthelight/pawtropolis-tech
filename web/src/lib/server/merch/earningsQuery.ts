/**
 * Pawtropolis Tech -- web/src/lib/server/merch/earningsQuery.ts
 * WHAT: Turns the filters in the address of the Earnings page into a filter.
 * WHY: The page and its CSV file have to show the same orders.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { dayStart, dayText, daysBetween, shiftDay } from "$lib/shared/merch/days";
import type { EarningsFilter } from "./earnings";

export interface EarningsQuery {
  filter: EarningsFilter;
  /** First and last day, both included, in the reporting time zone. */
  from: string;
  to: string;
  /** The same number of days right before. */
  previous: EarningsFilter;
}

export function readEarningsQuery(
  query: URLSearchParams,
  timeZone: string,
  now = Date.now()
): EarningsQuery {
  const today = dayText(now, timeZone);
  const valid = (day: string | null) => (day && dayStart(day, timeZone) !== null ? day : null);
  let to = valid(query.get("to")) ?? today;
  let from = valid(query.get("from")) ?? shiftDay(to, -29);
  if (from > to) [from, to] = [to, from];
  const number = (name: string) => Number(query.get(name)) || undefined;
  const status = query.get("status");
  const rest = {
    basis: query.get("basis") === "activity" ? ("activity" as const) : ("order" as const),
    supplierId: number("supplier"),
    productId: number("product"),
    variantId: number("variant"),
    country: /^[A-Z]{2}$/.test(query.get("country") ?? "") ? query.get("country")! : undefined,
    status:
      status === "estimated" || status === "partly" || status === "final"
        ? (status as EarningsFilter["status"])
        : undefined,
  };
  const span = daysBetween(from, to) + 1;
  const range = (first: string, last: string) => ({
    from: dayStart(first, timeZone)!,
    to: dayStart(shiftDay(last, 1), timeZone)!,
  });
  return {
    from,
    to,
    filter: { ...range(from, to), ...rest },
    previous: { ...range(shiftDay(from, -span), shiftDay(from, -1)), ...rest },
  };
}
