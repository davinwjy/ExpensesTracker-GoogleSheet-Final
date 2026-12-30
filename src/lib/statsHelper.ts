import { Account, Transaction, Investment, DashboardStats } from '../types';
import { isSpendingTransaction } from './formatters';
import { holdingIdrRate, isForeignCurrency, marketIdrRate } from './currency';

export function computeStats(
  accounts: Account[],
  transactions: Transaction[],
  investments: Investment[],
  rate: number
): DashboardStats {
  const totalLiquidCashIdr = accounts
    .filter((a) => a.type !== 'credit_card' && a.type !== 'paylater')
    .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

  const totalCreditCardDebtIdr = accounts
    .filter((a) => a.type === 'credit_card' || a.type === 'paylater')
    .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

  let totalInvestedCostIdr = 0;
  let totalInvestmentValueIdr = 0;
  let totalInvestmentValueUsd = 0;

  const categoryAllocations: Record<string, { idrValue: number; usdValue: number; count: number }> = {
    USD: { idrValue: 0, usdValue: 0, count: 0 },
    Bitcoin: { idrValue: 0, usdValue: 0, count: 0 },
    Saham: { idrValue: 0, usdValue: 0, count: 0 },
    RDPU: { idrValue: 0, usdValue: 0, count: 0 },
    'ETF USA': { idrValue: 0, usdValue: 0, count: 0 },
  };

  investments.forEach((inv) => {
    let costIdr = 0;
    let valIdr = 0;
    let valUsd = 0;
    if (isForeignCurrency(inv.currency)) {
      // Held in another currency: cost at the rate it was bought, value at today's rate,
      // so the unrealized result includes the exchange-rate move
      costIdr = inv.amountInvested * holdingIdrRate(inv, rate);
      valIdr = inv.currentValue * marketIdrRate(inv, rate);
      // For the per-class figure this is the value in the asset's own currency
      valUsd = inv.currentValue;
      totalInvestmentValueUsd += inv.currency === 'USD' ? inv.currentValue : rate > 0 ? valIdr / rate : 0;
    } else {
      const effectiveRate = (inv.customExchangeRate && inv.customExchangeRate > 0) ? inv.customExchangeRate : rate;
      costIdr = inv.amountInvested;
      valIdr = inv.currentValue;
      valUsd = effectiveRate > 0 ? inv.currentValue / effectiveRate : 0;
      totalInvestmentValueUsd += valUsd;
    }

    totalInvestedCostIdr += costIdr;
    totalInvestmentValueIdr += valIdr;

    if (inv.category) {
      // Asset classes the user added get their own entry too
      if (!categoryAllocations[inv.category]) {
        categoryAllocations[inv.category] = { idrValue: 0, usdValue: 0, count: 0 };
      }
      categoryAllocations[inv.category].idrValue += valIdr;
      categoryAllocations[inv.category].usdValue += valUsd;
      categoryAllocations[inv.category].count += 1;
    }
  });

  const totalNetWorthIdr = totalLiquidCashIdr + totalInvestmentValueIdr - totalCreditCardDebtIdr;

  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const {
    monthlyExpenses,
    monthlyIncomes,
    monthlyTransfersToInv,
    expenseByCategory,
    incomeByCategory,
    expenseByAccount,
  } = computeMonthStats(accounts, transactions, currentMonthPrefix);

  return {
    rate,
    totalNetWorthIdr,
    totalLiquidCashIdr,
    totalInvestmentValueIdr,
    totalInvestmentValueUsd,
    totalInvestedCostIdr,
    unrealizedPnlIdr: totalInvestmentValueIdr - totalInvestedCostIdr,
    unrealizedPnlPercentage:
      totalInvestedCostIdr > 0 ? ((totalInvestmentValueIdr - totalInvestedCostIdr) / totalInvestedCostIdr) * 100 : 0,
    monthlyExpenses,
    monthlyIncomes,
    monthlyTransfersToInv,
    categoryAllocations,
    expenseByCategory,
    expenseByAccount,
    incomeByCategory,
  };
}

export interface MonthStats {
  monthlyExpenses: number;
  monthlyIncomes: number;
  monthlyTransfersToInv: number;
  expenseByCategory: Record<string, number>;
  incomeByCategory: Record<string, number>;
  expenseByAccount: Record<string, { name: string; amount: number; type: string }>;
}

/** Income, spending and their breakdowns for one month ("2026-12"). */
export function computeMonthStats(accounts: Account[], transactions: Transaction[], monthPrefix: string): MonthStats {
  const monthTxs = transactions.filter((t) => t.date && t.date.startsWith(monthPrefix));

  // Card purchases count when made, by category; paying the card bill is not counted again.
  const isActualExpense = (t: Transaction) => isSpendingTransaction(t);

  const isActualIncome = (t: Transaction) => {
    if (t.type !== 'income') return false;
    const acc = accounts.find((a) => a.id === t.accountId);
    if (acc && (acc.type === 'credit_card' || acc.type === 'paylater')) {
      return false; // Exclude credit card/paylater refunds from cash income; they reduce credit card debt instead
    }
    return true;
  };

  const expenses = monthTxs.filter(isActualExpense);
  const incomes = monthTxs.filter(isActualIncome);

  const expenseByCategory: Record<string, number> = {};
  expenses.forEach((t) => {
    const cat = (t.category || 'Other Expense').trim();
    expenseByCategory[cat] = (expenseByCategory[cat] || 0) + t.amount;
  });

  const incomeByCategory: Record<string, number> = {};
  incomes.forEach((t) => {
    const cat = t.category || 'Other Income';
    incomeByCategory[cat] = (incomeByCategory[cat] || 0) + t.amount;
  });

  const expenseByAccount: Record<string, { name: string; amount: number; type: string }> = {};
  expenses.forEach((t) => {
    const acc = accounts.find((a) => a.id === t.accountId);
    if (!expenseByAccount[t.accountId]) {
      expenseByAccount[t.accountId] = { name: acc ? acc.name : 'Unknown Account', amount: 0, type: acc ? acc.type : 'bank' };
    }
    expenseByAccount[t.accountId].amount += t.amount;
  });

  return {
    monthlyExpenses: expenses.reduce((sum, t) => sum + t.amount, 0),
    monthlyIncomes: incomes.reduce((sum, t) => sum + t.amount, 0),
    monthlyTransfersToInv: monthTxs
      .filter((t) => t.type === 'bank_to_investment')
      .reduce((sum, t) => sum + t.amount, 0),
    expenseByCategory,
    incomeByCategory,
    expenseByAccount,
  };
}

/** Months that have transactions, oldest first, always including the current month ("2026-12"). */
export function monthsWithTransactions(transactions: Transaction[], now: Date = new Date()): string[] {
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const set = new Set<string>([current]);
  transactions.forEach((t) => {
    const m = /^(\d{4}-\d{2})/.exec(t.date || '');
    if (m && m[1] <= current) set.add(m[1]);
  });
  return Array.from(set).sort();
}
