// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";

/** Gives a wrong address the shop's own error page. */
export const load = () => error(404, "This page is not in the shop");
