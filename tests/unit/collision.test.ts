import { describe, expect, it } from 'vitest';
import {
  angleDelta,
  applyDeadzone,
  forwardFromYaw,
  moveDirection,
  resolvePlayer,
  yawFromForward,
  yawLookAt,
} from '../../src/three/collision';
import { COLLIDERS, PRESETS, QUALITY, ROOM } from '../../src/three/config';

describe('gerak relatif arah hadap', () => {
  it('maju mengikuti arah forward dan mundur kebalikannya', () => {
    const fwd = moveDirection(0, -1, 1, 0);
    expect(fwd.x).toBeCloseTo(0);
    expect(fwd.z).toBeCloseTo(-1);
    const back = moveDirection(0, -1, -1, 0);
    expect(back.z).toBeCloseTo(1);
  });

  it('strafe kanan adalah rotasi -90° dari forward', () => {
    const right = moveDirection(0, -1, 0, 1);
    expect(right.x).toBeCloseTo(1);
    expect(right.z).toBeCloseTo(0);
  });

  it('membatasi magnitudo diagonal ke 1', () => {
    const d = moveDirection(1, 0, 1, 1);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1);
  });

  it('forward dan yaw konsisten', () => {
    const yaw = yawLookAt(3, 2, -1, -2);
    const f = forwardFromYaw(yaw);
    const len = Math.hypot(-1 - 3, -2 - 2);
    expect(f.x).toBeCloseTo(-4 / len, 4);
    expect(f.z).toBeCloseTo(-4 / len, 4);
    expect(yawFromForward(f.x, f.z)).toBeCloseTo(yaw, 5);
  });
});

describe('deadzone joystick', () => {
  it('mengabaikan input kecil di pusat', () => {
    expect(applyDeadzone(0.05, -0.08, 0.16)).toEqual({ x: 0, y: 0 });
  });
  it('menskalakan input di tepi menjadi 1', () => {
    const z = applyDeadzone(0, -1, 0.16);
    expect(z.y).toBeCloseTo(-1, 5);
  });
  it('mempertahankan arah saat diskalakan ulang', () => {
    const z = applyDeadzone(0.6, 0.6, 0.16);
    expect(z.x).toBeGreaterThan(0);
    expect(z.y).toBeGreaterThan(0);
    expect(z.x).toBeCloseTo(z.y, 5);
  });
});

describe('collision pemain', () => {
  it('menahan pemain di dalam batas ruang', () => {
    const res = resolvePlayer({ x: 99, z: -99 }, 0.3, [], ROOM.bounds);
    expect(res.x).toBeLessThanOrEqual(ROOM.bounds.maxX - 0.3 + 1e-6);
    expect(res.z).toBeGreaterThanOrEqual(ROOM.bounds.minZ + 0.3 - 1e-6);
  });

  it('tidak bisa masuk ke meja', () => {
    const desk = COLLIDERS[0];
    if (desk.kind !== 'box') throw new Error('collider meja harus box');
    const res = resolvePlayer({ x: -0.8, z: -2.1 }, 0.28, COLLIDERS, ROOM.bounds);
    expect(res.z).toBeGreaterThan(desk.maxZ);
  });

  it('didorong keluar dari collider lingkaran', () => {
    const chair = COLLIDERS[1];
    if (chair.kind !== 'circle') throw new Error('collider kursi harus circle');
    const res = resolvePlayer({ x: chair.x + 0.05, z: chair.z }, 0.28, [chair], ROOM.bounds);
    const dist = Math.hypot(res.x - chair.x, res.z - chair.z);
    expect(dist).toBeGreaterThanOrEqual(chair.r + 0.28 - 1e-4);
  });

  it('meluncur di sepanjang sisi collider kotak', () => {
    const box = { kind: 'box' as const, minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
    const res = resolvePlayer({ x: 0.8, z: 1.22 }, 0.28, [box], { minX: -2, maxX: 2, minZ: -2, maxZ: 2 });
    expect(res.z).toBeCloseTo(1.28, 5);
    expect(res.x).toBeCloseTo(0.8, 5);
  });
});

describe('util sudut', () => {
  it('angleDelta memilih putaran terpendek', () => {
    expect(angleDelta(0.1, 0.1 + Math.PI * 2)).toBeCloseTo(0, 5);
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5);
  });
});

describe('konfigurasi preset & kualitas', () => {
  it('semua preset memiliki arah matahari ternormalisasi dan nilai positif', () => {
    for (const preset of Object.values(PRESETS)) {
      const len = Math.hypot(...preset.sunDir);
      expect(len).toBeGreaterThan(0.5);
      expect(preset.sunIntensity).toBeGreaterThan(0);
      expect(preset.beamStrength).toBeGreaterThanOrEqual(0);
      expect(preset.backdropTint.every((v) => v > 0)).toBe(true);
    }
  });
  it('profil kualitas punya MSAA dan skala valid', () => {
    for (const q of Object.values(QUALITY)) {
      expect(q.msaa).toBeGreaterThanOrEqual(0);
      expect(q.aoScale).toBeGreaterThan(0.2);
      expect(q.planarScale).toBeGreaterThan(0.2);
      expect(q.bloomScale).toBeGreaterThan(0.2);
      expect(q.maxDpr).toBeGreaterThanOrEqual(1);
      expect(q.cascades).toBeGreaterThanOrEqual(1);
    }
    expect(QUALITY.high.msaa).toBeGreaterThanOrEqual(2);
    expect(QUALITY.balanced.msaa).toBeGreaterThanOrEqual(2);
  });
  it('profil hemat mematikan efek berat untuk ponsel', () => {
    const q = QUALITY.hemat;
    expect(q.lite).toBe(true);
    expect(q.msaa).toBe(0);
    expect(q.ao).toBe(false);
    expect(q.planar).toBe(false);
    expect(q.bloom).toBe(false);
    expect(q.beams).toBe(false);
    expect(q.dustCount).toBe(0);
    expect(q.cascades).toBe(1);
    expect(q.maxFps).toBeGreaterThan(0);
    expect(q.maxDpr).toBeLessThanOrEqual(1);
  });
});
