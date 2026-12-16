/**
 * "Kategori belajar sendiri": suggests a category for a merchant from the user's own history.
 * No extra storage — it reads past transactions, so a category the user corrected once
 * (e.g. "Indomaret" -> Groceries) is reused the next time that merchant appears.
 */

interface CategorizedTransaction {
  type?: string;
  category?: string;
  notes?: string;
  date?: string;
  createdAt?: string | number;
}

const MIN_KEY_LENGTH = 3;
/** Only the latest matches count, so a recent correction wins over old habits. */
const RECENT_MATCHES = 5;

/**
 * Merchant key from a note: the part before " - ", " (", " | " or " · ", lowercased,
 * with digits and punctuation removed. "Indomaret Point - susu, roti" -> "indomaret point".
 */
export function merchantKey(notes: string | undefined | null): string {
  if (!notes) return '';
  const head = String(notes).split(/\s+[-–—|·]\s+|\s*\(/)[0] || '';
  return head
    .toLowerCase()
    .replace(/[^a-zÀ-ɏ\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function keysMatch(a: string, b: string): boolean {
  if (a === b) return true;
  // "indomaret" vs "indomaret point": same merchant when one is a word-prefix of the other.
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 5 && long.startsWith(short + ' ');
}

function sortKey(tx: CategorizedTransaction): string {
  const created =
    typeof tx.createdAt === 'number' ? new Date(tx.createdAt).toISOString() : String(tx.createdAt || '');
  return `${tx.date || ''}|${created}`;
}

/**
 * Returns the category most used for this merchant in the user's latest matching
 * transactions of the same type, or null when there is no history (or it is not allowed).
 * Ties go to the most recent transaction.
 */
export function learnedCategoryFor(
  notes: string | undefined | null,
  transactions: CategorizedTransaction[],
  allowedCategories: string[],
  type: 'expense' | 'income' = 'expense'
): string | null {
  const key = merchantKey(notes);
  if (key.length < MIN_KEY_LENGTH || !transactions?.length) return null;

  const allowed = new Set(allowedCategories);
  const matches = transactions
    .filter(
      (tx) =>
        (tx.type || 'expense') === type &&
        tx.category &&
        allowed.has(tx.category) &&
        keysMatch(key, merchantKey(tx.notes))
    )
    .sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1))
    .slice(0, RECENT_MATCHES);

  if (matches.length === 0) return null;

  const counts = new Map<string, number>();
  for (const tx of matches) counts.set(tx.category!, (counts.get(tx.category!) || 0) + 1);
  let best = matches[0].category!;
  for (const tx of matches) {
    if ((counts.get(tx.category!) || 0) > (counts.get(best) || 0)) best = tx.category!;
  }
  return best;
}
