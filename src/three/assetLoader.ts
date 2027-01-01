import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ASSET_MANIFEST, HEMAT_ASSET_MANIFEST, PRESETS, type PresetId } from './config';
import type { PBRTextureSet, TextureSets } from './materials';

export type ScannedKey = keyof typeof ASSET_MANIFEST.scanned;

export interface ScannedBundle {
  armchair: GLTF;
  ceilingLamp: GLTF;
  monstera: GLTF;
  succulent: GLTF;
  clock: GLTF;
  credenza: GLTF;
  shelves: GLTF;
}

export interface AssetBundle {
  office: GLTF;
  scanned: ScannedBundle;
  textures: TextureSets;
  /** Di mode hemat hanya preset awal yang dimuat; sisanya dimuat saat preset dipilih. */
  hdrs: Partial<Record<PresetId, THREE.DataTexture>>;
}

export type ProgressFn = (fraction: number, label: string) => void;

const SCANNED_LABELS: Record<ScannedKey, string> = {
  armchair: 'Memuat kursi kulit',
  ceilingLamp: 'Memuat lampu gantung',
  monstera: 'Memuat tanaman monstera',
  succulent: 'Memuat sukulen',
  clock: 'Memuat jam dinding',
  credenza: 'Memuat kredenza kayu',
  shelves: 'Memuat rak besi',
};

const SCANNED_WEIGHTS: Record<ScannedKey, number> = {
  armchair: 1.4,
  ceilingLamp: 0.5,
  monstera: 1.2,
  succulent: 0.5,
  clock: 0.3,
  credenza: 1.0,
  shelves: 0.5,
};

export interface LoadAssetsOptions {
  /** Muat varian aset ringan (tekstur lebih kecil) untuk mode hemat. */
  lite?: boolean;
  /** Preset awal yang HDR-nya perlu dimuat. Di mode hemat HDR lain dimuat on-demand. */
  initialPreset?: PresetId;
}

export async function loadAssets(onProgress: ProgressFn, options: LoadAssetsOptions = {}): Promise<AssetBundle> {
  const manifest = options.lite ? HEMAT_ASSET_MANIFEST : ASSET_MANIFEST;
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader();
  const hdrLoader = new HDRLoader();

  interface Task {
    weight: number;
    label: string;
    run: () => Promise<unknown>;
  }

  const tasks: Task[] = [];
  tasks.push({ weight: 5, label: 'Membangun arsitektur ruang', run: () => gltfLoader.loadAsync(manifest.office) });

  (Object.keys(manifest.scanned) as ScannedKey[]).forEach((key) => {
    tasks.push({
      weight: SCANNED_WEIGHTS[key],
      label: SCANNED_LABELS[key],
      run: () => gltfLoader.loadAsync(manifest.scanned[key]),
    });
  });

  const textureSetDefs: Array<{ key: keyof TextureSets; label: string }> = [
    { key: 'floor', label: 'Memuat parket herringbone' },
    { key: 'wall', label: 'Memuat plester dinding' },
    { key: 'oak', label: 'Memuat veneer oak' },
    { key: 'linen', label: 'Memuat kain linen' },
  ];
  for (const def of textureSetDefs) {
    tasks.push({
      weight: 1.1,
      label: def.label,
      run: async () => {
        const paths = manifest.textures[def.key];
        const [diff, nor, arm] = await Promise.all([
          texLoader.loadAsync(paths.diff),
          texLoader.loadAsync(paths.nor),
          texLoader.loadAsync(paths.arm),
        ]);
        return { diff, nor, arm } satisfies PBRTextureSet;
      },
    });
  }

  const hdrIds = (Object.keys(PRESETS) as PresetId[]).filter(
    (id) => !options.lite || !options.initialPreset || id === options.initialPreset,
  );
  hdrIds.forEach((id) => {
    tasks.push({
      weight: 1.2,
      label: 'Menyiapkan langit HDR',
      run: async () => {
        const tex = await hdrLoader.loadAsync(PRESETS[id].envFile);
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.LinearSRGBColorSpace;
        return tex;
      },
    });
  });

  const totalWeight = tasks.reduce((sum, t) => sum + t.weight, 0);
  let doneWeight = 0;
  onProgress(0, 'Menyiapkan ruang kerja');
  const results: unknown[] = new Array(tasks.length);
  await Promise.all(
    tasks.map(async (task, index) => {
      try {
        const result = await task.run();
        results[index] = result;
        doneWeight += task.weight;
        onProgress(Math.min(0.985, doneWeight / totalWeight), task.label);
      } catch (err) {
        console.error('[assets] gagal memuat:', task.label, err);
        throw new Error(`${task.label} gagal. Periksa koneksi lalu muat ulang.`);
      }
    }),
  );

  let idx = 0;
  const office = results[idx++] as GLTF;
  const scanned = {} as ScannedBundle;
  for (const key of Object.keys(manifest.scanned) as ScannedKey[]) {
    scanned[key] = results[idx++] as GLTF;
  }
  const textures = {} as TextureSets;
  for (const def of textureSetDefs) {
    textures[def.key] = results[idx++] as PBRTextureSet;
  }
  const hdrs: Partial<Record<PresetId, THREE.DataTexture>> = {};
  for (const id of hdrIds) {
    hdrs[id] = results[idx++] as THREE.DataTexture;
  }

  onProgress(0.99, 'Menyusun cahaya dan material');
  return { office, scanned, textures, hdrs };
}
