import * as THREE from 'three';
import { makeVideoPosterTexture } from './procedural';

export interface FrameVideoSnapshot {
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
}

export interface FrameVideoStartOptions {
  withAudio?: boolean;
  volume?: number;
}

export interface FrameVideoHandle {
  material: THREE.MeshBasicMaterial;
  video: HTMLVideoElement;
  /** Mulai dari awal; dipanggil langsung di dalam gesture klik tombol Start agar audio diizinkan. */
  start(options?: FrameVideoStartOptions): void;
  setMuted(muted: boolean): void;
  snapshot(): FrameVideoSnapshot;
  dispose(): void;
}

/**
 * Video dinding pada frame foto.
 * Sebelum pengguna menekan tombol Start, video hanya di-preload (paused, muted) dan poster
 * prosedural ditampilkan. Saat Start diklik, video diputar dari awal dengan audio aktif
 * (atau bisu jika pengguna mematikannya); bila browser menolak audio, video tetap diputar
 * dalam keadaan bisu dan status `audioBlocked` dilaporkan ke UI.
 */
export function createFrameVideo(
  source = '/videos/frame-video.mp4',
  options: { lazy?: boolean } = {},
): FrameVideoHandle {
  const lazy = options.lazy ?? false;
  const fallback = makeVideoPosterTexture();

  const video = document.createElement('video');
  let sourceAttached = false;
  const attachSource = (): void => {
    if (sourceAttached || disposed) return;
    sourceAttached = true;
    video.src = source;
    try {
      video.load();
    } catch {
      /* noop */
    }
  };
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = lazy ? 'none' : 'auto';
  video.setAttribute('playsinline', '');
  video.setAttribute('muted', '');
  video.setAttribute('aria-hidden', 'true');
  video.tabIndex = -1;
  Object.assign(video.style, {
    position: 'fixed',
    left: '-9999px',
    top: '0',
    width: '2px',
    height: '2px',
    opacity: '0',
    pointerEvents: 'none',
  });
  document.body.appendChild(video);

  const videoTexture = new THREE.VideoTexture(video);
  videoTexture.colorSpace = THREE.SRGBColorSpace;
  videoTexture.minFilter = THREE.LinearFilter;
  videoTexture.magFilter = THREE.LinearFilter;
  videoTexture.generateMipmaps = false;
  videoTexture.anisotropy = 8;
  videoTexture.name = 'FrameVideoTexture';

  const material = new THREE.MeshBasicMaterial({
    name: 'FrameVideo',
    map: fallback,
    color: new THREE.Color(1.0, 1.0, 0.98),
    toneMapped: true,
  });
  material.dithering = true;

  let started = false;
  let usingVideoTexture = false;
  let failed = false;
  let audioBlocked = false;
  let errorMessage = '';
  let disposed = false;

  const useVideoTexture = (): void => {
    if (disposed || usingVideoTexture || failed) return;
    if (video.readyState >= 2) {
      material.map = videoTexture;
      material.needsUpdate = true;
      usingVideoTexture = true;
    }
  };

  const tryPlay = (): void => {
    if (disposed || failed) return;
    try {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Jika audio ditolak (mis. kebijakan autoplay), lanjutkan video dalam keadaan bisu.
          if (!disposed && !video.muted) {
            audioBlocked = true;
            video.muted = true;
            try {
              const p2 = video.play();
              if (p2 && typeof p2.catch === 'function') p2.catch(() => undefined);
            } catch {
              /* noop */
            }
          }
        });
      }
    } catch {
      /* noop */
    }
  };

  const onReady = (): void => useVideoTexture();
  const onPlaying = (): void => useVideoTexture();
  const onError = (): void => {
    const mediaError = video.error;
    failed = true;
    errorMessage = mediaError ? `MediaError ${mediaError.code}` : 'Gagal memuat video';
    usingVideoTexture = false;
    material.map = fallback;
    material.needsUpdate = true;
    console.warn('[video] frame-video gagal diputar:', errorMessage);
  };
  const onVisibility = (): void => {
    if (disposed) return;
    if (document.hidden) video.pause();
    else if (started) tryPlay();
  };
  const onCanPlay = (): void => {
    useVideoTexture();
  };

  video.addEventListener('loadeddata', onReady);
  video.addEventListener('canplay', onCanPlay);
  video.addEventListener('playing', onPlaying);
  video.addEventListener('error', onError);
  document.addEventListener('visibilitychange', onVisibility);

  if (!lazy) attachSource();
  if (!lazy && video.readyState >= 2) useVideoTexture();

  return {
    material,
    video,
    start(options: FrameVideoStartOptions = {}) {
      if (disposed || failed) return;
      const withAudio = options.withAudio ?? true;
      const volume = Math.max(0, Math.min(1, options.volume ?? 0.85));
      started = true;
      audioBlocked = false;
      attachSource();
      video.volume = volume;
      video.muted = !withAudio;
      try {
        video.currentTime = 0;
      } catch {
        /* metadata mungkin belum siap; video akan mulai dari awal saat play() */
      }
      useVideoTexture();
      tryPlay();
    },
    setMuted(muted: boolean) {
      if (disposed || failed) return;
      video.muted = muted;
      if (!muted) {
        attachSource();
        audioBlocked = false;
        if (!started) {
          started = true;
          try {
            video.currentTime = 0;
          } catch {
            /* noop */
          }
        }
        if (video.paused) tryPlay();
      }
    },
    snapshot(): FrameVideoSnapshot {
      return {
        src: source,
        readyState: video.readyState,
        started,
        paused: video.paused,
        muted: video.muted,
        volume: video.volume,
        loop: video.loop,
        currentTime: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        usingVideoTexture,
        audioBlocked,
        failed,
        error: errorMessage,
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      try {
        video.pause();
      } catch {
        /* noop */
      }
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('error', onError);
      document.removeEventListener('visibilitychange', onVisibility);
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        /* noop */
      }
      video.remove();
      fallback.dispose();
      videoTexture.dispose();
      material.dispose();
    },
  };
}
