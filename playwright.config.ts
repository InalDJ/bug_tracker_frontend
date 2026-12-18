import { defineConfig, devices } from '@playwright/test';

const integration = process.env['E2E_TARGET'] === 'integration';
const mockUrl = 'http://localhost:4300';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: 'list',
  use: {
    baseURL: integration ? (process.env['E2E_BASE_URL'] ?? 'https://localhost') : mockUrl,
    ignoreHTTPSErrors: integration,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    ...(process.env['E2E_EDGE'] === '1'
      ? [{ name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }]
      : []),
  ],
  webServer: integration
    ? undefined
    : {
        command: 'npm run start:mock -- --port 4300',
        url: mockUrl,
        timeout: 180_000,
        reuseExistingServer: !process.env['CI'],
      },
});
