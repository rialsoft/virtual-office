import * as THREE from 'three';
import { mulberry32 } from '../procedural';

const BEAM_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BEAM_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uSunDepth;
uniform mat4 uSunVP;
uniform vec3 uSunDir;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec3 uColor;
uniform float uStrength;
uniform float uTime;
uniform float uSteps;
varying vec3 vWorldPos;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorldPos - cameraPosition);
  vec3 inv = 1.0 / rd;
  vec3 ta = (uBoxMin - ro) * inv;
  vec3 tb = (uBoxMax - ro) * inv;
  vec3 tmin = min(ta, tb);
  vec3 tmax = max(ta, tb);
  float tn = max(max(tmin.x, tmin.y), max(tmin.z, 0.0));
  float tf = min(min(tmax.x, tmax.y), tmax.z);
  if (tf <= tn || tf <= 0.0) discard;

  float span = tf - tn;
  float dt = span / uSteps;
  float jitter = ign(gl_FragCoord.xy);
  float acc = 0.0;
  float weight = 0.0;

  for (int i = 0; i < 32; i++) {
    if (float(i) >= uSteps) break;
    float t = tn + (float(i) + jitter) * dt;
    vec3 p = ro + rd * t;
    vec4 sc = uSunVP * vec4(p, 1.0);
    vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
    float inside = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0) * step(0.0, s.z) * step(s.z, 1.0);
    float blocker = texture2D(uSunDepth, clamp(s.xy, 0.001, 0.999)).r;
    float lit = mix(1.0, step(s.z - 0.0016, blocker), inside);
    // Hindari sampel di luar ruangan / di bawah lantai
    float inRoom = step(0.015, p.y) * step(p.y, 3.03) * step(-3.97, p.x) * step(p.x, 3.97) * step(-2.78, p.z) * step(p.z, 2.78);
    vec3 np = p * 1.65 + vec3(uTime * 0.028, -uTime * 0.018, uTime * 0.022);
    float n = vnoise(np) * 0.62 + vnoise(np * 2.4 + 11.3) * 0.38;
    float shaft = smoothstep(0.4, 0.86, n);
    float edge = smoothstep(0.0, 0.7, p.y) * smoothstep(0.0, 0.9, span - (t - tn));
    float d = lit * inRoom * shaft * edge;
    acc += d;
    weight += 1.0;
  }

  float density = acc / max(uSteps, 1.0);
  float cosSun = max(dot(rd, -uSunDir), 0.0);
  float phase = 0.32 + 0.68 * pow(cosSun, 3.0);
  vec3 col = uColor * uStrength * density * phase * 5.4;
  col += uColor * uStrength * pow(cosSun, 8.0) * density * 2.0;
  if (dot(col, col) < 1e-7) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface SunOccluder {
  camera: THREE.OrthographicCamera;
  target: THREE.WebGLRenderTarget;
  depthTexture: THREE.DepthTexture;
  viewProjection: THREE.Matrix4;
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sunDir: THREE.Vector3): void;
  setSize(size: number): void;
  dispose(): void;
}

export function createSunOccluder(initialSize = 1024): SunOccluder {
  const camera = new THREE.OrthographicCamera(-6.4, 6.4, 6.4, -6.4, 1.0, 34);
  camera.layers.set(0);
  const depthTexture = new THREE.DepthTexture(initialSize, initialSize);
  depthTexture.type = THREE.UnsignedIntType;
  depthTexture.minFilter = THREE.NearestFilter;
  depthTexture.magFilter = THREE.NearestFilter;
  const target = new THREE.WebGLRenderTarget(initialSize, initialSize, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  target.texture.name = 'SunOccluderColor';
  target.depthTexture = depthTexture;
  const viewProjection = new THREE.Matrix4();
  const center = new THREE.Vector3(0, 1.15, 0);

  const update = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, sunDir: THREE.Vector3): void => {
    camera.position.copy(center).addScaledVector(sunDir, -15.0);
    camera.up.set(0, 1, 0);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevOverride = scene.overrideMaterial;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    scene.overrideMaterial = prevOverride;
  };

  const setSize = (size: number): void => {
    target.setSize(size, size);
    depthTexture.image.width = size;
    depthTexture.image.height = size;
    depthTexture.needsUpdate = true;
  };

  const dispose = (): void => {
    target.dispose();
    depthTexture.dispose();
  };

  return { camera, target, depthTexture, viewProjection, update, setSize, dispose };
}

export interface VolumetricBeamsHandle {
  mesh: THREE.Mesh;
  dust: THREE.Points;
  material: THREE.ShaderMaterial;
  dustMaterial: THREE.ShaderMaterial;
  sun: SunOccluder;
  update(time: number): void;
  setPreset(color: [number, number, number], strength: number): void;
  setSteps(steps: number): void;
  setDustCount(count: number): void;
  resetDust(): void;
  setEnabled(enabled: boolean): void;
  dispose(): void;
}

