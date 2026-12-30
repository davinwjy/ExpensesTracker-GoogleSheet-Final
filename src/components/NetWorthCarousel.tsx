import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';
import type { Account, DashboardStats, HoldingType, Investment, Transaction } from '../types';
import type { NetWorthPoint } from '../lib/netWorthHistory';
import { NetWorthTrend } from './NetWorthTrend';
import { formatIdr, formatUsd, hideDigits } from '../lib/formatters';
import { marketIdrRate } from '../lib/currency';

const isLiability = (type: string) => type === 'credit_card' || type === 'paylater';

/** Next due date for a day-of-month (clamped to short months) and the days until it (0 = today). */
function nextDue(dueDay: number, today = new Date()): { days: number; date: Date } {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dueIn = (y: number, m: number) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(dueDay, last));
  };
  let due = dueIn(start.getFullYear(), start.getMonth());
  if (due < start) due = dueIn(start.getFullYear(), start.getMonth() + 1);
  return { days: Math.round((due.getTime() - start.getTime()) / 86400000), date: due };
}

const ALLOC_COLORS = ['#3b82f6', '#d97706', '#ec4899', '#8b5cf6'];

interface Props {
  stats: DashboardStats | null | undefined;
  accounts: Account[];
  investments: Investment[];
  transactions: Transaction[];
  netWorthHistory: NetWorthPoint[];
  holdingTypes: HoldingType[];
  usdIdrRate: number;
  isPrivacyMode: boolean;
  togglePrivacyMode: () => void;
  onOpenAccounts: () => void;
  onOpenInvestments: () => void;
}

