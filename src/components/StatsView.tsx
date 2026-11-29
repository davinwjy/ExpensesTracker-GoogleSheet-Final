import React, { useState, useEffect } from 'react';
import {
  PieChart,
  TrendingUp,
  Receipt,
  SlidersHorizontal,
  Layers,
  Building,
  Landmark,
  Coins,
  Globe,
  Wallet,
  Check,
  RefreshCw,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatIdr, formatUsd, formatMasked, CATEGORY_COLORS, isMasterCategory } from '../lib/formatters';
import { IncomeInvestmentTracker } from './Analytics/IncomeInvestmentTracker';

export const StatsView: React.FC = () => {
  const {
    stats,
    accounts,
    investments,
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
  const [rateSaved, setRateSaved] = useState(false);
  const [fetchToast, setFetchToast] = useState<string | null>(null);
  const [categoryTab, setCategoryTab] = useState<'expense' | 'income'>('expense');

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

  const netWorth = stats?.totalNetWorthIdr || 0;
  const liquidCash = stats?.totalLiquidCashIdr || 0;
  const totalInvestment = stats?.totalInvestmentValueIdr || 0;
  const rawExpenseByCategory = stats?.expenseByCategory || {};
  const rawIncomeByCategory = stats?.incomeByCategory || {};
  const masterExpenseEntries = Object.entries(rawExpenseByCategory)
    .filter(([category, amount]) => amount > 0 && isMasterCategory(category, expenseCategories))
    .sort((a, b) => b[1] - a[1]);
  const masterIncomeEntries = Object.entries(rawIncomeByCategory)
    .filter(([category, amount]) => amount > 0 && isMasterCategory(category, incomeCategories))
    .sort((a, b) => b[1] - a[1]);
  const chartExpenseTotal = masterExpenseEntries.reduce((sum, [, amount]) => sum + amount, 0);
  const chartIncomeTotal = masterIncomeEntries.reduce((sum, [, amount]) => sum + amount, 0);
  const expenseByAccount = stats?.expenseByAccount || {};
  const monthlyExpenses = stats?.monthlyExpenses || 0;
  const categoryAllocations = stats?.categoryAllocations || {};

  // Asset allocation percentages
  const cashPercent = netWorth > 0 ? (liquidCash / netWorth) * 100 : 0;
  const sahamPercent = netWorth > 0 ? ((categoryAllocations['Saham']?.idrValue || 0) / netWorth) * 100 : 0;
  const rdpuPercent = netWorth > 0 ? ((categoryAllocations['RDPU']?.idrValue || 0) / netWorth) * 100 : 0;
  const btcPercent = netWorth > 0 ? ((categoryAllocations['Bitcoin']?.idrValue || 0) / netWorth) * 100 : 0;
  const etfPercent = netWorth > 0 ? ((categoryAllocations['ETF USA']?.idrValue || 0) / netWorth) * 100 : 0;
  const usdPercent = netWorth > 0 ? ((categoryAllocations['USD']?.idrValue || 0) / netWorth) * 100 : 0;

  return (
    <div className="space-y-6 animate-in fade-in pb-12 min-w-0">
      {/* Header */}
      <div className="min-w-0">
        <h2 className="sr-only">
          Analytics & Reports
        </h2>
        <p className="sr-only">
          Asset allocation, cashflow timelines, and FX conversion rates
        </p>
      </div>

      {/* MONTH-BY-MONTH & YEAR-BY-YEAR INCOME VS INVESTMENT TRACKER */}
      <IncomeInvestmentTracker />

      {/* ASSET ALLOCATION MATRIX */}
      <div className="border-t border-rule pt-6 space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-ink shrink-0" />
            <h3 className="font-serif text-lg font-semibold text-ink truncate">
              Asset Allocation
            </h3>
          </div>
          <span className="text-xs font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">
            Total: <span className={isPrivacyMode ? 'privacy-blur' : ''}>{formatMasked(netWorth, 'IDR', isPrivacyMode)}</span>
          </span>
        </div>

        {/* Multi-segment Progress Bar */}
        <div className="w-full h-2 rounded-full bg-ink/[0.04] overflow-hidden flex border border-rule">
          <div style={{ width: `${cashPercent}%` }} className="bg-accent h-full transition-all" title={`Cash & Banks: ${cashPercent.toFixed(1)}%`} />
          <div style={{ width: `${sahamPercent}%` }} className="bg-accent h-full transition-all" title={`Saham: ${sahamPercent.toFixed(1)}%`} />
          <div style={{ width: `${rdpuPercent}%` }} className="bg-income h-full transition-all" title={`RDPU: ${rdpuPercent.toFixed(1)}%`} />
          <div style={{ width: `${btcPercent}%` }} className="bg-warn h-full transition-all" title={`Bitcoin: ${btcPercent.toFixed(1)}%`} />
          <div style={{ width: `${etfPercent}%` }} className="bg-accent h-full transition-all" title={`ETF USA: ${etfPercent.toFixed(1)}%`} />
          <div style={{ width: `${usdPercent}%` }} className="bg-income h-full transition-all" title={`USD Cash: ${usdPercent.toFixed(1)}%`} />
        </div>

        {/* Legend Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-ink font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                <span className="truncate">CASH</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{cashPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(liquidCash, 'IDR', isPrivacyMode)}
            </p>
          </div>

          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-ink font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                <span className="truncate">Stocks</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{sahamPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(categoryAllocations['Saham']?.idrValue || 0, 'IDR', isPrivacyMode)}
            </p>
          </div>

          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-income font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-income shrink-0" />
                <span className="truncate">RDPU</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{rdpuPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(categoryAllocations['RDPU']?.idrValue || 0, 'IDR', isPrivacyMode)}
            </p>
          </div>

          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-warn font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-warn shrink-0" />
                <span className="truncate">Bitcoin</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{btcPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(categoryAllocations['Bitcoin']?.idrValue || 0, 'IDR', isPrivacyMode)}
            </p>
          </div>

          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-ink font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                <span className="truncate">ETF USA</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{etfPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(categoryAllocations['ETF USA']?.idrValue || 0, 'IDR', isPrivacyMode)}
            </p>
          </div>

          <div className="p-2 rounded-control bg-ink/[0.04] border border-rule min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs text-income font-semibold">
              <span className="flex items-center gap-1 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-income shrink-0" />
                <span className="truncate">USD</span>
              </span>
              <span className="text-ink tabular-nums shrink-0">{usdPercent.toFixed(1)}%</span>
            </div>
            <p className={`text-xs font-semibold text-ink tabular-nums truncate mt-0.5 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(categoryAllocations['USD']?.idrValue || 0, 'IDR', isPrivacyMode)}
            </p>
          </div>
        </div>
      </div>

      {/* TWO COLUMNS: MONTHLY EXPENSE CATEGORIES & FUNDING SOURCE BREAKDOWN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
        {/* Category Breakdown (Toggleable between Expense & Income) */}
        <div className="border-t border-rule pt-6 space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rule">
            <h3 className="font-serif text-lg font-semibold text-ink">
              {categoryTab === 'expense' ? 'Expense Distribution' : 'Income Sources'}
            </h3>
            <div className="flex items-center gap-2">
              <div className="flex p-0.5 bg-ink/[0.04] rounded-control border border-rule text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setCategoryTab('expense')}
                  className={`px-2 py-0.5 rounded-control transition-all cursor-pointer ${
                    categoryTab === 'expense'
                      ? 'bg-accent text-on-accent font-semibold'
                      : 'text-ink-soft hover:text-ink '
                  }`}
                >
                  Expenses
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryTab('income')}
                  className={`px-2 py-0.5 rounded-control transition-all cursor-pointer ${
                    categoryTab === 'income'
                      ? 'bg-income/20 text-income font-semibold border border-rule'
                      : 'text-ink-soft hover:text-ink '
                  }`}
                >
                  Income
                </button>
              </div>

              <span
                className={`text-xs font-semibold tabular-nums ${
                  categoryTab === 'expense' ? 'text-expense ' : 'text-income '
                }`}
              >
                {formatIdr(
                  categoryTab === 'expense' ? chartExpenseTotal : chartIncomeTotal
                )}
              </span>
            </div>
          </div>

          {categoryTab === 'expense' ? (
            masterExpenseEntries.length === 0 ? (
              <p className="text-xs text-ink-soft py-4 text-center">No expenses recorded this month.</p>
            ) : (
              <div className="space-y-2">
                {masterExpenseEntries.map(([category, amount]) => {
                  const pct = chartExpenseTotal > 0 ? (amount / chartExpenseTotal) * 100 : 0;
                  const color = CATEGORY_COLORS[category] || '#4f7cac';

                  return (
                    <div key={category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{category}</span>
                        <div className="flex items-center gap-2 ">
                          <span className="text-ink-soft tabular-nums">{pct.toFixed(1)}%</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {formatIdr(amount)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-ink/[0.04] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            masterIncomeEntries.length === 0 ? (
              <p className="text-xs text-ink-soft py-4 text-center">No income recorded this month.</p>
            ) : (
              <div className="space-y-2">
                {masterIncomeEntries.map(([category, amount]) => {
                  const pct = chartIncomeTotal > 0 ? (amount / chartIncomeTotal) * 100 : 0;
                  const color = CATEGORY_COLORS[category] || '#5e8c61';

                  return (
                    <div key={category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{category}</span>
                        <div className="flex items-center gap-2 ">
                          <span className="text-ink-soft tabular-nums">{pct.toFixed(1)}%</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {formatIdr(amount)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-ink/[0.04] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>

        {/* Funding Source Breakdown */}
        <div className="border-t border-rule pt-6 space-y-2.5">
          <div className="pb-2 border-b border-rule flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Spending by Account
            </h3>
            <span className="text-xs text-ink-soft">This month</span>
          </div>

          {Object.keys(expenseByAccount).length === 0 ? (
            <p className="text-xs text-ink-soft py-4 text-center">No expenses recorded this month.</p>
          ) : (
            <div className="space-y-2">
              {Object.entries(expenseByAccount)
                .sort((a, b) => b[1].amount - a[1].amount)
                .map(([accId, item]) => {
                  const pct = monthlyExpenses > 0 ? (item.amount / monthlyExpenses) * 100 : 0;

                  return (
                    <div key={accId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">
                          {item.name} <span className="text-xs text-ink-soft">· {item.type}</span>
                        </span>
                        <div className="flex items-center gap-2 ">
                          <span className="text-ink-soft tabular-nums">{pct.toFixed(1)}%</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {formatIdr(item.amount)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-ink/[0.04] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-accent transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* SYSTEM & EXCHANGE RATE SETTINGS */}
      <div className="max-w-xl">
        {/* USD / IDR Exchange Rate Setting */}
        <div className="border-t border-rule pt-6 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-ink font-semibold text-xs sm:text-sm min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-ink shrink-0" />
              <span className="truncate">USD / IDR Exchange Rate</span>
            </div>

            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-control bg-accent/10 border border-accent/30 text-accent text-xs font-semibold shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-income animate-pulse" />
              <span>{rateSource || 'Google Finance'}</span>
            </div>
          </div>

          {/* Rate Highlight Card */}
          <div className="p-2.5 sm:p-3 rounded-control bg-ink/[0.04] border border-rule space-y-2">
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
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-control bg-sheet hover:bg-ink/[0.06] border border-rule text-ink font-semibold text-xs transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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

          {/* Auto-Update Every 12 Hours Toggle */}
          <div className="p-2.5 sm:p-3 rounded-control bg-ink/[0.04] border border-rule flex items-center justify-between gap-3">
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
              <span>Manual Rate Override</span>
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
                className="px-3.5 py-2 bg-ink/[0.04] hover:bg-ink/10 text-ink border border-rule text-xs font-semibold rounded-control flex items-center gap-1.5 cursor-pointer transition-all shrink-0 whitespace-nowrap"
              >
                {rateSaved ? <Check className="w-3.5 h-3.5 text-income stroke-[2.5]" /> : null}
                <span>{rateSaved ? 'Saved' : 'Save Rate'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
