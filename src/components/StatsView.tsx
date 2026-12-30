import React, { useState, useEffect, useMemo } from 'react';
import { SlidersHorizontal, Check, RefreshCw, Clock, Sparkles, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { computeMonthStats, monthsWithTransactions } from '../lib/statsHelper';
import { useFinance } from '../context/FinanceContext';
import { formatIdr, formatUsd, formatMasked, CATEGORY_COLORS, isMasterCategory, hideDigits } from '../lib/formatters';
import { IncomeInvestmentTracker } from './Analytics/IncomeInvestmentTracker';
import { currencyInfo, getIdrRate, hasLiveRate, portfolioCurrencies } from '../lib/currency';

/** Asset classes tracked by the stats, each with its own color so the allocation bar is readable. */
const ASSET_SLICES = [
  { key: 'Saham', label: 'Stocks', color: '#4f7cac' },
  { key: 'RDPU', label: 'Money Market (RDPU)', color: '#5e8c61' },
  { key: 'Bitcoin', label: 'Bitcoin', color: '#c9a227' },
  { key: 'ETF USA', label: 'ETF USA', color: '#7d6ba8' },
  { key: 'USD', label: 'USD Cash', color: '#3e9099' },
];
const CASH_COLOR = '#c27c3e';
const OTHER_COLOR = '#9a9f94';
// Colors for asset classes the user added, distinct from the built-in ones above
const EXTRA_SLICE_COLORS = ['#b5607a', '#8fa14a', '#5b6fa8', '#9c6b5a', '#b97fd0', '#6fa08a'];

export const StatsView: React.FC = () => {
  const {
    stats,
    accounts,
    transactions,
    investments,
    holdingTypes,
    expenseCategories,
    incomeCategories,
    isPrivacyMode,
    usdIdrRate,
    rateSource,
    rateLastUpdated,
    isRateAutoUpdate,
    setIsRateAutoUpdate,
    isRateFetching,
    fetchLatestRate,
    updateRate,
  } = useFinance();

  const [rateInput, setRateInput] = useState(usdIdrRate.toString());
  // Non-USD currencies held in the portfolio; their IDR rates are listed next to USD
  const otherRateCurrencies = portfolioCurrencies(investments).filter((code) => code !== 'USD');
  const [rateSaved, setRateSaved] = useState(false);
  const [fetchToast, setFetchToast] = useState<string | null>(null);
  const [categoryTab, setCategoryTab] = useState<'expense' | 'income'>('expense');

  // Month shown in the monthly reports; the arrows step through months that have transactions.
  const months = useMemo(() => monthsWithTransactions(transactions), [transactions]);
  const currentMonth = months[months.length - 1];
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const foundIndex = months.indexOf(selectedMonth);
  const monthIndex = foundIndex >= 0 ? foundIndex : months.length - 1;
  const month = months[monthIndex] || currentMonth;
  const isCurrentMonth = month === currentMonth;
  const monthStats = useMemo(() => computeMonthStats(accounts, transactions, month), [accounts, transactions, month]);

  useEffect(() => {
    setRateInput(usdIdrRate.toString());
  }, [usdIdrRate]);

  const handleUpdateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(rateInput);
    if (!isNaN(val) && val > 0) {
      await updateRate(val, 'Manual Custom');
      setRateSaved(true);
      setTimeout(() => setRateSaved(false), 2000);
    }
  };

  const handleFetchNow = async () => {
    const res = await fetchLatestRate();
    if (res.success && res.rate) {
      setFetchToast(`Live Google rate: Rp ${Math.round(res.rate).toLocaleString('id-ID')}`);
      setTimeout(() => setFetchToast(null), 3500);
    } else {
      setFetchToast('Failed to fetch from Google');
      setTimeout(() => setFetchToast(null), 3500);
    }
  };

  const formatLastUpdated = (iso?: string | null) => {
    if (!iso) return 'Not synced yet';
    try {
      const date = new Date(iso);
      return (
        date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
        ' (' +
        date.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
        ')'
      );
    } catch {
      return iso;
    }
  };

  const liquidCash = stats?.totalLiquidCashIdr || 0;
  const totalInvestment = stats?.totalInvestmentValueIdr || 0;
  const rawExpenseByCategory = monthStats.expenseByCategory;
  const rawIncomeByCategory = monthStats.incomeByCategory;
  const masterExpenseEntries = Object.entries(rawExpenseByCategory)
    .filter(([category, amount]) => amount > 0 && isMasterCategory(category, expenseCategories))
    .sort((a, b) => b[1] - a[1]);
  const masterIncomeEntries = Object.entries(rawIncomeByCategory)
    .filter(([category, amount]) => amount > 0 && isMasterCategory(category, incomeCategories))
    .sort((a, b) => b[1] - a[1]);
  const chartExpenseTotal = masterExpenseEntries.reduce((sum, [, amount]) => sum + amount, 0);
  const chartIncomeTotal = masterIncomeEntries.reduce((sum, [, amount]) => sum + amount, 0);
  const expenseByAccount = monthStats.expenseByAccount;
  const monthlyExpenses = monthStats.monthlyExpenses;
  const monthlyIncomes = monthStats.monthlyIncomes;
  const monthlyInvested = monthStats.monthlyTransfersToInv;
  const categoryAllocations = stats?.categoryAllocations || {};

  // This month at a glance
  const netCashflow = monthlyIncomes - monthlyExpenses;
  const savingsRate = monthlyIncomes > 0 ? (netCashflow / monthlyIncomes) * 100 : null;
  const [monthYear, monthNum] = month.split('-').map(Number);
  const monthLabel = new Date(monthYear, monthNum - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const periodText = isCurrentMonth ? 'this month' : `in ${monthLabel}`;

  // Asset allocation: every slice its own color, share of total assets (debts not subtracted).
  // One slice per asset class that holds something, including classes the user added
  const classSlices = Object.entries(categoryAllocations)
    .filter(([, alloc]) => (alloc?.idrValue || 0) > 0)
    .map(([key, alloc], index) => {
      const known = ASSET_SLICES.find((a) => a.key === key);
      return {
        key,
        label: known?.label || holdingTypes.find((h) => h.id === key)?.label || key.replace(/_/g, ' '),
        value: alloc.idrValue,
        color: known?.color || EXTRA_SLICE_COLORS[index % EXTRA_SLICE_COLORS.length],
      };
    });
  const knownInvestments = classSlices.reduce((sum, a) => sum + a.value, 0);
  const allocation = [
    { key: 'cash', label: 'Cash & Banks', value: liquidCash, color: CASH_COLOR },
    ...classSlices,
    { key: 'other', label: 'Other Investments', value: Math.max(0, Math.round(totalInvestment - knownInvestments)), color: OTHER_COLOR },
  ]
    .filter((a) => a.value > 0)
    .sort((a, b) => b.value - a.value);
  const totalAssets = allocation.reduce((sum, a) => sum + a.value, 0);

  const categoryEntries = categoryTab === 'expense' ? masterExpenseEntries : masterIncomeEntries;
  const categoryTotal = categoryTab === 'expense' ? chartExpenseTotal : chartIncomeTotal;
  const accountEntries = Object.entries(expenseByAccount).sort((a, b) => b[1].amount - a[1].amount);

  return (
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-12 min-w-0">
      <h2 className="sr-only">Analytics & Reports</h2>

      {/* SELECTED MONTH AT A GLANCE */}
      <section className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth(months[monthIndex - 1])}
            disabled={monthIndex === 0}
            aria-label="Previous month"
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0">
            <h3 className="font-serif text-lg font-bold text-ink truncate">{monthLabel}</h3>
            {isCurrentMonth ? (
              <span className="text-xs text-ink-soft">This month</span>
            ) : (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className="text-xs font-semibold text-accent cursor-pointer hover:underline"
              >
                Back to this month
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSelectedMonth(months[monthIndex + 1])}
            disabled={monthIndex >= months.length - 1}
            aria-label="Next month"
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: 'Income', value: monthlyIncomes, tone: 'text-income' },
            { label: 'Spending', value: monthlyExpenses, tone: 'text-expense' },
            { label: 'Net cashflow', value: netCashflow, tone: netCashflow >= 0 ? 'text-income' : 'text-expense' },
            { label: 'Invested', value: monthlyInvested, tone: 'text-ink' },
          ].map((m) => (
            <div key={m.label} className="p-3 rounded-[16px] bg-ink/[0.04] min-w-0">
              <p className="text-xs text-ink-soft truncate">{m.label}</p>
              <p className={`text-sm sm:text-base font-semibold tabular-nums truncate ${m.tone}`}>
                {m.label === 'Net cashflow' && m.value > 0 ? '+' : ''}
                {formatIdr(m.value)}
              </p>
            </div>
          ))}
        </div>
        {savingsRate !== null && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-soft">Saved from income</span>
              <span className={`font-semibold tabular-nums ${savingsRate >= 0 ? 'text-income' : 'text-expense'}`}>
                {savingsRate.toFixed(0)}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-ink/[0.06] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${savingsRate >= 0 ? 'bg-income' : 'bg-expense'}`}
                style={{ width: `${Math.min(100, Math.abs(savingsRate))}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* MONTH-BY-MONTH & YEAR-BY-YEAR INCOME VS INVESTMENT TRACKER */}
      <IncomeInvestmentTracker />

      {/* WHERE THE MONEY GOES: CATEGORIES & ACCOUNTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
        <section className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-bold text-ink">By Category</h3>
            <div className="inline-flex p-0.5 bg-ink/5 rounded-full text-xs font-medium shrink-0" role="tablist">
              {(['expense', 'income'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={categoryTab === tab}
                  onClick={() => setCategoryTab(tab)}
                  className={`px-3 h-7 rounded-full transition-colors cursor-pointer ${
                    categoryTab === tab ? 'bg-accent text-on-accent font-semibold' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {tab === 'expense' ? 'Spending' : 'Income'}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-ink-soft">
            Total {periodText}:{' '}
            <span className={`font-semibold tabular-nums ${categoryTab === 'expense' ? 'text-expense' : 'text-income'}`}>
              {formatIdr(categoryTotal)}
            </span>
          </p>

          {categoryEntries.length === 0 ? (
            <p className="text-xs text-ink-soft py-4 text-center">
              No {categoryTab === 'expense' ? 'spending' : 'income'} recorded {periodText}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {categoryEntries.map(([category, amount]) => {
                const pct = categoryTotal > 0 ? (amount / categoryTotal) * 100 : 0;
                const color = CATEGORY_COLORS[category] || (categoryTab === 'expense' ? '#4f7cac' : '#5e8c61');
                return (
                  <BarRow key={category} label={category} pct={pct} amount={amount} color={color} />
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-bold text-ink">Spending by Account</h3>
            <span className="text-xs text-ink-soft">{isCurrentMonth ? 'This month' : monthLabel}</span>
          </div>
          {accountEntries.length === 0 ? (
            <p className="text-xs text-ink-soft py-4 text-center">No spending recorded {periodText}.</p>
          ) : (
            <div className="space-y-2.5">
              {accountEntries.map(([accId, item]) => (
                <BarRow
                  key={accId}
                  label={item.name}
                  sublabel={item.type.replace(/_/g, ' ')}
                  pct={monthlyExpenses > 0 ? (item.amount / monthlyExpenses) * 100 : 0}
                  amount={item.amount}
                  color="var(--color-accent)"
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ASSET ALLOCATION */}
      <section className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-serif text-lg font-bold text-ink">
            Asset Allocation <span className="font-sans text-xs font-normal text-ink-soft">· as of today</span>
          </h3>
          <span className="text-xs font-semibold text-ink tabular-nums">
            {hideDigits(formatMasked(totalAssets, 'IDR', isPrivacyMode), isPrivacyMode)}
          </span>
        </div>

        {allocation.length === 0 ? (
          <p className="text-xs text-ink-soft py-4 text-center">No assets recorded yet.</p>
        ) : (
          <>
            <div className="w-full h-3 rounded-full bg-ink/[0.06] overflow-hidden flex gap-px">
              {allocation.map((a) => (
                <div
                  key={a.key}
                  className="h-full transition-all first:rounded-l-full last:rounded-r-full"
                  style={{ width: `${(a.value / totalAssets) * 100}%`, backgroundColor: a.color }}
                  title={`${a.label}: ${((a.value / totalAssets) * 100).toFixed(1)}%`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
              {allocation.map((a) => (
                <div key={a.key} className="flex items-center justify-between gap-2 text-xs min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: a.color }} />
                    <span className="font-medium text-ink truncate">{a.label}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-ink-soft">{((a.value / totalAssets) * 100).toFixed(1)}%</span>
                    <span className="font-semibold text-ink">{hideDigits(formatMasked(a.value, 'IDR', isPrivacyMode), isPrivacyMode)}</span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* EXCHANGE RATE (a setting, so folded away below the reports) */}
      <details className="group rounded-panel bg-sheet min-w-0">
        <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-2 p-4 sm:p-5 cursor-pointer select-none">
          <span className="flex items-center gap-1.5 text-ink font-semibold text-sm min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-ink-soft shrink-0" />
            <span className="truncate">{otherRateCurrencies.length > 0 ? 'Exchange Rates' : 'USD / IDR Exchange Rate'}</span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-ink tabular-nums">
              {otherRateCurrencies.length > 0
                ? ['USD', ...otherRateCurrencies].join(' · ')
                : `Rp ${Math.round(usdIdrRate).toLocaleString('id-ID')}`}
            </span>
            <ChevronDown className="w-4 h-4 text-ink-soft transition-transform group-open:rotate-180" />
          </span>
        </summary>
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-2.5 max-w-xl">
          <div className="flex items-center gap-1.5 text-xs text-ink-soft">
            <span className="w-1.5 h-1.5 rounded-full bg-income" />
            <span>Source: {rateSource || 'Google Finance'}</span>
          </div>

          {/* Rate Highlight Card */}
          <div className="p-2.5 sm:p-3 rounded-[16px] bg-ink/[0.04] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-ink-soft">Benchmark Rate</span>
                <div className="flex items-baseline gap-1">
                  <span className="text-base sm:text-lg font-semibold tabular-nums text-ink">
                    Rp {Math.round(usdIdrRate).toLocaleString('id-ID')}
                  </span>
                  <span className="text-xs text-ink-soft ">/ USD</span>
                </div>
              </div>

              {/* Refresh Button */}
              <button
                type="button"
                onClick={handleFetchNow}
                disabled={isRateFetching}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sheet hover:bg-ink/[0.06] border border-rule text-ink font-semibold text-xs transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${isRateFetching ? 'animate-spin' : ''}`} />
                <span>{isRateFetching ? 'Syncing...' : 'Sync Rate'}</span>
              </button>
            </div>

            {/* Status & Timestamp */}
            <div className="pt-1.5 border-t border-rule flex flex-wrap items-center justify-between gap-1 text-xs text-ink-soft">
              <div className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-ink-soft" />
                <span>Updated: <strong className="text-ink ">{formatLastUpdated(rateLastUpdated)}</strong></span>
              </div>
              {fetchToast && (
                <span className="text-income font-medium animate-in fade-in">
                  ✓ {fetchToast}
                </span>
              )}
            </div>
          </div>

          {/* Rates of the other currencies held in the portfolio */}
          {otherRateCurrencies.length > 0 && (
            <div className="rounded-[16px] bg-ink/[0.04] px-3 divide-y divide-rule">
              {otherRateCurrencies.map((code) => (
                <div key={code} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{code} / IDR</span>
                    <span className="block text-xs text-ink-soft truncate">
                      {currencyInfo(code).name}
                      {hasLiveRate(code) ? '' : ' · estimate until rates sync'}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-sm font-semibold text-ink tabular-nums">
                      {formatIdr(getIdrRate(code, usdIdrRate))}
                    </span>
                    <span className="block text-xs text-ink-soft">/ {code}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Auto-Update Every 12 Hours Toggle */}
          <div className="p-2.5 sm:p-3 rounded-[16px] bg-ink/[0.04] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Sparkles className="w-3.5 h-3.5 text-warn shrink-0" />
                <span className="truncate">Auto 12h spot sync</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsRateAutoUpdate(!isRateAutoUpdate)}
              role="switch"
              aria-checked={isRateAutoUpdate}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors duration-150 focus:outline-none ${
                isRateAutoUpdate ? 'bg-accent' : 'bg-ink/10 '
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-sheet transition duration-150 ${
                  isRateAutoUpdate ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Manual Rate Override Form */}
          <div className="pt-1">
            <div className="flex items-center justify-between text-xs font-medium text-ink-soft mb-1.5">
              <span>Manual Rate Override{otherRateCurrencies.length > 0 ? ' (USD)' : ''}</span>
            </div>
            <form onSubmit={handleUpdateRate} className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-soft ">1 USD = Rp</span>
                <input
                  type="number"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-full bg-ink/[0.04] border border-rule rounded-control pl-24 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-ink/[0.04] hover:bg-ink/10 text-ink border border-rule text-xs font-semibold rounded-full flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap"
              >
                {rateSaved ? <Check className="w-3.5 h-3.5 text-income stroke-[2.5]" /> : null}
                <span>{rateSaved ? 'Saved' : 'Save Rate'}</span>
              </button>
            </form>
          </div>
        </div>
      </details>
    </div>
  );
};

/** Label, share and amount over a thin bar: used for categories and accounts. */
const BarRow: React.FC<{
  label: string;
  sublabel?: string;
  pct: number;
  amount: number;
  color: string;
}> = ({ label, sublabel, pct, amount, color }) => (
  <div className="space-y-1 min-w-0">
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="font-medium text-ink truncate min-w-0">
        {label}
        {sublabel && <span className="text-ink-soft font-normal capitalize"> · {sublabel}</span>}
      </span>
      <span className="flex items-center gap-2 shrink-0 tabular-nums">
        <span className="text-ink-soft">{pct.toFixed(1)}%</span>
        <span className="font-semibold text-ink">{formatIdr(amount)}</span>
      </span>
    </div>
    <div className="w-full h-1.5 rounded-full bg-ink/[0.06] overflow-hidden">
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }} />
    </div>
  </div>
);
