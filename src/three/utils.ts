import * as THREE from 'three';

/** Ubah UV mesh menjadi proyeksi kotak dalam koordinat dunia (satuan meter / tile). */
export function applyBoxUV(mesh: THREE.Mesh, tile: number, mode: 'generic' | 'floor' | 'wall' = 'generic'): void {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const normal = geo.getAttribute('normal');
  mesh.updateWorldMatrix(true, false);
  const matrix = mesh.matrixWorld;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    if (normal) n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
    else n.set(0, 1, 0);
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      // Bidang horizontal
      if (mode === 'floor') {
        u = p.x / tile;
        v = p.z / tile;
      } else {
        // serat kayu mengikuti sumbu X
        u = p.z / tile;
        v = p.x / tile;
      }
    } else if (ax >= az) {
      u = p.z / tile;
      v = p.y / tile;
    } else {
      u = p.x / tile;
      v = p.y / tile;
    }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Beberapa tekstur (AO) dapat membaca kanal UV0; cukup satu set.
  geo.attributes.uv.needsUpdate = true;
}

/** UV planar sederhana 0..1 dari bounding box lokal (untuk layar monitor & kanvas seni). */
export function applyPlanarUV(mesh: THREE.Mesh, mapU: 'x' | 'z' = 'x', flipU = false): void {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  mesh.updateWorldMatrix(true, false);
  const matrix = mesh.matrixWorld;
  const p = new THREE.Vector3();
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const values = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    values[i * 3] = p.x;
    values[i * 3 + 1] = p.y;
    values[i * 3 + 2] = p.z;
    const u = mapU === 'x' ? p.x : p.z;
    const v = p.y;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const uv = new Float32Array(pos.count * 2);
  const du = Math.max(1e-6, maxU - minU);
  const dv = Math.max(1e-6, maxV - minV);
  for (let i = 0; i < pos.count; i++) {
    const rawU = ((mapU === 'x' ? values[i * 3] : values[i * 3 + 2]) - minU) / du;
    uv[i * 2] = flipU ? 1 - rawU : rawU;
    uv[i * 2 + 1] = (values[i * 3 + 1] - minV) / dv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.attributes.uv.needsUpdate = true;
}

export interface FitOptions {
  height?: number;
  width?: number;
  depth?: number;
  anchor?: 'bottom' | 'top';
}

/**
 * Bungkus objek dalam Group yang sudah diskalakan agar dimensi tertentu sesuai (meter),
 * dipusatkan di XZ, dan dasarnya (atau puncaknya) berada di y=0 pada koordinat lokal wrapper.
 * Semua rotasi/penempatan berikutnya cukup dilakukan pada wrapper.
 */
export function normalizeObject(object: THREE.Object3D, options: FitOptions): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(object);
  wrapper.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const scale = new THREE.Vector3(1, 1, 1);
  if (options.height) scale.multiplyScalar(options.height / Math.max(1e-5, size.y));
  if (options.width) {
    const s = options.width / Math.max(1e-5, size.x);
    scale.set(scale.x * s, scale.y * s, scale.z * s);
  }
  if (options.depth) {
    const s = options.depth / Math.max(1e-5, size.z);
    scale.set(scale.x * s, scale.y * s, scale.z * s);
  }
  object.scale.multiply(scale);
  wrapper.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  object.position.x -= center.x;
  object.position.z -= center.z;
  if (options.anchor === 'top') object.position.y -= box.max.y;
  else object.position.y -= box.min.y;
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/** Bungkus material agar dibersihkan dengan mudah. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const value of Object.values(m)) {
        if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
      }
      m.dispose();
    }
  });
}

export function setTextureAnisotropy(texture: THREE.Texture | null | undefined, anisotropy: number): void {
  if (texture) {
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
  }
}
