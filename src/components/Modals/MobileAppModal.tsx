import React, { useState } from 'react';
import {
  Smartphone,
  Download,
  CheckCircle2,
  ExternalLink,
  X,
  Share2,
  PlusSquare,
  ShieldCheck,
  Flame,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useAuth } from '../../context/AuthContext';
import { defaultFirebaseConfig } from '../../lib/defaultFirebaseConfig';

interface MobileAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MobileAppModal: React.FC<MobileAppModalProps> = ({ isOpen, onClose }) => {
  const { isInstallable, isIOS, install } = usePWAInstall();
  useAuth();
  const [activeTab, setActiveTab] = useState<'pwa' | 'apk'>('pwa');
  const [installSuccess, setInstallSuccess] = useState(false);
  const [isRefreshingUi, setIsRefreshingUi] = useState(false);

  const apkDownloadUrl = 'https://github.com/davinwjy/ExpensesTracker/releases';

  if (!isOpen) return null;

  const handlePwaInstall = async () => {
    const success = await install();
    if (success) {
      setInstallSuccess(true);
      setTimeout(() => onClose(), 2000);
    }
  };

  const handleForceRefreshUi = async () => {
    setIsRefreshingUi(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // ignore errors
    }
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      {/* Backdrop */}
      <div onClick={onClose} className="fixed inset-0 bg-black/80 transition-opacity" />

      {/* Modal Dialog Card */}
      <div className="relative w-full max-w-xl bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[92vh] sm:max-h-[88vh] z-10 overflow-hidden animate-in slide-in-from-bottom-5 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        {/* Mobile Drag Indicator */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0 bg-ink/[0.04]">
          <div className="w-8 h-1 rounded-full bg-ink/10" />
        </div>

        {/* Header */}
        <div className="p-3.5 sm:p-4 border-b border-rule bg-ink/[0.04] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-control bg-accent/15 border border-accent/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-ink stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif text-lg font-semibold text-ink">WealthTrack Mobile app</h3>
                <span className="text-xs font-semibold px-1.5 py-0.5 rounded-control bg-accent/15 border border-accent/30 text-accent">
                  ANDROID & iOS
                </span>
              </div>
              <p className="text-xs text-ink-soft">Local Device Installation & Real-Time Replication</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-ink-soft hover:text-ink rounded-control hover:bg-ink/10 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sync Status Banner */}
        <div className="px-3.5 sm:px-4 py-2 bg-ink/[0.04] border-b border-rule flex items-center justify-between gap-2 text-xs text-ink shrink-0">
          <div className="flex items-center gap-2 truncate">
            <Flame className="w-3.5 h-3.5 text-ink shrink-0" />
            <div className="truncate">
              <strong>REPLICATION STATUS:</strong> CONNECTED TO{' '}
              <span className=" text-ink">{defaultFirebaseConfig?.projectId || 'expenses-tracker-davin'}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleForceRefreshUi}
            disabled={isRefreshingUi}
            className="flex items-center gap-1 px-2 py-1 rounded-control bg-accent hover:opacity-90 text-on-accent text-xs font-semibold transition-colors cursor-pointer shrink-0"
            title="Clear cached UI and reload latest version"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshingUi ? 'animate-spin' : ''}`} />
            <span>Update UI</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1 min-h-0">
          {/* Tabs: PWA 1-Click vs Direct APK */}
          <div className="grid grid-cols-2 p-1 bg-ink/[0.04] border border-rule rounded-panel text-xs font-semibold">
            <button
              onClick={() => setActiveTab('pwa')}
              className={`py-2 px-3 rounded-control transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'pwa'
                  ? 'bg-accent text-on-accent font-semibold '
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>PWA deployment</span>
            </button>
            <button
              onClick={() => setActiveTab('apk')}
              className={`py-2 px-3 rounded-control transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'apk'
                  ? 'bg-accent text-on-accent font-semibold'
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Standalone APK File</span>
            </button>
          </div>

          {activeTab === 'pwa' ? (
            <div className="space-y-3.5">
              <div className="p-3.5 sm:p-4 rounded-panel bg-ink/[0.04] border border-rule space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-control bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0 mt-0.5">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="text-xs space-y-1">
                    <h4 className="font-semibold text-ink text-sm">Direct 1-Click Installation</h4>
                    <p className="text-ink-soft leading-relaxed">
                      The easiest path for Android & iPhone. Installed directly onto your home screen with full app icon support, fullscreen view, and instant live UI updates.
                    </p>
                  </div>
                </div>

                {/* Android / Desktop Prompt Button */}
                {isInstallable && (
                  <button
                    onClick={handlePwaInstall}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-panel bg-accent hover:opacity-90 text-on-accent font-semibold text-xs transition-all cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Install App to Home Screen</span>
                  </button>
                )}

                {installSuccess && (
                  <div className="p-2.5 rounded-control bg-accent/20 border border-accent/30 text-accent text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>App successfully installed on your device!</span>
                  </div>
                )}

                {/* Instructions for Android Chrome */}
                {!isInstallable && !isIOS && (
                  <div className="space-y-1.5 pt-2 border-t border-rule text-xs text-ink-soft">
                    <p className="font-semibold text-ink">How to install in Google Chrome (Android):</p>
                    <ol className="space-y-1 text-ink-soft list-decimal list-inside pl-1 text-xs leading-relaxed">
                      <li>Open this website in Google Chrome on your device.</li>
                      <li>Tap the three dots icon (<strong>⋮</strong>) in the top right corner.</li>
                      <li>Select <strong>"Add to Home Screen"</strong> (or <strong>"Install app"</strong>).</li>
                      <li>WealthTrack is now ready in your app drawer with real-time UI updates!</li>
                    </ol>
                  </div>
                )}

                {/* iOS Instructions */}
                {isIOS && (
                  <div className="space-y-1.5 pt-2 border-t border-rule text-xs text-ink-soft">
                    <p className="font-semibold text-ink">How to install in Safari (iPhone / iPad):</p>
                    <ol className="space-y-1 text-ink-soft list-decimal list-inside pl-1 text-xs leading-relaxed">
                      <li className="flex items-center gap-1">
                        <span>1. Tap the</span>
                        <Share2 className="w-3.5 h-3.5 text-ink inline" />
                        <span><strong>Share</strong> button at the bottom of Safari.</span>
                      </li>
                      <li className="flex items-center gap-1">
                        <span>2. Scroll down and tap</span>
                        <PlusSquare className="w-3.5 h-3.5 text-ink inline" />
                        <span><strong>Add to Home Screen</strong>.</span>
                      </li>
                      <li>3. Tap <strong>Add</strong> in the top right corner.</li>
                    </ol>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="p-3.5 sm:p-4 rounded-panel bg-ink/[0.04] border border-rule space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-control bg-accent/15 border border-accent/30 text-accent flex items-center justify-center shrink-0 mt-0.5">
                    <Download className="w-4 h-4" />
                  </div>
                  <div className="text-xs space-y-1">
                    <h4 className="font-semibold text-ink text-sm">Download Standalone APK File</h4>
                    <p className="text-ink-soft leading-relaxed">
                      Native Android package (.apk) automatically built from your repository whenever changes are pushed to GitHub.
                    </p>
                  </div>
                </div>

                <div className="p-2.5 rounded-control bg-sheet border border-rule space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-soft">File Name:</span>
                    <span className=" text-ink font-semibold">WealthTrack-Pro.apk</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-soft">Package ID:</span>
                    <span className=" text-ink text-xs">com.wealthtrack.app</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-soft">Android Support:</span>
                    <span className="text-ink text-xs">Android 8.0 up to Android 15</span>
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  {/* Direct APK Download Button */}
                  <a
                    href={apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-panel text-on-accent font-semibold text-xs transition-all cursor-pointer bg-accent"
                  >
                    <Download className="w-4 h-4 stroke-[2.5]" />
                    <span>Download Standalone APK File</span>
                    <ExternalLink className="w-3.5 h-3.5 ml-1" />
                  </a>

                  {/* APK URL Section */}
                  <div className="p-2.5 rounded-control bg-ink/[0.04] border border-rule space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-soft text-xs font-semibold">
                        APK Direct Link:
                      </span>
                    </div>

                    <div className="p-2 rounded-control bg-sheet border border-rule text-xs text-ink break-all select-all">
                      {apkDownloadUrl}
                    </div>

                    <div className="pt-1 flex items-center justify-between text-xs text-ink-soft border-t border-rule">
                      <span>GitHub Repository:</span>
                      <a
                        href="https://github.com/davinwjy/ExpensesTracker/releases"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-ink-soft hover:text-ink underline inline-flex items-center gap-1"
                      >
                        <span>Releases Page</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sync Guarantee Card */}
          <div className="p-3 rounded-panel bg-ink/[0.04] border border-rule flex items-center gap-2.5 text-xs text-ink">
            <ShieldCheck className="w-4 h-4 text-ink shrink-0" />
            <span className="text-xs">
              <strong>100% Automatic Sync:</strong> Ledger balances, transactions, and investments reflect instantly across all your devices.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-rule bg-ink/[0.04] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleForceRefreshUi}
            disabled={isRefreshingUi}
            className="px-3 py-2 text-xs font-semibold text-ink hover:bg-accent/10 rounded-panel border border-accent/30 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingUi ? 'animate-spin' : ''}`} />
            <span>Force Reload UI</span>
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-ink-soft hover:text-ink bg-ink/10 hover:bg-ink/10 rounded-panel transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
