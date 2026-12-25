import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

/**
 * The admin pages, on the real server with a database of its own full of made-up people: npm run e2e:admin. One at a time, because
 * they all change the same school. `next dev` only runs once per folder, so stop any other one first.
 */
process.env.E2E_ADMIN = "1";
const port = Number(process.env.E2E_ADMIN_PORT ?? 3106);
const preinstalled = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  testMatch: "admin.spec.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    colorScheme: "dark",
    locale: "en-AU",
    timezoneId: "Australia/Perth", // the app is on Sydney's clock wherever it's opened
    launchOptions: { executablePath: existsSync(preinstalled) ? preinstalled : undefined },
  },
  webServer: {
    command: `npm run seed && npm run dev -- -p ${port}`,
    env: { LOCAL_DATA_DIR: ".data/e2e", ADMIN_EMAILS: "owner@example.com" },
    url: `http://localhost:${port}/api/auth-options`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
