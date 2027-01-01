import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetBundle, ScannedKey } from './assetLoader';
import { getClockAngles, getClockParts, type ClockTimeParts } from './clock';
import type { LightPreset } from './config';
import type { MaterialLibrary } from './materials';
import { markScannedGlow } from './materials';
import {
  makeContactShadowTexture,
  makeGlowTexture,
  makeOutsideTexture,
  makeSmudgeTexture,
  makeStainTexture,
  mulberry32,
} from './procedural';
import { applyBoxUV, applyPlanarUV, normalizeObject } from './utils';
import { isLiteMode, surfaceMaterial } from './lite';

export interface WallClockController {
  setTime(now: Date): void;
  getParts(): ClockTimeParts | null;
  /** Rotasi Z (radian) yang diterapkan pada pivot tiap jarum, untuk verifikasi/pengujian. */
  getRotations(): { hour: number; minute: number; second: number };
}

export interface BuiltScene {
  reflectionHidden: THREE.Object3D[];
  wallClock: WallClockController | null;
  videoCanvasMesh: THREE.Mesh | null;
  haloGroup: THREE.Group;
  floorMesh: THREE.Mesh | null;
  glassMeshes: THREE.Mesh[];
  coveMeshes: THREE.Object3D[];
  windowLight: THREE.RectAreaLight;
  ceilingFill: THREE.RectAreaLight;
  ambient: THREE.AmbientLight;
  pendantLight: THREE.PointLight;
  deskLampLight: THREE.PointLight;
  backdropMaterial: THREE.MeshBasicMaterial;
  outsideGroundMaterial: THREE.MeshBasicMaterial;
  applyPracticalPreset(preset: LightPreset): void;
  getPendantPosition(): THREE.Vector3;
  getDeskLampPosition(): THREE.Vector3;
  setHalosVisible(visible: boolean): void;
  dispose(): void;
}

export interface BuildSceneOptions {
  scene: THREE.Scene;
  bundle: AssetBundle;
  materials: MaterialLibrary;
}

const TILE_BY_MATERIAL: Record<string, number> = {
  floor_oak: 2.05,
  wall_plaster: 1.9,
  ceiling_plaster: 2.4,
  desk_oak: 0.82,
  slat_oak: 0.62,
  shelf_oak: 0.72,
  bench_oak: 0.82,
  skirting_oak: 0.6,
  sill_oak: 0.6,
  door_oak: 0.78,
  door_casing: 0.7,
  door_groove: 0.5,
  frame_oak: 0.5,
  cabinet_oak: 0.8,
  acoustic_felt: 0.55,
  rug_linen: 0.86,
};

/**
 * Ubah model jam dinding Poly Haven menjadi jam analog hidup.
 * Tiap node jarum dipasang ke pivot sendiri di pusat dial (bukan di titik berat mesh),
 * lalu sudut istirahatnya diukur dari geometri sehingga bisa diputar sesuai waktu lokal.
 */
function createWallClock(wrapper: THREE.Object3D): WallClockController | null {
  const hourHand = wrapper.getObjectByName('wall_clock_hours_hand') ?? null;
  const minuteHand = wrapper.getObjectByName('wall_clock_minute_hand') ?? null;
  const secondHand = wrapper.getObjectByName('wall_clock_second_hand') ?? null;
  if (!hourHand || !minuteHand || !secondHand) {
    console.warn('[clock] node jarum tidak ditemukan pada wall-clock.glb; jam dibiarkan statis.');
    return null;
  }
  const frame = wrapper.getObjectByName('wall_clock') ?? wrapper;
  wrapper.updateMatrixWorld(true);
  const frameBox = new THREE.Box3().setFromObject(frame);
  const centerWorld = frameBox.getCenter(new THREE.Vector3());
  const centerLocal = wrapper.worldToLocal(centerWorld.clone());

  const root = new THREE.Group();
  root.name = 'ClockHandsRoot';
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const makePivot = (name: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    g.position.copy(centerLocal);
    root.add(g);
    return g;
  };
  const hourPivot = makePivot('ClockPivotHour');
  const minutePivot = makePivot('ClockPivotMinute');
  const secondPivot = makePivot('ClockPivotSecond');
  wrapper.updateMatrixWorld(true);
  hourPivot.attach(hourHand);
  minutePivot.attach(minuteHand);
  secondPivot.attach(secondHand);
  wrapper.updateMatrixWorld(true);

  const restAngle = (pivot: THREE.Group, hand: THREE.Object3D): number => {
    const v = new THREE.Vector3();
    let bestRadius = -1;
    let angle = 0;
    hand.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        pivot.worldToLocal(v);
        const r = Math.hypot(v.x, v.y);
        if (r > bestRadius) {
          bestRadius = r;
          angle = Math.atan2(v.x, v.y);
        }
      }
    });
    return angle;
  };

  const rest = {
    hour: restAngle(hourPivot, hourHand),
    minute: restAngle(minutePivot, minuteHand),
    second: restAngle(secondPivot, secondHand),
  };
  const rotations = { hour: 0, minute: 0, second: 0 };
  let lastParts: ClockTimeParts | null = null;

  return {
    setTime(now: Date) {
      const a = getClockAngles(now);
      rotations.hour = rest.hour - a.hour;
      rotations.minute = rest.minute - a.minute;
      rotations.second = rest.second - a.second;
      hourPivot.rotation.z = rotations.hour;
      minutePivot.rotation.z = rotations.minute;
      secondPivot.rotation.z = rotations.second;
      lastParts = getClockParts(now);
    },
    getParts() {
      return lastParts;
    },
    getRotations() {
      return { ...rotations };
    },
  };
}