/** Swipeable hero cards on the Dashboard: Net Worth, Net Worth Trend, Cash Flow, Bills & Debt, Investments, Account Balances. */
export const NetWorthCarousel: React.FC<Props> = ({
  stats,
  accounts,
  investments,
  transactions,
  netWorthHistory,
  holdingTypes,
  usdIdrRate,
  isPrivacyMode,
  togglePrivacyMode,
  onOpenAccounts,
  onOpenInvestments,
}) => {
  const netWorthIdr = stats?.totalNetWorthIdr || 0;
  const netWorthUsd = usdIdrRate > 0 ? netWorthIdr / usdIdrRate : 0;
  const liquidCashIdr = stats?.totalLiquidCashIdr || 0;
  const investmentValueIdr = stats?.totalInvestmentValueIdr || 0;
  const unrealizedPnlIdr = stats?.unrealizedPnlIdr || 0;
  const pnlPercent = stats?.unrealizedPnlPercentage || 0;
  const monthlyExpenses = stats?.monthlyExpenses || 0;
  const monthlyIncomes = stats?.monthlyIncomes || 0;

  const monthLabel = useMemo(
    () => new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    []
  );

  // Bills & debt: credit cards and PayLater
  const debt = useMemo(() => {
    const list = accounts.filter((a) => isLiability(a.type));
    const total = list.reduce((s, a) => s + Math.max(0, Number(a.balance) || 0), 0);
    const limit = list.reduce((s, a) => s + (Number(a.creditLimit) || 0), 0);
    const upcoming = list
      .filter((a) => (Number(a.balance) || 0) > 0 && a.dueDate && a.dueDate >= 1 && a.dueDate <= 31)
      .map((a) => ({ account: a, ...nextDue(Number(a.dueDate)) }))
      .sort((x, y) => x.days - y.days);
    return { count: list.length, total, limit, next: upcoming[0] };
  }, [accounts]);

  // Investment allocation by holding type (top 3 + other)
  const allocation = useMemo(() => {
    const rate = usdIdrRate;
    const byType = new Map<string, number>();
    investments.forEach((inv) => {
      // 1 for IDR holdings, otherwise today's IDR rate of the holding's currency
      const val = (Number(inv.currentValue) || 0) * marketIdrRate(inv, rate);
      if (val <= 0) return;
      const label = holdingTypes.find((h) => h.id === inv.category)?.label || inv.category || 'Other';
      byType.set(label, (byType.get(label) || 0) + val);
    });
    const rows = [...byType.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const total = rows.reduce((s, r) => s + r.value, 0);
    if (total <= 0) return [];
    const top = rows.length > 4 ? [...rows.slice(0, 3), { label: 'Other', value: rows.slice(3).reduce((s, r) => s + r.value, 0) }] : rows;
    return top.map((r, i) => ({ ...r, percent: (r.value / total) * 100, color: ALLOC_COLORS[i % ALLOC_COLORS.length] }));
  }, [investments, holdingTypes, usdIdrRate]);

  // Bank & cash balances
  const cashAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !isLiability(a.type))
        .sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0)),
    [accounts]
  );

  const cards: Array<{ key: string; node: React.ReactNode }> = [];

  // 1. Net Worth
  const totalAssets = liquidCashIdr + investmentValueIdr;
  const liquidRatio = totalAssets > 0 ? Math.round((liquidCashIdr / totalAssets) * 100) : 50;
  cards.push({
    key: 'networth',
    node: (
      <>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold opacity-90">
            <span>Net Worth</span>
            <button
              onClick={togglePrivacyMode}
              className="p-1.5 -m-1 rounded-full hover:bg-on-hero/10 transition-colors cursor-pointer"
              title={isPrivacyMode ? 'Reveal values' : 'Hide values'}
            >
              {isPrivacyMode ? <EyeOff className="w-4 h-4 text-amber" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
              unrealizedPnlIdr === 0
                ? 'bg-on-hero/10 text-on-hero'
                : unrealizedPnlIdr > 0
                ? 'bg-amber text-on-amber'
                : 'bg-white text-expense'
            }`}
          >
            {unrealizedPnlIdr >= 0 ? '+' : ''}
            {pnlPercent.toFixed(1)}% ROI
          </span>
        </div>
        <div className="min-w-0">
          <h2 className="text-[34px] sm:text-5xl font-medium tabular-nums leading-none break-words">
            {hideDigits(formatIdr(netWorthIdr), isPrivacyMode)}
          </h2>
          <span className="block mt-2 text-sm tabular-nums opacity-80">≈ {hideDigits(formatUsd(netWorthUsd), isPrivacyMode)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="px-3 py-1.5 rounded-full bg-on-hero/10">
            Liquid Cash: <strong className="tabular-nums font-medium">{hideDigits(formatIdr(liquidCashIdr), isPrivacyMode)}</strong>
          </span>
          <span className="px-3 py-1.5 rounded-full bg-on-hero/10">
            Investments: <strong className="tabular-nums font-medium">{hideDigits(formatIdr(investmentValueIdr), isPrivacyMode)}</strong>
          </span>
        </div>
        {netWorthIdr > 0 && (
          <div className="space-y-1.5 mt-auto">
            <div className="w-full h-2 rounded-full bg-on-hero/15 overflow-hidden flex">
              <div style={{ width: `${liquidRatio}%` }} className="h-full bg-amber transition-all duration-300" />
              <div style={{ width: `${100 - liquidRatio}%` }} className="h-full bg-on-hero/40 transition-all duration-300" />
            </div>
            <div className="flex items-center justify-between text-xs gap-2 opacity-90">
              <span>Cash {liquidRatio}%</span>
              <span>Investments {100 - liquidRatio}%</span>
            </div>
          </div>
        )}
      </>
    ),
  });

  // 2. Net worth over time
  cards.push({
    key: 'trend',
    node: (
      <NetWorthTrend
        history={netWorthHistory}
        transactions={transactions}
        accounts={accounts}
        isPrivacyMode={isPrivacyMode}
      />
    ),
  });

  // 3. Cash Flow (this month)
  if (monthlyIncomes > 0 || monthlyExpenses > 0) {
    const net = monthlyIncomes - monthlyExpenses;
    const savingsRate = monthlyIncomes > 0 ? Math.round((net / monthlyIncomes) * 100) : null;
    const max = Math.max(monthlyIncomes, monthlyExpenses, 1);
    cards.push({
      key: 'cashflow',
      node: (
        <>
          <div className="flex items-center justify-between gap-2 text-[13px] font-semibold opacity-90">
            <span>Cash Flow</span>
            <span className="font-medium">{monthLabel}</span>
          </div>
          <div className="min-w-0">
            <h2 className="text-[34px] sm:text-5xl font-medium tabular-nums leading-none break-words">
              {net >= 0 ? '+' : '−'}
              {formatIdr(Math.abs(net))}
            </h2>
            <span className="block mt-2 text-sm opacity-80">
              {net >= 0 ? 'Left this month' : 'Overspent this month'}
              {savingsRate !== null && ` · savings rate ${savingsRate}%`}
            </span>
          </div>
          <div className="space-y-2.5 mt-auto text-[13px]">
            {[
              { label: 'Income', value: monthlyIncomes, color: 'bg-emerald-300' },
              { label: 'Expenses', value: monthlyExpenses, color: 'bg-rose-300' },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="opacity-90">{row.label}</span>
                  <strong className="tabular-nums font-medium">{formatIdr(row.value)}</strong>
                </div>
                <div className="h-2 rounded-full bg-on-hero/15 overflow-hidden">
                  <div style={{ width: `${(row.value / max) * 100}%` }} className={`h-full rounded-full ${row.color}`} />
                </div>
              </div>
            ))}
          </div>
        </>
      ),
    });
  }

  // 3. Bills & Debt
  if (debt.count > 0) {
    const used = debt.limit > 0 ? Math.min(100, Math.round((debt.total / debt.limit) * 100)) : null;
    const next = debt.next;
    cards.push({
      key: 'debt',
      node: (
        <>
          <div className="text-[13px] font-semibold opacity-90">Bills &amp; Debt</div>
          <div className="min-w-0">
            <h2 className="text-[34px] sm:text-5xl font-medium tabular-nums leading-none break-words">
              {hideDigits(formatIdr(debt.total), isPrivacyMode)}
            </h2>
            <span className="block mt-2 text-sm opacity-80">Outstanding on credit cards &amp; PayLater</span>
          </div>
          {used !== null && (
            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-on-hero/15 overflow-hidden">
                <div style={{ width: `${used}%` }} className="h-full rounded-full bg-amber" />
              </div>
              <div className="text-xs opacity-90">
                {used}% of {formatIdr(debt.limit)} limit used
              </div>
            </div>
          )}
          <button
            onClick={onOpenAccounts}
            className="mt-auto w-full flex items-center justify-between gap-2 rounded-control bg-on-hero/10 hover:bg-on-hero/15 px-3 py-2.5 text-[13px] text-left transition-colors cursor-pointer"
          >
            {next ? (
              <>
                <span className="min-w-0 truncate">
                  {next.account.name} · due{' '}
                  {next.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
                <strong className={`shrink-0 font-semibold ${next.days <= 3 ? 'text-warn' : ''}`}>
                  {next.days === 0 ? 'Due today' : next.days === 1 ? 'Tomorrow' : `${next.days} days left`}
                </strong>
              </>
            ) : (
              <>
                <span>No bills due</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>
        </>
      ),
    });
  }

  // 4. Investments
  if (investments.length > 0) {
    cards.push({
      key: 'investments',
      node: (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold opacity-90">Investments</span>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
                unrealizedPnlIdr === 0
                  ? 'bg-on-hero/10 text-on-hero'
                  : unrealizedPnlIdr > 0
                  ? 'bg-amber text-on-amber'
                  : 'bg-white text-expense'
              }`}
            >
              {unrealizedPnlIdr >= 0 ? '+' : ''}
              {pnlPercent.toFixed(1)}%
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="text-[34px] sm:text-5xl font-medium tabular-nums leading-none break-words">
              {hideDigits(formatIdr(investmentValueIdr), isPrivacyMode)}
            </h2>
            <span className="block mt-2 text-sm tabular-nums opacity-80">
              {unrealizedPnlIdr >= 0 ? '+' : '−'}
              {hideDigits(formatIdr(Math.abs(unrealizedPnlIdr)), isPrivacyMode)} unrealized
            </span>
          </div>
          {allocation.length > 0 && (
            <button onClick={onOpenInvestments} className="mt-auto space-y-1.5 text-left cursor-pointer">
              <div className="w-full h-2 rounded-full bg-on-hero/15 overflow-hidden flex">
                {allocation.map((a) => (
                  <div key={a.label} style={{ width: `${a.percent}%`, background: a.color }} className="h-full" />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs opacity-90">
                {allocation.map((a) => (
                  <span key={a.label} className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: a.color }} />
                    {a.label} {Math.round(a.percent)}%
                  </span>
                ))}
              </div>
            </button>
          )}
        </>
      ),
    });
  }

  // 5. Account Balances
  if (cashAccounts.length > 0) {
    const top = cashAccounts.slice(0, 3);
    const more = cashAccounts.length - top.length;
    cards.push({
      key: 'balances',
      node: (
        <>
          <div className="flex items-center justify-between gap-2 text-[13px] font-semibold opacity-90">
            <span>Account Balances</span>
            <span className="font-medium">
              {cashAccounts.length} account{cashAccounts.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="text-[34px] sm:text-5xl font-medium tabular-nums leading-none break-words">
              {hideDigits(formatIdr(liquidCashIdr), isPrivacyMode)}
            </h2>
            <span className="block mt-2 text-sm opacity-80">Bank &amp; cash</span>
          </div>
          <div className="mt-auto space-y-1.5 text-[13px]">
            {top.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate opacity-90">{a.name}</span>
                <strong className="shrink-0 tabular-nums font-medium">{hideDigits(formatIdr(Number(a.balance) || 0), isPrivacyMode)}</strong>
              </div>
            ))}
            <button
              onClick={onOpenAccounts}
              className="w-full flex items-center justify-between gap-2 pt-1 opacity-90 hover:opacity-100 cursor-pointer"
            >
              <span>{more > 0 ? `+${more} more` : ''}</span>
              <span className="inline-flex items-center gap-0.5 font-semibold">
                View all <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </>
      ),
    });
  }

  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const targetRef = useRef<number | null>(null); // card a button scroll is heading to

  const onScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth === 0) return;
    const children = Array.from(el.children) as HTMLElement[];
    let best = 0;
    let bestDist = Infinity;
    children.forEach((c, i) => {
      const d = Math.abs(c.offsetLeft - el.scrollLeft);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (targetRef.current !== null) {
      if (best === targetRef.current && bestDist < 4) targetRef.current = null;
      return;
    }
    setActive(best);
  }, []);

  const goTo = useCallback((i: number) => {
    const el = scrollerRef.current;
    const child = el?.children[i] as HTMLElement | undefined;
    if (!el || !child) return;
    targetRef.current = i;
    setActive(i);
    el.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
  }, []);

  const count = cards.length;
  const current = Math.min(active, count - 1);

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        onPointerDown={() => (targetRef.current = null)}
        onWheel={() => (targetRef.current = null)}
        role="region"
        aria-roledescription="carousel"
        aria-label="Financial overview"
        className="relative flex-1 flex gap-3 overflow-x-auto snap-x snap-mandatory overscroll-x-contain no-scrollbar rounded-panel"
      >
        {cards.map((c, i) => (
          <section
            key={c.key}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            className="w-full shrink-0 snap-center snap-always rounded-panel bg-hero text-on-hero p-5 sm:p-7 flex flex-col gap-4 sm:gap-5 min-w-0"
          >
            {c.node}
          </section>
        ))}
      </div>

      {count > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={() => goTo(Math.max(0, current - 1))}
            disabled={current === 0}
            aria-label="Previous card"
            className="hidden sm:inline-flex w-7 h-7 items-center justify-center rounded-full text-ink-soft hover:bg-ink/5 disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {cards.map((c, i) => (
              <button
                key={c.key}
                onClick={() => goTo(i)}
                aria-label={`Show card ${i + 1}`}
                aria-current={i === current}
                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                  i === current ? 'w-5 bg-ink' : 'w-1.5 bg-ink/25 hover:bg-ink/40'
                }`}
              />
            ))}
          </div>
          <button
            onClick={() => goTo(Math.min(count - 1, current + 1))}
            disabled={current === count - 1}
            aria-label="Next card"
            className="hidden sm:inline-flex w-7 h-7 items-center justify-center rounded-full text-ink-soft hover:bg-ink/5 disabled:opacity-30 cursor-pointer disabled:cursor-default"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
