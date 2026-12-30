import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Calendar, Wallet, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { currencyInfo, currencySymbol, formatMoney, holdingIdrRate, isForeignCurrency, marketIdrRate } from '../lib/currency';
import { formatIdr, getLocalDateString, hideDigits } from '../lib/formatters';
import { planSale } from '../lib/investmentSale';
import { useBackClose } from '../lib/backStack';
import { symbolPad } from '../lib/ui';
import { SheetGrabber } from './SheetGrabber';
import type { Investment } from '../types';

interface SellAssetPopupProps {
  asset: Investment;
  onClose: () => void;
}

/**
 * Sells part or all of an asset into a bank or cash account. The money received is typed in
 * IDR (pre-filled from today's rate), and the result against the cost basis is shown before saving.
 */
export const SellAssetPopup: React.FC<SellAssetPopupProps> = ({ asset, onClose }) => {
  const { accounts, usdIdrRate, isPrivacyMode, sellInvestment, showNotification } = useFinance();
  const bankCashAccounts = accounts.filter((a) => a.type === 'bank' || a.type === 'cash');

  const foreign = isForeignCurrency(asset.currency);
  const symbol = currencySymbol(asset.currency);
  const decimals = foreign ? currencyInfo(asset.currency).decimals : 0;
  const held = Number(asset.currentValue) || 0;
  const rate = marketIdrRate(asset, usdIdrRate);

  const [amount, setAmount] = useState('');
  const [proceeds, setProceeds] = useState('');
  const [toAccountId, setToAccountId] = useState(bankCashAccounts[0]?.id || '');
  const [date, setDate] = useState(getLocalDateString());
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const close = () => {
    if (!isSaving) onClose();
  };
  useBackClose(true, close);

  // Typing the amount pre-fills the money received at today's rate; it stays editable
  const changeAmount = (value: string) => {
    setAmount(value);
    const n = Number(value);
    setProceeds(n > 0 ? String(Math.round(n * rate)) : '');
  };

  const amountNum = Number(amount) || 0;
  const proceedsNum = Number(proceeds) || 0;
  const overHeld = amountNum > held + 1e-9;
  const plan = planSale({
    currentValue: held,
    amountInvested: asset.amountInvested,
    amount: amountNum,
    proceedsIdr: proceedsNum,
    costRate: holdingIdrRate(asset, usdIdrRate),
    decimals,
  });
  const canSave = amountNum > 0 && !overHeld && proceedsNum > 0 && !!toAccountId && !isSaving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setError('');
    setIsSaving(true);
    try {
      const { realizedIdr } = await sellInvestment({
        investmentId: asset.id,
        amount: amountNum,
        proceedsIdr: proceedsNum,
        toAccountId,
        date,
      });
      const account = accounts.find((a) => a.id === toAccountId);
      showNotification({
        type: 'success',
        title: 'Asset Sold',
        message: `${realizedIdr >= 0 ? 'Gain' : 'Loss'} ${formatIdr(Math.abs(realizedIdr))} against cost`,
        amount: proceedsNum,
        accountName: account?.name || asset.name,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not record the sale');
      setIsSaving(false);
    }
  };

  const inputClass =
    'w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pr-3 text-sm font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sell-asset-title"
      data-exit
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div onClick={close} className="fixed inset-0 bg-black/60 animate-in fade-in" />

      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] z-10 overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95">
        <SheetGrabber />

        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 id="sell-asset-title" className="font-serif text-xl font-bold text-ink truncate">
              Sell {asset.name}
            </h3>
            <p className="text-xs text-ink-soft truncate tabular-nums">
              Holding {hideDigits(formatMoney(held, asset.currency), isPrivacyMode)}
              {foreign && <> · 1 {asset.currency} ≈ {formatIdr(rate)}</>}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={isSaving}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full hover:bg-ink/[0.06] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-3 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {error && (
            <div role="alert" className="flex items-start gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sell-amount" className="text-xs font-medium text-ink">
                Amount to sell ({asset.currency})
              </label>
              <button
                type="button"
                onClick={() => changeAmount(String(held))}
                className="h-7 px-2.5 rounded-full bg-ink/[0.05] hover:bg-ink/[0.09] text-xs font-semibold text-ink cursor-pointer transition-colors"
              >
                Sell all
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">{symbol}</span>
              <input
                id="sell-amount"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => changeAmount(e.target.value)}
                placeholder={foreign ? '0.00' : '0'}
                aria-invalid={overHeld}
                aria-describedby={overHeld ? 'sell-amount-error' : undefined}
                className={`${inputClass} ${symbolPad(symbol)} ${overHeld ? 'border-expense' : ''}`}
                required
              />
            </div>
            {overHeld && (
              <p id="sell-amount-error" className="text-xs text-expense">
                More than you hold. The most you can sell is {formatMoney(held, asset.currency)}.
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="sell-proceeds" className="text-xs font-medium text-ink">
              Money received (IDR)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">Rp</span>
              <input
                id="sell-proceeds"
                type="number"
                inputMode="numeric"
                step="any"
                min="0"
                value={proceeds}
                onChange={(e) => setProceeds(e.target.value)}
                placeholder="0"
                className={`${inputClass} ${symbolPad('Rp')}`}
                required
              />
            </div>
            <p className="text-xs text-ink-soft">
              Filled in from today's {foreign ? 'rate' : 'value'}. Change it to what actually arrived.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1 min-w-0">
              <label htmlFor="sell-account" className="text-xs font-medium text-ink flex items-center gap-1">
                <Wallet className="w-3 h-3 text-ink-soft" />
                <span>Receive in</span>
              </label>
              <select
                id="sell-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none"
                required
              >
                {bankCashAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="sell-date" className="text-xs font-medium text-ink flex items-center gap-1">
                <Calendar className="w-3 h-3 text-ink-soft" />
                <span>Date</span>
              </label>
              <input
                id="sell-date"
                type="date"
                value={date}
                max={getLocalDateString()}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none"
                required
              />
            </div>
          </div>

          {amountNum > 0 && !overHeld && proceedsNum > 0 && (
            <div className="px-3 py-2.5 rounded-[14px] bg-ink/[0.04] space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-soft">Result against cost</span>
                <strong className={plan.realizedIdr >= 0 ? 'text-income' : 'text-expense'}>
                  {plan.realizedIdr >= 0 ? '+' : '-'}
                  {formatIdr(Math.abs(plan.realizedIdr))}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-soft">Left in {asset.name}</span>
                <span className="font-semibold text-ink">{formatMoney(plan.remainingValue, asset.currency)}</span>
              </div>
            </div>
          )}

          {bankCashAccounts.length === 0 && (
            <p className="text-xs text-expense">Add a bank or cash account first to receive the money.</p>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={close}
              disabled={isSaving}
              className="h-11 px-3 rounded-full bg-ink/[0.05] hover:bg-ink/[0.09] text-ink text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="h-11 px-3 rounded-full bg-ink hover:opacity-90 text-paper text-sm font-bold transition-opacity cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Selling...' : 'Sell'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
