import { defineConfig, devices } from '@playwright/test';

/**
 * Set BASE_URL to the deployed frontend (e.g. https://revotask.example.com) to run the
 * suite against production. Without it the suite targets the local dev server.
 */
const baseURL = process.env.BASE_URL ?? 'http://localhost:3000';
const isRemote = Boolean(process.env.BASE_URL);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // PW_CHANNEL=msedge|chrome reuses an installed browser when `playwright install` cannot download one.
    {
      name: 'chromium',
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL },
    },
    {
      name: 'mobile-390',
      testMatch: /mobile\.spec\.ts/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, channel: process.env.PW_CHANNEL },
    },
  ],
  webServer: isRemote
    ? undefined
    : { command: 'npm run dev', url: baseURL, reuseExistingServer: true, timeout: 120_000 },
});
