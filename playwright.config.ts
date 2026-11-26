import { defineConfig } from "@playwright/test";
const baseURL = process.env.APP_ORIGIN;
if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname))
  throw Error("E2E memerlukan origin lokal.");
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 90000,
  reporter: "list",
  use: {
    baseURL,
    headless: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "env -u TEST_DATABASE_URL -u TEST_FIXTURES npm run start",
    url: baseURL + "/api/health/live",
    reuseExistingServer: false,
    timeout: 60000,
  },
});
