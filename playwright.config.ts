import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3101);
const preinstalled = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // The landing page draws in WebGL, and without a graphics card that takes a whole core.
  workers: 2,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    launchOptions: {
      executablePath: existsSync(preinstalled) ? preinstalled : undefined,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    },
  },
  webServer: {
    command: `npm run dev -- -p ${port}`,
    url: `http://localhost:${port}/privacy`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
