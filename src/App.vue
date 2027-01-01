<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import HelpDialog from './components/HelpDialog.vue';
import LoadingScreen from './components/LoadingScreen.vue';
import MoveJoystick from './components/MoveJoystick.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import StartScreen from './components/StartScreen.vue';
import TopBar from './components/TopBar.vue';
import {
  AUDIO_STORAGE_KEY,
  PRESETS,
  PRESET_STORAGE_KEY,
  QUALITY_POLICY_KEY,
  QUALITY_STORAGE_KEY,
  ROOM,
  type PresetId,
  type QualityId,
  type ResolvedQuality,
} from './three/config';
import { RoomEngine, type EngineStats, type XrState } from './three/RoomEngine';

type Phase = 'loading' | 'intro' | 'ready' | 'error';

const canvasRef = ref<HTMLCanvasElement | null>(null);
const joystickRef = ref<InstanceType<typeof MoveJoystick> | null>(null);

const phase = ref<Phase>('loading');
const progress = ref(0);
const progressLabel = ref('Menyiapkan ruang kerja');
const errorMessage = ref<string | null>(null);

const preset = ref<PresetId>(ROOM.defaultPreset);
const quality = ref<QualityId>(ROOM.defaultQuality);
const audioInitial = ref(true);
const audioOn = ref(true);
const settingsOpen = ref(false);
const helpOpen = ref(false);
const dragging = ref(false);
const coarse = ref(false);
const toast = ref<string | null>(null);
let toastTimer: number | null = null;

const stats = reactive({
  fps: 0,
  frameMs: 0,
  drawCalls: 0,
  triangles: 0,
  resolvedQuality: 'high' as ResolvedQuality,
  pixelRatio: 1,
  renderScale: 1,
});

const xr = reactive<XrState>({
  supported: null,
  active: false,
  busy: false,
  reason: '',
  referenceSpace: null,
});

let engine: RoomEngine | null = null;
let lookPointer: number | null = null;
let lookLastX = 0;
let lookLastY = 0;
let appKeyHandler: ((e: KeyboardEvent) => void) | null = null;

const presetLabel = computed(() => PRESETS[preset.value].label);

function readInitialSettings(): { preset: PresetId; quality: QualityId; adaptive: boolean; audio: boolean } {
  const params = new URLSearchParams(window.location.search);
  const presetMap: Record<string, PresetId> = {
    sore: 'golden',
    golden: 'golden',
    pagi: 'morning',
    morning: 'morning',
    siang: 'midday',
    midday: 'midday',
  };
  const qMap: Record<string, QualityId> = { auto: 'auto', otomatis: 'auto', high: 'high', tinggi: 'high', balanced: 'balanced', seimbang: 'balanced', hemat: 'hemat', low: 'hemat', lowpower: 'hemat' };
  let p: PresetId = ROOM.defaultPreset;
  let q: QualityId = ROOM.defaultQuality;
  try {
    const storedP = window.localStorage.getItem(PRESET_STORAGE_KEY);
    const storedQ = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    const policyVersion = window.localStorage.getItem(QUALITY_POLICY_KEY);
    if (storedP && storedP in PRESETS) p = storedP as PresetId;
    if (storedQ && ['auto', 'high', 'balanced', 'hemat'].includes(storedQ)) q = storedQ as QualityId;
    const mobileLike =
      (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      Math.min(window.innerWidth, window.innerHeight) < 720;
    if (mobileLike && policyVersion === null) {
      // Migrasi sekali: ponsel yang sebelumnya tersimpan "seimbang/tinggi" dialihkan ke otomatis (hemat).
      q = 'auto';
      window.localStorage.setItem(QUALITY_STORAGE_KEY, 'auto');
      window.localStorage.setItem(QUALITY_POLICY_KEY, '1');
    }
  } catch {
    /* penyimpanan lokal mungkin diblokir */
  }
  const urlP = params.get('preset')?.toLowerCase();
  if (urlP && presetMap[urlP]) p = presetMap[urlP];
  const urlQ = params.get('quality')?.toLowerCase();
  if (urlQ && qMap[urlQ]) q = qMap[urlQ];
  const adaptive = !params.has('fixed');
  let audio = true;
  try {
    audio = window.localStorage.getItem(AUDIO_STORAGE_KEY) !== 'off';
  } catch {
    /* noop */
  }
  return { preset: p, quality: q, adaptive, audio };
}

function persistSetting(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* noop */
  }
}

function showToast(message: string, duration = 2800): void {
  toast.value = message;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.value = null;
    toastTimer = null;
  }, duration);
}

