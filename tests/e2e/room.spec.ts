import { expect, test, type Page } from '@playwright/test';

const BASE = '/?quality=balanced&fixed=1&test=1';

interface DebugState {
  ready: boolean;
  preset: string;
  quality: string;
  resolvedQuality: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  xrActive: boolean;
  xrBusy: boolean;
  xrSupported: boolean | null;
  xrReason: string;
  fps: number;
  drawCalls: number;
  renderScale: number;
  pixelRatio: number;
}

async function getState(page: Page): Promise<DebugState> {
  return page.evaluate(() => {
    const raw = (window as unknown as { __ROOM_DEBUG__?: { state: () => unknown } }).__ROOM_DEBUG__?.state();
    return JSON.parse(JSON.stringify(raw)) as DebugState;
  });
}

/** Tunggu sampai aset selesai dimuat dan layar Start tampil (belum masuk ruang). */
async function waitIntro(page: Page, url = BASE): Promise<DebugState> {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __ROOM_DEBUG__?: { state: () => { ready?: boolean } } }).__ROOM_DEBUG__?.state?.();
      return Boolean(s?.ready);
    },
    null,
    { timeout: 60_000 },
  );
  await expect(page.locator('.loader')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.start-screen')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(250);
  return getState(page);
}

/** Tunggu layar Start lalu klik "Mulai Menjelajah" untuk masuk ke ruang. */
async function waitReady(page: Page, url = BASE, withAudio = true): Promise<DebugState> {
  const st = await waitIntro(page, url);
  const sw = page.locator('.start-screen .audio-switch');
  const isAudioOn = (await sw.getAttribute('aria-checked')) === 'true';
  if (isAudioOn !== withAudio) await sw.click();
  await page.locator('.start-screen .start-btn').click();
  await expect(page.locator('.start-screen')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('.topbar')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(350);
  return st;
}

async function getVideo(page: Page): Promise<Record<string, any>> {
  return page.evaluate(() => {
    const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
    return JSON.parse(JSON.stringify(e.getVideoSnapshot()));
  });
}

function trackErrors(page: Page): { errors: string[]; failed: string[] } {
  const errors: string[] = [];
  const failed: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push(`${res.status()} ${res.url()}`);
  });
  return { errors, failed };
}

