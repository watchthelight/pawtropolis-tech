/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/host.ts
 * WHAT: Tells the shop's host from the main site, and takes private parts out of
 *      error reports.
 * WHY: One build serves both hosts. On the shop's host only the shop exists, and
 *      on the main host the shop does not.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

/** The folder of the shop's routes. Nobody ever sees it in an address. */
export const SHOP_ROOT = "/shop";

export function isShopHost(url: URL, shopOrigin: string | undefined): boolean {
  if (!shopOrigin || !URL.canParse(shopOrigin)) return false;
  return url.host === new URL(shopOrigin).host;
}

export function shopPath(pathname: string): string {
  return pathname === "/" ? SHOP_ROOT : `${SHOP_ROOT}${pathname}`;
}

export const inside = (path: string | null | undefined, root: string) =>
  path === root || (path ?? "").startsWith(`${root}/`);

interface Report {
  request?: {
    url?: string;
    data?: unknown;
    cookies?: unknown;
    headers?: unknown;
    query_string?: unknown;
  };
  breadcrumbs?: unknown;
  user?: unknown;
  extra?: unknown;
}

/** An order link opens an order, and forms hold addresses. Neither may leave with a report. */
export function scrubReport<T extends object>(event: T, shopOrigin: string | undefined): T {
  const report = event as Report;
  const url = report.request?.url;
  if (!url || !URL.canParse(url)) return event;
  const at = new URL(url);
  if (!isShopHost(at, shopOrigin) && !inside(at.pathname, "/dashboard/merch")) return event;
  const path = at.pathname.replace(/^\/(order|pay)\/.+/, "/$1/hidden");
  return {
    ...event,
    request: { url: at.origin + path },
    breadcrumbs: undefined,
    user: undefined,
    extra: undefined,
  };
}
