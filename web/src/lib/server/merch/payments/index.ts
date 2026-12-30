/**
 * Pawtropolis Tech -- web/src/lib/server/merch/payments/index.ts
 * WHAT: Picks the payment service: Stripe when its keys are set, else the simulator.
 * WHY: A live shop without keys has no payment service at all, so its checkout
 *      stays shut instead of pretending.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchMode, stripeConfig } from "../config";
import { createSimulator } from "./simulator";
import { createStripe } from "./stripe";
import type { PaymentProvider } from "./types";

export function paymentProvider(): PaymentProvider | null {
  if (stripeConfig()) return createStripe();
  return merchMode() === "test" ? createSimulator() : null;
}

/** The service an order was paid with, also after the shop has moved to another. */
export function providerByKey(key: string): PaymentProvider {
  return key === "stripe" ? createStripe() : createSimulator();
}
