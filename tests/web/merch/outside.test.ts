// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/outside.test.ts
 * WHAT: The borders of the shop: who gets in, Stripe's messages, foreign pictures.
 * WHY: These take input from strangers. No test here opens a connection.
 */

import { createRequire } from "node:module";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isMerchAdmin, requireMerch } from "$lib/server/merch/access";
import { stripeConfig } from "$lib/server/merch/config";
import { checkImageUrl, isPublicAddress, readImage, storeImage } from "$lib/server/merch/media";
import { checkoutBlockers } from "$lib/server/merch/orders";
import { paymentProvider } from "$lib/server/merch/payments";
import { readStripeMessage } from "$lib/server/merch/payments/stripe";
import { closeMerchDb } from "$lib/server/merch/db";
import { closeShop, openShop } from "./_shop.js";

// Stripe is a package of the dashboard only.
const Stripe = createRequire(path.resolve("web/package.json"))(
  "stripe"
) as typeof import("../../../web/node_modules/stripe").default;
const SECRET = "whsec_sample";
const user = (id: string, tier = "owner") => ({ user: { id, tier } }) as unknown as App.Locals;

beforeEach(openShop);
afterEach(() => {
  delete process.env.MERCH_ADMIN_IDS;
  delete process.env.MERCH_STRIPE_SECRET_KEY;
  delete process.env.MERCH_STRIPE_WEBHOOK_SECRET;
  closeShop();
});

describe("access", () => {
  const status = (locals: App.Locals) => {
    try {
      requireMerch(locals);
      return 200;
    } catch (err) {
      return (err as { status: number }).status;
    }
  };

  it("lets in only accounts on the list, whatever their tier", () => {
    expect(status(user("100000000000000001"))).toBe(403);
    process.env.MERCH_ADMIN_IDS = "100000000000000001, nonsense";
    expect(status(user("100000000000000001", "moderator"))).toBe(200);
    expect(status(user("100000000000000002", "owner"))).toBe(403);
    expect(status({} as App.Locals)).toBe(302);
    expect(isMerchAdmin({ id: "nonsense" })).toBe(false);
    delete process.env.MERCH_DB_PATH;
    expect(status(user("100000000000000001"))).toBe(404);
  });
});

