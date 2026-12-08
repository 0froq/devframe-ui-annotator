import { defineConfig, devices } from '@playwright/test'

/**
 * One playground server serves both fixtures, so a single webServer covers the
 * React page and the Vue page.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4478',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'node playgrounds/server.mjs react',
    url: 'http://localhost:4478/react/',
    reuseExistingServer: true,
    timeout: 90_000,
  },
})
