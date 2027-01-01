import * as THREE from 'three';
import type { CSM } from 'three/addons/csm/CSM.js';
import type { ClockTimeParts } from './clock';
import { createDynamicScreen, makeArtTexture, makeRugTexture } from './procedural';
import { compactTexture } from './textureUtils';
import { surfaceMaterial } from './lite';

export interface PBRTextureSet {
  diff: THREE.Texture;
  nor: THREE.Texture;
  arm: THREE.Texture;
}

export interface TextureSets {
  floor: PBRTextureSet;
  wall: PBRTextureSet;
  oak: PBRTextureSet;
  linen: PBRTextureSet;
}

export interface MaterialLibraryOptions {
  textures: TextureSets;
  anisotropy: number;
}

export interface MaterialLibrary {
  byName: Map<string, THREE.Material>;
  hooks: WeakMap<THREE.Material, { key: string; fn: (shader: any) => void }>;
  floorReflectionUniforms: {
    tRefl: { value: THREE.Texture | null };
    uReflMatrix: { value: THREE.Matrix4 };
    uReflStrength: { value: number };
  };
  coveLed: THREE.MeshBasicMaterial;
  monitorScreen: THREE.MeshBasicMaterial;
  glass: THREE.MeshPhysicalMaterial;
  hero: THREE.Material[];
  updateScreen(now: Date, presetLabel: string): void;
  getScreenTime(): ClockTimeParts | null;
  getScreenPreset(): string | null;
  applyEnvironment(texture: THREE.Texture | null): void;
  applyCSM(csm: CSM): void;
  get(name: string): THREE.Material | undefined;
}

