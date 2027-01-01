#!/usr/bin/env node
/**
 * Pawtropolis Tech -- scripts/merch-backup.mjs
 * WHAT: Copies the merch database while it is in use, checks the copy, keeps the newest ones.
 * WHY: Orders and the earnings ledger exist nowhere else. A copy that was never opened is no backup.
 * USAGE: MERCH_DB_PATH=data/merch.db node scripts/merch-backup.mjs [folder] [how many to keep]
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const source = process.env.MERCH_DB_PATH;
if (!source || !existsSync(source)) {
  console.error("MERCH_DB_PATH does not name a database");
  process.exit(1);
}
const folder = process.argv[2] ?? path.join(path.dirname(source), "backups", "merch");
const keep = Math.max(1, Number(process.argv[3]) || 30);
mkdirSync(folder, { recursive: true, mode: 0o700 });

const name = `merch-${new Date().toISOString().replace(/[:.]/g, "-")}.db`;
const target = path.join(folder, name);
const draft = `${target}.part`;

const live = new Database(source, { readonly: true });
try {
  await live.backup(draft);
} finally {
  live.close();
}

const copy = new Database(draft);
const health = copy.pragma("integrity_check", { simple: true });
const loose = copy.pragma("foreign_key_check").length;
const orders = copy.prepare("SELECT count(*) FROM orders").pluck().get();
copy.pragma("journal_mode = DELETE");
copy.close();
if (health !== "ok" || loose > 0) {
  rmSync(draft, { force: true });
  console.error(`The copy is damaged: ${health}, ${loose} loose references`);
  process.exit(1);
}
// It holds names and addresses.
chmodSync(draft, 0o600);
renameSync(draft, target);

const old = readdirSync(folder)
  .filter((file) => /^merch-[\dTZ-]+\.db$/.test(file))
  .sort()
  .slice(0, -keep);
for (const file of old) rmSync(path.join(folder, file));
console.log(JSON.stringify({ evt: "merch_backup", file: target, orders, removed: old.length }));
