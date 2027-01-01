export type PresetId = 'morning' | 'midday' | 'golden';
export type QualityId = 'auto' | 'high' | 'balanced' | 'hemat';
export type ResolvedQuality = 'high' | 'balanced' | 'hemat';

export interface LightPreset {
  id: PresetId;
  label: string;
  caption: string;
  /** Arah rambat cahaya matahari (dari matahari menuju ruangan), ternormalisasi saat dipakai. */
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  sunShadow: number;
  envFile: string;
  envIntensity: number;
  envRotation: number;
  exposure: number;
  windowLightColor: string;
  windowLightIntensity: number;
  fillIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  backdropTint: [number, number, number];
  beamColor: [number, number, number];
  beamStrength: number;
  lampBoost: number;
  pendantIntensity: number;
  deskLampIntensity: number;
  ledColor: [number, number, number];
  fogColor: string;
}

export const PRESETS: Record<PresetId, LightPreset> = {
  golden: {
    id: 'golden',
    label: 'Sore',
    caption: 'Cahaya keemasan melintang dari jendela',
    sunDir: [1.0, -0.44, 0.1],
    sunColor: '#ffcc98',
    sunIntensity: 3.15,
    sunShadow: -0.00022,
    envFile: '/assets/hdr/golden.hdr',
    envIntensity: 0.64,
    envRotation: 0.35,
    exposure: 0.9,
    windowLightColor: '#ffd7ae',
    windowLightIntensity: 1.75,
    fillIntensity: 0.26,
    ambientColor: '#fff0dd',
    ambientIntensity: 0.1,
    backdropTint: [0.68, 0.56, 0.44],
    beamColor: [1.0, 0.58, 0.28],
    beamStrength: 1.7,
    lampBoost: 0.7,
    pendantIntensity: 2.9,
    deskLampIntensity: 1.5,
    ledColor: [2.3, 1.3, 0.6],
    fogColor: '#b99f84',
  },
  morning: {
    id: 'morning',
    label: 'Pagi',
    caption: 'Cahaya lembut dengan bayangan panjang',
    sunDir: [1.0, -0.58, 0.12],
    sunColor: '#ffe8d1',
    sunIntensity: 2.75,
    sunShadow: -0.0002,
    envFile: '/assets/hdr/morning.hdr',
    envIntensity: 0.7,
    envRotation: -0.5,
    exposure: 0.9,
    windowLightColor: '#ffe9d4',
    windowLightIntensity: 1.95,
    fillIntensity: 0.3,
    ambientColor: '#fff0df',
    ambientIntensity: 0.17,
    backdropTint: [0.72, 0.68, 0.62],
    beamColor: [1.0, 0.82, 0.62],
    beamStrength: 1.0,
    lampBoost: 0.5,
    pendantIntensity: 2.2,
    deskLampIntensity: 1.1,
    ledColor: [1.9, 1.1, 0.55],
    fogColor: '#c5b7a6',
  },
  midday: {
    id: 'midday',
    label: 'Siang',
    caption: 'Cahaya netral dan ruang yang terang',
    sunDir: [1.0, -0.85, 0.06],
    sunColor: '#fff6eb',
    sunIntensity: 3.0,
    sunShadow: -0.00018,
    envFile: '/assets/hdr/midday.hdr',
    envIntensity: 0.8,
    envRotation: 0.9,
    exposure: 0.9,
    windowLightColor: '#fff8f0',
    windowLightIntensity: 2.2,
    fillIntensity: 0.34,
    ambientColor: '#fff6ec',
    ambientIntensity: 0.19,
    backdropTint: [0.75, 0.75, 0.72],
    beamColor: [1.0, 0.94, 0.84],
    beamStrength: 0.6,
    lampBoost: 0.35,
    pendantIntensity: 1.5,
    deskLampIntensity: 0.7,
    ledColor: [1.6, 0.95, 0.5],
    fogColor: '#cfc7ba',
  },
};

