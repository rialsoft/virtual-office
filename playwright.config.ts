import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const software = Boolean(process.env.E2E_SOFTWARE);
const gpuArgs = software
  ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
  : ['--use-gl=angle', '--use-angle=gl'];
const executablePath = existsSync(chromePath) ? chromePath : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 800 },
    actionTimeout: 15_000,
    launchOptions: {
      executablePath,
      // Di Chrome headless Linux, decode video akselerasi dapat memicu MediaError 3 saat WebGL memakai ANGLE GL.
      args: [...gpuArgs, '--disable-accelerated-video-decode', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--disable-dev-shm-usage'],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
