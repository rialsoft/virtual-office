import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { loadAssets } from './assetLoader';
import { getClockParts, type ClockTimeParts } from './clock';
import {
  COLLIDERS,
  PRESETS,
  QUALITY,
  ROOM,
  XR_SETTINGS,
  type PresetId,
  type QualityId,
  type QualitySettings,
  type ResolvedQuality,
} from './config';
import {
  angleDelta,
  applyDeadzone,
  forwardFromYaw,
  moveDirection,
  resolvePlayer,
  yawFromForward,
  yawLookAt,
} from './collision';
import { createVolumetricBeams, type VolumetricBeamsHandle } from './effects/VolumetricBeams';
import { createFrameVideo, type FrameVideoHandle } from './frameVideo';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { DesktopPipeline } from './pipeline/DesktopPipeline';
import { buildScene, type BuiltScene } from './sceneBuilder';
import { setLiteMode } from './lite';
import { clamp, damp } from './utils';

export interface XrState {
  supported: boolean | null;
  active: boolean;
  busy: boolean;
  reason: string;
  referenceSpace: 'local-floor' | 'local' | null;
}

export interface EngineStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  preset: PresetId;
  quality: QualityId;
  resolvedQuality: ResolvedQuality;
  pixelRatio: number;
  renderScale: number;
  xrActive: boolean;
}

export interface RoomEngineOptions {
  canvas: HTMLCanvasElement;
  initialPreset: PresetId;
  initialQuality: QualityId;
  adaptive?: boolean;
  debug?: boolean;
  onProgress?: (fraction: number, label: string) => void;
  onXrState?: (state: XrState) => void;
  onStats?: (stats: EngineStats) => void;
  onPresetApplied?: (preset: PresetId) => void;
  onContextLost?: (message: string) => void;
}

interface DesktopSnapshot {
  rigPos: THREE.Vector3;
  rigYaw: number;
  cameraPos: THREE.Vector3;
  cameraQuat: THREE.Quaternion;
  pitch: number;
}

export class RoomEngine {
  private options: RoomEngineOptions;
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private rig = new THREE.Group();
  private materials!: MaterialLibrary;
  private sceneData!: BuiltScene;
  private frameVideo: FrameVideoHandle | null = null;
  private frameVideoCanvas: THREE.Mesh | null = null;
  private beams: VolumetricBeamsHandle | null = null;
  private csm!: CSM;
  private csmCascades = 3;
  private pipeline!: DesktopPipeline;
  private pmrem!: THREE.PMREMGenerator;
  private hdrs: Partial<Record<PresetId, THREE.DataTexture>> | null = null;
  private envLoading = new Set<PresetId>();
  private envMaps: Partial<Record<PresetId, THREE.WebGLRenderTarget>> = {};
  private probeRT: THREE.WebGLRenderTarget | null = null;
  private csmSetupMaterials = new Set<THREE.Material>();
  private lite = false;
  private sizeApplied = false;
  private resizeTimer: number | null = null;
  private probeTimer: number | null = null;
  private contextLost = false;
  private lastRenderTime = 0;
  private realFrameMsAccum = 0;

  private ready = false;
  private disposed = false;
  private currentPreset: PresetId;
  private qualitySetting: QualityId;
  private resolvedQuality: ResolvedQuality = 'high';
  private adaptive: boolean;
  private renderScale = 1;
  private pixelRatio = 1;
  private width = 1;
  private height = 1;

  // Player / kontrol
  private yaw = 0;
  private pitch = ROOM.spawn.pitch;
  private velocity = new THREE.Vector2();
  private pressed = new Set<string>();
  private joystick = { x: 0, y: 0 };
  private keyboardEnabled = true;
  private lastTime = 0;
  private elapsed = 0;
  private lastClockSecond = -1;
  private lastScreenParts: ClockTimeParts | null = null;
  private frameIndex = 0;
  private xrActive = false;
  private xrBusy = false;
  private xrSupported: boolean | null = null;
  private xrReason = '';
  private xrRefSpace: 'local-floor' | 'local' | null = null;
  private pendingRefSpace: 'local-floor' | 'local' = 'local-floor';
  private xrSnapshot: DesktopSnapshot | null = null;
  private xrFrame: XRFrame | null = null;
  private controllers: THREE.Group[] = [];
  private controllerGrips: THREE.Group[] = [];
  private controllerLines: THREE.Line[] = [];
  private controllerFactory: XRControllerModelFactory | null = null;
  private prevSnap = false;
  private prevRecenter = false;
  private prevExit = false;

  // Statistik & adaptasi
  private frameCounter = 0;
  private statsWindowStart = 0;
  private frameMsAccum = 0;
  private fps = 0;
  private scaleSamples: number[] = [];
  private lastScaleChange = 0;
  private goodWindows = 0;

  private sunDir = new THREE.Vector3(1, -0.37, -0.28).normalize();
  private tmpV1 = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpV3 = new THREE.Vector3();
  private tmpColor = new THREE.Color();

