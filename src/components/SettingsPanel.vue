<script setup lang="ts">
import { computed } from 'vue';
import { PRESET_ORDER, PRESETS, type PresetId, type QualityId, type ResolvedQuality } from '../three/config';

const props = defineProps<{
  open: boolean;
  preset: PresetId;
  quality: QualityId;
  resolvedQuality: ResolvedQuality;
  fps: number;
  xrActive: boolean;
  audioOn: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select-preset', id: PresetId): void;
  (e: 'select-quality', id: QualityId): void;
  (e: 'recenter'): void;
  (e: 'toggle-audio'): void;
}>();

const qualityOptions: Array<{ id: QualityId; label: string }> = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'high', label: 'Tinggi' },
  { id: 'balanced', label: 'Seimbang' },
  { id: 'hemat', label: 'Hemat' },
];

const activePreset = computed(() => PRESETS[props.preset]);
const resolvedLabel = computed(() =>
  props.resolvedQuality === 'high' ? 'Tinggi' : props.resolvedQuality === 'balanced' ? 'Seimbang' : 'Hemat',
);
</script>

<template>
  <Transition name="pop">
    <section v-if="open" class="panel" role="dialog" aria-label="Pengaturan ruang" @keydown.esc="emit('close')">
      <header class="panel-head">
        <div>
          <span class="panel-kicker">Preferensi</span>
          <h2 class="panel-title">Pengaturan</h2>
        </div>
        <button class="close-btn" type="button" aria-label="Tutup pengaturan" @click="emit('close')">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
            <path d="m4.5 4.5 11 11m0-11-11 11" />
          </svg>
        </button>
      </header>

      <div class="panel-section">
        <div class="section-label">
          <span>Cahaya ruangan</span>
          <span class="section-meta">{{ activePreset.label }}</span>
        </div>
        <div class="segmented three" role="group" aria-label="Preset cahaya">
          <button
            v-for="id in PRESET_ORDER"
            :key="id"
            class="seg-btn"
            :class="{ 'is-active': preset === id }"
            type="button"
            :aria-pressed="preset === id"
            :disabled="xrActive"
            @click="emit('select-preset', id)"
          >
            <span class="seg-icon" aria-hidden="true">
              <svg v-if="id === 'morning'" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 4v2.4M5.6 7.4l1.7 1.7M18.4 7.4l-1.7 1.7M2.8 13.6H5M19 13.6h2.2" />
              </svg>
              <svg v-else-if="id === 'midday'" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <path d="M3.5 18h17M5.5 18a6.5 6.5 0 0 1 13 0M12 4.2v2.6M6 7.6l1.8 1.8M18 7.6l-1.8 1.8" />
                <path d="M8 21h8" />
              </svg>
            </span>
            <span>{{ PRESETS[id].label }}</span>
          </button>
        </div>
        <p class="section-note">{{ activePreset.caption }}. IBL, bayangan, dan berkas cahaya menyesuaikan.</p>
      </div>

      <div class="panel-section">
        <div class="section-label">
          <span>Kualitas grafis</span>
          <span class="section-meta">{{ resolvedLabel }} · {{ fps > 0 ? `${fps} fps` : '—' }}</span>
        </div>
        <div class="segmented four" role="group" aria-label="Kualitas grafis">
          <button
            v-for="opt in qualityOptions"
            :key="opt.id"
            class="seg-btn compact"
            :class="{ 'is-active': quality === opt.id }"
            type="button"
            :aria-pressed="quality === opt.id"
            :disabled="xrActive"
            @click="emit('select-quality', opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
        <p class="section-note">
          Otomatis memilih <strong>Hemat</strong> untuk ponsel agar tidak berat, dan menyesuaikan resolusi bila perlu.
          Hemat mematikan efek pasca-proses &amp; bayangan berlapis. Di mode VR, pipeline beralih ke jalur stereo-safe.
        </p>
      </div>

      <div class="panel-section">
        <div class="section-label">
          <span>Audio video</span>
          <span class="section-meta">{{ audioOn ? 'Aktif' : 'Bisu' }}</span>
        </div>
        <button
          class="audio-toggle"
          :class="{ 'is-on': audioOn }"
          type="button"
          role="switch"
          :aria-checked="audioOn"
          @click="emit('toggle-audio')"
        >
          <span class="audio-toggle-icon" aria-hidden="true">
            <svg v-if="audioOn" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 9.8v4.4h3.4l4.4 3.7V6.1L7.4 9.8H4Z" />
              <path d="M15.3 9.2a4 4 0 0 1 0 5.6M17.9 6.6a7.6 7.6 0 0 1 0 10.8" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 9.8v4.4h3.4l4.4 3.7V6.1L7.4 9.8H4Z" />
              <path d="m15.8 9.4 4.7 5.2m0-5.2-4.7 5.2" />
            </svg>
          </span>
          <span class="audio-toggle-copy">
            <strong>Suara video frame dinding</strong>
            <small>{{ audioOn ? 'Sedang diputar dengan audio' : 'Video berjalan tanpa suara' }}</small>
          </span>
          <span class="mini-switch" :class="{ 'is-on': audioOn }" aria-hidden="true"><span /></span>
        </button>
        <p class="section-note">Tekan <kbd>M</kbd> untuk membisukan atau mengaktifkan suara video kapan saja.</p>
      </div>

      <div class="panel-section panel-actions">
        <button class="action-btn" type="button" :disabled="xrActive && false" @click="emit('recenter')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 11.5 12 5l8 6.5" />
            <path d="M6.5 10.5V19h11v-8.5M10 19v-4.6h4V19" />
          </svg>
          <span>Kembali ke titik awal</span>
          <kbd>R</kbd>
        </button>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.panel {
  position: absolute;
  top: max(78px, calc(env(safe-area-inset-top) + 64px));
  right: max(24px, env(safe-area-inset-right));
  z-index: 35;
  width: min(352px, calc(100vw - 28px));
  padding: 20px;
  border-radius: var(--radius-lg);
  background: var(--glass-strong);
  border: 1px solid rgba(255, 252, 246, 0.72);
  box-shadow: var(--shadow-panel);
  backdrop-filter: blur(26px) saturate(1.18);
  -webkit-backdrop-filter: blur(26px) saturate(1.18);
  color: var(--ink);
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.panel-kicker {
  display: block;
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--amber-deep);
}
.panel-title {
  margin: 3px 0 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 31px;
  line-height: 1.05;
  letter-spacing: -0.01em;
}
.close-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--ink-soft);
  background: rgba(38, 30, 22, 0.06);
  transition: background 0.2s, color 0.2s;
}
.close-btn:hover {
  background: rgba(38, 30, 22, 0.12);
  color: var(--ink);
}

