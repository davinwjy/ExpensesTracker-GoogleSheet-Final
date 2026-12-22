import React, { useState } from 'react';
import {
  CreditCard,
  Plus,
  ArrowRightLeft,
  TrendingUp,
  Edit2,
  Landmark,
  Coins,
  Scale,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatDate, formatMasked } from '../lib/formatters';
import { getReconcileRecords } from '../lib/reconcile';
import { PAGE_ACTIONS, PAGE_BTN_ICON, PAGE_BTN_PRIMARY, PAGE_BTN_SECONDARY, STAGGER_ITEM, staggerStyle } from '../lib/ui';
import { ReconcileModal } from './Modals/ReconcileModal';

export const AccountsView: React.FC = () => {
  const {
    accounts,
    isPrivacyMode,
    setIsAddAccountOpen,
    setEditingAccount,
    setIsTransferOpen,
    setTransferInitialMode,
    setIsPayBillOpen,
    setPayBillCard,
  } = useFinance();

  const bankAccounts = accounts.filter((a) => a.type === 'bank');
  const cashAccounts = accounts.filter((a) => a.type === 'cash');
  const creditCards = accounts.filter((a) => a.type === 'credit_card');
  const paylaterAccounts = accounts.filter((a) => a.type === 'paylater');

  const totalBankBalance = bankAccounts.reduce((sum, a) => sum + (a.balance || 0), 0);
  const totalCashBalance = cashAccounts.reduce((sum, a) => sum + (a.balance || 0), 0);
  const totalCcDebt = creditCards.reduce((sum, a) => sum + (a.balance || 0), 0);
  const totalPaylaterDebt = paylaterAccounts.reduce((sum, a) => sum + (a.balance || 0), 0);

  const totalLiquid =
    totalBankBalance + totalCashBalance - totalCcDebt - totalPaylaterDebt;

  const liquidAccounts = [...bankAccounts, ...cashAccounts];
  const creditFacilities = [...creditCards, ...paylaterAccounts];

  const openTransfer = () => {
    setTransferInitialMode('account_to_account');
    setIsTransferOpen(true);
  };
  const openInvest = () => {
    setTransferInitialMode('bank_to_investment');
    setIsTransferOpen(true);
  };
  const openEdit = (acc: (typeof accounts)[number]) => {
    setEditingAccount(acc);
    setIsAddAccountOpen(true);
  };
  const money = (value: number) => formatMasked(value, 'IDR', isPrivacyMode);
  const [reconcileId, setReconcileId] = useState<string | null>(null);
  // Re-read the per-device "last reconciled" dates whenever the modal closes.
  const reconcileRecords = React.useMemo(() => getReconcileRecords(), [reconcileId]);
  const reconciledLabel = (id: string) =>
    reconcileRecords[id]
      ? `Dicocokkan ${formatDate(reconcileRecords[id].date).replace(/^Today$/, 'hari ini').replace(/^Yesterday$/, 'kemarin')}`
      : '';
  const blur = isPrivacyMode ? 'privacy-blur' : '';

  return (
    <div className="space-y-4 animate-in fade-in pb-12 min-w-0">
      <h2 className="sr-only">Accounts & Wallets</h2>
      <p className="sr-only">Banks, cash wallets, credit cards, and paylater facilities</p>

      {/* Header & Main CTAs */}
      <div className="space-y-2.5 min-w-0">
        <span className="block text-[13px] text-ink-soft">{accounts.length} accounts</span>
        <div className={`${PAGE_ACTIONS} grid-cols-2`}>
          <button
            type="button"
            onClick={() => {
              setEditingAccount(null);
              setIsAddAccountOpen(true);
            }}
            className={PAGE_BTN_SECONDARY}
          >
            <Plus className={PAGE_BTN_ICON} />
            <span className="truncate">Add Account</span>
          </button>
          <button type="button" onClick={openTransfer} className={PAGE_BTN_PRIMARY}>
            <ArrowRightLeft className={PAGE_BTN_ICON} />
            <span className="truncate">Transfer</span>
          </button>
        </div>
      </div>

      {/* Hero: Net Liquid Cash */}
      <section className="rounded-panel bg-hero text-on-hero p-5 sm:p-6 flex flex-col gap-4 min-w-0">
        <div>
          <span className="text-[13px] font-semibold opacity-90">Net Liquid Cash</span>
          <p className={`mt-1.5 text-[30px] sm:text-4xl font-medium tabular-nums leading-none break-words ${blur}`}>
            {money(totalLiquid)}
          </p>
          <span className="block mt-2 text-xs opacity-75">Banks & cash minus card and PayLater debt</span>
        </div>
        <div className="grid grid-cols-2 gap-2 min-w-0">
          <div className="rounded-[16px] bg-on-hero/10 px-3 py-2.5 min-w-0">
            <span className="flex items-center gap-1.5 text-xs opacity-85">
              <Landmark className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Banks & Cash · {liquidAccounts.length}</span>
            </span>
            <span className={`block mt-1 text-[15px] font-semibold tabular-nums truncate ${blur}`}>
              {money(totalBankBalance + totalCashBalance)}
            </span>
          </div>
          <div className="rounded-[16px] bg-on-hero/10 px-3 py-2.5 min-w-0">
            <span className="flex items-center gap-1.5 text-xs opacity-85">
              <CreditCard className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Debt · {creditFacilities.length}</span>
            </span>
            <span className={`block mt-1 text-[15px] font-semibold tabular-nums truncate ${blur}`}>
              {money(totalCcDebt + totalPaylaterDebt)}
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start min-w-0">
        {/* Banks & Cash */}
        <section className="rounded-panel bg-sheet p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-rule">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[15px] font-semibold text-ink truncate">Banks & Cash</h3>
              <span className="px-1.5 h-5 rounded-full bg-ink/[0.06] text-[11px] font-semibold text-ink-soft flex items-center tabular-nums">
                {liquidAccounts.length}
              </span>
            </div>
            <span className={`text-[13px] tabular-nums font-semibold text-ink shrink-0 ${blur}`}>
              {money(totalBankBalance + totalCashBalance)}
            </span>
          </div>

          {liquidAccounts.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-soft">No bank or cash accounts added yet.</div>
          ) : (
            <div className="divide-y divide-rule">
              {liquidAccounts.map((acc, index) => {
                const accentColor = acc.color || '#1d64e8';
                return (
                  <div key={acc.id} style={staggerStyle(index)} className={`${STAGGER_ITEM} py-3 space-y-2.5 min-w-0`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
                      >
                        {acc.type === 'bank' ? <Landmark className="w-4 h-4" /> : <Coins className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">{acc.name}</p>
                        <p className="text-xs text-ink-soft truncate">
                          <span className="capitalize">{acc.type}</span>
                          {acc.accountNumber ? ` · ${acc.accountNumber}` : ''}
                          {reconciledLabel(acc.id) ? ` · ${reconciledLabel(acc.id)}` : ''}
                        </p>
                      </div>
                      <span className={`text-sm tabular-nums font-semibold text-ink whitespace-nowrap shrink-0 ${blur}`}>
                        {money(acc.balance)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pl-12">
                      <button
                        onClick={openTransfer}
                        className="flex-1 sm:flex-none h-8 px-3 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        title="Transfer funds"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>Transfer</span>
                      </button>
                      <button
                        onClick={openInvest}
                        className="flex-1 sm:flex-none h-8 px-3 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        title="Fund investment"
                      >
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        <span>Invest</span>
                      </button>
                      <button
                        onClick={() => setReconcileId(acc.id)}
                        className="flex-1 sm:flex-none h-8 px-3 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        title="Cocokkan dengan saldo asli di m-banking"
                        aria-label={`Cocokkan saldo ${acc.name}`}
                      >
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        <span>Cocokkan</span>
                      </button>
                      <button
                        onClick={() => openEdit(acc)}
                        className="w-8 h-8 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink-soft hover:text-ink flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        title="Edit account"
                        aria-label={`Edit ${acc.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Credit Cards & PayLater */}
        {creditFacilities.length > 0 && (
          <section className="rounded-panel bg-sheet p-4 sm:p-5 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-rule">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-[15px] font-semibold text-ink truncate">Cards & PayLater</h3>
                <span className="px-1.5 h-5 rounded-full bg-ink/[0.06] text-[11px] font-semibold text-ink-soft flex items-center tabular-nums">
                  {creditFacilities.length}
                </span>
              </div>
              <span className={`text-[13px] tabular-nums font-semibold text-warn shrink-0 ${blur}`}>
                {money(totalCcDebt + totalPaylaterDebt)} debt
              </span>
            </div>

            <div className="divide-y divide-rule">
              {creditFacilities.map((facility, index) => {
                const isPaylater = facility.type === 'paylater';
                const accentColor = facility.color || (isPaylater ? '#1d64e8' : '#f59e0b');
                const limit = facility.creditLimit || 1;
                const debt = facility.balance || 0;
                const available = Math.max(0, limit - debt);
                const utilization = Math.min(100, Math.round((debt / limit) * 100));

                return (
                  <div
                    key={facility.id}
                    style={staggerStyle(liquidAccounts.length + index)}
                    className={`${STAGGER_ITEM} py-3 space-y-2.5 min-w-0`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
                      >
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">{facility.name}</p>
                        <p className="text-xs text-ink-soft truncate">
                          {isPaylater ? 'PayLater' : facility.cardNetwork || 'Card'}
                          {facility.last4Digits ? ` · ••${facility.last4Digits}` : ''}
                          {reconciledLabel(facility.id) ? ` · ${reconciledLabel(facility.id)}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`block text-sm tabular-nums font-semibold text-ink whitespace-nowrap ${blur}`}>
                          {money(available)}
                        </span>
                        <span className="block text-[11px] text-ink-soft leading-tight">available</span>
                      </div>
                    </div>

                    <div className="pl-12 space-y-1.5">
                      <div className="h-1.5 bg-ink/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            utilization > 70 ? 'bg-expense' : utilization > 40 ? 'bg-warn' : 'bg-accent'
                          }`}
                          style={{ width: `${utilization}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-ink-soft tabular-nums">
                        <span className="truncate">
                          <span className={`text-warn font-semibold ${blur}`}>{money(debt)}</span>
                          <span className="mx-1">of</span>
                          <span className={blur}>{money(limit)}</span>
                        </span>
                        <span className={`shrink-0 ${utilization > 70 ? 'text-expense font-semibold' : ''}`}>
                          {utilization}% used
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-12 min-w-0">
                      <span className="text-xs text-ink-soft truncate">
                        Bill {facility.billingDate || 25} · Due {facility.dueDate || 10}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => {
                            setPayBillCard(facility);
                            setIsPayBillOpen(true);
                          }}
                          className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isPaylater
                              ? 'bg-accent/15 hover:bg-accent/25 text-accent'
                              : 'bg-warn/15 hover:bg-warn/25 text-warn'
                          }`}
                        >
                          Pay Bill
                        </button>
                        <button
                          onClick={() => setReconcileId(facility.id)}
                          className="h-8 px-3 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          title="Cocokkan dengan tagihan asli"
                          aria-label={`Cocokkan tagihan ${facility.name}`}
                        >
                          <Scale className="w-3.5 h-3.5 shrink-0" />
                          <span>Cocokkan</span>
                        </button>
                        <button
                          onClick={() => openEdit(facility)}
                          className="w-8 h-8 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink-soft hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
                          title="Edit facility parameters"
                          aria-label={`Edit ${facility.name}`}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
      <ReconcileModal accountId={reconcileId} onClose={() => setReconcileId(null)} />
    </div>
  );
};
