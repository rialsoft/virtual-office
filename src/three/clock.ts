/** Utilitas jam bersama untuk jam dinding analog dan layar komputer. */

export interface ClockAngles {
  /** Sudut jarum jam (radian, searah jarum jam dari angka 12). */
  hour: number;
  minute: number;
  second: number;
}

export interface ClockTimeParts {
  hhmm: string;
  hhmmss: string;
  hours: number;
  minutes: number;
  seconds: number;
  dateLabel: string;
  sessionWord: 'pagi' | 'siang' | 'sore' | 'malam';
}

const TAU = Math.PI * 2;
const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function pad2(value: number): string {
  return String(Math.max(0, Math.min(99, Math.floor(value)))).padStart(2, '0');
}

/** Sudut ketiga jarum berdasarkan waktu lokal perangkat, dengan detik kontinu. */
export function getClockAngles(date: Date): ClockAngles {
  const ms = date.getMilliseconds();
  const seconds = date.getSeconds() + ms / 1000;
  const minutes = date.getMinutes() + seconds / 60;
  const hours = (date.getHours() % 12) + minutes / 60;
  return {
    hour: (hours / 12) * TAU,
    minute: (minutes / 60) * TAU,
    second: (seconds / 60) * TAU,
  };
}

/** Nilai digital yang ditampilkan di layar komputer. */
export function getClockParts(date: Date): ClockTimeParts {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const hhmm = `${pad2(hours)}:${pad2(minutes)}`;
  const sessionWord: ClockTimeParts['sessionWord'] =
    hours >= 4 && hours < 11 ? 'pagi' : hours >= 11 && hours < 15 ? 'siang' : hours >= 15 && hours < 18 ? 'sore' : 'malam';
  return {
    hhmm,
    hhmmss: `${hhmm}:${pad2(seconds)}`,
    hours,
    minutes,
    seconds,
    dateLabel: `${DAYS_ID[date.getDay()]}, ${date.getDate()} ${MONTHS_ID[date.getMonth()]}`,
    sessionWord,
  };
}

/** Ubah sudut searah jarum jam menjadi rotasi Z Three.js (berlawanan jarum jam). */
export function clockwiseToRotationZ(clockwiseRad: number): number {
  return -clockwiseRad;
}

/** Normalisasi sudut ke rentang (-π, π]. */
export function normalizeAngle(rad: number): number {
  let a = rad % TAU;
  if (a > Math.PI) a -= TAU;
  if (a <= -Math.PI) a += TAU;
  return a;
}
