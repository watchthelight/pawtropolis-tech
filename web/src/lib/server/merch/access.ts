/**
 * Pawtropolis Tech -- web/src/lib/server/merch/access.ts
 * WHAT: Who may open the merch workspace.
 * WHY: It holds customer addresses and money. The owner tier of the dashboard
 *      includes developer roles, so a role is not enough: the account itself has
 *      to be on the list. Checked in hooks.server.ts for the whole route tree
 *      and again in every load and action.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { error, redirect } from "@sveltejs/kit";
import { merchAdminIds, merchEnabled } from "./config";

type User = NonNullable<App.Locals["user"]>;

export function isMerchAdmin(user: { id: string } | undefined | null): boolean {
  return merchEnabled() && !!user && merchAdminIds().includes(user.id);
}

/** Returns the operator, or ends the request. */
export function requireMerch(locals: App.Locals): User {
  if (!locals.user) redirect(302, "/auth/login");
  if (!merchEnabled()) error(404, "Not found");
  if (!isMerchAdmin(locals.user)) error(403, "You don't have permission to view this page.");
  return locals.user;
}
