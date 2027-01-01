import * as THREE from 'three';
import { getClockParts, pad2, type ClockTimeParts } from './clock';
import { isLiteMode } from './lite';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CanvasTextureOptions {
  srgb?: boolean;
  anisotropy?: number;
  wrap?: THREE.Wrapping;
  minFilter?: THREE.MinificationTextureFilter;
  generateMipmaps?: boolean;
  flipY?: boolean;
}

export function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options: CanvasTextureOptions = {},
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = options.anisotropy ?? 8;
  tex.wrapS = options.wrap ?? THREE.ClampToEdgeWrapping;
  tex.wrapT = options.wrap ?? THREE.ClampToEdgeWrapping;
  tex.minFilter = options.minFilter ?? THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = options.generateMipmaps ?? true;
  if (options.flipY !== undefined) tex.flipY = options.flipY;
  tex.needsUpdate = true;
  return tex;
}

export function makeGlowTexture(): THREE.CanvasTexture {
  const size = isLiteMode() ? 64 : 128;
  return canvasTexture(size, size, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,240,214,0.85)');
    g.addColorStop(0.45, 'rgba(255,196,130,0.32)');
    g.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = isLiteMode() ? 128 : 256;
  return canvasTexture(size, size, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.04, w / 2, h / 2, w * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.38, 'rgba(0,0,0,0.46)');
    g.addColorStop(0.72, 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Poster sementara (atau fallback) untuk frame video sebelum video siap diputar. */
export function makeVideoPosterTexture(): THREE.CanvasTexture {
  const lite = isLiteMode();
  return canvasTexture(lite ? 512 : 1024, lite ? 288 : 576, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 1024;
    const h = 576;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#120e0c');
    bg.addColorStop(0.55, '#221812');
    bg.addColorStop(1, '#3a2619');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 10, w * 0.5, h * 0.48, w * 0.5);
    glow.addColorStop(0, 'rgba(255,190,120,0.22)');
    glow.addColorStop(0.55, 'rgba(200,120,70,0.08)');
    glow.addColorStop(1, 'rgba(15,10,8,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // bingkai tipis ala layar
    ctx.strokeStyle = 'rgba(255,214,170,0.22)';
    ctx.lineWidth = 3;
    roundRect(ctx, 34, 34, w - 68, h - 68, 18);
    ctx.stroke();

    // ikon play
    ctx.strokeStyle = 'rgba(255,236,210,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.47, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,236,210,0.92)';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 16, h * 0.47 - 26);
    ctx.lineTo(w / 2 - 16, h * 0.47 + 26);
    ctx.lineTo(w / 2 + 28, h * 0.47);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(246,186,124,0.92)';
    ctx.font = '700 20px "Manrope", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FRAME VIDEO', 62, 82);
    ctx.fillStyle = 'rgba(255,238,220,0.88)';
    ctx.font = '400 36px "Instrument Serif", Georgia, serif';
    ctx.fillText('Ruang Kerja', 62, h - 62);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,226,196,0.62)';
    ctx.font = '600 17px "Manrope", "Segoe UI", sans-serif';
    ctx.fillText('menyiapkan pemutaran…', w - 62, h - 66);
    ctx.textAlign = 'left';
  });
}

