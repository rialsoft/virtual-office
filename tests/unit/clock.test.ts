import { describe, expect, it } from 'vitest';
import { clockwiseToRotationZ, getClockAngles, getClockParts, normalizeAngle, pad2 } from '../../src/three/clock';

const TAU = Math.PI * 2;

function localDate(h: number, m: number, s: number, ms = 0): Date {
  return new Date(2027, 0, 1, h, m, s, ms);
}

describe('jam bersama (dinding & layar)', () => {
  it('memformat HH:mm, HH:mm:ss, tanggal Indonesia, dan sapaan', () => {
    const parts = getClockParts(localDate(15, 43, 3));
    expect(parts.hhmm).toBe('15:43');
    expect(parts.hhmmss).toBe('15:43:03');
    expect(parts.dateLabel).toBe('Jumat, 1 Januari');
    expect(parts.sessionWord).toBe('sore');
    expect(pad2(4)).toBe('04');
    expect(pad2(27)).toBe('27');
  });

  it('mengganti sapaan sesuai jam lokal', () => {
    expect(getClockParts(localDate(6, 0, 0)).sessionWord).toBe('pagi');
    expect(getClockParts(localDate(12, 0, 0)).sessionWord).toBe('siang');
    expect(getClockParts(localDate(16, 59, 59)).sessionWord).toBe('sore');
    expect(getClockParts(localDate(20, 0, 0)).sessionWord).toBe('malam');
    expect(getClockParts(localDate(2, 0, 0)).sessionWord).toBe('malam');
  });

  it('menghitung sudut jarum dengan detik kontinu', () => {
    const angles = getClockAngles(localDate(15, 43, 3));
    const sec = 3;
    const min = 43 + sec / 60;
    const hr = 3 + min / 60;
    expect(angles.second).toBeCloseTo((sec / 60) * TAU, 8);
    expect(angles.minute).toBeCloseTo((min / 60) * TAU, 8);
    expect(angles.hour).toBeCloseTo((hr / 12) * TAU, 8);
  });

  it('tengah malam & tengah hari sama-sama menunjuk 12', () => {
    expect(getClockAngles(localDate(0, 0, 0)).hour).toBeCloseTo(0, 8);
    expect(getClockAngles(localDate(12, 0, 0)).hour).toBeCloseTo(0, 8);
    expect(getClockAngles(localDate(12, 0, 0)).minute).toBeCloseTo(0, 8);
    expect(getClockAngles(localDate(12, 0, 0)).second).toBeCloseTo(0, 8);
  });

  it('pukul 03.00 jarum jam di 90°, pukul 06.30 jarum menit di 180°', () => {
    expect((getClockAngles(localDate(3, 0, 0)).hour * 180) / Math.PI).toBeCloseTo(90, 6);
    expect((getClockAngles(localDate(6, 30, 0)).minute * 180) / Math.PI).toBeCloseTo(180, 6);
    expect((getClockAngles(localDate(18, 45, 15)).minute * 180) / Math.PI).toBeCloseTo(271.5, 6);
  });

  it('detik berjalan kontinu di antara dua detik', () => {
    const a = getClockAngles(localDate(10, 10, 30, 0));
    const b = getClockAngles(localDate(10, 10, 30, 500));
    expect(b.second).toBeGreaterThan(a.second);
    expect(b.second - a.second).toBeCloseTo((0.5 / 60) * TAU, 6);
    expect(b.minute).toBeGreaterThan(a.minute);
  });

  it('konversi rotasi Three.js & normalisasi sudut', () => {
    expect(clockwiseToRotationZ(Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 8);
    expect(normalizeAngle(TAU + 0.25)).toBeCloseTo(0.25, 8);
    expect(normalizeAngle(-TAU - 0.25)).toBeCloseTo(-0.25, 8);
  });

  it('nilai layar & sudut jam dinding berasal dari Date yang sama', () => {
    const d = localDate(9, 41, 27);
    const parts = getClockParts(d);
    const angles = getClockAngles(d);
    expect(parts.hhmm).toBe('09:41');
    const minuteFromAngle = (angles.minute / TAU) * 60;
    const hourFromAngle = ((angles.hour / TAU) * 12) % 12;
    expect(Math.floor(minuteFromAngle)).toBe(parts.minutes);
    expect(Math.floor(hourFromAngle)).toBe(parts.hours % 12);
    expect(Math.floor((angles.second / TAU) * 60)).toBe(parts.seconds);
  });
});
