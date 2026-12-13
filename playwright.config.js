import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 5109);

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}/RoadVision-AI/`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/RoadVision-AI/`,
    reuseExistingServer: !process.env.CI,
    // E2E_API_URL runs the same journeys against a live API instead of the browser demo store.
    env: { VITE_API_URL: process.env.E2E_API_URL || '', VITE_SHOW_DEMO_LOGIN: 'true' },
  },
});
