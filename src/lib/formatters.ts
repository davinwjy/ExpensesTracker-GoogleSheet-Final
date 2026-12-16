export function formatIdr(amount: number): string {
  const rounded = Math.round(amount || 0);
  return 'Rp ' + rounded.toLocaleString('id-ID');
}

export function formatUsd(amount: number): string {
  const val = amount || 0;
  return '$' + val.toLocaleString('en-US', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function formatCurrency(amount: number, currency: 'IDR' | 'USD' = 'IDR'): string {
  if (currency === 'USD') {
    return formatUsd(amount);
  }
  return formatIdr(amount);
}

export function getPrivacyClass(isPrivacyMode: boolean, extraClass: string = ''): string {
  return `${extraClass} ${isPrivacyMode ? 'privacy-blur' : ''}`.trim();
}

export function formatMasked(
  amount: number,
  currency: 'IDR' | 'USD' = 'IDR',
  _isPrivacy: boolean = false
): string {
  return formatCurrency(amount, currency);
}

export function getLocalDateString(dateInput?: Date): string {
  const d = dateInput || new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);

      const todayStr = getLocalDateString();
      if (dateStr === todayStr) {
        return 'Today';
      }

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = getLocalDateString(yesterday);
      if (dateStr === yesterdayStr) {
        return 'Yesterday';
      }

      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

export function sortTransactionsNewestFirst<T extends { date?: string; createdAt?: string; id?: string }>(txs: T[]): T[] {
  return [...txs].sort((a, b) => {
    const dateA = a.date || '';
    const dateB = b.date || '';
    if (dateA !== dateB) {
      return dateB.localeCompare(dateA);
    }
    const createdA = a.createdAt || a.id || '';
    const createdB = b.createdAt || b.id || '';
    return createdB.localeCompare(createdA);
  });
}

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Transportation',
  'Groceries',
  'Bills & Utilities',
  'Shopping',
  'Entertainment',
  'Health & Fitness',
  'Education',
  'Housing & Rent',
  'Personal Care',
  'Family & Kids',
  'Debt & Loans',
  'Other Expense',
] as const;

export const INCOME_CATEGORIES = [
  'Salary / Wage',
  'Bonus & Allowance',
  'Freelance & Side Gig',
  'Selling Items',
  'Reimbursement',
  'Debt Repayment',
  'Investment Return / Dividends',
  'Business Profit',
  'Rental & Passive Income',
  'Gift & Grants',
  'Cashback & Refunds',
  'Other Income',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  // Expense Categories
  'Food & Dining': '#c27c3e',
  'Transportation': '#4f7cac',
  'Groceries': '#5e8c61',
  'Bills & Utilities': '#c9a227',
  'Shopping': '#b5607a',
  'Entertainment': '#7d6ba8',
  'Health & Fitness': '#3e9099',
  'Education': '#3d6a9e',
  'Housing & Rent': '#7c8590',
  'Personal Care': '#9c6b5a',
  'Family & Kids': '#8fa14a',
  'Debt & Loans': '#a8453c',
  'Other Expense': '#9a9f94',
  'Other': '#9a9f94',

  // Income Categories
  'Salary / Wage': '#3e7a5a',
  'Salary / Gaji': '#3e7a5a',
  'Bonus & Allowance': '#2f6b4f',
  'Freelance & Side Gig': '#3e9099',
  'Selling Items': '#c9a227',
  'Selling Items / Jual Barang': '#c9a227',
  'Reimbursement': '#4f7cac',
  'Debt Repayment': '#3d6a9e',
  'Investment Return / Dividends': '#5b8db8',
  'Investment Return / Dividen': '#5b8db8',
  'Business Profit': '#6e8f3e',
  'Rental & Passive Income': '#7d6ba8',
  'Gift & Grants': '#b5607a',
  'Cashback & Refunds': '#8fa14a',
  'Other Income': '#6fa08a',
};

export const INVESTMENT_CATEGORY_DETAILS: Record<
  string,
  { label: string; currency: 'IDR' | 'USD'; badgeColor: string; iconBg: string }
> = {
  'USD': {
    label: 'USD Holdings',
    currency: 'USD',
    badgeColor: 'bg-income/10 text-income border-rule',
    iconBg: 'bg-income/15 text-income',
  },
  'Bitcoin': {
    label: 'Bitcoin (Crypto)',
    currency: 'IDR',
    badgeColor: 'bg-warn/10 text-warn border-rule',
    iconBg: 'bg-warn/15 text-warn',
  },
  'Saham': {
    label: 'Indonesian Stocks',
    currency: 'IDR',
    badgeColor: 'bg-accent/10 text-accent border-rule',
    iconBg: 'bg-accent/15 text-accent',
  },
  'RDPU': {
    label: 'Money Market Fund (RDPU)',
    currency: 'IDR',
    badgeColor: 'bg-ink/5 text-ink-soft border-rule',
    iconBg: 'bg-ink/10 text-ink-soft',
  },
  'ETF USA': {
    label: 'US ETF (S&P 500 / Tech)',
    currency: 'USD',
    badgeColor: 'bg-ink/5 text-ink-soft border-rule',
    iconBg: 'bg-ink/10 text-ink-soft',
  },
};

export interface TransactionLockStatus {
  locked: boolean;
  reason?: string;
  isBillPayment?: boolean;
  isAdminFee?: boolean;
  isOlderThan7Days?: boolean;
}

export function isTransactionLocked(
  tx: { accountId?: string; toAccountId?: string; category?: string; date?: string; notes?: string },
  accounts: Array<{ id: string; type: string }> = []
): TransactionLockStatus {
  // 1. Bill Payment to Credit Card or PayLater
  if (tx.toAccountId) {
    const dest = accounts.find((a) => a.id === tx.toAccountId);
    if (dest && (dest.type === 'credit_card' || dest.type === 'paylater')) {
      return {
        locked: true,
        reason: 'Bill payment records are locked to protect credit limit accuracy',
        isBillPayment: true,
      };
    }
  }

  const category = tx.category || '';
  if (
    category.startsWith('Credit Card Payment') ||
    category.startsWith('PayLater Payment') ||
    category.startsWith('Credit Card Bill') ||
    category.startsWith('PayLater Bill')
  ) {
    return {
      locked: true,
      reason: 'Bill payment records are locked to protect credit limit accuracy',
      isBillPayment: true,
    };
  }

  // 2. Admin Settlement Fee
  if (category === 'Admin / Settlement Fee') {
    return {
      locked: true,
      reason: 'Admin settlement fees are locked',
      isAdminFee: true,
    };
  }

  // 3. Time-based lock (> 7 days old)
  if (tx.date) {
    const txDateStr = tx.date.slice(0, 10);
    const txDate = new Date(txDateStr + 'T00:00:00');
    if (!isNaN(txDate.getTime())) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diffMs = today.getTime() - txDate.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      if (diffDays > 7) {
        return {
          locked: true,
          reason: `Locked (> 7 days old, archived on day ${diffDays})`,
          isOlderThan7Days: true,
        };
      }
    }
  }

  return { locked: false };
}