  private onKeyDown = (e: KeyboardEvent): void => this.handleKey(e, true);
  private onKeyUp = (e: KeyboardEvent): void => this.handleKey(e, false);
  private onBlur = (): void => {
    this.pressed.clear();
    this.joystick.x = 0;
    this.joystick.y = 0;
  };
  private onResize = (): void => {
    if (!this.ready || this.disposed) return;
    if (this.xrActive) return;
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      if (!this.ready || this.disposed || this.xrActive) return;
      this.applySize();
    }, 180);
  };
  private onContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed || this.contextLost) return;
    this.contextLost = true;
    try {
      this.renderer?.setAnimationLoop(null);
    } catch {
      /* noop */
    }
    this.options.onContextLost?.(
      'Konteks grafis (WebGL) terputus karena beban perangkat. Tutup tab lain lalu muat ulang untuk melanjutkan.',
    );
  };
  private onContextRestored = (): void => {
    // Biarkan pengguna memuat ulang lewat tombol Coba Lagi; driver yang bermasalah bisa reset berulang.
  };
  private onVisibility = (): void => {
    this.lastTime = 0;
    this.lastRenderTime = 0;
  };
  private onXrSessionStart = (): void => this.handleXrSessionStart();
  private onXrSessionEnd = (): void => this.handleXrSessionEnd();

  constructor(options: RoomEngineOptions) {
    this.options = options;
    this.canvas = options.canvas;
    this.currentPreset = options.initialPreset;
    this.qualitySetting = options.initialQuality;
    this.adaptive = options.adaptive ?? true;
  }

  // ============================================================
  // Inisialisasi
  // ============================================================
  async init(): Promise<void> {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      // Post-processing memakai render target sendiri; MSAA backbuffer default hanya boros memori.
      antialias: false,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer = renderer;
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFoveation(1.0);
    renderer.xr.setFramebufferScaleFactor(1.0);

    this.scene.background = null;
    this.scene.environmentIntensity = 0.6;

    this.width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    this.height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(ROOM.fov, this.width / this.height, ROOM.near, ROOM.far);
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(3);
    this.camera.layers.enable(4);
    this.scene.add(this.rig);
    this.rig.add(this.camera);
    this.rig.rotation.y = yawLookAt(ROOM.spawn.x, ROOM.spawn.z, ROOM.spawn.targetX, ROOM.spawn.targetZ);
    this.rig.position.set(ROOM.spawn.x, 0, ROOM.spawn.z);
    this.camera.position.set(0, ROOM.eyeHeight, 0);
    this.camera.rotation.set(ROOM.spawn.pitch, 0, 0);
    this.yaw = this.rig.rotation.y;
    this.pitch = ROOM.spawn.pitch;

    const resolved = this.resolveQuality(this.qualitySetting, renderer);
    this.resolvedQuality = resolved;
    this.lite = QUALITY[resolved].lite;
    setLiteMode(this.lite);

    const bundle = await loadAssets(
      (fraction, label) => this.options.onProgress?.(fraction, label),
      { lite: this.lite, initialPreset: this.currentPreset },
    );
    if (this.disposed) return;
    this.options.onProgress?.(0.965, 'Menyusun material & dekorasi');

    const anisotropy = Math.min(this.lite ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    this.materials = createMaterialLibrary({ textures: bundle.textures, anisotropy });
    this.sceneData = buildScene({ scene: this.scene, bundle, materials: this.materials });

    // Frame video di dinding (frame A): pasang VideoTexture pada kanvas 16:9.
    this.frameVideoCanvas = this.sceneData.videoCanvasMesh;
    if (this.frameVideoCanvas) {
      // Mode hemat: video baru diunduh & didekode saat pengguna menekan Start.
      this.frameVideo = createFrameVideo('/videos/frame-video.mp4', { lazy: this.lite });
      this.frameVideoCanvas.material = this.frameVideo.material;
    }

    // Environment map HDR → PMREM (hanya preset aktif yang diproses & disimpan)
    this.options.onProgress?.(0.978, 'Memproses HDRI ke PMREM');
    this.hdrs = bundle.hdrs;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.ensureEnvMap(this.currentPreset);
    if (this.lite && this.hdrs) {
      // Hemat: setelah PMREM jadi, buang HDR mentah; preset lain dimuat saat dipilih.
      for (const hdr of Object.values(this.hdrs)) hdr?.dispose();
      this.hdrs = null;
    }

    const q = QUALITY[this.resolvedQuality];

    // CSM (jumlah cascade mengikuti profil kualitas)
    this.csm = this.buildCsm(q.cascades, q.shadowSize);
    this.csmCascades = q.cascades;
    this.setupCSMForScene();

    // Efek volumetrik (tidak dibuat sama sekali di mode hemat)
    this.options.onProgress?.(0.99, 'Menyiapkan bayangan & berkas cahaya');
    this.syncBeams(q);

    // Pipeline desktop
    this.pipeline = new DesktopPipeline({
      renderer,
      scene: this.scene,
      camera: this.camera,
      floorUniforms: this.materials.floorReflectionUniforms,
      hiddenInReflection: this.sceneData.reflectionHidden,
    });

    this.pipeline.setBloomSettings(0.54, 0.56);

    this.setupControllers();

    // Ukuran, kualitas, preset awal
    this.applyQuality(this.qualitySetting, true);
    this.applySize();
    this.applyPreset(this.currentPreset, true);

    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    renderer.xr.addEventListener('sessionstart', this.onXrSessionStart);
    renderer.xr.addEventListener('sessionend', this.onXrSessionEnd);

    this.ready = true;
    this.updateClock(new Date(), true);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!this.disposed && this.ready) this.updateClock(new Date(), true);
      });
    }
    this.lastTime = 0;
    this.lastStatsWindowStartReset();
    renderer.setAnimationLoop((time, frame) => {
      this.xrFrame = frame ?? null;
      this.frame(time ?? performance.now());
    });

    void this.detectXrSupport();
    this.options.onProgress?.(1, 'Selesai');
    // Probe refleksi lokal dijadwalkan setelah halaman tenang agar startup tidak melonjak.
    if (!this.lite) this.scheduleProbe();
  }

  private buildCsm(cascades: number, shadowSize: number): CSM {
    const p = PRESETS[this.currentPreset];
    const csm = new CSM({
      maxFar: 16,
      mode: 'practical',
      parent: this.scene,
      shadowMapSize: shadowSize,
      lightDirection: this.sunDir.clone(),
      camera: this.camera,
      cascades,
      lightMargin: 13,
      lightNear: 0.4,
      lightFar: 70,
      lightIntensity: p.sunIntensity,
      shadowBias: p.sunShadow,
    });
    csm.fade = true;
    for (const light of csm.lights) {
      light.shadow.normalBias = 0.035;
      light.shadow.bias = p.sunShadow;
      light.color.set(p.sunColor);
      light.intensity = p.sunIntensity;
    }
    return csm;
  }

  private recreateCsm(cascades: number, shadowSize: number): void {
    if (this.csm) {
      this.csm.remove();
      for (const light of this.csm.lights) {
        if (light.shadow.map) {
          light.shadow.map.dispose();
          light.shadow.map = null;
        }
        light.dispose();
      }
      this.csm.dispose();
      this.csmSetupMaterials.clear();
    }
    this.csm = this.buildCsm(cascades, shadowSize);
    this.csmCascades = cascades;
    this.setupCSMForScene();
  }

  private syncBeams(q: QualitySettings): void {
    if (!q.beams) {
      if (this.beams) {
        this.beams.dispose();
        this.beams = null;
      }
      return;
    }
    if (!this.beams) {
      this.beams = createVolumetricBeams(this.scene, {
        steps: q.beamSteps,
        dustCount: q.dustCount,
        sunSize: 1024,
      });
      this.beams.setPreset(PRESETS[this.currentPreset].beamColor, PRESETS[this.currentPreset].beamStrength);
      (this.beams.material.uniforms.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    } else {
      this.beams.setSteps(q.beamSteps);
      this.beams.setDustCount(q.dustCount);
    }
  }

  private ensureEnvMap(id: PresetId): void {
    const hdr = this.hdrs?.[id];
    if (!hdr || !this.pmrem) return;
    if (!this.envMaps[id]) {
      const target = this.pmrem.fromEquirectangular(hdr);
      target.texture.name = `Env_${id}`;
      this.envMaps[id] = target;
    }
    for (const key of Object.keys(this.envMaps) as PresetId[]) {
      if (key === id) continue;
      this.envMaps[key]?.dispose();
      delete this.envMaps[key];
    }
  }

  private loadEnvMapAsync(id: PresetId): void {
    if (this.envLoading.has(id) || this.envMaps[id] || !this.pmrem || this.disposed) return;
    this.envLoading.add(id);
    const loader = new HDRLoader();
    loader
      .loadAsync(PRESETS[id].envFile)
      .then((tex) => {
        this.envLoading.delete(id);
        if (this.disposed || !this.pmrem) {
          tex.dispose();
          return;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.LinearSRGBColorSpace;
        const target = this.pmrem.fromEquirectangular(tex);
        target.texture.name = `Env_${id}`;
        tex.dispose();
        if (this.currentPreset !== id) {
          target.dispose();
          return;
        }
        for (const key of Object.keys(this.envMaps) as PresetId[]) {
          if (key === id) continue;
          this.envMaps[key]?.dispose();
          delete this.envMaps[key];
        }
        this.envMaps[id] = target;
        const p = PRESETS[id];
        this.scene.environment = target.texture;
        this.scene.environmentIntensity = p.envIntensity;
        this.scene.environmentRotation.set(0, p.envRotation, 0);
      })
      .catch((err) => {
        this.envLoading.delete(id);
        console.warn('[env] gagal memuat HDR preset:', err);
      });
  }

  private scheduleProbe(delay = 650): void {
    if (this.lite || this.xrActive || this.disposed) return;
    if (this.probeTimer !== null) window.clearTimeout(this.probeTimer);
    this.probeTimer = window.setTimeout(() => {
      this.probeTimer = null;
      if (this.disposed || !this.ready || this.lite || this.xrActive) return;
      this.refreshProbe();
    }, delay);
  }

  private setupCSMForScene(): void {
    this.materials.applyCSM(this.csm);
    for (const mat of this.materials.byName.values()) this.csmSetupMaterials.add(mat);
    this.csmSetupMaterials.add(this.materials.glass);
    this.scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std || !std.isMeshStandardMaterial) continue;
        if (this.csmSetupMaterials.has(std)) continue;
        this.csm.setupMaterial(std);
        this.csmSetupMaterials.add(std);
        std.needsUpdate = true;
      }
    });
  }

  // ============================================================
  // Kualitas & ukuran
  // ============================================================
  private supportsFloatTargets(renderer: THREE.WebGLRenderer): boolean {
    try {
      const extensions = (renderer as unknown as { extensions?: { has(name: string): boolean } }).extensions;
      if (!extensions) return true;
      return extensions.has('EXT_color_buffer_half_float') || extensions.has('EXT_color_buffer_float');
    } catch {
      return false;
    }
  }

  private resolveQuality(mode: QualityId, renderer?: THREE.WebGLRenderer): ResolvedQuality {
    const r = renderer ?? this.renderer;
    if (mode === 'hemat') return 'hemat';
    if (mode === 'high' || mode === 'balanced') {
      // Pipeline desktop membutuhkan render target HalfFloat; bila tidak didukung, pakai mode hemat.
      if (r && !this.supportsFloatTargets(r)) return 'hemat';
      return mode;
    }
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    const small = Math.min(window.innerWidth, window.innerHeight) < 720;
    const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
    const cores = navigator.hardwareConcurrency ?? 8;
    const uaMobile =
      typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    // Ponsel / perangkat layar sentuh / RAM kecil otomatis memakai mode paling ringan.
    if (coarse || small || uaMobile || memory <= 4) return 'hemat';
    if (cores < 8) return 'balanced';
    return 'high';
  }

  setQuality(mode: QualityId): void {
    this.qualitySetting = mode;
    if (!this.ready) return;
    if (this.xrActive) return; // diterapkan setelah keluar XR
    this.applyQuality(mode, true);
  }

  getQuality(): QualityId {
    return this.qualitySetting;
  }

  getResolvedQuality(): ResolvedQuality {
    return this.resolvedQuality;
  }

  private applyQuality(mode: QualityId, resetScale: boolean): void {
    const resolved = this.resolveQuality(mode, this.renderer);
    const q = QUALITY[resolved];
    this.resolvedQuality = resolved;
    const lite = q.lite;
    const wasLite = this.lite;
    this.lite = lite;
    if (resetScale) {
      this.renderScale = 1;
      this.scaleSamples = [];
      this.goodWindows = 0;
    }
    if (this.pipeline) {
      if (lite) {
        // Bebaskan seluruh render target HalfFloat/MSAA; render langsung ke kanvas.
        this.pipeline.setActive(false);
      } else {
        this.pipeline.setConfig({
          msaa: q.msaa,
          ao: q.ao,
          aoScale: q.aoScale,
          planar: q.planar,
          planarScale: q.planarScale,
          bloom: q.bloom,
          bloomScale: q.bloomScale,
        });
      }
    }
    if (this.materials) {
      if (lite) {
        this.materials.floorReflectionUniforms.uReflStrength.value = 0;
        this.materials.floorReflectionUniforms.tRefl.value = null;
      }
    }
    this.syncBeams(q);
    if (this.csm) {
      if (this.csmCascades !== q.cascades) {
        this.recreateCsm(q.cascades, q.shadowSize);
      } else {
        this.csm.shadowMapSize = q.shadowSize;
        for (const light of this.csm.lights) {
          if (light.shadow.mapSize.x !== q.shadowSize) {
            light.shadow.mapSize.set(q.shadowSize, q.shadowSize);
            if (light.shadow.map) {
              light.shadow.map.dispose();
              light.shadow.map = null;
            }
          }
        }
        this.csm.updateFrustums();
      }
    }
    if (lite) {
      if (this.probeTimer !== null) {
        window.clearTimeout(this.probeTimer);
        this.probeTimer = null;
      }
      if (this.probeRT) {
        this.probeRT.dispose();
        this.probeRT = null;
      }
      this.materials?.applyEnvironment(null);
      const env = this.envMaps[this.currentPreset];
      if (env && this.scene) this.scene.environment = env.texture;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = PRESETS[this.currentPreset].exposure;
      this.renderer.shadowMap.autoUpdate = true;
    } else {
      this.renderer.toneMapping = THREE.NoToneMapping;
      if (!wasLite && this.ready) this.scheduleProbe(120);
    }
    if (this.ready) {
      this.applySize();
      if (!lite && this.pipeline && !this.pipeline.isActive()) this.pipeline.setActive(true);
      if (!this.xrActive) {
        if (this.csm) this.csm.update();
        if (this.beams) this.beams.sun.update(this.renderer, this.scene, this.sunDir);
      }
    }
  }

  private applySize(): void {
    if (!this.camera) return;
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const q = QUALITY[this.resolvedQuality];
    const maxDpr = Math.min(q.maxDpr, q.pixelCap);
    const baseDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const pixelRatio = Math.max(q.lite ? 0.4 : 0.62, baseDpr * this.renderScale);
    if (
      this.sizeApplied &&
      width === this.width &&
      height === this.height &&
      Math.abs(pixelRatio - this.pixelRatio) < 0.002
    ) {
      return;
    }
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.pipeline?.setSize(this.width, this.height, this.pixelRatio);
    this.sizeApplied = true;
  }

  // ============================================================
  // Preset cahaya & lingkungan dinamis
  // ============================================================
  setPreset(id: PresetId): void {
    if (id === this.currentPreset) return;
    if (!this.ready) {
      this.currentPreset = id;
      return;
    }
    this.applyPreset(id, false);
  }

  getPreset(): PresetId {
    return this.currentPreset;
  }

  private applyPreset(id: PresetId, initial: boolean): void {
    this.currentPreset = id;
    const p = PRESETS[id];
    this.ensureEnvMap(id);
    const env = this.envMaps[id];
    if (env) {
      this.scene.environment = env.texture;
      this.scene.environmentIntensity = p.envIntensity;
      this.scene.environmentRotation.set(0, p.envRotation, 0);
    } else {
      this.scene.environmentIntensity = p.envIntensity;
      this.scene.environmentRotation.set(0, p.envRotation, 0);
      this.loadEnvMapAsync(id);
    }
    this.sunDir.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    if (this.csm) {
      this.csm.lightDirection.copy(this.sunDir);
      for (const light of this.csm.lights) {
        light.color.set(p.sunColor);
        light.intensity = p.sunIntensity;
        light.shadow.bias = p.sunShadow;
      }
      this.csm.updateFrustums();
    }
    this.sceneData.applyPracticalPreset(p);
    this.updateClock(new Date(), true);
    if (this.beams) {
      this.beams.setPreset(p.beamColor, p.beamStrength);
      (this.beams.material.uniforms.uSunDir.value as THREE.Vector3).copy(this.sunDir);
    }
    this.renderer.toneMappingExposure = p.exposure;
    this.pipeline?.setExposure(p.exposure);
    if (!initial) {
      this.renderer.toneMapping = this.xrActive || this.lite ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    }

    // Peta bayangan matahari untuk ray-marched beams
    if (this.beams && this.sceneData) {
      this.beams.sun.update(this.renderer, this.scene, this.sunDir);
    }
    // Reflection probe lokal dinamis (hanya desktop non-hemat, dijadwalkan agar tidak memblokir)
    if (!initial && this.pmrem && !this.xrActive && !this.lite) {
      this.scheduleProbe(80);
    }
    this.options.onPresetApplied?.(id);
  }

  private refreshProbe(): void {
    if (this.lite || this.xrActive || this.disposed) return;
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const rt = new THREE.WebGLCubeRenderTarget(128, {
      type: THREE.HalfFloatType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const cubeCam = new THREE.CubeCamera(0.05, 30, rt);
    cubeCam.position.set(0.35, 1.48, -0.2);
    cubeCam.children.forEach((child) => {
      const cam = child as THREE.CubeCamera['children'][number] & { layers?: THREE.Layers };
      cam.layers?.set(0);
    });
    this.scene.add(cubeCam);
    cubeCam.update(renderer, this.scene);
    this.scene.remove(cubeCam);
    const probe = this.pmrem.fromCubemap(rt.texture);
    probe.texture.name = `LocalProbe_${this.currentPreset}`;
    rt.dispose();
    this.probeRT?.dispose();
    this.probeRT = probe;
    this.materials.applyEnvironment(probe.texture);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }

  // ============================================================
  // Jam dinding & layar komputer (satu sumber waktu lokal)
  // ============================================================
  private updateClock(now: Date, forceScreen = false): void {
    this.sceneData?.wallClock?.setTime(now);
    const second = now.getSeconds();
    if (forceScreen || second !== this.lastClockSecond) {
      this.lastClockSecond = second;
      this.materials?.updateScreen(now, PRESETS[this.currentPreset].label);
      this.lastScreenParts = this.materials?.getScreenTime() ?? null;
    }
  }

  /** Snapshot untuk pengujian: status pemutaran frame video di dinding. */
  getVideoSnapshot(): {
    src: string;
    readyState: number;
    started: boolean;
    paused: boolean;
    muted: boolean;
    volume: number;
    loop: boolean;
    currentTime: number;
    duration: number;
    videoWidth: number;
    videoHeight: number;
    usingVideoTexture: boolean;
    audioBlocked: boolean;
    failed: boolean;
    error: string;
    canvasName: string | null;
    materialName: string | null;
    frameAspect: number | null;
  } {
    const base = this.frameVideo?.snapshot() ?? {
      src: '',
      readyState: 0,
      started: false,
      paused: true,
      muted: true,
      volume: 0,
      loop: true,
      currentTime: 0,
      duration: 0,
      videoWidth: 0,
      videoHeight: 0,
      usingVideoTexture: false,
      audioBlocked: false,
      failed: true,
      error: 'frame video belum dibuat',
    };
    let canvasName: string | null = null;
    let materialName: string | null = null;
    let frameAspect: number | null = null;
    if (this.frameVideoCanvas) {
      const geo = this.frameVideoCanvas.geometry as THREE.BufferGeometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const box = geo.boundingBox;
      if (box) frameAspect = (box.max.x - box.min.x) / Math.max(1e-5, box.max.y - box.min.y);
      canvasName = this.frameVideoCanvas.name;
      const mat = this.frameVideoCanvas.material as THREE.Material;
      materialName = mat?.name ?? null;
    }
    return { ...base, canvasName, materialName, frameAspect };
  }

  /**
   * Dipanggil langsung dari handler klik tombol Start: memulai video dinding dari awal.
   * withAudio=true membunyikan audio (volume 0,85); false memutar video tetap bisu.
   */
  startExperience(withAudio = true, volume = 0.85): void {
    this.frameVideo?.start({ withAudio, volume });
  }

  /** Nyalakan/matikan audio video dinding; mengembalikan status audio yang diterapkan. */
  setVideoAudio(enabled: boolean): boolean {
    this.frameVideo?.setMuted(!enabled);
    return this.isVideoAudioEnabled();
  }

  isVideoAudioEnabled(): boolean {
    const snap = this.frameVideo?.snapshot();
    return Boolean(snap && snap.started && !snap.failed && !snap.muted);
  }

  /** Snapshot untuk pengujian: memastikan jam dinding & layar memakai waktu yang sama. */
  getClockSnapshot(): {
    now: ClockTimeParts;
    wall: ClockTimeParts | null;
    screen: ClockTimeParts | null;
    screenPreset: string | null;
    match: boolean;
    wallRotations: { hour: number; minute: number; second: number } | null;
  } {
    const now = getClockParts(new Date());
    const wall = this.sceneData?.wallClock?.getParts() ?? null;
    const screen = this.lastScreenParts ?? this.materials?.getScreenTime() ?? null;
    const wallRotations = this.sceneData?.wallClock?.getRotations() ?? null;
    return {
      now,
      wall,
      screen,
      screenPreset: this.materials?.getScreenPreset() ?? null,
      match: Boolean(wall && screen && wall.hhmmss === screen.hhmmss),
      wallRotations,
    };
  }

  // ============================================================
  // Input
  // ============================================================
  setMoveInput(x: number, forward: number): void {
    this.joystick.x = clamp(x, -1, 1);
    this.joystick.y = clamp(forward, -1, 1);
  }

  /** Nonaktifkan gerak keyboard/joystick saat modal bantuan terbuka. */
  setKeyboardEnabled(enabled: boolean): void {
    this.keyboardEnabled = enabled;
    if (!enabled) {
      this.pressed.clear();
      this.joystick.x = 0;
      this.joystick.y = 0;
      this.velocity.set(0, 0);
    }
  }

  lookBy(dx: number, dy: number): void {
    if (this.xrActive || !this.ready) return;
    // Natural / inverse drag: seret ke kanan → pandangan bergerak ke kiri,
    // seret ke bawah → pandangan bergerak ke atas (dan sebaliknya).
    this.yaw += dx * ROOM.lookSensitivity;
    this.pitch = clamp(this.pitch + dy * ROOM.lookSensitivity, -1.05, 0.95);
    this.camera.rotation.x = this.pitch;
  }

  private handleKey(e: KeyboardEvent, down: boolean): void {
    if (!this.ready || !this.keyboardEnabled) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      return;
    }
    const key = e.key.toLowerCase();
    const tracked = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];
    if (!tracked.includes(key)) return;
    if (down) {
      e.preventDefault();
      this.pressed.add(key);
    } else {
      this.pressed.delete(key);
    }
  }

  private keyboardInput(): { strafe: number; forward: number } {
    const p = this.pressed;
    const forward = (p.has('w') || p.has('arrowup') ? 1 : 0) - (p.has('s') || p.has('arrowdown') ? 1 : 0);
    const strafe = (p.has('d') || p.has('arrowright') ? 1 : 0) - (p.has('a') || p.has('arrowleft') ? 1 : 0);
    return { strafe, forward };
  }

  recenter(): void {
    if (!this.ready) return;
    if (this.xrActive) {
      const xrCam = this.renderer.xr.getCamera();
      xrCam.getWorldPosition(this.tmpV1);
      xrCam.getWorldDirection(this.tmpV2);
      const headYaw = yawFromForward(this.tmpV2.x, this.tmpV2.z);
      const targetYaw = yawLookAt(ROOM.spawn.x, ROOM.spawn.z, ROOM.spawn.targetX, ROOM.spawn.targetZ);
      this.rotateRigAroundHead(angleDelta(headYaw, targetYaw));
      xrCam.getWorldPosition(this.tmpV1);
      this.rig.position.x += ROOM.spawn.x - this.tmpV1.x;
      this.rig.position.z += ROOM.spawn.z - this.tmpV1.z;
      this.rig.updateMatrixWorld(true);
      this.velocity.set(0, 0);
      return;
    }
    this.rig.position.set(ROOM.spawn.x, 0, ROOM.spawn.z);
    this.yaw = yawLookAt(ROOM.spawn.x, ROOM.spawn.z, ROOM.spawn.targetX, ROOM.spawn.targetZ);
    this.rig.rotation.y = this.yaw;
    this.pitch = ROOM.spawn.pitch;
    this.camera.position.set(0, ROOM.eyeHeight, 0);
    this.camera.rotation.set(this.pitch, 0, 0);
    this.velocity.set(0, 0);
    this.rig.updateMatrixWorld(true);
  }

  private rotateRigAroundHead(deltaYaw: number): void {
    const xrCam = this.renderer.xr.getCamera();
    xrCam.getWorldPosition(this.tmpV1);
    const headX = this.tmpV1.x;
    const headZ = this.tmpV1.z;
    const ox = headX - this.rig.position.x;
    const oz = headZ - this.rig.position.z;
    const c = Math.cos(deltaYaw);
    const s = Math.sin(deltaYaw);
    // Rotasi Three.js: x' = x cos + z sin, z' = -x sin + z cos (untuk sumbu Y)
    const nx = ox * c + oz * s;
    const nz = -ox * s + oz * c;
    this.rig.rotation.y += deltaYaw;
    this.rig.position.x += ox - nx;
    this.rig.position.z += oz - nz;
    this.rig.updateMatrixWorld(true);
  }

  // ============================================================
  // Loop utama
  // ============================================================
  private lastStatsWindowStartReset(): void {
    const now = performance.now();
    this.statsWindowStart = now;
    this.frameCounter = 0;
    this.frameMsAccum = 0;
    this.realFrameMsAccum = 0;
  }

  private frame(timeMs: number): void {
    if (!this.ready || this.disposed || this.contextLost) return;
    const now = performance.now();
    const rawFrameMs = this.lastTime > 0 ? timeMs - this.lastTime : 16.7;
    const dt = this.lastTime > 0 ? Math.min(0.05, Math.max(0.0001, rawFrameMs / 1000)) : 0.016;
    const maxFps = this.xrActive ? 0 : QUALITY[this.resolvedQuality].maxFps;
    if (maxFps > 0 && this.lastRenderTime > 0 && timeMs - this.lastRenderTime < 1000 / maxFps - 1.5) {
      return;
    }
    this.lastTime = timeMs;
    this.lastRenderTime = timeMs;
    this.realFrameMsAccum += Math.min(250, Math.max(0, rawFrameMs));
    this.elapsed += dt;

    this.renderer.info.reset();
    this.updateClock(new Date());

    let inputStrafe = 0;
    let inputForward = 0;
    let speed = ROOM.desktopSpeed;

    if (this.xrActive) {
      const xrInput = this.readXrInput();
      inputStrafe = xrInput.strafe;
      inputForward = xrInput.forward;
      speed = ROOM.vrSpeed;
    } else {
      const kb = this.keyboardEnabled ? this.keyboardInput() : { strafe: 0, forward: 0 };
      inputStrafe = kb.strafe + this.joystick.x;
      inputForward = kb.forward + this.joystick.y;
      const mag = Math.hypot(inputStrafe, inputForward);
      if (mag > 1) {
        inputStrafe /= mag;
        inputForward /= mag;
      }
    }

    // Arah gerak: desktop memakai yaw rig; XR memakai arah pandang kepala
    let fwdX: number;
    let fwdZ: number;
    if (this.xrActive) {
      const xrCam = this.renderer.xr.getCamera();
      xrCam.getWorldDirection(this.tmpV1);
      if (Math.hypot(this.tmpV1.x, this.tmpV1.z) > 0.05) {
        fwdX = this.tmpV1.x;
        fwdZ = this.tmpV1.z;
      } else {
        const f = forwardFromYaw(this.rig.rotation.y);
        fwdX = f.x;
        fwdZ = f.z;
      }
    } else {
      const f = forwardFromYaw(this.yaw);
      fwdX = f.x;
      fwdZ = f.z;
    }
    const dir = moveDirection(fwdX, fwdZ, inputForward, inputStrafe);
    const targetVx = dir.x * speed;
    const targetVz = dir.z * speed;
    this.velocity.x = damp(this.velocity.x, targetVx, 11, dt);
    this.velocity.y = damp(this.velocity.y, targetVz, 11, dt);
    if (Math.abs(this.velocity.x) > 0.002 || Math.abs(this.velocity.y) > 0.002) {
      const candidate = { x: this.rig.position.x + this.velocity.x * dt, z: this.rig.position.z + this.velocity.y * dt };
      const resolved = resolvePlayer(candidate, ROOM.playerRadius, COLLIDERS, ROOM.bounds);
      this.rig.position.x = resolved.x;
      this.rig.position.z = resolved.z;
    }

    // Terapkan rotasi desktop
    if (!this.xrActive) {
      this.rig.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
    }
    this.rig.updateMatrixWorld(true);

    if (this.xrActive) {
      this.csm.camera = this.camera;
      this.csm.update();
      this.beams?.update(this.elapsed);
      this.sceneData.setHalosVisible(true);
      if (this.beams) this.beams.dustMaterial.uniforms.uPointScale.value = 3.0;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = PRESETS[this.currentPreset].exposure * 0.86;
      this.renderer.render(this.scene, this.camera);
    } else if (this.lite) {
      // Mode hemat: tanpa pipeline pasca-proses, tone-map ACES langsung ke kanvas.
      this.csm.update();
      this.beams?.update(this.elapsed);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = PRESETS[this.currentPreset].exposure;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    } else {
      this.csm.update();
      this.beams?.update(this.elapsed);
      if (this.beams) this.beams.dustMaterial.uniforms.uPointScale.value = 4.9 * this.pixelRatio;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.pipeline.render(this.elapsed);
    }

    this.afterFrame(timeMs, now, dt);
  }

  private afterFrame(_timeMs: number, now: number, _dt: number): void {
    this.frameCounter++;
    this.frameIndex++;
    if (now - this.statsWindowStart >= 500) {
      const elapsedSec = (now - this.statsWindowStart) / 1000;
      this.fps = this.frameCounter / Math.max(elapsedSec, 1e-3);
      // Gunakan durasi frame nyata (tidak di-clamp 50 ms) agar frame drop berat terdeteksi.
      const avgMs = this.realFrameMsAccum / Math.max(1, this.frameCounter);
      this.frameMsAccum = this.realFrameMsAccum;
      const stats: EngineStats = {
        fps: Math.round(this.fps),
        frameMs: Number(avgMs.toFixed(2)),
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        preset: this.currentPreset,
        quality: this.qualitySetting,
        resolvedQuality: this.resolvedQuality,
        pixelRatio: Number(this.pixelRatio.toFixed(2)),
        renderScale: Number(this.renderScale.toFixed(2)),
        xrActive: this.xrActive,
      };
      this.options.onStats?.(stats);

      // Adaptasi resolusi (desktop, setelah pemanasan singkat)
      const qCurrent = QUALITY[this.resolvedQuality];
      if (this.adaptive && !this.xrActive && this.frameIndex > (qCurrent.lite ? 45 : 120) && elapsedSec > 0.35) {
        this.scaleSamples.push(avgMs);
        if (this.scaleSamples.length > 3) this.scaleSamples.shift();
        const med = [...this.scaleSamples].sort((a, b) => a - b)[Math.floor(this.scaleSamples.length / 2)];
        const budget = qCurrent.maxFps > 0 ? 1000 / qCurrent.maxFps + 8 : this.resolvedQuality === 'high' ? 20 : 26;
        const minScale = qCurrent.lite ? 0.4 : 0.5;
        const nowMs = performance.now();
        if (med > budget && this.renderScale > minScale && nowMs - this.lastScaleChange > 2000) {
          this.renderScale = Math.max(minScale, this.renderScale - 0.1);
          this.lastScaleChange = nowMs;
          this.goodWindows = 0;
          this.scaleSamples = [];
          this.applySize();
        } else if (med < budget * 0.58 && this.renderScale < 1 && nowMs - this.lastScaleChange > 4000) {
          this.goodWindows++;
          if (this.goodWindows >= 3) {
            this.renderScale = Math.min(1, this.renderScale + 0.06);
            this.lastScaleChange = nowMs;
            this.goodWindows = 0;
            this.scaleSamples = [];
            this.applySize();
          }
        } else {
          this.goodWindows = 0;
        }
      }
      this.lastStatsWindowStartReset();
    }
  }

  // ============================================================
  // WebXR
  // ============================================================
  private async detectXrSupport(): Promise<void> {
    if (typeof navigator === 'undefined' || !('xr' in navigator) || !navigator.xr) {
      this.xrSupported = false;
      this.xrReason = 'WebXR tidak tersedia di peramban ini. Gunakan Chrome/Edge desktop dengan headset, Quest Browser, atau WebXR Emulator melalui HTTPS.';
      this.emitXrState();
      return;
    }
    try {
      const ok = await navigator.xr.isSessionSupported('immersive-vr');
      this.xrSupported = ok;
      this.xrReason = ok
        ? ''
        : 'Tidak ada headset VR yang terdeteksi. Sambungkan headset WebXR atau gunakan WebXR Emulator, lalu muat ulang.';
    } catch (err) {
      this.xrSupported = false;
      this.xrReason = 'Izin WebXR tidak dapat diperiksa di peramban ini. Pastikan halaman dibuka lewat HTTPS.';
    }
    this.emitXrState();
  }

  private emitXrState(): void {
    this.options.onXrState?.({
      supported: this.xrSupported,
      active: this.xrActive,
      busy: this.xrBusy,
      reason: this.xrReason,
      referenceSpace: this.xrRefSpace,
    });
  }

  async enterVr(): Promise<void> {
    if (this.xrActive || this.xrBusy) return;
    if (!this.ready) throw new Error('Ruang belum selesai dimuat.');
    if (!navigator.xr) {
      throw new Error('WebXR tidak tersedia. Buka halaman melalui HTTPS di peramban yang mendukung WebXR.');
    }
    if (this.xrSupported === false) {
      throw new Error(this.xrReason || 'Headset VR tidak terdeteksi.');
    }
    this.xrBusy = true;
    this.emitXrState();
    const snapshot: DesktopSnapshot = {
      rigPos: this.rig.position.clone(),
      rigYaw: this.yaw,
      cameraPos: this.camera.position.clone(),
      cameraQuat: this.camera.quaternion.clone(),
      pitch: this.pitch,
    };
    this.xrSnapshot = snapshot;
    this.velocity.set(0, 0);
    try {
      await this.openXrSession('local-floor');
    } catch (firstError) {
      const name = (firstError as DOMException)?.name ?? '';
      const canFallback = name !== 'NotAllowedError' && name !== 'SecurityError' && name !== 'InvalidStateError';
      if (canFallback) {
        try {
          await this.openXrSession('local');
        } catch (secondError) {
          this.xrBusy = false;
          this.xrRefSpace = null;
          this.emitXrState();
          throw new Error(this.describeXrError(secondError));
        }
      } else {
        this.xrBusy = false;
        this.xrRefSpace = null;
        this.emitXrState();
        throw new Error(this.describeXrError(firstError));
      }
    }
  }

  private describeXrError(err: unknown): string {
    const name = (err as DOMException)?.name ?? '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Izin masuk mode VR ditolak atau diblokir. Pastikan halaman memakai HTTPS dan headset sudah terhubung.';
    }
    if (name === 'NotSupportedError') return 'Perangkat ini tidak mendukung sesi immersive-vr.';
    if (name === 'InvalidStateError') return 'Sesi VR lain sedang aktif. Tutup sesi tersebut lalu coba lagi.';
    return 'Gagal memulai mode VR. Periksa koneksi headset dan izin WebXR.';
  }

  private async openXrSession(refType: 'local-floor' | 'local'): Promise<void> {
    this.pendingRefSpace = refType;
    this.renderer.xr.setReferenceSpaceType(refType);
    this.renderer.xr.setFoveation(1.0);
    this.renderer.xr.setFramebufferScaleFactor(1.0);
    const optional = refType === 'local-floor' ? ['local-floor', 'bounded-floor', 'layers'] : ['local', 'layers'];
    const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: optional });
    try {
      await this.renderer.xr.setSession(session);
    } catch (err) {
      try {
        await session.end();
      } catch {
        /* noop */
      }
      throw err;
    }
  }

  async exitVr(): Promise<void> {
    const session = this.renderer.xr.getSession();
    if (!session) return;
    try {
      await session.end();
    } catch {
      /* noop */
    }
  }

  private handleXrSessionStart(): void {
    const localFallback = this.pendingRefSpace === 'local';
    this.xrRefSpace = this.pendingRefSpace;
    this.xrBusy = false;
    this.xrActive = true;
    const snap = this.xrSnapshot;
    // Serahkan rig ke WebXR: origin lantai berada di posisi pemain saat ini.
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.identity();
    this.camera.rotation.set(0, 0, 0);
    if (snap) {
      this.rig.rotation.y = snap.rigYaw;
      this.rig.position.set(snap.rigPos.x, localFallback ? ROOM.eyeHeight : 0, snap.rigPos.z);
    } else {
      this.rig.position.y = localFallback ? ROOM.eyeHeight : 0;
    }
    this.camera.layers.enable(6);
    this.sceneData.setHalosVisible(true);
    for (const c of this.controllers) {
      c.visible = true;
      c.traverse((child) => {
        if ((child as THREE.Line).isLine) child.visible = true;
      });
    }
    for (const g of this.controllerGrips) g.visible = true;
    this.renderer.shadowMap.autoUpdate = true;
    this.yaw = this.rig.rotation.y;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = PRESETS[this.currentPreset].exposure * 0.86;
    this.materials.floorReflectionUniforms.uReflStrength.value = 0;
    if (this.beams) {
      this.beams.setSteps(XR_SETTINGS.beamSteps);
      this.beams.dustMaterial.uniforms.uPointScale.value = 3.8;
    }
    // Peta bayangan lebih ringan untuk XR
    const xrShadowSize = this.lite
      ? Math.min(XR_SETTINGS.shadowSize, QUALITY[this.resolvedQuality].shadowSize)
      : XR_SETTINGS.shadowSize;
    this.csm.shadowMapSize = xrShadowSize;
    for (const light of this.csm.lights) {
      if (light.shadow.mapSize.x !== xrShadowSize) {
        light.shadow.mapSize.set(xrShadowSize, xrShadowSize);
        if (light.shadow.map) {
          light.shadow.map.dispose();
          light.shadow.map = null;
        }
      }
    }
    if (this.beams) {
      this.beams.sun.update(this.renderer, this.scene, this.sunDir);
      this.beams.material.uniforms.uStrength.value = PRESETS[this.currentPreset].beamStrength * 0.55;
      this.beams.dustMaterial.uniforms.uIntensity.value = 0.5;
      this.beams.dustMaterial.uniforms.uPointScale.value = 3.0;
    }
    this.rig.updateMatrixWorld(true);
    this.emitXrState();
  }

  private handleXrSessionEnd(): void {
    this.xrActive = false;
    this.xrBusy = false;
    this.xrRefSpace = null;
    const snap = this.xrSnapshot;
    this.xrSnapshot = null;
    this.camera.layers.disable(6);
    this.sceneData.setHalosVisible(false);
    for (const c of this.controllers) c.visible = false;
    for (const g of this.controllerGrips) g.visible = false;
    for (const l of this.controllerLines) l.visible = false;
    // Kembalikan kamera ke kontrol desktop di posisi XZ terakhir
    this.rig.position.y = 0;
    this.yaw = this.rig.rotation.y;
    this.pitch = snap?.pitch ?? ROOM.spawn.pitch;
    this.camera.position.set(0, ROOM.eyeHeight, 0);
    this.camera.rotation.set(this.pitch, 0, 0);
    this.camera.quaternion.setFromEuler(this.camera.rotation);
    this.velocity.set(0, 0);
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.toneMapping = this.lite ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.materials.floorReflectionUniforms.uReflStrength.value = this.lite ? 0 : 0.36;
    this.applyQuality(this.qualitySetting, false);
    this.applySize();
    // Sun occluder & probe kembali ke kualitas desktop
    if (this.beams) {
      this.beams.setPreset(PRESETS[this.currentPreset].beamColor, PRESETS[this.currentPreset].beamStrength);
      this.beams.update(this.elapsed);
      this.beams.dustMaterial.uniforms.uIntensity.value = 0.95;
      this.beams.sun.update(this.renderer, this.scene, this.sunDir);
    }
    this.csm.update();
    if (!this.lite) this.refreshProbe();
    this.pipeline.setExposure(PRESETS[this.currentPreset].exposure);
    this.lastTime = 0;
    this.emitXrState();
  }

  private setupControllers(): void {
    this.controllerFactory = new XRControllerModelFactory();
    this.controllerFactory.setPath('/webxr/profiles');
    for (let i = 0; i < 2; i++) {
      const ray = this.renderer.xr.getController(i);
      ray.visible = false;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xffe0b8, transparent: true, opacity: 0.45, depthTest: true });
      const line = new THREE.Line(lineGeo, lineMat);
      line.scale.z = 1.1;
      line.visible = false;
      ray.add(line);
      this.rig.add(ray);
      this.controllers.push(ray);
      this.controllerLines.push(line);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.visible = false;
      // Penanda kecil bila profil controller tidak tersedia
      const marker = new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.008, 10, 22),
        new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.4, metalness: 0.5 }),
      );
      marker.rotation.x = Math.PI / 2;
      marker.name = 'ControllerFallbackMarker';
      grip.add(marker);
      grip.add(this.controllerFactory.createControllerModel(grip));
      this.rig.add(grip);
      this.controllerGrips.push(grip);

      ray.addEventListener('connected', (event) => this.onControllerConnected(event as unknown as { data?: XRInputSource }, ray, grip, i));
      grip.addEventListener('disconnected', () => {
        grip.visible = false;
      });
    }
  }

  private onControllerConnected(event: { data?: XRInputSource }, ray: THREE.Group, grip: THREE.Group, index: number): void {
    const data = event.data;
    const handedness = data?.handedness ?? 'none';
    ray.visible = this.xrActive;
    ray.userData.handedness = handedness;
    ray.userData.index = index;
    grip.visible = this.xrActive;
    const line = ray.children.find((c) => (c as THREE.Line).isLine) as THREE.Line | undefined;
    if (line) line.visible = this.xrActive;
  }

  private readXrInput(): { strafe: number; forward: number } {
    const session = this.renderer.xr.getSession();
    if (!session) return { strafe: 0, forward: 0 };
    let moveX = 0;
    let moveY = 0;
    let turnX = 0;
    let recenter = false;
    let exit = false;
    const sources = session.inputSources;
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      const gp = src.gamepad;
      if (!gp) continue;
      const axes = gp.axes;
      let ax = 0;
      let ay = 0;
      const hasStick = axes.length >= 4;
      if (hasStick) {
        ax = axes[2] ?? 0;
        ay = axes[3] ?? 0;
      }
      if ((Math.abs(ax) < 0.01 && Math.abs(ay) < 0.01) || !hasStick) {
        ax = axes[0] ?? 0;
        ay = axes[1] ?? 0;
      }
      const handed = src.handedness;
      const isLeft = handed === 'left' || (handed !== 'right' && i === 0);
      if (isLeft) {
        moveX += ax;
        moveY += -ay;
      } else {
        turnX += ax;
      }
      if (gp.buttons[3]?.pressed) recenter = true;
      if (gp.buttons[5]?.pressed) exit = true;
    }
    const move = applyDeadzone(clamp(moveX, -1, 1), clamp(moveY, -1, 1), 0.16);
    const turn = applyDeadzone(clamp(turnX, -1, 1), 0, 0.24).x;
    if (Math.abs(turn) > 0.62 && !this.prevSnap) {
      const delta = -Math.sign(turn) * ROOM.snapTurnAngle;
      this.rotateRigAroundHead(delta);
      this.prevSnap = true;
      this.pulseHaptics(0.35, 28);
    } else if (Math.abs(turn) < 0.28) {
      this.prevSnap = false;
    }
    if (recenter && !this.prevRecenter) this.recenter();
    this.prevRecenter = recenter;
    if (exit && !this.prevExit) void this.exitVr();
    this.prevExit = exit;
    return { strafe: move.x, forward: move.y };
  }

  private pulseHaptics(intensity: number, durationMs: number): void {
    const session = this.renderer.xr.getSession();
    if (!session) return;
    for (const src of session.inputSources) {
      const actuator = (src.gamepad as unknown as { hapticActuators?: Array<{ pulse?: (i: number, d: number) => Promise<boolean> }> })?.hapticActuators?.[0];
      try {
        void actuator?.pulse?.(intensity, durationMs)?.catch(() => undefined);
      } catch {
        /* noop */
      }
    }
  }

  // ============================================================
  // Debug & pembersihan
  // ============================================================
  getDebugState(): Record<string, unknown> {
    return {
      ready: this.ready,
      preset: this.currentPreset,
      quality: this.qualitySetting,
      resolvedQuality: this.resolvedQuality,
      x: Number(this.rig.position.x.toFixed(3)),
      y: Number(this.rig.position.y.toFixed(3)),
      z: Number(this.rig.position.z.toFixed(3)),
      yaw: Number(this.rig.rotation.y.toFixed(3)),
      pitch: Number(this.pitch.toFixed(3)),
      xrActive: this.xrActive,
      xrBusy: this.xrBusy,
      xrSupported: this.xrSupported,
      xrReason: this.xrReason,
      pixelRatio: Number(this.pixelRatio.toFixed(3)),
      renderScale: Number(this.renderScale.toFixed(3)),
      fps: this.fps,
      drawCalls: this.renderer?.info.render.calls ?? 0,
      triangles: this.renderer?.info.render.triangles ?? 0,
      forcePreset: (id: PresetId) => this.setPreset(id),
      forceQuality: (q: QualityId) => this.setQuality(q),
      recenter: () => this.recenter(),
      clock: () => this.getClockSnapshot(),
      video: () => this.getVideoSnapshot(),
      startExperience: (withAudio = true) => this.startExperience(withAudio),
      setVideoAudio: (enabled: boolean) => this.setVideoAudio(enabled),
      look: (dx: number, dy: number) => this.lookBy(dx, dy),
      enterVr: () => this.enterVr(),
      exitVr: () => this.exitVr(),
      probe: () => {
        try {
          this.refreshProbe();
          return 'ok';
        } catch (e) {
          return String(e);
        }
      },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    if (this.probeTimer !== null) window.clearTimeout(this.probeTimer);
    this.resizeTimer = null;
    this.probeTimer = null;
    if (this.renderer) {
      this.renderer.xr.removeEventListener('sessionstart', this.onXrSessionStart);
      this.renderer.xr.removeEventListener('sessionend', this.onXrSessionEnd);
      this.renderer.setAnimationLoop(null);
      this.renderer.xr.setSession(null).catch(() => undefined);
    }
    this.frameVideo?.dispose();
    this.frameVideo = null;
    this.frameVideoCanvas = null;
    this.beams?.dispose();
    this.beams = null;
    if (this.csm) {
      this.csm.remove();
      for (const light of this.csm.lights) {
        light.shadow.map?.dispose();
        light.dispose();
      }
      this.csm.dispose();
    }
    this.pipeline?.dispose();
    this.pmrem?.dispose();
    for (const rt of Object.values(this.envMaps)) rt?.dispose();
    this.envMaps = {};
    if (this.hdrs) {
      for (const hdr of Object.values(this.hdrs)) hdr?.dispose();
      this.hdrs = null;
    }
    this.envLoading.clear();
    this.probeRT?.dispose();
    this.probeRT = null;
    this.sceneData?.dispose();
    if (this.scene) {
      this.scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const mat of mats) {
          if (!mat) continue;
          for (const value of Object.values(mat)) {
            if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
          }
          mat.dispose();
        }
      });
      this.scene.clear();
    }
    this.renderer?.dispose();
  }
}
