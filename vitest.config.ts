import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@dyad/core': resolve(__dirname, 'libs/core/src/index.ts'),
      '@dyad/ui': resolve(__dirname, 'libs/ui/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['libs/**/*.spec.ts', 'apps/**/*.spec.ts'],
  },
});
