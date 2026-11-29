import React, { useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  X,
  Copy,
  Check,
  ExternalLink,
  ArrowRight,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useAuth } from '../context/AuthContext';
import { APPS_SCRIPT_TEMPLATE_CODE } from '../lib/appsScriptService';

export const GoogleSheetConnectBanner: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const { appsScriptUrl, setIsGoogleSheetSetupOpen, showNotification } = useFinance();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  // Check user-specific dismissal preference
  useEffect(() => {
    if (!user?.id) return;
    try {
      const dismissed = localStorage.getItem(`wealthtrack_hide_gsheet_banner_${user.id}`);
      if (dismissed === 'true') {
        setIsDismissed(true);
      } else {
        setIsDismissed(false);
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  // If already connected, or not logged in, or explicitly dismissed, do not render
  if (!isAuthenticated || appsScriptUrl || isDismissed) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    if (user?.id) {
      try {
        localStorage.setItem(`wealthtrack_hide_gsheet_banner_${user.id}`, 'true');
      } catch {
        // ignore
      }
    }
  };

  const handleCopyCode = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE_CODE);
      setIsCopied(true);
      showNotification({
        title: 'Kode Apps Script Disalin!',
        message: 'Silakan paste di menu Extensions -> Apps Script pada Google Sheet Anda.',
        type: 'success',
      });
      setTimeout(() => setIsCopied(false), 3000);
    } catch {
      // ignore
    }
  };

  const handleOpenSetupModal = () => {
    setIsGoogleSheetSetupOpen(true);
  };

  return (
    <div className="relative mb-5 overflow-hidden rounded-panel border border-accent/30 p-4 sm:p-5 transition-all duration-300 bg-accent/10">
      {/* Background Subtle Glow */}
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-accent/10 blur-2xl" />

      {/* Main Banner Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-panel bg-accent/15 border border-accent/30 text-accent">
            <FileSpreadsheet className="h-5 w-5" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-lg font-semibold text-ink flex items-center gap-1.5">
                <span>Google Sheet Belum Terhubung ke Akun Anda</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-control text-xs font-semibold bg-accent/10 text-ink border border-accent/30">
                  Cloud Binding
                </span>
              </h3>
            </div>
            <p className="text-xs text-ink-soft max-w-2xl leading-relaxed">
              Hubungkan Google Apps Script untuk mencadangkan seluruh data transaksi & investasi secara otomatis. Link akan langsung terikat ke akun <strong className="text-ink">{user?.email}</strong> di semua perangkat.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-sheet hover:bg-ink/[0.06] text-ink border border-rule text-xs font-semibold transition-colors cursor-pointer"
          >
            <span>{isExpanded ? 'Tutup Panduan' : 'Lihat Langkah Cepat'}</span>
            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={handleOpenSetupModal}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-control bg-accent hover:opacity-90 text-on-accent text-xs font-semibold transition-all cursor-pointer"
          >
            <span>Hubungkan</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={handleDismiss}
            title="Sembunyikan banner"
            className="p-1.5 rounded-control text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Expandable Step-by-Step Walkthrough */}
      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-rule space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between text-xs font-semibold text-ink pb-1">
            <span className="flex items-center gap-1.5 text-ink">
              <Sparkles className="h-3.5 w-3.5" />
              <span>3 Langkah Mudah Menghubungkan Google Sheet:</span>
            </span>
            <span className="text-xs text-ink-soft font-normal">Hanya perlu 1x setup</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Step 1 */}
            <div className="p-3.5 rounded-panel bg-sheet border border-rule space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/20 text-accent text-xs font-semibold">
                    1
                  </span>
                  <span className="text-xs font-semibold text-ink">Salin Script</span>
                </div>
                <p className="text-xs text-ink-soft leading-normal">
                  Buka Google Sheet Anda &rarr; Klik menu <b>Extensions</b> &rarr; <b>Apps Script</b> &rarr; Tempel kode ini.
                </p>
              </div>

              <button
                onClick={handleCopyCode}
                className="mt-2 w-full py-1.5 px-2.5 rounded-control bg-accent/10 hover:bg-accent/10 border border-accent/30 text-ink text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {isCopied ? <Check className="h-3.5 w-3.5 text-income" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{isCopied ? 'Kode Script Tersalin!' : 'Salin Kode Apps Script'}</span>
              </button>
            </div>

            {/* Step 2 */}
            <div className="p-3.5 rounded-panel bg-sheet border border-rule space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/20 text-accent text-xs font-semibold">
                  2
                </span>
                <span className="text-xs font-semibold text-ink">Deploy Web App</span>
              </div>
              <ul className="text-xs text-ink-soft space-y-1 leading-normal list-disc list-inside">
                <li>Klik <b>Deploy &rarr; New deployment</b></li>
                <li>Pilih tipe: <b>Web app</b></li>
                <li>Execute as: <b>Me</b></li>
                <li>Who has access: <b className="text-ink">Anyone</b></li>
              </ul>
            </div>

            {/* Step 3 */}
            <div className="p-3.5 rounded-panel bg-sheet border border-rule space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/20 text-accent text-xs font-semibold">
                    3
                  </span>
                  <span className="text-xs font-semibold text-ink">Bind ke Akun</span>
                </div>
                <p className="text-xs text-ink-soft leading-normal">
                  Salin Web App URL dan tempel ke dialog koneksi. URL otomatis terikat ke akun cloud Anda selamanya.
                </p>
              </div>

              <button
                onClick={handleOpenSetupModal}
                className="mt-2 w-full py-1.5 px-2.5 rounded-control bg-accent hover:opacity-90 text-on-accent text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Masukkan URL &rarr;</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1 text-xs text-ink-soft">
            <ShieldCheck className="h-3.5 w-3.5 text-ink shrink-0" />
            <span>Koneksi aman langsung antar browser/APK dan Google Sheet pribadi Anda tanpa server pihak ketiga.</span>
          </div>
        </div>
      )}
    </div>
  );
};
