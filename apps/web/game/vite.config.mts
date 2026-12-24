import { defineConfig } from 'vitest/config';

import { resolvePorts } from '../../../libs/development/testing/src/lib/ports.cjs';

export default defineConfig({
  root: import.meta.dirname,
  base: '/play/',
  cacheDir: '../../../node_modules/.vite/apps/web/game',
  server: { host: '127.0.0.1', port: resolvePorts().ports.game, strictPort: true },
  build: { outDir: '../../../dist/apps/web/game', emptyOutDir: true },
  test: {
    name: 'web-game',
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    watch: false,
  },
});