export const PRESET_ORDER: PresetId[] = ['morning', 'midday', 'golden'];

export interface QualitySettings {
  pixelCap: number;
  msaa: number;
  ao: boolean;
  aoScale: number;
  planar: boolean;
  planarScale: number;
  bloom: boolean;
  bloomScale: number;
  shadowSize: number;
  cascades: number;
  beamSteps: number;
  dustCount: number;
  beams: boolean;
  maxDpr: number;
  maxFps: number;
  /** Mode hemat: tanpa pipeline pasca-proses, material ringan, tekstur ringan. */
  lite: boolean;
}

export const QUALITY: Record<ResolvedQuality, QualitySettings> = {
  high: {
    pixelCap: 2,
    msaa: 4,
    ao: true,
    aoScale: 0.5,
    planar: true,
    planarScale: 0.5,
    bloom: true,
    bloomScale: 0.5,
    shadowSize: 2048,
    cascades: 3,
    beamSteps: 26,
    dustCount: 420,
    beams: true,
    maxDpr: 2,
    maxFps: 0,
    lite: false,
  },
  balanced: {
    pixelCap: 1.5,
    msaa: 2,
    ao: true,
    aoScale: 0.5,
    planar: true,
    planarScale: 0.4,
    bloom: true,
    bloomScale: 0.5,
    shadowSize: 1024,
    cascades: 3,
    beamSteps: 16,
    dustCount: 260,
    beams: true,
    maxDpr: 1.5,
    maxFps: 0,
    lite: false,
  },
  hemat: {
    pixelCap: 1,
    msaa: 0,
    ao: false,
    aoScale: 0.5,
    planar: false,
    planarScale: 0.4,
    bloom: false,
    bloomScale: 0.5,
    shadowSize: 512,
    cascades: 1,
    beamSteps: 0,
    dustCount: 0,
    beams: false,
    maxDpr: 1,
    maxFps: 30,
    lite: true,
  },
};

/** Profil yang dipakai saat sesi WebXR aktif. */
export const XR_SETTINGS = {
  shadowSize: 1024,
  beamSteps: 12,
  controllerLightRadius: 0.04,
};

