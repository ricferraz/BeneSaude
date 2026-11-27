import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // O manifest.json é servido dinamicamente pelo Express a partir de company_settings
        manifest: false,
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        workbox: {
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024, // 10 MiB (suporta bundles com bibliotecas PDF/gráficos)
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          // Faz cache apenas de arquivos estáticos (JS, CSS, ícones padrão, imagens e fontes)
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          // Nunca usa fallback em cache para rotas de API nem para o manifesto dinâmico
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/api\//, /^\/manifest\.(json|webmanifest)$/],
          runtimeCaching: [
            {
              // Estratégia estrita NetworkOnly para APIs (inclui /api/brand/*) e manifest dinâmico
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') ||
                url.pathname === '/manifest.json' ||
                url.pathname === '/manifest.webmanifest',
              handler: 'NetworkOnly',
            },
            {
              // Cache apenas de arquivos de imagem estáticos fora da API
              urlPattern: ({ url, request }) =>
                request.destination === 'image' && !url.pathname.startsWith('/api/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'benesaude-static-images',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 dias
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 ano
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 ano
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