export function buildScene({ scene, bundle, materials }: BuildSceneOptions): BuiltScene {
  const lite = isLiteMode();
  if (!lite) RectAreaLightUniformsLib.init();
  const anisotropy = lite ? 2 : 8;
  const reflectionHidden: THREE.Object3D[] = [];
  const glassMeshes: THREE.Mesh[] = [];
  const coveMeshes: THREE.Object3D[] = [];
  const created: THREE.Object3D[] = [];
  const glowTexture = makeGlowTexture();
  const contactTexture = makeContactShadowTexture();
  const usedScannedMaterials = new Set<THREE.Material>();
  let floorMesh: THREE.Mesh | null = null;
  let videoCanvasMesh: THREE.Mesh | null = null;

  // ============================================================
  // 1. Arsitektur Sculta
  // ============================================================
  const office = bundle.office.scene;
  office.name = 'OfficeSculta';
  scene.add(office);
  scene.updateMatrixWorld(true);

  office.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const original = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
    const matName = original?.name ?? '';
    const replacement = materials.get(matName);
    if (replacement) mesh.material = replacement;

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    if (matName === 'window_glass') {
      mesh.layers.set(4);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 6;
      glassMeshes.push(mesh);
      return;
    }
    if (matName === 'led_warm') {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.layers.enable(5);
      coveMeshes.push(mesh);
      return;
    }
    if (matName === 'monitor_screen') {
      applyPlanarUV(mesh, 'x');
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.layers.enable(5);
      return;
    }
    if (matName === 'art_video') {
      // Kanvas frame A: dipetakan ke material VideoTexture oleh engine.
      // Dinding depan dilihat menghadap +Z, jadi U dibalik agar video tidak ter-mirror.
      applyPlanarUV(mesh, 'x', true);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      videoCanvasMesh = mesh;
      return;
    }
    if (matName === 'art_canvas_b') {
      applyPlanarUV(mesh, 'x', true);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      return;
    }
    if (matName === 'floor_oak') {
      applyBoxUV(mesh, TILE_BY_MATERIAL.floor_oak, 'floor');
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      floorMesh = mesh;
      reflectionHidden.push(mesh);
      return;
    }
    if (matName === 'wall_plaster' || matName === 'ceiling_plaster') {
      applyBoxUV(mesh, TILE_BY_MATERIAL[matName], 'wall');
      mesh.castShadow = matName === 'wall_plaster';
      mesh.receiveShadow = true;
      return;
    }
    if (matName === 'rug_linen') {
      applyBoxUV(mesh, TILE_BY_MATERIAL.rug_linen, 'generic');
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      reflectionHidden.push(mesh);
      return;
    }
    const tile = TILE_BY_MATERIAL[matName];
    if (tile) applyBoxUV(mesh, tile, 'generic');
    if (matName === 'acoustic_felt') mesh.castShadow = false;
    if (matName === 'brass') mesh.castShadow = true;
  });

  // ============================================================
  // 2. Aset scan Poly Haven
  // ============================================================
  const prepScannedMaterials = (obj: THREE.Object3D): void => {
    obj.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || usedScannedMaterials.has(m)) continue;
        usedScannedMaterials.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.dithering = true;
          std.envMapIntensity = 0.95;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const) {
            const tex = std[key] as THREE.Texture | null;
            if (tex) {
              tex.anisotropy = anisotropy;
              tex.needsUpdate = true;
            }
          }
          std.needsUpdate = true;
        }
      }
    });
  };

  const spawnScanned = (
    key: ScannedKey,
    fit: Parameters<typeof normalizeObject>[1],
    x: number,
    y: number,
    z: number,
    rotY: number,
  ): THREE.Object3D => {
    const source = bundle.scanned[key].scene.clone(true);
    prepScannedMaterials(source);
    const obj = normalizeObject(source, fit);
    obj.name = `Scanned_${key}`;
    obj.rotation.y = rotY;
    obj.position.set(x, y, z);
    scene.add(obj);
    created.push(obj);
    obj.updateMatrixWorld(true);
    return obj;
  };

  // Kursi kerja (menghadap meja di -Z)
  spawnScanned('armchair', { height: 0.98 }, -0.76, 0, -1.42, Math.PI + 0.16);
  // Kursi lounge di atas rug, menghadap ke tengah ruangan
  spawnScanned('armchair', { height: 0.96 }, -2.36, 0.014, 1.08, 2.05);

  // Lampu gantung
  const pendant = spawnScanned('ceilingLamp', { height: 0.86, anchor: 'top' }, 0.62, 3.04, -0.95, 0);

  // Tanaman
  spawnScanned('monstera', { height: 1.02 }, -3.22, 0, -2.12, 0.65);
  spawnScanned('succulent', { height: 0.24 }, -1.72, 1.8625, -2.63, -0.5);

  // Jam dinding di dinding belakang — jarum mengikuti waktu lokal
  const clockWrapper = spawnScanned('clock', { height: 0.34 }, 1.42, 1.97, -2.766, 0);
  const wallClock = createWallClock(clockWrapper);
  if (wallClock) wallClock.setTime(new Date());
  // Kredenza di dinding slat (menghadap -X)
  const credenza = spawnScanned('credenza', { width: 1.82 }, 0, 0, 0, -Math.PI / 2);
  {
    const box = new THREE.Box3().setFromObject(credenza);
    const center = box.getCenter(new THREE.Vector3());
    const halfX = (box.max.x - box.min.x) / 2;
    credenza.position.x += 3.925 - halfX - center.x;
    credenza.position.z += -0.75 - center.z;
    credenza.position.y += -box.min.y;
    credenza.updateMatrixWorld(true);
  }
  // Rak besi di dinding depan
  const shelves = spawnScanned('shelves', { height: 1.94 }, 0, 0, 0, Math.PI);
  {
    const box = new THREE.Box3().setFromObject(shelves);
    const center = box.getCenter(new THREE.Vector3());
    const halfZ = (box.max.z - box.min.z) / 2;
    shelves.position.x += 1.85 - center.x;
    shelves.position.z += 2.795 - halfZ - center.z;
    shelves.position.y += -box.min.y;
    shelves.updateMatrixWorld(true);
  }

  // ============================================================
  // 3. Lampu & material glow dari aset scan
  // ============================================================
  const lampGlowMaterials: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = [];
  const findMaterialBounds = (root: THREE.Object3D, predicate: (name: string) => boolean): { center: THREE.Vector3; size: THREE.Vector3 } | null => {
    const box = new THREE.Box3();
    let found = false;
    root.updateMatrixWorld(true);
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.some((m) => predicate((m?.name ?? '').toLowerCase()))) {
        const b = new THREE.Box3().setFromObject(mesh);
        box.union(b);
        found = true;
      }
    });
    if (!found) return null;
    return { center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) };
  };

  // Pendant: 'modern_ceiling_globe' adalah bohlam kecil di dalam globe;
  // 'modern_ceiling_lamp_01_glass' adalah globe kaca + kabel + kanopi.
  const pendantBulb = findMaterialBounds(pendant, (n) => n.includes('globe'));
  const pendantGlassBounds = findMaterialBounds(pendant, (n) => n.includes('glass'));
  const pendantBox = new THREE.Box3().setFromObject(pendant);
  const pendantCenter = pendantBulb
    ? pendantBulb.center.clone()
    : new THREE.Vector3(
        pendantGlassBounds ? pendantGlassBounds.center.x : (pendantBox.min.x + pendantBox.max.x) / 2,
        pendantGlassBounds ? pendantGlassBounds.center.y - 0.25 : pendantBox.min.y + 0.18,
        pendantGlassBounds ? pendantGlassBounds.center.z : (pendantBox.min.z + pendantBox.max.z) / 2,
      );
  const pendantRadius = pendantBulb ? Math.max(0.032, Math.min(0.055, Math.max(pendantBulb.size.x, pendantBulb.size.z) * 0.55)) : 0.036;
  const pendantHaloScale = pendantGlassBounds ? Math.max(0.5, Math.min(0.85, Math.max(pendantGlassBounds.size.x, pendantGlassBounds.size.z) * 1.65)) : 0.66;
  pendant.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let onlyLampParts = true;
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      const n = (std.name ?? '').toLowerCase();
      if (!std.isMeshStandardMaterial) {
        onlyLampParts = false;
        continue;
      }
      if (n.includes('globe')) {
        // Bohlam di dalam globe: sumber cahaya sebenarnya.
        markScannedGlow(std, 1.25, 0xffd0a0);
        std.color.set(0xffe0b8);
        std.roughness = 0.25;
        std.emissiveIntensity = 1.25;
        lampGlowMaterials.push({ mat: std, base: 1.25 });
      } else if (n.includes('glass')) {
        // Globe kaca: tembus pandang, menyala lembut dari bohlam di dalamnya.
        markScannedGlow(std, 0.3, 0xffa860);
        std.color.set(0xffb673);
        std.emissive.set(0xffa65e);
        std.transparent = true;
        std.opacity = 0.52;
        std.depthWrite = false;
        std.roughness = 0.2;
        std.envMapIntensity = 0.9;
        if ('transmission' in std) (std as THREE.MeshPhysicalMaterial).transmission = 0;
        std.needsUpdate = true;
        lampGlowMaterials.push({ mat: std, base: 0.3 });
      } else {
        onlyLampParts = false;
      }
    }
    if (onlyLampParts) mesh.castShadow = false;
  });

  // ---------- Lampu meja kustom: base berbobot, lengan besi, shade keramik, bohlam di dalam ----------
  const lampGroup = new THREE.Group();
  lampGroup.name = 'DeskLamp';
  lampGroup.position.set(-1.64, 0.77, -2.36);
  scene.add(lampGroup);
  created.push(lampGroup);

  const lampSteel = materials.get('steel_graphite') as THREE.Material;
  const lampBrass = materials.get('brass') as THREE.Material;
  const shadeOuterMat = surfaceMaterial({
    name: 'LampShade_terracotta',
    color: 0xa65434,
    roughness: 0.46,
    metalness: 0.06,
    clearcoat: 0.28,
    clearcoatRoughness: 0.35,
    envMapIntensity: 0.9,
    dithering: true,
  });
  const shadeInnerMat = new THREE.MeshStandardMaterial({
    name: 'LampShade_inner',
    color: 0xffe2bc,
    emissive: new THREE.Color(0xffb25e),
    emissiveIntensity: 0.95,
    roughness: 0.55,
    metalness: 0.0,
    side: THREE.BackSide,
    envMapIntensity: 0.35,
    dithering: true,
  });
  const lampBulbMat = new THREE.MeshBasicMaterial({ name: 'LampBulb', color: new THREE.Color(2.8, 1.55, 0.68), toneMapped: true });
  const lampBulbBaseColor = lampBulbMat.color.clone();
  const addLampMesh = (mesh: THREE.Mesh, parent: THREE.Object3D = lampGroup): THREE.Mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Base berbobot + cincin kuningan + collar
  const lampBaseMesh = addLampMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.098, 0.024, 48), lampSteel));
  lampBaseMesh.name = 'DeskLampBase';
  lampBaseMesh.position.y = 0.012;
  const lampBaseRingGeo = new THREE.TorusGeometry(0.07, 0.0038, 10, 48);
  lampBaseRingGeo.rotateX(Math.PI / 2);
  const lampBaseRing = addLampMesh(new THREE.Mesh(lampBaseRingGeo, lampBrass));
  lampBaseRing.position.y = 0.0245;
  const lampCollar = addLampMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.034, 0.036, 28), lampBrass));
  lampCollar.position.y = 0.042;

  // Titik-titik sambungan lengan (koordinat lokal terhadap base)
  const J0 = new THREE.Vector3(0, 0.062, 0);
  const J1 = new THREE.Vector3(0.028, 0.44, 0.105);
  const J2 = new THREE.Vector3(0.455, 0.615, 0.165);
  const J3 = new THREE.Vector3(0.545, 0.59, 0.215);
  const H = new THREE.Vector3(0.585, 0.555, 0.235);
  const lampTargetLocal = new THREE.Vector3(0.78, 0.0, 0.35);

  const lampUp = new THREE.Vector3(0, 1, 0);
  const addLampRod = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): void => {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(r1, r0, len, 16, 1, false);
    geo.translate(0, len / 2, 0);
    const mesh = addLampMesh(new THREE.Mesh(geo, lampSteel));
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(lampUp, dir.clone().normalize());
  };
  addLampRod(J0, J1, 0.012, 0.0105);
  addLampRod(J1, J2, 0.0105, 0.0095);
  addLampRod(J2, J3, 0.0095, 0.008);
  addLampRod(J3, H, 0.008, 0.008);

  const lampJointGeo = new THREE.SphereGeometry(0.021, 20, 14);
  for (const joint of [J1, J2, J3]) {
    const mesh = addLampMesh(new THREE.Mesh(lampJointGeo, lampBrass));
    mesh.position.copy(joint);
  }
  const lampJoint0Geo = new THREE.SphereGeometry(0.026, 24, 16);
  const lampJoint0 = addLampMesh(new THREE.Mesh(lampJoint0Geo, lampBrass));
  lampJoint0.position.copy(J0);
  const lampJointHGeo = new THREE.SphereGeometry(0.025, 24, 16);
  const lampJointH = addLampMesh(new THREE.Mesh(lampJointHGeo, lampBrass));
  lampJointH.position.copy(H);

  // Shade keramik: kerucut berongga dengan reflektor dalam + bohlam di dalamnya
  const shadeGroup = new THREE.Group();
  shadeGroup.name = 'DeskLampShade';
  shadeGroup.position.copy(H);
  const shadeAxis = lampTargetLocal.clone().sub(H).normalize();
  shadeGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), shadeAxis);
  lampGroup.add(shadeGroup);

  const shadeHeight = 0.15;
  const shadeOuterGeo = new THREE.CylinderGeometry(0.034, 0.108, shadeHeight, 44, 1, true);
  const shadeOuter = addLampMesh(new THREE.Mesh(shadeOuterGeo, shadeOuterMat), shadeGroup);
  shadeOuter.name = 'DeskLampShadeOuter';
  const shadeInnerGeo = new THREE.CylinderGeometry(0.031, 0.103, shadeHeight - 0.007, 44, 1, true);
  const shadeInner = addLampMesh(new THREE.Mesh(shadeInnerGeo, shadeInnerMat), shadeGroup);
  shadeInner.name = 'DeskLampShadeInner';
  shadeInner.castShadow = false;
  shadeInner.receiveShadow = false;
  shadeInner.layers.enable(5);
  const shadeRimGeo = new THREE.TorusGeometry(0.106, 0.0032, 8, 48);
  shadeRimGeo.rotateX(Math.PI / 2);
  const shadeRim = addLampMesh(new THREE.Mesh(shadeRimGeo, shadeOuterMat), shadeGroup);
  shadeRim.position.y = -shadeHeight / 2;
  const shadeCap = addLampMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.026, 28), lampBrass), shadeGroup);
  shadeCap.position.y = shadeHeight / 2 + 0.006;
  // soket kecil dari atas shade menuju bohlam
  const bulbSocket = addLampMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.05, 20), lampSteel), shadeGroup);
  bulbSocket.position.y = 0.012;
  bulbSocket.castShadow = false;
  // Bohlam: benar-benar di dalam rongga shade
  const deskBulbRadius = 0.032;
  const lampBulb = addLampMesh(new THREE.Mesh(new THREE.SphereGeometry(deskBulbRadius, 22, 16), lampBulbMat), shadeGroup);
  lampBulb.name = 'DeskLampBulb';
  lampBulb.position.set(0, -0.036, 0);
  lampBulb.castShadow = false;
  lampBulb.receiveShadow = false;
  lampBulb.layers.enable(5);
  lampGlowMaterials.push({ mat: shadeInnerMat, base: 0.95 });

  lampGroup.updateMatrixWorld(true);
  const deskLampCenter = lampBulb.getWorldPosition(new THREE.Vector3());
  const deskLampTarget = lampGroup.localToWorld(lampTargetLocal.clone());

  // Glow proxy (layer 5, untuk selective bloom di desktop)
  const glowWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.9, 0.4), toneMapped: true });
  const glowScreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.1, 0.08), toneMapped: true });
  const glowProxies: THREE.Mesh[] = [];
  {
    const sphere = new THREE.SphereGeometry(1, 18, 12);
    const pendantProxy = new THREE.Mesh(sphere, glowWarm);
    pendantProxy.position.copy(pendantCenter);
    pendantProxy.scale.setScalar(pendantRadius);
    pendantProxy.layers.set(5);
    pendantProxy.renderOrder = 3;
    scene.add(pendantProxy);
    glowProxies.push(pendantProxy);

    const screenProxy = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.29), glowScreen);
    screenProxy.position.set(-0.85, 1.025, -2.648);
    screenProxy.layers.set(5);
    scene.add(screenProxy);
    glowProxies.push(screenProxy);
  }

  // ============================================================
  // 4. Lampu praktis (RectArea, Point, Ambient)
  // ============================================================
  const windowLight = new THREE.RectAreaLight(0xffd7ae, 3.1, 3.0, 2.25);
  windowLight.position.set(-3.9, 1.55, -0.7);
  windowLight.lookAt(0, 1.35, -0.7);
  const ceilingFill = new THREE.RectAreaLight(0xffe6c9, 1.4, 4.6, 3.2);
  ceilingFill.position.set(0.2, 2.86, 0.1);
  ceilingFill.lookAt(0.2, 0, 0.1);
  // RectAreaLight (LTC) sangat mahal di GPU mobile; mode hemat mengandalkan IBL + lampu titik.
  if (!lite) {
    scene.add(windowLight);
    scene.add(ceilingFill);
  }

  const ambient = new THREE.AmbientLight(0xfff0dd, 0.2);
  scene.add(ambient);

  const hemisphere = new THREE.HemisphereLight(0xfff4e6, 0x7a6450, 0.9);
  scene.add(hemisphere);

  const pendantLight = new THREE.PointLight(0xffd2a0, 3.8, 7.5, 2);
  pendantLight.position.copy(pendantCenter);
  scene.add(pendantLight);

  const deskLampLight = new THREE.PointLight(0xffd0a0, 1.9, 3.6, 2);
  deskLampLight.position.copy(deskLampCenter);
  scene.add(deskLampLight);

  // Sorot terarah dari bukaan shade ke permukaan meja (searah hadap lampu).
  const deskLampSpot = new THREE.SpotLight(0xffd0a0, 8, 4.2, 0.72, 0.65, 2);
  deskLampSpot.name = 'DeskLampSpot';
  deskLampSpot.position.copy(deskLampCenter);
  deskLampSpot.target.position.copy(deskLampTarget);
  scene.add(deskLampSpot);
  scene.add(deskLampSpot.target);

  // ============================================================
  // 5. Latar luar jendela
  // ============================================================
  const outsideTex = makeOutsideTexture();
  outsideTex.anisotropy = anisotropy;
  const backdropMaterial = new THREE.MeshBasicMaterial({
    map: outsideTex,
    color: new THREE.Color().setRGB(0.98, 0.8, 0.62),
    fog: false,
    toneMapped: true,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(24, 14.5), backdropMaterial);
  backdrop.position.set(-17.5, 4.6, -0.3);
  backdrop.rotation.y = Math.PI / 2;
  backdrop.layers.set(4);
  backdrop.renderOrder = -2;
  scene.add(backdrop);
  created.push(backdrop);

  const outsideGroundMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.32, 0.27, 0.21), toneMapped: true });
  const outsideGround = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 26), outsideGroundMaterial);
  outsideGround.rotation.x = -Math.PI / 2;
  outsideGround.position.set(-10.7, -0.07, 0);
  outsideGround.layers.set(4);
  scene.add(outsideGround);
  created.push(outsideGround);

  // ============================================================
  // 6. Decal: contact shadow, keausan, noda kaca (layer 4)
  // ============================================================
  const decalLayer = 4;
  const addContactShadow = (x: number, z: number, w: number, d: number, opacity: number, y = 0.0045): void => {
    const mat = new THREE.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      opacity,
      color: 0x000000,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: true,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.layers.set(decalLayer);
    mesh.renderOrder = 1;
    scene.add(mesh);
    created.push(mesh);
  };

  addContactShadow(-0.8, -2.27, 2.5, 1.05, 0.55); // meja
  addContactShadow(-0.76, -1.4, 1.05, 1.02, 0.42); // kursi kerja
  addContactShadow(-2.36, 1.08, 1.15, 1.15, 0.42, 0.0165); // kursi lounge (di atas rug)
  addContactShadow(3.56, -0.75, 0.95, 2.0, 0.46); // kredenza
  addContactShadow(1.85, 2.55, 1.08, 0.68, 0.36); // rak
  addContactShadow(-0.55, 2.55, 2.48, 0.62, 0.32); // bench
  addContactShadow(-3.2, -2.1, 0.95, 0.95, 0.46); // monstera
  addContactShadow(-1.64, -2.36, 0.34, 0.34, 0.3, 0.7708); // base lampu meja
  addContactShadow(-0.85, -2.6, 0.44, 0.38, 0.3, 0.7708); // kaki monitor
  addContactShadow(-0.75, -2.1, 0.47, 0.2, 0.28, 0.7708); // keyboard
  addContactShadow(-0.44, -2.1, 0.14, 0.18, 0.26, 0.7708); // mouse

  const addFloorDecal = (x: number, z: number, w: number, d: number, opacity: number, seed: number, rot = 0): void => {
    const mat = new THREE.MeshBasicMaterial({
      map: makeStainTexture(seed, 'wear'),
      transparent: true,
      opacity,
      color: 0xffffff,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rot;
    mesh.position.set(x, 0.0038, z);
    mesh.layers.set(decalLayer);
    mesh.renderOrder = 1;
    scene.add(mesh);
    created.push(mesh);
  };
  addFloorDecal(-0.72, -1.28, 2.3, 1.75, 0.82, 41, 0.25); // jalur kursi kerja
  addFloorDecal(2.95, 1.62, 1.15, 1.05, 0.5, 77, -0.4); // dekat pintu
  addFloorDecal(-2.3, 0.55, 1.45, 0.95, 0.36, 113, 1.1); // area lounge

  // Noda jari di kaca (dekat pegangan)
  const smudge = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.78),
    new THREE.MeshBasicMaterial({
      map: makeSmudgeTexture(7),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      color: 0xffffff,
      side: THREE.DoubleSide,
    }),
  );
  smudge.position.set(-4.045, 1.32, -0.52);
  smudge.rotation.y = Math.PI / 2;
  smudge.layers.set(decalLayer);
  smudge.renderOrder = 7;
  scene.add(smudge);
  created.push(smudge);

  // Goresan halus di dinding dekat meja (decal tipis)
  const wallScuff = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 0.5),
    new THREE.MeshBasicMaterial({
      map: makeStainTexture(153, 'scuff'),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  wallScuff.position.set(-2.15, 0.52, -2.792);
  wallScuff.layers.set(decalLayer);
  wallScuff.renderOrder = 1;
  scene.add(wallScuff);
  created.push(wallScuff);

  // ============================================================
  // 6b. Dekorasi buatan: keramik, buku, ranting kering & contact shadow
  // ============================================================
  {
    const ceramicMats = [
      surfaceMaterial({ name: 'Ceramic_cream', color: 0xd9c8b0, roughness: 0.5, clearcoat: 0.36, clearcoatRoughness: 0.32, envMapIntensity: 0.85 }),
      surfaceMaterial({ name: 'Ceramic_terracotta', color: 0xa85f3f, roughness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.42, envMapIntensity: 0.75 }),
      surfaceMaterial({ name: 'Ceramic_charcoal', color: 0x38332e, roughness: 0.46, clearcoat: 0.42, clearcoatRoughness: 0.28, envMapIntensity: 0.95 }),
      surfaceMaterial({ name: 'Ceramic_ochre', color: 0xbf8b56, roughness: 0.54, clearcoat: 0.24, envMapIntensity: 0.8 }),
    ];
    const bookMats = [0x7c4c35, 0xcdbb9f, 0x3b4640, 0x9b7757, 0x5c4638, 0xdcd0bb].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.45 }),
    );
    const pagesMat = new THREE.MeshStandardMaterial({ name: 'Book_pages', color: 0xe8decc, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35 });
    const stemMat = new THREE.MeshStandardMaterial({ name: 'Dried_stems', color: 0x876847, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.35 });
    const plumeMat = surfaceMaterial({
      name: 'Dried_plumes',
      color: 0xd9c3a4,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xf6ead8),
      envMapIntensity: 0.5,
    });
    [ceramicMats, bookMats, [pagesMat, stemMat, plumeMat]].flat().forEach((m) => (m.dithering = true));

    // Bayangan kontak untuk dekorasi di atas rak/kredenza/bench
    const surfaceContactMats = new Map<number, THREE.MeshBasicMaterial>();
    const addSurfaceContact = (x: number, y: number, z: number, w: number, d: number, opacity = 0.32, rot = 0): void => {
      const key = Math.round(opacity * 100);
      let mat = surfaceContactMats.get(key);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          map: contactTexture,
          transparent: true,
          opacity,
          color: 0x000000,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          toneMapped: true,
        });
        surfaceContactMats.set(key, mat);
      }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = rot;
      mesh.position.set(x, y + 0.0009, z);
      mesh.layers.set(decalLayer);
      mesh.renderOrder = 2;
      scene.add(mesh);
      created.push(mesh);
    };

    const addVase = (x: number, y: number, z: number, scale: number, matIndex: number, tall: boolean, rot = 0): void => {
      // Profil luar + bibir & dinding dalam supaya rongga vas terlihat benar dari atas.
      const profile: number[][] = tall
        ? [
            [0.0, 0.0],
            [0.052, 0.0],
            [0.072, 0.014],
            [0.09, 0.08],
            [0.08, 0.16],
            [0.06, 0.225],
            [0.038, 0.27],
            [0.034, 0.29],
            [0.04, 0.31],
            [0.043, 0.33],
            [0.043, 0.338],
            [0.039, 0.34],
            [0.036, 0.334],
            [0.033, 0.31],
            [0.03, 0.284],
            [0.045, 0.244],
            [0.066, 0.176],
            [0.077, 0.092],
            [0.05, 0.032],
            [0.0, 0.028],
          ]
        : [
            [0.0, 0.0],
            [0.055, 0.0],
            [0.085, 0.024],
            [0.108, 0.078],
            [0.108, 0.115],
            [0.104, 0.138],
            [0.102, 0.15],
            [0.096, 0.152],
            [0.093, 0.146],
            [0.095, 0.122],
            [0.095, 0.086],
            [0.075, 0.04],
            [0.04, 0.024],
            [0.0, 0.022],
          ];
      const points = profile.map(([r, h]) => new THREE.Vector2(r * scale, h * scale));
      const geo = new THREE.LatheGeometry(points, 36);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, ceramicMats[matIndex % ceramicMats.length]);
      mesh.position.set(x, y, z);
      mesh.rotation.y = rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      created.push(mesh);
      const footprint = (tall ? 0.25 : 0.29) * scale;
      addSurfaceContact(x, y, z, footprint, footprint, 0.3, rot);
    };

    const addBookStack = (x: number, y: number, z: number, count: number, width: number, depth: number, rot: number, startMat: number): void => {
      let h = y;
      const rnd = mulberry32(count * 97 + Math.round(x * 1000));
      addSurfaceContact(x, y, z, width * 1.35, depth * 1.4, 0.3, rot);
      for (let i = 0; i < count; i++) {
        const thickness = 0.02 + rnd() * 0.014;
        const w = width * (1 - i * 0.045 + (rnd() - 0.5) * 0.03);
        const d = depth * (1 - i * 0.03 + (rnd() - 0.5) * 0.025);
        const cover = 0.0038;
        const pagesGeo = new THREE.BoxGeometry(Math.max(0.05, w - 0.009), Math.max(0.01, thickness - cover * 1.85), Math.max(0.05, d - 0.009));
        const pages = new THREE.Mesh(pagesGeo, pagesMat);

        const topGeo = new THREE.BoxGeometry(w, cover, d);
        topGeo.translate(0, thickness / 2 - cover / 2, 0);
        const bottomGeo = new THREE.BoxGeometry(w, cover, d);
        bottomGeo.translate(0, -thickness / 2 + cover / 2, 0);
        const spineGeo = new THREE.BoxGeometry(0.0045, thickness, d);
        spineGeo.translate(-w / 2 + 0.004, 0, 0);
        const merged = mergeGeometries([topGeo, bottomGeo, spineGeo], false);
        topGeo.dispose();
        bottomGeo.dispose();
        spineGeo.dispose();
        const covers = new THREE.Mesh(merged ?? new THREE.BoxGeometry(w, thickness, d), bookMats[(startMat + i) % bookMats.length]);

        const group = new THREE.Group();
        group.position.set(x + (rnd() - 0.5) * 0.018, h + thickness / 2, z + (rnd() - 0.5) * 0.014);
        group.rotation.y = rot + (rnd() - 0.5) * 0.22;
        pages.castShadow = true;
        pages.receiveShadow = true;
        covers.castShadow = true;
        covers.receiveShadow = true;
        group.add(pages, covers);
        scene.add(group);
        created.push(group);
        h += thickness;
      }
    };

    const up = new THREE.Vector3(0, 1, 0);
    const addStemSegment = (geos: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): void => {
      const dir = b.clone().sub(a);
      const len = dir.length();
      if (len < 1e-4) return;
      const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, true);
      g.translate(0, len / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      g.applyQuaternion(q);
      g.translate(a.x, a.y, a.z);
      geos.push(g);
    };

    /** Rangkaian tangkai rumput kering (bunny tails) untuk vas bunga. */
    const addDriedStems = (
      x: number,
      y: number,
      z: number,
      scale: number,
      count: number,
      spread: number,
      height: number,
      seed: number,
      biasX = 0,
      biasZ = 0,
    ): void => {
      const rnd = mulberry32(seed);
      const stemGeos: THREE.BufferGeometry[] = [];
      const headGeos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 1.1;
        const lean = spread * (0.45 + rnd() * 0.65);
        const ox = Math.cos(angle) * lean + biasX;
        const oz = Math.sin(angle) * lean + biasZ;
        const hTot = height * (0.82 + rnd() * 0.3);
        const p0 = new THREE.Vector3(
          x + Math.cos(angle) * 0.017 * scale,
          y,
          z + Math.sin(angle) * 0.017 * scale,
        );
        const p1 = new THREE.Vector3(
          p0.x + ox * hTot * 0.28 + (rnd() - 0.5) * 0.035,
          p0.y + hTot * 0.56,
          p0.z + oz * hTot * 0.28 + (rnd() - 0.5) * 0.035,
        );
        const p2 = new THREE.Vector3(
          p1.x + ox * hTot * 0.58 + (rnd() - 0.5) * 0.04,
          p1.y + hTot * 0.44,
          p1.z + oz * hTot * 0.58 + (rnd() - 0.5) * 0.04,
        );
        const rBase = 0.0042 * scale;
        addStemSegment(stemGeos, p0, p1, rBase, rBase * 0.78);
        addStemSegment(stemGeos, p1, p2, rBase * 0.78, rBase * 0.55);

        const headDir = p2.clone().sub(p1).normalize();
        const rx = 0.0135 * scale * (0.85 + rnd() * 0.35);
        const ry = 0.032 * scale * (0.85 + rnd() * 0.35);
        const g = new THREE.SphereGeometry(1, 8, 6);
        g.scale(rx, ry, rx);
        const q = new THREE.Quaternion().setFromUnitVectors(up, headDir);
        g.applyQuaternion(q);
        g.translate(p2.x + headDir.x * ry * 0.55, p2.y + headDir.y * ry * 0.55, p2.z + headDir.z * ry * 0.55);
        headGeos.push(g);
      }
      const stems = mergeGeometries(stemGeos, false);
      const heads = mergeGeometries(headGeos, false);
      stemGeos.forEach((g) => g.dispose());
      headGeos.forEach((g) => g.dispose());
      if (stems) {
        const m = new THREE.Mesh(stems, stemMat);
        m.castShadow = true;
        m.receiveShadow = true;
        scene.add(m);
        created.push(m);
      }
      if (heads) {
        const m = new THREE.Mesh(heads, plumeMat);
        m.castShadow = true;
        m.receiveShadow = true;
        scene.add(m);
        created.push(m);
      }
    };

    // ---------- Aksesoris meja kustom: semuanya menempel di permukaan meja ----------
    const deskSurfaceY = 0.77;
    const toolBodyMats = [0xb88a57, 0xa8573b, 0x6d7f6c, 0xd7c6a9, 0x36312c].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.5 }),
    );
    const woodTipMat = new THREE.MeshStandardMaterial({ color: 0xd9b98d, roughness: 0.78, envMapIntensity: 0.4 });
    const graphiteMat = new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.55, envMapIntensity: 0.4 });
    const eraserMat = new THREE.MeshStandardMaterial({ color: 0xd98a84, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.35 });
    const notebookCoverMat = new THREE.MeshStandardMaterial({ color: 0x4d5a4f, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.4 });
    const notebookBandMat = new THREE.MeshStandardMaterial({ color: 0x2d2823, roughness: 0.7, metalness: 0.0, envMapIntensity: 0.35 });
    [...toolBodyMats, woodTipMat, graphiteMat, eraserMat, notebookCoverMat, notebookBandMat].forEach((m) => (m.dithering = true));
    const brassToolMat = materials.get('brass') as THREE.Material;

    /** Alat tulis (pensil / pulpen) dengan ujung bawah di `base` dan sumbu mengarah ke `dir`. */
    const addTool = (base: THREE.Vector3, dir: THREE.Vector3, length: number, bodyMat: THREE.Material, kind: 'pencil' | 'pen' | 'brass-pen'): THREE.Group => {
      const group = new THREE.Group();
      const radius = kind === 'pencil' ? 0.0038 : 0.0042;
      const bodyLen = kind === 'pencil' ? length - 0.02 : length - 0.008;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, bodyLen, 12), bodyMat);
      body.position.y = bodyLen / 2;
      group.add(body);
      if (kind === 'pencil') {
        // ujung kayu runcing + grafit
        const wood = new THREE.Mesh(new THREE.ConeGeometry(radius, 0.016, 12), woodTipMat);
        wood.position.y = bodyLen + 0.008;
        const lead = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.34, 0.006, 10), graphiteMat);
        lead.position.y = bodyLen + 0.017;
        group.add(wood, lead);
        // ferrule + penghapus kecil di ujung belakang
        const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 0.008, 12), brassToolMat);
        ferrule.position.y = 0.004;
        const eraserCap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.98, 0.004, 12), eraserMat);
        eraserCap.position.y = -0.002;
        group.add(ferrule, eraserCap);
      } else {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(radius, kind === 'brass-pen' ? 0.012 : 0.01, 12), kind === 'brass-pen' ? graphiteMat : bodyMat);
        tip.position.y = bodyLen + (kind === 'brass-pen' ? 0.006 : 0.005);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.2, radius * 1.2, 0.006, 12), brassToolMat);
        ring.position.y = 0.018;
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.0028, 0.034, 0.0022), brassToolMat);
        clip.position.set(radius + 0.0014, bodyLen * 0.76, 0);
        group.add(tip, ring, clip);
      }
      group.position.copy(base);
      group.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      scene.add(group);
      created.push(group);
      return group;
    };

    // 1) Notebook A5 bersampul hijau sage + pulpen kuningan di atasnya (kiri-depan meja)
    {
      const nbW = 0.205;
      const nbD = 0.145;
      const nbT = 0.016;
      const nbX = -1.255;
      const nbZ = -2.095;
      const nbGroup = new THREE.Group();
      nbGroup.name = 'Notebook';
      const cTop = new THREE.BoxGeometry(nbW, 0.0032, nbD);
      cTop.translate(0, nbT - 0.0016, 0);
      const cBot = new THREE.BoxGeometry(nbW, 0.0032, nbD);
      cBot.translate(0, 0.0016, 0);
      const cSpine = new THREE.BoxGeometry(0.0045, nbT, nbD);
      cSpine.translate(-nbW / 2 + 0.00225, nbT / 2, 0);
      const coverGeo = mergeGeometries([cTop, cBot, cSpine], false);
      cTop.dispose();
      cBot.dispose();
      cSpine.dispose();
      const nbCover = new THREE.Mesh(coverGeo ?? new THREE.BoxGeometry(nbW, nbT, nbD), notebookCoverMat);
      const nbPages = new THREE.Mesh(new THREE.BoxGeometry(nbW - 0.008, nbT - 0.0064, nbD - 0.008), pagesMat);
      nbPages.position.y = nbT / 2;
      const nbBand = new THREE.Mesh(new THREE.BoxGeometry(0.0075, nbT + 0.0014, nbD + 0.001), notebookBandMat);
      nbBand.position.set(nbW * 0.27, nbT / 2, 0);
      nbGroup.add(nbCover, nbPages, nbBand);
      nbGroup.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      nbGroup.position.set(nbX, deskSurfaceY, nbZ);
      nbGroup.rotation.y = 0.2;
      scene.add(nbGroup);
      created.push(nbGroup);
      addSurfaceContact(nbX, deskSurfaceY, nbZ, 0.27, 0.21, 0.34, 0.2);
      // Pulpen kuningan berbaring tepat di permukaan sampul (tidak melayang)
      const penBase = new THREE.Vector3(nbX - 0.086, deskSurfaceY + nbT + 0.0046, nbZ - 0.022);
      const penDir = new THREE.Vector3(Math.cos(0.24), 0, -Math.sin(0.24));
      addTool(penBase, penDir, 0.128, brassToolMat, 'brass-pen');
    }

    // 2) Gelas pensil keramik + 4 pensil & 1 pulpen yang benar-benar masuk ke dalam gelas
    {
      const cupX = -1.06;
      const cupZ = -2.115;
      const cupProfile = [
        [0.0, 0.0],
        [0.037, 0.0],
        [0.04, 0.004],
        [0.04, 0.09],
        [0.038, 0.096],
        [0.0345, 0.096],
        [0.033, 0.09],
        [0.033, 0.01],
        [0.0, 0.009],
      ];
      const cupGeo = new THREE.LatheGeometry(
        cupProfile.map(([r, h]) => new THREE.Vector2(r, h)),
        36,
      );
      cupGeo.computeVertexNormals();
      const cup = new THREE.Mesh(cupGeo, ceramicMats[2]);
      cup.name = 'PenCup';
      cup.position.set(cupX, deskSurfaceY, cupZ);
      cup.castShadow = true;
      cup.receiveShadow = true;
      scene.add(cup);
      created.push(cup);
      addSurfaceContact(cupX, deskSurfaceY, cupZ, 0.14, 0.14, 0.32);
      const cupBaseY = deskSurfaceY + 0.013;
      const toolSpecs: Array<{ dx: number; dz: number; az: number; tilt: number; len: number; mat: number; kind: 'pencil' | 'pen' }> = [
        { dx: -0.011, dz: 0.006, az: 0.7, tilt: 0.23, len: 0.175, mat: 0, kind: 'pencil' },
        { dx: 0.011, dz: 0.007, az: 2.2, tilt: 0.2, len: 0.185, mat: 4, kind: 'pencil' },
        { dx: 0.006, dz: -0.012, az: 4.6, tilt: 0.26, len: 0.17, mat: 2, kind: 'pencil' },
        { dx: -0.009, dz: -0.008, az: 5.7, tilt: 0.21, len: 0.18, mat: 1, kind: 'pencil' },
        { dx: 0.002, dz: 0.0, az: 3.3, tilt: 0.14, len: 0.165, mat: 4, kind: 'pen' },
      ];
      for (const t of toolSpecs) {
        const dir = new THREE.Vector3(
          Math.sin(t.tilt) * Math.cos(t.az),
          Math.cos(t.tilt),
          Math.sin(t.tilt) * Math.sin(t.az),
        ).normalize();
        addTool(new THREE.Vector3(cupX + t.dx, cupBaseY, cupZ + t.dz), dir, t.len, t.kind === 'pen' ? brassToolMat : toolBodyMats[t.mat], t.kind);
      }
    }

    // 3) Mangkuk keramik kecil + penghapus pink di dalamnya (kanan-depan meja)
    {
      const trayX = 0.03;
      const trayZ = -2.12;
      const trayProfile = [
        [0.0, 0.0],
        [0.05, 0.0],
        [0.062, 0.008],
        [0.068, 0.02],
        [0.066, 0.024],
        [0.061, 0.024],
        [0.057, 0.016],
        [0.046, 0.007],
        [0.0, 0.006],
      ];
      const trayGeo = new THREE.LatheGeometry(
        trayProfile.map(([r, h]) => new THREE.Vector2(r, h)),
        40,
      );
      trayGeo.computeVertexNormals();
      trayGeo.scale(1.15, 1.0, 0.85);
      const tray = new THREE.Mesh(trayGeo, ceramicMats[3]);
      tray.name = 'DeskTray';
      tray.position.set(trayX, deskSurfaceY, trayZ);
      tray.rotation.y = 0.25;
      tray.castShadow = true;
      tray.receiveShadow = true;
      scene.add(tray);
      created.push(tray);
      addSurfaceContact(trayX, deskSurfaceY, trayZ, 0.2, 0.17, 0.3, 0.25);
      // Penghapus berbentuk kapsul, landasannya menempel di dasar dalam tray (y = 0,006 + 0,0068)
      const eraserGeo = new THREE.CapsuleGeometry(0.0095, 0.032, 6, 14);
      const eraser = new THREE.Mesh(eraserGeo, eraserMat);
      eraser.name = 'Eraser';
      eraser.scale.set(0.72, 1.0, 1.05);
      eraser.rotation.z = Math.PI / 2;
      eraser.rotation.y = 0.35;
      eraser.position.set(trayX - 0.006, deskSurfaceY + 0.006 + 0.0095 * 0.72, trayZ - 0.006);
      eraser.castShadow = true;
      eraser.receiveShadow = true;
      scene.add(eraser);
      created.push(eraser);
    }

    // Rak dinding di atas meja (permukaan atas rak: 1.4425 & 1.8625)
    addBookStack(-1.46, 1.4425, -2.62, 4, 0.25, 0.18, 0.06, 0);
    addVase(-0.74, 1.4425, -2.62, 0.95, 0, true, 0.4);
    addVase(0.06, 1.4425, -2.62, 0.88, 1, false);
    addVase(-0.98, 1.8625, -2.63, 0.6, 2, true, 1.1);
    addDriedStems(-0.98, 1.8625 + 0.335 * 0.6 - 0.018, -2.63, 0.68, 4, 0.2, 0.25, 11, 0.04, 0.26);
    addBookStack(-0.38, 1.8625, -2.63, 2, 0.22, 0.16, -0.08, 2);
    addVase(0.16, 1.8625, -2.63, 0.72, 3, false);

    // Puncak kredenza (dinding slat)
    const credBox = new THREE.Box3().setFromObject(credenza);
    const credTop = credBox.max.y;
    addVase(3.72, credTop, -1.22, 1.28, 1, true, 0.6);
    addDriedStems(3.72, credTop + 0.335 * 1.28 - 0.025, -1.22, 1.28, 6, 0.34, 0.4, 5, -0.52, 0.02);
    addBookStack(3.7, credTop, -0.7, 3, 0.25, 0.19, 1.15, 1);
    addVase(3.72, credTop, -0.22, 0.96, 0, false);
    addVase(3.74, credTop, 0.02, 0.7, 2, true, 1.8);

    // Bench dinding depan (permukaan atas 0.5025, z = 2.58)
    addBookStack(0.14, 0.5025, 2.56, 3, 0.25, 0.18, -0.07, 3);
    addVase(-0.42, 0.5025, 2.57, 1.0, 0, true, 0.5);
    addDriedStems(-0.42, 0.5025 + 0.335 * 1.0 - 0.02, 2.57, 0.95, 5, 0.27, 0.33, 17, -0.06, -0.3);
  }

  // ============================================================
  // 7. Halo XR (layer 6) — pengganti bloom di jalur stereo
  // ============================================================
  const haloGroup = new THREE.Group();
  haloGroup.name = 'XrHalos';
  const haloMaterials: Array<{ mat: THREE.SpriteMaterial | THREE.MeshBasicMaterial; base: number }> = [];

  const addHaloSprite = (pos: THREE.Vector3, scale: number, color: [number, number, number], opacity: number): void => {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: new THREE.Color().setRGB(color[0], color[1], color[2]),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: true,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(scale);
    sprite.layers.set(6);
    sprite.renderOrder = 30;
    haloGroup.add(sprite);
    haloMaterials.push({ mat, base: opacity });
  };
  addHaloSprite(pendantCenter, pendantHaloScale, [1.0, 0.72, 0.44], 0.46);
  addHaloSprite(deskLampCenter, 0.36, [1.0, 0.7, 0.4], 0.42);
  addHaloSprite(new THREE.Vector3(-0.85, 1.025, -2.63), 0.62, [0.62, 0.52, 0.44], 0.14);

  // Pita halo cove LED (bidang aditif di bawah strip)
  const addCoveHalo = (w: number, d: number, x: number, z: number): void => {
    const mat = new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: new THREE.Color().setRGB(1.0, 0.68, 0.36),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, 2.875, z);
    mesh.layers.set(6);
    mesh.renderOrder = 29;
    haloGroup.add(mesh);
    haloMaterials.push({ mat, base: 0.34 });
  };
  addCoveHalo(0.62, 4.5, -3.34, 0);
  addCoveHalo(0.62, 4.5, 3.34, 0);
  addCoveHalo(7.0, 0.62, 0, -2.14);
  addCoveHalo(7.0, 0.62, 0, 2.14);
  haloGroup.visible = false;
  scene.add(haloGroup);

  // ============================================================
  // 8. Preset praktis
  // ============================================================
  let lastPreset: LightPreset | null = null;
  const applyPracticalPreset = (preset: LightPreset): void => {
    lastPreset = preset;
    windowLight.color.set(preset.windowLightColor);
    windowLight.intensity = preset.windowLightIntensity;
    ceilingFill.intensity = 0.35 + preset.fillIntensity * 3.0;
    hemisphere.intensity = lite ? 0.46 + preset.fillIntensity * 1.5 : 0.32 + preset.fillIntensity * 1.1;
    ambient.color.set(preset.ambientColor);
    ambient.intensity = lite ? preset.ambientIntensity + 0.18 : preset.ambientIntensity + 0.06;
    pendantLight.intensity = preset.pendantIntensity;
    deskLampLight.intensity = preset.deskLampIntensity * 0.65;
    deskLampSpot.color.set('#ffd0a0');
    deskLampSpot.intensity = preset.deskLampIntensity * 5.5;
    backdropMaterial.color.setRGB(preset.backdropTint[0], preset.backdropTint[1], preset.backdropTint[2]);
    outsideGroundMaterial.color.setRGB(0.32 * preset.backdropTint[0], 0.27 * preset.backdropTint[1], 0.21 * preset.backdropTint[2]);
    materials.coveLed.color.setRGB(preset.ledColor[0], preset.ledColor[1], preset.ledColor[2]);
    for (const entry of lampGlowMaterials) entry.mat.emissiveIntensity = entry.base * (0.42 + 0.62 * preset.lampBoost);
    lampBulbMat.color.copy(lampBulbBaseColor).multiplyScalar(0.55 + 0.45 * preset.lampBoost);
    const warmR = 1.0;
    const warmG = 0.64 + 0.1 * preset.lampBoost;
    const warmB = 0.34 + 0.08 * preset.lampBoost;
    for (const entry of haloMaterials) {
      const m = entry.mat as THREE.SpriteMaterial;
      m.color.setRGB(warmR, warmG, warmB);
      m.opacity = entry.base * (0.55 + 0.45 * preset.lampBoost);
    }
  };
  void lastPreset;

  const getPendantPosition = (): THREE.Vector3 => pendantCenter.clone();
  const getDeskLampPosition = (): THREE.Vector3 => deskLampCenter.clone();

  const setHalosVisible = (visible: boolean): void => {
    haloGroup.visible = visible;
  };

  const dispose = (): void => {
    for (const obj of created) scene.remove(obj);
    for (const proxy of glowProxies) scene.remove(proxy);
    scene.remove(haloGroup, windowLight, ceilingFill, ambient, hemisphere, pendantLight, deskLampLight, deskLampSpot, deskLampSpot.target);
    glowTexture.dispose();
    contactTexture.dispose();
    // Material & geometri dibersihkan oleh engine saat dispose.
  };

  return {
    reflectionHidden,
    wallClock,
    videoCanvasMesh,
    haloGroup,
    floorMesh,
    glassMeshes,
    coveMeshes,
    windowLight,
    ceilingFill,
    ambient,
    pendantLight,
    deskLampLight,
    backdropMaterial,
    outsideGroundMaterial,
    applyPracticalPreset,
    getPendantPosition,
    getDeskLampPosition,
    setHalosVisible,
    dispose,
  };
}
