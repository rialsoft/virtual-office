<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';

const props = defineProps<{
  visible: boolean;
  initialAudio: boolean;
}>();

const emit = defineEmits<{
  (e: 'start', withAudio: boolean): void;
}>();

const audioEnabled = ref(props.initialAudio);
const startBtn = ref<HTMLButtonElement | null>(null);
const starting = ref(false);

function begin(): void {
  if (starting.value) return;
  starting.value = true;
  emit('start', audioEnabled.value);
}

onMounted(() => {
  nextTick(() => startBtn.value?.focus({ preventScroll: true }));
});
</script>

<template>
  <Transition name="start">
    <section v-if="visible" class="start-screen" role="dialog" aria-modal="true" aria-labelledby="start-title">
      <div class="start-veil" aria-hidden="true" />
      <div class="start-glow start-glow-a" aria-hidden="true" />
      <div class="start-glow start-glow-b" aria-hidden="true" />

      <header class="start-top">
        <div class="start-brand">
          <span class="start-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <rect x="1" y="1" width="34" height="34" rx="10" stroke="currentColor" stroke-opacity=".3" />
              <path d="M9 25V11h4.2l4.8 6.4L22.8 11H27v14h-4v-8.2L18 23.3 13 16.8V25H9Z" fill="currentColor" />
              <circle cx="27.5" cy="9.5" r="2.3" fill="#e6a460" />
            </svg>
          </span>
          <span>Ruang Kerja</span>
        </div>
        <span class="start-tag">Virtual Office · WebXR</span>
      </header>

      <div class="start-main">
        <div class="start-copy">
          <p class="start-eyebrow">Siap dijelajahi</p>
          <h1 id="start-title" class="start-title">Ruang yang tenang,<br /><em>siap Anda masuki.</em></h1>
          <p class="start-lead">
            Kantor minimalis dengan cahaya sore, jam dinding hidup, layar monitor, dan frame video di dinding.
            Aktifkan suara untuk mendengarkan videonya, lalu jelajahi ruang dengan keyboard, joystick, atau headset VR.
          </p>

          <div class="start-actions">
            <button ref="startBtn" class="start-btn" type="button" :disabled="starting" @click="begin">
              <span class="start-btn-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                  <path d="M8.4 5.2c0-.9 1-1.5 1.8-1l9.4 6.1c.7.5.7 1.5 0 2l-9.4 6.1c-.8.5-1.8-.1-1.8-1V5.2Z" />
                </svg>
              </span>
              <span class="start-btn-copy">
                <strong>Mulai Menjelajah</strong>
                <small>Masuk ke ruang 3D</small>
              </span>
              <svg class="start-btn-arrow" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h13M13 6.5 18.5 12 13 17.5" />
              </svg>
            </button>

            <button
              class="audio-switch"
              type="button"
              role="switch"
              :aria-checked="audioEnabled"
              aria-label="Suara video frame dinding"
              @click="audioEnabled = !audioEnabled"
            >
              <span class="audio-icon" :class="{ 'is-off': !audioEnabled }" aria-hidden="true">
                <svg v-if="audioEnabled" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 9.8v4.4h3.4l4.4 3.7V6.1L7.4 9.8H4Z" />
                  <path d="M15.3 9.2a4 4 0 0 1 0 5.6M17.9 6.6a7.6 7.6 0 0 1 0 10.8" />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 9.8v4.4h3.4l4.4 3.7V6.1L7.4 9.8H4Z" />
                  <path d="m15.8 9.4 4.7 5.2m0-5.2-4.7 5.2" />
                </svg>
              </span>
              <span class="audio-text">
                <strong>Suara video</strong>
                <small>{{ audioEnabled ? 'Aktif · audio frame dinding diputar' : 'Bisu · video tetap berjalan tanpa suara' }}</small>
              </span>
              <span class="switch-track" :class="{ 'is-on': audioEnabled }" aria-hidden="true">
                <span class="switch-thumb" />
              </span>
            </button>
          </div>

          <p class="start-note">
            Gunakan headphone untuk pengalaman terbaik. Suara bisa dibisukan kapan saja lewat <strong>Pengaturan</strong> atau tombol <kbd>M</kbd>.
          </p>
        </div>

        <aside class="start-card" aria-label="Sorotan ruang">
          <span class="start-card-kicker">Di dalam ruang</span>
          <ul>
            <li>
              <span class="card-index">01</span>
              <div>
                <strong>Frame video dengan audio</strong>
                <small>Frame lanskap di dinding depan memutar <em>frame-video.mp4</em> dari awal, lengkap dengan suaranya.</small>
              </div>
            </li>
            <li>
              <span class="card-index">02</span>
              <div>
                <strong>Jam &amp; layar hidup</strong>
                <small>Jam dinding analog dan layar monitor mengikuti waktu lokal perangkat yang sama.</small>
              </div>
            </li>
            <li>
              <span class="card-index">03</span>
              <div>
                <strong>Jelajahi ruang &amp; mode VR</strong>
                <small>WASD atau joystick di desktop; tombol <em>Mode VR</em> untuk masuk sesi WebXR immersive-vr.</small>
              </div>
            </li>
          </ul>
        </aside>
      </div>

      <footer class="start-foot">
        <span>Tekan <kbd>Enter</kbd> pada tombol untuk memulai</span>
        <span>Poly Haven CC0 · Sculta · Three.js r188</span>
      </footer>
    </section>
  </Transition>
