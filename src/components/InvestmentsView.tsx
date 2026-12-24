import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  TrendingUp,
  Edit2,
  Trash2,
  Building,
  Landmark,
  Coins,
  Globe,
  DollarSign,
  X,
  Layers,
  ChevronRight,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatIdr, formatMasked, hideDigits } from '../lib/formatters';
import { Investment } from '../types';
import { useBackClose } from '../lib/backStack';
import { PAGE_ACTIONS, PAGE_BTN_ICON, PAGE_BTN_PRIMARY, PAGE_BTN_SECONDARY, STAGGER_ITEM, staggerStyle } from '../lib/ui';

export const InvestmentsView: React.FC = () => {
  const {
    accounts,
    investments,
    transactions,
    stats,
    holdingTypes,
    isPrivacyMode,
    usdIdrRate,
    setIsAddInvestmentOpen,
    setEditingInvestment,
    setIsTransferOpen,
    setTransferInitialMode,
    setIsHoldingTypesModalOpen,
    deleteInvestment,
    showNotification,
  } = useFinance();

  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all');
  const [selectedAsset, setSelectedAsset] = useState<Investment | null>(null);
  useBackClose(selectedAsset !== null, () => setSelectedAsset(null));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refundAccountId, setRefundAccountId] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState(false);

  const bankCashAccounts = accounts.filter((a) => a.type === 'bank' || a.type === 'cash');

  const categoryAllocations = stats?.categoryAllocations || {};

  const filteredInvestments = investments.filter((inv) => {
    if (activeCategoryFilter === 'all') return true;
    return inv.category === activeCategoryFilter;
  });

  // Calculate totals
  let totalInvestedIdr = 0;
  let totalValueIdr = 0;
  let totalValueUsd = 0;

  investments.forEach((inv) => {
    if (inv.currency === 'USD') {
      const valUsd = inv.currentValue || 0;
      totalValueUsd += valUsd;
      totalValueIdr += valUsd * usdIdrRate;
      totalInvestedIdr += (inv.amountInvested || 0) * usdIdrRate;
    } else {
      const valIdr = inv.currentValue || 0;
      totalValueIdr += valIdr;
      totalValueUsd += valIdr / (usdIdrRate || 1);
      totalInvestedIdr += inv.amountInvested || 0;
    }
  });

  const totalPnlIdr = totalValueIdr - totalInvestedIdr;
  const totalPnlPercent = totalInvestedIdr > 0 ? (totalPnlIdr / totalInvestedIdr) * 100 : 0;

  const categoryTabs = [
    { id: 'all', label: 'All' },
    ...holdingTypes.map((ht) => ({
      id: ht.id,
      label: ht.label,
    })),
  ];

  const getClassIcon = (id: string) => {
    switch (id) {
      case 'Saham':
        return <Building className="w-3 h-3 shrink-0" />;
      case 'RDPU':
        return <Landmark className="w-3 h-3 shrink-0" />;
      case 'Bitcoin':
        return <Coins className="w-3 h-3 shrink-0" />;
      case 'ETF USA':
        return <Globe className="w-3 h-3 shrink-0" />;
      case 'USD':
        return <DollarSign className="w-3 h-3 shrink-0" />;
      default:
        return <Layers className="w-3 h-3 shrink-0" />;
    }
  };

  const selectedAssetFundingTxs = selectedAsset
    ? transactions.filter(
        (t) => t.type === 'bank_to_investment' && t.toInvestmentId === selectedAsset.id
      )
    : [];
  const selectedAssetFundingTotalIdr = selectedAssetFundingTxs.reduce(
    (sum, t) => sum + (t.amount || 0),
    0
  );
  const selectedAssetFallbackIdr = selectedAsset
    ? selectedAsset.currency === 'USD'
      ? Math.round(
          (selectedAsset.currentValue || selectedAsset.amountInvested || 0) *
            (selectedAsset.customExchangeRate || usdIdrRate || 15850)
        )
      : Math.round(selectedAsset.currentValue || selectedAsset.amountInvested || 0)
    : 0;
  const selectedAssetRefundAmountIdr =
    selectedAssetFundingTotalIdr > 0 ? selectedAssetFundingTotalIdr : selectedAssetFallbackIdr;

  const openDeleteConfirm = (asset: Investment) => {
    if (deletingId === asset.id) {
      setDeletingId(null);
      return;
    }
    const linked = transactions.filter(
      (t) => t.type === 'bank_to_investment' && t.toInvestmentId === asset.id
    );
    const preferredAccountId = linked[0]?.accountId;
    const defaultAccountId =
      (preferredAccountId && bankCashAccounts.some((a) => a.id === preferredAccountId)
        ? preferredAccountId
        : bankCashAccounts[0]?.id) || '';
    setRefundAccountId(defaultAccountId);
    setDeletingId(asset.id);
  };

  const handleDelete = async (id: string, refundToBank: boolean = false) => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const target = investments.find((i) => i.id === id);
      const refundAmount = refundToBank ? selectedAssetRefundAmountIdr : 0;
      const targetBankAcc = refundToBank
        ? bankCashAccounts.find((a) => a.id === refundAccountId)
        : undefined;

      await deleteInvestment(id, {
        refundToBank,
        refundAccountId: refundToBank ? refundAccountId : undefined,
        refundAmountIdr: refundToBank && refundAmount > 0 ? refundAmount : undefined,
      });
      showNotification({
        type: refundToBank && refundAmount > 0 ? 'success' : 'info',
        title: refundToBank && refundAmount > 0 ? 'Asset Deleted & Refunded' : 'Asset Position Deleted',
        message:
          refundToBank && refundAmount > 0
            ? `Refunded ${formatIdr(refundAmount)} to ${targetBankAcc?.name || 'selected account'}`
            : undefined,
        amount: refundToBank && refundAmount > 0 ? refundAmount : undefined,
        accountName: targetBankAcc?.name || target?.name,
      });
      if (selectedAsset?.id === id) {
        setSelectedAsset(null);
      }
      setDeletingId(null);
    } catch (err) {
      console.error('Delete investment failed:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  const BADGE_HEX: Record<string, string> = { emerald: '#4a8f6b', blue: '#4f7cac', purple: '#7d6ba8', amber: '#b7791f', teal: '#3e9099', rose: '#b5607a', indigo: '#5b6fa8' };
  const colorForType = (id: string) => {
    const ht = holdingTypes.find((h) => h.id === id);
    return BADGE_HEX[ht?.badgeColor || ''] || ht?.badgeColor || '#4f7cac';
  };
  const pnlTone = totalPnlIdr >= 0 ? 'text-income' : 'text-expense';

  return (
    <div className="space-y-4 animate-in fade-in pb-12 min-w-0">
      <h2 className="sr-only">Investment Portfolio</h2>
      <p className="sr-only">Stocks, mutual funds, crypto, and cash equivalents</p>

      {/* HEADER & CTAs */}
      <div className="space-y-2.5 min-w-0">
        <span className="block text-[13px] text-ink-soft">{investments.length} assets</span>
        <div className={`${PAGE_ACTIONS} grid-cols-2`}>
          <button type="button" onClick={() => setIsHoldingTypesModalOpen(true)} className={PAGE_BTN_SECONDARY}>
            <Layers className={PAGE_BTN_ICON} />
            <span className="truncate">Asset Types</span>
          </button>
          <button
            onClick={() => {
              setTransferInitialMode('bank_to_investment');
              setIsTransferOpen(true);
            }}
            className={PAGE_BTN_PRIMARY}
          >
            <TrendingUp className={PAGE_BTN_ICON} />
            <span className="truncate">Fund Investment</span>
          </button>
        </div>
      </div>

      {/* HERO: TOTAL MARKET VALUE */}
      <section className="rounded-panel bg-hero text-on-hero p-5 sm:p-6 flex flex-col gap-4 min-w-0">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-[13px] font-semibold opacity-90">Total Market Value</span>
            <p className="mt-1.5 text-[30px] sm:text-4xl font-medium tabular-nums leading-none break-words">
              {hideDigits(formatMasked(totalValueIdr, 'IDR', isPrivacyMode), isPrivacyMode)}
            </p>
            <span className="block mt-2 text-xs opacity-75 tabular-nums">
              ≈ {hideDigits(formatMasked(totalValueUsd, 'USD', isPrivacyMode), isPrivacyMode)}
            </span>
          </div>
          <span className="shrink-0 px-2.5 h-7 rounded-full bg-on-hero/15 text-xs font-semibold tabular-nums flex items-center">
            {totalPnlPercent >= 0 ? '+' : ''}
            {totalPnlPercent.toFixed(2)}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 min-w-0">
          <div className="rounded-[16px] bg-on-hero/10 px-3 py-2.5 min-w-0">
            <span className="block text-xs opacity-85">Cost Basis</span>
            <span className="block mt-1 text-[15px] font-semibold tabular-nums truncate">
              {hideDigits(formatMasked(totalInvestedIdr, 'IDR', isPrivacyMode), isPrivacyMode)}
            </span>
          </div>
          <div className="rounded-[16px] bg-on-hero/10 px-3 py-2.5 min-w-0">
            <span className="block text-xs opacity-85">Unrealized PnL</span>
            <span className="block mt-1 text-[15px] font-semibold tabular-nums truncate">
              {totalPnlIdr >= 0 ? '+' : ''}
              {hideDigits(formatMasked(totalPnlIdr, 'IDR', isPrivacyMode), isPrivacyMode)}
            </span>
          </div>
        </div>
      </section>

      {/* ALLOCATION BY CLASS */}
      {holdingTypes.length > 0 && (
        <section className="rounded-panel bg-sheet p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-ink">Allocation</h3>
            {activeCategoryFilter !== 'all' ? (
              <button
                onClick={() => setActiveCategoryFilter('all')}
                className="text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                Show all
              </button>
            ) : (
              <span className="text-xs text-ink-soft">Tap a class to filter</span>
            )}
          </div>

          {/* Stacked allocation bar */}
          <div className="flex h-2 rounded-full overflow-hidden bg-ink/10">
            {holdingTypes.map((ht) => {
              const value = categoryAllocations[ht.id]?.idrValue || 0;
              const pct = totalValueIdr > 0 ? (value / totalValueIdr) * 100 : 0;
              if (pct <= 0) return null;
              return (
                <div
                  key={ht.id}
                  style={{ width: `${pct}%`, backgroundColor: colorForType(ht.id) }}
                  className={`h-full transition-opacity ${
                    activeCategoryFilter !== 'all' && activeCategoryFilter !== ht.id ? 'opacity-30' : ''
                  }`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 min-w-0">
            {holdingTypes.map((ht, idx) => {
              const alloc = categoryAllocations[ht.id];
              const isUsd = ht.defaultCurrency === 'USD';
              const isActive = activeCategoryFilter === ht.id;
              const color = colorForType(ht.id);
              const count = alloc?.count || 0;
              const pct = totalValueIdr > 0 ? ((alloc?.idrValue || 0) / totalValueIdr) * 100 : 0;
              const isLastOdd = holdingTypes.length % 2 === 1 && idx === holdingTypes.length - 1;

              return (
                <button
                  key={ht.id}
                  type="button"
                  onClick={() => setActiveCategoryFilter(isActive ? 'all' : ht.id)}
                  className={`p-3 rounded-[14px] text-left transition-colors cursor-pointer min-w-0 border ${
                    isLastOdd ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    isActive ? 'border-accent bg-accent/10' : 'border-transparent bg-ink/[0.03] hover:bg-ink/[0.06]'
                  } ${count === 0 && !isActive ? 'opacity-60' : ''}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className="w-7 h-7 rounded-[9px] flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5"
                      style={{ backgroundColor: `${color}22`, color }}
                    >
                      {getClassIcon(ht.id)}
                    </span>
                    <span className="text-[11px] font-semibold text-ink-soft tabular-nums">{pct.toFixed(0)}%</span>
                  </span>
                  <span className="block mt-2 text-xs font-medium text-ink-soft truncate">{ht.label}</span>
                  <span className="block text-sm font-semibold text-ink tabular-nums truncate">
                    {isUsd
                      ? hideDigits(formatMasked(alloc?.usdValue || 0, 'USD', isPrivacyMode), isPrivacyMode)
                      : hideDigits(formatMasked(alloc?.idrValue || 0, 'IDR', isPrivacyMode), isPrivacyMode)}
                  </span>
                  <span className="block text-[11px] text-ink-soft tabular-nums truncate">
                    {count} {count === 1 ? 'asset' : 'assets'}
                    {isUsd && <span> · {hideDigits(formatMasked(alloc?.idrValue || 0, 'IDR', isPrivacyMode), isPrivacyMode)}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SPLIT MASTER-DETAIL WORKSPACE */}
      <div className="flex flex-col lg:flex-row gap-4 items-start min-w-0">
        {/* MASTER LIST / TABLE */}
        <section className="rounded-panel bg-sheet p-4 sm:p-5 flex-1 w-full min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[15px] font-semibold text-ink">Holdings</h3>
            <span className="text-xs text-ink-soft tabular-nums">
              {filteredInvestments.length} / {investments.length}
            </span>
          </div>

          {/* Category chips */}
          <div className="flex items-center gap-1.5 pb-3 border-b border-rule overflow-x-auto no-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {categoryTabs.map((tab) => {
              const isActive = activeCategoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveCategoryFilter(tab.id)}
                  className={`px-3 h-8 rounded-full text-xs whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-ink text-paper font-semibold'
                      : 'bg-ink/[0.04] text-ink-soft hover:text-ink font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {filteredInvestments.length === 0 ? (
            <div className="py-10 text-center">
              <TrendingUp className="w-7 h-7 text-ink-soft mx-auto mb-2" />
              <p className="text-sm font-semibold text-ink">No assets in this category</p>
              <p className="text-xs text-ink-soft mt-1">
                Use "Fund Investment" to initialize and fund an investment position.
              </p>
            </div>
          ) : (
            <>
              {/* MOBILE POSITION LIST (< 768px) */}
              <div key={activeCategoryFilter} className="md:hidden divide-y divide-rule">
                {filteredInvestments.map((inv, index) => {
                  const isUsd = inv.currency === 'USD';
                  const effectiveRate =
                    inv.customExchangeRate && inv.customExchangeRate > 0
                      ? inv.customExchangeRate
                      : usdIdrRate;
                  const cost = inv.amountInvested || 0;
                  const current = inv.currentValue || 0;
                  const pnl = current - cost;
                  const pnlPercent = cost > 0 ? (pnl / cost) * 100 : 0;
                  const idrEquivalent = isUsd ? current * effectiveRate : current;
                  const isSelected = selectedAsset?.id === inv.id;
                  const color = colorForType(inv.category);

                  return (
                    <button
                      type="button"
                      key={inv.id}
                      onClick={() => setSelectedAsset(isSelected ? null : inv)}
                      style={staggerStyle(index)}
                      className={`${STAGGER_ITEM} w-full text-left flex items-center gap-3 py-3 px-2 -mx-2 rounded-[14px] transition-colors cursor-pointer min-w-0 ${
                        isSelected ? 'bg-ink/[0.05]' : 'hover:bg-ink/[0.04]'
                      }`}
                    >
                      <span
                        className="w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 [&>svg]:w-4 [&>svg]:h-4"
                        style={{ backgroundColor: `${color}22`, color }}
                      >
                        {getClassIcon(inv.category)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-ink truncate">{inv.name}</span>
                          <span className="text-[10px] font-semibold text-ink-soft px-1.5 h-4 rounded bg-ink/[0.06] flex items-center shrink-0">
                            {inv.currency}
                          </span>
                        </span>
                        <span className="block text-xs text-ink-soft truncate">
                          {[inv.platform, inv.units !== undefined && inv.units !== null ? `${inv.units} u` : '']
                            .filter(Boolean)
                            .join(' · ') || inv.category}
                        </span>
                      </span>
                      <span className="text-right shrink-0 tabular-nums">
                        <span className="block text-sm font-semibold text-ink">
                          {hideDigits(formatMasked(current, inv.currency, isPrivacyMode), isPrivacyMode)}
                        </span>
                        <span className={`block text-xs font-medium ${pnl >= 0 ? 'text-income' : 'text-expense'}`}>
                          {pnlPercent >= 0 ? '+' : ''}
                          {pnlPercent.toFixed(1)}%
                          {isUsd && (
                            <span className="text-ink-soft font-normal"> · ≈ {hideDigits(formatMasked(idrEquivalent, 'IDR', isPrivacyMode), isPrivacyMode)}</span>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* DESKTOP 8-COLUMN COMPACT TABLE (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-rule text-xs text-ink-soft select-none">
                      <th className="py-3 px-3 font-semibold">Asset / Ticker</th>
                      <th className="py-3 px-3 font-semibold">Class</th>
                      <th className="py-3 px-3 font-semibold">Broker</th>
                      <th className="py-3 px-3 font-semibold text-right">Units</th>
                      <th className="py-3 px-3 font-semibold text-right">Cost Basis</th>
                      <th className="py-3 px-3 font-semibold text-right">Market Value</th>
                      <th className="py-3 px-3 font-semibold text-right">Unrealized PnL</th>
                      <th className="py-3 px-3 font-semibold text-center"></th>
                    </tr>
                  </thead>
                  <tbody key={activeCategoryFilter} className="divide-y divide-rule">
                    {filteredInvestments.map((inv, index) => {
                      const isUsd = inv.currency === 'USD';
                      const effectiveRate =
                        inv.customExchangeRate && inv.customExchangeRate > 0
                          ? inv.customExchangeRate
                          : usdIdrRate;
                      const cost = inv.amountInvested || 0;
                      const current = inv.currentValue || 0;
                      const pnl = current - cost;
                      const pnlPercent = cost > 0 ? (pnl / cost) * 100 : 0;
                      const idrEquivalent = isUsd ? current * effectiveRate : current;
                      const isSelected = selectedAsset?.id === inv.id;

                      return (
                        <tr
                          key={inv.id}
                          onClick={() => setSelectedAsset(isSelected ? null : inv)}
                          style={staggerStyle(index)}
                          className={`${STAGGER_ITEM} transition-colors cursor-pointer group ${
                            isSelected
                              ? 'bg-ink/[0.04] '
                              : 'hover:bg-ink/[0.06] '
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-ink group-hover:text-ink transition-colors">
                                {inv.name}
                              </span>
                              <span className="text-xs text-ink-soft">
                                · {inv.currency}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-xs text-ink-soft">
                            {inv.category}
                          </td>

                          <td className="py-3 px-3 text-xs text-ink-soft">
                            {inv.platform || '—'}
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums text-ink">
                            {inv.units !== undefined && inv.units !== null ? inv.units : '—'}
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums text-ink-soft">
                            <span>
                              {hideDigits(formatMasked(cost, inv.currency, isPrivacyMode), isPrivacyMode)}
                            </span>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">
                            <div>
                              <div>{hideDigits(formatMasked(current, inv.currency, isPrivacyMode), isPrivacyMode)}</div>
                              {isUsd && (
                                <div className="text-xs text-ink-soft font-normal">
                                  ≈ {hideDigits(formatMasked(idrEquivalent, 'IDR', isPrivacyMode), isPrivacyMode)}
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums">
                            <div>
                              <span
                                className={`font-semibold ${
                                  pnl >= 0
                                    ? 'text-income '
                                    : 'text-expense '
                                }`}
                              >
                                {pnl >= 0 ? '+' : ''}
                                {hideDigits(formatMasked(pnl, inv.currency, isPrivacyMode), isPrivacyMode)}
                              </span>
                              <span
                                className={`ml-1 text-xs ${
                                  pnl >= 0
                                    ? 'text-income '
                                    : 'text-expense '
                                }`}
                              >
                                ({pnlPercent >= 0 ? '+' : ''}
                                {pnlPercent.toFixed(1)}%)
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center">
                            <ChevronRight className="w-3.5 h-3.5 text-ink-soft group-hover:text-ink inline transition-colors" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* COMPACT DETAIL INSPECTION DRAWER */}
        <AnimatePresence mode="wait">
          {selectedAsset && (
            <motion.div
              key={selectedAsset.id}
              initial={{ opacity: 0, x: 14, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 10, scale: 0.985 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-panel bg-sheet p-4 sm:p-5 w-full lg:w-80 space-y-3.5 shrink-0 lg:sticky lg:top-24"
            >
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-rule">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-ink-soft">
                    Position Details
                  </span>
                  <h3 className="text-lg font-semibold text-ink truncate">
                    {selectedAsset.name}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-ink-soft">
                    <span>{selectedAsset.category}</span>
                    {selectedAsset.platform && (
                      <>
                        <span>·</span>
                        <span>{selectedAsset.platform}</span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => setSelectedAsset(null)}
                  className="w-8 h-8 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] cursor-pointer shrink-0"
                  title="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Financial Telemetry */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-ink/[0.04]">
                  <span className="text-xs font-medium text-ink-soft">Current Value</span>
                  <div className="text-right ">
                    <span className="font-semibold text-ink tabular-nums">
                      {formatMasked(selectedAsset.currentValue || 0, selectedAsset.currency, isPrivacyMode)}
                    </span>
                    {selectedAsset.currency === 'USD' && (
                      <div className="text-xs text-ink-soft tabular-nums">
                        ≈ {formatMasked((selectedAsset.currentValue || 0) * (selectedAsset.customExchangeRate || usdIdrRate), 'IDR', isPrivacyMode)}
                        {selectedAsset.customExchangeRate ? (
                          <span className="text-xs text-ink block ">
                            (FX: Rp {selectedAsset.customExchangeRate.toLocaleString('id-ID')})
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-ink/[0.04]">
                  <span className="text-xs font-medium text-ink-soft">Cost Basis</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMasked(selectedAsset.amountInvested || 0, selectedAsset.currency, isPrivacyMode)}
                  </span>
                </div>

                <div className="flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-ink/[0.04]">
                  <span className="text-xs font-medium text-ink-soft">Unrealized Return</span>
                  {(() => {
                    const cost = selectedAsset.amountInvested || 0;
                    const current = selectedAsset.currentValue || 0;
                    const pnl = current - cost;
                    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
                    return (
                      <div className="text-right ">
                        <span
                          className={`font-semibold tabular-nums ${
                            pnl >= 0 ? 'text-income ' : 'text-expense '
                          }`}
                        >
                          {pnl >= 0 ? '+' : ''}
                          {formatMasked(pnl, selectedAsset.currency, isPrivacyMode)}
                        </span>
                        <div
                          className={`text-xs tabular-nums ${
                            pnl >= 0 ? 'text-income ' : 'text-expense '
                          }`}
                        >
                          {pnlPct >= 0 ? '+' : ''}
                          {pnlPct.toFixed(2)}% ROI
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {selectedAsset.units !== undefined && selectedAsset.units !== null && (
                  <div className="flex items-center justify-between px-3 py-2.5 rounded-[14px] bg-ink/[0.04]">
                    <span className="text-xs font-medium text-ink-soft">Units / Lots</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {selectedAsset.units}
                    </span>
                  </div>
                )}

                {selectedAsset.notes && (
                  <div className="px-2.5 py-2 rounded-[16px] bg-ink/[0.04] text-xs text-ink-soft">
                    <span className="text-xs font-medium text-ink-soft block">Notes</span>
                    <p className="text-xs">"{selectedAsset.notes}"</p>
                  </div>
                )}
              </div>

              {/* Quick Actions inside Drawer */}
              <div className="space-y-1.5 pt-2 border-t border-rule">
                <button
                  onClick={() => {
                    setTransferInitialMode('bank_to_investment');
                    setIsTransferOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 h-10 px-3 rounded-full bg-ink hover:opacity-90 text-paper text-[13px] font-semibold transition-opacity cursor-pointer"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Fund from Bank Account</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => {
                      setEditingInvestment(selectedAsset);
                      setIsAddInvestmentOpen(true);
                    }}
                    className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-ink/[0.04] hover:bg-ink/[0.08] text-ink text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3 text-ink-soft" />
                    <span>Edit Asset</span>
                  </button>

                  <button
                    onClick={() => openDeleteConfirm(selectedAsset)}
                    disabled={isDeleting}
                    className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-expense/10 hover:bg-expense/15 text-expense text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{deletingId === selectedAsset.id ? 'Cancel' : 'Delete'}</span>
                  </button>
                </div>

                {deletingId === selectedAsset.id && (
                  <div className="p-2.5 rounded-[16px] bg-ink/[0.04] space-y-2.5 animate-in fade-in">
                    {selectedAssetRefundAmountIdr > 0 && bankCashAccounts.length > 0 ? (
                      <>
                        {/* Refund Amount Highlight */}
                        <div className="flex items-center justify-between px-2.5 py-2 rounded-[14px] bg-income/10">
                          <div className="min-w-0">
                            <span className="text-xs font-medium text-ink block">
                              Refund Amount
                            </span>
                            <span className="text-xs text-ink-soft block">
                              {selectedAssetFundingTxs.length > 0
                                ? `From ${selectedAssetFundingTxs.length} funding ${selectedAssetFundingTxs.length === 1 ? 'transaction' : 'transactions'}`
                                : 'Based on asset value (IDR)'}
                            </span>
                          </div>
                          <strong className=" text-xs font-semibold tabular-nums text-income shrink-0 ml-2">
                            +{formatMasked(selectedAssetRefundAmountIdr, 'IDR', isPrivacyMode)}
                          </strong>
                        </div>

                        {/* Manual Refund Target Account Selector */}
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-ink flex items-center gap-1">
                            <Wallet className="w-3 h-3 text-ink-soft" />
                            <span>Refund Target Account</span>
                          </label>
                          <select
                            value={refundAccountId}
                            disabled={isDeleting}
                            onChange={(e) => setRefundAccountId(e.target.value)}
                            className="w-full h-10 bg-sheet border border-transparent focus:border-accent rounded-[12px] px-3 text-xs font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
                          >
                            {bankCashAccounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name} — {formatMasked(acc.balance, 'IDR', isPrivacyMode)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <button
                            type="button"
                            disabled={isDeleting || !refundAccountId}
                            onClick={() => handleDelete(selectedAsset.id, true)}
                            className="w-full py-1.5 px-3 rounded-full bg-income hover:opacity-90 text-on-accent text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting
                              ? 'Refunding...'
                              : `Delete & Refund ${formatMasked(selectedAssetRefundAmountIdr, 'IDR', isPrivacyMode)}`}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDelete(selectedAsset.id, false)}
                            className="w-full py-1.5 px-3 rounded-full bg-expense/10 hover:bg-expense/20 text-expense border border-rule text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Delete Asset Only
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-ink-soft">
                          Delete this asset?
                        </span>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDelete(selectedAsset.id, false)}
                          className="py-1 px-3 rounded-full bg-expense hover:opacity-90 text-on-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
