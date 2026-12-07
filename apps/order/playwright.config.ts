import { defineConfig } from "@playwright/test";

// Keep the suite deterministic and resource-bounded for the disposable Order stack.
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 120000,
  forbidOnly: true,
  expect: { timeout: 15000 },
  use: {
    baseURL: "http://localhost:3140",
    browserName: "chromium",
    trace: "retain-on-failure",
    viewport: { width: 390, height: 844 },
  },
});
