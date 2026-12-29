import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
    locale: 'pl-PL', timezoneId: 'Europe/Warsaw', permissions: ['clipboard-read', 'clipboard-write'],
  },
  // CHROMIUM_PATH wskazuje przeglądarkę już zainstalowaną w systemie (zamiast `npx playwright install`).
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120_000 },
})