export const ROOM = {
  width: 8.0,
  depth: 5.6,
  height: 3.05,
  eyeHeight: 1.64,
  spawn: { x: 2.78, z: 1.92, targetX: -0.85, targetY: 1.02, targetZ: -1.25, pitch: -0.035 },
  playerRadius: 0.28,
  desktopSpeed: 2.0,
  vrSpeed: 1.55,
  lookSensitivity: 0.0031,
  fov: 62,
  near: 0.05,
  far: 80,
  bounds: { minX: -3.68, maxX: 3.64, minZ: -2.48, maxZ: 2.48 },
  snapTurnAngle: (30 * Math.PI) / 180,
  defaultPreset: 'golden' as PresetId,
  defaultQuality: 'auto' as QualityId,
};

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
}
export interface BoxCollider {
  kind: 'box';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export type Collider = CircleCollider | BoxCollider;

/** Collider statis (meter, koordinat dunia Three: x kanan, z depan). */
export const COLLIDERS: Collider[] = [
  { kind: 'box', minX: -1.98, maxX: 0.42, minZ: -2.86, maxZ: -1.92 }, // meja + laci
  { kind: 'circle', x: -0.76, z: -1.42, r: 0.43 }, // kursi kerja
  { kind: 'circle', x: -2.38, z: 1.12, r: 0.5 }, // kursi lounge
  { kind: 'box', minX: 3.28, maxX: 4.05, minZ: -1.78, maxZ: 0.28 }, // kredenza
  { kind: 'box', minX: 1.32, maxX: 2.38, minZ: 2.28, maxZ: 2.86 }, // rak depan
  { kind: 'box', minX: -1.82, maxX: 0.72, minZ: 2.3, maxZ: 2.86 }, // bench
  { kind: 'circle', x: -3.24, z: -2.14, r: 0.38 }, // monstera
];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const ASSET_MANIFEST = {
  office: '/assets/models/sculta/office_sculta.glb',
  scanned: {
    armchair: '/assets/models/armchair.glb',
    ceilingLamp: '/assets/models/ceiling-lamp.glb',
    monstera: '/assets/models/plant-monstera.glb',
    succulent: '/assets/models/plant-succulent.glb',
    clock: '/assets/models/wall-clock.glb',
    credenza: '/assets/models/credenza.glb',
    shelves: '/assets/models/shelves.glb',
  },
  textures: {
    floor: { diff: '/assets/textures/herringbone_parquet/diff.webp', nor: '/assets/textures/herringbone_parquet/nor.webp', arm: '/assets/textures/herringbone_parquet/arm.webp' },
    wall: { diff: '/assets/textures/beige_wall_001/diff.webp', nor: '/assets/textures/beige_wall_001/nor.webp', arm: '/assets/textures/beige_wall_001/arm.webp' },
    oak: { diff: '/assets/textures/white_oak_veneer/diff.webp', nor: '/assets/textures/white_oak_veneer/nor.webp', arm: '/assets/textures/white_oak_veneer/arm.webp' },
    linen: { diff: '/assets/textures/rough_linen/diff.webp', nor: '/assets/textures/rough_linen/nor.webp', arm: '/assets/textures/rough_linen/arm.webp' },
  },
} as const;

/**
 * Varian aset ringan untuk mode "hemat" (dibuat oleh scripts/build-hemat-assets.mjs).
 * Tekstur GLB & PBR diperkecil (512/1024) agar memori GPU ponsel tidak meledak.
 */
export const HEMAT_ASSET_MANIFEST = {
  office: ASSET_MANIFEST.office,
  scanned: {
    armchair: '/assets/hemat/models/armchair.glb',
    ceilingLamp: '/assets/hemat/models/ceiling-lamp.glb',
    monstera: '/assets/hemat/models/plant-monstera.glb',
    succulent: '/assets/hemat/models/plant-succulent.glb',
    clock: '/assets/hemat/models/wall-clock.glb',
    credenza: '/assets/hemat/models/credenza.glb',
    shelves: '/assets/hemat/models/shelves.glb',
  },
  textures: {
    floor: { diff: '/assets/hemat/textures/herringbone_parquet/diff.webp', nor: '/assets/hemat/textures/herringbone_parquet/nor.webp', arm: '/assets/hemat/textures/herringbone_parquet/arm.webp' },
    wall: { diff: '/assets/hemat/textures/beige_wall_001/diff.webp', nor: '/assets/hemat/textures/beige_wall_001/nor.webp', arm: '/assets/hemat/textures/beige_wall_001/arm.webp' },
    oak: { diff: '/assets/hemat/textures/white_oak_veneer/diff.webp', nor: '/assets/hemat/textures/white_oak_veneer/nor.webp', arm: '/assets/hemat/textures/white_oak_veneer/arm.webp' },
    linen: { diff: '/assets/hemat/textures/rough_linen/diff.webp', nor: '/assets/hemat/textures/rough_linen/nor.webp', arm: '/assets/hemat/textures/rough_linen/arm.webp' },
  },
} as const;

export const QUALITY_LABELS: Record<QualityId, string> = {
  auto: 'Otomatis',
  high: 'Tinggi',
  balanced: 'Seimbang',
  hemat: 'Hemat',
};

export const PRESET_STORAGE_KEY = 'ruang-kerja:preset';
export const QUALITY_STORAGE_KEY = 'ruang-kerja:quality';
export const QUALITY_POLICY_KEY = 'ruang-kerja:quality-policy';
export const AUDIO_STORAGE_KEY = 'ruang-kerja:audio';
