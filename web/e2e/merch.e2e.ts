// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { DASHBOARD, OPERATOR, sessionCookie, SHOP, SHOP_DIRECT } from "./env";

const MERCH = `${DASHBOARD}/dashboard/merch`;
const SHOTS = process.env.E2E_SHOTS;

let staff: BrowserContext;
let customer: BrowserContext;
let desk: Page;
let shop: Page;
const faults: string[] = [];

/** With E2E_SHOTS set to a folder: one picture for a desktop and one for a phone. */
async function shot(page: Page, name: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.waitForTimeout(350);
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(wide, `${name} at ${width} px scrolls sideways`).toBeLessThanOrEqual(0);
    if (SHOTS)
      await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** Whatever goes wrong behind a page ends up in `faults`, and the last test reads them. */
function watch(page: Page) {
  page.on("pageerror", (error) => faults.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") faults.push(`${page.url()}: ${message.text()}`);
  });
  page.on("response", (answer) => {
    if (answer.status() >= 400) faults.push(`${answer.status()} ${answer.url()}`);
  });
  page.on("requestfailed", (request) => {
    // A page that is left stops its own requests.
    if (request.failure()?.errorText !== "net::ERR_ABORTED")
      faults.push(`${request.failure()?.errorText} ${request.url()}`);
  });
}

const says = (page: Page, text: string | RegExp) =>
  expect(page.getByText(text).first()).toBeVisible();

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  staff = await browser.newContext();
  await staff.addCookies([sessionCookie(OPERATOR, "owner")]);
  customer = await browser.newContext();
  desk = await staff.newPage();
  shop = await customer.newPage();
  watch(desk);
  watch(shop);
});

test("only the people on the list get in", async ({ browser }) => {
  const visit = async (cookies: Parameters<BrowserContext["addCookies"]>[0], url: string) => {
    const context = await browser.newContext();
    await context.addCookies(cookies);
    const response = await context.request.get(url, { maxRedirects: 0 });
    await context.close();
    return response.status();
  };
  for (const page of [
    "",
    "/suppliers",
    "/orders",
    "/earnings",
    "/earnings/export",
    "/suppliers/import/template",
    "/settings",
  ]) {
    expect(await visit([], MERCH + page)).toBe(302);
    expect(await visit([sessionCookie("100000000000000002", "mod")], MERCH + page)).toBe(403);
    expect(await visit([sessionCookie("100000000000000003", "owner")], MERCH + page)).toBe(403);
    expect(await visit([sessionCookie("100000000000000004", "viewer")], MERCH + page)).toBe(403);
    expect(await visit([sessionCookie(OPERATOR, "viewer")], MERCH + page)).toBe(200);
  }
  expect(await visit([sessionCookie(OPERATOR, "owner")], `${DASHBOARD}/shop`)).toBe(404);
  for (const page of [
    "/dashboard",
    "/dashboard/merch",
    "/auth/login",
    "/api/internal/events",
    "/shop",
  ]) {
    const response = await customer.request.get(SHOP_DIRECT + page, { maxRedirects: 0 });
    expect(response.status(), page).toBe(404);
  }
});

