import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export interface PipelineConfig {
  msaa: number;
  ao: boolean;
  aoScale: number;
  planar: boolean;
  planarScale: number;
  bloom: boolean;
  bloomScale: number;
}

export interface DesktopPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  floorUniforms: {
    tRefl: { value: THREE.Texture | null };
    uReflMatrix: { value: THREE.Matrix4 };
    uReflStrength: { value: number };
  };
  hiddenInReflection: THREE.Object3D[];
}

const FS_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const AO_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
uniform mat4 uProjectionInv;
uniform mat4 uProjection;
uniform vec2 uRes;
uniform float uRadius;
uniform float uCavityRadius;
uniform float uStrength;
varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = uProjectionInv * clip;
  return v.xyz / v.w;
}
void main() {
  float depth = texture2D(tDepth, vUv).x;
  if (depth >= 0.99995) {
    gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
    return;
  }
  vec3 P = viewPos(vUv);
  vec3 N = normalize(cross(dFdx(P), dFdy(P)));
  if (N.z < 0.0) N = -N;

  float focal = 0.5 * uProjection[1][1] * uRes.y;
  float rot = ign(gl_FragCoord.xy) * 6.2831853;
  const int SAMPLES = 16;
  float occ = 0.0;
  // Radius bertingkat: separuh sampel pertama untuk cavity berskala kecil (celah & sudut),
  // separuh berikutnya untuk ambient occlusion yang lebih lebar.
  for (int i = 0; i < SAMPLES; i++) {
    float fi = float(i);
    float t = fi / float(SAMPLES - 1);
    float sampleRadius = mix(uCavityRadius, uRadius, t * t * (3.0 - 2.0 * t));
    float pixelRadius = clamp(sampleRadius * focal / max(-P.z, 0.2), 2.0, 78.0);
    float ang = rot + fi * 2.39996323;
    float r = sqrt((fi + 0.5) / float(SAMPLES));
    vec2 suv = vUv + vec2(cos(ang), sin(ang)) * (r * pixelRadius) / uRes;
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    float sd = texture2D(tDepth, suv).x;
    if (sd >= 0.99995) continue;
    vec3 S = viewPos(suv);
    vec3 d = S - P;
    float len = length(d);
    if (len < 0.012 || len > sampleRadius * 1.55) continue;
    vec3 dir = d / len;
    float ndl = dot(N, dir);
    if (ndl <= 0.1) continue;
    float range = 1.0 - smoothstep(sampleRadius * 0.55, sampleRadius * 1.55, len);
    float cavityBoost = mix(1.35, 0.9, t);
    occ += ndl * range * cavityBoost;
  }
  float ao = clamp(1.0 - (occ / float(SAMPLES)) * uStrength * 2.25, 0.0, 1.0);
  gl_FragColor = vec4(vec3(ao), 1.0);
}
`;

const BLUR_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform vec2 uDirection;
varying vec2 vUv;
void main() {
  float w[5];
  w[0] = 0.227027;
  w[1] = 0.1945946;
  w[2] = 0.1216216;
  w[3] = 0.054054;
  w[4] = 0.016216;
  vec3 acc = texture2D(tInput, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDirection * uTexel * float(i) * 1.35;
    acc += texture2D(tInput, vUv + o).rgb * w[i];
    acc += texture2D(tInput, vUv - o).rgb * w[i];
  }
  gl_FragColor = vec4(acc, 1.0);
}
`;

