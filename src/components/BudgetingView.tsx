import React, { useState, useMemo, useEffect } from 'react';
import {
  Target,
  Plus,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Search,
  ChevronDown,
  ChevronUp,
  X,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  Check,
  Save,
  RefreshCw,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  formatIdr,
  formatMasked,
  formatDate,
  CATEGORY_COLORS,
  isExcludedSystemExpenseTransaction,
  sortTransactionsNewestFirst,
} from '../lib/formatters';
import { BudgetProgress } from '../types';

export const BudgetingView: React.FC = () => {
  const {
    accounts,
    budgets,
    transactions,
    isPrivacyMode,
    setIsBudgetModalOpen,
    setEditingBudget,
    setEditingTransaction,
    saveBudget,
    deleteBudget,
    saveBudgetsToSheet,
    loadBudgetsFromSheet,
    isBudgetSyncing,
    isAppsScriptConnected,
    isSheetsConnected,
    setIsGoogleSheetSetupOpen,
    applySmartBudgetsFromLastMonth,
    getBudgetProgressForMonth,
    setIsAddExpenseOpen,
    setTransactionInitialType,
    showNotification,
  } = useFinance();

  // Month navigation: default to current month YYYY-MM
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const [filterStatus, setFilterStatus] = useState<'all' | 'danger' | 'warning' | 'safe'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [isSmartCompareOpen, setIsSmartCompareOpen] = useState<boolean>(false);
  const [isApplyingSmart, setIsApplyingSmart] = useState<boolean>(false);
  const [justSavedToSheet, setJustSavedToSheet] = useState<boolean>(false);

  const isSheetConnected = isAppsScriptConnected || isSheetsConnected;

  // Retrieve latest budget targets from connected Google Sheet upon page/view load
  useEffect(() => {
    if (isSheetConnected) {
      loadBudgetsFromSheet();
    }
  }, [isSheetConnected, loadBudgetsFromSheet]);

  // Compute budget & MoM telemetry
  const {
    items,
    unbudgetedItems,
    prevMonthCategories,
    prevMonthStr,
    totalBudgeted,
    totalSpent,
    totalPrevMonthSpent,
    totalMomDeltaAmount,
    totalMomDeltaPercent,
    totalRemaining,
    overallPercent,
    isOverBudget,
    overBudgetCount,
  } = getBudgetProgressForMonth(selectedMonth);

  // Month formatting helpers
  const monthDisplay = useMemo(() => {
    try {
      const [year, month] = selectedMonth.split('-').map(Number);
      const date = new Date(year, month - 1, 1);
      return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } catch {
      return selectedMonth;
    }
  }, [selectedMonth]);

  const prevMonthDisplay = useMemo(() => {
    try {
      const [year, month] = prevMonthStr.split('-').map(Number);
      const date = new Date(year, month - 1, 1);
      return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    } catch {
      return prevMonthStr;
    }
  }, [prevMonthStr]);

  const handlePrevMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const prev = new Date(year, month - 2, 1);
    setSelectedMonth(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const next = new Date(year, month, 1);
    setSelectedMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleResetCurrentMonth = () => {
    const now = new Date();
    setSelectedMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  };

  const isCurrentMonth = useMemo(() => {
    const now = new Date();
    const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return selectedMonth === current;
  }, [selectedMonth]);

  const warningCount = useMemo(() => items.filter((i) => i.status === 'warning').length, [items]);
  const safeCount = useMemo(() => items.filter((i) => i.status === 'safe').length, [items]);

  // Filtered items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return item.category.toLowerCase().includes(q);
      }
      return true;
    });
  }, [items, filterStatus, searchQuery]);

  // Get transactions for expanded category (matching master-category chart rules)
  const getCategoryTransactions = (catName: string) => {
    const targetLower = catName.trim().toLowerCase();
    return sortTransactionsNewestFirst(
      transactions.filter(
        (tx) =>
          !isExcludedSystemExpenseTransaction(tx, accounts) &&
          (tx.category || '').trim().toLowerCase() === targetLower &&
          tx.date &&
          tx.date.startsWith(selectedMonth)
      )
    );
  };

  const handleEditBudget = (item: BudgetProgress) => {
    const found = budgets.find((b) => b.id === item.budgetId);
    if (found) {
      setEditingBudget(found);
    } else {
      setEditingBudget({
        id: '',
        userId: '',
        category: item.category,
        monthlyLimit: item.monthlyLimit,
        createdAt: '',
        updatedAt: '',
      });
    }
    setIsBudgetModalOpen(true);
  };

  const handleQuickAddUnbudgeted = async (
    categoryName: string,
    limitAmount: number = 2000000,
    existingBudgetId?: string
  ) => {
    await saveBudget(categoryName, limitAmount, selectedMonth, existingBudgetId);
    showNotification({
      type: 'success',
      title: 'Smart Budget Limit Set',
      message: `${categoryName}: limit set to ${formatIdr(limitAmount)} for ${monthDisplay}`,
      amount: limitAmount,
      category: categoryName,
    });
  };

  const handleApplySmartPreset = async (multiplier: number, label: string) => {
    if (isApplyingSmart || prevMonthCategories.length === 0) return;
    setIsApplyingSmart(true);
    try {
      const { updatedCount, totalNewLimit } = await applySmartBudgetsFromLastMonth(
        selectedMonth,
        multiplier
      );
      if (updatedCount > 0) {
        setJustSavedToSheet(true);
        setTimeout(() => setJustSavedToSheet(false), 3000);
        showNotification({
          type: 'success',
          title: `Smart Budget Saved (${label})`,
          message: `Updated & saved ${updatedCount} category limits for ${monthDisplay} (Total: ${formatIdr(totalNewLimit)})`,
          amount: totalNewLimit,
        });
      }
    } finally {
      setIsApplyingSmart(false);
    }
  };

  const handleSaveBudgetsToSheet = async () => {
    if (isBudgetSyncing) return;
    if (!isSheetConnected) {
      await saveBudgetsToSheet();
      setIsGoogleSheetSetupOpen(true);
      showNotification({
        type: 'info',
        title: 'Connect Google Sheet',
        message: 'Budgets saved locally. Connect your Google Sheet to sync across devices.',
      });
      return;
    }

    try {
      const { savedCount } = await saveBudgetsToSheet();
      setJustSavedToSheet(true);
      setTimeout(() => setJustSavedToSheet(false), 3000);
      showNotification({
        type: 'success',
        title: 'Budgets Saved to Google Sheet',
        message: `Successfully pushed ${savedCount} budget target${savedCount === 1 ? '' : 's'} to your connected Google Sheet.`,
        amount: totalBudgeted,
      });
    } catch (err: any) {
      showNotification({
        type: 'error',
        title: 'Failed to Save Budgets',
        message: err?.message || 'Could not sync budget targets to Google Sheet.',
      });
    }
  };

  const handleDeleteBudget = async (id: string, categoryName: string) => {
    if (!window.confirm(`Delete budget limit for ${categoryName}?`)) return;
    try {
      await deleteBudget(id);
      showNotification({
        type: 'info',
        title: 'Budget Limit Removed',
        message: `Limit for ${categoryName} has been removed`,
      });
    } catch (err: any) {
      console.error('Failed to delete budget:', err);
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-12 min-w-0">
      {/* Header & Main CTAs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="sr-only">
            Budgeting & Limits
          </h2>
          <p className="sr-only">
            Compare against {prevMonthDisplay} and manage category limits
          </p>
        </div>

        {/* Month Navigation & Action */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-sheet border border-rule rounded-control p-1">
            <button
              onClick={handlePrevMonth}
              className="p-1 rounded-control text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors cursor-pointer"
              title="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="px-3 py-0.5 text-xs font-semibold text-ink min-w-[125px] text-center whitespace-nowrap">
              {monthDisplay}
            </div>

            <button
              onClick={handleNextMonth}
              className="p-1 rounded-control text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors cursor-pointer"
              title="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!isCurrentMonth && (
            <button
              onClick={handleResetCurrentMonth}
              className="px-3 py-1.5 rounded-full bg-sheet hover:bg-ink/[0.06] text-ink-soft text-xs font-medium border border-rule cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Current Month
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveBudgetsToSheet}
            disabled={isBudgetSyncing}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-medium text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
              justSavedToSheet
                ? 'bg-income/10 text-income border-rule '
                : 'bg-sheet hover:bg-ink/[0.06] text-ink border-rule '
            }`}
            title="Push all current budget targets to your connected Google Sheet"
          >
            {isBudgetSyncing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-ink" />
            ) : justSavedToSheet ? (
              <Check className="w-3.5 h-3.5 text-income" />
            ) : (
              <Save className="w-3.5 h-3.5 text-ink" />
            )}
            <span>
              {isBudgetSyncing
                ? 'Syncing...'
                : justSavedToSheet
                ? 'Saved to Sheet'
                : 'Save to Sheet'}
            </span>
          </button>

          <button
            onClick={() => {
              setEditingBudget(null);
              setIsBudgetModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent hover:opacity-90 text-on-accent font-medium text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Set Limit</span>
          </button>
        </div>
      </div>

      {/* OVERVIEW CARD (Compact Strip + MoM Comparison) */}
      <div className="rounded-panel bg-sheet p-4 sm:p-5 space-y-2.5 min-w-0">
        {/* OVERALL MACRO CONSUMPTION BAR */}
        <div className="space-y-2 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5">
            <div className="min-w-0">
              <span className="block text-xs text-ink-soft font-medium">
                Spent This Month ({monthDisplay})
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <strong className="text-lg sm:text-xl text-expense font-semibold tabular-nums whitespace-nowrap">
                  {formatMasked(totalSpent, 'IDR', isPrivacyMode)}
                </strong>
                <span className="text-xs text-ink-soft tabular-nums whitespace-nowrap">
                  / {formatMasked(totalBudgeted, 'IDR', isPrivacyMode)} limit
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
              {totalPrevMonthSpent > 0 && (
                <span
                  className={`text-xs font-medium tabular-nums whitespace-nowrap ${
                    totalMomDeltaAmount <= 0
                      ? 'text-income '
                      : 'text-expense '
                  } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                >
                  {totalMomDeltaAmount > 0 ? '+' : ''}
                  {totalMomDeltaPercent !== null ? `${totalMomDeltaPercent.toFixed(1)}%` : ''} vs {prevMonthDisplay}
                </span>
              )}

              <span
                className={`inline-block text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                  totalBudgeted === 0
                    ? 'text-ink-soft '
                    : isOverBudget
                    ? 'text-expense '
                    : overallPercent >= 75
                    ? 'text-warn '
                    : 'text-ink '
                }`}
              >
                {totalBudgeted > 0 ? `${overallPercent.toFixed(1)}% Used` : '0.0% Used'}
              </span>
            </div>
          </div>

          {/* Master visual indicator bar */}
          <div className="relative w-full h-2 rounded-full bg-ink/[0.04] border border-rule overflow-hidden">
            <div
              style={{ width: `${Math.min(100, overallPercent)}%` }}
              className={`h-full transition-all duration-300 ${
                isOverBudget
                  ? 'bg-expense'
                  : overallPercent >= 75
                  ? 'bg-warn'
                  : 'bg-accent'
              }`}
            />
          </div>

          {/* Compact Status Line */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-ink-soft">
            <span
              className={`font-medium tabular-nums ${
                totalBudgeted === 0
                  ? 'text-warn '
                  : isOverBudget
                  ? 'text-expense '
                  : 'text-ink '
              } ${isPrivacyMode ? 'privacy-blur' : ''}`}
            >
              {totalBudgeted === 0
                ? totalSpent > 0
                  ? `${formatIdr(totalSpent)} spent without a budget limit`
                  : 'No monthly budget limit set yet'
                : isOverBudget
                ? `Over by ${formatIdr(totalSpent - totalBudgeted)}`
                : `${formatIdr(totalRemaining)} remaining`}
            </span>

            {totalPrevMonthSpent > 0 && (
              <span className="text-ink-soft whitespace-nowrap tabular-nums">
                {prevMonthDisplay}:{' '}
                <strong className={`font-semibold text-ink-soft ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                  {formatMasked(totalPrevMonthSpent, 'IDR', isPrivacyMode)}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Macro Telemetry Strip */}
        <div className="rounded-[16px] bg-ink/[0.04] grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-rule overflow-hidden">
          <div className="p-2 sm:p-2.5 min-w-0">
            <span className="text-xs sm:text-xs text-ink-soft font-medium block truncate">
              Ceiling
            </span>
            <p className={`text-xs sm:text-sm font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalBudgeted, 'IDR', isPrivacyMode)}
            </p>
          </div>
          <div className="p-2 sm:p-2.5 min-w-0">
            <span className="text-xs sm:text-xs text-ink-soft font-medium block truncate">
              Spent ({monthDisplay.split(' ')[0]})
            </span>
            <p className={`text-xs sm:text-sm font-semibold text-expense tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalSpent, 'IDR', isPrivacyMode)}
            </p>
          </div>
          <div className="p-2 sm:p-2.5 min-w-0">
            <span className="text-xs sm:text-xs text-ink-soft font-medium block truncate">
              Last Month ({prevMonthDisplay.split(' ')[0]})
            </span>
            <p className={`text-xs sm:text-sm font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalPrevMonthSpent, 'IDR', isPrivacyMode)}
            </p>
          </div>
          <div className="p-2 sm:p-2.5 min-w-0">
            <span className="text-xs sm:text-xs text-ink-soft font-medium block truncate">
              {totalPrevMonthSpent > 0 ? 'vs Last Month' : 'Remaining'}
            </span>
            {totalPrevMonthSpent > 0 ? (
              <p
                className={`text-xs sm:text-sm font-semibold tabular-nums truncate mt-0.5 ${
                  totalMomDeltaAmount <= 0
                    ? 'text-income '
                    : 'text-expense '
                } ${isPrivacyMode ? 'privacy-blur' : ''}`}
              >
                {totalMomDeltaAmount > 0 ? '+' : ''}
                {formatIdr(totalMomDeltaAmount)}
              </p>
            ) : (
              <p
                className={`text-xs sm:text-sm font-semibold tabular-nums truncate mt-0.5 ${
                  isOverBudget ? 'text-expense ' : 'text-income '
                } ${isPrivacyMode ? 'privacy-blur' : ''}`}
              >
                {isOverBudget
                  ? `-${formatIdr(totalSpent - totalBudgeted)}`
                  : formatMasked(totalRemaining, 'IDR', isPrivacyMode)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* SMART MONTHLY BUDGET ASSISTANT (Compare & Auto-Set from Last Month's Expenses) */}
      {prevMonthCategories.length > 0 && (
        <div className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3.5 min-w-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-ink shrink-0" />
                <h3 className="font-serif text-lg font-bold text-ink">
                  Smart Monthly Budget from {prevMonthDisplay} Expenses
                </h3>
              </div>
              <p className="text-xs text-ink-soft">
                {totalPrevMonthSpent > 0
                  ? `You spent ${formatMasked(totalPrevMonthSpent, 'IDR', isPrivacyMode)} across ${prevMonthCategories.filter((c) => c.prevMonthSpent > 0).length} categories in ${prevMonthDisplay}. Generate ${monthDisplay} limits in one click:`
                  : `Generate smart category limits based on your recorded expense history:`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isApplyingSmart}
                onClick={() => handleApplySmartPreset(0.9, 'Saver -10%')}
                className="px-3 py-1.5 rounded-full bg-ink/[0.04] hover:bg-income/10 text-ink hover:text-income border border-rule text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Saver Target (-10%)
              </button>

              <button
                type="button"
                disabled={isApplyingSmart}
                onClick={() => handleApplySmartPreset(1.0, 'Match 100%')}
                className="px-3 py-1.5 rounded-full bg-accent hover:opacity-90 text-on-accent text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Match Last Month (100%)
              </button>

              <button
                type="button"
                disabled={isApplyingSmart}
                onClick={() => handleApplySmartPreset(1.1, 'Buffered +10%')}
                className="px-3 py-1.5 rounded-full bg-ink/[0.04] hover:bg-accent/10 text-ink hover:text-ink border border-rule text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Buffered (+10%)
              </button>

              <button
                type="button"
                onClick={() => setIsSmartCompareOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-full text-xs font-medium text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{isSmartCompareOpen ? 'Hide Comparison' : 'Compare Categories'}</span>
                {isSmartCompareOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Expandable Category-by-Category Last Month vs Current Month Comparison */}
          {isSmartCompareOpen && (
            <div className="pt-3 border-t border-rule space-y-2 animate-in fade-in">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {prevMonthCategories.map((row) => {
                  const delta = row.currentSpent - row.prevMonthSpent;
                  const isAlreadyMatched =
                    row.currentLimit > 0 && row.currentLimit === row.suggestedSmartLimit;

                  return (
                    <div
                      key={row.category}
                      className="p-3 rounded-[16px] bg-ink/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: CATEGORY_COLORS[row.category] || '#5e8c61',
                            }}
                          />
                          <span className="text-xs font-semibold text-ink truncate">
                            {row.category}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft tabular-nums">
                          <span>
                            {prevMonthDisplay}:{' '}
                            <strong className="text-ink">
                              {formatMasked(row.prevMonthSpent, 'IDR', isPrivacyMode)}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Now:{' '}
                            <strong className="text-ink">
                              {formatMasked(row.currentSpent, 'IDR', isPrivacyMode)}
                            </strong>
                          </span>
                          {row.prevMonthSpent > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  delta <= 0
                                    ? 'text-income font-medium'
                                    : 'text-expense font-medium'
                                }
                              >
                                {delta > 0 ? '+' : ''}
                                {formatIdr(delta)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <span className="text-xs text-ink-soft tabular-nums">
                          Limit:{' '}
                          <strong className="text-ink">
                            {row.currentLimit > 0 ? formatIdr(row.currentLimit) : 'Not set'}
                          </strong>
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            handleQuickAddUnbudgeted(
                              row.category,
                              row.suggestedSmartLimit,
                              row.budgetId
                            )
                          }
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1 ${
                            isAlreadyMatched
                              ? 'bg-income/10 text-income border border-rule'
                              : 'bg-sheet hover:bg-accent/10 text-ink border border-rule '
                          }`}
                        >
                          {isAlreadyMatched ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Set ({formatIdr(row.suggestedSmartLimit)})</span>
                            </>
                          ) : (
                            <span>Set {formatIdr(row.suggestedSmartLimit)}</span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. FILTER & SEARCH STRIP */}
      <div className="rounded-panel bg-sheet p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: `All (${items.length})` },
              { id: 'safe', label: `On Track (${safeCount})` },
              { id: 'warning', label: `Warning (${warningCount})` },
              { id: 'danger', label: `Over Limit (${overBudgetCount})` },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              onClick={() => setFilterStatus(s.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterStatus === s.id
                  ? 'bg-accent text-on-accent border border-transparent '
                  : 'text-ink-soft hover:text-ink hover:bg-ink/[0.06] '
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-auto sm:min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search categories..."
            className="w-full bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-8 pr-7 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 4. CATEGORY BUDGET CARDS GRID */}
      {filteredItems.length === 0 ? (
        <div className="rounded-panel bg-sheet p-4 sm:p-5 text-center space-y-3">
          <Target className="w-10 h-10 text-ink-soft mx-auto" />
          <h3 className="font-serif text-lg font-bold text-ink">
            {items.length === 0
              ? 'No Category Budgets Configured for ' + monthDisplay
              : 'No Budgets Match the Current Filter'}
          </h3>
          <p className="text-xs text-ink-soft max-w-md mx-auto">
            {items.length === 0
              ? prevMonthCategories.length > 0
                ? `Auto-populate your ${monthDisplay} budget limits directly from your ${prevMonthDisplay} expenses or set a manual category limit.`
                : 'Set monthly spending limits for categories to monitor runway consumption and receive over-limit alerts.'
              : 'Try clearing your search query or selecting a different status filter.'}
          </p>
          {items.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {prevMonthCategories.length > 0 && (
                <button
                  onClick={() => handleApplySmartPreset(1.0, 'Match 100%')}
                  className="px-4 py-2 rounded-full bg-ink hover:opacity-90 text-paper font-semibold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-Set from {prevMonthDisplay} Expenses</span>
                </button>
              )}
              <button
                onClick={() => {
                  setEditingBudget(null);
                  setIsBudgetModalOpen(true);
                }}
                className="px-4 py-2 rounded-full bg-ink/[0.04] hover:bg-ink/10 text-ink border border-rule font-semibold text-xs transition-colors cursor-pointer"
              >
                Set Custom Limit
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-3">
          {filteredItems.map((item) => {
            const isExpanded = expandedCategory === item.category;
            const catTransactions = isExpanded ? getCategoryTransactions(item.category) : [];
            const prevSpent = item.prevMonthSpent || 0;
            const momDelta = item.momDeltaAmount ?? item.actualSpent - prevSpent;
            const momPct = item.momDeltaPercent;

            return (
              <div
                key={item.category}
                className={`p-3 sm:p-3.5 rounded-panel bg-sheet border transition-all space-y-2.5 min-w-0 ${
                  item.status === 'danger'
                    ? 'border-rule '
                    : item.status === 'warning'
                    ? 'border-rule '
                    : 'border-rule hover:border-rule '
                }`}
              >
                {/* Card Header: Category & Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          CATEGORY_COLORS[item.category] ||
                          (item.status === 'danger'
                            ? '#a8453c'
                            : item.status === 'warning'
                            ? '#c9a227'
                            : '#4f7cac'),
                      }}
                    />
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-ink truncate">
                        {item.category}
                      </h4>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-soft">
                        <span>{item.transactionCount} tx this month</span>
                        {prevSpent > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={`tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                              {prevMonthDisplay}: {formatMasked(prevSpent, 'IDR', isPrivacyMode)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                        item.status === 'danger'
                          ? 'text-expense '
                          : item.status === 'warning'
                          ? 'text-warn '
                          : 'text-ink '
                      }`}
                    >
                      {item.percentUsed.toFixed(0)}% used
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-ink/[0.04] overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, item.percentUsed)}%` }}
                      className={`h-full transition-all duration-300 ${
                        item.status === 'danger'
                          ? 'bg-expense'
                          : item.status === 'warning'
                          ? 'bg-warn'
                          : 'bg-accent'
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className={`text-ink font-medium tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {formatMasked(item.actualSpent, 'IDR', isPrivacyMode)}
                    </span>
                    <span className="text-ink-soft tabular-nums">
                      of <span className={isPrivacyMode ? 'privacy-blur' : ''}>{formatMasked(item.monthlyLimit, 'IDR', isPrivacyMode)}</span> limit
                    </span>
                  </div>
                </div>

                {/* Runway Buffer & Last Month Comparison Line */}
                <div className="pt-2 border-t border-rule space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-soft">
                      {item.remaining < 0 ? 'Over limit by:' : 'Remaining:'}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        item.remaining < 0
                          ? 'text-expense '
                          : 'text-ink '
                      } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                    >
                      {item.remaining < 0
                        ? formatIdr(Math.abs(item.remaining))
                        : formatIdr(item.remaining)}
                    </span>
                  </div>

                  {prevSpent > 0 && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-ink-soft">
                        vs {prevMonthDisplay} ({formatMasked(prevSpent, 'IDR', isPrivacyMode)}):
                      </span>
                      <span
                        className={`font-medium tabular-nums flex items-center gap-1 ${
                          momDelta <= 0
                            ? 'text-income '
                            : 'text-expense '
                        } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                      >
                        {momDelta <= 0 ? (
                          <TrendingDown className="w-3 h-3 shrink-0" />
                        ) : (
                          <TrendingUp className="w-3 h-3 shrink-0" />
                        )}
                        <span>
                          {momDelta > 0 ? '+' : ''}
                          {formatIdr(momDelta)}
                          {momPct !== null && momPct !== undefined
                            ? ` (${momPct > 0 ? '+' : ''}${momPct.toFixed(0)}%)`
                            : ''}
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Actions & Drilldown Trigger */}
                <div className="pt-1 flex flex-col gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => handleEditBudget(item)}
                      className="px-3 py-1 rounded-full text-xs font-medium text-ink-soft hover:text-ink bg-ink/[0.04] hover:bg-ink/10 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Edit Limit
                    </button>

                    {prevSpent > 0 &&
                      item.suggestedSmartLimit &&
                      item.suggestedSmartLimit !== item.monthlyLimit && (
                        <button
                          onClick={() =>
                            handleQuickAddUnbudgeted(
                              item.category,
                              item.suggestedSmartLimit!,
                              item.budgetId
                            )
                          }
                          className="px-3 py-1 rounded-full text-xs font-medium text-ink bg-accent/10 hover:bg-accent/10 transition-colors cursor-pointer whitespace-nowrap"
                          title={`Match ${prevMonthDisplay} spend (${formatIdr(item.suggestedSmartLimit)})`}
                        >
                          Use {prevMonthDisplay.split(' ')[0]} ({formatIdr(item.suggestedSmartLimit)})
                        </button>
                      )}

                    <button
                      onClick={() => {
                        setEditingTransaction(null);
                        setTransactionInitialType('expense');
                        setIsAddExpenseOpen(true);
                      }}
                      className="px-3 py-1 rounded-full text-xs font-medium text-ink bg-accent/10 hover:bg-accent/10 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      + Expense
                    </button>

                    {item.budgetId && (
                      <button
                        onClick={() => item.budgetId && handleDeleteBudget(item.budgetId, item.category)}
                        className="px-3 py-1 rounded-full text-xs text-expense hover:text-expense hover:bg-expense/10 transition-colors cursor-pointer whitespace-nowrap"
                        title="Delete budget"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  <button
                    onClick={() =>
                      setExpandedCategory(isExpanded ? null : item.category)
                    }
                    aria-expanded={isExpanded}
                    className="w-full flex items-center justify-between gap-1 pt-2 border-t border-rule text-xs text-ink-soft hover:text-ink cursor-pointer whitespace-nowrap"
                  >
                    <span>{isExpanded ? 'Hide transactions' : 'Transactions'}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Expanded Transactions Drilldown */}
                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-rule space-y-2 animate-in fade-in">
                    <div className="text-xs font-medium text-ink-soft">
                      {item.category} Transactions ({monthDisplay}):
                    </div>
                    {catTransactions.length === 0 ? (
                      <p className="text-xs text-ink-soft py-1">
                        No transactions recorded for this category in {monthDisplay}.
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                        {catTransactions.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between p-2 rounded-[16px] bg-ink/[0.04] text-xs"
                          >
                            <div className="flex items-center gap-2 truncate min-w-0">
                              <span className="text-xs text-ink-soft shrink-0 tabular-nums">
                                {formatDate(tx.date)}
                              </span>
                              <span className="truncate text-ink font-medium">
                                {tx.notes || tx.category}
                              </span>
                            </div>
                            <span className="font-semibold text-ink shrink-0 ml-2 tabular-nums">
                              -{formatIdr(tx.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 5. UNBUDGETED SPENDING CATEGORIES SECTION */}
      {unbudgetedItems.length > 0 && (
        <div className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-warn shrink-0" />
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-bold text-ink">
                  Unbudgeted Spending Detected ({unbudgetedItems.length} Categories)
                </h3>
                <p className="text-xs text-ink-soft">
                  These categories have outflow in {monthDisplay} but no spending limit assigned yet.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {unbudgetedItems.map((unb) => (
              <div
                key={unb.category}
                className="p-3 rounded-[16px] bg-ink/[0.04] flex items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">
                    {unb.category}
                  </p>
                  <p className="text-xs text-ink-soft tabular-nums">
                    Now:{' '}
                    <span className="text-ink font-semibold">
                      {formatIdr(unb.actualSpent)}
                    </span>{' '}
                    ({unb.transactionCount} tx)
                  </p>
                  {unb.prevMonthSpent > 0 && (
                    <p className="text-xs text-ink-soft tabular-nums">
                      {prevMonthDisplay}: {formatIdr(unb.prevMonthSpent)}
                    </p>
                  )}
                </div>
                <button
                  onClick={() =>
                    handleQuickAddUnbudgeted(unb.category, unb.suggestedSmartLimit)
                  }
                  className="px-3 py-1.5 rounded-full bg-sheet hover:bg-accent/10 border border-rule text-xs font-medium text-ink transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                  title={`Set smart limit to ${formatIdr(unb.suggestedSmartLimit)}`}
                >
                  Set {formatIdr(unb.suggestedSmartLimit)}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
