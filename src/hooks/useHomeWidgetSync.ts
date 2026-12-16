import { useEffect, useMemo, useRef } from 'react';
import { useFinance } from '../context/FinanceContext';
import { clearHomeWidget, isNativeAndroid, updateHomeWidget } from '../lib/nativeBridge';
import { buildWidgetSummary } from '../lib/widgetSummary';

/**
 * Keeps the Android home screen widget in sync with the app's data: today's and this month's
 * spending plus budget left. Respects privacy mode (amounts are masked on the home screen too).
 */
export function useHomeWidgetSync(isSignedIn: boolean) {
  const { transactions, isPrivacyMode, getBudgetProgressForMonth } = useFinance();
  const wasSignedInRef = useRef(false);

  const budget = useMemo(() => {
    if (!isSignedIn || !isNativeAndroid()) return null;
    try {
      const s = getBudgetProgressForMonth();
      return {
        totalBudgeted: s.totalBudgeted,
        totalSpent: s.totalSpent,
        totalRemaining: s.totalRemaining,
        overallPercent: s.overallPercent,
      };
    } catch {
      return null;
    }
  }, [isSignedIn, getBudgetProgressForMonth]);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    if (!isSignedIn) {
      if (wasSignedInRef.current) void clearHomeWidget();
      wasSignedInRef.current = false;
      return;
    }
    wasSignedInRef.current = true;
    // Debounce bursts of data updates (sync, realtime snapshots) into one widget refresh.
    const timer = setTimeout(() => {
      void updateHomeWidget({ ...buildWidgetSummary(transactions, budget, isPrivacyMode) });
    }, 1200);
    return () => clearTimeout(timer);
  }, [isSignedIn, transactions, budget, isPrivacyMode]);

  // Refresh when the app comes back to the foreground (the date may have changed).
  useEffect(() => {
    if (!isNativeAndroid() || !isSignedIn) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void updateHomeWidget({ ...buildWidgetSummary(transactions, budget, isPrivacyMode) });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isSignedIn, transactions, budget, isPrivacyMode]);
}
