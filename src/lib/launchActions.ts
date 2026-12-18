/**
 * Ways the app can be opened straight into an action:
 * - Home-screen shortcuts: PWA manifest shortcuts ("./?action=scan" / "./?action=add") and
 *   Android app shortcuts ("wealthtrack://add?mode=scan" / "wealthtrack://add?mode=expense").
 * - Sharing an image to the app: the PWA share target (service worker stores the file in
 *   Cache Storage and opens "./?shared=1") or the Android share intent (native plugin).
 */

export type LaunchAction = 'scan' | 'add';

export const SHARE_CACHE_NAME = 'wealthtrack-share';
export const SHARE_CACHE_KEY = 'shared-image';

/** Reads an action from a launch URL; null when the URL carries none. */
export function parseLaunchUrl(rawUrl: string | null | undefined): LaunchAction | null {
  if (!rawUrl) return null;
  let url: URL;
  try {
    url = new URL(rawUrl, 'https://app.local/');
  } catch {
    return null;
  }

  if (url.protocol === 'wealthtrack:') {
    const mode = (url.searchParams.get('mode') || '').toLowerCase();
    return mode === 'expense' || mode === 'add' ? 'add' : 'scan';
  }

  const action = (url.searchParams.get('action') || '').toLowerCase();
  if (action === 'scan') return 'scan';
  if (action === 'add' || action === 'expense') return 'add';
  return null;
}

/** Removes launch parameters from the address bar so a reload does not repeat the action. */
export function clearLaunchParams(): void {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['action', 'shared']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    // ignore
  }
}

/** Takes the image the PWA share target stored, if any (removing it so it is used once). */
export async function takeWebSharedImage(): Promise<Blob | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const res = await cache.match(SHARE_CACHE_KEY);
    if (!res) return null;
    await cache.delete(SHARE_CACHE_KEY);
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType || 'image/jpeg' });
}

// Hand-off of a shared image to the Add Expense modal, which scans it automatically.
let pendingSharedImage: Blob | null = null;
const pendingListeners = new Set<() => void>();

export function setPendingSharedImage(blob: Blob): void {
  pendingSharedImage = blob;
  pendingListeners.forEach((listener) => listener());
}

/** True when a shared image is waiting to be scanned (without taking it). */
export function hasPendingSharedImage(): boolean {
  return pendingSharedImage !== null;
}

export function consumePendingSharedImage(): Blob | null {
  const blob = pendingSharedImage;
  pendingSharedImage = null;
  return blob;
}

export function subscribePendingSharedImage(listener: () => void): () => void {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}
