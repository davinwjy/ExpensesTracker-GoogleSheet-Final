/**
 * Stops near-duplicate categories: a new name is compared with every expense AND income
 * category. Same name, a typo ("Groceris"), plural ("Gifts"), a shared main word
 * ("Food" vs "Food & Dining") or a known alias ("Kado" -> Gift) counts as similar.
 */
import { CATEGORY_KEYWORD_RULES, INCOME_KEYWORD_RULES } from './categoryKeywords';

export type CategoryKind = 'expense' | 'income';

export interface SimilarCategory {
  name: string;
  kind: CategoryKind;
}

const STOP_WORDS = new Set(['and', 'dan', 'the', 'of', 'other', 'others', 'lain', 'lainnya', 'expense', 'expenses', 'income', 'misc']);

/** Words too generic to make two names similar on their own ("Pet Care" is not "Personal Care"). */
const GENERIC_WORDS = new Set(['care', 'item', 'return', 'side', 'gig', 'fee', 'cost', 'biaya', 'uang', 'money']);

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9À-ɏ]+/g, ' ')
    .trim();
}

function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function tokens(name: string): string[] {
  return normalize(name)
    .split(' ')
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(stem);
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function typoAllowance(len: number): number {
  if (len >= 7) return 2;
  if (len >= 4) return 1;
  return 0;
}

export function findSimilarCategory(
  input: string,
  lists: { expense: string[]; income: string[] }
): SimilarCategory | null {
  const raw = normalize(input);
  if (!raw) return null;
  const newTokens = tokens(input);
  const newKey = newTokens.join(' ');

  const all: SimilarCategory[] = [
    ...lists.expense.map((name) => ({ name, kind: 'expense' as const })),
    ...lists.income.map((name) => ({ name, kind: 'income' as const })),
  ];

  // 1. Same name (ignoring case, punctuation, plural and filler words like "Other").
  for (const c of all) {
    const key = tokens(c.name).join(' ');
    if (normalize(c.name) === raw || key === newKey) return c;
  }

  // 2. Typo of an existing name.
  for (const c of all) {
    const key = tokens(c.name).join(' ');
    if (!newKey || !key) continue;
    if (editDistance(newKey, key) <= typoAllowance(Math.min(newKey.length, key.length))) return c;
  }

  // 3. Shares a main word ("Food" vs "Food & Dining", "Gift" vs "Gift & Grants").
  for (const c of all) {
    const main = (w: string) => w.length >= 3 && !GENERIC_WORDS.has(w);
    const existing = tokens(c.name).filter(main);
    if (newTokens.some((w) => main(w) && existing.includes(w))) return c;
  }

  // 4. A known alias of an existing category ("Kado" -> Gift, "Gaji" -> Salary / Wage).
  const aliasRules: Array<{ rules: typeof CATEGORY_KEYWORD_RULES; kind: CategoryKind }> = [
    { rules: CATEGORY_KEYWORD_RULES, kind: 'expense' },
    { rules: INCOME_KEYWORD_RULES, kind: 'income' },
  ];
  for (const { rules, kind } of aliasRules) {
    for (const rule of rules) {
      const canonical = rule.targets[0];
      const target = lists[kind].find((n) => n === canonical);
      if (!target) continue;
      const hit = rule.targets.some((alias) => tokens(alias).join(' ') === newKey);
      if (hit) return { name: target, kind };
    }
  }

  return null;
}

export function similarCategoryMessage(input: string, similar: SimilarCategory): string {
  const kind = similar.kind === 'expense' ? 'Expense' : 'Income';
  return similar.name.trim().toLowerCase() === input.trim().toLowerCase()
    ? `"${similar.name}" already exists in ${kind} categories.`
    : `"${input.trim()}" is too similar to "${similar.name}" (${kind}). Use that category instead.`;
}
