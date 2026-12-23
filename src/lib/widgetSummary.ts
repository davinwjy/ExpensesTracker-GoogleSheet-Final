/** Builds the (pre-formatted) numbers shown on the Android home screen widget. */
import { isSpendingTransaction } from './formatters';

export interface WidgetSummary {
  hasData: boolean;
  title: string;
  today: string;
  monthLabel: string;
  month: string;
  budget: string;
  /** Short budget line for the compact 2x2 widget. */
  budgetShort: string;
  hasBudget: boolean;
  budgetPercent: number;
  updated: string;
}

interface SummaryTransaction {
  type?: string;
  amount?: number;
  date?: string;
  toAccountId?: string;
  toInvestmentId?: string;
  category?: string;
}

interface BudgetTotals {
  totalBudgeted: number;
  totalSpent: number;
  totalRemaining: number;
  overallPercent: number;
}

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const pad = (n: number) => String(n).padStart(2, '0');
const rupiah = (n: number) => `Rp ${Math.round(Math.max(0, n)).toLocaleString('id-ID')}`;

/** Real spending only: expenses that are not transfers or investment funding. */
const isSpending = (tx: SummaryTransaction) => isSpendingTransaction(tx);

export function buildWidgetSummary(
  transactions: SummaryTransaction[],
  budget: BudgetTotals | null,
  now: Date = new Date()
): WidgetSummary {
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const month = today.slice(0, 7);

  let todaySpent = 0;
  let monthSpent = 0;
  for (const tx of transactions) {
    if (!isSpending(tx)) continue;
    const date = String(tx.date || '').trim();
    const amount = Number(tx.amount) || 0;
    if (date.startsWith(month)) monthSpent += amount;
    if (date.startsWith(today)) todaySpent += amount;
  }

  // Spending and budget are not hidden by Hide Balance (only net worth, portfolio and account balances are).
  const show = rupiah;
  const hasBudget = !!budget && budget.totalBudgeted > 0;
  let budgetText = 'Belum ada anggaran bulan ini';
  let budgetShort = 'Belum ada anggaran';
  if (hasBudget && budget) {
    const over = budget.totalSpent - budget.totalBudgeted;
    budgetText =
      over > 0
        ? `Lewat anggaran ${show(over)}`
        : `Sisa anggaran ${show(budget.totalRemaining)} dari ${show(budget.totalBudgeted)}`;
    budgetShort = over > 0 ? `Lewat ${show(over)}` : `Sisa ${show(budget.totalRemaining)}`;
  }

  return {
    hasData: true,
    title: `WealthTrack · ${MONTHS_ID[now.getMonth()]} ${now.getFullYear()}`,
    today: show(todaySpent),
    monthLabel: 'Bulan ini',
    month: show(monthSpent),
    budget: budgetText,
    budgetShort,
    hasBudget,
    budgetPercent: hasBudget && budget ? Math.round(Math.max(0, Math.min(100, budget.overallPercent))) : 0,
    updated: `Diperbarui ${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}
