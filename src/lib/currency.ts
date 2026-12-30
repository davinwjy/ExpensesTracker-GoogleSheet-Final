/**
 * Currencies an asset can be held in. IDR is the home currency: every total is shown in IDR,
 * and any other currency is converted with its own IDR rate.
 */

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  /** Decimal places normally shown for this currency. */
  decimals: number;
  /** Rough USD value of one unit, used only until a live rate has been fetched. */
  approxUsd: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', decimals: 0, approxUsd: 0 },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, approxUsd: 1 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2, approxUsd: 0.75 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, approxUsd: 1.08 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2, approxUsd: 1.27 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0, approxUsd: 0.0066 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2, approxUsd: 0.65 },
  { code: 'CNY', symbol: 'CN¥', name: 'Chinese Yuan', decimals: 2, approxUsd: 0.14 },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', decimals: 2, approxUsd: 0.128 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2, approxUsd: 0.22 },
  { code: 'THB', symbol: '฿', name: 'Thai Baht', decimals: 2, approxUsd: 0.029 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0, approxUsd: 0.00072 },
  { code: 'TWD', symbol: 'NT$', name: 'Taiwan Dollar', decimals: 2, approxUsd: 0.031 },
  { code: 'SAR', symbol: 'SR', name: 'Saudi Riyal', decimals: 2, approxUsd: 0.2667 },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham', decimals: 2, approxUsd: 0.2723 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2, approxUsd: 0.73 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', decimals: 2, approxUsd: 1.13 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', decimals: 2, approxUsd: 0.6 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2, approxUsd: 0.012 },
];

const BY_CODE: Record<string, CurrencyInfo> = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));

/** Upper-cased known currency code; anything unknown or empty falls back to IDR. */
export function normalizeCurrency(code?: string | null): string {
  const up = String(code || '').trim().toUpperCase();
  return BY_CODE[up] ? up : 'IDR';
}

export function currencyInfo(code?: string | null): CurrencyInfo {
  return BY_CODE[normalizeCurrency(code)];
}

export function currencySymbol(code?: string | null): string {
  return currencyInfo(code).symbol;
}

/** True for every currency except IDR. */
export function isForeignCurrency(code?: string | null): boolean {
  return normalizeCurrency(code) !== 'IDR';
}

/** "S$1,250.50", "¥12,000", "$100". IDR is formatted as "Rp 1.250.000". */
export function formatMoney(amount: number, code?: string | null): string {
  const info = currencyInfo(code);
  const val = Number(amount) || 0;
  if (info.code === 'IDR') return 'Rp ' + Math.round(val).toLocaleString('id-ID');
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const text = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : Math.min(2, info.decimals),
    maximumFractionDigits: info.decimals,
  });
  // Symbols made of letters read better with a space: "RM 100", "CHF 100"
  const gap = /^[A-Za-z]+$/.test(info.symbol) ? ' ' : '';
  return `${sign}${info.symbol}${gap}${text}`;
}

// ---- Live rates ------------------------------------------------------------------------------
// Kept as "USD value of one unit" so every currency follows the single USD/IDR rate the app uses
// (including a rate the user typed by hand): IDR per unit = usdIdrRate x USD per unit.

const STORAGE_KEY_RATIOS = 'wealthtrack_fx_usd_ratios';
let usdRatios: Record<string, number> | null = null;

function loadRatios(): Record<string, number> {
  if (usdRatios) return usdRatios;
  usdRatios = {};
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_RATIOS) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      for (const [code, value] of Object.entries(parsed)) {
        const n = Number(value);
        if (BY_CODE[code] && Number.isFinite(n) && n > 0) usdRatios[code] = n;
      }
    }
  } catch {
    // Unreadable cache: the approximate values are used until the next fetch.
  }
  return usdRatios;
}

/** Stores live rates from a "units per 1 USD" table, such as { SGD: 1.34, EUR: 0.92 }. */
export function saveRatesPerUsd(perUsd: Record<string, unknown>): void {
  const next: Record<string, number> = {};
  for (const c of CURRENCIES) {
    if (c.code === 'IDR' || c.code === 'USD') continue;
    const n = Number(perUsd?.[c.code]);
    if (Number.isFinite(n) && n > 0) next[c.code] = 1 / n;
  }
  if (Object.keys(next).length === 0) return;
  usdRatios = { ...loadRatios(), ...next };
  try {
    localStorage.setItem(STORAGE_KEY_RATIOS, JSON.stringify(usdRatios));
  } catch {
    // Storage full or unavailable: the rates still apply for this session.
  }
}

/** True when the rate for this currency comes from a live feed rather than the built-in estimate. */
export function hasLiveRate(code?: string | null): boolean {
  const c = normalizeCurrency(code);
  return c === 'IDR' || c === 'USD' || !!loadRatios()[c];
}

/** IDR value of one unit of the currency at the current market rate. IDR itself is 1. */
export function getIdrRate(code: string | null | undefined, usdIdrRate: number): number {
  const c = normalizeCurrency(code);
  if (c === 'IDR') return 1;
  const usd = Number(usdIdrRate) > 0 ? Number(usdIdrRate) : 15850;
  if (c === 'USD') return usd;
  const ratio = loadRatios()[c] || BY_CODE[c].approxUsd;
  const rate = usd * ratio;
  return rate >= 100 ? Math.round(rate) : Number(rate.toFixed(2));
}

/**
 * Rate a holding is worth today in IDR: always the current market rate of its currency,
 * so a move in the exchange rate shows up in the value. 1 for IDR holdings.
 */
export function marketIdrRate(inv: { currency?: string | null }, usdIdrRate: number): number {
  return isForeignCurrency(inv.currency) ? getIdrRate(inv.currency, usdIdrRate) : 1;
}

/**
 * Rate a holding was bought at, for its cost basis in IDR: the broker rate saved on it
 * (averaged over its top-ups) when there is one, otherwise the market rate. 1 for IDR holdings.
 */
export function holdingIdrRate(
  inv: { currency?: string | null; customExchangeRate?: number | null },
  usdIdrRate: number
): number {
  if (!isForeignCurrency(inv.currency)) return 1;
  const custom = Number(inv.customExchangeRate);
  return custom > 0 ? custom : getIdrRate(inv.currency, usdIdrRate);
}

/**
 * Currencies whose IDR rate matters for this portfolio: USD (the app's reference rate) first,
 * then every other non-IDR currency a holding is kept in, in the order of the currency list.
 */
export function portfolioCurrencies(investments: Array<{ currency?: string | null }>): string[] {
  const used = new Set(investments.map((inv) => normalizeCurrency(inv.currency)));
  return CURRENCIES.map((c) => c.code).filter((code) => code === 'USD' || (code !== 'IDR' && used.has(code)));
}
