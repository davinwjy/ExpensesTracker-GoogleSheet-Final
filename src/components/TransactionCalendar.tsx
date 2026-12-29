import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import type { Account, Transaction } from '../types';
import { formatIdr, getLocalDateString, isSpendingTransaction, isTransactionLocked } from '../lib/formatters';

interface Props {
  transactions: Transaction[];
  accounts: Account[];
  /** Opens one entry for editing; locked entries (transfers, bill payments) are not tappable. */
  onOpenTransaction: (tx: Transaction) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const pad = (n: number) => String(n).padStart(2, '0');

/** Short amount for a day cell: 950 -> "950", 45.000 -> "45k", 1.250.000 -> "1.3M". */
function compact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
}

/**
 * Month calendar on the Dashboard: each day shows what was spent and what came in.
 * Spending follows the same rule as the rest of the app (card bill payments, transfers and
 * balance adjustments are not spending); income leaves out money "received" on a card.
 */
export const TransactionCalendar: React.FC<Props> = ({ transactions, accounts, onOpenTransaction }) => {
  const today = getLocalDateString();
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [month, setMonth] = useState(() => Number(today.slice(5, 7)) - 1); // 0-11
  const [selected, setSelected] = useState<string>(today);

  const cardIds = useMemo(
    () => new Set(accounts.filter((a) => a.type === 'credit_card' || a.type === 'paylater').map((a) => a.id)),
    [accounts]
  );

  const monthKey = `${year}-${pad(month + 1)}`;

  const byDay = useMemo(() => {
    const map = new Map<string, { expense: number; income: number; items: Transaction[] }>();
    for (const tx of transactions) {
      const date = String(tx.date || '').slice(0, 10);
      if (!date.startsWith(monthKey)) continue;
      const isExpense = isSpendingTransaction(tx);
      const isIncome = tx.type === 'income' && !cardIds.has(tx.accountId);
      if (!isExpense && !isIncome) continue;
      const day = map.get(date) || { expense: 0, income: 0, items: [] };
      const amount = Number(tx.amount) || 0;
      if (isExpense) day.expense += amount;
      else day.income += amount;
      day.items.push(tx);
      map.set(date, day);
    }
    return map;
  }, [transactions, monthKey, cardIds]);

  const monthTotals = useMemo(() => {
    let expense = 0;
    let income = 0;
    byDay.forEach((d) => {
      expense += d.expense;
      income += d.income;
    });
    return { expense, income };
  }, [byDay]);

  // Monday-first grid: leading blanks, then the days of the month.
  const cells = useMemo(() => {
    const first = new Date(year, month, 1);
    const lead = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const out: Array<string | null> = Array(lead).fill(null);
    for (let d = 1; d <= days; d++) out.push(`${monthKey}-${pad(d)}`);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [year, month, monthKey]);

  const move = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    setSelected(today.startsWith(key) ? today : `${key}-01`);
  };

  const selectedDay = byDay.get(selected);
  const selectedLabel = selected
    ? new Date(Number(selected.slice(0, 4)), Number(selected.slice(5, 7)) - 1, Number(selected.slice(8, 10))).toLocaleDateString(
        'en-US',
        { weekday: 'long', month: 'short', day: 'numeric' }
      )
    : '';
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name || 'Account';

  return (
    <div className="space-y-3 min-w-0">
      <section className="rounded-panel bg-sheet p-3 sm:p-4 space-y-3 min-w-0">
        {/* Month switcher */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => move(-1)}
            aria-label="Previous month"
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-0">
            <p className="font-serif text-lg font-bold text-ink truncate">
              {MONTHS[month]} {year}
            </p>
            <p className="text-xs tabular-nums truncate">
              <span className="text-expense font-medium">−{formatIdr(monthTotals.expense)}</span>
              <span className="text-ink-soft mx-1.5">·</span>
              <span className="text-income font-medium">+{formatIdr(monthTotals.income)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => move(1)}
            aria-label="Next month"
            className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] cursor-pointer shrink-0"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((w) => (
            <div key={w} className="text-center text-[11px] font-medium text-ink-soft py-1">
              {w}
            </div>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={`blank-${i}`} />;
            const day = byDay.get(date);
            const isToday = date === today;
            const isSelected = date === selected;
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                aria-pressed={isSelected}
                aria-label={`${date}${day ? `, spent ${formatIdr(day.expense)}, received ${formatIdr(day.income)}` : ', no entries'}`}
                className={`min-h-[58px] sm:min-h-[68px] rounded-[12px] px-0.5 py-1 flex flex-col items-center gap-0.5 min-w-0 cursor-pointer transition-colors ${
                  isSelected ? 'bg-accent/15 ring-1 ring-accent' : 'bg-ink/[0.03] hover:bg-ink/[0.07]'
                }`}
              >
                <span
                  className={`text-xs tabular-nums leading-5 w-5 h-5 rounded-full flex items-center justify-center ${
                    isToday ? 'bg-accent text-on-accent font-semibold' : 'text-ink font-medium'
                  }`}
                >
                  {Number(date.slice(8, 10))}
                </span>
                <span className="text-[10px] sm:text-[11px] leading-tight tabular-nums text-expense font-medium truncate max-w-full h-3.5">
                  {day && day.expense > 0 ? `−${compact(day.expense)}` : ''}
                </span>
                <span className="text-[10px] sm:text-[11px] leading-tight tabular-nums text-income font-medium truncate max-w-full h-3.5">
                  {day && day.income > 0 ? `+${compact(day.income)}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected day */}
      <section className="rounded-panel bg-sheet p-3 sm:p-4 space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink truncate">{selectedLabel}</p>
            <p className="text-xs tabular-nums truncate">
              <span className="text-expense font-medium">−{formatIdr(selectedDay?.expense || 0)}</span>
              <span className="text-ink-soft mx-1.5">·</span>
              <span className="text-income font-medium">+{formatIdr(selectedDay?.income || 0)}</span>
            </p>
          </div>
        </div>
        {!selectedDay ? (
          <p className="text-xs text-ink-soft py-2">No expenses or income on this day.</p>
        ) : (
          <div className="divide-y divide-rule">
            {selectedDay.items.map((tx) => {
              const income = tx.type === 'income';
              const locked = isTransactionLocked(tx, accounts).locked;
              return (
                <button
                  key={tx.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onOpenTransaction(tx)}
                  className="w-full flex items-center gap-2 py-2 min-w-0 text-left enabled:cursor-pointer enabled:hover:bg-ink/[0.04] rounded-[10px] px-1 -mx-1 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-ink truncate">{tx.notes || tx.category}</p>
                    <p className="text-[11px] text-ink-soft truncate">
                      {tx.category} · {accountName(tx.accountId)}
                    </p>
                  </div>
                  {locked && <Lock className="w-3 h-3 text-ink-soft shrink-0" aria-label="Locked" />}
                  <span
                    className={`text-[13px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      income ? 'text-income' : 'text-ink'
                    }`}
                  >
                    {income ? '+' : '−'}
                    {formatIdr(tx.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
