import { getLocalDateString, isSpendingTransaction } from './formatters';

/** Net worth at the end of one day. One entry per calendar day; a later save on the same day replaces it. */
export interface NetWorthPoint {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  netWorth: number;
  cash: number;
  investments: number;
  /** True for a point worked out from transactions instead of being recorded on that day. */
  estimated?: boolean;
}

/** Two years of days is plenty for the chart and keeps the saved list small. */
const MAX_POINTS = 730;

const storageKey = (userId: string) => `wealthtrack_networth_history_${userId || 'default'}`;

function clean(list: unknown): NetWorthPoint[] {
  if (!Array.isArray(list)) return [];
  const byDate = new Map<string, NetWorthPoint>();
  for (const raw of list) {
    const date = String((raw as any)?.date || '');
    const netWorth = Number((raw as any)?.netWorth);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(netWorth)) continue;
    byDate.set(date, {
      date,
      netWorth: Math.round(netWorth),
      cash: Math.round(Number((raw as any)?.cash) || 0),
      investments: Math.round(Number((raw as any)?.investments) || 0),
    });
  }
  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_POINTS);
}

export function loadNetWorthHistory(userId: string): NetWorthPoint[] {
  try {
    return clean(JSON.parse(localStorage.getItem(storageKey(userId)) || '[]'));
  } catch {
    return [];
  }
}

export function saveNetWorthHistory(userId: string, list: NetWorthPoint[]): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(clean(list)));
  } catch {
    // Storage full or unavailable: the history still applies for this session.
  }
}

/** Both lists joined, one entry per day. Where both have a day, `preferred` wins. */
export function mergeNetWorthHistory(other: NetWorthPoint[], preferred: NetWorthPoint[]): NetWorthPoint[] {
  return clean([...other, ...preferred]);
}

/** The list with today's entry added or replaced. Returns the same list when nothing changed. */
export function recordToday(
  list: NetWorthPoint[],
  totals: { netWorth: number; cash: number; investments: number },
  today: string = getLocalDateString()
): NetWorthPoint[] {
  const point: NetWorthPoint = {
    date: today,
    netWorth: Math.round(totals.netWorth),
    cash: Math.round(totals.cash),
    investments: Math.round(totals.investments),
  };
  const last = list[list.length - 1];
  if (last && last.date === today && last.netWorth === point.netWorth && last.cash === point.cash && last.investments === point.investments) {
    return list;
  }
  return clean([...list.filter((p) => p.date !== today), point]);
}

const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return getLocalDateString(new Date(y, m - 1, d + days));
};

/**
 * Points for the chart over the last `days` days. Recorded days are used as they are. Days before
 * the first recorded one are estimated by walking back through the transactions: income and
 * spending are undone day by day, while investment prices and exchange rates are assumed
 * unchanged (they were not recorded), so those points are marked `estimated`.
 */
export function netWorthSeries(
  history: NetWorthPoint[],
  transactions: Array<{ type?: string; amount?: number; date?: string; category?: string; accountId?: string; toAccountId?: string; toInvestmentId?: string }>,
  liabilityAccountIds: Set<string>,
  days: number,
  today: string = getLocalDateString()
): NetWorthPoint[] {
  const start = addDays(today, -(days - 1));
  const recorded = history.filter((p) => p.date >= start && p.date <= today);
  const anchor = recorded[0];
  if (!anchor) return [];

  // Net cash effect of each day: income adds to net worth, spending takes from it
  const flowByDay = new Map<string, number>();
  for (const tx of transactions) {
    const date = String(tx.date || '').slice(0, 10);
    if (!date || date < start || date > anchor.date) continue;
    const amount = Math.abs(Number(tx.amount) || 0);
    let effect = 0;
    if (tx.type === 'income' && !liabilityAccountIds.has(String(tx.accountId || ''))) effect = amount;
    else if (isSpendingTransaction(tx)) effect = -amount;
    if (effect !== 0) flowByDay.set(date, (flowByDay.get(date) || 0) + effect);
  }

  const estimated: NetWorthPoint[] = [];
  let value = anchor.netWorth;
  let cash = anchor.cash;
  // The anchor is the value at the end of its day; undo that day's flow to reach the day before
  for (let date = anchor.date; date > start; ) {
    const flow = flowByDay.get(date) || 0;
    value -= flow;
    cash -= flow;
    date = addDays(date, -1);
    estimated.push({ date, netWorth: Math.round(value), cash: Math.round(cash), investments: anchor.investments, estimated: true });
  }
  return [...estimated.reverse(), ...recorded];
}
