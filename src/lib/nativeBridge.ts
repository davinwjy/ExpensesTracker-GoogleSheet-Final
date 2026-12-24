import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Small native plugins that live in the Android app itself
 * (android/app/src/main/java/com/wealthtrack/app). On the web they are unavailable and
 * every helper here returns a safe "not available" result.
 */

interface SharedImagePayload {
  base64?: string;
  mimeType?: string;
}

interface ShareIntentPlugin {
  takePending(): Promise<SharedImagePayload>;
  clearPending(): Promise<void>;
  addListener(
    eventName: 'shareReceived',
    listener: (data: SharedImagePayload) => void
  ): Promise<PluginListenerHandle>;
}

interface BiometricPlugin {
  isAvailable(): Promise<{ available: boolean; status?: number }>;
  authenticate(options: {
    title?: string;
    subtitle?: string;
    cancelText?: string;
  }): Promise<{ success: boolean; code?: number; message?: string }>;
}

interface WidgetPlugin {
  update(data: Record<string, string | number | boolean>): Promise<{ ok: boolean }>;
  clear(): Promise<void>;
}

interface FileSharePlugin {
  share(options: { base64: string; fileName: string; mimeType: string; title?: string }): Promise<{ ok: boolean }>;
}

const ShareIntent = registerPlugin<ShareIntentPlugin>('WTShareIntent');
const HomeWidget = registerPlugin<WidgetPlugin>('WTWidget');
const Biometric = registerPlugin<BiometricPlugin>('WTBiometric');
const FileShare = registerPlugin<FileSharePlugin>('WTFileShare');
const Haptics = registerPlugin<{ tap(): Promise<void>; error(): Promise<void> }>('WTHaptics');

export const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

const hasPlugin = (name: string) => isNativeAndroid() && Capacitor.isPluginAvailable(name);

export async function takeNativeSharedImage(): Promise<SharedImagePayload | null> {
  if (!hasPlugin('WTShareIntent')) return null;
  try {
    const data = await ShareIntent.takePending();
    return data?.base64 ? data : null;
  } catch {
    return null;
  }
}

/** Tells the app the shared image has been handed to the scanner, so it is not offered again. */
export async function clearNativeSharedImage(): Promise<void> {
  if (!hasPlugin('WTShareIntent')) return;
  try {
    await ShareIntent.clearPending();
  } catch {
    // Older app builds without clearPending: nothing to clear.
  }
}

export async function onNativeShare(
  listener: (data: SharedImagePayload) => void
): Promise<PluginListenerHandle | null> {
  if (!hasPlugin('WTShareIntent')) return null;
  try {
    return await ShareIntent.addListener('shareReceived', (data) => {
      if (data?.base64) listener(data);
    });
  } catch {
    return null;
  }
}

// ---- Fingerprint / biometric unlock ----

const BIOMETRIC_PREF_KEY = 'wt_biometric_unlock_v1';

export async function isBiometricAvailable(): Promise<boolean> {
  if (!hasPlugin('WTBiometric')) return false;
  try {
    const res = await Biometric.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function authenticateBiometric(): Promise<boolean> {
  if (!hasPlugin('WTBiometric')) return false;
  try {
    const res = await Biometric.authenticate({
      title: 'Unlock WealthTrack',
      subtitle: 'Touch the fingerprint sensor',
      cancelText: 'Use PIN',
    });
    return Boolean(res?.success);
  } catch {
    return false;
  }
}

/** Per-user choice, stored on this device only. */
export function isBiometricUnlockEnabled(userId: string | undefined | null): boolean {
  if (!userId) return false;
  try {
    return localStorage.getItem(`${BIOMETRIC_PREF_KEY}:${userId}`) === '1';
  } catch {
    return false;
  }
}

export function setBiometricUnlockEnabled(userId: string | undefined | null, enabled: boolean): void {
  if (!userId) return;
  try {
    if (enabled) localStorage.setItem(`${BIOMETRIC_PREF_KEY}:${userId}`, '1');
    else localStorage.removeItem(`${BIOMETRIC_PREF_KEY}:${userId}`);
  } catch {
    // ignore
  }
}

/** Pushes the latest summary to the home screen widget (Android app only). */
export async function updateHomeWidget(data: Record<string, string | number | boolean>): Promise<void> {
  if (!hasPlugin('WTWidget')) return;
  try {
    await HomeWidget.update(data);
  } catch {
    // widget refresh is best-effort
  }
}

/** Resets the widget to its "open the app" state, e.g. after signing out. */
export async function clearHomeWidget(): Promise<void> {
  if (!hasPlugin('WTWidget')) return;
  try {
    await HomeWidget.clear();
  } catch {
    // ignore
  }
}

/** Opens Android's share sheet for a file. Returns false when the native plugin is missing (web, old APK). */
export async function shareNativeFile(options: {
  base64: string;
  fileName: string;
  mimeType: string;
  title?: string;
}): Promise<boolean> {
  if (!hasPlugin('WTFileShare')) return false;
  await FileShare.share(options);
  return true;
}

/**
 * Light haptic feedback: a key click ("tap") or a double buzz ("error"). Uses the app's
 * native plugin on Android and the Vibration API in browsers that support it.
 */
export function haptic(kind: 'tap' | 'error' = 'tap'): void {
  if (hasPlugin('WTHaptics')) {
    void (kind === 'error' ? Haptics.error() : Haptics.tap()).catch(() => undefined);
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(kind === 'error' ? [40, 60, 40] : 10);
    }
  } catch {
    // ignore
  }
}
