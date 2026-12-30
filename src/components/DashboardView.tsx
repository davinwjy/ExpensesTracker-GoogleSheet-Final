import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Receipt,
  ArrowRightLeft,
  Plus,
  ArrowDownRight,
  CreditCard,
  Lock,
  Target,
  PieChart,
  ChevronRight,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { isSaleTransaction } from '../lib/investmentSale';
import { NetWorthCarousel } from './NetWorthCarousel';
import { TransactionCalendar } from './TransactionCalendar';
import {
  formatIdr,
  formatCurrency,
  formatDate,
  CATEGORY_COLORS,
  sortTransactionsNewestFirst,
  isTransactionLocked,
  isSpendingTransaction,
  billRowText,
  isMasterCategory,
} from '../lib/formatters';
import { STAGGER_ITEM, staggerStyle, PAGE_BTN_SECONDARY, PAGE_BTN_ICON } from '../lib/ui';

type DashboardPanel = 'budget' | 'calendar' | 'recent';
const PANEL_KEY = 'wealthtrack_dashboard_panel';
const DASHBOARD_PANELS: Array<{ key: DashboardPanel; label: string }> = [
  { key: 'budget', label: 'Budget' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'recent', label: 'Recent' },
];

export const DashboardView: React.FC = () => {
  const {
    stats,
    accounts,
    transactions,
    investments,
    netWorthHistory,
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
    holdingTypes,
  } = useFinance();


  const monthlyExpenses = stats?.monthlyExpenses || 0;
  const monthlyIncomes = stats?.monthlyIncomes || 0;
  const monthlyTransfersToInv = stats?.monthlyTransfersToInv || 0;

  const [recentFilter, setRecentFilter] = useState<'all' | 'expense' | 'income'>('all');
  // One large section at a time keeps the Dashboard short; the choice is remembered on this device.
  const [panel, setPanelState] = useState<DashboardPanel>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(PANEL_KEY) : null;
    return DASHBOARD_PANELS.some((p) => p.key === saved) ? (saved as DashboardPanel) : 'budget';
  });
  const setPanel = (next: DashboardPanel) => {
    setPanelState(next);
    try {
      localStorage.setItem(PANEL_KEY, next);
    } catch {
      /* storage unavailable: the choice just is not remembered */
    }
  };
  const recentTransactions = useMemo(() => {
    const filtered =
      recentFilter === 'expense'
        ? transactions.filter((tx) => isSpendingTransaction(tx)) // same rule as Analytics: no bill payments or transfers
        : recentFilter === 'income'
        ? transactions.filter((tx) => tx.type === 'income')
        : transactions;
    return sortTransactionsNewestFirst(filtered).slice(0, 7);
  }, [transactions, recentFilter]);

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
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-10 min-w-0">

      {/* NET WORTH OVERVIEW: hero card + one slim row of this month's figures */}
      <div className="space-y-3 sm:space-y-4 min-w-0">
        <NetWorthCarousel
          stats={stats}
          accounts={accounts}
          investments={investments}
          transactions={transactions}
          netWorthHistory={netWorthHistory}
          holdingTypes={holdingTypes}
          usdIdrRate={usdIdrRate}
          isPrivacyMode={isPrivacyMode}
          togglePrivacyMode={togglePrivacyMode}
          onOpenAccounts={() => setActiveTab('accounts')}
          onOpenInvestments={() => setActiveTab('investments')}
        />

        {/* This month: Expenses, Inflow, Invested in one slim row */}
        <div className="rounded-panel bg-sheet px-2 py-3 sm:px-4 sm:py-4 grid grid-cols-3 divide-x divide-rule min-w-0">
          {(
            [
              ['Expenses', monthlyExpenses, 'text-expense', Receipt],
              ['Inflow', monthlyIncomes, 'text-income', ArrowDownRight],
              ['Invested', monthlyTransfersToInv, 'text-ink', TrendingUp],
            ] as const
          ).map(([label, value, tone, Icon]) => (
            <div key={label} className="px-1 sm:px-4 min-w-0 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-medium text-ink-soft min-w-0">
                <Icon className={`w-3 h-3 shrink-0 ${tone === 'text-ink' ? 'text-accent' : tone}`} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </div>
              {/* Phones drop the "Rp" so eight- and nine-digit amounts are not cut off. */}
              <p className={`mt-1 text-[13px] sm:text-lg font-semibold tabular-nums truncate ${tone}`} title={formatIdr(value)}>
                <span className="sm:hidden">{formatIdr(value).replace(/^Rp\s*/, '')}</span>
                <span className="hidden sm:inline">{formatIdr(value)}</span>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Section switcher: Budget / Calendar / Recent */}
      <div className="grid grid-cols-3 gap-0.5 p-1 rounded-full bg-ink/[0.04] min-w-0" role="tablist" aria-label="Dashboard section">
        {DASHBOARD_PANELS.map((p) => (
          <button
            key={p.key}
            type="button"
            role="tab"
            aria-selected={panel === p.key}
            onClick={() => setPanel(p.key)}
            className={`h-9 rounded-full text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
              panel === p.key ? 'bg-sheet text-ink font-semibold shadow-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="min-w-0">
      {/* BUDGET USED PIE CHART BY CATEGORY */}
      {panel === 'budget' && (() => {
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
          <section className="rounded-panel bg-sheet p-4 sm:p-6 space-y-4 min-w-0">
            {/* Top Header Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h3 className="font-serif text-lg font-bold text-ink">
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
                  className="text-[13px] font-semibold flex items-center gap-1 px-3 h-8 rounded-full text-ink hover:bg-ink/5 border border-rule transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Set Limit</span>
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
                        strokeWidth="16"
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
                            strokeWidth={isFocused ? 18 : 16}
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
                    <span className="text-lg font-medium text-ink tabular-nums leading-none">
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
                    <span className={`font-serif text-xl font-semibold text-ink lining-nums tabular-nums`}>
                      {formatIdr(budgetSummary.totalSpent)}
                    </span>
                    {budgetSummary.totalBudgeted > 0 && (
                      <span className={`text-xs text-ink-soft tabular-nums`}>
                        / {formatIdr(budgetSummary.totalBudgeted)}
                      </span>
                    )}
                  </div>
                  <p className={`text-xs ${budgetSummary.isOverBudget ? 'text-expense' : 'text-ink-soft'} tabular-nums`}>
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
                    <span className={`font-serif text-2xl font-semibold text-ink lining-nums tabular-nums`}>
                      {formatIdr(budgetSummary.totalSpent)}
                    </span>
                    {budgetSummary.totalBudgeted > 0 && (
                      <span className={`text-[13px] text-ink-soft tabular-nums`}>
                        / {formatIdr(budgetSummary.totalBudgeted)} limit
                      </span>
                    )}
                  </div>
                  <span className={`text-[13px] ${budgetSummary.isOverBudget ? 'text-expense' : 'text-ink-soft'} tabular-nums`}>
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
                            <span className={`font-semibold text-[13px] text-ink`}>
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

            {/* Shortcuts to the full pages behind this card */}
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-rule">
              <button type="button" onClick={() => setActiveTab('budgeting')} className={PAGE_BTN_SECONDARY}>
                <Target className={`${PAGE_BTN_ICON} text-accent`} />
                <span className="truncate">Budgeting</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-ink-soft -mr-1" />
              </button>
              <button type="button" onClick={() => setActiveTab('stats')} className={PAGE_BTN_SECONDARY}>
                <PieChart className={`${PAGE_BTN_ICON} text-accent`} />
                <span className="truncate">Analytics</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-ink-soft -mr-1" />
              </button>
            </div>
          </section>
        );
      })()}

      {/* CALENDAR: expenses and income per day */}
      {panel === 'calendar' && (
      <TransactionCalendar
        transactions={transactions}
        accounts={accounts}
        onOpenTransaction={(tx) => {
          setEditingTransaction(tx);
          setIsAddExpenseOpen(true);
        }}
      />
      )}

      {/* RECENT TRANSACTIONS (FULL-WIDTH ULTRA-COMPACT SUMMARY ROWS) */}
      {panel === 'recent' && (
      <section className="rounded-panel bg-sheet p-2 sm:p-3 min-w-0">
        <div className="flex items-center justify-between gap-2 px-2 pt-2 pb-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="font-serif text-lg font-bold text-ink whitespace-nowrap">
              Recent Transactions
            </h3>
            <span className="hidden sm:inline text-[13px] text-ink-soft truncate">
              · Latest entries
            </span>
          </div>
          <button
            onClick={() => setActiveTab('expenses')}
            className="text-[13px] font-bold text-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            View All →
          </button>
        </div>

        <div className="px-2 pb-3">
          <div className="inline-flex p-0.5 bg-ink/5 rounded-full text-xs font-medium" role="tablist" aria-label="Filter recent transactions">
            {([
              ['all', 'All'],
              ['expense', 'Expense'],
              ['income', 'Income'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={recentFilter === value}
                onClick={() => setRecentFilter(value)}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  recentFilter === value ? 'bg-accent text-on-accent font-semibold' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="py-7 px-4 text-center space-y-2.5">
            <p className="text-[13px] text-ink-soft">
              {recentFilter === 'expense'
                ? 'No expenses recorded yet.'
                : recentFilter === 'income'
                ? 'No income recorded yet.'
                : 'No recent entries recorded yet.'}
            </p>
            <button
              onClick={() => setIsAddExpenseOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full text-[13px] font-bold bg-ink hover:opacity-90 text-paper transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Entry</span>
            </button>
          </div>
        ) : (
          <div key={recentFilter} className="px-1 pb-1">
            {recentTransactions.map((tx, index) => {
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
                  ? isSaleTransaction(tx)
                    ? `Sold ${targetInv?.name || 'Investment'}`
                    : `Transfer to ${destAcc?.name || 'Cash'}`
                  : tx.category || 'General';

              const dayLabel = formatDate(tx.date);
              const showDayHeader = index === 0 || formatDate(recentTransactions[index - 1].date) !== dayLabel;
              const billText = billRowText(tx, accounts, lockStatus);
              const notes = billText ? billText.notes : (tx.notes || '').trim();

              const tone = lockStatus.isBillPayment
                ? 'bg-warn/10 text-warn'
                : lockStatus.isAdminFee
                ? 'bg-ink/5 text-ink-soft'
                : tx.type === 'cc_debt'
                ? 'bg-warn/10 text-warn'
                : tx.type === 'income'
                ? 'bg-income/10 text-income'
                : tx.type === 'expense'
                ? 'bg-expense/10 text-expense'
                : tx.type === 'bank_to_investment'
                ? 'bg-accent/10 text-accent'
                : 'bg-ink/5 text-ink-soft';

              const Icon = lockStatus.isBillPayment
                ? CreditCard
                : lockStatus.isAdminFee
                ? Receipt
                : tx.type === 'cc_debt'
                ? CreditCard
                : tx.type === 'expense'
                ? Receipt
                : tx.type === 'income'
                ? ArrowDownRight
                : tx.type === 'bank_to_investment'
                ? TrendingUp
                : ArrowRightLeft;

              return (
                <React.Fragment key={tx.id}>
                  {showDayHeader && (
                    <div
                      style={staggerStyle(index)}
                      className={`${STAGGER_ITEM} px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-soft ${
                        index === 0 ? 'pt-0' : 'pt-3'
                      }`}
                    >
                      {dayLabel}
                    </div>
                  )}
                  <div
                    onClick={() => {
                      if (isEditable) {
                        setEditingTransaction(tx);
                        setIsAddExpenseOpen(true);
                      }
                    }}
                    style={staggerStyle(index)}
                    className={`${STAGGER_ITEM} flex items-center gap-2.5 px-1.5 py-1.5 rounded-control transition-colors duration-150 min-w-0 ${
                      isEditable ? 'cursor-pointer hover:bg-ink/[0.04]' : 'cursor-default'
                    }`}
                  >
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${tone}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[13px] font-semibold text-ink truncate">{billText ? billText.title : rowTitle}</span>
                        {(lockStatus.isBillPayment || lockStatus.isAdminFee) && (
                          <span
                            className={`shrink-0 text-[10px] font-semibold px-1.5 rounded-full ${
                              lockStatus.isBillPayment ? 'text-warn bg-warn/10' : 'text-ink-soft bg-ink/5'
                            }`}
                          >
                            {lockStatus.isBillPayment ? 'Bill pay' : 'Admin fee'}
                          </span>
                        )}
                        {lockStatus.locked && (
                          <span className="text-ink-soft shrink-0" title={lockStatus.reason}>
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] leading-4 text-ink-soft min-w-0">
                        {notes && <span className="truncate">{notes}</span>}
                        {notes && <span aria-hidden="true">·</span>}
                        <span className={notes ? 'truncate shrink-0 max-w-[45%]' : 'truncate'}>
                          {sourceAcc?.name || destAcc?.name || 'Bank'}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`text-[13px] tabular-nums font-medium whitespace-nowrap ${
                          tx.type === 'cc_debt' ? 'text-warn' : tx.type === 'income' ? 'text-income' : 'text-ink'
                        }`}
                      >
                        {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' || isSaleTransaction(tx) ? '+' : ''}
                        {formatIdr(tx.amount)}
                      </div>
                      {tx.type === 'bank_to_investment' && tx.amountUsd && (
                        <div className={`text-[11px] leading-4 text-ink-soft tabular-nums`}>
                          +{formatCurrency(tx.amountUsd, targetInv?.currency || 'USD')}
                        </div>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}
      </section>
      )}
      </div>
    </div>
  );
};
