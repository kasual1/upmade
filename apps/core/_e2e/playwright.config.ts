import { defineConfig, devices } from '@playwright/test';

const E2E_ANGULAR_PORT = 4300;
const E2E_REACT_PORT = 5273;
const E2E_VUE_PORT = 5274;

const SELECTED_PROJECTS = new Set(
  process.argv.flatMap((argument, index, argumentsList) => {
    if (argument.startsWith('--project=')) {
      return [argument.slice('--project='.length)];
    }

    return argument === '--project' && argumentsList[index + 1] ? [argumentsList[index + 1]] : [];
  }),
);

/** Whether the app of a project is needed. `core-react-firefox` uses the one of `core-react`. */
const isSelected = (app: string) =>
  SELECTED_PROJECTS.size === 0 || [...SELECTED_PROJECTS].some(project => project === app || project.startsWith(`${app}-`));

/** What runs in an iframe of its own depends on the browser more than the rest. */
const WIDGET_SPECS = /widget-.+\.spec\.ts$/;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  maxFailures: process.env.CI ? 2 : 0,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  outputDir: './test-results',
  reporter: [['line'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.005 },
  },
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    permissions: ['clipboard-read', 'clipboard-write'],
  },

  projects: [
    {
      name: 'core-angular',
      snapshotPathTemplate: '{testDir}/../screenshots/angular/{testFilePath}/{arg}{ext}',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${E2E_ANGULAR_PORT}`,
      },
    },
    {
      name: 'core-react',
      snapshotPathTemplate: '{testDir}/../screenshots/react/{testFilePath}/{arg}{ext}',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${E2E_REACT_PORT}`,
      },
    },
    {
      name: 'core-vue',
      snapshotPathTemplate: '{testDir}/../screenshots/vue/{testFilePath}/{arg}{ext}',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${E2E_VUE_PORT}`,
      },
    },
    ...(['Firefox', 'Safari'] as const).map(browser => ({
      name: browser === 'Firefox' ? 'core-react-firefox' : 'core-react-webkit',
      testMatch: WIDGET_SPECS,
      use: {
        ...devices[`Desktop ${browser}`],
        baseURL: `http://localhost:${E2E_REACT_PORT}`,
        // Only Chromium knows the permissions for the clipboard.
        permissions: [],
      },
    })),
  ],

  webServer: [
    {
      project: 'core-angular',
      command: 'npm run start:e2e:prod -w apps/core/angular',
      port: E2E_ANGULAR_PORT,
      reuseExistingServer: !process.env.CI,
      cwd: '../../..',
    },
    {
      project: 'core-react',
      command: 'npm run start:e2e:prod -w apps/core/react',
      port: E2E_REACT_PORT,
      reuseExistingServer: !process.env.CI,
      cwd: '../../..',
    },
    {
      project: 'core-vue',
      command: 'npm run start:e2e:prod -w apps/core/vue',
      port: E2E_VUE_PORT,
      reuseExistingServer: !process.env.CI,
      cwd: '../../..',
    },
  ].filter(({ project }) => isSelected(project))
   .map(({ project: _, ...server }) => server),
});