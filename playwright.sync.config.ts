import { defineConfig } from '@playwright/test'
import base from './playwright.config'

// Prawdziwe logowanie i synchronizacja w przeglądarce, na emulatorach Firebase: npm run e2e:sync
const env = { VITE_FIREBASE_API_KEY: 'demo', VITE_FIREBASE_AUTH_DOMAIN: 'localhost', VITE_FIREBASE_PROJECT_ID: 'demo-memora', VITE_FIREBASE_APP_ID: 'demo', VITE_FIREBASE_EMULATOR: '1' }

export default defineConfig({
  ...base,
  testDir: 'tests/e2e-sync',
  use: { ...base.use, baseURL: 'http://localhost:4174' },
  webServer: { command: 'npx vite build --outDir test-results/dist-sync && npx vite preview --outDir test-results/dist-sync --port 4174 --bypass-lock', url: 'http://localhost:4174', env, timeout: 60_000 },
})
