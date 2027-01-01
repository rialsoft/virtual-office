import * as THREE from 'three';

/**
 * Mode "hemat": memangkas material fisik berat (clearcoat/sheen/transmission),
 * tekstur prosedural beresolusi besar, dan efek pasca-proses yang membebani GPU mobile.
 * Flag diterapkan sebelum material & tekstur dibuat, jadi hanya boleh diubah sebelum
 * inisialisasi scene.
 */
let liteMode = false;

export function setLiteMode(enabled: boolean): void {
  liteMode = enabled;
}

export function isLiteMode(): boolean {
  return liteMode;
}

const PHYSICAL_ONLY_KEYS = [
  'clearcoat',
  'clearcoatRoughness',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatNormalScale',
  'clearcoatRoughnessMap',
  'sheen',
  'sheenColor',
  'sheenRoughness',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmission',
  'transmissionMap',
  'thickness',
  'thicknessMap',
  'attenuationColor',
  'attenuationDistance',
  'ior',
  'specularIntensity',
  'specularIntensityMap',
  'specularColor',
  'specularColorMap',
  'iridescence',
  'iridescenceMap',
  'iridescenceIOR',
  'iridescenceThicknessRange',
  'iridescenceThicknessMap',
  'anisotropy',
  'anisotropyMap',
  'anisotropyRotation',
  'dispersion',
  'reflectivity',
] as const;

/**
 * Buat material permukaan. Di mode hemat memakai MeshStandardMaterial (tanpa lapisan
 * clearcoat/sheen/specular fisik) agar shader PBR jauh lebih ringan di GPU mobile.
 */
export function surfaceMaterial(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  if (!liteMode) return new THREE.MeshPhysicalMaterial(params);
  const clean = { ...(params as Record<string, unknown>) };
  for (const key of PHYSICAL_ONLY_KEYS) delete clean[key];
  return new THREE.MeshStandardMaterial(clean as THREE.MeshStandardMaterialParameters) as unknown as THREE.MeshPhysicalMaterial;
}
