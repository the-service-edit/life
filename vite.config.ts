import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' keeps the build portable: GitHub Pages (custom domain or sub-path), Tauri, or any static host.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'], maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, navigateFallback: 'index.html' },
      manifest: {
        name: 'LIFE / 2027', short_name: 'LIFE', description: 'Personal operating system', lang: 'en-AU',
        start_url: './', scope: './', display: 'standalone', orientation: 'any',
        background_color: '#FFFFFF', theme_color: '#FFFFFF',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Quick capture', url: './#/today?capture=1' }, { name: 'Start a workout', url: './#/fitness' }],
      },
    }),
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
