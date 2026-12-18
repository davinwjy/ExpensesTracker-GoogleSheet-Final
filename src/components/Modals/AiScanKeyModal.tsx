import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Eye, EyeOff, Loader2, ScanLine, X } from 'lucide-react';
import { getGeminiApiKey, setGeminiApiKey, testGeminiApiKey } from '../../lib/geminiDirect';
import { useBackClose } from '../../lib/backStack';

interface AiScanKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const API_KEY_PAGE = 'https://aistudio.google.com/apikey';

export const AiScanKeyModal: React.FC<AiScanKeyModalProps> = ({ isOpen, onClose }) => {
  useBackClose(isOpen, onClose);
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const current = getGeminiApiKey();
    setSaved(current);
    setValue(current);
    setShow(false);
    setStatus(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async () => {
    const key = value.trim();
    if (!key) return;
    setBusy(true);
    setStatus(null);
    const res = await testGeminiApiKey(key);
    if (!res.ok) {
      setBusy(false);
      setStatus({ ok: false, text: res.message });
      return;
    }
    setSaved(key);
    try {
      await setGeminiApiKey(key);
      setStatus({ ok: true, text: 'Saved to your account. AI Scan now reads receipts with Gemini.' });
    } catch {
      setStatus({ ok: true, text: 'Saved on this device. It could not be saved to your account yet; it will be after you sign in again.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setSaved('');
    setValue('');
    try {
      await setGeminiApiKey('');
      setStatus({ ok: true, text: 'Key removed. Scans use on-device text reading.' });
    } catch {
      setStatus({ ok: false, text: 'Removed on this device, but not from your account. Try again when online.' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-scan-key-title"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      data-exit
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 animate-in fade-in"
    >
      <div className="relative w-full sm:max-w-md bg-sheet border border-rule rounded-t-panel sm:rounded-panel text-ink shadow-lg animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95">
        <div className="flex items-center justify-between px-5 py-4 border-b border-rule">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-control bg-accent/15 text-accent flex items-center justify-center">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h3 id="ai-scan-key-title" className="text-base font-semibold text-ink">AI Scan</h3>
              <p className="text-xs text-ink-soft">{saved ? 'Gemini key active' : 'Using on-device text reading'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center rounded-full text-ink-soft hover:text-ink hover:bg-ink/[0.06] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-ink-soft">
            Add a free Gemini API key to read receipts and payment proofs more accurately. The key is stored only on this
            device.
          </p>

          <ol className="text-xs text-ink-soft space-y-1 list-decimal list-inside">
            <li>
              Open{' '}
              <a href={API_KEY_PAGE} target="_blank" rel="noopener noreferrer" className="text-accent font-semibold inline-flex items-center gap-0.5">
                Google AI Studio <ExternalLink className="w-3 h-3" />
              </a>{' '}
              and sign in.
            </li>
            <li>Tap <b>Create API key</b>, then copy it.</li>
            <li>Paste it below and tap <b>Save</b>.</li>
          </ol>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink">Gemini API key</span>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setStatus(null);
                }}
                placeholder="AIza…"
                className="w-full pl-3.5 pr-11 py-3 bg-paper border border-rule rounded-control text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide key' : 'Show key'}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {status && (
            <p
              role="status"
              className={`text-xs font-medium flex items-center gap-1.5 ${status.ok ? 'text-income' : 'text-expense'}`}
            >
              {status.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {status.text}
            </p>
          )}

          <div className="flex gap-2">
            {saved && (
              <button
                type="button"
                onClick={handleRemove}
                className="px-4 py-3 rounded-control border border-rule text-sm font-semibold text-expense hover:bg-expense/10 cursor-pointer"
              >
                Remove
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={busy || !value.trim() || value.trim() === saved}
              className="flex-1 py-3 rounded-control bg-accent text-on-accent text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Checking key…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
