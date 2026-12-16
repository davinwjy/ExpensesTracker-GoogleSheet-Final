import { keysMatch, merchantKey } from './categoryMemory';

export interface DuplicateCandidate {
  type: string;
  amount: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  accountId?: string;
}

interface ExistingTransaction extends DuplicateCandidate {
  id: string;
}

/**
 * Finds an existing transaction that looks like the one about to be saved: same type, same amount,
 * same date, and the same merchant (from the note). When either side has no usable merchant name,
 * the same source account is required instead. Returns the newest match, or null.
 */
export function findLikelyDuplicate<T extends ExistingTransaction>(
  candidate: DuplicateCandidate,
  transactions: T[],
  excludeId?: string
): T | null {
  if (!candidate.amount || candidate.amount <= 0 || !candidate.date) return null;
  const candKey = merchantKey(candidate.notes);
  const date = candidate.date.trim().slice(0, 10);

  let match: T | null = null;
  for (const tx of transactions) {
    if (!tx || tx.id === excludeId) continue;
    if (tx.type !== candidate.type) continue;
    if (Math.round(Number(tx.amount)) !== Math.round(candidate.amount)) continue;
    if (String(tx.date || '').trim().slice(0, 10) !== date) continue;

    const txKey = merchantKey(tx.notes);
    const bothNamed = candKey.length >= 3 && txKey.length >= 3;
    const sameMerchant = bothNamed && keysMatch(candKey, txKey);
    const sameAccountUnnamed = !bothNamed && !!candidate.accountId && tx.accountId === candidate.accountId;
    if (sameMerchant || sameAccountUnnamed) {
      match = tx;
    }
  }
  return match;
}
