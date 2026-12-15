import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@token-booth/skin-api': resolve(import.meta.dirname, 'src/shared/skin-api.ts') } },
  test: { include: ['test/**/*.test.ts'] },
});
