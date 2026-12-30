// SPDX-License-Identifier: LicenseRef-ANW-1.0
import type { ParamMatcher } from "@sveltejs/kit";

export const match: ParamMatcher = (page) =>
  ["shipping", "returns", "privacy", "terms", "contact"].includes(page);
