import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// VITE_TARGET=extension builds the same bundle for the MV3 popup (HALLEY-SPEC §7.4):
// relative asset paths, hash routing, and no service worker.
export default defineConfig(({ mode }) => {
  const isExtension = process.env.VITE_TARGET === 'extension';
  return {
    base: isExtension ? './' : '/',
    define: { __HALLEY_TARGET__: JSON.stringify(isExtension ? 'extension' : 'web') },
    plugins: [
      react(),
      !isExtension &&
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['icon.svg', 'icon.png', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
          manifest: {
            name: 'Halley',
            short_name: 'Halley',
            description: 'USDT, TRX, SOL, BNB and cash in one account.',
            display: 'standalone',
            start_url: '/',
            theme_color: '#005fee',
            background_color: '#ffffff',
            icons: [
              { src: 'favicon-32.png', sizes: '32x32', type: 'image/png', purpose: 'any' },
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
              { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
            ],
          },
          workbox: {
            globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
            navigateFallback: '/index.html',
            navigateFallbackDenylist: [/^\/docs/, /^\/api/, /^\/console/],
            skipWaiting: true,
            clientsClaim: true,
          },
          devOptions: { enabled: false },
        }),
    ],
    build: { target: 'es2022', outDir: isExtension ? '../extension/dist' : 'dist', emptyOutDir: true, sourcemap: mode !== 'production' },
    server: { port: 5173, strictPort: false },
    test: { environment: 'node', include: ['test/**/*.test.ts'] },
  };
});