export function createMaterialLibrary({ textures, anisotropy }: MaterialLibraryOptions): MaterialLibrary {
  const byName = new Map<string, THREE.Material>();
  const hooks = new WeakMap<THREE.Material, { key: string; fn: (shader: any) => void }>();
  const hero: THREE.Material[] = [];
  const floorReflectionUniforms = {
    tRefl: { value: null as THREE.Texture | null },
    uReflMatrix: { value: new THREE.Matrix4() },
    uReflStrength: { value: 0.55 },
  };

  const prep = (set: PBRTextureSet): PBRTextureSet => ({
    diff: compactTexture(set.diff, THREE.SRGBColorSpace, anisotropy),
    nor: compactTexture(set.nor, THREE.NoColorSpace, anisotropy),
    arm: compactTexture(set.arm, THREE.NoColorSpace, anisotropy),
  });
  const floorTex = prep(textures.floor);
  const wallTex = prep(textures.wall);
  const oakTex = prep(textures.oak);
  const linenTex = prep(textures.linen);

  const add = (name: string, mat: THREE.Material, isHero = false): THREE.Material => {
    mat.name = name;
    const std = mat as THREE.MeshStandardMaterial;
    if ('dithering' in std) std.dithering = true;
    byName.set(name, mat);
    if (isHero) hero.push(mat);
    return mat;
  };

  const hook = (mat: THREE.Material, key: string, fn: (shader: any) => void): void => {
    hooks.set(mat, { key, fn });
    mat.customProgramCacheKey = () => `rk-${key}`;
    mat.onBeforeCompile = fn as any;
  };

  const registerGlow = (mesh: THREE.Mesh, material: THREE.Material): void => {
    mesh.material = material;
    mesh.layers.enable(5);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  };

  // ---------- Arsitektur ----------
  const floor = add(
    'floor_oak',
    surfaceMaterial({
      map: floorTex.diff,
      normalMap: floorTex.nor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: floorTex.arm,
      aoMap: floorTex.arm,
      aoMapIntensity: 0.7,
      color: 0xf7efe5,
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 0.3,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.78,
      specularIntensity: 0.8,
    }),
    true,
  );
  hook(
    floor,
    'floor-reflection',
    (shader) => {
      shader.uniforms.tRefl = floorReflectionUniforms.tRefl;
      shader.uniforms.uReflMatrix = floorReflectionUniforms.uReflMatrix;
      shader.uniforms.uReflStrength = floorReflectionUniforms.uReflStrength;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflMatrix;\nvarying vec4 vReflCoord;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvReflCoord = uReflMatrix * modelMatrix * vec4( transformed, 1.0 );');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D tRefl;\nuniform float uReflStrength;\nvarying vec4 vReflCoord;',
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
	{
		vec2 ruv = vReflCoord.xy / max( vReflCoord.w, 1e-4 ) * 0.5 + 0.5;
		float inside = step( 0.002, ruv.x ) * step( ruv.x, 0.998 ) * step( 0.002, ruv.y ) * step( ruv.y, 0.998 );
		float lod = clamp( roughnessFactor * 4.2, 0.0, 4.5 );
		vec3 refl = textureLod( tRefl, ruv, lod ).rgb * inside;
		float ndv = saturate( dot( normalize( geometryNormal ), normalize( geometryViewDir ) ) );
		float fres = 0.045 + 0.955 * pow( 1.0 - ndv, 5.0 );
		float gloss = 1.0 - smoothstep( 0.2, 0.85, roughnessFactor );
		outgoingLight += refl * fres * uReflStrength * gloss * vec3( 1.0, 0.94, 0.87 );
	}
	#include <opaque_fragment>`,
        );
    },
  );

  add(
    'wall_plaster',
    new THREE.MeshStandardMaterial({
      map: wallTex.diff,
      normalMap: wallTex.nor,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: wallTex.arm,
      aoMap: wallTex.arm,
      aoMapIntensity: 0.5,
      color: 0xfffaf3,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.55,
    }),
  );

  add(
    'ceiling_plaster',
    new THREE.MeshStandardMaterial({
      map: wallTex.diff,
      normalMap: wallTex.nor,
      normalScale: new THREE.Vector2(0.22, 0.22),
      color: 0xfffaf2,
      emissive: new THREE.Color(0x3b2f23),
      emissiveIntensity: 0.4,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.65,
    }),
  );

  // ---------- Kayu (satu set tekstur, variasi tint & finishing) ----------
  const wood = (
    name: string,
    color: number,
    opts: { clearcoat?: number; clearcoatRoughness?: number; roughness?: number; isHero?: boolean } = {},
  ): THREE.MeshPhysicalMaterial => {
    const mat = surfaceMaterial({
      map: oakTex.diff,
      normalMap: oakTex.nor,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: oakTex.arm,
      aoMap: oakTex.arm,
      aoMapIntensity: 0.65,
      color,
      roughness: opts.roughness ?? 1.0,
      metalness: 0.0,
      clearcoat: opts.clearcoat ?? 0.2,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.3,
      envMapIntensity: 0.85,
    });
    add(name, mat, opts.isHero ?? false);
    return mat;
  };

  wood('desk_oak', 0xe6cba8, { clearcoat: 0.42, clearcoatRoughness: 0.2, isHero: true });
  wood('slat_oak', 0xd4b590, { clearcoat: 0.16, clearcoatRoughness: 0.4 });
  wood('shelf_oak', 0xc49e79, { clearcoat: 0.2 });
  wood('bench_oak', 0xbc946f, { clearcoat: 0.22 });
  wood('skirting_oak', 0x96704f, { clearcoat: 0.25 });
  wood('sill_oak', 0xa9825c, { clearcoat: 0.3 });
  wood('door_oak', 0x846044, { clearcoat: 0.3, clearcoatRoughness: 0.26 });
  wood('door_casing', 0x6f503a, { clearcoat: 0.24 });
  wood('door_groove', 0x473122, { clearcoat: 0.1 });
  wood('frame_oak', 0x523827, { clearcoat: 0.3 });
  wood('cabinet_oak', 0x9a704e, { clearcoat: 0.3 });

  // Resin dengan clearcoat + flake prosedural
  const resinFlake = surfaceMaterial({
    color: 0x2c1d14,
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    envMapIntensity: 1.35,
    normalMap: oakTex.nor,
    normalScale: new THREE.Vector2(0.06, 0.06),
    aoMap: oakTex.arm,
    aoMapIntensity: 0.5,
  });
  add('resin_flake', resinFlake, true);
  hook(resinFlake, 'flake', (shader) => {
    shader.uniforms.uFlakeScale = { value: 190.0 };
    shader.uniforms.uFlakeStrength = { value: 0.42 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFlakeWorld;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFlakeWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uFlakeScale;
uniform float uFlakeStrength;
varying vec3 vFlakeWorld;
float rkHash( vec3 p ) {
	p = fract( p * 0.1031 );
	p += dot( p, p.zyx + 31.32 );
	return fract( ( p.x + p.y ) * p.z );
}
vec3 rkRand3( vec3 p ) {
	return vec3( rkHash( p ), rkHash( p + 17.31 ), rkHash( p + 43.77 ) );
}`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        /* glsl */ `#include <clearcoat_normal_fragment_maps>
	{
		vec3 fpos = vFlakeWorld * uFlakeScale;
		vec3 cell = floor( fpos );
		vec3 fr = rkRand3( cell ) - 0.5;
		float fw = max( length( fwidth( fpos ) ), 1e-4 );
		float fade = 1.0 - smoothstep( 0.55, 1.9, fw );
		vec3 pert = vec3( fr.xy * 1.35, fr.z * 0.5 + 0.25 );
		normal = normalize( normal + pert * uFlakeStrength * fade );
		#ifdef USE_CLEARCOAT
			clearcoatNormal = normalize( clearcoatNormal + pert * uFlakeStrength * 1.55 * fade );
		#endif
	}`,
      );
  });

  // ---------- Logam & kain ----------
  add(
    'steel_graphite',
    new THREE.MeshStandardMaterial({
      color: 0x1a1b1e,
      metalness: 0.86,
      roughness: 0.31,
      envMapIntensity: 1.15,
    }),
  );
  const brass = add(
    'brass',
    new THREE.MeshStandardMaterial({
      color: 0xcf9f58,
      metalness: 1.0,
      roughness: 0.24,
      envMapIntensity: 1.2,
    }),
  ) as THREE.MeshStandardMaterial;
  void brass;

  add(
    'acoustic_felt',
    new THREE.MeshStandardMaterial({
      color: 0x2b2622,
      map: linenTex.diff,
      normalMap: linenTex.nor,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.3,
    }),
  );

  const rug = add(
    'rug_linen',
    surfaceMaterial({
      map: makeRugTexture(),
      normalMap: linenTex.nor,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: linenTex.arm,
      aoMap: linenTex.arm,
      aoMapIntensity: 0.6,
      color: 0xf2e7d8,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(0xf3e6d4),
      clearcoat: 0.0,
      envMapIntensity: 0.5,
    }),
    true,
  ) as THREE.MeshPhysicalMaterial;
  void rug;

  add(
    'monitor_shell',
    surfaceMaterial({
      color: 0x151619,
      metalness: 0.45,
      roughness: 0.34,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.05,
    }),
  );
  add('keycap', new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.52, metalness: 0.08 }));
  add(
    'mouse_shell',
    surfaceMaterial({
      color: 0x1b1c1f,
      roughness: 0.26,
      metalness: 0.15,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    }),
  );

  // ---------- Jendela ----------
  add(
    'window_bronze',
    new THREE.MeshStandardMaterial({
      color: 0x211d19,
      metalness: 0.82,
      roughness: 0.33,
      envMapIntensity: 1.1,
    }),
  );
  const glass = add(
    'window_glass',
    surfaceMaterial({
      color: 0xcfe0e6,
      transparent: true,
      opacity: 0.12,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.7,
      depthWrite: false,
      side: THREE.DoubleSide,
      ior: 1.45,
      specularIntensity: 1.0,
    }),
  ) as THREE.MeshPhysicalMaterial;

  // ---------- Emissive & kanvas ----------
  const coveLed = add(
    'led_warm',
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(5.2, 2.8, 1.25),
      toneMapped: true,
    }),
  ) as THREE.MeshBasicMaterial;

  const screen = createDynamicScreen();
  screen.texture.anisotropy = anisotropy;
  let lastScreenParts: ClockTimeParts | null = screen.draw(new Date(), 'Sore');
  let lastScreenPreset = 'Sore';
  const monitorScreen = add(
    'monitor_screen',
    new THREE.MeshBasicMaterial({
      map: screen.texture,
      color: new THREE.Color(1.34, 1.31, 1.25),
      toneMapped: true,
    }),
  ) as THREE.MeshBasicMaterial;

  add(
    'art_canvas_b',
    new THREE.MeshStandardMaterial({
      map: makeArtTexture('lines'),
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }),
  );

  const applyEnvironment = (texture: THREE.Texture | null): void => {
    for (const mat of hero) {
      const m = mat as THREE.MeshStandardMaterial;
      m.envMap = texture;
      m.needsUpdate = true;
    }
  };

  const applyCSM = (csm: CSM): void => {
    for (const mat of byName.values()) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      if (mat === glass) continue;
      // CSM memasang onBeforeCompile-nya sendiri; rangkai ulang hook kustom dari peta hooks
      // agar aman saat CSM dibuat ulang (mis. ganti jumlah cascade).
      csm.setupMaterial(std);
      const csmHook = mat.onBeforeCompile;
      const custom = hooks.get(mat);
      if (custom) {
        mat.onBeforeCompile = function (this: THREE.Material, shader: any, renderer: any) {
          csmHook.call(this, shader, renderer);
          custom.fn(shader);
        } as any;
      }
      const cacheKey = `rk-${custom?.key ?? 'std'}-c${csm.cascades}`;
      mat.customProgramCacheKey = () => cacheKey;
      mat.needsUpdate = true;
    }
  };

  return {
    byName,
    hooks,
    floorReflectionUniforms,
    coveLed,
    monitorScreen,
    glass,
    hero,
    updateScreen(now: Date, presetLabel: string) {
      lastScreenPreset = presetLabel;
      lastScreenParts = screen.draw(now, presetLabel);
    },
    getScreenTime() {
      return lastScreenParts;
    },
    getScreenPreset() {
      return lastScreenPreset;
    },
    applyEnvironment,
    applyCSM,
    get: (name: string) => byName.get(name),
  };
}

/** Material dasar untuk mesh hasil scan yang dibungkus ulang (mis. glow). */
export function markScannedGlow(material: THREE.Material, emissive: number, color = 0xffc57e): void {
  const std = material as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return;
  std.emissive = new THREE.Color(color);
  std.emissiveIntensity = emissive;
  std.color = new THREE.Color(0xfff0da);
  std.roughness = Math.min(std.roughness, 0.28);
  std.needsUpdate = true;
}
