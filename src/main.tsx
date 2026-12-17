import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installExitAnimations } from './lib/exitAnimation';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor } from '@capacitor/core';

installExitAnimations();

const UI_CACHE_VERSION = 'wealthtrack_ui_obsidian_v2026_11_18_v10';

// The Android app ships its web files inside the APK, so it needs no service worker.
// A service worker there only reloads the page on start-up after an update, which
// drops an image shared to the app while it was closed.
const isNativeApp = Capacitor.isNativePlatform();
if (isNativeApp && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => regs.forEach((r) => r.unregister().catch(() => {})))
    .catch(() => {});
}

if (!isNativeApp && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // In development/preview, unregister any stale service workers and clear caches so UI changes appear immediately
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        registration.unregister().catch(() => {});
      }
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        // Keep an image shared to the app (share target) until the app reads it.
        for (const key of keys.filter((k) => k !== 'wealthtrack-share')) {
          caches.delete(key).catch(() => {});
        }
      });
    }
  } else {
    // In production build, bust stale UI caches when UI_CACHE_VERSION changes
    const lastVersion = localStorage.getItem('wt_ui_cache_version');
    if (lastVersion !== UI_CACHE_VERSION && 'caches' in window) {
      localStorage.setItem('wt_ui_cache_version', UI_CACHE_VERSION);
      caches.keys().then((keys) => {
        Promise.all(keys.filter((k) => k !== 'wealthtrack-share').map((k) => caches.delete(k))).then(() => {
          navigator.serviceWorker.getRegistrations().then((regs) => {
            Promise.all(regs.map((r) => r.update().catch(() => {}))).then(() => {
              if (!sessionStorage.getItem('wt_sw_updated')) {
                sessionStorage.setItem('wt_sw_updated', '1');
                window.location.reload();
              }
            });
          });
        });
      });
    }

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true);
      },
      onRegisteredSW(_swScriptUrl, registration) {
        if (registration) {
          registration.update().catch(() => {});
          setInterval(() => {
            registration.update().catch(() => {});
          }, 5 * 60 * 1000);
        }
      },
      onRegisterError(error) {
        console.warn('Service worker registration failed:', error);
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
