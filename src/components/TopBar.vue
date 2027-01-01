<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  presetLabel: string;
  fps: number;
  xrActive: boolean;
  xrBusy: boolean;
  xrSupported: boolean | null;
  xrReason: string;
  settingsOpen: boolean;
}>();

defineEmits<{
  (e: 'vr'): void;
  (e: 'settings'): void;
  (e: 'help'): void;
}>();

const vrTitle = computed(() => {
  if (props.xrActive) return 'Keluar dari mode VR';
  if (props.xrBusy) return 'Menyiapkan sesi VR…';
  if (props.xrSupported === false) return props.xrReason || 'WebXR tidak tersedia di peramban ini';
  return 'Masuk mode VR (WebXR)';
});
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 36 36" fill="none">
          <rect x="1" y="1" width="34" height="34" rx="10" stroke="currentColor" stroke-opacity=".22" />
          <path d="M9 25V11h4.2l4.8 6.4L22.8 11H27v14h-4v-8.2L18 23.3 13 16.8V25H9Z" fill="currentColor" />
          <circle cx="27.5" cy="9.5" r="2.3" fill="#d08a49" />
        </svg>
      </span>
      <span class="brand-text">
        <span class="brand-name">Ruang Kerja</span>
        <span class="brand-sub">Virtual office · {{ presetLabel }}</span>
      </span>
    </div>

    <div class="topbar-actions">
      <div class="perf-chip" aria-hidden="true">
        <span class="perf-dot" />
        <span>{{ fps > 0 ? `${fps} fps` : 'memuat' }}</span>
      </div>

      <button class="icon-btn" type="button" aria-label="Buka bantuan" title="Bantuan (?)" @click="$emit('help')">
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.4 9.2a2.7 2.7 0 1 1 4.1 2.3c-.9.5-1.5 1-1.5 2" />
          <circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none" />
        </svg>
      </button>

      <button
        class="icon-btn"
        :class="{ 'is-active': settingsOpen }"
        type="button"
        aria-label="Buka pengaturan"
        :aria-expanded="settingsOpen"
        title="Pengaturan"
        @click="$emit('settings')"
      >
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10M4 12h4M12 12h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
          <circle cx="10" cy="12" r="2" />
        </svg>
      </button>

      <button
        class="vr-btn"
        :class="{ 'is-active': xrActive, 'is-busy': xrBusy, 'is-unsupported': xrSupported === false && !xrActive }"
        type="button"
        :aria-pressed="xrActive"
        :title="vrTitle"
        :disabled="xrBusy"
        @click="$emit('vr')"
      >
        <svg class="vr-icon" viewBox="0 0 28 20" width="24" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
          <path d="M3.2 4.5h21.6a1.7 1.7 0 0 1 1.7 1.7v7.6a1.7 1.7 0 0 1-1.7 1.7h-5.6l-2.6-3.2h-5.2l-2.6 3.2H3.2a1.7 1.7 0 0 1-1.7-1.7V6.2a1.7 1.7 0 0 1 1.7-1.7Z" />
          <circle cx="8.2" cy="9.8" r="2" />
          <circle cx="19.8" cy="9.8" r="2" />
        </svg>
        <span class="vr-copy">
          <span class="vr-label">Mode VR</span>
          <span class="vr-state">{{ xrActive ? 'AKTIF' : xrBusy ? 'MENYIAPKAN' : 'OFF' }}</span>
        </span>
        <span class="vr-indicator" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: max(20px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) 0 max(24px, env(safe-area-inset-left));
  pointer-events: none;
  z-index: 20;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px 8px 9px;
  border-radius: 18px;
  background: var(--glass);
  border: 1px solid rgba(255, 252, 246, 0.55);
  box-shadow: var(--shadow-soft);
  backdrop-filter: blur(18px) saturate(1.15);
  -webkit-backdrop-filter: blur(18px) saturate(1.15);
  pointer-events: auto;
  color: var(--ink);
}

.brand-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--ink);
}
.brand-mark svg {
  width: 100%;
  height: 100%;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.1;
}
.brand-name {
  font-family: var(--font-serif);
  font-size: 23px;
  letter-spacing: 0.005em;
  color: var(--ink);
}
.brand-sub {
  margin-top: 3px;
  font-size: 10.5px;
  font-weight: 650;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--ink-soft);
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: auto;
}