export function formatSameAccountTransferError(accountName?: string): string {
  const trimmedName = accountName?.trim();
  if (trimmedName) {
    return `Cannot transfer to the same account ("${trimmedName}"). Please choose a different destination account.`;
  }
  return 'Source and destination accounts cannot be the same. Please choose a different destination account.';
}

export function findCanonicalMasterCategory(
  category: string | undefined | null,
  masterCategories: readonly string[]
): string | null {
  const normalized = (category || '').trim().toLowerCase();
  if (!normalized) return null;
  const match = masterCategories.find((c) => c.trim().toLowerCase() === normalized);
  return match || null;
}

export function isMasterCategory(
  category: string | undefined | null,
  masterCategories: readonly string[]
): boolean {
  return findCanonicalMasterCategory(category, masterCategories) !== null;
}

/**
 * True for money that was actually spent, counted when the purchase happens:
 * bank/cash expenses and credit card / PayLater purchases (cc_debt), each under
 * its own category. Paying a card bill only settles debt already counted, so it
 * is left out, as are transfers, investment funding and balance adjustments.
 */
export function isSpendingTransaction(tx: {
  type?: string;
  category?: string;
  toAccountId?: string;
  toInvestmentId?: string;
}): boolean {
  if (tx.type !== 'expense' && tx.type !== 'cc_debt') return false;
  // Card bill payments and transfers point at another account or investment
  if (tx.toAccountId || tx.toInvestmentId) return false;
  const cat = (tx.category || '').trim().toLowerCase();
  if (
    cat.startsWith('transfer') ||
    cat.startsWith('credit card payment') ||
    cat.startsWith('credit card bill') ||
    cat.startsWith('tagihan kartu kredit') ||
    cat.startsWith('paylater payment') ||
    cat.startsWith('paylater bill') ||
    cat.startsWith('funded ') ||
    cat.startsWith('investment:') ||
    cat.startsWith('penyesuaian saldo')
  ) {
    return false;
  }
  return true;
}

/** Inverse of isSpendingTransaction, kept for existing callers (accounts no longer matter). */
export function isExcludedSystemExpenseTransaction(
  tx: {
    type?: string;
    category?: string;
    accountId?: string;
    toAccountId?: string;
    toInvestmentId?: string;
  },
  _accounts: Array<{ id: string; type: string }> = []
): boolean {
  return !isSpendingTransaction(tx);
}