const COMPOSITE_AO_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  float ao = texture2D(tAO, vUv).r;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float emissive = 1.0 - smoothstep(1.0, 2.7, luma);
  float f = mix(1.0, ao, uStrength * emissive);
  gl_FragColor = vec4(c * f, 1.0);
}
`;

const DOWNSAMPLE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tInput, vUv).rgb * 0.25;
  c += texture2D(tInput, vUv + vec2(uTexel.x, uTexel.y) * 0.5).rgb * 0.1875;
  c += texture2D(tInput, vUv + vec2(-uTexel.x, uTexel.y) * 0.5).rgb * 0.1875;
  c += texture2D(tInput, vUv + vec2(uTexel.x, -uTexel.y) * 0.5).rgb * 0.1875;
  c += texture2D(tInput, vUv + vec2(-uTexel.x, -uTexel.y) * 0.5).rgb * 0.1875;
  c += texture2D(tInput, vUv + vec2(uTexel.x * 2.0, 0.0)).rgb * 0.0625;
  c += texture2D(tInput, vUv + vec2(-uTexel.x * 2.0, 0.0)).rgb * 0.0625;
  c += texture2D(tInput, vUv + vec2(0.0, uTexel.y * 2.0)).rgb * 0.0625;
  c += texture2D(tInput, vUv + vec2(0.0, -uTexel.y * 2.0)).rgb * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}
`;