export function makeRugTexture(): THREE.CanvasTexture {
  const rnd = mulberry32(211);
  const lite = isLiteMode();
  return canvasTexture(lite ? 512 : 1024, lite ? 384 : 768, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 1024;
    const h = 768;
    ctx.fillStyle = '#c8b7a0';
    ctx.fillRect(0, 0, w, h);

    // tekstur tenun halus
    const weaveStep = lite ? 6 : 3;
    for (let y = 0; y < h; y += weaveStep) {
      const a = 0.035 + rnd() * 0.05;
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,246,232' : '86,68,50'},${a})`;
      ctx.fillRect(0, y + rnd() * 2, w, 1.4);
    }
    const grainCount = lite ? 6000 : 24000;
    for (let i = 0; i < grainCount; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,248,236' : '76,59,43'},${rnd() * 0.06})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1);
    }

    // bingkai garis tenun
    const band = (y: number, bh: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, y, w, bh);
    };
    band(34, 10, 'rgba(73,56,42,0.72)');
    band(52, 4, 'rgba(168,104,66,0.7)');
    band(72, 2, 'rgba(73,56,42,0.45)');
    band(h - 44, 10, 'rgba(73,56,42,0.72)');
    band(h - 56, 4, 'rgba(168,104,66,0.7)');
    band(h - 74, 2, 'rgba(73,56,42,0.45)');
    ctx.fillStyle = 'rgba(73,56,42,0.34)';
    ctx.fillRect(36, 0, 7, h);
    ctx.fillRect(w - 43, 0, 7, h);
    ctx.fillRect(52, 0, 2, h);
    ctx.fillRect(w - 54, 0, 2, h);

    // motif belah ketupat tipis di tengah
    ctx.strokeStyle = 'rgba(92,72,54,0.2)';
    ctx.lineWidth = 2.2;
    const step = 128;
    for (let y = 118; y < h - 100; y += step * 0.62) {
      for (let x = ((Math.round(y / (step * 0.62)) % 2) * step) / 2; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, y - 36);
        ctx.lineTo(x + 46, y);
        ctx.lineTo(x, y + 36);
        ctx.lineTo(x - 46, y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // tepi sedikit gelap
    const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.72);
    v.addColorStop(0, 'rgba(40,28,18,0)');
    v.addColorStop(1, 'rgba(40,28,18,0.2)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  });
}

export function makeStainTexture(seed = 1, variant: 'wear' | 'scuff' = 'wear'): THREE.CanvasTexture {
  const rnd = mulberry32(seed);
  const lite = isLiteMode();
  return canvasTexture(lite ? 256 : 512, lite ? 256 : 512, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 512;
    const h = 512;
    ctx.clearRect(0, 0, w, h);
    // Bercak pudar bertumpuk
    const blotches = lite ? 16 : 34;
    for (let i = 0; i < blotches; i++) {
      const x = w * (0.18 + rnd() * 0.64);
      const y = h * (0.18 + rnd() * 0.64);
      const r = 18 + rnd() * 85;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = (variant === 'wear' ? 0.05 : 0.035) + rnd() * 0.08;
      g.addColorStop(0, `rgba(38,26,18,${a})`);
      g.addColorStop(0.6, `rgba(38,26,18,${a * 0.4})`);
      g.addColorStop(1, 'rgba(38,26,18,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Goresan halus
    const strokes = (variant === 'wear' ? 46 : 22) / (lite ? 2 : 1);
    for (let i = 0; i < strokes; i++) {
      const x = w * (0.12 + rnd() * 0.76);
      const y = h * (0.12 + rnd() * 0.76);
      const len = 20 + rnd() * 110;
      const ang = (rnd() - 0.5) * 0.6 + (rnd() > 0.5 ? 0.35 : -0.2);
      ctx.strokeStyle = `rgba(28,19,13,${0.04 + rnd() * 0.09})`;
      ctx.lineWidth = 0.6 + rnd() * 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 14, y + Math.sin(ang) * len * 0.5 + (rnd() - 0.5) * 14, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    // Fade ke tepi agar decal tidak terlihat kotak
    const fade = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.5);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
}

export function makeSmudgeTexture(seed = 7): THREE.CanvasTexture {
  const rnd = mulberry32(seed);
  const lite = isLiteMode();
  return canvasTexture(lite ? 128 : 256, lite ? 192 : 384, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 256;
    const h = 384;
    ctx.clearRect(0, 0, w, h);
    const smudges = lite ? 12 : 22;
    for (let i = 0; i < smudges; i++) {
      const x = w * (0.18 + rnd() * 0.64);
      const y = h * (0.14 + rnd() * 0.72);
      const rx = 14 + rnd() * 42;
      const ry = rx * (1.2 + rnd() * 1.2);
      const g = ctx.createRadialGradient(x, y, 0, x, y, ry);
      g.addColorStop(0, `rgba(255,255,255,${0.05 + rnd() * 0.06})`);
      g.addColorStop(0.55, `rgba(240,244,246,${0.025 + rnd() * 0.03})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.translate(-x, -y);
      ctx.fillStyle = g;
      ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2);
      ctx.restore();
    }
  });
}

export type ArtKind = 'arch' | 'lines';

export function makeArtTexture(kind: ArtKind): THREE.CanvasTexture {
  const lite = isLiteMode();
  if (kind === 'arch') {
    return canvasTexture(lite ? 384 : 768, lite ? 512 : 1024, (ctx) => {
      if (lite) ctx.scale(0.5, 0.5);
      const w = 768;
      const h = 1024;
      const paper = ctx.createLinearGradient(0, 0, w, h);
      paper.addColorStop(0, '#efe5d5');
      paper.addColorStop(1, '#e3d4bd');
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);

      // lengkung pasir
      ctx.fillStyle = '#d8bc98';
      ctx.beginPath();
      ctx.moveTo(w * 0.16, h * 0.86);
      ctx.lineTo(w * 0.16, h * 0.48);
      ctx.bezierCurveTo(w * 0.16, h * 0.2, w * 0.68, h * 0.2, w * 0.68, h * 0.48);
      ctx.lineTo(w * 0.68, h * 0.86);
      ctx.closePath();
      ctx.fill();

      // matahari terakota
      const sun = ctx.createLinearGradient(w * 0.48, h * 0.18, w * 0.78, h * 0.44);
      sun.addColorStop(0, '#cf7f4e');
      sun.addColorStop(1, '#a95630');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(w * 0.63, h * 0.31, w * 0.15, 0, Math.PI * 2);
      ctx.fill();

      // bukit gelap
      ctx.fillStyle = '#4b3527';
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h * 0.86);
      ctx.bezierCurveTo(w * 0.3, h * 0.72, w * 0.46, h * 0.84, w * 0.6, h * 0.76);
      ctx.bezierCurveTo(w * 0.74, h * 0.69, w * 0.82, h * 0.78, w * 0.94, h * 0.74);
      ctx.lineTo(w * 0.94, h * 0.9);
      ctx.lineTo(w * 0.08, h * 0.9);
      ctx.closePath();
      ctx.fill();

      // garis emas tipis
      ctx.strokeStyle = 'rgba(190,146,84,0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.68);
      ctx.bezierCurveTo(w * 0.35, h * 0.6, w * 0.62, h * 0.74, w * 0.9, h * 0.62);
      ctx.stroke();

      // tekstur kertas
      const rnd = mulberry32(11);
      const specks = lite ? 1400 : 5200;
      for (let i = 0; i < specks; i++) {
        ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,250,240' : '70,50,35'},${rnd() * 0.05})`;
        ctx.fillRect(rnd() * w, rnd() * h, 1.2 + rnd() * 2.2, 1.2 + rnd() * 2.2);
      }
    });
  }
  return canvasTexture(lite ? 320 : 640, lite ? 450 : 900, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 640;
    const h = 900;
    const paper = ctx.createLinearGradient(0, 0, 0, h);
    paper.addColorStop(0, '#eee5d7');
    paper.addColorStop(1, '#e6dac7');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    // bidang warna lembut
    ctx.fillStyle = '#d7b185';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.58);
    ctx.bezierCurveTo(w * 0.3, h * 0.5, w * 0.55, h * 0.66, w, h * 0.54);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // garis tinta ekspresif
    ctx.strokeStyle = '#33271f';
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      ctx.lineWidth = 20 - i * 3.2;
      ctx.beginPath();
      ctx.moveTo(w * (0.18 + i * 0.015), h * (0.7 - i * 0.025));
      ctx.bezierCurveTo(w * (0.34 + i * 0.02), h * (0.28 + i * 0.04), w * (0.66 - i * 0.03), h * (0.22 + i * 0.035), w * (0.82 - i * 0.02), h * (0.56 - i * 0.05));
      ctx.stroke();
    }

    // titik terakota
    ctx.fillStyle = '#bd6b40';
    ctx.beginPath();
    ctx.arc(w * 0.28, h * 0.3, w * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(63,44,31,0.9)';
    ctx.beginPath();
    ctx.arc(w * 0.7, h * 0.24, w * 0.035, 0, Math.PI * 2);
    ctx.fill();

    const rnd = mulberry32(23);
    const specks = lite ? 1000 : 3600;
    for (let i = 0; i < specks; i++) {
      ctx.fillStyle = `rgba(${rnd() > 0.5 ? '255,250,240' : '60,44,32'},${rnd() * 0.055})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1.2 + rnd() * 2, 1.2 + rnd() * 2);
    }
  });
}

export interface DynamicScreen {
  texture: THREE.CanvasTexture;
  /** Gambar ulang layar desktop dengan waktu lokal & label preset cahaya. */
  draw(now: Date, presetLabel: string): ClockTimeParts;
}

/** Layar monitor dinamis: jam, detik, tanggal, sapaan, dan kartu preset. */
export function createDynamicScreen(): DynamicScreen {
  const lite = isLiteMode();
  const W = lite ? 512 : 1024;
  const H = lite ? 288 : 576;
  const scaleX = W / 1024;
  const scaleY = H / 576;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = lite ? 2 : 8;
  texture.minFilter = lite ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = !lite;

  const draw = (now: Date, presetLabel: string): ClockTimeParts => {
    const parts = getClockParts(now);
    const w = 1024;
    const h = 576;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    // Latar gelap hangat supaya teks jam kontras dan terbaca dari jarak jauh.
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#0f0c0a');
    bg.addColorStop(0.55, '#1e1510');
    bg.addColorStop(1, '#3a261a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * 0.78, h * 0.3, 8, w * 0.78, h * 0.3, w * 0.55);
    glow.addColorStop(0, 'rgba(255,186,112,0.32)');
    glow.addColorStop(0.48, 'rgba(214,120,66,0.14)');
    glow.addColorStop(1, 'rgba(20,12,8,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(6,4,3,0.42)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.68);
    ctx.bezierCurveTo(w * 0.26, h * 0.5, w * 0.42, h * 0.84, w * 0.62, h * 0.66);
    ctx.bezierCurveTo(w * 0.78, h * 0.52, w * 0.9, h * 0.7, w, h * 0.58);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Top bar
    ctx.fillStyle = 'rgba(255,236,210,0.92)';
    ctx.font = '600 22px "Manrope", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RUANG KERJA', 44, 56);
    ctx.textAlign = 'right';
    ctx.font = '600 20px "Manrope", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,226,190,0.78)';
    ctx.fillText(parts.dateLabel, w - 44, 56);
    ctx.textAlign = 'left';

    // Jam besar + detik
    ctx.fillStyle = 'rgba(255,248,238,0.98)';
    ctx.font = '400 160px "Instrument Serif", Georgia, serif';
    const mainWidth = ctx.measureText(parts.hhmm).width;
    ctx.fillText(parts.hhmm, 42, 248);
    ctx.font = '400 62px "Instrument Serif", Georgia, serif';
    ctx.fillStyle = 'rgba(246,188,124,0.98)';
    ctx.fillText(`:${pad2(parts.seconds)}`, 42 + mainWidth + 13, 248);

    // Sapaan sesuai waktu lokal
    ctx.font = '500 26px "Manrope", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,236,214,0.84)';
    ctx.fillText(`Fokus ${parts.sessionWord} — rancang ruang yang terasa tenang.`, 48, 302);

    // Kartu informasi
    const card = (x: number, y: number, cw: number, ch: number, title: string, value: string) => {
      ctx.fillStyle = 'rgba(12,9,7,0.62)';
      roundRect(ctx, x, y, cw, ch, 22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,210,160,0.22)';
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, cw, ch, 22);
      ctx.stroke();
      ctx.fillStyle = 'rgba(238,186,132,0.92)';
      ctx.font = '700 17px "Manrope", "Segoe UI", sans-serif';
      ctx.fillText(title, x + 24, y + 38);
      ctx.fillStyle = 'rgba(255,247,236,0.98)';
      ctx.font = '400 38px "Instrument Serif", Georgia, serif';
      ctx.fillText(value, x + 24, y + 92);
    };
    card(44, 352, 250, 132, 'CAHAYA', presetLabel);
    card(316, 352, 250, 132, 'SUHU', '23°C');
    card(588, 352, 250, 132, 'ANGIN', 'Tenang');

    // Dock bawah
    ctx.fillStyle = 'rgba(8,6,5,0.55)';
    roundRect(ctx, w / 2 - 160, h - 74, 320, 42, 21);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i === 1 ? 'rgba(246,188,124,0.95)' : `rgba(255,236,214,${0.34 + i * 0.08})`;
      ctx.beginPath();
      ctx.arc(w / 2 - 92 + i * 46, h - 53, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    texture.needsUpdate = true;
    return parts;
  };

  draw(new Date(), 'Sore');
  return { texture, draw };
}

export function makeOutsideTexture(): THREE.CanvasTexture {
  const rnd = mulberry32(31);
  const lite = isLiteMode();
  return canvasTexture(lite ? 768 : 1536, lite ? 512 : 1024, (ctx) => {
    if (lite) ctx.scale(0.5, 0.5);
    const w = 1536;
    const h = 1024;
    // langit
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#b8cfdd');
    sky.addColorStop(0.44, '#dfe3d8');
    sky.addColorStop(0.68, '#f7dec0');
    sky.addColorStop(0.82, '#edc79d');
    sky.addColorStop(1, '#c8a47d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // matahari rendah
    const sun = ctx.createRadialGradient(w * 0.3, h * 0.48, 4, w * 0.3, h * 0.48, w * 0.3);
    sun.addColorStop(0, 'rgba(255,248,226,0.98)');
    sun.addColorStop(0.12, 'rgba(255,228,184,0.82)');
    sun.addColorStop(0.4, 'rgba(255,203,140,0.32)');
    sun.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // awan tipis: gradien radial lembut (tanpa ctx.filter blur yang lambat di Android)
    const cloudCount = lite ? 5 : 7;
    for (let i = 0; i < cloudCount; i++) {
      const cx = w * (0.1 + rnd() * 0.85);
      const cy = h * (0.12 + rnd() * 0.32);
      const rx = 180 + rnd() * 220;
      const ry = 34 + rnd() * 38;
      const alpha = 0.16 + rnd() * 0.18;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const cloud = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      cloud.addColorStop(0, `rgba(255,247,235,${alpha})`);
      cloud.addColorStop(0.55, `rgba(255,247,235,${alpha * 0.45})`);
      cloud.addColorStop(1, 'rgba(255,247,235,0)');
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // perbukitan jauh
    ctx.fillStyle = 'rgba(150,147,136,0.62)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    for (let x = 0; x <= w; x += 48) {
      const y = h * (0.69 + Math.sin(x * 0.004 + 0.8) * 0.035 + Math.sin(x * 0.011) * 0.018);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // silhouette kota (tanpa blur filter)
    ctx.fillStyle = 'rgba(122,111,99,0.82)';
    let x = -20;
    while (x < w) {
      const bw = 46 + rnd() * 88;
      const bh = 70 + rnd() * 190;
      ctx.fillStyle = 'rgba(122,111,99,0.82)';
      ctx.fillRect(x, h * 0.8 - bh, bw, bh + 210);
      ctx.fillStyle = 'rgba(142,128,112,0.55)';
      for (let wy = h * 0.8 - bh + 18; wy < h * 0.8 - 10; wy += 26) {
        for (let wx = x + 10; wx < x + bw - 10; wx += 20) {
          if (rnd() > 0.45) ctx.fillRect(wx, wy, 8, 11);
        }
      }
      x += bw + 16 + rnd() * 40;
    }

    // pepohonan: gumpalan gradien radial lembut
    const treeCount = lite ? 12 : 18;
    for (let i = 0; i < treeCount; i++) {
      const tx = rnd() * w;
      const ty = h * (0.81 + rnd() * 0.07);
      const r = 30 + rnd() * 54;
      const cr = 62 + rnd() * 22;
      const cg = 74 + rnd() * 20;
      const cb = 48 + rnd() * 14;
      const alpha = 0.8 + rnd() * 0.16;
      const foliage = ctx.createRadialGradient(tx, ty - r * 0.5, r * 0.15, tx, ty - r * 0.4, r * 1.9);
      foliage.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha})`);
      foliage.addColorStop(0.62, `rgba(${cr},${cg},${cb},${alpha * 0.72})`);
      foliage.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = foliage;
      ctx.beginPath();
      ctx.arc(tx, ty - r * 0.4, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // kabut bawah
    const haze = ctx.createLinearGradient(0, h * 0.64, 0, h);
    haze.addColorStop(0, 'rgba(248,224,196,0)');
    haze.addColorStop(0.55, 'rgba(244,214,180,0.3)');
    haze.addColorStop(1, 'rgba(224,190,152,0.62)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
