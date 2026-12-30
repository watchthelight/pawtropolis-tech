/**
 * Pawtropolis Tech -- web/src/lib/server/merch/overview.ts
 * WHAT: What waits for the operator, each with the page that fixes it.
 * WHY: The first page of the workspace answers "what do I have to do now".
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { listSuppliers } from "./catalog";
import { merchDb } from "./db";
import { listRates, rateIsOld } from "./fx";
import { checkoutBlockers, LATE, UNBILLED } from "./orders";
import { listProducts } from "./products";

export interface Task {
  text: string;
  href: string;
  tone: "danger" | "warn" | "info";
}

export function openTasks(): Task[] {
  const count = (sql: string) => merchDb().prepare(sql).pluck().get() as number;
  const tasks: Task[] = [];
  const add = (n: number, one: string, many: string, href: string, tone: Task["tone"]) => {
    if (n > 0) tasks.push({ text: n === 1 ? `1 ${one}` : `${n} ${many}`, href, tone });
  };
  add(
    count("SELECT COUNT(*) FROM orders WHERE hold_reason IS NOT NULL"),
    "order is on hold",
    "orders are on hold",
    "/dashboard/merch/orders?state=hold",
    "danger"
  );
  add(
    count("SELECT COUNT(*) FROM packages WHERE state = 'attention'"),
    "package needs attention",
    "packages need attention",
    "/dashboard/merch/orders?state=attention",
    "danger"
  );
  add(
    count(
      "SELECT COUNT(*) FROM packages p JOIN orders o ON o.id = p.order_id WHERE p.state = 'ready' AND o.hold_reason IS NULL"
    ),
    "package is ready to order",
    "packages are ready to order",
    "/dashboard/merch/orders?state=ready",
    "warn"
  );
  add(
    count(`SELECT COUNT(*) FROM packages p WHERE ${LATE()}`),
    "package should have arrived by now",
    "packages should have arrived by now",
    "/dashboard/merch/orders?state=late",
    "warn"
  );
  add(
    count(`SELECT COUNT(*) FROM packages p WHERE ${UNBILLED()}`),
    "package was ordered two weeks ago and its bill is not entered",
    "packages were ordered two weeks ago and their bills are not entered",
    "/dashboard/merch/orders?state=unbilled",
    "warn"
  );
  add(
    count(
      `SELECT COUNT(*) FROM payment_sessions WHERE state = 'open' AND expires_at < ${Date.now() - 60 * 60 * 1000}`
    ),
    "payment page ended and the payment service does not say how",
    "payment pages ended and the payment service does not say how",
    "/dashboard/merch/orders?state=unpaid",
    "danger"
  );
  add(
    count("SELECT COUNT(*) FROM jobs WHERE state = 'review'"),
    "job stopped and waits for you",
    "jobs stopped and wait for you",
    "/dashboard/merch/settings#jobs",
    "warn"
  );
  add(
    count("SELECT COUNT(*) FROM refunds WHERE state = 'requested'"),
    "refund is not confirmed yet",
    "refunds are not confirmed yet",
    "/dashboard/merch/orders?state=refund_open",
    "warn"
  );
  const suppliers = listSuppliers();
  for (const supplier of suppliers)
    if (supplier.last_error !== null && supplier.state === "connected")
      tasks.push({
        text: `${supplier.name}: ${supplier.last_error}`,
        href: `/dashboard/merch/suppliers/${supplier.id}`,
        tone: "warn",
      });
  add(
    count(
      "SELECT COUNT(*) FROM source_changes c JOIN variants v ON v.source_variant_id = c.source_variant_id WHERE c.state = 'open'"
    ),
    "supplier change to look at",
    "supplier changes to look at",
    `/dashboard/merch/suppliers/${suppliers.find((supplier) => supplier.open_changes > 0)?.id ?? ""}#changes`,
    "warn"
  );
  const products = listProducts();
  add(
    products.reduce((sum, p) => sum + (p.state === "published" ? p.underFloor : 0), 0),
    "price in the shop is under the margin floor",
    "prices in the shop are under the margin floor",
    "/dashboard/merch/pricing",
    "warn"
  );
  add(
    products.filter((p) => p.state === "published" && p.blocked > 0).length,
    "published product has a variant that cannot be sold",
    "published products have variants that cannot be sold",
    "/dashboard/merch/products",
    "warn"
  );
  add(
    products.filter((p) => p.state === "draft").length,
    "draft is not published",
    "drafts are not published",
    "/dashboard/merch/products",
    "info"
  );
  add(
    listRates().filter((rate) => rateIsOld(rate)).length,
    "exchange rate is older than a week",
    "exchange rates are older than a week",
    "/dashboard/merch/settings#rates",
    "warn"
  );
  const blockers = checkoutBlockers();
  if (blockers.length > 0)
    tasks.push({
      text: `The checkout is closed: ${blockers.join(". ")}`,
      href: "/dashboard/merch/settings",
      tone: "info",
    });
  return tasks;
}