const UPSAMPLE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform sampler2D tBase;
uniform vec2 uTexel;
uniform float uBaseWeight;
varying vec2 vUv;
void main() {
  vec3 up = texture2D(tInput, vUv).rgb * 4.0;
  up += (texture2D(tInput, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tInput, vUv - vec2(uTexel.x, 0.0)).rgb + texture2D(tInput, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tInput, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  up += texture2D(tInput, vUv + uTexel).rgb + texture2D(tInput, vUv - uTexel).rgb + texture2D(tInput, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tInput, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  up /= 16.0;
  vec3 base = texture2D(tBase, vUv).rgb;
  gl_FragColor = vec4(up + base * uBaseWeight, 1.0);
}
`;

const BLOOM_COMPOSITE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tTight;
uniform sampler2D tWide;
uniform float uBloomStrength;
uniform float uHalationStrength;
uniform float uBloomTintWide;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(tScene, vUv).rgb;
  vec3 tight = texture2D(tTight, vUv).rgb;
  vec3 wide = texture2D(tWide, vUv).rgb;
  vec3 bloom = tight * uBloomStrength * vec3(1.0, 0.93, 0.84);
  bloom += wide * uHalationStrength * vec3(1.0, 0.5, 0.28);
  bloom += wide * uBloomStrength * uBloomTintWide * vec3(1.0, 0.86, 0.72);
  gl_FragColor = vec4(base + bloom, 1.0);
}
`;

const OUTPUT_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform float uExposure;
uniform float uVignette;
uniform float uDitherAmount;
uniform float uTime;
varying vec2 vUv;

vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 acesFilmic(vec3 color) {
  const mat3 ACESInputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 ACESOutputMat = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602)
  );
  color *= uExposure / 0.6;
  color = ACESInputMat * color;
  color = RRTAndODTFit(color);
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}
vec3 linearToSRGB(vec3 c) {
  return mix(pow(c, vec3(1.0 / 2.4)) * 1.055 - 0.055, c * 12.92, step(c, vec3(0.0031308)));
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  c = acesFilmic(c);
  c = linearToSRGB(c);
  vec2 q = (vUv - 0.5) * vec2(1.12, 1.0);
  float vig = smoothstep(0.38, 0.92, length(q));
  c *= 1.0 - uVignette * vig;
  // Dither terinterleksi + grain halus, diterapkan setelah tone-map & sRGB.
  float n = ign(gl_FragCoord.xy + vec2(17.0, 31.0)) - 0.5;
  float n2 = ign(gl_FragCoord.xy * 1.371 + vec2(3.0, 11.0)) - 0.5;
  c += (n + n2 * 0.55) * uDitherAmount + n * 0.006;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

export class DesktopPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private floorUniforms: DesktopPipelineOptions['floorUniforms'];
  private hiddenInReflection: THREE.Object3D[];

  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private sized = false;
  private active = true;
  private config: PipelineConfig = {
    msaa: 4,
    ao: true,
    aoScale: 0.5,
    planar: true,
    planarScale: 0.5,
    bloom: true,
    bloomScale: 0.5,
  };

  private sceneRT!: THREE.WebGLRenderTarget;
  private postRT!: THREE.WebGLRenderTarget;
  private post2RT!: THREE.WebGLRenderTarget;
  private aoRT!: THREE.WebGLRenderTarget;
  private aoBlurRT!: THREE.WebGLRenderTarget;
  private planarRT!: THREE.WebGLRenderTarget;
  private glowRT!: THREE.WebGLRenderTarget;
  private tightA!: THREE.WebGLRenderTarget;
  private tightB!: THREE.WebGLRenderTarget;
  private mipRTs: THREE.WebGLRenderTarget[] = [];
  private wideRTs: THREE.WebGLRenderTarget[] = [];
  private wideFinalRT!: THREE.WebGLRenderTarget;

  private reflCam = new THREE.PerspectiveCamera();
  private bloomCam = new THREE.PerspectiveCamera();
  private reflectionMatrix = new THREE.Matrix4();
  private mirror = new THREE.Matrix4().makeScale(1, -1, 1);

  private fsQuad: FullScreenQuad;
  private aoMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compositeAoMat: THREE.ShaderMaterial;
  private downMat: THREE.ShaderMaterial;
  private upMat: THREE.ShaderMaterial;
  private bloomMat: THREE.ShaderMaterial;
  private outputMat: THREE.ShaderMaterial;

  private bloomStrength = 0.54;
  private halationStrength = 0.56;
  private aoStrength = 0.78;
  private vignette = 0.14;
  private ditherAmount = 1.35 / 255.0;

  private tmpVec2 = new THREE.Vector2();

  constructor(options: DesktopPipelineOptions) {
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;
    this.floorUniforms = options.floorUniforms;
    this.hiddenInReflection = options.hiddenInReflection;
    this.reflCam.matrixAutoUpdate = false;
    this.reflCam.matrixWorldAutoUpdate = false;
    this.bloomCam.matrixAutoUpdate = false;
    this.bloomCam.matrixWorldAutoUpdate = false;

    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: AO_FRAGMENT,
      uniforms: {
        tDepth: { value: null },
        uProjectionInv: { value: new THREE.Matrix4() },
        uProjection: { value: new THREE.Matrix4() },
        uRes: { value: new THREE.Vector2(1, 1) },
        uRadius: { value: 0.54 },
        uCavityRadius: { value: 0.16 },
        uStrength: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      uniforms: {
        tInput: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uDirection: { value: new THREE.Vector2(1, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compositeAoMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: COMPOSITE_AO_FRAGMENT,
      uniforms: {
        tScene: { value: null },
        tAO: { value: null },
        uStrength: { value: this.aoStrength },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.downMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: DOWNSAMPLE_FRAGMENT,
      uniforms: { tInput: { value: null }, uTexel: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
    });
    this.upMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: UPSAMPLE_FRAGMENT,
      uniforms: {
        tInput: { value: null },
        tBase: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uBaseWeight: { value: 0.6 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.bloomMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: BLOOM_COMPOSITE_FRAGMENT,
      uniforms: {
        tScene: { value: null },
        tTight: { value: null },
        tWide: { value: null },
        uBloomStrength: { value: this.bloomStrength },
        uHalationStrength: { value: this.halationStrength },
        uBloomTintWide: { value: 0.42 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.outputMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERTEX,
      fragmentShader: OUTPUT_FRAGMENT,
      uniforms: {
        tScene: { value: null },
        uExposure: { value: 1.0 },
        uVignette: { value: this.vignette },
        uDitherAmount: { value: this.ditherAmount },
        uTime: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.aoMat);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    this.pixelRatio = pixelRatio;
    this.sized = true;
    if (this.active) this.rebuildTargets();
  }

  /** Aktif/nonaktifkan pipeline. Saat nonaktif semua render target dibebaskan (mode hemat). */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      this.disposeTargets();
    } else if (this.sized) {
      this.rebuildTargets();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  setExposure(exposure: number): void {
    this.outputMat.uniforms.uExposure.value = exposure;
  }

  setBloomSettings(strength: number, halation: number): void {
    this.bloomStrength = strength;
    this.halationStrength = halation;
    this.bloomMat.uniforms.uBloomStrength.value = strength;
    this.bloomMat.uniforms.uHalationStrength.value = halation;
  }

  setConfig(partial: Partial<PipelineConfig>): void {
    this.config = { ...this.config, ...partial };
    if (this.active && this.sized) this.rebuildTargets();
  }

  getConfig(): PipelineConfig {
    return { ...this.config };
  }

  private makeTarget(w: number, h: number, opts: THREE.RenderTargetOptions = {}): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      ...opts,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  }

  private disposeTargets(): void {
    const all: Array<THREE.WebGLRenderTarget | undefined> = [
      this.sceneRT,
      this.postRT,
      this.post2RT,
      this.aoRT,
      this.aoBlurRT,
      this.planarRT,
      this.glowRT,
      this.tightA,
      this.tightB,
      ...this.mipRTs,
      ...this.wideRTs,
      this.wideFinalRT,
    ];
    for (const rt of all) rt?.dispose();
    this.mipRTs = [];
    this.wideRTs = [];
    if (this.sceneRT?.depthTexture) this.sceneRT.depthTexture.dispose();
  }

  private rebuildTargets(): void {
    this.disposeTargets();
    const dpr = this.pixelRatio;
    const W = Math.max(2, Math.round(this.width * dpr));
    const H = Math.max(2, Math.round(this.height * dpr));

    const depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    this.sceneRT = this.makeTarget(W, H, {
      depthBuffer: true,
      samples: Math.min(4, Math.max(0, this.config.msaa)),
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.sceneRT.depthTexture = depthTexture;
    this.sceneRT.texture.name = 'SceneHDR';

    this.postRT = this.makeTarget(W, H);
    this.postRT.texture.name = 'PostHDR';
    this.post2RT = this.makeTarget(W, H);
    this.post2RT.texture.name = 'BloomHDR';

    const aw = Math.max(2, Math.round(W * this.config.aoScale));
    const ah = Math.max(2, Math.round(H * this.config.aoScale));
    this.aoRT = this.makeTarget(aw, ah, { type: THREE.UnsignedByteType });
    this.aoRT.texture.minFilter = THREE.LinearFilter;
    this.aoBlurRT = this.makeTarget(aw, ah, { type: THREE.UnsignedByteType });
    this.aoBlurRT.texture.minFilter = THREE.LinearFilter;

    const pw = Math.max(2, Math.round(W * this.config.planarScale));
    const ph = Math.max(2, Math.round(H * this.config.planarScale));
    this.planarRT = this.makeTarget(pw, ph, {
      depthBuffer: true,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.planarRT.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.planarRT.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.planarRT.texture.name = 'PlanarReflection';

    const bw = Math.max(2, Math.round(W * this.config.bloomScale));
    const bh = Math.max(2, Math.round(H * this.config.bloomScale));
    this.glowRT = this.makeTarget(bw, bh);
    this.tightA = this.makeTarget(bw, bh);
    this.tightB = this.makeTarget(bw, bh);
    let mw = bw;
    let mh = bh;
    for (let i = 1; i <= 4; i++) {
      mw = Math.max(2, Math.floor(mw / 2));
      mh = Math.max(2, Math.floor(mh / 2));
      this.mipRTs.push(this.makeTarget(mw, mh));
    }
    for (let i = 0; i < 4; i++) {
      this.wideRTs.push(this.makeTarget(this.mipRTs[i].width, this.mipRTs[i].height));
    }
    this.wideFinalRT = this.makeTarget(bw, bh);
  }

  private drawQuad(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.fsQuad.material = material;
    this.renderer.setRenderTarget(target);
    this.fsQuad.render(this.renderer);
  }

  private updateReflectionCamera(): void {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const rc = this.reflCam;
    rc.matrixWorld.multiplyMatrices(this.mirror, cam.matrixWorld);
    rc.matrixWorldInverse.copy(rc.matrixWorld).invert();
    rc.projectionMatrix.copy(cam.projectionMatrix);
    rc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    rc.near = cam.near;
    rc.far = cam.far;
    rc.layers.set(0);
    rc.layers.enable(4);

    this.reflectionMatrix.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse);
    this.floorUniforms.uReflMatrix.value.copy(this.reflectionMatrix);
  }

  private updateBloomCamera(): void {
    const cam = this.camera;
    const bc = this.bloomCam;
    bc.matrixWorld.copy(cam.matrixWorld);
    bc.matrixWorldInverse.copy(cam.matrixWorldInverse);
    bc.projectionMatrix.copy(cam.projectionMatrix);
    bc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    bc.near = cam.near;
    bc.far = cam.far;
    bc.layers.set(5);
  }

  render(time: number): void {
    if (!this.active) return;
    const renderer = this.renderer;
    const scene = this.scene;
    const camera = this.camera;
    const prevAutoClear = renderer.autoClear;
    const prevClearColor = renderer.getClearColor(new THREE.Color());
    const prevClearAlpha = renderer.getClearAlpha();
    const prevBackground = scene.background;
    renderer.autoClear = false;
    camera.updateMatrixWorld();

    // ---------- 1. Refleksi planar ----------
    const planarOn = this.config.planar;
    let shadowsRendered = false;
    if (planarOn) {
      this.updateReflectionCamera();
      for (const obj of this.hiddenInReflection) obj.visible = false;
      renderer.setRenderTarget(this.planarRT);
      renderer.setClearColor(0x0d0a08, 1);
      renderer.clear(true, true, true);
      // Peta bayangan CSM mengikuti kamera utama (bukan kamera cermin), jadi cukup dirender
      // sekali di sini lalu dipakai ulang oleh pass utama dan ekstraksi bloom.
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, this.reflCam);
      shadowsRendered = true;
      for (const obj of this.hiddenInReflection) obj.visible = true;
      this.floorUniforms.tRefl.value = this.planarRT.texture;
      this.floorUniforms.uReflStrength.value = 0.36;
    } else {
      this.floorUniforms.uReflStrength.value = 0;
      this.floorUniforms.tRefl.value = null;
    }

    // ---------- 2. Adegan utama (HDR linear, MSAA) ----------
    renderer.setRenderTarget(this.sceneRT);
    renderer.setClearColor(0x15110e, 1);
    renderer.clear(true, true, true);
    renderer.shadowMap.autoUpdate = false;
    if (!shadowsRendered) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    renderer.shadowMap.needsUpdate = false;

    // ---------- 3. AO + cavity ----------
    let current = this.sceneRT.texture;
    if (this.config.ao) {
      this.aoMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
      this.aoMat.uniforms.uProjectionInv.value.copy(camera.projectionMatrixInverse);
      this.aoMat.uniforms.uProjection.value.copy(camera.projectionMatrix);
      this.aoMat.uniforms.uRes.value.set(this.aoRT.width, this.aoRT.height);
      this.drawQuad(this.aoMat, this.aoRT);

      this.blurMat.uniforms.uTexel.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
      this.blurMat.uniforms.tInput.value = this.aoRT.texture;
      this.blurMat.uniforms.uDirection.value.set(1, 0);
      this.drawQuad(this.blurMat, this.aoBlurRT);
      this.blurMat.uniforms.tInput.value = this.aoBlurRT.texture;
      this.blurMat.uniforms.uDirection.value.set(0, 1);
      this.drawQuad(this.blurMat, this.aoRT);

      this.compositeAoMat.uniforms.tScene.value = this.sceneRT.texture;
      this.compositeAoMat.uniforms.tAO.value = this.aoRT.texture;
      this.compositeAoMat.uniforms.uStrength.value = this.aoStrength;
      this.drawQuad(this.compositeAoMat, this.postRT);
      current = this.postRT.texture;
    } else {
      this.compositeAoMat.uniforms.tScene.value = this.sceneRT.texture;
      this.compositeAoMat.uniforms.tAO.value = this.aoRT.texture;
      this.compositeAoMat.uniforms.uStrength.value = 0;
      this.drawQuad(this.compositeAoMat, this.postRT);
      current = this.postRT.texture;
    }

    // ---------- 4. Selective bloom + halation ----------
    if (this.config.bloom) {
      this.updateBloomCamera();
      scene.background = null;
      renderer.setRenderTarget(this.glowRT);
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, false, false);
      renderer.render(scene, this.bloomCam);
      scene.background = prevBackground;

      // Tight glow: dua iterasi blur 9-tap separable
      let src = this.glowRT;
      for (let iter = 0; iter < 2; iter++) {
        this.blurMat.uniforms.tInput.value = src.texture;
        this.blurMat.uniforms.uTexel.value.set(1 / this.glowRT.width, 1 / this.glowRT.height);
        this.blurMat.uniforms.uDirection.value.set(1, 0);
        this.drawQuad(this.blurMat, this.tightA);
        this.blurMat.uniforms.tInput.value = this.tightA.texture;
        this.blurMat.uniforms.uDirection.value.set(0, 1);
        this.drawQuad(this.blurMat, this.tightB);
        src = this.tightB;
      }

      // Wide glow: pyramid down + up
      let prev: THREE.WebGLRenderTarget = this.glowRT;
      for (let i = 0; i < this.mipRTs.length; i++) {
        const dst = this.mipRTs[i];
        this.downMat.uniforms.tInput.value = prev.texture;
        this.downMat.uniforms.uTexel.value.set(1 / prev.width, 1 / prev.height);
        this.drawQuad(this.downMat, dst);
        prev = dst;
      }
      let upSrc: THREE.WebGLRenderTarget = this.mipRTs[this.mipRTs.length - 1];
      for (let i = this.mipRTs.length - 2; i >= 0; i--) {
        const dst = this.wideRTs[i];
        const base = this.mipRTs[i];
        this.upMat.uniforms.tInput.value = upSrc.texture;
        this.upMat.uniforms.tBase.value = base.texture;
        this.upMat.uniforms.uTexel.value.set(1 / upSrc.width, 1 / upSrc.height);
        this.upMat.uniforms.uBaseWeight.value = i === this.mipRTs.length - 2 ? 0.75 : 0.62;
        this.drawQuad(this.upMat, dst);
        upSrc = dst;
      }
      // wideRTs[3] (setengah dari ukuran glow) -> upsample ke ukuran glowRT
      this.upMat.uniforms.tInput.value = this.wideRTs[0].texture;
      this.upMat.uniforms.tBase.value = this.glowRT.texture;
      this.upMat.uniforms.uTexel.value.set(1 / this.wideRTs[0].width, 1 / this.wideRTs[0].height);
      this.upMat.uniforms.uBaseWeight.value = 0.42;
      this.drawQuad(this.upMat, this.wideFinalRT);

      this.bloomMat.uniforms.tScene.value = current;
      this.bloomMat.uniforms.tTight.value = this.tightB.texture;
      this.bloomMat.uniforms.tWide.value = this.wideFinalRT.texture;
      this.bloomMat.uniforms.uBloomStrength.value = this.bloomStrength;
      this.bloomMat.uniforms.uHalationStrength.value = this.halationStrength;
      this.drawQuad(this.bloomMat, this.post2RT);
      current = this.post2RT.texture;
    }

    // ---------- 5. Output: tone-map tunggal + sRGB + dither ----------
    this.outputMat.uniforms.tScene.value = current;
    this.outputMat.uniforms.uVignette.value = this.vignette;
    this.outputMat.uniforms.uDitherAmount.value = this.ditherAmount;
    this.outputMat.uniforms.uTime.value = time;
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height);
    this.fsQuad.material = this.outputMat;
    this.fsQuad.render(renderer);

    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
  }

  dispose(): void {
    this.active = false;
    this.disposeTargets();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compositeAoMat.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.bloomMat.dispose();
    this.outputMat.dispose();
    this.fsQuad.dispose();
  }
}