test("a supplier file becomes products", async () => {
  await desk.goto(`${MERCH}/suppliers/import`);
  // The dashboard asks about cookies once, in a banner that covers the lower edge.
  await desk.locator(".consent-backdrop button").first().click();
  await expect(desk.locator(".consent-backdrop")).toHaveCount(0);
  await desk
    .locator('input[type="file"]')
    .setInputFiles("../tests/fixtures/merch-supplier-demo.csv");
  await desk.getByRole("button", { name: "Check the file" }).click();
  await says(desk, "What the import will do");
  await shot(desk, "import");
  await desk.getByRole("button", { name: /^Import \d/ }).click();
  await says(desk, "The file is imported");
  await desk.goto(`${MERCH}/suppliers/import`);
  await desk
    .locator('input[type="file"]')
    .setInputFiles("../tests/fixtures/merch-supplier-demo.csv");
  await desk.getByRole("button", { name: "Check the file" }).click();
  await says(desk, "This exact file was imported before");
  await desk.goto(`${MERCH}/suppliers`);
  await shot(desk, "suppliers");
  await desk.goto(`${MERCH}/suppliers/compare`);
  await shot(desk, "compare");

  await desk.goto(`${MERCH}/products/add`);
  for (const supplier of await desk.locator('select[name="supplier"] option').allTextContents()) {
    await desk.goto(`${MERCH}/products/add`);
    await desk.locator('select[name="supplier"]').selectOption({ label: supplier });
    await desk.getByRole("button", { name: "Show" }).click();
    await desk.waitForURL(/supplier=/);
    for (const box of await desk.locator('input[name="item"]').all()) await box.check();
    await desk.getByRole("button", { name: "Save as private drafts" }).click();
    await desk.waitForURL(`${MERCH}/products`);
  }
  await shot(desk, "products");
});

test("prices are worked out, looked at and saved", async () => {
  await desk.goto(`${MERCH}/pricing`);
  await desk.getByLabel("Choose all").check();
  await desk.locator('select[name="ending"]').selectOption("99");
  await desk.getByRole("button", { name: "Work out prices" }).click();
  await says(desk, /prices are not saved/);
  await desk.locator('select:has(option:text("No shipping"))').selectOption("CA");
  await shot(desk, "pricing");
  await desk.getByRole("button", { name: /^Save \d+ price/ }).click();
  await says(desk, /prices saved/);
});

test("products go live after their checks", async () => {
  await desk.goto(`${MERCH}/products/artwork`);
  while ((await desk.locator('input[name="seen"]').count()) > 0) {
    const before = await desk.locator('input[name="seen"]').count();
    await desk.locator('input[name="seen"]').first().check();
    await desk.getByRole("button", { name: "Approve" }).first().click();
    await expect(desk.locator('input[name="seen"]')).toHaveCount(before - 1);
  }
  await desk.goto(`${MERCH}/products`);
  const links = await desk
    .locator("tbody a")
    .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
  expect(links).toHaveLength(2);
  for (const [index, link] of links.entries()) {
    await desk.goto(link);
    await desk
      .locator('textarea[name="description"]')
      .fill("Heavy cotton with the paw of the city on the front. Printed after you order it.");
    await desk.locator('textarea[name="materials"]').fill("80% cotton, 20% polyester");
    await desk.locator('textarea[name="care"]').fill("Wash inside out at 30 °C. No tumble dryer.");
    await desk
      .locator('textarea[name="size_guide"]')
      .fill("Size | Chest | Length\nM | 106 | 71\nL | 112 | 74\nXL | 118 | 77");
    await desk.getByRole("button", { name: "Save texts" }).click();
    await says(desk, "Texts saved");
    const blank = desk.getByLabel(/is a blank/);
    for (const box of await blank.all()) {
      await box.check();
      await box.locator("xpath=ancestor::form").getByRole("button").click();
      await says(desk, "Saved");
    }
    // One row of the sample file has no print file. The page says so, and that variant stays out.
    const unfit = desk.locator("#variants tbody tr", { hasText: "print file is missing" });
    if ((await unfit.count()) > 0) {
      await expect(desk.getByRole("button", { name: "Publish now" })).toBeDisabled();
      for (const row of await unfit.all()) await row.getByRole("checkbox").uncheck();
      await desk.getByRole("button", { name: "Save what sells" }).click();
      await says(desk, "Variants saved");
    }
    await shot(desk, `product-${index + 1}`);
    await desk.getByRole("button", { name: "Publish now" }).click();
    await expect(desk.getByRole("status").getByText("Published")).toBeVisible();
    if (index === 0) {
      await desk.getByRole("link", { name: "Preview" }).click();
      await shot(desk, "preview");
    }
  }
});

