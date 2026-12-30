/**
 * Pawtropolis Tech -- web/src/lib/server/merch/guard.ts
 * WHAT: The checks every request passes: right host, right person, right headers.
 * WHY: A page can forget its own check. This one sits in front of all of them.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { error, type RequestEvent } from "@sveltejs/kit";
import { inside, SHOP_ROOT } from "$lib/shared/merch/host";
import { requireMerch } from "./access";
import { merchEnabled } from "./config";

/** Ends the request when it does not belong here. */
export function guardMerch(event: RequestEvent, onShopHost: boolean): void {
  const route = event.route.id;
  if (onShopHost) {
    if (!merchEnabled() || (route !== null && !inside(route, SHOP_ROOT))) error(404, "Not found");
    return;
  }
  if (inside(route, SHOP_ROOT)) error(404, "Not found");
  if (inside(route, "/dashboard/merch")) requireMerch(event.locals);
}

const PERSONAL = /^\/shop\/(cart|checkout|order|pay|webhooks)(\/|$)/;

export function merchHeaders(event: RequestEvent, headers: Headers, onShopHost: boolean): void {
  const workspace = inside(event.route.id, "/dashboard/merch");
  if (!onShopHost && !workspace) return;
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  if (workspace || PERSONAL.test(event.route.id ?? "")) {
    headers.set("cache-control", "private, no-store");
    // The link to an order must not reach the carrier's or the payment service's site. Not
    // "no-referrer": with it, browsers send "Origin: null" and every form post is refused.
    headers.set("referrer-policy", "same-origin");
    headers.set("x-robots-tag", "noindex");
  } else if (!headers.has("referrer-policy"))
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
}

const seen = new Map<string, { count: number; until: number }>();

/** Counts in memory. Enough against a script that guesses links or floods the checkout. */
export function limitRate(event: RequestEvent, name: string, most: number, perMs = 60_000): void {
  const now = Date.now();
  if (seen.size > 5000) for (const [key, entry] of seen) if (entry.until < now) seen.delete(key);
  const key = `${name}:${event.getClientAddress()}`;
  const entry = seen.get(key);
  if (!entry || entry.until < now) {
    seen.set(key, { count: 1, until: now + perMs });
    return;
  }
  entry.count += 1;
  if (entry.count > most) error(429, "Too many tries. Wait a minute.");
}
