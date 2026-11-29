import React, { useState } from 'react';
import { WifiOff, RefreshCw, CloudUpload, ShieldAlert, Lock } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export const OfflineSyncBanner: React.FC = () => {
  const { isOnline, isSyncing, pendingSyncCount, triggerManualSync, showNotification } = useFinance();
  const [isChecking, setIsChecking] = useState(false);

  const handleCheckConnection = async () => {
    setIsChecking(true);
    try {
      const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
      if (browserOnline) {
        await fetch(window.location.origin + '/manifest.json', {
          method: 'HEAD',
          cache: 'no-store',
        });
        window.dispatchEvent(new Event('online'));
        return;
      }
      showNotification({
        title: 'Still Offline',
        message: 'No active internet connection detected. Please check your Wi-Fi or mobile data.',
        type: 'warning',
        durationMs: 3000,
      });
    } catch {
      showNotification({
        title: 'Still Offline',
        message: 'Unable to reach network. CRUD operations remain locked until connection returns.',
        type: 'warning',
        durationMs: 3000,
      });
    } finally {
      setIsChecking(false);
    }
  };

  // Full-screen blocking overlay when device is offline
  if (!isOnline) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="offline-lock-title"
        aria-describedby="offline-lock-desc"
        className="fixed inset-0 z-[100] bg-ink flex items-center justify-center p-4 select-none"
      >
        <div className="w-full max-w-md rounded-panel bg-sheet border border-rule overflow-hidden text-ink animate-in fade-in zoom-in-95 duration-150 shadow-lg">
          {/* Header Strip */}
          <div className="px-4 py-3 bg-warn/10 border-b border-rule flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-warn">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span
                id="offline-lock-title"
                className="text-xs font-semibold"
              >
                DEVICE OFFLINE · CRUD LOCKED
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-expense">
              <Lock className="w-3 h-3" />
              <span>Protected</span>
            </span>
          </div>

          {/* Body Content */}
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-control bg-warn/10 border border-rule flex items-center justify-center shrink-0 text-warn">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-sm font-semibold text-ink font-sans">
                  Internet Connection Required
                </h4>
                <p
                  id="offline-lock-desc"
                  className="text-xs text-ink-soft leading-relaxed font-sans"
                >
                  Your device is currently offline. To prevent data conflicts with Firebase Cloud and Google Sheets, all create, edit, and delete operations are temporarily locked.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-control bg-ink/[0.04] border border-rule space-y-1.5 text-xs">
              <div className="font-semibold text-ink text-xs">
                Locked Modules While Offline:
              </div>
              <div className="text-ink-soft font-sans">
                Transactions · Accounts & Wallets · Transfers · Investments · Budgets · Categories
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <span className="text-xs text-ink-soft font-sans">
                Unlocks automatically when back online
              </span>
              <button
                type="button"
                onClick={handleCheckConnection}
                disabled={isChecking}
                className="flex items-center gap-1.5 px-4 py-2 rounded-control bg-accent hover:opacity-90 disabled:opacity-50 text-on-accent text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>{isChecking ? 'CHECKING...' : 'RETRY CONNECTION'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // If online and nothing syncing or pending, hide banner
  if (!isSyncing && pendingSyncCount === 0) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sticky top-13 z-15 w-full transition-all duration-200"
    >
      {isSyncing ? (
        <div className="bg-accent/90 border-b border-accent/30 text-accent px-3 sm:px-5 py-2 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-3.5 h-3.5 text-ink animate-spin shrink-0" />
            <span className="font-semibold text-ink">
              Syncing financial data to Firebase...
            </span>
          </div>
          <span className="text-xs text-ink">Cloud Sync Active</span>
        </div>
      ) : pendingSyncCount > 0 ? (
        <div className="bg-accent/90 border-b border-accent/30 text-accent px-3 sm:px-5 py-2 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CloudUpload className="w-3.5 h-3.5 text-ink shrink-0" />
            <span>
              <strong className="text-ink">{pendingSyncCount} offline changes</strong> ready to sync to Firebase.
            </span>
          </div>
          <button
            onClick={() => triggerManualSync()}
            className="px-2.5 py-1 rounded-control bg-accent/20 hover:bg-accent/30 text-accent border border-accent/30 font-semibold cursor-pointer transition-colors"
          >
            Sync Now
          </button>
        </div>
      ) : null}
    </aside>
  );
};

