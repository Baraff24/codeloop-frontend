import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:3100' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  // --bypass-lock: Vite otherwise refuses to start while `npm run dev` is running.
  webServer: [
    {
      command: 'npx vite --port=3100 --strictPort --bypass-lock',
      url: 'http://localhost:3100',
      env: { VITE_USE_MOCK: 'true' },
      reuseExistingServer: false,
    },
    // Real-API mode: the tests stub every request, and the proxy points nowhere in case one slips through.
    {
      command: 'npx vite --port=3101 --strictPort --bypass-lock',
      url: 'http://localhost:3101',
      env: { VITE_USE_MOCK: 'false', CODELOOP_API_TARGET: 'http://127.0.0.1:9' },
      reuseExistingServer: false,
    },
  ],
});
