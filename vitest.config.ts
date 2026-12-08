import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Playwright owns `e2e/`; vitest only picks up unit tests.
    include: ['test/**/*.test.ts'],
  },
})
