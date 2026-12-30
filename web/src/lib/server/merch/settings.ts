/**
 * Pawtropolis Tech -- web/src/lib/server/merch/settings.ts
 * WHAT: The settings the owner changes in the dashboard, with their defaults.
 * WHY: Fees, margins, switches and shop texts change without a deploy. In a live
 *      database both switches start off.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchMode } from "./config";
import { merchDb } from "./db";
import { audit } from "./audit";

export const POLICY_PAGES = ["shipping", "returns", "privacy", "terms", "contact"] as const;
export type PolicyPage = (typeof POLICY_PAGES)[number];

export interface MerchSettings {
  checkoutOpen: boolean;
  automaticOrders: boolean;
  feePpm: number;
  feeFixed: number;
  /** Added to the fee share when the card is from another country. */
  feeForeignPpm: number;
  marginFloorPpm: number;
  marginTargetPpm: number;
  packagingCost: number;
  timeZone: string;
  sellerName: string;
  supportEmail: string;
  policies: Record<PolicyPage, { text: string; approved: boolean }>;
}

const DRAFT: Record<PolicyPage, string> = {
  shipping:
    "We ship to the countries in the table. Each package is made after you order, so allow for production time as well as transit time.",
  returns:
    "Items are made to order. If something arrives damaged, misprinted or wrong, write to us within 30 days of delivery with a photo and we will replace it or refund it.\n\nYou may have further rights where you live. This page does not limit them.",
  privacy:
    "We use your name, address and e-mail to make, ship and support your order. The supplier that makes your item receives what it needs to ship it. The payment service handles your card. We never see the card number.\n\nWe do not sell your data and there is no advertising tracking in this shop.",
  terms:
    "You buy from the seller named on the contact page. The price you see before paying is the price you pay to us. Import charges may be added by your country where the checkout says so.",
  contact: "Questions about an order: write to the address below and include your order number.",
};

function defaults(): MerchSettings {
  return {
    checkoutOpen: merchMode() === "test",
    automaticOrders: false,
    feePpm: 29_000,
    feeFixed: 30,
    feeForeignPpm: 15_000,
    marginFloorPpm: 200_000,
    marginTargetPpm: 400_000,
    packagingCost: 0,
    timeZone: "America/New_York",
    sellerName: "",
    supportEmail: "",
    policies: Object.fromEntries(
      POLICY_PAGES.map((page) => [page, { text: DRAFT[page], approved: false }])
    ) as MerchSettings["policies"],
  };
}

export function getSettings(): MerchSettings {
  const rows = merchDb().prepare("SELECT key, value FROM settings").all() as Array<{
    key: string;
    value: string;
  }>;
  const stored = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]));
  const base = defaults();
  return { ...base, ...stored, policies: { ...base.policies, ...stored.policies } };
}

export function saveSettings(change: Partial<MerchSettings>, actor: string): void {
  const before = getSettings();
  const write = merchDb().prepare(
    `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`
  );
  for (const [key, value] of Object.entries(change)) {
    const old = before[key as keyof MerchSettings];
    if (JSON.stringify(old) === JSON.stringify(value)) continue;
    write.run(key, JSON.stringify(value), Date.now(), actor);
    // Shop texts are long. The log says which page changed, not the whole text.
    // Names and addresses stay out of it too.
    const quiet = ["policies", "supportEmail", "sellerName"].includes(key);
    const detail = quiet ? { key } : { key, from: old, to: value };
    audit(actor, "settings.change", "settings", key, detail);
  }
}

/** The fee rule for a buyer's country. The home country is where the seller's account is. */
export function feeRule(settings: MerchSettings, country: string): { ppm: number; fixed: number } {
  return {
    ppm: settings.feePpm + (country === "US" ? 0 : settings.feeForeignPpm),
    fixed: settings.feeFixed,
  };
}