test.describe('Ruang Kerja — desktop', () => {
  test('metadata SEO, Open Graph, Twitter, JSON-LD, dan banner OG terpasang', async ({ page }) => {
    const log = trackErrors(page);
    await waitIntro(page);

    const meta = await page.evaluate(() => {
      const content = (selector: string) => document.querySelector(selector)?.getAttribute('content') ?? null;
      let jsonLd: Record<string, any> = {};
      try {
        jsonLd = JSON.parse(document.querySelector('script[type="application/ld+json"]')?.textContent ?? '{}');
      } catch {
        jsonLd = {};
      }
      return {
        lang: document.documentElement.lang,
        title: document.title,
        description: content('meta[name="description"]'),
        author: content('meta[name="author"]'),
        creator: content('meta[name="creator"]'),
        publisher: content('meta[name="publisher"]'),
        robots: content('meta[name="robots"]'),
        keywords: content('meta[name="keywords"]'),
        themeColor: content('meta[name="theme-color"]'),
        ogTitle: content('meta[property="og:title"]'),
        ogDescription: content('meta[property="og:description"]'),
        ogType: content('meta[property="og:type"]'),
        ogSiteName: content('meta[property="og:site_name"]'),
        ogLocale: content('meta[property="og:locale"]'),
        ogUrl: content('meta[property="og:url"]'),
        ogImage: content('meta[property="og:image"]'),
        ogImageSecure: content('meta[property="og:image:secure_url"]'),
        ogImageType: content('meta[property="og:image:type"]'),
        ogImageWidth: content('meta[property="og:image:width"]'),
        ogImageHeight: content('meta[property="og:image:height"]'),
        ogImageAlt: content('meta[property="og:image:alt"]'),
        twitterCard: content('meta[name="twitter:card"]'),
        twitterTitle: content('meta[name="twitter:title"]'),
        twitterImage: content('meta[name="twitter:image"]'),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
        icon: document.querySelector('link[rel="icon"]')?.getAttribute('href') ?? null,
        jsonLd,
      };
    });

    expect(meta.lang).toBe('id');
    expect(meta.title).toContain('Ruang Kerja');
    expect(meta.description).toBeTruthy();
    expect(meta.description!.length).toBeGreaterThan(80);
    expect(meta.description!.length).toBeLessThan(170);
    expect(meta.author).toBe('Rayl');
    expect(meta.creator).toBe('Rayl');
    expect(meta.publisher).toBe('Rayl');
    expect(meta.robots).toContain('index, follow');
    expect(meta.keywords).toContain('WebXR');
    expect(meta.keywords).toContain('Rayl');
    expect(meta.icon).toBe('/favicon.svg');

    expect(meta.ogType).toBe('website');
    expect(meta.ogSiteName).toBe('Ruang Kerja');
    expect(meta.ogLocale).toBe('id_ID');
    expect(meta.ogTitle).toContain('Ruang Kerja');
    expect(meta.ogDescription!.length).toBeGreaterThan(60);
    expect(meta.ogImage).toMatch(/^https?:\/\/.+\/assets\/images\/banner\.webp$/);
    expect(meta.ogImageSecure).toBe(meta.ogImage);
    expect(meta.ogImageType).toBe('image/webp');
    expect(meta.ogImageWidth).toBe('1500');
    expect(meta.ogImageHeight).toBe('1125');
    expect(meta.ogImageAlt).toContain('Ruang Kerja');
    expect(meta.ogUrl).toMatch(/^https?:\/\/.+\/$/);
    expect(meta.canonical).toBe(meta.ogUrl);

    expect(meta.twitterCard).toBe('summary_large_image');
    expect(meta.twitterTitle).toContain('Ruang Kerja');
    expect(meta.twitterImage).toBe(meta.ogImage);

    expect(meta.jsonLd['@type']).toBe('WebApplication');
    expect(meta.jsonLd.name).toBe('Ruang Kerja');
    expect(meta.jsonLd.author?.name).toBe('Rayl');
    expect(meta.jsonLd.url).toBe(meta.ogUrl);
    expect(meta.jsonLd.image).toBe(meta.ogImage);
    expect(meta.jsonLd.inLanguage).toBe('id-ID');

    // Banner OG & robots.txt benar-benar tersaji.
    const banner = await page.request.get('/assets/images/banner.webp');
    expect(banner.status()).toBe(200);
    expect(banner.headers()['content-type']).toContain('image/webp');
    expect((await banner.body()).length).toBeGreaterThan(20_000);
    const robots = await page.request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Allow: /');

    expect(log.errors).toEqual([]);
  });

  test('memuat ruang, WebGL aktif, dan Mode VR default OFF tanpa error', async ({ page }) => {
    const log = trackErrors(page);
    const state = await waitReady(page);

    expect(state.ready).toBe(true);
    expect(state.xrActive).toBe(false);
    expect(state.preset).toBe('golden');

    const canvas = page.locator('canvas.viewport');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width).toBeGreaterThan(1000);
    expect(box?.height).toBeGreaterThan(700);

    const vr = page.locator('button.vr-btn');
    await expect(vr).toBeVisible();
    await expect(vr).toHaveAttribute('aria-pressed', 'false');
    await expect(vr).toContainText('OFF');

    // Pastikan konteks WebGL2 benar-benar hidup dan frame dirender.
    const glInfo = await page.evaluate(() => {
      const c = document.querySelector('canvas.viewport') as HTMLCanvasElement;
      const gl = c.getContext('webgl2');
      return { webgl2: Boolean(gl), width: c.width, height: c.height };
    });
    expect(glInfo.webgl2).toBe(true);
    expect(glInfo.width).toBeGreaterThan(300);

    const stats = await page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 900));
      const s = (window as unknown as { __ROOM_DEBUG__: { state: () => Record<string, unknown> } }).__ROOM_DEBUG__.state();
      return { fps: s.fps as number, drawCalls: s.drawCalls as number };
    });
    expect(stats.drawCalls).toBeGreaterThan(20);

    await expect(page.locator('.brand-name')).toHaveText('Ruang Kerja');
    await expect(page.locator('.joy-pad')).toBeVisible();
    await page.screenshot({ path: 'test-results/desktop-golden.png' });

    expect(log.failed).toEqual([]);
    expect(log.errors).toEqual([]);
  });

  test('keyboard menggerakkan pemain, collision menahan di batas, R mengembalikan posisi', async ({ page }) => {
    const start = await waitReady(page);
    await page.locator('canvas.viewport').click({ position: { x: 640, y: 300 } });

    await page.keyboard.down('w');
    await page.waitForTimeout(800);
    await page.keyboard.up('w');
    await page.waitForTimeout(200);
    const afterW = await getState(page);
    const traveled = Math.hypot(afterW.x - start.x, afterW.z - start.z);
    expect(traveled).toBeGreaterThan(0.35);

    // Mundur dengan S
    await page.keyboard.down('s');
    await page.waitForTimeout(500);
    await page.keyboard.up('s');
    await page.waitForTimeout(200);
    const afterS = await getState(page);
    expect(Math.hypot(afterS.x - afterW.x, afterS.z - afterW.z)).toBeGreaterThan(0.15);

    // Tahan tombol kanan lama: pemain harus berhenti di dalam batas ruang.
    await page.keyboard.down('d');
    await page.waitForTimeout(3500);
    await page.keyboard.up('d');
    const bounded = await getState(page);
    expect(bounded.x).toBeLessThanOrEqual(3.64 - 0.28 + 0.03);
    expect(bounded.x).toBeGreaterThanOrEqual(-3.68 + 0.28 - 0.03);
    expect(bounded.z).toBeLessThanOrEqual(2.48 - 0.28 + 0.03);

    // R = kembali ke titik awal
    await page.keyboard.press('r');
    await page.waitForTimeout(300);
    const recentered = await getState(page);
    expect(recentered.x).toBeCloseTo(2.78, 1);
    expect(recentered.z).toBeCloseTo(1.92, 1);
    expect(recentered.yaw).toBeCloseTo(start.yaw, 2);
  });

  test('drag kanvas mengubah arah pandang dan joystick kiri bawah menggerakkan pemain', async ({ page }) => {
    const start = await waitReady(page);

    // Natural/inverse: drag ke kiri (dx<0) → pandangan bergerak ke kanan (yaw berkurang),
    // drag ke bawah (dy>0) → pandangan bergerak ke atas (pitch bertambah).
    await page.mouse.move(760, 380);
    await page.mouse.down();
    await page.mouse.move(580, 420, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const looked = await getState(page);
    expect(start.yaw - looked.yaw).toBeGreaterThan(0.25);
    expect(looked.pitch - start.pitch).toBeGreaterThan(0.03);

    // Recenter via keyboard, lalu uji joystick
    await page.keyboard.press('r');
    await page.waitForTimeout(250);
    const pad = page.locator('.joy-pad');
    const box = await pad.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 38, { steps: 6 });
    await page.waitForTimeout(800);
    const activeClass = await pad.evaluate((el) => el.classList.contains('is-active'));
    expect(activeClass).toBe(true);
    await page.mouse.up();
    await page.waitForTimeout(250);
    const moved = await getState(page);
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(0.4);
    await expect(pad).not.toHaveClass(/is-active/);
  });

  test('panel pengaturan mengubah preset, kualitas, dan recenter', async ({ page }) => {
    await waitReady(page);
    await page.locator('button[title="Pengaturan"]').click();
    const panel = page.locator('section.panel');
    await expect(panel).toBeVisible();

    await panel.locator('.segmented.three button', { hasText: 'Siang' }).click();
    await page.waitForTimeout(900);
    expect((await getState(page)).preset).toBe('midday');
    await expect(page.locator('.brand-sub')).toContainText('Siang');
    await expect(page.locator('.toast')).toContainText('Siang');

    await panel.locator('button', { hasText: 'Tinggi' }).click();
    await expect.poll(async () => (await getState(page)).quality, { timeout: 10_000 }).toBe('high');
    expect((await getState(page)).resolvedQuality).toBe('high');

    await panel.locator('button', { hasText: 'Hemat' }).click();
    await expect.poll(async () => (await getState(page)).quality, { timeout: 10_000 }).toBe('hemat');
    expect((await getState(page)).resolvedQuality).toBe('hemat');

    await panel.locator('button', { hasText: 'Seimbang' }).click();
    await expect.poll(async () => (await getState(page)).quality, { timeout: 10_000 }).toBe('balanced');
    await page.waitForTimeout(900);

    await panel.locator('button.action-btn').click();
    await expect(page.locator('.toast')).toContainText('Kembali ke titik awal');
    const s = await getState(page);
    expect(s.x).toBeCloseTo(2.78, 1);
    expect(s.z).toBeCloseTo(1.92, 1);

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('dialog bantuan bisa dibuka dengan ? dan ditutup dengan Escape', async ({ page }) => {
    await waitReady(page);
    await page.keyboard.press('Shift+/');
    const dialog = page.locator('.modal');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#help-title')).toHaveText('Menjelajahi ruang');
    expect(await dialog.locator('.credit-list li').count()).toBeGreaterThanOrEqual(10);
    await expect(dialog.locator('.feature-columns')).toContainText('WebXR');
    await expect(dialog.locator('.tech-note')).toContainText('ray tracing');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('lampu meja, lampu gantung, layar, dan aksesoris meja berada di posisi yang benar', async ({ page }) => {
    const log = trackErrors(page);
    await waitReady(page);

    const info = await page.evaluate(() => {
      const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
      const get = (name: string) => e.scene.getObjectByName(name);
      const bounds = (obj: any) => {
        if (!obj) return null;
        obj.updateMatrixWorld(true);
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        obj.traverse((m: any) => {
          if (!m.isMesh) return;
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
          min[0] = Math.min(min[0], b.min.x);
          min[1] = Math.min(min[1], b.min.y);
          min[2] = Math.min(min[2], b.min.z);
          max[0] = Math.max(max[0], b.max.x);
          max[1] = Math.max(max[1], b.max.y);
          max[2] = Math.max(max[2], b.max.z);
        });
        return { min, max };
      };
      const points: Array<{ pos: number[]; intensity: number }> = [];
      let spot: { pos: number[]; target: number[]; intensity: number } | null = null;
      e.scene.traverse((o: any) => {
        if (o.isPointLight) points.push({ pos: o.position.toArray(), intensity: o.intensity });
        if (o.isSpotLight) spot = { pos: o.position.toArray(), target: o.target.position.toArray(), intensity: o.intensity };
      });
      const names = [
        'DeskLamp', 'DeskLampBase', 'DeskLampShade', 'DeskLampBulb', 'Notebook', 'PenCup', 'DeskTray', 'Eraser',
        'Scanned_succulent', 'desk_top', 'desk_inlay', 'monitor_body', 'keyboard', 'mouse',
      ];
      const boundsOut: Record<string, unknown> = {};
      for (const n of names) boundsOut[n] = bounds(get(n));

      // Posisi bohlam lampu meja di koordinat lokal shade (kerucut).
      const shade = get('DeskLampShade');
      const bulb = get('DeskLampBulb');
      e.scene.updateMatrixWorld(true);
      const local = bulb.position.clone().setFromMatrixPosition(bulb.matrixWorld);
      shade.worldToLocal(local);

      let ceilingLamp: any = null;
      e.scene.traverse((o: any) => {
        if (o.name === 'Scanned_ceilingLamp') ceilingLamp = o;
      });
      const bulbBox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      ceilingLamp.traverse((o: any) => {
        if (!o.isMesh || o.material?.name !== 'modern_ceiling_globe') return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        for (let i = 0; i < 3; i++) {
          bulbBox.min[i] = Math.min(bulbBox.min[i], b.min.getComponent(i));
          bulbBox.max[i] = Math.max(bulbBox.max[i], b.max.getComponent(i));
        }
      });
      const screenMat = e.materials.byName.get('monitor_screen');
      return {
        points,
        spot,
        bounds: boundsOut,
        bulbInShadeLocal: local.toArray(),
        bulbRadius: bulb.geometry.parameters.radius,
        bulbBox,
        screen: { basic: Boolean(screenMat?.isMeshBasicMaterial), color: screenMat?.color?.toArray?.() ?? null, toneMapped: Boolean(screenMat?.toneMapped) },
        removedScanned: { deskLamp: !get('Scanned_deskLamp'), stationery: !get('Scanned_stationery') },
      };
    });

    const b = info.bounds as Record<string, { min: number[]; max: number[] }>;
    const deskTop = b.desk_top.max[1];
    expect(deskTop).toBeCloseTo(0.77, 3);
    expect(info.removedScanned).toEqual({ deskLamp: true, stationery: true });

    // 1) Titik cahaya lampu gantung = pusat bohlam di dalam globe.
    const ceilingPoint = info.points.find((p) => p.pos[1] > 2.0);
    expect(ceilingPoint).toBeTruthy();
    for (let i = 0; i < 3; i++) {
      expect(ceilingPoint!.pos[i]).toBeGreaterThanOrEqual(info.bulbBox.min[i] - 0.004);
      expect(ceilingPoint!.pos[i]).toBeLessThanOrEqual(info.bulbBox.max[i] + 0.004);
    }

    // 2) Lampu meja kustom: punya base di atas meja, lengan & shade, bohlam di dalam shade.
    expect(b.DeskLampBase.min[1]).toBeCloseTo(deskTop, 2);
    expect(b.DeskLamp.min[1]).toBeGreaterThanOrEqual(deskTop - 0.003);
    expect(b.DeskLamp.min[1]).toBeLessThanOrEqual(deskTop + 0.003);
    expect(b.DeskLamp.min[2]).toBeGreaterThan(-2.5); // seluruh lampu di depan rak bawah
    expect(b.DeskLamp.max[1]).toBeLessThanOrEqual(1.5);
    expect(b.DeskLampShade.min[1]).toBeGreaterThan(deskTop + 0.25);

    // Bohlam benar-benar di dalam kerucut shade (bukan di luar penutup).
    const [bx, by, bz] = info.bulbInShadeLocal as number[];
    expect(Math.abs(by)).toBeLessThan(0.075);
    const coneRadiusAtBulb = 0.108 + (0.034 - 0.108) * ((by + 0.075) / 0.15);
    expect(Math.hypot(bx, bz) + info.bulbRadius).toBeLessThan(coneRadiusAtBulb);

    // Titik PointLight & SpotLight tepat di bohlam; sorot mengarah ke permukaan meja.
    const deskPoint = info.points.find((p) => p.pos[1] < 2.0);
    expect(deskPoint).toBeTruthy();
    const bulbCenter = [0, 1, 2].map((i) => (b.DeskLampBulb.min[i] + b.DeskLampBulb.max[i]) / 2);
    for (let i = 0; i < 3; i++) expect(deskPoint!.pos[i]).toBeCloseTo(bulbCenter[i], 2);
    expect(info.spot).toBeTruthy();
    for (let i = 0; i < 3; i++) expect(info.spot!.pos[i]).toBeCloseTo(bulbCenter[i], 2);
    expect(info.spot!.target[1]).toBeCloseTo(deskTop, 2);
    expect(info.spot!.target[0]).toBeGreaterThan(b.DeskLampShade.min[0] - 0.3);
    expect(info.spot!.target[0]).toBeLessThanOrEqual(b.desk_top.max[0]);
    expect(info.spot!.target[2]).toBeGreaterThanOrEqual(b.desk_top.min[2]);
    expect(info.spot!.target[2]).toBeLessThanOrEqual(b.desk_top.max[2]);

    // 3) Aksesoris kustom menempel di permukaan meja & berada di dalam tapak meja.
    expect(b.Notebook.min[1]).toBeCloseTo(deskTop, 2);
    expect(b.PenCup.min[1]).toBeCloseTo(deskTop, 2);
    expect(b.DeskTray.min[1]).toBeCloseTo(deskTop, 2);
    expect(b.Eraser.min[1]).toBeGreaterThan(deskTop + 0.004); // di dalam tray
    expect(b.Eraser.min[1]).toBeLessThan(deskTop + 0.014);
    expect(b.Scanned_succulent.min[1]).toBeCloseTo(1.8625, 2);
    expect(b.monitor_body.min[1]).toBeGreaterThanOrEqual(deskTop - 0.004);
    expect(b.monitor_body.min[1]).toBeLessThanOrEqual(deskTop + 0.002);
    expect(b.keyboard.min[1]).toBeCloseTo(deskTop, 2);
    expect(b.mouse.min[1]).toBeCloseTo(deskTop, 2);
    for (const key of ['DeskLamp', 'Notebook', 'PenCup', 'DeskTray', 'Eraser', 'monitor_body', 'keyboard', 'mouse']) {
      expect(b[key].min[0]).toBeGreaterThanOrEqual(b.desk_top.min[0] - 0.004);
      expect(b[key].max[0]).toBeLessThanOrEqual(b.desk_top.max[0] + 0.004);
      expect(b[key].min[2]).toBeGreaterThanOrEqual(b.desk_top.min[2] - 0.004);
      expect(b[key].max[2]).toBeLessThanOrEqual(b.desk_top.max[2] + 0.004);
    }

    // 4) Layar monitor memakai material mandiri yang diperkuat agar terbaca.
    expect(info.screen.basic).toBe(true);
    expect(info.screen.toneMapped).toBe(true);
    expect(info.screen.color[0]).toBeGreaterThan(1.0);

    expect(log.errors).toEqual([]);
  });

  test('jam dinding dan layar komputer menampilkan waktu lokal yang sama serta terus berjalan', async ({ page }) => {
    const log = trackErrors(page);
    await waitReady(page);
    const snapshot = () =>
      page.evaluate(() => {
        const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
        return e.getClockSnapshot();
      });

    const first = await snapshot();
    expect(first.wall).toBeTruthy();
    expect(first.screen).toBeTruthy();
    expect(first.match).toBe(true);
    expect(first.wall.hhmmss).toBe(first.screen.hhmmss);
    expect(first.wall.hhmm).toBe(first.screen.hhmm);
    expect(first.wall.hhmmss).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    expect(first.screenPreset).toBe('Sore');

    // Tunggu hingga detik berganti: layar & jarum detik harus ikut berubah dan tetap sinkron.
    await page.waitForFunction(
      (prev) => {
        const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
        const c = e.getClockSnapshot();
        return c.wall.hhmmss !== prev && c.match === true;
      },
      first.wall.hhmmss,
      { timeout: 6000 },
    );
    const second = await snapshot();
    expect(second.match).toBe(true);
    expect(second.wall.hhmmss).not.toBe(first.wall.hhmmss);
    expect(second.wallRotations.second).not.toBeCloseTo(first.wallRotations.second, 4);

    // Kartu CAHAYA di layar mengikuti preset yang dipilih.
    await page.locator('button[title="Pengaturan"]').click();
    await page.locator('.panel .segmented.three button', { hasText: 'Siang' }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(650);
    const third = await snapshot();
    expect(third.screenPreset).toBe('Siang');
    expect(third.match).toBe(true);
    expect(log.errors).toEqual([]);
  });

  test('layar Start tampil sebelum ruang, lalu Mulai Menjelajah mengaktifkan audio video', async ({ page }) => {
    const log = trackErrors(page);
    await waitIntro(page);

    await expect(page.locator('main.app')).toHaveAttribute('data-phase', 'intro');
    await expect(page.locator('.start-screen')).toBeVisible();
    await expect(page.locator('#start-title')).toContainText('Ruang yang tenang');
    await expect(page.locator('.topbar')).toHaveCount(0);
    await expect(page.locator('.joy-pad')).toHaveCount(0);
    const audioSwitch = page.locator('.start-screen .audio-switch');
    await expect(audioSwitch).toHaveAttribute('aria-checked', 'true');

    // Sebelum Start: video hanya di-preload, belum diputar, masih bisu.
    const pre = await getVideo(page);
    expect(pre.started).toBe(false);
    expect(pre.muted).toBe(true);
    expect(pre.paused).toBe(true);

    // Keyboard tidak boleh menggerakkan pemain di balik layar Start.
    const before = await getState(page);
    await page.keyboard.down('w');
    await page.waitForTimeout(400);
    await page.keyboard.up('w');
    const during = await getState(page);
    expect(Math.hypot(during.x - before.x, during.z - before.z)).toBeLessThan(0.05);

    await page.locator('.start-screen .start-btn').click();
    await expect(page.locator('.start-screen')).toHaveCount(0, { timeout: 6_000 });
    await expect(page.locator('main.app')).toHaveAttribute('data-phase', 'ready');
    await expect(page.locator('.topbar')).toBeVisible();
    await expect(page.locator('.joy-pad')).toBeVisible();

    await page.waitForFunction(
      () => {
        const e = (window as unknown as { __ROOM_DEBUG__?: { engine: () => any } }).__ROOM_DEBUG__?.engine?.();
        if (!e) return false;
        const v = e.getVideoSnapshot();
        return v.started && v.usingVideoTexture && v.readyState >= 2 && !v.paused && !v.muted && !v.audioBlocked && v.currentTime > 0.15;
      },
      null,
      { timeout: 15_000 },
    );
    const post = await getVideo(page);
    expect(post.muted).toBe(false);
    expect(post.audioBlocked).toBe(false);
    expect(post.volume).toBeCloseTo(0.85, 1);
    expect(post.currentTime).toBeGreaterThan(0.1);

    // M membisukan lalu mengaktifkan suara; video tetap berjalan.
    await page.keyboard.press('m');
    await expect.poll(async () => (await getVideo(page)).muted, { timeout: 5_000 }).toBe(true);
    expect((await getVideo(page)).paused).toBe(false);
    await expect(page.locator('.toast')).toContainText('dibisukan');
    await page.keyboard.press('m');
    await expect.poll(async () => (await getVideo(page)).muted, { timeout: 5_000 }).toBe(false);
    await expect(page.locator('.toast')).toContainText('diaktifkan');

    // Toggle audio lewat panel Pengaturan.
    await page.locator('button[title="Pengaturan"]').click();
    const audioToggle = page.locator('section.panel button.audio-toggle');
    await expect(audioToggle).toHaveAttribute('aria-checked', 'true');
    await audioToggle.click();
    await expect(audioToggle).toHaveAttribute('aria-checked', 'false');
    expect((await getVideo(page)).muted).toBe(true);
    await audioToggle.click();
    await expect(audioToggle).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await getVideo(page)).muted, { timeout: 5_000 }).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.locator('section.panel')).toHaveCount(0);

    expect(log.errors).toEqual([]);
  });

  test('Mulai dengan Suara video dimatikan: video berjalan tanpa audio lalu bisa diaktifkan', async ({ page }) => {
    const log = trackErrors(page);
    await waitIntro(page);
    const audioSwitch = page.locator('.start-screen .audio-switch');
    await audioSwitch.click();
    await expect(audioSwitch).toHaveAttribute('aria-checked', 'false');
    await page.locator('.start-screen .start-btn').click();
    await expect(page.locator('.start-screen')).toHaveCount(0, { timeout: 6_000 });
    await page.waitForFunction(
      () => {
        const e = (window as unknown as { __ROOM_DEBUG__?: { engine: () => any } }).__ROOM_DEBUG__?.engine?.();
        if (!e) return false;
        const v = e.getVideoSnapshot();
        return v.started && !v.paused && v.muted && v.currentTime > 0.1;
      },
      null,
      { timeout: 15_000 },
    );
    const initial = await getVideo(page);
    expect(initial.started).toBe(true);
    expect(initial.muted).toBe(true);
    expect(initial.paused).toBe(false);
    expect(initial.audioBlocked).toBe(false);

    await page.locator('button[title="Pengaturan"]').click();
    const audioToggle = page.locator('section.panel button.audio-toggle');
    await expect(audioToggle).toHaveAttribute('aria-checked', 'false');
    await audioToggle.click();
    await expect(audioToggle).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await getVideo(page)).muted, { timeout: 5_000 }).toBe(false);
    const unmuted = await getVideo(page);
    expect(unmuted.audioBlocked).toBe(false);
    expect(unmuted.paused).toBe(false);
    expect(log.errors).toEqual([]);
  });

  test('frame video di dinding memutar frame-video.mp4 dengan audio, loop, dan rasio 16:9', async ({ page }) => {
    const log = trackErrors(page);
    await waitReady(page);
    const videoSnap = () =>
      page.evaluate(() => {
        const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
        return e.getVideoSnapshot();
      });

    await page.waitForFunction(
      () => {
        const e = (window as unknown as { __ROOM_DEBUG__?: { engine: () => any } }).__ROOM_DEBUG__?.engine?.();
        if (!e) return false;
        const v = e.getVideoSnapshot();
        return v.usingVideoTexture && v.readyState >= 2 && !v.failed && v.currentTime > 0.1;
      },
      null,
      { timeout: 30_000 },
    );

    const a = await videoSnap();
    expect(a.failed).toBe(false);
    expect(a.error).toBe('');
    expect(a.started).toBe(true);
    expect(a.muted).toBe(false);
    expect(a.audioBlocked).toBe(false);
    expect(a.volume).toBeCloseTo(0.85, 1);
    expect(a.loop).toBe(true);
    expect(a.src).toBe('/videos/frame-video.mp4');
    expect(a.videoWidth).toBe(1276);
    expect(a.videoHeight).toBe(718);
    expect(a.duration).toBeGreaterThan(100);
    expect(a.materialName).toBe('FrameVideo');
    expect(a.canvasName).toBe('canvas_a');
    expect(a.frameAspect).toBeCloseTo(16 / 9, 1);

    await page.waitForTimeout(1300);
    const b = await videoSnap();
    expect(b.failed).toBe(false);
    expect(b.paused).toBe(false);
    expect(b.currentTime).toBeGreaterThanOrEqual(a.currentTime + 0.5);

    // Satu frame berisi video (frame A, 16:9), frame lainnya tetap karya seni foto (frame B).
    const sceneInfo = await page.evaluate(() => {
      const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
      const rect = (name: string) => {
        const obj = e.scene.getObjectByName(name);
        obj.updateMatrixWorld(true);
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        obj.traverse((m: any) => {
          if (!m.isMesh) return;
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
          for (let i = 0; i < 3; i++) {
            min[i] = Math.min(min[i], bb.min.getComponent(i));
            max[i] = Math.max(max[i], bb.max.getComponent(i));
          }
        });
        return { width: max[0] - min[0], height: max[1] - min[1], centerX: (min[0] + max[0]) / 2, centerY: (min[1] + max[1]) / 2 };
      };
      const canvasA = e.scene.getObjectByName('canvas_a');
      const canvasB = e.scene.getObjectByName('canvas_b');
      const frameA = e.scene.getObjectByName('frame_a');
      const frameB = e.scene.getObjectByName('frame_b');
      const vid = document.querySelector('video') as HTMLVideoElement | null;
      return {
        videoRect: rect('canvas_a'),
        artRect: rect('canvas_b'),
        videoMat: canvasA?.material?.name ?? null,
        artMat: canvasB?.material?.name ?? null,
        videoMapIsVideo: canvasA?.material?.map?.isVideoTexture === true,
        artMapIsCanvas: canvasB?.material?.map?.isCanvasTexture === true,
        videoEl: vid ? { muted: vid.muted, loop: vid.loop, playsInline: vid.playsInline, src: vid.getAttribute('src'), hidden: vid.getAttribute('aria-hidden') } : null,
        videoElements: document.querySelectorAll('video').length,
        frameA: !!frameA,
        frameB: !!frameB,
      };
    });
    expect(sceneInfo.videoMat).toBe('FrameVideo');
    expect(sceneInfo.artMat).toBe('art_canvas_b');
    expect(sceneInfo.videoMapIsVideo).toBe(true);
    expect(sceneInfo.artMapIsCanvas).toBe(true);
    expect(sceneInfo.videoElements).toBe(1);
    expect(sceneInfo.videoEl).toEqual({ muted: false, loop: true, playsInline: true, src: '/videos/frame-video.mp4', hidden: 'true' });
    expect(sceneInfo.videoRect.width / sceneInfo.videoRect.height).toBeCloseTo(16 / 9, 2);
    expect(sceneInfo.artRect.height).toBeGreaterThan(sceneInfo.artRect.width); // frame B tetap potret
    expect(sceneInfo.videoRect.centerX).not.toBeCloseTo(sceneInfo.artRect.centerX, 1);
    expect(sceneInfo.frameA).toBe(true);
    expect(sceneInfo.frameB).toBe(true);

    expect(log.errors).toEqual([]);
  });

  test('tombol Mode VR tanpa headset memberi pesan jelas dan tetap OFF', async ({ page }) => {
    const log = trackErrors(page);
    await waitReady(page);
    await page.locator('button.vr-btn').click();
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(/headset VR|WebXR|HTTPS/i);
    const s = await getState(page);
    expect(s.xrActive).toBe(false);
    await expect(page.locator('button.vr-btn')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('button.vr-btn')).toContainText('OFF');
    expect(log.errors).toEqual([]);
  });
});

