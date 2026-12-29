import { defineConfig } from 'vitest/config'

// Wymaga emulatorów Firebase (Java 21+): npm run test:sync
export default defineConfig({
  test: { include: ['tests/sync/**/*.test.ts'], environment: 'node', setupFiles: ['tests/sync/setup.ts'], fileParallelism: false, testTimeout: 20_000 },
})
