import { useEffect } from 'react';
import { accessService } from '../lib/accessService';
import { isNativeAndroid } from '../lib/nativeBridge';
import { BUILD_SHA } from '../lib/buildInfo';
import type { User } from '../types';

const MIN_INTERVAL_MS = 10 * 60 * 1000;

function platformLabel(): string {
  if (isNativeAndroid()) return 'Android app';
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return 'Installed web app';
  } catch {
    // ignore
  }
  return 'Web browser';
}

/**
 * Writes the signed-in user's non-sensitive profile (profiles/{uid}) so the Admin Console
 * can list users: at most every 10 minutes, and right away when the Sheet link changes.
 */
export function useProfileHeartbeat(user: User | null, sheetConnected: boolean): void {
  useEffect(() => {
    if (!user?.id || !accessService.isAvailable()) return;
    const key = `wealthtrack_profile_beat_${user.id}`;
    const write = (force: boolean) => {
      let last: { at: number; sheet: boolean } | null = null;
      try {
        last = JSON.parse(localStorage.getItem(key) || 'null');
      } catch {
        last = null;
      }
      const due = !last || Date.now() - last.at > MIN_INTERVAL_MS || last.sheet !== sheetConnected;
      if (!force && !due) return;
      void accessService.touchProfile(user, {
        platform: platformLabel(),
        appVersion: BUILD_SHA,
        sheetConnected,
      });
      try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), sheet: sheetConnected }));
      } catch {
        // ignore
      }
    };
    write(false);
    const onVisible = () => document.visibilityState === 'visible' && write(false);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user, sheetConnected]);
}
