import * as THREE from 'three';

/** Atur color space, wrapping, dan anisotropy untuk tekstur PBR yang dimuat manual. */
export function compactTexture(
  source: THREE.Texture,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
  repeatWrap = true,
): THREE.Texture {
  const tex = source;
  tex.colorSpace = colorSpace;
  tex.wrapS = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
