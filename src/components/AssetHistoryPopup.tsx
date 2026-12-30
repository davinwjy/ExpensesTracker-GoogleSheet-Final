import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, TrendingUp, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatMoney, isForeignCurrency, marketIdrRate } from '../lib/currency';
import { formatDate, formatIdr, hideDigits } from '../lib/formatters';
import { isSaleTransaction, parseFunding, parseSale } from '../lib/investmentSale';
import { useBackClose } from '../lib/backStack';
import { SheetGrabber } from './SheetGrabber';
import type { Investment } from '../types';

interface AssetHistoryPopupProps {
  asset: Investment;
  onClose: () => void;
}

/**
 * Everything that was put into and taken out of one asset: its top-ups and sales, newest first,
 * with the amount and rate where the record has them, and how it adds up against today's value.
 */
export const AssetHistoryPopup: React.FC<AssetHistoryPopupProps> = ({ asset, onClose }) => {
  const { transactions, accounts, usdIdrRate, isPrivacyMode } = useFinance();
  useBackClose(true, onClose);

  const foreign = isForeignCurrency(asset.currency);
  const accountName = (id?: string) => accounts.find((a) => a.id === id)?.name || 'an account';

  const entries = transactions
    .filter(
      (t) => t.toInvestmentId === asset.id && (t.type === 'bank_to_investment' || isSaleTransaction(t))
    )
    .map((t) => {
      const sale = isSaleTransaction(t);
      // Amount in the asset's own currency, when the record carries it
      const units = sale ? parseSale(t)?.sold ?? t.amountUsd : parseFunding(t)?.amount ?? t.amountUsd;
      return {
        id: t.id,
        date: t.date,
        createdAt: t.createdAt || '',
        sale,
        idr: Math.abs(Number(t.amount) || 0),
        units: foreign && units && units > 0 ? units : undefined,
        account: sale ? accountName(t.toAccountId) : accountName(t.accountId),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const putIn = entries.filter((e) => !e.sale).reduce((sum, e) => sum + e.idr, 0);
  const takenOut = entries.filter((e) => e.sale).reduce((sum, e) => sum + e.idr, 0);
  const worthNow = Math.round((Number(asset.currentValue) || 0) * marketIdrRate(asset, usdIdrRate));
  const overall = worthNow + takenOut - putIn;
  const money = (n: number) => hideDigits(formatIdr(n), isPrivacyMode);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-history-title"
      data-exit
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div onClick={onClose} className="fixed inset-0 bg-black/60 animate-in fade-in" />

      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] z-10 overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95">
        <SheetGrabber />

        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 id="asset-history-title" className="font-serif text-xl font-bold text-ink truncate">
              {asset.name} history
            </h3>
            <p className="text-xs text-ink-soft truncate tabular-nums">
              Holding {hideDigits(formatMoney(Number(asset.currentValue) || 0, asset.currency), isPrivacyMode)}
              {foreign && <> · worth {money(worthNow)} today</>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full hover:bg-ink/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          {entries.length === 0 ? (
            <p className="text-sm text-ink-soft">
              No top-ups or sales are recorded for this asset. Its amounts were typed in directly, so there is
              nothing to list yet. Funding it from a bank account or selling part of it will show up here.
            </p>
          ) : (
            <>
              {/* How the recorded money adds up */}
              <div className="px-3 py-2.5 rounded-[14px] bg-ink/[0.04] space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-soft">Put in</span>
                  <span className="font-semibold text-ink tabular-nums">{money(putIn)}</span>
                </div>
                {takenOut > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-soft">Taken out (sales)</span>
                    <span className="font-semibold text-ink tabular-nums">{money(takenOut)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-soft">Worth today</span>
                  <span className="font-semibold text-ink tabular-nums">{money(worthNow)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-rule">
                  <span className="text-ink-soft">Overall result</span>
                  <strong className={`tabular-nums ${overall >= 0 ? 'text-income' : 'text-expense'}`}>
                    {overall >= 0 ? '+' : '-'}
                    {money(Math.abs(overall))}
                  </strong>
                </div>
              </div>

              <ul className="divide-y divide-rule">
                {entries.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2.5 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 ${
                        e.sale ? 'bg-ink/[0.06] text-ink-soft' : 'bg-accent/10 text-accent'
                      }`}
                    >
                      {e.sale ? <ArrowDownToLine className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink truncate">
                        {e.sale ? 'Sold' : 'Top-up'}
                        {e.units !== undefined && <> · {formatMoney(e.units, asset.currency)}</>}
                      </span>
                      <span className="block text-xs text-ink-soft truncate tabular-nums">
                        {formatDate(e.date)} · {e.sale ? 'to' : 'from'} {e.account}
                        {e.units !== undefined && <> · @ {formatIdr(Math.round(e.idr / e.units))}</>}
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-ink tabular-nums shrink-0">
                      {e.sale ? '+' : '-'}
                      {formatIdr(e.idr)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-soft">
                Amounts on the right are the rupiah that left (-) or returned to (+) your accounts.
              </p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
