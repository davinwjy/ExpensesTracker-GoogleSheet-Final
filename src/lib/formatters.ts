import { formatMoney, isForeignCurrency } from './currency';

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

export function formatCurrency(amount: number, currency: string = 'IDR'): string {
  if (currency === 'USD') {
    return formatUsd(amount);
  }
  if (isForeignCurrency(currency)) {
    return formatMoney(amount, currency);
  }
  return formatIdr(amount);
}

/**
 * Hide Balance: every number becomes the same six stars, so the length gives nothing away
 * ("Rp 1.250.000" -> "Rp ******", "$12" -> "$******"). Text is returned unchanged when not hidden.
 */
export function hideDigits(text: string, hidden: boolean): string {
  if (!hidden) return text;
  return String(text).replace(/\d[\d.,]*/g, '******');
}

export function formatMasked(
  amount: number,
  currency: string = 'IDR',
  _isPrivacy: boolean = false
): string {
  return formatCurrency(amount, currency);
}

/** Local calendar date (YYYY-MM-DD) of a stored timestamp such as createdAt; '' when it cannot be read. */
export function localDateOfTimestamp(timestamp?: string | number | null): string {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime()) ? String(timestamp).slice(0, 10) : getLocalDateString(d);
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
  'Gift',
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
  'Gift': '#b97fd0',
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
  { label: string; currency: string; badgeColor: string; iconBg: string }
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
  /** True when the record cannot be edited. */
  locked: boolean;
  /** True when a locked record may still be deleted (its balances are reversed on delete). */
  canDelete?: boolean;
  reason?: string;
  isBillPayment?: boolean;
  isAdminFee?: boolean;
}

/**
 * Bill payments and their admin fees are not editable: an edit could not keep the card balance right.
 * They can be deleted; deleteTransaction restores the bank and the card and removes the paired fee.
 * Ordinary records stay editable at any age, because edit and delete reverse balances correctly.
 */
export function isTransactionLocked(
  tx: { accountId?: string; toAccountId?: string; category?: string; date?: string; notes?: string },
  accounts: Array<{ id: string; type: string }> = []
): TransactionLockStatus {
  const billPayment: TransactionLockStatus = {
    locked: true,
    canDelete: true,
    reason: 'Bill payments cannot be edited. Delete it and pay again to correct it.',
    isBillPayment: true,
  };

  if (tx.toAccountId) {
    const dest = accounts.find((a) => a.id === tx.toAccountId);
    if (dest && (dest.type === 'credit_card' || dest.type === 'paylater')) return billPayment;
  }

  const category = tx.category || '';
  if (
    category.startsWith('Credit Card Payment') ||
    category.startsWith('PayLater Payment') ||
    category.startsWith('Credit Card Bill') ||
    category.startsWith('PayLater Bill')
  ) {
    return billPayment;
  }

  if (category === 'Admin / Settlement Fee') {
    return {
      locked: true,
      canDelete: true,
      reason: 'Admin fees cannot be edited. Deleting the bill payment removes it too.',
      isAdminFee: true,
    };
  }

  return { locked: false };
}

/**
 * Short row text for bill payments and their admin fees. The saved category and note
 * ("PayLater Payment (GoPayLater)" / "Paid PayLater bill for GoPayLater from Debit BCA")
 * repeat what the badge and account already say, so lists show "GoPayLater" instead.
 * Returns null for every other record. A note the user typed is kept.
 */
export function billRowText(
  tx: { category?: string; notes?: string; toAccountId?: string },
  accounts: Array<{ id: string; name: string }> = [],
  lockStatus: TransactionLockStatus
): { title: string; notes: string } | null {
  const note = (tx.notes || '').trim();
  if (lockStatus.isBillPayment) {
    const cardName =
      accounts.find((a) => a.id === tx.toAccountId)?.name ||
      (tx.category || '').match(/\(([^)]+)\)\s*$/)?.[1] ||
      tx.category ||
      'Bill payment';
    const autoNote = /^Paid (PayLater|credit card) bill for /i.test(note);
    return { title: cardName, notes: autoNote ? '' : note };
  }
  if (lockStatus.isAdminFee) {
    const cardName = note.match(/^Admin settlement fee for (.+) bill payment$/i)?.[1];
    return cardName ? { title: cardName, notes: '' } : { title: 'Admin fee', notes: note };
  }
  return null;
}

/**
 * Checks a card / PayLater bill payment. Returns an error message, or null when it can go ahead.
 * Paying more than the bill is refused: the card balance cannot go below zero, so the extra would be lost.
 */
export function billPaymentError(params: {
  card?: { name: string; balance: number } | null;
  source?: { name: string; balance: number } | null;
  amount: number;
  adminFee?: number;
}): string | null {
  const { card, source, amount } = params;
  const fee = Math.max(0, Number(params.adminFee) || 0);
  if (!card) return 'Please select a card or PayLater to pay.';
  if (!source) return 'Please select a funding source account (Bank or Cash).';
  if (!amount || amount <= 0) return 'Please enter a valid payment amount greater than 0.';
  const bill = Math.max(0, Number(card.balance) || 0);
  if (bill <= 0) return `${card.name} has no bill to pay.`;
  if (amount > bill) return `Payment is more than the ${card.name} bill. Pay at most ${formatIdr(bill)}.`;
  if (source.balance < amount + fee) {
    return `Insufficient balance in ${source.name} (Required: ${formatIdr(amount + fee)}, Available: ${formatIdr(source.balance)}).`;
  }
  return null;
}

/** Id of the admin fee saved with a bill payment: "tx_cc_123" -> "tx_fee_123". */
export function billFeeIdFor(billId: string): string {
  return billId.startsWith('tx_cc_') ? 'tx_fee_' + billId.slice('tx_cc_'.length) : billId + '_fee';
}

/**
 * The admin fee recorded together with a bill payment, if any.
 * Newer payments are linked by id; older ones by same source, date and save time (or card name).
 */
export function findBillPaymentFee<
  T extends { id: string; accountId?: string; category?: string; date?: string; createdAt?: string; notes?: string }
>(bill: T, transactions: T[], cardName?: string): T | undefined {
  const linkedId = billFeeIdFor(bill.id);
  const linked = transactions.find((t) => t.id === linkedId && t.category === 'Admin / Settlement Fee');
  if (linked) return linked;
  const candidates = transactions.filter(
    (t) =>
      t.id !== bill.id &&
      t.category === 'Admin / Settlement Fee' &&
      t.accountId === bill.accountId &&
      String(t.date || '').slice(0, 10) === String(bill.date || '').slice(0, 10)
  );
  return (
    candidates.find((t) => !!bill.createdAt && t.createdAt === bill.createdAt) ||
    (cardName ? candidates.find((t) => (t.notes || '').includes(`${cardName} bill payment`)) : undefined)
  );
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
    cat.startsWith('penyesuaian saldo') ||
    cat.startsWith('balance adjustment')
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



