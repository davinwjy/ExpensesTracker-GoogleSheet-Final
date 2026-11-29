import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Receipt,
  ArrowRightLeft,
  Eye,
  EyeOff,
  Plus,
  ArrowDownRight,
  CreditCard,
  Lock,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  formatIdr,
  formatUsd,
  formatDate,
  CATEGORY_COLORS,
  sortTransactionsNewestFirst,
  isTransactionLocked,
  isMasterCategory,
} from '../lib/formatters';
import { GoogleSheetConnectBanner } from './GoogleSheetConnectBanner';

export const DashboardView: React.FC = () => {
  const {
    stats,
    accounts,
    transactions,
    investments,
    isPrivacyMode,
    togglePrivacyMode,
    usdIdrRate,
    setActiveTab,
    setIsAddExpenseOpen,
    setEditingTransaction,
    setIsBudgetModalOpen,
    setEditingBudget,
    getBudgetProgressForMonth,
    expenseCategories,
  } = useFinance();

  const netWorthIdr = stats?.totalNetWorthIdr || 0;
  const netWorthUsd = usdIdrRate > 0 ? netWorthIdr / usdIdrRate : 0;
  const liquidCashIdr = stats?.totalLiquidCashIdr || 0;
  const investmentValueIdr = stats?.totalInvestmentValueIdr || 0;
  const unrealizedPnlIdr = stats?.unrealizedPnlIdr || 0;
  const pnlPercent = stats?.unrealizedPnlPercentage || 0;

  const monthlyExpenses = stats?.monthlyExpenses || 0;
  const monthlyIncomes = stats?.monthlyIncomes || 0;
  const monthlyTransfersToInv = stats?.monthlyTransfersToInv || 0;

  const recentTransactions = useMemo(() => {
    return sortTransactionsNewestFirst(transactions).slice(0, 7);
  }, [transactions]);

  const currentMonthStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const currentMonthDisplay = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }, []);

  const [activeBudgetSlice, setActiveBudgetSlice] = useState<string | null>(null);

  const budgetSummary = useMemo(() => {
    return getBudgetProgressForMonth(currentMonthStr);
  }, [getBudgetProgressForMonth, currentMonthStr]);

  const budgetCategorySlices = useMemo(() => {
    const FALLBACK_PALETTE = ['#4f7cac', '#5e8c61', '#c27c3e', '#c9a227', '#b5607a', '#3e9099', '#7d6ba8'];
    const raw: Array<{ category: string; amount: number; limit: number; hasBudget: boolean }> = [];

    budgetSummary.items.forEach((item) => {
      if (item.actualSpent > 0 && isMasterCategory(item.category, expenseCategories)) {
        raw.push({
          category: item.category,
          amount: item.actualSpent,
          limit: item.monthlyLimit,
          hasBudget: true,
        });
      }
    });

    budgetSummary.unbudgetedItems.forEach((item) => {
      if (item.actualSpent > 0 && isMasterCategory(item.category, expenseCategories)) {
        raw.push({
          category: item.category,
          amount: item.actualSpent,
          limit: 0,
          hasBudget: false,
        });
      }
    });

    raw.sort((a, b) => b.amount - a.amount);

    const totalSpent = raw.reduce((sum, r) => sum + r.amount, 0);
    if (totalSpent <= 0) return [];

    // Group tail categories beyond top 5 into "Other Categories" so pie chart stays clean
    let grouped = raw;
    if (raw.length > 6) {
      const top = raw.slice(0, 5);
      const rest = raw.slice(5);
      const restAmount = rest.reduce((s, r) => s + r.amount, 0);
      const restLimit = rest.reduce((s, r) => s + r.limit, 0);
      grouped = [
        ...top,
        {
          category: `Other (${rest.length})`,
          amount: restAmount,
          limit: restLimit,
          hasBudget: rest.some((r) => r.hasBudget),
        },
      ];
    }

    let cumulativePercent = 0;
    return grouped.map((entry, idx) => {
      const percent = (entry.amount / totalSpent) * 100;
      const startPercent = cumulativePercent;
      cumulativePercent += percent;
      const color =
        CATEGORY_COLORS[entry.category] || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length];
      return {
        ...entry,
        percent,
        startPercent,
        color,
      };
    });
  }, [budgetSummary, expenseCategories]);

  return (
    <div className="space-y-8 animate-in fade-in pb-10 min-w-0">
      {/* GOOGLE APPS SCRIPT CONNECT BANNER (WITH 3-STEP GUIDE) */}
      <GoogleSheetConnectBanner />

      {/* NET WORTH OVERVIEW */}
      <div className="relative">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-[13px] font-medium text-ink-soft">
            <span>Net Worth</span>
            <button
              onClick={togglePrivacyMode}
              className="p-1 rounded-control hover:bg-ink/5 text-ink-soft hover:text-ink transition-colors cursor-pointer"
              title={isPrivacyMode ? 'Reveal values' : 'Hide values'}
            >
              {isPrivacyMode ? (
                <EyeOff className="w-3.5 h-3.5 text-warn" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Big Net Worth Nominal */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
            <h2 className={`font-serif text-4xl sm:text-5xl font-semibold text-ink lining-nums tabular-nums break-words ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatIdr(netWorthIdr)}
            </h2>
            <span className={`text-sm font-medium text-ink-soft tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              ≈ {formatUsd(netWorthUsd)}
            </span>
          </div>

          {/* Metric Ledger Line */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-soft pt-1">
            <span>
              Liquid Cash:{' '}
              <strong className={`text-ink tabular-nums font-semibold ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(liquidCashIdr)}
              </strong>
            </span>
            <span className="text-ink-soft/50 hidden sm:inline" aria-hidden="true">·</span>
            <span>
              Investments:{' '}
              <strong className={`text-ink tabular-nums font-semibold ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(investmentValueIdr)}
              </strong>
            </span>
            <span className="text-ink-soft/50 hidden sm:inline" aria-hidden="true">·</span>
            <span
              className={`font-semibold tabular-nums ${
                unrealizedPnlIdr === 0 ? 'text-ink-soft' : unrealizedPnlIdr > 0 ? 'text-income' : 'text-expense'
              }`}
            >
              {unrealizedPnlIdr >= 0 ? '+' : ''}
              {pnlPercent.toFixed(1)}% ROI
            </span>
          </div>

          {/* Visual Allocation Weight Bar */}
          {netWorthIdr > 0 && (
            <div className="pt-1.5 space-y-1 max-w-md">
              {(() => {
                const totalAssetsNominal = liquidCashIdr + investmentValueIdr;
                const liquidRatio =
                  totalAssetsNominal > 0 ? Math.round((liquidCashIdr / totalAssetsNominal) * 100) : 50;
                const investedRatio = 100 - liquidRatio;
                return (
                  <>
                    <div className="flex items-center justify-between text-xs text-ink-soft gap-2">
                      <span>Cash {liquidRatio}%</span>
                      <span>Investments {investedRatio}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-ink/10 overflow-hidden flex">
                      <div
                        style={{ width: `${liquidRatio}%` }}
                        className="h-full bg-accent transition-all duration-300"
                      />
                      <div
                        style={{ width: `${investedRatio}%` }}
                        className="h-full bg-ink/35 transition-all duration-300"
                      />
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Compact 3-Column Monthly Summary Strip */}
          <div className="mt-6 pt-5 border-t border-rule grid grid-cols-3 divide-x divide-rule">
            {/* Monthly Expenses */}
            <div className="pr-2 sm:pr-4 min-w-0">
              <div className="flex items-center gap-1 text-xs font-medium text-ink-soft mb-1 min-w-0">
                <Receipt className="w-3 h-3 text-ink-soft shrink-0 hidden sm:inline" />
                <span className="sm:hidden truncate">Expenses</span>
                <span className="hidden sm:inline truncate">Monthly Expenses</span>
              </div>
              <p className={`text-[13px] sm:text-lg font-semibold text-expense tabular-nums truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(monthlyExpenses)}
              </p>
            </div>

            {/* Monthly Inflow */}
            <div className="px-2 sm:px-4 min-w-0">
              <div className="flex items-center gap-1 text-xs font-medium text-ink-soft mb-1 min-w-0">
                <ArrowDownRight className="w-3 h-3 text-ink-soft shrink-0 hidden sm:inline" />
                <span className="sm:hidden truncate">Inflow</span>
                <span className="hidden sm:inline truncate">Monthly Inflow</span>
              </div>
              <p className={`text-[13px] sm:text-lg font-semibold text-income tabular-nums truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(monthlyIncomes)}
              </p>
            </div>

            {/* Invested This Month */}
            <div className="pl-2 sm:pl-4 min-w-0">
              <div className="flex items-center gap-1 text-xs font-medium text-ink-soft mb-1 min-w-0">
                <TrendingUp className="w-3 h-3 text-ink-soft shrink-0 hidden sm:inline" />
                <span className="sm:hidden truncate">Invested</span>
                <span className="hidden sm:inline truncate">Invested This Month</span>
              </div>
              <p className={`text-[13px] sm:text-lg font-semibold text-ink tabular-nums truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(monthlyTransfersToInv)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* BUDGET USED PIE CHART BY CATEGORY */}
      {(() => {
        const radius = 38;
        const circumference = 2 * Math.PI * radius;
        const selectedSlice = budgetCategorySlices.find((s) => s.category === activeBudgetSlice) || null;

        const statusTextClass =
          budgetSummary.totalBudgeted === 0
            ? 'text-ink-soft'
            : budgetSummary.isOverBudget
            ? 'text-expense'
            : budgetSummary.overallPercent >= 75
            ? 'text-warn'
            : 'text-accent';

        return (
          <div className="pt-6 border-t border-rule space-y-4">
            {/* Top Header Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Budget Used
                </h3>
                <span className="text-[13px] text-ink-soft">
                  · {currentMonthDisplay}
                </span>
                <span className={`text-[13px] font-medium ${statusTextClass}`}>
                  ·{' '}
                  {budgetSummary.totalBudgeted === 0
                    ? 'No limit set'
                    : budgetSummary.isOverBudget
                    ? 'Over Limit'
                    : budgetSummary.overallPercent >= 75
                    ? 'Approaching Limit'
                    : 'On Track'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setEditingBudget(null);
                    setIsBudgetModalOpen(true);
                  }}
                  className="text-[13px] font-medium flex items-center gap-1 px-2.5 py-1 rounded-control text-ink-soft hover:text-ink hover:bg-ink/5 border border-rule transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Set Limit</span>
                </button>
                <button
                  onClick={() => setActiveTab('budgeting')}
                  className="text-[13px] font-medium text-ink-soft hover:text-accent hover:underline cursor-pointer"
                >
                  Details →
                </button>
              </div>
            </div>

            {/* Pie Chart + Category Breakdown */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
              {/* Interactive Category Pie / Donut Chart */}
              <div className="flex items-center gap-4 sm:block shrink-0">
                <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0">
                  <svg viewBox="0 0 100 100" className="w-full h-full">
                    {budgetCategorySlices.length === 0 ? (
                      <circle
                        cx="50"
                        cy="50"
                        r={radius}
                        fill="none"
                        strokeWidth="14"
                        className="stroke-ink/10"
                      />
                    ) : (
                      budgetCategorySlices.map((slice) => {
                        const isMultiple = budgetCategorySlices.length > 1;
                        const gap = isMultiple ? 2 : 0;
                        const rawLen = (slice.percent / 100) * circumference;
                        const dashLen = Math.max(1.5, rawLen - gap);
                        const rotationDeg = -90 + (slice.startPercent / 100) * 360;
                        const isDimmed =
                          activeBudgetSlice !== null && activeBudgetSlice !== slice.category;
                        const isFocused = activeBudgetSlice === slice.category;

                        return (
                          <circle
                            key={slice.category}
                            cx="50"
                            cy="50"
                            r={radius}
                            fill="none"
                            stroke={slice.color}
                            strokeWidth={isFocused ? 16 : 14}
                            strokeDasharray={`${dashLen} ${circumference}`}
                            transform={`rotate(${rotationDeg} 50 50)`}
                            onMouseEnter={() => setActiveBudgetSlice(slice.category)}
                            onMouseLeave={() => setActiveBudgetSlice(null)}
                            onClick={() =>
                              setActiveBudgetSlice((prev) =>
                                prev === slice.category ? null : slice.category
                              )
                            }
                            className={`cursor-pointer transition-all duration-200 ${
                              isDimmed ? 'opacity-30' : 'opacity-100'
                            }`}
                          />
                        );
                      })
                    )}
                  </svg>

                  {/* Center Readout */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                    <span className="font-serif text-lg font-semibold text-ink lining-nums tabular-nums leading-none">
                      {selectedSlice
                        ? `${selectedSlice.percent.toFixed(0)}%`
                        : budgetSummary.totalBudgeted > 0
                        ? `${budgetSummary.overallPercent.toFixed(0)}%`
                        : budgetCategorySlices.length > 0
                        ? '100%'
                        : '0%'}
                    </span>
                    <span className="text-xs font-medium text-ink-soft mt-1 leading-tight truncate max-w-[74px]">
                      {selectedSlice
                        ? selectedSlice.category
                        : budgetSummary.totalBudgeted > 0
                        ? 'used'
                        : 'spent'}
                    </span>
                  </div>
                </div>

                {/* Mobile inline headline next to pie chart */}
                <div className="sm:hidden min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className={`font-serif text-xl font-semibold text-ink lining-nums tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {formatIdr(budgetSummary.totalSpent)}
                    </span>
                    {budgetSummary.totalBudgeted > 0 && (
                      <span className={`text-xs text-ink-soft tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                        / {formatIdr(budgetSummary.totalBudgeted)}
                      </span>
                    )}
                  </div>
                  <p className={`text-xs ${budgetSummary.isOverBudget ? 'text-expense' : 'text-ink-soft'} tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                    {budgetSummary.totalBudgeted === 0
                      ? 'Spending across categories'
                      : budgetSummary.isOverBudget
                      ? `Over by ${formatIdr(budgetSummary.totalSpent - budgetSummary.totalBudgeted)}`
                      : `${formatIdr(budgetSummary.totalRemaining)} remaining`}
                  </p>
                </div>
              </div>

              {/* Right Side: Totals + Category Legend */}
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="hidden sm:flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className={`font-serif text-2xl font-semibold text-ink lining-nums tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {formatIdr(budgetSummary.totalSpent)}
                    </span>
                    {budgetSummary.totalBudgeted > 0 && (
                      <span className={`text-[13px] text-ink-soft tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                        / {formatIdr(budgetSummary.totalBudgeted)} limit
                      </span>
                    )}
                  </div>
                  <span className={`text-[13px] ${budgetSummary.isOverBudget ? 'text-expense' : 'text-ink-soft'} tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                    {budgetSummary.totalBudgeted === 0
                      ? 'No limit set'
                      : budgetSummary.isOverBudget
                      ? `Over by ${formatIdr(budgetSummary.totalSpent - budgetSummary.totalBudgeted)}`
                      : `${formatIdr(budgetSummary.totalRemaining)} left`}
                  </span>
                </div>

                {budgetCategorySlices.length === 0 ? (
                  <p className="text-[13px] text-ink-soft">
                    No category spending recorded this month.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-y-0.5 max-w-md">
                    {budgetCategorySlices.map((slice) => {
                      const isActive = activeBudgetSlice === slice.category;
                      const isDimmed = activeBudgetSlice !== null && !isActive;

                      return (
                        <button
                          key={slice.category}
                          type="button"
                          onMouseEnter={() => setActiveBudgetSlice(slice.category)}
                          onMouseLeave={() => setActiveBudgetSlice(null)}
                          onClick={() =>
                            setActiveBudgetSlice((prev) =>
                              prev === slice.category ? null : slice.category
                            )
                          }
                          className={`flex items-center justify-between gap-2 py-1.5 px-1.5 -mx-1.5 rounded-control text-left transition-all cursor-pointer min-w-0 ${
                            isActive
                              ? 'bg-ink/5'
                              : 'hover:bg-ink/[0.03]'
                          } ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: slice.color }}
                            />
                            <span className="text-[13px] font-medium text-ink truncate">
                              {slice.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-xs tabular-nums">
                            <span className="text-ink-soft">
                              {slice.percent.toFixed(0)}%
                            </span>
                            <span className={`font-semibold text-[13px] text-ink ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                              {formatIdr(slice.amount)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* RECENT TRANSACTIONS (FULL-WIDTH ULTRA-COMPACT SUMMARY ROWS) */}
      <div className="pt-6 border-t border-rule min-w-0">
        <div className="flex items-center justify-between gap-2 px-2 pb-3">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="font-serif text-lg font-semibold text-ink whitespace-nowrap">
              Recent Transactions
            </h3>
            <span className="hidden sm:inline text-[13px] text-ink-soft truncate">
              · Latest entries
            </span>
          </div>
          <button
            onClick={() => setActiveTab('expenses')}
            className="text-[13px] font-medium text-ink-soft hover:text-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            View All →
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="py-7 px-4 text-center space-y-2.5">
            <p className="text-[13px] text-ink-soft">
              No recent entries recorded yet.
            </p>
            <button
              onClick={() => setIsAddExpenseOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-[13px] font-medium bg-accent hover:opacity-90 text-on-accent transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Entry</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-rule border-t border-rule">
            {recentTransactions.map((tx) => {
              const sourceAcc = accounts.find((a) => a.id === tx.accountId);
              const destAcc = accounts.find((a) => a.id === tx.toAccountId);
              const targetInv = investments.find((i) => i.id === tx.toInvestmentId);
              const lockStatus = isTransactionLocked(tx, accounts);
              const isEditable =
                !lockStatus.locked &&
                (tx.type === 'expense' || tx.type === 'income' || tx.type === 'cc_debt');

              const rowTitle =
                tx.type === 'bank_to_investment'
                  ? `Funded ${targetInv?.name || 'Investment'}`
                  : tx.type === 'transfer'
                  ? `Transfer to ${destAcc?.name || 'Cash'}`
                  : tx.category || 'General';

              return (
                <div
                  key={tx.id}
                  onClick={() => {
                    if (isEditable) {
                      setEditingTransaction(tx);
                      setIsAddExpenseOpen(true);
                    }
                  }}
                  className={`flex items-center justify-between gap-3 px-2 py-3 transition-colors duration-150 min-w-0 ${
                    isEditable
                      ? 'cursor-pointer hover:bg-ink/[0.03]'
                      : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className={`w-5 h-5 flex items-center justify-center shrink-0 ${
                        lockStatus.isBillPayment
                          ? 'text-warn'
                          : lockStatus.isAdminFee
                          ? 'text-ink-soft'
                          : tx.type === 'cc_debt'
                          ? 'text-warn'
                          : tx.type === 'income'
                          ? 'text-income'
                          : 'text-ink-soft'
                      }`}
                    >
                      {lockStatus.isBillPayment ? (
                        <CreditCard className="w-4 h-4" />
                      ) : lockStatus.isAdminFee ? (
                        <Receipt className="w-4 h-4" />
                      ) : tx.type === 'cc_debt' ? (
                        <CreditCard className="w-4 h-4" />
                      ) : tx.type === 'expense' ? (
                        <Receipt className="w-4 h-4" />
                      ) : tx.type === 'income' ? (
                        <ArrowDownRight className="w-4 h-4" />
                      ) : tx.type === 'bank_to_investment' ? (
                        <TrendingUp className="w-4 h-4" />
                      ) : (
                        <ArrowRightLeft className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium text-ink truncate">
                          {rowTitle}
                        </span>
                        {lockStatus.locked && (
                          <span
                            className="text-ink-soft shrink-0"
                            title={lockStatus.reason}
                          >
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-ink-soft min-w-0 truncate">
                        <span className="hidden" aria-hidden="true">
                          ·
                        </span>
                        <span className="truncate sm:max-w-[160px]">
                          {sourceAcc?.name || 'Bank'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap shrink-0">
                          {formatDate(tx.date)}
                        </span>
                        {tx.notes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-ink-soft truncate">
                              {tx.notes}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 shrink-0 pl-1 text-right">
                    {tx.type === 'bank_to_investment' && tx.amountUsd && (
                      <span className={`order-2 sm:order-1 text-xs text-ink-soft tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                        +{formatUsd(tx.amountUsd)}
                      </span>
                    )}
                    <span
                      className={`order-1 sm:order-2 text-sm tabular-nums font-semibold whitespace-nowrap ${
                        tx.type === 'cc_debt'
                          ? 'text-warn'
                          : tx.type === 'expense'
                          ? 'text-expense'
                          : tx.type === 'income'
                          ? 'text-income'
                          : tx.type === 'bank_to_investment'
                          ? 'text-ink'
                          : 'text-ink'
                      } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                    >
                      {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' ? '+' : ''}
                      {formatIdr(tx.amount)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
