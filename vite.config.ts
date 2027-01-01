import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * URL kanonis untuk meta og:image / og:url / canonical.
 * Di Vercel, VERCEL_PROJECT_PRODUCTION_URL (atau VERCEL_URL) otomatis tersedia saat build.
 * Domain kustom dapat diatur lewat environment variable VITE_SITE_URL, mis. https://ruangkerja.example.
 */
function resolveSiteUrl(): string {
  const raw = (
    process.env.VITE_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (!raw) return 'http://localhost:5173';
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function siteMetaPlugin(): Plugin {
  return {
    name: 'ruang-kerja-site-meta',
    transformIndexHtml(html) {
      return html.replaceAll('__SITE_URL__', resolveSiteUrl());
    },
  };
}

export default defineConfig({
  plugins: [vue(), siteMetaPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
} as Parameters<typeof defineConfig>[0]);
