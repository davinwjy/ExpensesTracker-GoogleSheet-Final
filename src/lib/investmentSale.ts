/**
 * Selling part (or all) of an investment.
 *
 * A sale is saved as a transfer with no source account: `toAccountId` is the bank that received
 * the money and `toInvestmentId` is the asset that was sold. That way every balance check that
 * already understands "money arriving through toAccountId" keeps working, and the sale counts
 * neither as income nor as spending.
 *
 * The Sheet has no columns for "how much of the asset was sold", so those two numbers travel in
 * the record's idempotency key, which is stored everywhere and is unique per sale anyway.
 */

const SALE_KEY_PREFIX = 'sale|';

export interface SaleDetails {
  investmentId: string;
  /** Amount sold, in the asset's own currency. */
  sold: number;
  /** Cost basis that left the asset with it, in the asset's own currency. */
  costRemoved: number;
}

export function buildSaleKey(details: SaleDetails, stamp: number): string {
  return `${SALE_KEY_PREFIX}${details.investmentId}|${details.sold}|${details.costRemoved}|${stamp}`;
}

/** True for a record created by selling an asset. */
export function isSaleTransaction(tx: { type?: string; toInvestmentId?: string; toAccountId?: string }): boolean {
  return tx.type === 'transfer' && !!tx.toInvestmentId && !!tx.toAccountId;
}

/** What a sale record took out of its asset, or null when the record does not say. */
export function parseSale(tx: {
  type?: string;
  toInvestmentId?: string;
  toAccountId?: string;
  idempotencyKey?: string;
}): SaleDetails | null {
  if (!isSaleTransaction(tx)) return null;
  const key = tx.idempotencyKey || '';
  if (!key.startsWith(SALE_KEY_PREFIX)) return null;
  const [investmentId, sold, costRemoved] = key.slice(SALE_KEY_PREFIX.length).split('|');
  const soldNum = Number(sold);
  const costNum = Number(costRemoved);
  if (!investmentId || !Number.isFinite(soldNum) || soldNum <= 0 || !Number.isFinite(costNum) || costNum < 0) {
    return null;
  }
  return { investmentId, sold: soldNum, costRemoved: costNum };
}

/**
 * Splits a sale of `amount` (asset currency) out of a holding: what is left, the cost basis
 * that goes with the sold part, and the result in IDR against that cost.
 */
export function planSale(params: {
  currentValue: number;
  amountInvested: number;
  amount: number;
  proceedsIdr: number;
  /** IDR rate the holding was bought at (1 for IDR assets). */
  costRate: number;
  decimals: number;
}): { sold: number; costRemoved: number; remainingValue: number; remainingCost: number; realizedIdr: number } {
  const round = (n: number) => Number(n.toFixed(params.decimals));
  const current = Math.max(0, Number(params.currentValue) || 0);
  const invested = Math.max(0, Number(params.amountInvested) || 0);
  const sold = Math.min(round(Math.max(0, params.amount)), current);
  const share = current > 0 ? sold / current : 0;
  // Selling everything removes the whole cost, so no rounding crumbs are left behind
  const costRemoved = share >= 1 ? invested : round(invested * share);
  const remainingValue = share >= 1 ? 0 : round(current - sold);
  const remainingCost = share >= 1 ? 0 : round(invested - costRemoved);
  const realizedIdr = Math.round((Number(params.proceedsIdr) || 0) - costRemoved * params.costRate);
  return { sold, costRemoved, remainingValue, remainingCost, realizedIdr };
}

// ---- Funding details ---------------------------------------------------------------------------
// A top-up of an asset in another currency records how much of that currency was bought and at
// what rate, in the same way a sale does, so the asset's history can show it after a reload.

const FUND_KEY_PREFIX = 'fund|';

export interface FundingDetails {
  /** Amount bought, in the asset's own currency. */
  amount: number;
  /** IDR paid per unit of that currency. */
  rate: number;
}

export function buildFundingKey(details: FundingDetails, stamp: number): string {
  return `${FUND_KEY_PREFIX}${details.amount}|${details.rate}|${stamp}`;
}

/** What a funding record bought, or null when the record does not say (older records, IDR assets). */
export function parseFunding(tx: {
  type?: string;
  idempotencyKey?: string;
  amountUsd?: number;
  exchangeRate?: number;
}): FundingDetails | null {
  if (tx.type !== 'bank_to_investment') return null;
  const key = tx.idempotencyKey || '';
  if (key.startsWith(FUND_KEY_PREFIX)) {
    const [amount, rate] = key.slice(FUND_KEY_PREFIX.length).split('|').map(Number);
    if (amount > 0 && rate > 0) return { amount, rate };
  }
  // Records made in this session still carry the numbers directly
  const amount = Number(tx.amountUsd);
  const rate = Number(tx.exchangeRate);
  return amount > 0 && rate > 0 ? { amount, rate } : null;
}