</template>

<style scoped>
.start-screen {
  position: fixed;
  inset: 0;
  z-index: 85;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 24px;
  overflow: hidden;
  padding: max(24px, env(safe-area-inset-top)) max(44px, env(safe-area-inset-right)) max(22px, env(safe-area-inset-bottom))
    max(44px, env(safe-area-inset-left));
  color: #f7efe3;
  background: #1b1410;
  isolation: isolate;
}
.start-veil {
  position: absolute;
  inset: 0;
  z-index: -3;
  background:
    radial-gradient(120% 90% at 85% 15%, rgba(224, 144, 82, 0.34), transparent 56%),
    linear-gradient(115deg, rgba(15, 11, 8, 0.93) 0%, rgba(22, 16, 12, 0.78) 46%, rgba(21, 15, 11, 0.58) 100%);
  backdrop-filter: blur(20px) saturate(1.08);
  -webkit-backdrop-filter: blur(20px) saturate(1.08);
}
.start-glow {
  position: absolute;
  z-index: -2;
  border-radius: 50%;
  pointer-events: none;
  filter: blur(8px);
}
.start-glow-a {
  width: 60vw;
  height: 60vw;
  right: -22vw;
  top: -26vw;
  background: radial-gradient(circle, rgba(240, 169, 106, 0.32), rgba(240, 169, 106, 0) 65%);
}
.start-glow-b {
  width: 52vw;
  height: 52vw;
  left: -24vw;
  bottom: -32vw;
  background: radial-gradient(circle, rgba(120, 92, 66, 0.38), rgba(120, 92, 66, 0) 68%);
}

.start-top,
.start-main,
.start-foot {
  position: relative;
  z-index: 1;
}

.start-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}
.start-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-serif);
  font-size: 26px;
  letter-spacing: 0.005em;
}
.start-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
}
.start-mark svg {
  width: 100%;
  height: 100%;
}
.start-tag {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.19em;
  text-transform: uppercase;
  color: rgba(247, 239, 227, 0.62);
}

.start-main {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(290px, 0.8fr);
  align-items: center;
  gap: clamp(28px, 5vw, 72px);
  width: min(1200px, 100%);
  margin: 0 auto;
  padding: 6px 0;
}

.start-copy {
  min-width: 0;
}
.start-eyebrow {
  margin: 0 0 16px;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: #f1bd83;
}
.start-title {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(46px, 6vw, 88px);
  line-height: 0.95;
  letter-spacing: -0.022em;
  color: #fbf4e9;
}
.start-title em {
  font-style: italic;
  color: #f0b77c;
}
.start-lead {
  max-width: 560px;
  margin: 24px 0 0;
  font-size: 15px;
  line-height: 1.68;
  font-weight: 500;
  color: rgba(247, 239, 227, 0.8);
}

.start-actions {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 30px;
}

.start-btn {
  display: inline-flex;
  align-items: center;
  gap: 13px;
  min-height: 64px;
  padding: 8px 22px 8px 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, #fbf2e4, #ecd9be);
  color: #20170f;
  border: 1px solid rgba(255, 250, 242, 0.8);
  box-shadow: 0 22px 44px -20px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.75);
  transition: transform 0.22s var(--ease), box-shadow 0.22s var(--ease), filter 0.22s var(--ease);
}
.start-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  filter: brightness(1.03);
  box-shadow: 0 28px 52px -20px rgba(0, 0, 0, 0.8), 0 0 0 4px rgba(241, 189, 131, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.8);
}
.start-btn:active:not(:disabled) {
  transform: translateY(0) scale(0.985);
}
.start-btn:disabled {
  opacity: 0.7;
  cursor: progress;
}
.start-btn-icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 50%;
  background: linear-gradient(140deg, #d69554, #b36c35);
  color: #1c130c;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 6px 14px -6px rgba(80, 40, 10, 0.6);
}
.start-btn-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.12;
  text-align: left;
}
.start-btn-copy strong {
  font-size: 15px;
  font-weight: 750;
  letter-spacing: 0.005em;
}
.start-btn-copy small {
  margin-top: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: rgba(32, 23, 15, 0.64);
}
.start-btn-arrow {
  margin-left: 6px;
  opacity: 0.6;
  transition: transform 0.22s var(--ease);
}
.start-btn:hover .start-btn-arrow {
  transform: translateX(3px);
  opacity: 0.9;
}

