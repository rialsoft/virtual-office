<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { applyDeadzone } from '../three/collision';

const emit = defineEmits<{
  (e: 'move', x: number, forward: number): void;
}>();

const padEl = ref<HTMLDivElement | null>(null);
const active = ref(false);
const knobX = ref(0);
const knobY = ref(0);
let pointerId: number | null = null;

const knobStyle = computed(() => ({
  transform: `translate3d(${knobX.value}px, ${knobY.value}px, 0)`,
}));

function updateFromEvent(e: PointerEvent): void {
  const el = padEl.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.3;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  knobX.value = dx;
  knobY.value = dy;
  // Geser 60% agar rentang joystick terasa nyaman, lalu deadzone ringan
  const rawX = dx / maxR;
  const rawF = -dy / maxR;
  const z = applyDeadzone(rawX, rawF, 0.1);
  emit('move', z.x, z.y);
}

function onPointerDown(e: PointerEvent): void {
  if (pointerId !== null) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  pointerId = e.pointerId;
  active.value = true;
  padEl.value?.setPointerCapture(e.pointerId);
  updateFromEvent(e);
}

function onPointerMove(e: PointerEvent): void {
  if (pointerId !== e.pointerId) return;
  e.preventDefault();
  updateFromEvent(e);
}

function reset(): void {
  if (pointerId !== null) {
    try {
      padEl.value?.releasePointerCapture(pointerId);
    } catch {
      /* noop */
    }
  }
  pointerId = null;
  active.value = false;
  knobX.value = 0;
  knobY.value = 0;
  emit('move', 0, 0);
}

function onPointerUp(e: PointerEvent): void {
  if (pointerId !== e.pointerId) return;
  reset();
}

function onLostCapture(e: PointerEvent): void {
  if (pointerId === e.pointerId) reset();
}

onMounted(() => {
  window.addEventListener('blur', reset);
});
onBeforeUnmount(() => {
  window.removeEventListener('blur', reset);
  reset();
});

defineExpose({ reset });
</script>

<template>
  <div class="joystick-dock" aria-label="Kontrol gerak">
    <div class="dock-head">
      <span class="dock-title">Gerak</span>
      <span class="dock-sub">maju · mundur</span>
    </div>

    <div
      ref="padEl"
      class="joy-pad"
      :class="{ 'is-active': active }"
      role="application"
      aria-label="Joystick virtual. Seret ke atas untuk maju, ke bawah untuk mundur."
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @lostpointercapture="onLostCapture"
      @contextmenu.prevent
    >
      <span class="joy-ring joy-ring-outer" aria-hidden="true" />
      <span class="joy-ring joy-ring-inner" aria-hidden="true" />
      <span class="joy-chevron up" aria-hidden="true">
        <svg viewBox="0 0 16 10" width="14" height="9"><path d="M1.5 8.2 8 1.8l6.5 6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
      <span class="joy-chevron down" aria-hidden="true">
        <svg viewBox="0 0 16 10" width="14" height="9"><path d="M1.5 1.8 8 8.2l6.5-6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
      <span class="joy-chevron left" aria-hidden="true">
        <svg viewBox="0 0 10 16" width="9" height="14"><path d="M8.2 1.5 1.8 8l6.4 6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
      <span class="joy-chevron right" aria-hidden="true">
        <svg viewBox="0 0 10 16" width="9" height="14"><path d="M1.8 1.5 8.2 8l-6.4 6.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
      <span class="joy-knob" :style="knobStyle" aria-hidden="true">
        <span class="knob-core" />
        <span class="knob-dot knob-dot-a" />
        <span class="knob-dot knob-dot-b" />
      </span>
    </div>

    <div class="dock-foot" aria-hidden="true">
      <span class="keycaps">
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd>
      </span>
      <span class="dock-hint">atau seret joystick</span>
    </div>
  </div>
</template>

<style scoped>
.joystick-dock {
  position: absolute;
  left: max(24px, env(safe-area-inset-left));
  bottom: max(24px, env(safe-area-inset-bottom));
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
}

.dock-head {
  display: flex;
  align-items: baseline;
  gap: 9px;
  padding-left: 6px;
  color: var(--cream);
  text-shadow: 0 1px 14px rgba(12, 8, 5, 0.65);
}
.dock-title {
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}
.dock-sub {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: rgba(246, 239, 228, 0.7);
}

