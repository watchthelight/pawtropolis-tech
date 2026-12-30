// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { dashboardEnv, FOLDER, shopEnv } from "./env";

async function answers(url: string): Promise<void> {
  for (let tries = 0; tries < 100; tries++) {
    try {
      await fetch(url, { redirect: "manual" });
      return;
    } catch {
      await new Promise((next) => setTimeout(next, 100));
    }
  }
  throw new Error(`${url} does not answer`);
}

/** Starts the build twice, once per host, as the production host does. */
export default async function setup() {
  rmSync(FOLDER, { recursive: true, force: true });
  mkdirSync(FOLDER, { recursive: true });
  const bot = new Database(path.join(FOLDER, "bot.db"));
  bot.exec(readFileSync("../tests/fixtures/schema.sql", "utf8"));
  bot.close();
  const start = (env: Record<string, string>) =>
    spawn(process.execPath, ["build/index.js"], {
      env: {
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
        TEMP: process.env.TEMP,
        ...env,
      },
      stdio: ["ignore", "ignore", "inherit"],
    });
  const servers = [start(dashboardEnv()), start(shopEnv())];
  await Promise.all([answers("http://127.0.0.1:4310/"), answers("http://127.0.0.1:4311/")]);
  return () => servers.forEach((server) => server.kill());
}
