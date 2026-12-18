import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    define: {
      __BUILD_SHA__: JSON.stringify((process.env.GITHUB_SHA || 'local').slice(0, 7)),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: '/',
          name: 'WealthTrack Pro',
          short_name: 'WealthTrack',
          description: 'Multi-device personal finance tracker with daily IDR expense tracking, bank-to-cash transfers, direct investment funding, privacy mode, and multi-asset portfolio stats.',
          theme_color: '#0369a1',
          background_color: '#eef6fb',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: './',
          scope: './',
          // Share an image (struk / bukti transfer) from any app straight into the scanner.
          share_target: {
            action: './share-target',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              files: [{ name: 'image', accept: ['image/*'] }],
            },
          },
          // Long-press the installed app icon for these shortcuts.
          shortcuts: [
            {
              name: 'Scan struk',
              short_name: 'Scan',
              description: 'Scan struk atau bukti transfer',
              url: './?action=scan',
              icons: [{ src: './pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Tambah pengeluaran',
              short_name: 'Tambah',
              description: 'Catat pengeluaran baru',
              url: './?action=add',
              icons: [{ src: './pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Handles POSTs from the share target (see public/share-target-sw.js).
          importScripts: ['share-target-sw.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            // 1. Critical Financial API Cache (Accounts, Transactions, Investments, Budgets, Stats) — never intercept /api/ai/*
            {
              urlPattern: /\/api\/(?!ai\/).*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'wealthtrack-financial-data-cache',
                networkTimeoutSeconds: 2.5,
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days offline retention
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // 2. Exchange Rate & Market Currency Feeds Cache
            {
              urlPattern: /^https:\/\/.*(exchange-rate|currency|exchangerate|frankfurter|coingecko).*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'wealthtrack-rates-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // 3. Web Fonts & Assets
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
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
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    server: {
      // HMR WebSocket is disabled in AI Studio environment
      hmr: false,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
