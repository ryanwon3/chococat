import { defineConfig, devices } from '@playwright/test';

const integration = Boolean(process.env.TEST_DATABASE_URL);
export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://127.0.0.1:5173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    ...(integration ? [{ command: 'npm --prefix server exec -- tsx e2e-fixture.ts',
      url: 'http://127.0.0.1:3000/healthz', reuseExistingServer: false }] : []),
    { command: 'npm run dev -- --host 127.0.0.1 --strictPort', url: 'http://127.0.0.1:5173',
      reuseExistingServer: !integration && !process.env.CI },
  ],
});
