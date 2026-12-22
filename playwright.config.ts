import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:3100' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    // --bypass-lock: Vite otherwise refuses to start while `npm run dev` is running.
    command: 'npx vite --port=3100 --strictPort --bypass-lock',
    url: 'http://localhost:3100',
    env: { VITE_USE_MOCK: 'true' },
    reuseExistingServer: false,
  },
});