.panel-section + .panel-section {
  margin-top: 17px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.section-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 9px;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink);
}
.section-meta {
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--ink-faint);
  text-transform: none;
  font-variant-numeric: tabular-nums;
}

.segmented {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: 13px;
  background: rgba(40, 31, 23, 0.075);
  border: 1px solid rgba(38, 30, 22, 0.06);
}
.segmented.four {
  grid-template-columns: repeat(4, 1fr);
}
.seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 38px;
  padding: 6px 6px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--ink-soft);
  transition: background 0.22s var(--ease), color 0.22s, box-shadow 0.22s, transform 0.15s;
}
.seg-btn:hover:not(:disabled) {
  color: var(--ink);
  background: rgba(255, 251, 244, 0.55);
}
.seg-btn.is-active {
  background: #fbf6ee;
  color: var(--ink);
  box-shadow: 0 5px 12px -6px rgba(39, 27, 16, 0.35), 0 0 0 1px rgba(50, 38, 26, 0.06);
}
.seg-btn.compact {
  min-height: 36px;
  font-size: 12px;
}
.seg-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.seg-icon {
  display: grid;
  place-items: center;
  color: var(--amber-deep);
}
.section-note {
  margin: 9px 2px 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--ink-soft);
}

.audio-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 7px 10px;
  border-radius: 12px;
  background: rgba(38, 30, 22, 0.06);
  color: var(--ink);
  text-align: left;
  transition: background 0.2s, transform 0.2s;
}
.audio-toggle:hover {
  background: rgba(38, 30, 22, 0.11);
}
.audio-toggle:active {
  transform: scale(0.99);
}
.audio-toggle-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: rgba(38, 30, 22, 0.08);
  color: var(--ink-soft);
  transition: background 0.2s, color 0.2s;
}
.audio-toggle.is-on .audio-toggle-icon {
  background: rgba(208, 138, 73, 0.18);
  color: var(--amber-deep);
}
.audio-toggle-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}
.audio-toggle-copy strong {
  font-size: 12.5px;
  font-weight: 700;
}
.audio-toggle-copy small {
  margin-top: 3px;
  font-size: 10.5px;
  font-weight: 500;
  color: var(--ink-soft);
}
.mini-switch {
  position: relative;
  flex: none;
  width: 38px;
  height: 22px;
  margin-left: auto;
  border-radius: 999px;
  background: rgba(38, 30, 22, 0.16);
  transition: background 0.22s var(--ease);
}
.mini-switch.is-on {
  background: linear-gradient(135deg, #d59556, #b06d36);
}
.mini-switch > span {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fbf6ee;
  box-shadow: 0 2px 4px rgba(38, 26, 15, 0.3);
  transition: transform 0.22s var(--ease);
}
.mini-switch.is-on > span {
  transform: translateX(16px);
}
.section-note kbd {
  display: inline-block;
  padding: 0 5px;
  border-radius: 5px;
  background: rgba(38, 30, 22, 0.08);
  border: 1px solid var(--line);
  font-family: var(--font-sans);
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-soft);
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 42px;
  padding: 0 11px;
  border-radius: 12px;
  background: rgba(38, 30, 22, 0.06);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 650;
  transition: background 0.2s, transform 0.2s;
}
.action-btn:hover {
  background: rgba(38, 30, 22, 0.11);
}
.action-btn:active {
  transform: scale(0.99);
}
.action-btn kbd {
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(255, 251, 244, 0.7);
  border: 1px solid var(--line);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
}

@media (max-width: 640px) {
  .panel {
    top: auto;
    bottom: max(12px, env(safe-area-inset-bottom));
    right: max(12px, env(safe-area-inset-right));
    left: max(12px, env(safe-area-inset-left));
    width: auto;
    max-height: min(76dvh, 640px);
    overflow-y: auto;
    padding: 18px;
  }
}
</style>
