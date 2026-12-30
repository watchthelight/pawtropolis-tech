// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { defineConfig } from "@playwright/test";

/**
 * The merch workflow in a real browser, against the built app. Run `npm run build`
 * first, then `npm run e2e`. It uses the Chrome that is installed and makes its own
 * databases in a temporary folder. It talks to no supplier and no payment service.
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  outputDir: "e2e/.output",
  globalSetup: "./e2e/setup.ts",
  workers: 1,
  timeout: 90_000,
  reporter: "list",
  use: {
    channel: "chrome",
    trace: "retain-on-failure",
    actionTimeout: 8_000,
    navigationTimeout: 10_000,
  },
});