async function boot(): Promise<void> {
  phase.value = 'loading';
  errorMessage.value = null;
  progress.value = 0;
  progressLabel.value = 'Menyiapkan ruang kerja';
  await nextTick();
  const canvas = canvasRef.value;
  if (!canvas) {
    errorMessage.value = 'Kanvas 3D tidak dapat dibuat.';
    phase.value = 'error';
    return;
  }

  coarse.value = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const initial = readInitialSettings();
  preset.value = initial.preset;
  quality.value = initial.quality;
  audioInitial.value = initial.audio;
  audioOn.value = initial.audio;

  const params = new URLSearchParams(window.location.search);
  const debug = params.has('debug') || params.has('test') || import.meta.env.DEV;

  engine = new RoomEngine({
    canvas,
    initialPreset: initial.preset,
    initialQuality: initial.quality,
    adaptive: initial.adaptive,
    debug,
    onProgress: (fraction, label) => {
      progress.value = fraction;
      progressLabel.value = label;
    },
    onXrState: (state) => {
      Object.assign(xr, state);
      if (state.active) {
        settingsOpen.value = false;
        helpOpen.value = false;
        engine?.setKeyboardEnabled(true);
        joystickRef.value?.reset();
        dragging.value = false;
        lookPointer = null;
      }
    },
    onStats: (s: EngineStats) => {
      stats.fps = s.fps;
      stats.frameMs = s.frameMs;
      stats.drawCalls = s.drawCalls;
      stats.triangles = s.triangles;
      stats.resolvedQuality = s.resolvedQuality;
      stats.pixelRatio = s.pixelRatio;
      stats.renderScale = s.renderScale;
    },
    onContextLost: (message) => {
      errorMessage.value = message;
      phase.value = 'error';
      engine?.setKeyboardEnabled(false);
    },
  });

  if (debug) {
    (window as unknown as { __ROOM_DEBUG__?: unknown }).__ROOM_DEBUG__ = {
      state: () => engine?.getDebugState(),
      engine: () => engine,
    };
  }

  try {
    await engine.init();
    // Beri waktu dua frame agar frame pertama benar-benar terlukis sebelum overlay memudar.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    progress.value = 1;
    engine.setKeyboardEnabled(false);
    phase.value = 'intro';
  } catch (err) {
    console.error('[Ruang Kerja] gagal inisialisasi:', err);
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat menyiapkan ruang 3D.';
    errorMessage.value = message;
    phase.value = 'error';
  }
}

function retry(): void {
  window.location.reload();
}

async function toggleVr(): Promise<void> {
  if (!engine) return;
  if (xr.active) {
    await engine.exitVr();
    return;
  }
  if (xr.busy) return;
  settingsOpen.value = false;
  helpOpen.value = false;
  try {
    await engine.enterVr();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Mode VR tidak dapat dimulai.';
    showToast(message, 5200);
  }
}

function onJoystick(x: number, forward: number): void {
  engine?.setMoveInput(x, forward);
}

function selectPreset(id: PresetId): void {
  if (!engine || id === preset.value) return;
  engine.setPreset(id);
  preset.value = id;
  persistSetting(PRESET_STORAGE_KEY, id);
  showToast(`Cahaya ${PRESETS[id].label} aktif · ${PRESETS[id].caption.toLowerCase()}`, 3000);
}

function selectQuality(q: QualityId): void {
  if (!engine || q === quality.value) return;
  engine.setQuality(q);
  quality.value = q;
  persistSetting(QUALITY_STORAGE_KEY, q);
  const labels: Record<QualityId, string> = { auto: 'Otomatis', high: 'Tinggi', balanced: 'Seimbang', hemat: 'Hemat' };
  showToast(`Kualitas grafis: ${labels[q]}`);
}

function recenter(): void {
  if (!engine) return;
  engine.recenter();
  showToast('Kembali ke titik awal');
}

/** Dipanggil langsung dari klik tombol Start; audio video diputar dalam gesture yang sama. */
function startExperience(withAudio: boolean): void {
  if (!engine || phase.value !== 'intro') return;
  engine.startExperience(withAudio);
  audioOn.value = withAudio;
  persistSetting(AUDIO_STORAGE_KEY, withAudio ? 'on' : 'off');
  phase.value = 'ready';
  engine.setKeyboardEnabled(true);
  window.setTimeout(() => {
    if (!engine) return;
    if (withAudio && !engine.isVideoAudioEnabled()) {
      audioOn.value = false;
      persistSetting(AUDIO_STORAGE_KEY, 'off');
      showToast('Peramban memblokir suara video. Aktifkan lewat Pengaturan atau tekan M.', 5200);
    }
  }, 450);
}

