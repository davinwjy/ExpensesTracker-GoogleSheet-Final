/**
 * Which categories transactions actually use, so a category stays in the lists
 * even if its saved custom entry was lost (e.g. after reinstalling the app).
 */

export type CategoryKind = 'expense' | 'income';

interface TxLike {
  type?: string;
  category?: string;
}

export interface CategoryUse {
  name: string;
  kind: CategoryKind;
  count: number;
}

function kindOf(type?: string): CategoryKind | null {
  if (type === 'income') return 'income';
  if (type === 'expense' || type === 'cc_debt' || !type) return 'expense';
  return null; // transfers and investment funding have generated categories
}

/** Bill payments and admin fees use generated categories that don't belong in the pickers. */
function isGeneratedCategory(name: string): boolean {
  return (
    /^(PayLater Payment|Credit Card Payment) \(/.test(name) ||
    name === 'Admin / Settlement Fee' ||
    /^(balance adjustment|penyesuaian saldo)$/i.test(name.trim())
  );
}

/** Keeps the first spelling of each name ("Gift" then "gift" -> "Gift"). */
export function listWithoutCaseDuplicates(names: string[]): string[] {
  const seen = new Set<string>();
  return names.filter((n) => {
    const key = n.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Categories that have transactions, per kind, with how many. */
export function categoryUsage(transactions: TxLike[]): CategoryUse[] {
  const map = new Map<string, CategoryUse>();
  for (const tx of transactions) {
    const kind = kindOf(tx.type);
    const name = (tx.category || '').trim();
    if (!kind || !name || isGeneratedCategory(name)) continue;
    const key = `${kind}|${name}`;
    const hit = map.get(key);
    if (hit) hit.count++;
    else map.set(key, { name, kind, count: 1 });
  }
  return Array.from(map.values());
}
