<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  visible: boolean;
  progress: number;
  label: string;
  error: string | null;
}>();

defineEmits<{ (e: 'retry'): void }>();

const pct = computed(() => Math.max(0, Math.min(100, Math.round(props.progress * 100))));
</script>

<template>
  <Transition name="loader">
    <section v-if="visible" class="loader" role="status" aria-live="polite">
      <div class="loader-glow loader-glow-a" aria-hidden="true" />
      <div class="loader-glow loader-glow-b" aria-hidden="true" />
      <div class="loader-grain" aria-hidden="true" />

      <header class="loader-top">
        <div class="loader-brand">
          <span class="loader-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <rect x="1" y="1" width="34" height="34" rx="10" stroke="currentColor" stroke-opacity=".24" />
              <path d="M9 25V11h4.2l4.8 6.4L22.8 11H27v14h-4v-8.2L18 23.3 13 16.8V25H9Z" fill="currentColor" />
              <circle cx="27.5" cy="9.5" r="2.3" fill="#d08a49" />
            </svg>
          </span>
          <span>Ruang Kerja</span>
        </div>
        <span class="loader-tag">Virtual Office · 2027</span>
      </header>

      <div class="loader-main">
        <template v-if="!error">
          <p class="loader-eyebrow">Kantor minimalis · pengalaman imersif</p>
          <h1 class="loader-title">Ruang yang tenang<br /><em>untuk bekerja.</em></h1>
          <p class="loader-copy">
            Cahaya sore, parket hangat, dan sudut-sudut yang sengaja dikosongkan. Jelajahi dengan keyboard,
            joystick, atau headset VR.
          </p>

          <div class="loader-progress">
            <div class="loader-track" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
              <span class="loader-fill" :style="{ width: `${pct}%` }" />
            </div>
            <div class="loader-meta">
              <span class="loader-label">{{ label || 'Menyiapkan ruang…' }}</span>
              <span class="loader-pct">{{ pct }}<small>%</small></span>
            </div>
          </div>
        </template>

        <template v-else>
          <p class="loader-eyebrow">Terjadi kendala</p>
          <h1 class="loader-title">Ruang belum bisa<br /><em>dibuka.</em></h1>
          <p class="loader-copy">{{ error }}</p>
          <div class="loader-error-actions">
            <button class="retry-btn" type="button" @click="$emit('retry')">Coba muat ulang</button>
            <span class="loader-hint">Pastikan WebGL 2 aktif dan halaman dibuka lewat HTTPS.</span>
          </div>
        </template>
      </div>

      <footer class="loader-foot">
        <div class="loader-pills">
          <span>WebXR</span>
          <span>Three.js r188</span>
          <span>MCP Sculta</span>
          <span>Poly Haven CC0</span>
        </div>
        <span class="loader-foot-note">Gunakan Chrome, Edge, atau Quest Browser terbaru</span>
      </footer>
    </section>
  </Transition>
</template>

<style scoped>
.loader {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  padding: max(26px, env(safe-area-inset-top)) max(42px, env(safe-area-inset-right)) max(26px, env(safe-area-inset-bottom))
    max(42px, env(safe-area-inset-left));
  background: #e9e1d3;
  color: var(--ink);
}

.loader-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(10px);
  pointer-events: none;
}
.loader-glow-a {
  width: 74vw;
  height: 74vw;
  right: -24vw;
  top: -32vw;
  background: radial-gradient(circle, rgba(255, 214, 160, 0.85), rgba(233, 225, 211, 0) 66%);
}
.loader-glow-b {
  width: 62vw;
  height: 62vw;
  left: -26vw;
  bottom: -34vw;
  background: radial-gradient(circle, rgba(168, 146, 120, 0.5), rgba(233, 225, 211, 0) 68%);
}
.loader-grain {
  position: absolute;
  inset: 0;
  opacity: 0.42;
  mix-blend-mode: multiply;
  pointer-events: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.27 0 0 0 0 0.22 0 0 0 0 0.16 0 0 0 0.22 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

.loader-top,
.loader-main,
.loader-foot {
  position: relative;
  z-index: 1;
}

.loader-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.loader-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-serif);
  font-size: 24px;
  letter-spacing: 0.005em;
}
.loader-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
}
.loader-mark svg {
  width: 100%;
  height: 100%;
}
.loader-tag {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.19em;
  text-transform: uppercase;
  color: var(--ink-soft);
}

.loader-main {
  width: min(660px, 100%);
  margin: 0 auto;
  padding: 16px 0 12px;
  text-align: center;
}
.loader-eyebrow {
  margin: 0 0 18px;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--amber-deep);
}
.loader-title {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(52px, 8.6vw, 104px);
  line-height: 0.93;
  letter-spacing: -0.025em;
  color: var(--ink);
}
.loader-title em {
  font-style: italic;
  color: #9a6b42;
}
.loader-copy {
  width: min(470px, 100%);
  margin: 26px auto 0;
  font-size: 15px;
  line-height: 1.65;
  font-weight: 500;
  color: var(--ink-soft);
}

.loader-progress {
  width: min(410px, 88%);
  margin: 38px auto 0;
}
.loader-track {
  position: relative;
  height: 3px;
  border-radius: 999px;
  background: rgba(38, 30, 22, 0.13);
  overflow: hidden;
}
.loader-fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
  background: linear-gradient(90deg, #b47743, #d99a5c);
  transition: width 0.5s var(--ease);
  box-shadow: 0 0 18px rgba(208, 138, 73, 0.55);
}
.loader-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-top: 12px;
}
.loader-label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ink-soft);
  text-align: left;
}
.loader-pct {
  font-family: var(--font-serif);
  font-size: 28px;
  line-height: 1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.loader-pct small {
  margin-left: 1px;
  font-family: var(--font-sans);
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-soft);
}

.loader-error-actions {
  margin-top: 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.retry-btn {
  padding: 13px 24px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--cream);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.02em;
  transition: transform 0.2s var(--ease), background 0.2s;
}
.retry-btn:hover {
  transform: translateY(-1px);
  background: #342a21;
}
.loader-hint {
  font-size: 12px;
  color: var(--ink-soft);
}

.loader-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  flex-wrap: wrap;
}
.loader-pills {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}
.loader-pills span {
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: rgba(255, 251, 244, 0.38);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--ink-soft);
}
.loader-foot-note {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--ink-faint);
}

.loader-leave-active {
  transition: opacity 0.85s var(--ease), transform 0.85s var(--ease), filter 0.85s var(--ease);
}
.loader-leave-to {
  opacity: 0;
  transform: scale(1.025);
  filter: blur(6px);
  pointer-events: none;
}

@media (max-width: 700px) {
  .loader {
    padding: max(18px, env(safe-area-inset-top)) 22px max(18px, env(safe-area-inset-bottom));
  }
  .loader-tag {
    display: none;
  }
  .loader-copy {
    font-size: 13.5px;
    margin-top: 20px;
  }
  .loader-progress {
    margin-top: 30px;
  }
  .loader-foot {
    justify-content: center;
  }
  .loader-foot-note {
    display: none;
  }
  .loader-pills {
    justify-content: center;
  }
  .loader-pills span:nth-child(n + 4) {
    display: none;
  }
}
</style>
