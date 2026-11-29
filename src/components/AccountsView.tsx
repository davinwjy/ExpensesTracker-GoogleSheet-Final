import React from 'react';
import {
  CreditCard,
  Plus,
  ArrowRightLeft,
  TrendingUp,
  Edit2,
  Landmark,
  Coins,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatMasked } from '../lib/formatters';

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

  return (
    <div className="space-y-6 animate-in fade-in pb-12 min-w-0">
      {/* Header & Main CTAs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="sr-only">
              Accounts & Wallets
            </h2>
            <span className="text-[13px] text-ink-soft">
              {accounts.length} total
            </span>
          </div>
          <p className="sr-only">
            Banks, cash wallets, credit cards, and paylater facilities
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            onClick={() => {
              setEditingAccount(null);
              setIsAddAccountOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-control bg-sheet hover:bg-ink/[0.06] text-ink text-xs font-medium border border-rule transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-ink shrink-0" />
            <span className="truncate">Add Account</span>
          </button>

          <button
            onClick={() => {
              setTransferInitialMode('account_to_account');
              setIsTransferOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-control bg-accent hover:opacity-90 text-on-accent font-medium text-xs transition-colors cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Transfer</span>
          </button>
        </div>
      </div>

      {/* Overview Statistics Strip */}
      <div className="p-3 sm:p-3.5 rounded-panel border border-accent/30">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-y-2 md:gap-y-0">
          {/* Net Liquid Cash */}
          <div className="col-span-2 md:col-span-1 pb-2 md:pb-0 md:pr-4 border-b md:border-b-0 md:border-r border-accent/30 flex items-center justify-between md:block gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-xs font-medium text-ink block truncate">
                Net Liquid Cash
              </span>
              <span className="text-xs text-ink-soft block truncate md:hidden">
                Assets minus debt
              </span>
            </div>
            <p className={`text-base sm:text-lg font-semibold text-ink tabular-nums md:mt-0.5 shrink-0 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalLiquid, 'IDR', isPrivacyMode)}
            </p>
            <span className="hidden md:block text-xs text-ink-soft mt-0.5 truncate">
              Assets minus debt liabilities
            </span>
          </div>

          {/* Banks & Cash */}
          <div className="pr-3 md:px-4 border-r border-rule min-w-0">
            <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-ink">
              <span className="truncate">
                Banks & Cash <span className="text-ink-soft font-normal">({liquidAccounts.length})</span>
              </span>
              <Landmark className="w-3.5 h-3.5 shrink-0" />
            </div>
            <p className={`text-sm sm:text-base font-semibold text-ink tabular-nums mt-0.5 truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalBankBalance + totalCashBalance, 'IDR', isPrivacyMode)}
            </p>
          </div>

          {/* CC & Paylater Debt */}
          <div className="pl-3 md:pl-4 min-w-0">
            <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-warn">
              <span className="truncate">
                CC & Paylater <span className="text-ink-soft font-normal">({creditFacilities.length})</span>
              </span>
              <CreditCard className="w-3.5 h-3.5 shrink-0" />
            </div>
            <p className={`text-sm sm:text-base font-semibold text-warn tabular-nums mt-0.5 truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalCcDebt + totalPaylaterDebt, 'IDR', isPrivacyMode)}
            </p>
          </div>
        </div>
      </div>

      {/* Liquid Ledgers (Banks & Cash) — Compact Hairline List */}
      <div className="border-t border-rule pt-6 overflow-hidden min-w-0">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 sm:px-4 border-b border-rule">
          <div className="flex items-center gap-1.5 min-w-0">
            <Landmark className="w-3.5 h-3.5 text-ink shrink-0" />
            <h3 className="font-serif text-lg font-semibold text-ink truncate">
              Banks & Cash
            </h3>
            <span className="text-xs text-ink-soft shrink-0">
              · {liquidAccounts.length}
            </span>
          </div>
          <span className={`text-xs tabular-nums font-semibold text-ink shrink-0 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
            {formatMasked(totalBankBalance + totalCashBalance, 'IDR', isPrivacyMode)}
          </span>
        </div>

        {liquidAccounts.length === 0 ? (
          <div className="py-6 px-4 text-center text-xs text-ink-soft">
            No bank or cash accounts added yet.
          </div>
        ) : (
          <div className="divide-y divide-rule">
            {liquidAccounts.map((acc) => {
              const accentColor = acc.color || '#1d64e8';

              return (
                <div
                  key={acc.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 sm:py-2 hover:bg-ink/[0.06] transition-colors min-w-0"
                >
                  {/* Top / Left: Icon + Name + Balance (on mobile, balance sits cleanly opposite name) */}
                  <div className="flex items-center justify-between gap-2.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className="w-7 h-7 sm:w-6 sm:h-6 rounded-control flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${accentColor}20`, color: accentColor }}
                      >
                        {acc.type === 'bank' ? (
                          <Landmark className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                        ) : (
                          <Coins className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                        <span className="text-[13px] sm:text-xs font-semibold text-ink truncate">
                          {acc.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-xs text-ink-soft truncate">
                          <span className="hidden sm:inline text-ink-soft" aria-hidden="true">
                            ·
                          </span>
                          <span className="capitalize">{acc.type}</span>
                          {acc.accountNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{acc.accountNumber}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Mobile-only Balance */}
                    <span className={`sm:hidden text-[13px] tabular-nums font-semibold text-ink whitespace-nowrap shrink-0 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {formatMasked(acc.balance, 'IDR', isPrivacyMode)}
                    </span>
                  </div>

                  {/* Bottom on Mobile / Right on Desktop: Desktop Balance + Action Buttons */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 pl-9 sm:pl-0 shrink-0">
                    <span className={`hidden sm:inline text-sm tabular-nums font-semibold text-ink whitespace-nowrap ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {formatMasked(acc.balance, 'IDR', isPrivacyMode)}
                    </span>

                    <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto">
                      <button
                        onClick={() => {
                          setTransferInitialMode('account_to_account');
                          setIsTransferOpen(true);
                        }}
                        className="py-1.5 px-2 sm:py-1 rounded-control bg-ink/[0.04] hover:bg-ink/[0.06] text-ink border border-rule transition-colors cursor-pointer flex items-center justify-center gap-1 text-xs sm:text-xs font-medium"
                        title="Transfer funds"
                      >
                        <ArrowRightLeft className="w-3 h-3 text-ink shrink-0" />
                        <span>Transfer</span>
                      </button>

                      <button
                        onClick={() => {
                          setTransferInitialMode('bank_to_investment');
                          setIsTransferOpen(true);
                        }}
                        className="py-1.5 px-2 sm:py-1 rounded-control bg-ink/[0.04] hover:bg-ink/[0.06] text-ink border border-rule transition-colors cursor-pointer flex items-center justify-center gap-1 text-xs sm:text-xs font-medium"
                        title="Fund investment"
                      >
                        <TrendingUp className="w-3 h-3 text-ink shrink-0" />
                        <span>Invest</span>
                      </button>

                      <button
                        onClick={() => {
                          setEditingAccount(acc);
                          setIsAddAccountOpen(true);
                        }}
                        className="py-1.5 px-2 sm:p-1.5 rounded-control bg-ink/[0.04] sm:bg-transparent text-ink-soft sm:text-ink-soft hover:text-ink hover:bg-ink/[0.06] border border-rule sm:border-0 transition-colors cursor-pointer flex items-center justify-center gap-1 text-xs sm:text-xs font-medium"
                        title="Edit account"
                      >
                        <Edit2 className="w-3 h-3 shrink-0" />
                        <span className="sm:hidden">Edit</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Credit Cards & PayLater Section — Compact Rows */}
      {creditFacilities.length > 0 && (
        <div className="border-t border-rule pt-6 overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 sm:px-4 border-b border-rule">
            <div className="flex items-center gap-1.5 min-w-0">
              <CreditCard className="w-3.5 h-3.5 text-warn shrink-0" />
              <h3 className="font-serif text-lg font-semibold text-ink truncate">
                Credit Cards & PayLater
              </h3>
              <span className="text-xs text-ink-soft shrink-0">
                · {creditFacilities.length}
              </span>
            </div>
            <span className={`text-xs tabular-nums font-semibold text-warn shrink-0 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalCcDebt + totalPaylaterDebt, 'IDR', isPrivacyMode)} debt
            </span>
          </div>

          <div className="divide-y divide-rule">
            {creditFacilities.map((facility) => {
              const isPaylater = facility.type === 'paylater';
              const accentColor = facility.color || (isPaylater ? '#1d64e8' : '#f59e0b');
              const limit = facility.creditLimit || 1;
              const debt = facility.balance || 0;
              const available = Math.max(0, limit - debt);
              const utilization = Math.min(100, Math.round((debt / limit) * 100));

              return (
                <div
                  key={facility.id}
                  className="px-3.5 py-2.5 sm:px-4 hover:bg-ink/[0.06] transition-colors space-y-2 sm:space-y-1.5 min-w-0"
                >
                  {/* Row 1: Identity + Available Credit (+ Desktop Actions) */}
                  <div className="flex items-center justify-between gap-2.5 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className="w-7 h-7 sm:w-6 sm:h-6 rounded-control flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${accentColor}20`, color: accentColor }}
                      >
                        <CreditCard className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                        <span className="text-[13px] sm:text-xs font-semibold text-ink truncate">
                          {facility.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-xs sm:text-xs text-ink-soft truncate">
                          <span className="hidden sm:inline text-ink-soft" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            {isPaylater
                              ? 'PayLater'
                              : facility.cardNetwork || 'Card'}
                          </span>
                          {facility.last4Digits && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>••{facility.last4Digits}</span>
                            </>
                          )}
                          <span className="hidden sm:inline" aria-hidden="true">·</span>
                          <span className="hidden sm:inline whitespace-nowrap">
                            Bill {facility.billingDate || 25} / Due {facility.dueDate || 10}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className={`text-[13px] sm:text-sm tabular-nums font-semibold text-ink whitespace-nowrap block sm:inline ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                          {formatMasked(available, 'IDR', isPrivacyMode)}
                        </span>
                        <span className="text-xs text-ink-soft sm:ml-1 block sm:inline leading-none">
                          avail
                        </span>
                      </div>

                      {/* Desktop Inline Actions */}
                      <button
                        onClick={() => {
                          setPayBillCard(facility);
                          setIsPayBillOpen(true);
                        }}
                        className={`hidden sm:inline-flex px-2 py-1 rounded-control text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          isPaylater
                            ? 'bg-accent/10 hover:bg-accent/20 text-accent border-accent/30'
                            : 'bg-warn/10 hover:bg-warn/20 text-warn border-rule'
                        }`}
                      >
                        Pay Bill
                      </button>

                      <button
                        onClick={() => {
                          setEditingAccount(facility);
                          setIsAddAccountOpen(true);
                        }}
                        className="hidden sm:inline-flex p-1.5 rounded-control text-ink-soft hover:text-ink hover:bg-ink/[0.06] transition-colors cursor-pointer"
                        title="Edit facility parameters"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Utilization Progress Bar + Used/Limit Stats */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 pl-9 sm:pl-8 text-xs min-w-0">
                    <div className="w-full sm:flex-1 h-1.5 sm:h-1 bg-ink/10 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          utilization > 70
                            ? 'bg-expense'
                            : utilization > 40
                            ? 'bg-warn'
                            : 'bg-accent'
                        }`}
                        style={{ width: `${utilization}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 text-ink-soft tabular-nums">
                      <span>
                        <span className={`text-warn font-semibold ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                          {formatMasked(debt, 'IDR', isPrivacyMode)}
                        </span>
                        <span className="mx-1">/</span>
                        <span className={isPrivacyMode ? 'privacy-blur' : ''}>
                          {formatMasked(limit, 'IDR', isPrivacyMode)}
                        </span>
                      </span>
                      <span className={utilization > 70 ? 'text-expense font-semibold' : ''}>
                        {utilization}% used
                      </span>
                    </div>
                  </div>

                  {/* Row 3 (Mobile Only): Billing/Due Dates + Pay Bill & Edit Buttons */}
                  <div className="flex sm:hidden items-center justify-between gap-2 pl-9 pt-0.5 min-w-0">
                    <span className="text-xs text-ink-soft truncate">
                      Bill {facility.billingDate || 25} · Due {facility.dueDate || 10}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          setPayBillCard(facility);
                          setIsPayBillOpen(true);
                        }}
                        className={`px-2.5 py-1 rounded-control text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          isPaylater
                            ? 'bg-accent/10 hover:bg-accent/20 text-accent border-accent/30'
                            : 'bg-warn/10 hover:bg-warn/20 text-warn border-rule'
                        }`}
                      >
                        Pay Bill
                      </button>

                      <button
                        onClick={() => {
                          setEditingAccount(facility);
                          setIsAddAccountOpen(true);
                        }}
                        className="p-1.5 rounded-control bg-ink/[0.04] text-ink-soft border border-rule transition-colors cursor-pointer"
                        title="Edit facility parameters"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