.audio-switch {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  min-height: 64px;
  padding: 9px 14px 9px 13px;
  border-radius: 18px;
  background: rgba(34, 26, 20, 0.6);
  border: 1px solid rgba(255, 232, 205, 0.18);
  color: #f7efe3;
  text-align: left;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  transition: background 0.2s var(--ease), border-color 0.2s var(--ease), transform 0.2s var(--ease);
}
.audio-switch:hover {
  background: rgba(48, 37, 29, 0.72);
  border-color: rgba(241, 189, 131, 0.45);
  transform: translateY(-1px);
}
.audio-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(241, 189, 131, 0.16);
  color: #f1bd83;
  transition: background 0.2s, color 0.2s;
}
.audio-icon.is-off {
  background: rgba(247, 239, 227, 0.08);
  color: rgba(247, 239, 227, 0.55);
}
.audio-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
  min-width: 0;
}
.audio-text strong {
  font-size: 12.5px;
  font-weight: 700;
}
.audio-text small {
  margin-top: 4px;
  font-size: 10.5px;
  font-weight: 500;
  color: rgba(247, 239, 227, 0.62);
  white-space: nowrap;
}
.switch-track {
  position: relative;
  flex: none;
  width: 42px;
  height: 24px;
  margin-left: 4px;
  border-radius: 999px;
  background: rgba(247, 239, 227, 0.18);
  border: 1px solid rgba(247, 239, 227, 0.16);
  transition: background 0.22s var(--ease), border-color 0.22s;
}
.switch-track.is-on {
  background: linear-gradient(135deg, #d69554, #b36c35);
  border-color: rgba(255, 232, 205, 0.35);
}
.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fbf4e9;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
  transition: transform 0.22s var(--ease);
}
.switch-track.is-on .switch-thumb {
  transform: translateX(18px);
}

.start-note {
  margin: 18px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgba(247, 239, 227, 0.58);
}
.start-note strong {
  color: rgba(247, 239, 227, 0.85);
  font-weight: 650;
}

.start-card {
  padding: 24px 22px 20px;
  border-radius: 24px;
  background: rgba(28, 21, 16, 0.56);
  border: 1px solid rgba(255, 232, 205, 0.16);
  box-shadow: 0 34px 80px -36px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(22px) saturate(1.1);
  -webkit-backdrop-filter: blur(22px) saturate(1.1);
}
.start-card-kicker {
  display: block;
  margin-bottom: 14px;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: #f1bd83;
}
.start-card ul {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.start-card li {
  display: flex;
  gap: 13px;
  align-items: flex-start;
}
.card-index {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: rgba(241, 189, 131, 0.12);
  border: 1px solid rgba(241, 189, 131, 0.22);
  font-family: var(--font-serif);
  font-size: 14px;
  color: #f1bd83;
}
.start-card li strong {
  display: block;
  font-size: 13px;
  font-weight: 700;
  color: #fbf4e9;
}
.start-card li small {
  display: block;
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.58;
  color: rgba(247, 239, 227, 0.66);
}
.start-card li em {
  font-style: normal;
  color: rgba(251, 244, 233, 0.9);
}

.start-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(247, 239, 227, 0.46);
}
kbd {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  margin: 0 2px;
  border-radius: 6px;
  background: rgba(247, 239, 227, 0.1);
  border: 1px solid rgba(247, 239, 227, 0.2);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: none;
  color: rgba(251, 244, 233, 0.9);
}

.start-enter-active {
  transition: opacity 0.6s var(--ease), transform 0.6s var(--ease), filter 0.6s var(--ease);
}
.start-leave-active {
  transition: opacity 0.5s var(--ease), transform 0.5s var(--ease), filter 0.5s var(--ease);
  pointer-events: none;
}
.start-enter-from {
  opacity: 0;
  transform: scale(1.015);
}
.start-leave-to {
  opacity: 0;
  transform: scale(1.02);
  filter: blur(8px);
}

@media (max-width: 980px) {
  .start-main {
    grid-template-columns: 1fr;
    gap: 26px;
  }
  .start-card {
    display: none;
  }
  .start-lead {
    margin-top: 18px;
  }
  .start-actions {
    margin-top: 24px;
  }
}

@media (max-width: 640px) {
  .start-screen {
    padding: max(16px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom))
      max(18px, env(safe-area-inset-left));
    gap: 14px;
    overflow-y: auto;
  }
  .start-top {
    flex: none;
  }
  .start-brand {
    font-size: 21px;
  }
  .start-mark {
    width: 30px;
    height: 30px;
  }
  .start-tag {
    display: none;
  }
  .start-main {
    align-content: center;
  }
  .start-eyebrow {
    margin-bottom: 11px;
    font-size: 10px;
  }
  .start-title {
    font-size: clamp(38px, 11.5vw, 52px);
  }
  .start-lead {
    margin-top: 14px;
    font-size: 13px;
    line-height: 1.62;
  }
  .start-actions {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    margin-top: 20px;
  }
  .start-btn {
    justify-content: flex-start;
    width: 100%;
    min-height: 60px;
  }
  .start-btn-arrow {
    margin-left: auto;
  }
  .audio-switch {
    width: 100%;
    min-height: 58px;
  }
  .audio-text small {
    white-space: normal;
  }
  .switch-track {
    margin-left: auto;
  }
  .start-note {
    margin-top: 13px;
    font-size: 11px;
  }
  .start-foot {
    flex: none;
    justify-content: center;
    font-size: 9.5px;
    text-align: center;
  }
  .start-foot span:last-child {
    display: none;
  }
}
</style>
