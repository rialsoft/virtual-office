// Tangkapan layar cepat untuk pengembangan/pemeriksaan visual.
// Pemakaian: node scripts/dev-screenshot.mjs <url> <out.png> [width] [height] [waitMs]
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://localhost:5173/?quality=high&fixed=1&test=1';
const out = process.argv[3] || 'shot.png';
const width = Number(process.argv[4] || 1440);
const height = Number(process.argv[5] || 900);
const waitMs = Number(process.argv[6] || 2500);

const gpu = process.env.SOFTWARE_GL ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--use-gl=angle', '--use-angle=gl'];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: [...gpu, '--disable-accelerated-video-decode', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text().slice(0, 500)}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText || ''}`));

await page.goto(url, { waitUntil: 'domcontentloaded' });
const start = Date.now();
let ready = false;
for (let i = 0; i < 80; i++) {
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => window.__ROOM_DEBUG__?.state?.());
  if (s?.ready) { ready = true; break; }
  if (s && s.xrSupported === null && i === 10) await page.screenshot({ path: out.replace(/\.png$/, '_loading.png') });
}
await page.waitForTimeout(waitMs);
const state = await page.evaluate(() => {
  const raw = window.__ROOM_DEBUG__?.state?.();
  if (!raw) return null;
  return JSON.parse(JSON.stringify(raw));
});
await page.screenshot({ path: out });
console.log('ready', ready, 'after', ((Date.now() - start) / 1000).toFixed(1) + 's');
console.log('state', JSON.stringify(state).slice(0, 800));
console.log('LOGS', logs.slice(0, 25).join('\n') || '(none)');
await browser.close();
