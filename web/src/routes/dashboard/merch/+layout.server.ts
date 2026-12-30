// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { merchMode, shopOrigin } from "$lib/server/merch/config";
import { openTasks } from "$lib/server/merch/overview";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ locals }) => {
  requireMerch(locals);
  return { mode: merchMode(), shop: shopOrigin(), tasks: openTasks() };
};
