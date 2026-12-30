/**
 * Pawtropolis Tech -- web/src/lib/server/merch/overview.ts
 * WHAT: What waits for the operator, each with the page that fixes it.
 * WHY: The first page of the workspace answers "what do I have to do now".
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchDb } from "./db";
import { listRates, rateIsOld } from "./fx";
import { checkoutBlockers } from "./orders";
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
    "/dashboard/merch/orders?state=all",
    "warn"
  );
  add(
    count("SELECT COUNT(*) FROM suppliers WHERE last_error IS NOT NULL AND state = 'connected'"),
    "supplier had a failed sync",
    "suppliers had a failed sync",
    "/dashboard/merch/suppliers",
    "warn"
  );
  add(
    count(
      "SELECT COUNT(*) FROM source_changes c JOIN variants v ON v.source_variant_id = c.source_variant_id WHERE c.state = 'open'"
    ),
    "supplier change to look at",
    "supplier changes to look at",
    "/dashboard/merch/suppliers#changes",
    "warn"
  );
  const products = listProducts();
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
