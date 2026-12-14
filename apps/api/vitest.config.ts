import 'dotenv/config';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://ailab:ailab_dev_password@localhost:5432/ailab_test';

export default defineConfig({
  // SWC emits decorator metadata, which NestJS dependency injection needs.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      LOGIN_RATE_LIMIT_PER_MIN: '10000',
      RESET_RATE_LIMIT_PER_MIN: '10000',
      RESET_MIN_RESPONSE_MS: '0',
      JWT_SECRET: 'test-secret-that-is-definitely-at-least-32-chars',
    },
    testTimeout: 20_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
