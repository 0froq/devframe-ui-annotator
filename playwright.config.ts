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
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: [
    {
      // Both fixtures are exercised by the suite; the server only checks the one
      // it serves, so build them here.
      command: 'pnpm build:fixtures && node playgrounds/server.mjs react',
      url: 'http://localhost:4478/react/',
      reuseExistingServer: true,
      timeout: 90_000,
    },
    {
      // The plugin path: a plain Vite app with the dock mounted by one plugin line.
      command: 'pnpm sandbox',
      url: 'http://localhost:5180/',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
})
