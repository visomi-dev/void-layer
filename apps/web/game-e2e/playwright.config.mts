import { fileURLToPath } from 'node:url';

import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

import { resolvePorts } from '../../../libs/development/testing/src/lib/ports.cjs';

const { e2eGame } = resolvePorts().ports;
const siteOrigin = `http://site.stack.localhost:${e2eGame}`;
const preset = nxE2EPreset(import.meta.dirname, { testDir: './src' });

export default defineConfig({
  ...preset,
  workers: 2,
  use: {
    baseURL: siteOrigin,
    trace: 'off',
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'node dist/apps/web/gateway/main.js',
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    port: e2eGame,
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(e2eGame),
      SITE_ORIGIN: siteOrigin,
      AUTH_ORIGIN: `http://auth.stack.localhost:${e2eGame}`,
      APP_ORIGIN: `http://app.stack.localhost:${e2eGame}`,
      VAULT_ORIGIN: `http://vault.stack.localhost:${e2eGame}`,
      AUTH_RP_ID: 'auth.stack.localhost',
      VAULT_RP_ID: 'vault.stack.localhost',
      DATABASE_URL: '',
    },
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
});
