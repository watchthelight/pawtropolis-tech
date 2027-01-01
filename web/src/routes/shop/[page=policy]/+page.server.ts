// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { getSettings, type PolicyPage } from "$lib/server/merch/settings";
import { merchDb } from "$lib/server/merch/db";
import { shopCountries } from "$lib/server/merch/shipping";
import type { PageServerLoad } from "./$types";

const TITLES: Record<PolicyPage, string> = {
  shipping: "Shipping",
  returns: "Returns",
  privacy: "Privacy",
  terms: "Terms",
  contact: "Contact",
};

export const load: PageServerLoad = ({ params }) => {
  const page = params.page as PolicyPage;
  const settings = getSettings();
  const lanes = merchDb().prepare(
    `SELECT MIN(charge_first) AS charge, MIN(make_min_days + transit_min_days) AS low, MAX(make_max_days + transit_max_days) AS high, MAX(duties = 'recipient') AS duties
     FROM shipping_routes WHERE country = ? AND active = 1 AND checked_at IS NOT NULL`
  );
  return {
    title: TITLES[page],
    page,
    text: settings.policies[page].text,
    draft: !settings.policies[page].approved,
    seller:
      page === "contact" || page === "terms"
        ? { name: settings.sellerName, email: settings.supportEmail }
        : null,
    countries:
      page === "shipping"
        ? shopCountries().map(({ code, name }) => ({
            name,
            ...(lanes.get(code) as { charge: number; low: number; high: number; duties: number }),
          }))
        : [],
  };
};
