<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import creditsData from '../data/asset-credits.json';

defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();

interface CreditEntry {
  id: string;
  name: string;
  authors: string[];
  licence: string;
  source: string;
}

const raw = creditsData as unknown as Record<string, { name?: string; authors?: Record<string, string> | string[]; licence?: string; source?: string }>;
const credits: CreditEntry[] = Object.entries(raw).map(([id, v]) => ({
  id,
  name: v.name ?? id,
  authors: Array.isArray(v.authors) ? v.authors : Object.keys(v.authors ?? {}),
  licence: v.licence ?? 'CC0',
  source: v.source ?? `https://polyhaven.com/a/${id}`,
}));

const closeBtn = ref<HTMLButtonElement | null>(null);
onMounted(() => {
  nextTick(() => closeBtn.value?.focus({ preventScroll: true }));
});
</script>

<template>
  <Transition name="modal">
    <div v-if="open" class="modal-scrim" role="presentation" @click.self="emit('close')">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <header class="modal-head">
          <div>
            <span class="modal-kicker">Panduan &amp; tentang</span>
            <h2 id="help-title" class="modal-title">Menjelajahi ruang</h2>
          </div>
          <button ref="closeBtn" class="modal-close" type="button" aria-label="Tutup bantuan" @click="emit('close')">
            <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <path d="m4.5 4.5 11 11m0-11-11 11" />
            </svg>
          </button>
        </header>

        <div class="modal-body">
          <div class="guide-grid">
            <article class="guide-card">
              <span class="guide-index">01</span>
              <h3>Keyboard &amp; mouse</h3>
              <p><kbd>W</kbd><kbd>S</kbd> atau <kbd>↑</kbd><kbd>↓</kbd> maju–mundur, <kbd>A</kbd><kbd>D</kbd> geser kiri–kanan.</p>
              <p>Drag pada kanvas untuk menoleh. <kbd>R</kbd> mengembalikan posisi ke titik awal, <kbd>M</kbd> membisukan/mengaktifkan suara video, <kbd>?</kbd> membuka bantuan ini.</p>
              <p><strong>Jam nyata.</strong> Jam dinding analog dan layar komputer mengambil waktu lokal perangkat dari satu sumber yang sama.</p>
              <p><strong>Frame video.</strong> Frame lanskap di dinding depan memutar <code>frame-video.mp4</code> lengkap dengan suaranya setelah Anda menekan <strong>Mulai Menjelajah</strong>; audio bisa dibisukan lewat <strong>Pengaturan</strong> atau tombol <kbd>M</kbd>. Frame potret di sebelahnya tetap karya seni.</p>
            </article>
            <article class="guide-card">
              <span class="guide-index">02</span>
              <h3>Joystick &amp; sentuh</h3>
              <p>Seret joystick di kiri bawah ke atas/bawah untuk maju–mundur, kiri/kanan untuk menyamping.</p>
              <p>Di ponsel, joystick dan drag kanvas bisa dipakai bersamaan dengan dua jari.</p>
            </article>
            <article class="guide-card">
              <span class="guide-index">03</span>
              <h3>Headset VR</h3>
              <p>Tekan <strong>Mode VR</strong> (default <em>OFF</em>). Thumbstick kiri untuk bergerak, thumbstick kanan untuk snap turn 30°, klik thumbstick kiri untuk recenter.</p>
              <p>Tekan tombol <kbd>B</kbd>/<kbd>Y</kbd> atau buka menu headset untuk keluar. Audio video tetap berjalan di VR dan mengikuti volume perangkat. Mode VR membutuhkan HTTPS dan peramban WebXR.</p>
            </article>
          </div>

          <section class="feature-section">
            <div class="feature-head">
              <h3>Di balik layar</h3>
              <span>Pipeline dua jalur</span>
            </div>
            <div class="feature-columns">
              <div class="feature-col">
                <h4>Desktop · HDR penuh</h4>
                <ul>
                  <li>Render target linear <strong>HalfFloat</strong> + MSAA, lalu satu tone-map ACES, sRGB, dan dither di pass akhir.</li>
                  <li><strong>Cascaded Shadow Maps</strong> 3 cascade dan <strong>SSAO multi-radius + cavity</strong> setengah resolusi.</li>
                  <li><strong>Refleksi planar</strong> untuk parket, <strong>PMREM</strong> dinamis + probe lokal, dan material fisik berlapis dengan clearcoat + flake prosedural.</li>
                  <li><strong>Selective bloom + halation</strong> dari layer emissive khusus; <strong>ray-marched volumetric beams</strong> memakai depth map matahari.</li>
                  <li>Aset: arsitektur &amp; furnitur <strong>MCP Sculta</strong>, properti fotoreal <strong>Poly Haven CC0</strong>, AO material, contact shadow, dan decal keausan.</li>
                </ul>
              </div>
              <div class="feature-col">
                <h4>Mode VR · stereo-safe</h4>
                <ul>
                  <li>Sesi <strong>WebXR <code>immersive-vr</code></strong> dengan <code>local-floor</code> (fallback <code>local</code>), foveation, dan controller profil self-hosted.</li>
                  <li>IBL PMREM, CSM, material fisik, halo emissif, contact shadow, serta <strong>ray-marched beams</strong> tetap aktif di kedua mata.</li>
                  <li>Composer layar penuh tidak dipakai saat presentasi XR; SSAO, refleksi planar, dan selective bloom diganti AO material, decal kontak, dan halo mesh.</li>
                  <li>Tone-map ACES dan dither material diterapkan langsung oleh renderer.</li>
                </ul>
              </div>
            </div>
            <p class="tech-note">
              <strong>Catatan jujur soal ray tracing:</strong> WebXR/WebGL di peramban tidak memberi akses hardware ray tracing.
              Efek “ray-traced” di sini adalah <em>ray-marched volumetric light</em> dengan oklusi depth map matahari, refleksi planar
              hasil render kamera cermin, dan probe PMREM. Semuanya berjalan real-time tanpa backend.
            </p>
          </section>

          <section class="credits-section">
            <div class="feature-head">
              <h3>Kredit aset</h3>
              <span>Poly Haven · CC0</span>
            </div>
            <ul class="credit-list">
              <li v-for="c in credits" :key="c.id">
                <a :href="c.source" target="_blank" rel="noopener noreferrer">{{ c.name }}</a>
                <span>{{ c.authors.join(', ') || 'Poly Haven' }}</span>
              </li>
            </ul>
            <p class="credit-foot">
              Arsitektur &amp; furnitur prosedural: Sculta-Pipe 0.6.0 (MCP Sculta). Renderer: Three.js r188 (MIT).
              Ikon, antarmuka, lampu meja, keramik, buku, rangkaian bunga kering, dan aksesoris meja: dibuat khusus untuk proyek ini.
              Tipografi: Instrument Serif &amp; Manrope (SIL OFL).
            </p>
          </section>
        </div>

        <footer class="modal-foot">
          <span>Ruang Kerja · Virtual Office</span>
          <button class="done-btn" type="button" @click="emit('close')">Tutup</button>
        </footer>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
.modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(16, 12, 9, 0.52);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.modal {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(88dvh, 860px);
  border-radius: 26px;
  background: #f6f0e6;
  border: 1px solid rgba(255, 252, 246, 0.8);
  box-shadow: 0 40px 100px -32px rgba(8, 5, 3, 0.75);
  color: var(--ink);
  overflow: hidden;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding: 24px 28px 18px;
  border-bottom: 1px solid var(--line);
  background: linear-gradient(180deg, rgba(255, 251, 244, 0.85), rgba(246, 240, 230, 0.4));
}
.modal-kicker {
  display: block;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--amber-deep);
}
.modal-title {
  margin: 4px 0 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(33px, 4.2vw, 46px);
  line-height: 1;
  letter-spacing: -0.015em;
}
.modal-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(38, 30, 22, 0.07);
  color: var(--ink-soft);
  transition: background 0.2s, color 0.2s;
}
.modal-close:hover {
  background: rgba(38, 30, 22, 0.14);
  color: var(--ink);
}

.modal-body {
  padding: 22px 28px 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.guide-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.guide-card {
  position: relative;
  padding: 17px 16px 15px;
  border-radius: 16px;
  background: rgba(255, 252, 246, 0.62);
  border: 1px solid rgba(50, 38, 26, 0.09);
}
.guide-index {
  font-family: var(--font-serif);
  font-size: 15px;
  color: var(--amber-deep);
}
.guide-card h3 {
  margin: 4px 0 9px;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 24px;
  line-height: 1.05;
}
.guide-card p {
  margin: 0 0 8px;
  font-size: 12px;
  line-height: 1.62;
  color: var(--ink-soft);
}
.guide-card p:last-child {
  margin-bottom: 0;
}
.guide-card strong {
  color: var(--ink);
  font-weight: 700;
}

kbd {
  display: inline-grid;
  place-items: center;
  min-width: 21px;
  height: 21px;
  padding: 0 5px;
  margin: 0 1px;
  border-radius: 6px;
  background: #fbf7f0;
  border: 1px solid rgba(38, 30, 22, 0.16);
  box-shadow: 0 1px 0 rgba(38, 30, 22, 0.14);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 700;
  color: var(--ink);
  vertical-align: baseline;
}

.feature-section,
.credits-section {
  margin-top: 22px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}
.feature-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 13px;
}
.feature-head h3 {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 28px;
  line-height: 1;
}
.feature-head span {
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.feature-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.feature-col h4 {
  margin: 0 0 8px;
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--amber-deep);
}
.feature-col ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
}
.feature-col li {
  position: relative;
  padding-left: 14px;
  font-size: 12px;
  line-height: 1.58;
  color: var(--ink-soft);
}
.feature-col li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.62em;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--amber);
}
.feature-col strong {
  color: var(--ink);
  font-weight: 650;
}
.feature-col code {
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(51, 38, 26, 0.07);
  font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
  font-size: 10.5px;
  color: var(--ink);
}
.tech-note {
  margin: 16px 0 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(208, 138, 73, 0.1);
  border: 1px solid rgba(208, 138, 73, 0.22);
  font-size: 11.5px;
  line-height: 1.62;
  color: #5c4630;
}
.tech-note strong {
  color: #47321f;
}

