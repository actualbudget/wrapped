import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  // The budget fixture builder is loaded in the browser by e2e/budgets.spec.ts
  entry: ['src/test-utils/budgetFixture.ts'],
  project: ['src/**/*.{ts,tsx}'],
  vitest: {
    entry: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
};

export default config;
