// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { shopOrigin } from "$lib/server/merch/config";
import { shopCountries } from "$lib/server/merch/shipping";
import { shopProducts } from "$lib/server/merch/storefront";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({
  products: shopProducts(),
  countries: shopCountries().length,
  origin: shopOrigin(),
});