test.describe('Ruang Kerja — WebXR (stub)', () => {
  test('dukungan terdeteksi, sesi ditolak ditangani dengan rapi', async ({ page }) => {
    await page.addInitScript(() => {
      const xr = {
        isSessionSupported: async () => true,
        requestSession: async () => {
          throw new DOMException('Pengguna menolak sesi', 'NotAllowedError');
        },
      };
      Object.defineProperty(navigator, 'xr', { value: xr, configurable: true });
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => {
        const s = (window as unknown as { __ROOM_DEBUG__?: { state: () => { ready?: boolean; xrSupported?: boolean | null } } }).__ROOM_DEBUG__?.state?.();
        return Boolean(s?.ready && s?.xrSupported === true);
      },
      null,
      { timeout: 60_000 },
    );
    await expect(page.locator('.loader')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.start-screen')).toBeVisible({ timeout: 15_000 });
    await page.locator('.start-screen .start-btn').click();
    await expect(page.locator('.start-screen')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('.topbar')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(300);

    await page.locator('button.vr-btn').click();
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(/izin|ditolak|VR/i);
    await expect.poll(async () => (await getState(page)).xrBusy, { timeout: 10_000 }).toBe(false);
    const s = await getState(page);
    expect(s.xrActive).toBe(false);
    await expect(page.locator('button.vr-btn')).toContainText('OFF');
  });
});

test.describe('Ruang Kerja — transisi XR tersimulasi', () => {
  test('jalur stereo-safe aktif lalu pipeline desktop pulih tanpa error', async ({ page }) => {
    const log = trackErrors(page);
    await waitReady(page);

    const started = await page.evaluate(() => {
      const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
      e.xrSnapshot = {
        rigPos: e.rig.position.clone(),
        rigYaw: e.yaw,
        cameraPos: e.camera.position.clone(),
        cameraQuat: e.camera.quaternion.clone(),
        pitch: e.pitch,
      };
      e.pendingRefSpace = 'local-floor';
      e.xrBusy = true;
      e.handleXrSessionStart();
      // Tanpa runtime WebXR, pose kamera tidak diisi headset; tempatkan manual di tinggi mata.
      e.camera.position.set(0, 1.64, 0.02);
      e.camera.rotation.set(e.pitch, 0, 0);
      return {
        xrActive: e.getDebugState().xrActive,
        halos: e.sceneData.haloGroup.visible,
        layers: e.camera.layers.mask as number,
        tone: e.renderer.toneMapping as number,
        csmSize: e.csm.shadowMapSize as number,
        strength: e.beams.material.uniforms.uStrength.value as number,
        uiHidden: !document.querySelector('.topbar'),
      };
    });

    expect(started.xrActive).toBe(true);
    expect(started.halos).toBe(true);
    expect(started.layers & 64).toBeGreaterThan(0);
    expect(started.tone).not.toBe(0);
    expect(started.csmSize).toBe(1024);
    expect(started.strength).toBeLessThan(1.7);
    await expect(page.locator('.topbar')).toHaveCount(0);

    await page.waitForTimeout(900);
    expect((await getState(page)).xrActive).toBe(true);

    const ended = await page.evaluate(() => {
      const e = (window as unknown as { __ROOM_DEBUG__: { engine: () => any } }).__ROOM_DEBUG__.engine();
      e.handleXrSessionEnd();
      return {
        xrActive: e.getDebugState().xrActive,
        halos: e.sceneData.haloGroup.visible,
        layers: e.camera.layers.mask as number,
        tone: e.renderer.toneMapping as number,
        camY: e.camera.position.y as number,
        rigY: e.rig.position.y as number,
        strength: e.beams.material.uniforms.uStrength.value as number,
      };
    });

    expect(ended.xrActive).toBe(false);
    expect(ended.halos).toBe(false);
    expect(ended.layers & 64).toBe(0);
    expect(ended.tone).toBe(0);
    expect(ended.camY).toBeCloseTo(1.64, 2);
    expect(ended.rigY).toBe(0);
    expect(ended.strength).toBeCloseTo(1.7, 2);

    await expect(page.locator('.topbar')).toBeVisible();
    await page.waitForTimeout(700);
    expect(log.errors).toEqual([]);
  });
});

test.describe('Ruang Kerja — mobile', () => {
  test('tata letak 390×844 tanpa overflow horizontal dan joystick berfungsi', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const log = trackErrors(page);
    const start = await waitReady(page);
    await page.screenshot({ path: 'test-results/mobile-golden.png' });

    await expect(page.locator('.brand-name')).toBeVisible();
    await expect(page.locator('button.vr-btn')).toBeVisible();
    await expect(page.locator('button.vr-btn')).toContainText('OFF');
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      topbar: document.querySelector('.topbar')?.getBoundingClientRect().toJSON(),
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    expect(overflow.topbar.right).toBeLessThanOrEqual(391);

    const box = await page.locator('.joy-pad').boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 32, { steps: 5 });
    await page.waitForTimeout(800);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const moved = await getState(page);
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(0.3);
    expect(log.failed).toEqual([]);
    expect(log.errors).toEqual([]);
    await context.close();
  });

  test('ponsel otomatis memakai mode hemat dan memuat aset ringan', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    });
    const page = await context.newPage();
    const log = trackErrors(page);
    const hematRequests: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/assets/hemat/')) hematRequests.push(res.url());
    });
    const state = await waitReady(page, '/?test=1');
    expect(state.quality).toBe('auto');
    expect(state.resolvedQuality).toBe('hemat');
    expect(hematRequests.length).toBeGreaterThan(5);
    await expect(page.locator('.room-caption')).toBeHidden();
    expect(log.failed).toEqual([]);
    expect(log.errors).toEqual([]);
    await context.close();
  });
});
