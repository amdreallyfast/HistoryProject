import { defineConfig, devices } from '@playwright/test'
import { SIGNED_IN } from './tests/fixtures/signedIn'

/**
 * Playwright E2E config for the History Project frontend.
 *
 * Tests run against the Vite dev server (port 5173). All backend API calls are
 * mocked via page.route() in the specs, so neither the WebAPI nor a database
 * needs to be running. See claudePlans/5.PlaywrightTesting.md for the setup notes.
 *
 * https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:5173',
    /* The camera jumps to an event picked in search instead of swinging there, so that specs can
       aim at the globe right away. */
    contextOptions: { reducedMotion: 'reduce' },

    /* Most specs edit events, which needs a login. */
    storageState: SIGNED_IN,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  /* Start the Vite dev server before running tests. */
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
  },
})