.credit-list {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px 22px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.credit-list li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  border-bottom: 1px dashed rgba(38, 30, 22, 0.11);
  font-size: 11.5px;
}
.credit-list a {
  color: var(--ink);
  font-weight: 650;
  text-decoration: none;
}
.credit-list a:hover {
  color: var(--amber-deep);
  text-decoration: underline;
}
.credit-list span {
  color: var(--ink-faint);
  font-size: 10.5px;
  text-align: right;
}
.credit-foot {
  margin: 13px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-faint);
}

.modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 28px;
  border-top: 1px solid var(--line);
  background: rgba(255, 251, 244, 0.55);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.done-btn {
  padding: 10px 20px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--cream);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  transition: background 0.2s, transform 0.2s var(--ease);
}
.done-btn:hover {
  background: #342a21;
  transform: translateY(-1px);
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.28s var(--ease);
}
.modal-enter-active .modal,
.modal-leave-active .modal {
  transition: transform 0.34s var(--ease), opacity 0.28s var(--ease);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal,
.modal-leave-to .modal {
  opacity: 0;
  transform: translateY(18px) scale(0.975);
}

@media (max-width: 760px) {
  .modal-scrim {
    padding: 10px;
    align-items: flex-end;
  }
  .modal {
    max-height: 92dvh;
    border-radius: 22px;
  }
  .modal-head {
    padding: 18px 18px 14px;
  }
  .modal-body {
    padding: 16px 18px 6px;
  }
  .guide-grid {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .guide-card {
    padding: 14px;
  }
  .guide-card h3 {
    font-size: 22px;
  }
  .feature-columns {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .credit-list {
    grid-template-columns: 1fr;
  }
  .modal-foot {
    padding: 12px 18px;
  }
}
</style>