.joy-pad {
  position: relative;
  width: 126px;
  height: 126px;
  border-radius: 50%;
  pointer-events: auto;
  touch-action: none;
  cursor: grab;
  background:
    radial-gradient(circle at 34% 28%, rgba(255, 247, 236, 0.2), transparent 46%),
    rgba(25, 21, 17, 0.56);
  border: 1px solid rgba(255, 242, 224, 0.22);
  box-shadow: 0 20px 46px -18px rgba(8, 5, 3, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 0 0 7px rgba(25, 21, 17, 0.12);
  backdrop-filter: blur(16px) saturate(1.15);
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  transition: border-color 0.25s var(--ease), background 0.25s var(--ease);
}
.joy-pad.is-active {
  cursor: grabbing;
  border-color: rgba(241, 189, 131, 0.6);
  background:
    radial-gradient(circle at 34% 28%, rgba(255, 236, 210, 0.26), transparent 46%),
    rgba(25, 21, 17, 0.68);
}

.joy-ring {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: 50%;
  pointer-events: none;
}
.joy-ring-outer {
  width: 106px;
  height: 106px;
  border: 1px dashed rgba(255, 240, 220, 0.2);
}
.joy-ring-inner {
  width: 66px;
  height: 66px;
  border: 1px solid rgba(255, 240, 220, 0.08);
}

.joy-chevron {
  position: absolute;
  display: grid;
  place-items: center;
  color: rgba(246, 236, 222, 0.56);
  pointer-events: none;
  transition: color 0.2s;
}
.joy-pad.is-active .joy-chevron {
  color: rgba(241, 189, 131, 0.85);
}
.joy-chevron.up {
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
}
.joy-chevron.down {
  bottom: 10px;
  left: 50%;
  transform: translateX(-50%);
}
.joy-chevron.left {
  left: 11px;
  top: 50%;
  transform: translateY(-50%);
}
.joy-chevron.right {
  right: 11px;
  top: 50%;
  transform: translateY(-50%);
}

.joy-knob {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 50px;
  height: 50px;
  margin: -25px 0 0 -25px;
  border-radius: 50%;
  pointer-events: none;
  background:
    radial-gradient(circle at 36% 28%, #fff7ea, #e7d2b5 42%, #b58d61 100%);
  box-shadow: 0 8px 18px -6px rgba(10, 6, 3, 0.7), inset 0 1px 1px rgba(255, 255, 255, 0.65), inset 0 -3px 6px rgba(82, 52, 28, 0.3);
  transition: box-shadow 0.2s var(--ease);
  will-change: transform;
}
.joy-pad.is-active .joy-knob {
  box-shadow: 0 10px 22px -6px rgba(10, 6, 3, 0.78), 0 0 0 5px rgba(241, 189, 131, 0.14), inset 0 1px 1px rgba(255, 255, 255, 0.7), inset 0 -3px 6px rgba(82, 52, 28, 0.3);
}
.knob-core {
  position: absolute;
  inset: 12px;
  border-radius: 50%;
  border: 1px solid rgba(78, 52, 31, 0.2);
  background: radial-gradient(circle at 40% 34%, rgba(255, 255, 255, 0.5), rgba(160, 118, 78, 0.12));
}
.knob-dot {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: rgba(92, 62, 36, 0.42);
}
.knob-dot-a {
  top: 15px;
  left: 22px;
}
.knob-dot-b {
  top: 28px;
  left: 22px;
}

.dock-foot {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-left: 4px;
  color: rgba(246, 239, 228, 0.82);
  text-shadow: 0 1px 10px rgba(12, 8, 5, 0.6);
}
.keycaps {
  display: inline-flex;
  gap: 3px;
}
kbd {
  display: grid;
  place-items: center;
  min-width: 21px;
  height: 21px;
  padding: 0 5px;
  border-radius: 6px;
  background: rgba(25, 21, 17, 0.55);
  border: 1px solid rgba(255, 240, 220, 0.2);
  box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.35);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 700;
  color: rgba(246, 239, 228, 0.9);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}
.dock-hint {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: rgba(246, 239, 228, 0.66);
}

@media (max-width: 640px) {
  .joystick-dock {
    left: max(14px, env(safe-area-inset-left));
    bottom: max(16px, env(safe-area-inset-bottom));
    gap: 8px;
  }
  .joy-pad {
    width: 114px;
    height: 114px;
  }
  .joy-ring-outer {
    width: 96px;
    height: 96px;
  }
  .joy-ring-inner {
    width: 60px;
    height: 60px;
  }
  .joy-knob {
    width: 46px;
    height: 46px;
    margin: -23px 0 0 -23px;
  }
  .keycaps,
  .dock-sub {
    display: none;
  }
  .dock-hint {
    font-size: 10.5px;
  }
  .dock-foot {
    padding-left: 5px;
  }
}
</style>