const DUST_VERTEX = /* glsl */ `
precision highp float;
uniform sampler2D uSunDepth;
uniform mat4 uSunVP;
uniform float uTime;
uniform float uPointScale;
uniform float uIntensity;
attribute float aSeed;
attribute float aSize;
varying float vAlpha;
varying float vWarm;
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
void main() {
  vec3 p = position;
  float ph = aSeed * 6.2831853;
  p.x += sin(uTime * 0.11 + ph) * 0.22 + sin(uTime * 0.043 + ph * 2.1) * 0.14;
  p.y += sin(uTime * 0.085 + ph * 1.7) * 0.16 - mod(uTime * 0.012 + aSeed, 1.0) * 0.12 + 0.06;
  p.z += cos(uTime * 0.095 + ph * 1.3) * 0.2;
  vec4 sc = uSunVP * vec4(p, 1.0);
  vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
  float inside = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0) * step(0.0, s.z) * step(s.z, 1.0);
  float blocker = texture2D(uSunDepth, clamp(s.xy, 0.001, 0.999)).r;
  float lit = mix(1.0, step(s.z - 0.0012, blocker), inside);
  float inRoom = step(0.02, p.y) * step(p.y, 3.0) * step(-3.95, p.x) * step(p.x, 3.95) * step(-2.76, p.z) * step(p.z, 2.76);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.4);
  float twinkle = 0.55 + 0.45 * sin(uTime * (0.5 + aSeed * 0.7) + ph * 3.0);
  gl_PointSize = clamp(aSize * uPointScale / dist, 1.0, 5.5);
  vAlpha = lit * inRoom * twinkle * uIntensity;
  vWarm = aSeed;
  if (vAlpha < 0.003) gl_PointSize = 0.0;
}
`;

const DUST_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vAlpha;
varying float vWarm;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  float a = smoothstep(0.5, 0.05, r);
  a *= a;
  vec3 col = mix(uColor, vec3(1.0, 0.93, 0.82), 0.35 + vWarm * 0.3) * a * vAlpha;
  if (a * vAlpha < 0.003) discard;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createVolumetricBeams(scene: THREE.Scene, options: { steps: number; dustCount: number; sunSize?: number }): VolumetricBeamsHandle {
  const sun = createSunOccluder(options.sunSize ?? 1024);
  const boxMin = new THREE.Vector3(-3.98, 0.015, -2.78);
  const boxMax = new THREE.Vector3(3.98, 3.035, 2.78);
  const material = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    uniforms: {
      uSunDepth: { value: sun.depthTexture },
      uSunVP: { value: new THREE.Matrix4() },
      uSunDir: { value: new THREE.Vector3(1, -0.4, -0.25).normalize() },
      uBoxMin: { value: boxMin },
      uBoxMax: { value: boxMax },
      uColor: { value: new THREE.Color(1.0, 0.62, 0.32) },
      uStrength: { value: 0.5 },
      uTime: { value: 0 },
      uSteps: { value: options.steps },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
  const size = new THREE.Vector3().subVectors(boxMax, boxMin);
  const center = new THREE.Vector3().addVectors(boxMin, boxMax).multiplyScalar(0.5);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
  mesh.position.copy(center);
  mesh.layers.set(3);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.name = 'VolumetricBeams';
  scene.add(mesh);

  const dustMaterial = new THREE.ShaderMaterial({
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    uniforms: {
      uSunDepth: { value: sun.depthTexture },
      uSunVP: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uPointScale: { value: 4.6 },
      uIntensity: { value: 0.95 },
      uColor: { value: new THREE.Color(1.0, 0.72, 0.42) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
  });
  const dustGeometry = new THREE.BufferGeometry();
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.layers.set(3);
  dust.frustumCulled = false;
  dust.renderOrder = 21;
  dust.name = 'DustMotes';
  scene.add(dust);

  let dustCount = 0;
  const resetDust = (): void => {
    const count = dustCount;
    const rnd = mulberry32(9001);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = rnd();
      positions[i * 3] = -3.75 + t * 5.2 + (rnd() - 0.5) * 0.5;
      positions[i * 3 + 1] = 0.18 + Math.pow(rnd(), 1.25) * 2.55;
      positions[i * 3 + 2] = -2.4 + rnd() * 4.15;
      seeds[i] = rnd();
      sizes[i] = 1.15 + rnd() * 1.85;
    }
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    dustGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    dustGeometry.setDrawRange(0, count);
    dustGeometry.computeBoundingSphere();
  };
  dustCount = options.dustCount;
  resetDust();

  const handle: VolumetricBeamsHandle = {
    mesh,
    dust,
    material,
    dustMaterial,
    sun,
    update(time: number) {
      material.uniforms.uTime.value = time;
      dustMaterial.uniforms.uTime.value = time;
      (material.uniforms.uSunVP.value as THREE.Matrix4).copy(sun.viewProjection);
      (dustMaterial.uniforms.uSunVP.value as THREE.Matrix4).copy(sun.viewProjection);
    },
    setPreset(color, strength) {
      (material.uniforms.uColor.value as THREE.Color).setRGB(color[0], color[1], color[2]);
      material.uniforms.uStrength.value = strength;
      (dustMaterial.uniforms.uColor.value as THREE.Color).setRGB(color[0], color[1] * 1.05, color[2] * 1.15);
    },
    setSteps(steps) {
      material.uniforms.uSteps.value = Math.min(32, Math.max(6, steps));
    },
    setDustCount(count) {
      if (count !== dustCount) {
        dustCount = count;
        resetDust();
      }
    },
    resetDust,
    setEnabled(enabled) {
      mesh.visible = enabled;
      dust.visible = enabled;
    },
    dispose() {
      scene.remove(mesh, dust);
      mesh.geometry.dispose();
      material.dispose();
      dustGeometry.dispose();
      dustMaterial.dispose();
      sun.dispose();
    },
  };
  return handle;
}
