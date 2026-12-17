import React, { useState, useEffect } from 'react';
import { X, FileSpreadsheet, CheckCircle2, AlertCircle, RefreshCw, Copy, Check, ExternalLink, Link2, ChevronDown, Info } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { useAuth } from '../../context/AuthContext';
import { APPS_SCRIPT_TEMPLATE_CODE, getStoredAppsScriptUrl, isEmailExplicitlyDisconnected } from '../../lib/appsScriptService';

interface GoogleSheetSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GoogleSheetSetupModal: React.FC<GoogleSheetSetupModalProps> = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const {
    appsScriptUrl,
    setAppsScriptUrl,
    disconnectAppsScript,
    isAppsScriptConnected,
    syncAppsScriptNow,
    isAppsScriptSyncing,
    pushAllDataToGoogleSheet,
    showNotification,
  } = useFinance();

  const [inputUrl, setInputUrl] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const wasOpenRef = React.useRef(false);

  useEffect(() => {
    if (isOpen) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        if (isEmailExplicitlyDisconnected(user?.email)) {
          setInputUrl('');
          return;
        }

        if (appsScriptUrl) {
          setInputUrl(appsScriptUrl);
        } else if (user?.email) {
          const prefilled = getStoredAppsScriptUrl(user.email);
          setInputUrl(prefilled || '');
        } else {
          setInputUrl('');
        }
      }
    } else {
      wasOpenRef.current = false;
      setShowSetup(false);
      setStatusMessage(null);
    }
  }, [isOpen, appsScriptUrl, user?.email]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE_CODE);
      setIsCopied(true);
      showNotification({
        title: 'Apps Script Code Copied',
        message: 'Paste it into Extensions -> Apps Script in your Google Sheet.',
        type: 'success',
      });
      setTimeout(() => setIsCopied(false), 3000);
    } catch {
      // fallback
    }
  };

  const handleSaveAndTest = async () => {
    const trimmed = inputUrl.trim();
    if (!trimmed || !trimmed.startsWith('https://script.google.com')) {
      setStatusMessage({
        type: 'error',
        text: 'Please enter a valid Google Apps Script Web App URL (starting with https://script.google.com/macros/s/...)',
      });
      return;
    }

    setIsTesting(true);
    setStatusMessage(null);

    try {
      const { sheetWasEmpty } = await setAppsScriptUrl(trimmed);
      // A brand-new sheet gets the data recorded so far. A sheet that already has data is never overwritten.
      let copied = 0;
      if (sheetWasEmpty) {
        const res = await pushAllDataToGoogleSheet(trimmed);
        copied = res.pushedCount.expenses;
      }
      setStatusMessage({
        type: 'success',
        text:
          copied > 0
            ? `Google Sheet connected. ${copied} existing transactions were copied into it. New entries sync automatically.`
            : `Google Apps Script connected and linked to ${user?.email || 'your account'}! Data is synced automatically.`,
      });
      showNotification({
        title: 'Google Sheet Linked to Account',
        message: `Web App URL has been saved to cloud account ${user?.email || ''}.`,
        type: 'success',
      });
    } catch (err: any) {
      console.error('Apps Script setup error:', err);
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to connect to Apps Script URL. Make sure "Who has access" is set to "Anyone".',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await disconnectAppsScript();
      setInputUrl('');
      setStatusMessage({
        type: 'info',
        text: 'Google Apps Script connection has been disconnected from this account.',
      });
    } catch {
      // ignore
    }
  };

  const handleManualSync = async () => {
    try {
      await syncAppsScriptNow();
      setStatusMessage({
        type: 'success',
        text: 'Data successfully synced from Google Sheet!',
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to perform manual sync.',
      });
    }
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const shortUrl = appsScriptUrl
    ? appsScriptUrl.replace(/^https:\/\/script\.google\.com\/macros\/s\//, '').replace(/\/exec$/, '')
    : '';
  const setupVisible = !isAppsScriptConnected || showSetup;

  const chip =
    'inline-flex items-center gap-1 h-8 px-2.5 rounded-control border border-rule bg-sheet text-ink text-xs font-semibold hover:bg-ink/[0.05] cursor-pointer shrink-0';

  const steps: Array<{ title: string; hint?: React.ReactNode; action?: React.ReactNode; body?: React.ReactNode }> = [
    {
      title: 'Create an empty sheet',
      hint: 'Existing data is copied in when you connect.',
      action: (
        <a href="https://sheets.new" target="_blank" rel="noopener noreferrer" className={chip}>
          <ExternalLink className="w-3.5 h-3.5" />
          New
        </a>
      ),
    },
    {
      title: 'Paste the script',
      hint: (
        <>
          <b className="text-ink">Extensions → Apps Script</b>, replace the code, save.
        </>
      ),
      action: (
        <button type="button" onClick={handleCopyCode} className={chip}>
          {isCopied ? <Check className="w-3.5 h-3.5 text-income" /> : <Copy className="w-3.5 h-3.5" />}
          {isCopied ? 'Copied' : 'Copy'}
        </button>
      ),
    },
    {
      title: 'Deploy as web app',
      hint: (
        <>
          <b className="text-ink">Deploy → New deployment → Web app</b>, execute as <b className="text-ink">Me</b>, access{' '}
          <b className="text-ink">Anyone</b>. Copy the URL.
        </>
      ),
    },
    {
      title: 'Paste the URL',
      body: (
        <div className="mt-1.5 space-y-1.5">
          <div className="flex gap-2">
            <label htmlFor="gs-webapp-url" className="sr-only">
              Web app URL
            </label>
            <input
              id="gs-webapp-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/…"
              className="min-w-0 flex-1 h-10 px-3 bg-paper border border-rule rounded-control text-[13px] text-ink placeholder:text-ink-soft focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
            />
            <button
              type="button"
              onClick={handleSaveAndTest}
              disabled={isTesting || !inputUrl.trim()}
              className="h-10 px-3.5 rounded-control bg-accent text-on-accent text-[13px] font-semibold flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isTesting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              {isTesting ? 'Testing…' : isAppsScriptConnected ? 'Reconnect' : 'Connect'}
            </button>
          </div>
          {user?.email?.toLowerCase() === 'davinwijaya16@gmail.com' && (
            <p className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              <CheckCircle2 className="w-3 h-3 text-income shrink-0" />
              This account has a pre-filled web app URL.
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gs-setup-title"
      onClick={handleBackdropClick}
      data-exit
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 animate-in fade-in"
    >
      <div className="relative w-full sm:max-w-md max-h-[92vh] flex flex-col bg-sheet border border-rule rounded-t-panel sm:rounded-panel text-ink shadow-lg animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95">
        {/* Header */}
        <div className="flex items-center gap-2.5 pl-4 pr-2 py-2.5 border-b border-rule shrink-0">
          <div className="w-8 h-8 rounded-control bg-accent/15 text-accent flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <h3 id="gs-setup-title" className="text-[15px] font-semibold text-ink">
            Google Sheet
          </h3>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
              isAppsScriptConnected ? 'bg-income/10 text-income' : 'bg-ink/[0.06] text-ink-soft'
            }`}
          >
            {isAppsScriptConnected ? 'Connected' : 'Optional'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ml-auto w-10 h-10 flex items-center justify-center rounded-full text-ink-soft hover:text-ink hover:bg-ink/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pt-3 space-y-3 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Connected summary */}
          {isAppsScriptConnected ? (
            <section className="rounded-control border border-rule bg-ink/[0.03] p-3 space-y-2.5">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink truncate">
                  Syncing{user?.email ? ` · ${user.email}` : ''}
                </p>
                <p className="text-[11px] text-ink-soft font-mono truncate" title={appsScriptUrl}>
                  {shortUrl}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={isAppsScriptSyncing}
                  className="flex-1 h-9 rounded-control bg-accent text-on-accent text-[13px] font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isAppsScriptSyncing ? 'animate-spin' : ''}`} />
                  {isAppsScriptSyncing ? 'Syncing…' : 'Sync now'}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="h-9 px-3 rounded-control border border-rule text-[13px] font-semibold text-expense hover:bg-expense/10 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            </section>
          ) : (
            <p className="flex items-start gap-1.5 text-xs text-ink-soft">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-accent" />
              Your data is already saved in your account. A sheet keeps a live copy too.
            </p>
          )}

          {/* Feedback */}
          {statusMessage && (
            <div
              role="status"
              className={`flex items-start gap-1.5 px-2.5 py-2 rounded-control text-xs font-medium ${
                statusMessage.type === 'success'
                  ? 'bg-income/10 text-income'
                  : statusMessage.type === 'error'
                  ? 'bg-expense/10 text-expense'
                  : 'bg-accent/10 text-ink'
              }`}
            >
              {statusMessage.type === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-px" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Setup steps: shown when not connected, folded away when connected */}
          {isAppsScriptConnected && (
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              aria-expanded={showSetup}
              className="w-full flex items-center justify-between h-9 text-[13px] font-semibold text-ink-soft hover:text-ink cursor-pointer"
            >
              Change sheet
              <ChevronDown className={`w-4 h-4 transition-transform ${showSetup ? 'rotate-180' : ''}`} />
            </button>
          )}

          {setupVisible && (
            <ol className="relative">
              {steps.map((step, i) => (
                <li key={step.title} className="relative flex gap-2.5 pb-3 last:pb-0">
                  {i < steps.length - 1 && (
                    <span className="absolute left-[11px] top-7 bottom-0.5 w-px bg-rule" aria-hidden="true" />
                  )}
                  <span className="w-6 h-6 mt-0.5 rounded-full bg-accent/15 text-accent text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-ink leading-6">{step.title}</p>
                        {step.hint && <p className="text-xs text-ink-soft leading-snug">{step.hint}</p>}
                      </div>
                      {step.action}
                    </div>
                    {step.body}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};