describe("Stripe", () => {
  const keys = (mode: string) => {
    process.env.MERCH_STRIPE_SECRET_KEY = `sk_${mode}_sample`;
    process.env.MERCH_STRIPE_WEBHOOK_SECRET = SECRET;
  };
  const message = (type: string, object: object) =>
    JSON.stringify({
      id: "evt_1",
      object: "event",
      created: 1_800_000_000,
      type,
      data: { object },
    });
  const sign = (payload: string) =>
    new Stripe("sk_test_sample").webhooks.generateTestHeaderString({ payload, secret: SECRET });
  const read = (type: string, object: object) => {
    const payload = message(type, object);
    return readStripeMessage(payload, sign(payload));
  };

  it("refuses a key of the other mode and half a setup", () => {
    expect(stripeConfig()).toBeNull();
    keys("live");
    expect(() => stripeConfig()).toThrow(/not a test key/);
    keys("test");
    expect(paymentProvider()!.key).toBe("stripe");
    delete process.env.MERCH_STRIPE_WEBHOOK_SECRET;
    expect(() => stripeConfig()).toThrow(/belong together/);
  });

  it("believes only a signed message", async () => {
    keys("test");
    const payload = message("payout.paid", {
      id: "po_1",
      amount: 5,
      currency: "usd",
      status: "paid",
      arrival_date: 1_800_000_000,
    });
    await expect(readStripeMessage(payload, "t=1,v1=00")).rejects.toThrow();
    await expect(readStripeMessage(`${payload} `, sign(payload))).rejects.toThrow();
    expect(await readStripeMessage(payload, sign(payload))).toMatchObject([
      { type: "payout", amount: 5, currency: "USD", at: 1_800_000_000_000 },
    ]);
  });

  it("turns messages into the shop's own words", async () => {
    keys("test");
    expect(await read("checkout.session.expired", { id: "cs_1", status: "expired" })).toMatchObject(
      [{ type: "expired", sessionId: "cs_1" }]
    );
    expect(
      await read("checkout.session.completed", {
        id: "cs_1",
        status: "complete",
        payment_status: "unpaid",
        payment_intent: "pi_1",
      })
    ).toEqual([]);
    expect(await read("checkout.session.async_payment_failed", { id: "cs_1" })).toMatchObject([
      { type: "failed" },
    ]);
    expect(
      await read("refund.updated", {
        id: "re_1",
        status: "succeeded",
        payment_intent: "pi_1",
        amount: 900,
        metadata: { request_key: "k" },
      })
    ).toMatchObject([{ type: "refunded", requestKey: "k", amount: 900 }]);
    expect(
      await read("refund.created", {
        id: "re_1",
        status: "pending",
        payment_intent: "pi_1",
        amount: 900,
      })
    ).toEqual([]);
    expect(
      await read("refund.failed", {
        id: "re_1",
        status: "failed",
        payment_intent: "pi_1",
        amount: 900,
      })
    ).toMatchObject([{ type: "refund_failed" }]);
    expect(
      await read("charge.dispute.closed", {
        id: "dp_1",
        status: "lost",
        payment_intent: "pi_1",
        amount: 5500,
        balance_transactions: [{ net: -7000 }],
      })
    ).toMatchObject([{ type: "dispute_lost", loss: 7000 }]);
    expect(await read("customer.created", { id: "cus_1" })).toEqual([]);
  });

  it("has no payment service in a live shop without keys", () => {
    closeMerchDb();
    process.env.MERCH_DB_PATH += "-live";
    process.env.MERCH_MODE = "live";
    expect(paymentProvider()).toBeNull();
    expect(checkoutBlockers()).toEqual(
      expect.arrayContaining([
        "No payment service is set up",
        "The checkout switch is off",
        "The returns page is not approved",
      ])
    );
  });
});

describe("pictures", () => {
  it("asks only named hosts on public addresses", async () => {
    const at = (address: string) => async () => [address];
    const hosts = ["img.example.com"];
    await expect(
      checkImageUrl("https://img.example.com/a.png", hosts, at("93.184.216.34"))
    ).resolves.toBeInstanceOf(URL);
    for (const url of [
      "http://img.example.com/a.png",
      "https://other.example.com/a.png",
      "https://u:p@img.example.com/a",
      "https://img.example.com:8443/a",
      "file:///etc/passwd",
      "nonsense",
    ]) {
      await expect(checkImageUrl(url, hosts, at("93.184.216.34"))).rejects.toThrow();
    }
    for (const address of [
      "127.0.0.1",
      "10.0.0.5",
      "169.254.169.254",
      "192.168.1.1",
      "172.20.0.1",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "64:ff9b::a00:1",
      "2002:7f00:1::",
    ]) {
      expect(isPublicAddress(address)).toBe(false);
      await expect(
        checkImageUrl("https://img.example.com/a.png", hosts, at(address))
      ).rejects.toThrow(/private/);
    }
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
  });

  it("writes a picture again without its hidden data, and refuses what is none", async () => {
    const photo = await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: "#808" },
    })
      .withExif({ IFD0: { Copyright: "secret place" } })
      .jpeg()
      .toBuffer();
    const stored = await storeImage(photo);
    expect(stored).toMatchObject({
      width: 1600,
      height: 800,
      file: expect.stringMatching(/^[a-f0-9]{32}\.webp$/),
    });
    const bytes = await readImage(stored.file);
    expect((await sharp(bytes!).metadata()).exif).toBeUndefined();
    await expect(
      storeImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>"))
    ).rejects.toThrow(/not a JPEG/);
    await expect(storeImage(Buffer.from("hello"))).rejects.toThrow(/not a JPEG/);
    expect(await readImage("../merch.db")).toBeNull();
  });
});
