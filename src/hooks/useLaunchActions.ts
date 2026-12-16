import { useCallback, useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useFinance } from '../context/FinanceContext';
import {
  base64ToBlob,
  clearLaunchParams,
  parseLaunchUrl,
  setPendingSharedImage,
  takeWebSharedImage,
  type LaunchAction,
} from '../lib/launchActions';
import { onNativeShare, takeNativeSharedImage } from '../lib/nativeBridge';

type QueuedLaunch = { action: LaunchAction; image?: Blob };

/** Launch URL / shared image of this page load are read once, even if the hook remounts. */
let launchInputsHandled = false;

/**
 * Opens the Add Expense modal for home-screen shortcuts and shared images.
 * Actions wait until the user is signed in and past the PIN lock.
 */
export function useLaunchActions(isReady: boolean): void {
  const {
    setIsAddExpenseOpen,
    setEditingTransaction,
    setTransactionInitialType,
    setTransactionInitialScanOpen,
  } = useFinance();
  const [queued, setQueued] = useState<QueuedLaunch | null>(null);

  const enqueue = useCallback((next: QueuedLaunch) => setQueued(next), []);

  // One-time launch inputs: URL params, PWA share target, native launch URL / shared image.
  useEffect(() => {
    if (launchInputsHandled) return;
    launchInputsHandled = true;

    const params = new URLSearchParams(window.location.search);
    const urlAction = parseLaunchUrl(window.location.href);
    const fromWebShare = params.get('shared') === '1';
    clearLaunchParams();

    if (fromWebShare) {
      void takeWebSharedImage().then((image) => enqueue(image ? { action: 'scan', image } : { action: 'scan' }));
    } else if (urlAction) {
      enqueue({ action: urlAction });
    }

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.getLaunchUrl()
        .then((res) => {
          const action = parseLaunchUrl(res?.url);
          if (action) enqueue({ action });
        })
        .catch(() => {});

      void takeNativeSharedImage().then((data) => {
        if (data?.base64) enqueue({ action: 'scan', image: base64ToBlob(data.base64, data.mimeType || '') });
      });
    }
  }, [enqueue]);

  // While the app is open: shortcuts tapped and images shared later.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    const keep = (handle: { remove: () => Promise<void> } | null) => {
      if (!handle) return;
      if (disposed) void handle.remove();
      else handles.push(handle);
    };

    void CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      const action = parseLaunchUrl(url);
      if (action) enqueue({ action });
    })
      .then(keep)
      .catch(() => {});

    void onNativeShare((data) => {
      if (data.base64) enqueue({ action: 'scan', image: base64ToBlob(data.base64, data.mimeType || '') });
    }).then(keep);

    return () => {
      disposed = true;
      handles.forEach((handle) => void handle.remove());
    };
  }, [enqueue]);

  // Run the latest queued action once the app has been usable for a moment
  // (right after login the app briefly shows a loading screen again).
  useEffect(() => {
    if (!isReady || !queued) return;
    const timer = window.setTimeout(() => {
      const { action, image } = queued;
      setQueued(null);

      if (image) setPendingSharedImage(image);
      setEditingTransaction(null);
      setTransactionInitialType('expense');
      setTransactionInitialScanOpen(action === 'scan');
      setIsAddExpenseOpen(true);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    isReady,
    queued,
    setEditingTransaction,
    setTransactionInitialType,
    setTransactionInitialScanOpen,
    setIsAddExpenseOpen,
  ]);
}
