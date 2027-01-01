// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/backup.test.ts
 * WHAT: Backs the merch database up while it is open, loses it, and restores it.
 * WHY: The runbook's way back depends on this script.
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { closeMerchDb } from "$lib/server/merch/db";
import { report } from "$lib/server/merch/earnings";
import { findByToken } from "$lib/server/merch/orders";
import { buy, closeShop, stockedShop } from "./_shop";

beforeEach(() => void stockedShop());
afterEach(closeShop);

it("gets the orders and the ledger back", async () => {
  const { order, token } = await buy({ "N-PINE-S": 1 });
  const range = { from: 0, to: Date.now() + 1000, basis: "order" as const };
  const before = report(range, "UTC").totals;
  const live = process.env.MERCH_DB_PATH!;
  const folder = path.join(path.dirname(live), "backups");
  const run = () =>
    execFileSync(process.execPath, ["scripts/merch-backup.mjs", folder, "2"], { encoding: "utf8" });
  expect(JSON.parse(run())).toMatchObject({ evt: "merch_backup", orders: 1 });
  run();
  run();
  const copies = readdirSync(folder);
  expect(copies).toHaveLength(2);

  closeMerchDb();
  for (const end of ["", "-wal", "-shm"]) rmSync(live + end, { force: true });
  copyFileSync(path.join(folder, copies.sort().at(-1)!), live);
  expect(findByToken(token)?.number).toBe(order.number);
  expect(report(range, "UTC").totals).toEqual(before);
});

it("says so when there is nothing to back up", () => {
  const env = { ...process.env, MERCH_DB_PATH: "no-such-file.db" };
  expect(() =>
    execFileSync(process.execPath, ["scripts/merch-backup.mjs"], { env, stdio: "pipe" })
  ).toThrow();
});