test("a customer in Canada buys from two suppliers", async () => {
  await shop.goto(SHOP);
  await shot(shop, "shop-home");
  const cards = await shop
    .locator("main li a")
    .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
  expect(cards).toHaveLength(2);
  for (const [index, card] of cards.entries()) {
    await shop.goto(card);
    await shop.locator('select[name="country"]').selectOption("CA");
    await says(shop, /^About \$/);
    await shop.locator('input[name="variant"]:not([disabled])').first().check({ force: true });
    if (index === 0) {
      await shop.getByText("Size guide").click();
      await shot(shop, "shop-product");
    }
    await shop.getByRole("button", { name: /Add to cart/ }).click();
    await shop.waitForURL(/\/cart/);
  }
  await shop.getByLabel("Ship to").selectOption("CA");
  await says(shop, "Package 2 of 2");
  await shot(shop, "shop-cart");
  await shop.getByRole("link", { name: "Go to checkout" }).click();

  await shop.getByLabel(/^E-mail/).fill("buyer@example.com");
  await shop.getByLabel("Full name").fill("Test Buyer");
  await shop.getByLabel("Street and number").fill("1 Example Street");
  await shop.getByLabel("City").fill("Toronto");
  await shop.getByLabel("Province").selectOption("ON");
  await shop.getByLabel(/Postal code/).fill("99999");
  await shop.getByRole("button", { name: "See shipping and total" }).click();
  await says(shop, "Some fields need another look");
  await shot(shop, "shop-checkout-error");
  await shop.getByLabel(/Postal code/).fill("m5v 2t6");
  await shop.getByRole("button", { name: "See shipping and total" }).click();
  await shop.waitForURL(/review/);
  await shot(shop, "shop-review");

  await shop.getByRole("button", { name: /^Pay/ }).click();
  await shop.waitForURL(/\/pay\//);
  await shot(shop, "shop-pay");
  await shop.getByRole("button", { name: "Let the card be declined" }).click();
  await says(shop, "The card was declined");
  await shop.getByRole("button", { name: "Go back without paying" }).click();
  await says(shop, "You were not charged");
  await shop.getByRole("button", { name: /^Pay/ }).click();
  await shop.getByRole("button", { name: "Pay with test money" }).click();
  await shop.waitForURL(/\/order\//);
  await says(shop, "Thank you");
  await expect(shop.getByRole("link", { name: /Cart/ })).toContainText("0");
});

test("the operator sends it out and sees what it earned", async () => {
  await desk.goto(MERCH);
  await shot(desk, "overview");
  await desk.goto(`${MERCH}/orders`);
  await desk.locator("tbody a").first().click();
  await desk.getByRole("button", { name: /^Send to/ }).click();
  await says(desk, /has the order:/);
  await desk.getByLabel("Supplier's order number").first().fill("SOUTH-1001");
  await desk.getByRole("button", { name: "Save the number" }).first().click();
  await says(desk, "Order number saved");

  const pack = desk.locator("section.card", { hasText: "Package 1" }).first();
  await pack.getByText("Add tracking").click();
  await pack.getByLabel("Carrier").fill("Example Post");
  await pack.getByLabel("Tracking number").fill("EX123456789");
  await pack.getByLabel("Link").fill("https://example.com/track/EX123456789");
  await pack.getByRole("button", { name: "Save the shipment" }).click();
  await says(desk, "Shipment saved");
  await pack.getByText("Enter what the supplier charged").click();
  await pack.getByLabel("Shipping paid, total").fill("13.00");
  await pack.getByLabel("Invoice number").fill("INV-1");
  await pack.getByRole("button", { name: "Save the costs" }).click();
  await says(desk, "Costs saved");
  await shot(desk, "order");

  await shop.reload();
  await says(shop, "On its way to you.");
  await shot(shop, "shop-order");

  await desk.goto(`${MERCH}/earnings`);
  await shot(desk, "earnings");
  const file = await staff.request.get(`${MERCH}/earnings/export`);
  const csv = await file.text();
  expect(csv).toContain("contribution_usd");
  expect(csv).not.toContain("buyer@example.com");
  await desk.goto(`${MERCH}/shipping`);
  await desk.locator('select[name="variant1"]').selectOption({ index: 1 });
  await desk.getByRole("button", { name: "Show packages" }).click();
  await says(desk, /costs us/);
  await shot(desk, "shipping");
  await desk.goto(`${MERCH}/settings`);
  await shot(desk, "settings");
});

test("a dearer item, a late parcel and a refund", async () => {
  const dearer = readFileSync("../tests/fixtures/merch-supplier-demo.csv", "utf8").replace(
    "Pine,S,18.00",
    "Pine,S,19.50"
  );
  await desk.goto(`${MERCH}/suppliers/import`);
  await desk.locator('input[type="file"]').setInputFiles({
    name: "dearer.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(dearer),
  });
  await desk.getByRole("button", { name: "Check the file" }).click();
  await says(desk, "What the import will do");
  await desk.getByRole("button", { name: /^Import \d/ }).click();
  await says(desk, "The file is imported");
  await desk.goto(`${MERCH}/suppliers`);
  await desk.getByRole("link", { name: "Demo North" }).click();
  const change = desk.locator("#changes tbody tr");
  await expect(change).toHaveCount(1);
  await expect(change).toContainText("$18.00");
  await expect(change).toContainText("$19.50");
  await shot(desk, "supplier-changes");
  await desk.getByRole("button", { name: "Accept the chosen" }).click();
  await says(desk, "1 change accepted");
  await desk.goto(`${MERCH}/products`);
  await expect(desk.locator("tbody tr")).toHaveCount(2);

  await desk.goto(`${MERCH}/orders`);
  await desk.locator("tbody a").first().click();
  await desk.getByLabel("New state of the shipment").selectOption("delayed");
  await desk.getByRole("button", { name: "Set", exact: true }).first().click();
  await says(desk, "Shipment changed");
  // The order was placed at the old cost, and it keeps it.
  await expect(desk.locator("section.card", { hasText: "Package 1" }).first()).toContainText(
    "$18.00"
  );
  await desk.getByText("Send money back", { exact: true }).click();
  await desk.getByLabel(/^Items, up to/).fill("8.00");
  await desk.getByLabel(/^Tax, up to/).fill("1.00");
  await desk.locator('form[action="?/refund"]').getByLabel("Why").fill("Print is a little faded");
  await desk.getByLabel("Send it to the customer").check();
  await expect(desk.getByText(/It cannot be stopped from here/).first()).toBeVisible();
  await desk.getByRole("button", { name: "Refund", exact: true }).click();
  await says(desk, "$11.80");
  await shot(desk, "order-refunded");
  await shop.reload();
  await says(shop, "We sent $9.00 back to your card");
  await says(shop, /delayed/);
  await shot(shop, "shop-order-refunded");
});

test("the checkout works with the keyboard alone", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(SHOP);
  /** Tabs until the wanted thing has the focus. Fails when the keyboard cannot reach it. */
  const reach = async (name: RegExp) => {
    for (let steps = 0; steps < 60; steps++) {
      await page.keyboard.press("Tab");
      const text = await page.evaluate(() => {
        const at = document.activeElement as HTMLInputElement | null;
        return `${at?.labels?.[0]?.textContent ?? ""} ${at?.getAttribute("aria-label") ?? ""} ${at?.textContent ?? ""}`;
      });
      if (name.test(text)) return;
    }
    throw new Error(`The keyboard does not reach ${name}`);
  };
  await reach(/Pawtropolis Hoodie/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/products/);
  // One stop for the group, then the arrow keys pick the size.
  await reach(/^\s*S\s*$|^\s*S\s{2}/);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "M", exact: true })).toBeChecked();
  await reach(/Add to cart/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/cart/);
  await reach(/Go to checkout/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/checkout/);
  await page.getByLabel("Country").selectOption("HK");
  const fields: Array<[RegExp, string]> = [
    [/Full name/, "陳大文"],
    [/Street and number/, "1 Example Road"],
    [/^City/, "Hong Kong"],
  ];
  await page.getByLabel(/^E-mail/).fill("buyer@example.com");
  for (const [label, text] of fields) {
    await reach(label);
    await page.keyboard.type(text);
  }
  // Hong Kong has no postal codes, so there is no field for one.
  await expect(page.getByLabel(/Postal/)).toHaveCount(0);
  await reach(/See shipping and total/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/review/);
  await says(page, "陳大文");
  await context.close();
});

