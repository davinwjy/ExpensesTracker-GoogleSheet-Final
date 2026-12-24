/**
 * Balance reconciliation: compare the balance the app has with the real one (m-banking,
 * wallet, card app) and point at transactions that probably explain the difference.
 */

import { parseAmount } from './searchQuery';

export const ADJUSTMENT_CATEGORY = 'Balance Adjustment';
/** Name used before the switch to English. Old adjustments are shown under the English name. */
export const LEGACY_ADJUSTMENT_CATEGORY = 'Penyesuaian Saldo';

/** Category as it should be shown: the old Indonesian adjustment name becomes the English one. */
export function normalizeCategoryName(category: string): string {
  return category.trim().toLowerCase() === LEGACY_ADJUSTMENT_CATEGORY.toLowerCase() ? ADJUSTMENT_CATEGORY : category;
}

export interface ReconcileAccount {
  id: string;
  type: string;
  balance: number;
}

export interface ReconcileTransaction {
  id: string;
  type: string;
  amount: number;
  accountId: string;
  toAccountId?: string;
  category?: string;
  date: string;
  notes?: string;
  createdAt?: string;
}

export type SuspectReason = 'double' | 'exact' | 'typo';

export interface Suspect<T extends ReconcileTransaction = ReconcileTransaction> {
  tx: T;
  reason: SuspectReason;
  /** What the app balance becomes if this suspicion is right and gets fixed. */
  fixedBalance: number;
}

export const isLiabilityAccount = (type: string) => type === 'credit_card' || type === 'paylater';

/** Real balance typed by the user: "2.450.000", "2450000", "2,45jt", "0". */
export function parseRealBalance(input: string): number | null {
  const raw = input.replace(/^rp\.?\s*/i, '').replace(/\s+/g, '').trim();
  if (!raw) return null;
  if (/^0+([.,]0+)?$/.test(raw)) return 0;
  const negative = raw.startsWith('-');
  const value = parseAmount(negative ? raw.slice(1) : raw);
  if (value === null) return null;
  return negative ? -value : value;
}

/**
 * How a transaction moved this account's balance in the app. For cards / PayLater the balance
 * is the outstanding bill, so spending raises it and payments lower it.
 */
export function balanceEffect(tx: ReconcileTransaction, account: ReconcileAccount): number {
  const amount = Math.abs(Number(tx.amount) || 0);
  const liability = isLiabilityAccount(account.type);
  if (tx.toAccountId === account.id) {
    return liability ? -amount : amount; // money in / bill paid
  }
  if (tx.accountId !== account.id) return 0;
  switch (tx.type) {
    case 'income':
      return liability ? -amount : amount;
    case 'cc_debt':
      return liability ? amount : -amount;
    default:
      // expense, transfer out, bank_to_investment
      return liability ? amount : -amount;
  }
}

const sameDay = (a: string, b: string) => String(a).slice(0, 10) === String(b).slice(0, 10);

/**
 * Transactions that would explain the difference (realBalance - appBalance) if they were
 * removed (recorded twice / by mistake) or if their amount was mistyped by a factor of 10/100.
 */
export function findSuspects<T extends ReconcileTransaction>(
  account: ReconcileAccount,
  realBalance: number,
  transactions: T[],
  limit = 5
): Suspect<T>[] {
  const diff = Math.round(realBalance - account.balance);
  if (diff === 0) return [];

  const related = transactions.filter((tx) => balanceEffect(tx, account) !== 0);
  const out: Suspect<T>[] = [];
  const seen = new Set<string>();
  const push = (tx: T, reason: SuspectReason, fixedBalance: number) => {
    if (seen.has(tx.id)) return;
    seen.add(tx.id);
    out.push({ tx, reason, fixedBalance });
  };

  // Newest first so the most recent (most likely forgotten-about) entries surface first.
  const byNewest = [...related].sort((a, b) =>
    `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`)
  );

  for (const tx of byNewest) {
    const effect = balanceEffect(tx, account);
    // Removing this entry closes the gap exactly.
    if (Math.round(-effect) === diff) {
      const twin = related.find(
        (o) =>
          o.id !== tx.id &&
          o.type === tx.type &&
          Math.round(o.amount) === Math.round(tx.amount) &&
          sameDay(o.date, tx.date) &&
          balanceEffect(o, account) === effect
      );
      push(tx, twin ? 'double' : 'exact', account.balance - effect);
    }
  }

  for (const tx of byNewest) {
    const effect = balanceEffect(tx, account);
    // Correct amount would be effect + diff (same direction): flag 10x / 100x slips.
    const corrected = effect + diff;
    if (corrected === 0 || Math.sign(corrected) !== Math.sign(effect)) continue;
    const ratio = Math.abs(corrected) / Math.abs(effect);
    const isSlip = [10, 100, 0.1, 0.01].some((r) => Math.abs(ratio - r) < 1e-9);
    if (isSlip) push(tx, 'typo', account.balance - effect + corrected);
  }

  return out.slice(0, limit);
}

/** Entries on this account since a date (inclusive), newest first. */
export function transactionsSince<T extends ReconcileTransaction>(
  account: ReconcileAccount,
  transactions: T[],
  sinceDate: string,
  limit = 30
): T[] {
  return transactions
    .filter((tx) => balanceEffect(tx, account) !== 0 && String(tx.date).slice(0, 10) >= sinceDate)
    .sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`))
    .slice(0, limit);
}

/** The adjustment entry that makes the app balance equal the real one. */
export function adjustmentFor(account: ReconcileAccount, realBalance: number) {
  const diff = Math.round(realBalance - account.balance);
  if (diff === 0) return null;
  const liability = isLiabilityAccount(account.type);
  // Liquid: real higher -> income. Card: real bill higher -> expense (adds debt).
  const type: 'income' | 'expense' = liability ? (diff > 0 ? 'expense' : 'income') : diff > 0 ? 'income' : 'expense';
  return { type, amount: Math.abs(diff) };
}

// --- last reconciliation, stored per device ---------------------------------------------------

const STORE_KEY = 'wt_reconcile_v1';

export interface ReconcileRecord {
  date: string; // YYYY-MM-DD
  at: string; // ISO time
}

export function getReconcileRecords(): Record<string, ReconcileRecord> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveReconcileRecord(accountId: string, date: string) {
  try {
    const all = getReconcileRecords();
    all[accountId] = { date, at: new Date().toISOString() };
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    // storage full / unavailable: not critical
  }
}
