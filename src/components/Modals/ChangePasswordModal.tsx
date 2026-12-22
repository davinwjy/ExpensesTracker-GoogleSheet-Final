import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole, X } from 'lucide-react';
import { firestoreService } from '../../lib/firestoreService';
import { useBackClose } from '../../lib/backStack';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  email?: string;
}

const MIN_LENGTH = 8;

const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  autoComplete: string;
  hint?: string;
  autoFocus?: boolean;
}> = ({ id, label, value, onChange, show, autoComplete, hint, autoFocus }) => (
  <label htmlFor={id} className="block space-y-1.5">
    <span className="text-xs font-semibold text-ink">{label}</span>
    <input
      id={id}
      type={show ? 'text' : 'password'}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3.5 py-3 bg-paper border border-rule rounded-control text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent"
    />
    {hint && <span className="block text-[11px] text-ink-soft">{hint}</span>}
  </label>
);

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({ isOpen, onClose, email }) => {
  useBackClose(isOpen, onClose);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCurrent('');
    setNext('');
    setConfirm('');
    setShow(false);
    setBusy(false);
    setError('');
    setDone(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, busy]);

  if (!isOpen) return null;

  const tooShort = next.length > 0 && next.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && confirm !== next;
  const sameAsOld = next.length > 0 && next === current;
  const canSubmit = !busy && current.length > 0 && next.length >= MIN_LENGTH && confirm === next && !sameAsOld;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      await firestoreService.changePassword(current, next);
      setDone(true);
    } catch (err: any) {
      setError(err?.message || 'Could not change your password. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      data-exit
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 animate-in fade-in"
    >
      <div className="relative w-full sm:max-w-md bg-sheet border border-rule rounded-t-panel sm:rounded-panel text-ink shadow-lg animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95">
        <div className="flex items-center justify-between px-5 py-4 border-b border-rule">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-control bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <LockKeyhole className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="change-password-title" className="text-base font-semibold text-ink">
                Change Password
              </h3>
              {email && <p className="text-xs text-ink-soft truncate">{email}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center rounded-full text-ink-soft hover:text-ink hover:bg-ink/[0.06] cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start gap-3 p-3.5 rounded-control bg-income/10 text-income">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold">Password changed</p>
                <p className="text-ink-soft mt-0.5">Use the new password the next time you sign in on any device.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-control bg-accent text-on-accent text-sm font-semibold hover:opacity-90 cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <PasswordField
              id="cp-current"
              label="Current password"
              value={current}
              onChange={(v) => {
                setCurrent(v);
                setError('');
              }}
              show={show}
              autoComplete="current-password"
              autoFocus
            />
            <PasswordField
              id="cp-new"
              label="New password"
              value={next}
              onChange={(v) => {
                setNext(v);
                setError('');
              }}
              show={show}
              autoComplete="new-password"
              hint={`At least ${MIN_LENGTH} characters.`}
            />
            <PasswordField
              id="cp-confirm"
              label="Confirm new password"
              value={confirm}
              onChange={(v) => {
                setConfirm(v);
                setError('');
              }}
              show={show}
              autoComplete="new-password"
            />

            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer"
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {show ? 'Hide passwords' : 'Show passwords'}
            </button>

            {(error || tooShort || mismatch || sameAsOld) && (
              <p role="alert" className="text-xs font-medium text-expense">
                {error ||
                  (tooShort
                    ? `New password needs at least ${MIN_LENGTH} characters.`
                    : sameAsOld
                      ? 'New password must be different from the current one.'
                      : 'The new passwords do not match.')}
              </p>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full py-3 rounded-control bg-accent text-on-accent text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? 'Changing…' : 'Change Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
