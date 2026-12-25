import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

/**
 * The signed-in app, on the made-up server (src/lib/client/fixtures): npm run e2e:app. Kept apart from the other journeys because
 * those need the real one.
 */
process.env.E2E_FIXTURES = "1";
const port = Number(process.env.E2E_APP_PORT ?? 3103);
const preinstalled = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  testMatch: ["app.spec.ts", "import.spec.ts"],
  timeout: 40_000,
  expect: { timeout: 8_000 },
  workers: 2,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    colorScheme: "dark",
    timezoneId: "America/New_York", // the app is on Sydney's clock wherever it's opened
    launchOptions: { executablePath: existsSync(preinstalled) ? preinstalled : undefined },
  },
  webServer: {
    command: `npm run dev -- -p ${port}`,
    env: { NEXT_PUBLIC_FIXTURES: "1" },
    url: `http://localhost:${port}/today`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