function toggleAudio(): void {
  if (!engine || phase.value !== 'ready' || xr.active) return;
  const next = !audioOn.value;
  const actual = engine.setVideoAudio(next);
  audioOn.value = actual;
  persistSetting(AUDIO_STORAGE_KEY, actual ? 'on' : 'off');
  showToast(actual ? 'Suara video diaktifkan' : 'Suara video dibisukan');
}

function toggleSettings(): void {
  settingsOpen.value = !settingsOpen.value;
  if (settingsOpen.value) helpOpen.value = false;
}

function openHelp(): void {
  helpOpen.value = true;
  settingsOpen.value = false;
  joystickRef.value?.reset();
  engine?.setKeyboardEnabled(false);
}

function closePanels(): void {
  settingsOpen.value = false;
  helpOpen.value = false;
  engine?.setKeyboardEnabled(true);
}

// ---------- Drag untuk melihat (desktop & sentuh) ----------
function onCanvasPointerDown(e: PointerEvent): void {
  if (phase.value !== 'ready' || xr.active) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (lookPointer !== null) return;
  const canvas = canvasRef.value;
  if (!canvas) return;
  lookPointer = e.pointerId;
  lookLastX = e.clientX;
  lookLastY = e.clientY;
  dragging.value = true;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* noop */
  }
}

function onCanvasPointerMove(e: PointerEvent): void {
  if (lookPointer !== e.pointerId) return;
  const dx = e.clientX - lookLastX;
  const dy = e.clientY - lookLastY;
  lookLastX = e.clientX;
  lookLastY = e.clientY;
  engine?.lookBy(dx, dy);
}

function onCanvasPointerUp(e: PointerEvent): void {
  if (lookPointer !== e.pointerId) return;
  try {
    canvasRef.value?.releasePointerCapture(e.pointerId);
  } catch {
    /* noop */
  }
  lookPointer = null;
  dragging.value = false;
}

onMounted(() => {
  appKeyHandler = (e: KeyboardEvent) => {
    if (phase.value !== 'ready') return;
    if (e.key === 'Escape') {
      closePanels();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    if (xr.active) return;
    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      e.preventDefault();
      if (helpOpen.value) closePanels();
      else openHelp();
      return;
    }
    if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!helpOpen.value) toggleAudio();
      return;
    }
    if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!settingsOpen.value && !helpOpen.value) recenter();
    }
  };
  window.addEventListener('keydown', appKeyHandler);
  void boot();
});

onBeforeUnmount(() => {
  if (appKeyHandler) window.removeEventListener('keydown', appKeyHandler);
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  engine?.dispose();
  engine = null;
  delete (window as unknown as { __ROOM_DEBUG__?: unknown }).__ROOM_DEBUG__;
});
</script>

<template>
  <main class="app" :data-phase="phase" :class="{ 'is-ready': phase === 'ready', 'is-dragging': dragging, 'is-xr': xr.active }">
    <canvas
      ref="canvasRef"
      class="viewport"
      aria-label="Ruang kantor minimalis 3D. Drag untuk melihat sekeliling, gunakan W A S D atau joystick untuk bergerak."
      @pointerdown="onCanvasPointerDown"
      @pointermove="onCanvasPointerMove"
      @pointerup="onCanvasPointerUp"
      @pointercancel="onCanvasPointerUp"
      @lostpointercapture="onCanvasPointerUp"
      @contextmenu.prevent
    />

    <div class="viewport-shade" aria-hidden="true" />

    <template v-if="phase === 'ready' && !xr.active">
      <TopBar
        :preset-label="presetLabel"
        :fps="stats.fps"
        :xr-active="xr.active"
        :xr-busy="xr.busy"
        :xr-supported="xr.supported"
        :xr-reason="xr.reason"
        :settings-open="settingsOpen"
        @vr="toggleVr"
        @settings="toggleSettings"
        @help="openHelp"
      />

      <MoveJoystick ref="joystickRef" @move="onJoystick" />

      <div class="hint-chip" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="6.5" y="3.5" width="11" height="17" rx="5.5" />
          <path d="M12 7v3.6" />
        </svg>
        <span>{{ coarse ? 'Seret kanvas untuk melihat sekeliling' : 'Drag kanvas untuk melihat sekeliling' }}</span>
      </div>

      <div class="room-caption" aria-hidden="true">
        <span class="room-caption-strong">{{ presetLabel }}</span>
        <span class="room-caption-dot" />
        <span>Kantor Japandi 8 × 5,6 m</span>
        <span class="room-caption-dot" />
        <span>{{ stats.resolvedQuality === 'high' ? 'HDR · Tinggi' : stats.resolvedQuality === 'balanced' ? 'HDR · Seimbang' : 'Hemat' }}</span>
      </div>

      <SettingsPanel
        :open="settingsOpen"
        :preset="preset"
        :quality="quality"
        :resolved-quality="stats.resolvedQuality"
        :fps="stats.fps"
        :xr-active="xr.active"
        :audio-on="audioOn"
        @close="settingsOpen = false"
        @select-preset="selectPreset"
        @select-quality="selectQuality"
        @recenter="recenter"
        @toggle-audio="toggleAudio"
      />

      <HelpDialog :open="helpOpen" @close="closePanels" />

      <Transition name="fade">
        <div v-if="toast" class="toast" role="status" aria-live="polite">{{ toast }}</div>
      </Transition>
    </template>

    <StartScreen :visible="phase === 'intro'" :initial-audio="audioInitial" @start="startExperience" />

    <LoadingScreen
      :visible="phase === 'loading' || phase === 'error'"
      :progress="progress"
      :label="progressLabel"
      :error="errorMessage"
      @retry="retry"
    />
  </main>