test("on a phone: no rate means no sale, and the item is named", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto(`${SHOP}/products/pawtropolis-tee`);
  await page.getByRole("radio").first().check({ force: true });
  await page.getByRole("button", { name: /Add to cart/ }).click();
  await page.waitForURL(/cart/);
  await page.goto(`${SHOP}/checkout?country=HK`);
  await page.getByLabel(/^E-mail/).fill("buyer@example.com");
  await page.getByLabel("Full name").fill("Test Buyer");
  await page.getByLabel("Street and number").fill("1 Example Road");
  await page.getByLabel("City").fill("Hong Kong");
  await page.getByRole("button", { name: "See shipping and total" }).click();
  await expect(page.getByRole("alert")).toContainText("Pawtropolis Tee");
  await page.goto(`${SHOP}/checkout?country=US`);
  await page.getByLabel(/^E-mail/).fill("buyer@example.com");
  await page.getByLabel("Full name").fill("Test Buyer");
  await page.getByLabel("Street and number").fill("1 Example Road");
  await page.getByLabel("City").fill("Atlanta");
  await page.locator('select[name="region"]').selectOption("GA");
  await page.getByLabel(/ZIP/).fill("30303");
  await page.getByRole("button", { name: "See shipping and total" }).tap();
  await page.waitForURL(/review/);
  await page.getByRole("button", { name: /^Pay/ }).tap();
  await page.getByRole("button", { name: "Pay with test money" }).tap();
  await page.waitForURL(/\/order\//);
  await says(page, "Thank you");
  await context.close();
});

