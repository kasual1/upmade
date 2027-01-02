import { defineConfig, devices } from '@playwright/test';

/** Needs the built packages, see `npm run build` in the root. Every test starts a server of its own. */
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  outputDir: './test-results',
  reporter: [['line'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  use: { ...devices['Desktop Chrome'], trace: 'on-first-retry', screenshot: 'only-on-failure' },
});
