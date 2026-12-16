/**
 * Smart transaction search: free text plus amount filters.
 *
 *   "kopi"            text in category / notes
 *   "50000", "50rb"   amount equals 50.000 (or the text "50000" appears in a note)
 *   "> 100rb", ">=1jt", "<50k"   amount comparisons (space after the operator is optional)
 *   "100rb-250rb"     amount range (inclusive)
 *   "kopi >20k"       text and amount together
 *
 * Amount units: rb / ribu / k = thousand, jt / juta / m = million. "50.000" and "1,5jt" are understood.
 */

export interface AmountFilter {
  op: '=' | '>' | '>=' | '<' | '<=' | 'range';
  value: number;
  max?: number;
  /** Raw token, e.g. "50000", so a plain number can also match note text. */
  raw: string;
}

export interface ParsedSearch {
  text: string[];
  amounts: AmountFilter[];
}

const UNIT_MULTIPLIER: Record<string, number> = {
  '': 1,
  rb: 1_000,
  ribu: 1_000,
  k: 1_000,
  jt: 1_000_000,
  juta: 1_000_000,
  m: 1_000_000,
};

const AMOUNT_RE = /^(\d+(?:[.,]\d+)*)(rb|ribu|k|jt|juta|m)?$/i;

/** "50.000" -> 50000, "1,5jt" -> 1500000, "100rb" -> 100000; null when not an amount. */
export function parseAmount(token: string): number | null {
  const m = token.trim().toLowerCase().match(AMOUNT_RE);
  if (!m) return null;
  const unit = (m[2] || '').toLowerCase();
  let numStr = m[1];
  if (unit) {
    // With a unit, "," or "." is a decimal separator: 1,5jt / 1.5jt.
    numStr = numStr.replace(',', '.');
    if ((numStr.match(/\./g) || []).length > 1) return null;
  } else {
    // Without a unit, "." and "," are thousand separators: 50.000 / 1,250,000.
    if (/[.,]/.test(numStr) && !/^\d{1,3}([.,]\d{3})+$/.test(numStr)) return null;
    numStr = numStr.replace(/[.,]/g, '');
  }
  const n = Number(numStr) * UNIT_MULTIPLIER[unit];
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function parseSearchQuery(query: string): ParsedSearch {
  // Glue operators to the number that follows: "> 100rb" -> ">100rb".
  const normalized = query.trim().replace(/(>=|<=|>|<|=)\s+/g, '$1');
  const result: ParsedSearch = { text: [], amounts: [] };
  if (!normalized) return result;

  for (const token of normalized.split(/\s+/)) {
    const opMatch = token.match(/^(>=|<=|>|<|=)(.+)$/);
    if (opMatch) {
      const value = parseAmount(opMatch[2]);
      if (value !== null) {
        result.amounts.push({ op: opMatch[1] as AmountFilter['op'], value, raw: token });
        continue;
      }
    }
    const rangeMatch = token.match(/^([^-]+)-([^-]+)$/);
    if (rangeMatch) {
      const a = parseAmount(rangeMatch[1]);
      const b = parseAmount(rangeMatch[2]);
      if (a !== null && b !== null) {
        result.amounts.push({ op: 'range', value: Math.min(a, b), max: Math.max(a, b), raw: token });
        continue;
      }
    }
    const plain = parseAmount(token);
    if (plain !== null) {
      result.amounts.push({ op: '=', value: plain, raw: token });
      continue;
    }
    result.text.push(token.toLowerCase());
  }
  return result;
}

const amountPasses = (amount: number, f: AmountFilter): boolean => {
  switch (f.op) {
    case '>':
      return amount > f.value;
    case '>=':
      return amount >= f.value;
    case '<':
      return amount < f.value;
    case '<=':
      return amount <= f.value;
    case 'range':
      return amount >= f.value && amount <= (f.max ?? f.value);
    default:
      return Math.round(amount) === f.value;
  }
};

/** True when the transaction matches every text word and every amount filter. */
export function matchesSearch(
  tx: { category?: string; notes?: string; amount?: number },
  parsed: ParsedSearch
): boolean {
  const haystack = `${tx.category || ''} ${tx.notes || ''}`.toLowerCase();
  for (const word of parsed.text) {
    if (!haystack.includes(word)) return false;
  }
  const amount = Number(tx.amount) || 0;
  for (const f of parsed.amounts) {
    if (amountPasses(amount, f)) continue;
    // A bare number may also be a reference in the note (e.g. an invoice number).
    if (f.op === '=' && haystack.includes(f.raw.toLowerCase())) continue;
    return false;
  }
  return true;
}