test("the shop works without scripts", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(SHOP);
  await page.locator("main li a").first().click();
  await page.locator('input[name="variant"]:not([disabled])').first().check({ force: true });
  await page.getByRole("button", { name: /Add to cart/ }).click();
  await says(page, "Your cart");
  await page.getByRole("link", { name: "Go to checkout" }).click();
  await says(page, "Where should it go?");
  for (const name of ["shipping", "returns", "privacy", "terms", "contact"]) {
    expect((await context.request.get(`${SHOP_DIRECT}/${name}`)).status()).toBe(200);
  }
  await context.close();
});

test("private pages say so, and no page threw", async () => {
  const cart = await customer.request.get(`${SHOP_DIRECT}/cart`);
  expect(cart.headers()["cache-control"]).toContain("no-store");
  const order = await customer.request.get(shop.url().replace(SHOP, SHOP_DIRECT));
  expect(order.headers()["referrer-policy"]).toBe("same-origin");
  expect(await order.text()).not.toMatch(/Example Street|buyer@example|unit_cost|supplier/i);
  expect((await customer.request.get(`${SHOP_DIRECT}/order/not-a-real-link`)).status()).toBe(404);
  // The wrong postal code and the declined card were refused on purpose. Nothing else went wrong.
  const asked = faults.filter((fault) => /^40[02] .*\/(checkout|pay)/.test(fault));
  expect(asked.map((fault) => fault.slice(0, 3))).toEqual(["400", "402"]);
  const rest = faults.filter((fault) => !asked.includes(fault) && !/status of 40[02] /.test(fault));
  expect(rest).toEqual([]);
});
