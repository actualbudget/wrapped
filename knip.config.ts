import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  project: ['src/**/*.{ts,tsx}'],
  vitest: {
    entry: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
};

export default config;