</template>

<style scoped>
.app {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #17130f;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.viewport {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
  touch-action: none;
  outline: none;
}
.app.is-dragging .viewport {
  cursor: grabbing;
}
.app.is-xr .viewport {
  cursor: default;
}

.viewport-shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 5;
  background:
    linear-gradient(180deg, rgba(18, 13, 9, 0.42) 0%, rgba(18, 13, 9, 0.08) 16%, rgba(18, 13, 9, 0) 30%),
    linear-gradient(0deg, rgba(16, 12, 8, 0.5) 0%, rgba(16, 12, 8, 0.12) 17%, rgba(16, 12, 8, 0) 34%);
  opacity: 0;
  transition: opacity 1.2s var(--ease);
}
.app.is-ready .viewport-shade {
  opacity: 1;
}

.hint-chip {
  position: absolute;
  left: 50%;
  bottom: max(26px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  z-index: 18;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 15px;
  border-radius: 999px;
  background: rgba(24, 20, 16, 0.5);
  border: 1px solid rgba(255, 240, 220, 0.13);
  color: rgba(247, 240, 230, 0.82);
  font-size: 11.5px;
  font-weight: 550;
  letter-spacing: 0.015em;
  white-space: nowrap;
  backdrop-filter: blur(14px) saturate(1.1);
  -webkit-backdrop-filter: blur(14px) saturate(1.1);
  pointer-events: none;
}

.room-caption {
  position: absolute;
  right: max(26px, env(safe-area-inset-right));
  bottom: max(32px, env(safe-area-inset-bottom));
  z-index: 18;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: rgba(247, 240, 230, 0.75);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  text-shadow: 0 1px 12px rgba(10, 7, 4, 0.7);
  pointer-events: none;
}
.room-caption-strong {
  color: rgba(255, 246, 234, 0.96);
  font-weight: 750;
}
.room-caption-dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgba(247, 240, 230, 0.5);
}

.toast {
  position: absolute;
  left: 50%;
  bottom: max(82px, calc(env(safe-area-inset-bottom) + 68px));
  transform: translateX(-50%);
  z-index: 40;
  max-width: min(520px, calc(100vw - 32px));
  padding: 11px 18px;
  border-radius: 14px;
  background: rgba(24, 20, 16, 0.88);
  border: 1px solid rgba(255, 236, 214, 0.16);
  color: var(--cream);
  font-size: 12.5px;
  font-weight: 550;
  line-height: 1.45;
  text-align: center;
  box-shadow: 0 20px 44px -18px rgba(8, 5, 3, 0.85);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  pointer-events: none;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.28s var(--ease), transform 0.28s var(--ease);
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}

@media (max-width: 980px) {
  .hint-chip {
    display: none;
  }
  .room-caption {
    right: max(16px, env(safe-area-inset-right));
    bottom: max(20px, env(safe-area-inset-bottom));
    font-size: 9.5px;
    gap: 7px;
  }
  .room-caption span:nth-last-child(-n + 2) {
    display: none;
  }
}

@media (max-width: 640px) {
  .room-caption {
    display: none;
  }
  .toast {
    bottom: max(162px, calc(env(safe-area-inset-bottom) + 150px));
    font-size: 12px;
  }
  .app :deep(.toast) {
    left: 50%;
  }
}

/* Toast transition transform harus tetap mempertahankan translateX(-50%) */
.toast.fade-enter-from,
.toast.fade-leave-to {
  transform: translate(-50%, 6px);
}
.toast.fade-enter-active,
.toast.fade-leave-active {
  transition: opacity 0.28s var(--ease), transform 0.28s var(--ease);
}
</style>
