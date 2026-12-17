import React, { useEffect } from 'react';
import {
  CheckCircle2,
  X,
  ArrowDownRight,
  Receipt,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatIdr } from '../lib/formatters';

export const GlobalNotificationPopup: React.FC = () => {
  const { notification, closeNotification } = useFinance();

  // Play identical soft completion chime sound on notification activation
  useEffect(() => {
    if (!notification) return;

    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const now = ctx.currentTime;

      // First tone (C5 - 523.25 Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now);
      gain1.gain.setValueAtTime(0.12, now);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.25);

      // Second tone (E5 - 659.25 Hz) slightly offset for a gentle arpeggio chime
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(659.25, now + 0.08);
      gain2.gain.setValueAtTime(0.14, now + 0.08);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.08);
      osc2.stop(now + 0.35);

      setTimeout(() => {
        try {
          if (ctx.state !== 'closed') ctx.close();
        } catch {}
      }, 450);
    } catch {
      // Audio playback restrictions or unhandled context
    }

    // Auto-dismiss popup after 2.5 seconds (2500ms)
    const duration = notification.durationMs || 2500;
    const timer = setTimeout(() => {
      closeNotification();
    }, duration);

    return () => clearTimeout(timer);
  }, [notification, closeNotification]);

  if (!notification) return null;

  const isExpense = notification.txType === 'expense';
  const isIncome = notification.txType === 'income';

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-exit
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] pointer-events-auto max-w-[92vw] sm:max-w-md"
    >
      <div
        className={`flex items-center gap-2.5 px-3.5 py-2 rounded-full border text-xs font-medium shadow-lg animate-in fade-in slide-in-from-top-3 ${
          isExpense
            ? 'bg-sheet text-ink border-rule '
            : isIncome
            ? 'bg-sheet text-ink border-rule '
            : notification.type === 'error'
            ? 'bg-sheet text-ink border-rule '
            : 'bg-sheet text-ink border-rule '
        }`}
      >
        {/* Status Icon */}
        <div className="flex-shrink-0">
          {isExpense ? (
            <Receipt className="w-4 h-4 text-expense" />
          ) : isIncome ? (
            <ArrowDownRight className="w-4 h-4 text-income" />
          ) : notification.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-expense" />
          ) : notification.type === 'info' ? (
            <Info className="w-4 h-4 text-ink" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-income" />
          )}
        </div>

        {/* Title + Amount inline text */}
        <div className="truncate flex items-center gap-1.5 max-w-[260px] sm:max-w-[340px]">
          <span className="font-semibold text-ink truncate">
            {notification.title}
          </span>
          {notification.accountName && (
            <span className="text-ink-soft truncate text-xs">
              ({notification.accountName})
            </span>
          )}
          {notification.category && !notification.accountName && (
            <span className="text-ink-soft truncate text-xs">
              ({notification.category})
            </span>
          )}
          {notification.amount !== undefined && (
            <span
              className={` font-semibold tabular-nums shrink-0 text-xs px-1.5 py-0.2 rounded-control ${
                isExpense
                  ? 'text-expense bg-expense/10'
                  : isIncome
                  ? 'text-income bg-income/10'
                  : 'text-ink bg-ink/[0.04] '
              }`}
            >
              {isExpense ? '-' : isIncome ? '+' : ''}
              {formatIdr(notification.amount)}
            </span>
          )}
        </div>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={closeNotification}
          className="p-0.5 rounded-full text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors cursor-pointer shrink-0 ml-0.5"
          title="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