.perf-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 42px;
  padding: 0 14px;
  border-radius: 999px;
  background: rgba(24, 20, 16, 0.5);
  border: 1px solid rgba(255, 240, 220, 0.12);
  color: rgba(250, 241, 228, 0.82);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  font-variant-numeric: tabular-nums;
}
.perf-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a8c594;
  box-shadow: 0 0 10px rgba(168, 197, 148, 0.8);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--glass);
  border: 1px solid rgba(255, 252, 246, 0.55);
  color: var(--ink);
  box-shadow: var(--shadow-soft);
  backdrop-filter: blur(18px) saturate(1.15);
  -webkit-backdrop-filter: blur(18px) saturate(1.15);
  transition: background 0.2s var(--ease), transform 0.2s var(--ease), color 0.2s var(--ease);
}
.icon-btn:hover {
  background: var(--glass-strong);
  transform: translateY(-1px);
}
.icon-btn.is-active {
  background: var(--ink);
  color: var(--cream);
  border-color: transparent;
}

.vr-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 16px 0 14px;
  margin-left: 4px;
  border-radius: 999px;
  background: var(--glass-dark-strong);
  border: 1px solid rgba(255, 236, 212, 0.16);
  color: var(--cream);
  box-shadow: 0 16px 40px -18px rgba(10, 7, 4, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(18px) saturate(1.1);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  transition: transform 0.2s var(--ease), background 0.25s var(--ease), border-color 0.25s var(--ease), box-shadow 0.25s var(--ease);
}
.vr-btn:hover {
  transform: translateY(-1px);
  background: rgba(20, 16, 12, 0.94);
  border-color: rgba(241, 189, 131, 0.5);
}
.vr-btn:active {
  transform: translateY(0) scale(0.985);
}
.vr-btn.is-unsupported {
  color: rgba(246, 239, 228, 0.78);
}
.vr-btn.is-active {
  background: linear-gradient(135deg, #d59556, #b06d36);
  border-color: rgba(255, 241, 222, 0.38);
  color: #1c140d;
  box-shadow: 0 14px 34px -14px rgba(208, 138, 73, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.32);
}
.vr-btn.is-busy {
  opacity: 0.72;
  cursor: progress;
}
.vr-icon {
  flex: none;
}
.vr-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.06;
  text-align: left;
}
.vr-label {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.01em;
}
.vr-state {
  margin-top: 3px;
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.16em;
  opacity: 0.72;
}
.vr-indicator {
  width: 7px;
  height: 7px;
  margin-left: 2px;
  border-radius: 50%;
  background: rgba(246, 239, 228, 0.28);
  box-shadow: inset 0 0 0 1px rgba(246, 239, 228, 0.25);
  transition: background 0.2s, box-shadow 0.2s;
}
.vr-btn.is-active .vr-indicator {
  background: #2b1b0e;
  box-shadow: 0 0 0 3px rgba(43, 27, 14, 0.16);
}

@media (max-width: 900px) {
  .topbar {
    padding: max(14px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) 0 max(14px, env(safe-area-inset-left));
  }
  .perf-chip {
    display: none;
  }
  .brand {
    padding: 6px 12px 6px 7px;
    border-radius: 16px;
  }
  .brand-mark {
    width: 31px;
    height: 31px;
  }
  .brand-name {
    font-size: 20px;
  }
  .brand-sub {
    font-size: 9.5px;
  }
}

@media (max-width: 560px) {
  .brand-sub {
    display: none;
  }
  .brand {
    padding: 5px 12px 5px 6px;
  }
  .icon-btn {
    width: 40px;
    height: 40px;
  }
  .topbar-actions {
    gap: 6px;
  }
  .vr-btn {
    height: 42px;
    padding: 0 12px 0 11px;
    gap: 7px;
  }
  .vr-label {
    display: none;
  }
  .vr-state {
    margin-top: 0;
    font-size: 9.5px;
  }
  .vr-indicator {
    display: none;
  }
}
</style>
