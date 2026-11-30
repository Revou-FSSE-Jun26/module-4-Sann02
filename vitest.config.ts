import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts', 'shared/**/*.test.ts', 'web/src/**/*.test.{ts,tsx}'],
    // vitest.setup.ts sets fast-check's default numRuns to 100.
    setupFiles: ['./vitest.setup.ts'],
    environment: 'node'
  }
});
