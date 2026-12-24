import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: "line",
  use: { actionTimeout: 10_000, locale: "es-CO", timezoneId: "America/Bogota", trace: "retain-on-failure" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    {
      name: "telefono",
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 740 } },
      grep: /@telefono/,
    },
  ],
});
