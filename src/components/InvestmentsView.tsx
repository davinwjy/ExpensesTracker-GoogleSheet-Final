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
import { formatIdr, formatMasked } from '../lib/formatters';
import { Investment } from '../types';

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

  return (
    <div className="space-y-6 animate-in fade-in pb-12 min-w-0">
      {/* HEADER & CTAs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="sr-only">
              Investment Portfolio
            </h2>
            <span className="text-[13px] text-ink-soft">
              {investments.length} assets
            </span>
          </div>
          <p className="sr-only">
            Stocks, mutual funds, crypto, and cash equivalents
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            onClick={() => setIsHoldingTypesModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-control bg-sheet hover:bg-ink/[0.06] text-ink text-xs font-medium border border-rule transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-ink shrink-0" />
            <span className="truncate">Add Asset Types</span>
          </button>

          <button
            onClick={() => {
              setTransferInitialMode('bank_to_investment');
              setIsTransferOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-control bg-accent hover:opacity-90 text-on-accent font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Fund Investment</span>
          </button>
        </div>
      </div>

      {/* PORTFOLIO TOTAL SUMMARY STRIP */}
      <div className="p-3 sm:p-3.5 rounded-panel border border-accent/30 min-w-0">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-y-2 md:gap-y-0">
          {/* Total Market Value */}
          <div className="col-span-2 md:col-span-1 pb-2 md:pb-0 md:pr-4 border-b md:border-b-0 md:border-r border-accent/30 flex items-center justify-between md:block gap-2 min-w-0">
            <div className="min-w-0">
              <span className="text-xs font-medium text-ink block truncate">
                Total Market Value
              </span>
              <span className={`text-xs text-ink-soft tabular-nums block truncate md:hidden ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                ≈ {formatMasked(totalValueUsd, 'USD', isPrivacyMode)}
              </span>
            </div>
            <p className={`text-base sm:text-lg font-semibold text-ink tabular-nums md:mt-0.5 shrink-0 ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalValueIdr, 'IDR', isPrivacyMode)}
            </p>
            <span className={`hidden md:block text-xs text-ink-soft tabular-nums mt-0.5 truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              ≈ {formatMasked(totalValueUsd, 'USD', isPrivacyMode)}
            </span>
          </div>

          {/* Cost Basis */}
          <div className="pr-3 md:px-4 border-r border-rule min-w-0">
            <span className="text-xs font-medium text-ink-soft block truncate">
              Cost Basis
            </span>
            <p className={`text-sm sm:text-base font-semibold text-ink tabular-nums mt-0.5 truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
              {formatMasked(totalInvestedIdr, 'IDR', isPrivacyMode)}
            </p>
            <span className="hidden md:block text-xs text-ink-soft mt-0.5 truncate">
              Deployed capital
            </span>
          </div>

          {/* Unrealized Return (PnL) */}
          <div className="pl-3 md:pl-4 min-w-0">
            <div className="flex items-center justify-between gap-1.5 text-xs">
              <span className="font-medium text-ink-soft truncate">
                Unrealized PnL
              </span>
              <span
                className={`md:hidden font-semibold tabular-nums shrink-0 ${
                  totalPnlIdr >= 0 ? 'text-income ' : 'text-expense '
                }`}
              >
                {totalPnlPercent >= 0 ? '+' : ''}
                {totalPnlPercent.toFixed(1)}%
              </span>
            </div>
            <p
              className={`text-sm sm:text-base font-semibold tabular-nums mt-0.5 truncate ${
                totalPnlIdr >= 0 ? 'text-income ' : 'text-expense '
              } ${isPrivacyMode ? 'privacy-blur' : ''}`}
            >
              {totalPnlIdr >= 0 ? '+' : ''}
              {formatMasked(totalPnlIdr, 'IDR', isPrivacyMode)}
            </p>
            <span
              className={`hidden md:block text-xs font-medium tabular-nums mt-0.5 truncate ${
                totalPnlIdr >= 0 ? 'text-income ' : 'text-expense '
              }`}
            >
              {totalPnlPercent >= 0 ? '+' : ''}
              {totalPnlPercent.toFixed(2)}% ROI
            </span>
          </div>
        </div>
      </div>

      {/* COMPACT ASSET CLASS BREAKDOWN (SINGLE HAIRLINE-DIVIDED GRID) */}
      {holdingTypes.length > 0 && (
        <div className="border-t border-rule pt-6 overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2 px-3.5 py-1.5 sm:px-4 border-b border-rule">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-ink truncate">
                Holdings by Class
              </span>
              <span className="text-xs text-ink-soft shrink-0">
                · {investments.length}
              </span>
            </div>
            {activeCategoryFilter !== 'all' ? (
              <button
                onClick={() => setActiveCategoryFilter('all')}
                className="text-xs font-medium text-ink hover:underline cursor-pointer shrink-0"
              >
                Show all
              </button>
            ) : (
              <span className="text-xs text-ink-soft shrink-0">
                Tap to filter
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-ink/[0.04]">
            {holdingTypes.map((ht, idx) => {
              const alloc = categoryAllocations[ht.id];
              const isUsd = ht.defaultCurrency === 'USD';
              const isActive = activeCategoryFilter === ht.id;
              const isLastOddMobile =
                holdingTypes.length % 2 === 1 && idx === holdingTypes.length - 1;
              const BADGE_HEX: Record<string, string> = { emerald: '#4a8f6b', blue: '#4f7cac', purple: '#7d6ba8', amber: '#b7791f', teal: '#3e9099', rose: '#b5607a', indigo: '#5b6fa8' };
              const badgeColor = BADGE_HEX[ht.badgeColor || ''] || ht.badgeColor || '#4f7cac';

              return (
                <button
                  key={ht.id}
                  type="button"
                  onClick={() => setActiveCategoryFilter(isActive ? 'all' : ht.id)}
                  className={`px-3 py-2 text-left transition-colors cursor-pointer min-w-0 ${
                    isLastOddMobile ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    isActive
                      ? 'bg-accent/90 '
                      : 'bg-sheet hover:bg-ink/[0.06] '
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 text-xs mb-0.5">
                    <span
                      className="font-semibold flex items-center gap-1 truncate"
                      style={{ color: badgeColor }}
                    >
                      {getClassIcon(ht.id)}
                      <span className="truncate">{ht.label}</span>
                    </span>
                    <span className="text-ink-soft shrink-0 tabular-nums">
                      {alloc?.count || 0}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                    <span className={`text-xs font-semibold text-ink tabular-nums truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                      {isUsd
                        ? formatMasked(alloc?.usdValue || 0, 'USD', isPrivacyMode)
                        : formatMasked(alloc?.idrValue || 0, 'IDR', isPrivacyMode)}
                    </span>
                    {isUsd && (
                      <span className={`text-xs tabular-nums text-ink-soft truncate ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                        {formatMasked(alloc?.idrValue || 0, 'IDR', isPrivacyMode)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SPLIT MASTER-DETAIL WORKSPACE */}
      <div className="flex flex-col lg:flex-row gap-3 items-start min-w-0">
        {/* MASTER LIST / TABLE WITH INTEGRATED FILTER STRIP */}
        <div className="border-t border-rule pt-6 flex-1 w-full min-w-0 overflow-hidden">
          {/* Integrated Scrollable Category Tabs */}
          <div className="flex items-center gap-1 px-3 py-2 border-b border-rule overflow-x-auto no-scrollbar">
            {categoryTabs.map((tab) => {
              const isActive = activeCategoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveCategoryFilter(tab.id)}
                  className={`relative px-2.5 py-1 rounded-control text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'text-ink font-semibold'
                      : 'text-ink-soft hover:text-ink hover:bg-ink/[0.06] '
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="investment-category-filter-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-control bg-accent/10 border border-accent/30 pointer-events-none"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {filteredInvestments.length === 0 ? (
            <div className="p-7 text-center ">
              <TrendingUp className="w-6 h-6 text-ink-soft mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-ink">No assets in this category</p>
              <p className="text-xs text-ink-soft mt-0.5">
                Use "Fund Investment" to initialize and fund an investment position.
              </p>
            </div>
          ) : (
            <>
              {/* MOBILE COMPACT POSITION LIST (< 768px) */}
              <div className="md:hidden divide-y divide-rule">
                {filteredInvestments.map((inv) => {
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
                    <div
                      key={inv.id}
                      onClick={() => setSelectedAsset(isSelected ? null : inv)}
                      className={`px-3.5 py-2.5 transition-colors cursor-pointer space-y-1 ${
                        isSelected
                          ? 'bg-ink/[0.04] '
                          : 'hover:bg-ink/[0.06] '
                      }`}
                    >
                      {/* Line 1: Name + Currency & Market Value */}
                      <div className="flex items-start justify-between gap-2.5 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[13px] font-semibold text-ink truncate">
                              {inv.name}
                            </span>
                            <span className="text-xs text-ink-soft shrink-0">
                              · {inv.currency}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-ink-soft truncate">
                            <span className="truncate">{inv.category}</span>
                            {inv.platform && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{inv.platform}</span>
                              </>
                            )}
                            {inv.units !== undefined && inv.units !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums shrink-0">{inv.units} u</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className={`text-right shrink-0 tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                          <div className="text-[13px] font-semibold text-ink">
                            {formatMasked(current, inv.currency, isPrivacyMode)}
                          </div>
                          {isUsd && (
                            <div className="text-xs text-ink-soft">
                              ≈ {formatMasked(idrEquivalent, 'IDR', isPrivacyMode)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Line 2: Cost & Return */}
                      <div className="flex items-center justify-between gap-2 text-xs ">
                        <div className="min-w-0 truncate text-ink-soft">
                          <span>Cost </span>
                          <span className={`font-medium text-ink tabular-nums ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                            {formatMasked(cost, inv.currency, isPrivacyMode)}
                          </span>
                        </div>

                        <span
                          className={`font-semibold tabular-nums shrink-0 ${
                            pnl >= 0
                              ? 'text-income '
                              : 'text-expense '
                          } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                        >
                          {pnl >= 0 ? '+' : ''}
                          {formatMasked(pnl, inv.currency, isPrivacyMode)} ({pnlPercent >= 0 ? '+' : ''}
                          {pnlPercent.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* DESKTOP 8-COLUMN COMPACT TABLE (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-rule bg-ink/[0.04] text-xs text-ink-soft select-none">
                      <th className="py-2 px-3 font-semibold">Asset / Ticker</th>
                      <th className="py-2 px-3 font-semibold">Class</th>
                      <th className="py-2 px-3 font-semibold">Broker</th>
                      <th className="py-2 px-3 font-semibold text-right">Units</th>
                      <th className="py-2 px-3 font-semibold text-right">Cost Basis</th>
                      <th className="py-2 px-3 font-semibold text-right">Market Value</th>
                      <th className="py-2 px-3 font-semibold text-right">Unrealized PnL</th>
                      <th className="py-2 px-3 font-semibold text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {filteredInvestments.map((inv) => {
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
                          className={`transition-colors cursor-pointer group ${
                            isSelected
                              ? 'bg-ink/[0.04] '
                              : 'hover:bg-ink/[0.06] '
                          }`}
                        >
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-ink group-hover:text-ink transition-colors">
                                {inv.name}
                              </span>
                              <span className="text-xs text-ink-soft">
                                · {inv.currency}
                              </span>
                            </div>
                          </td>

                          <td className="py-2 px-3 text-xs text-ink-soft">
                            {inv.category}
                          </td>

                          <td className="py-2 px-3 text-xs text-ink-soft">
                            {inv.platform || '—'}
                          </td>

                          <td className="py-2 px-3 text-right tabular-nums text-ink">
                            {inv.units !== undefined && inv.units !== null ? inv.units : '—'}
                          </td>

                          <td className="py-2 px-3 text-right tabular-nums text-ink-soft">
                            <span className={isPrivacyMode ? 'privacy-blur' : ''}>
                              {formatMasked(cost, inv.currency, isPrivacyMode)}
                            </span>
                          </td>

                          <td className="py-2 px-3 text-right tabular-nums font-semibold text-ink">
                            <div className={isPrivacyMode ? 'privacy-blur' : ''}>
                              <div>{formatMasked(current, inv.currency, isPrivacyMode)}</div>
                              {isUsd && (
                                <div className="text-xs text-ink-soft font-normal">
                                  ≈ {formatMasked(idrEquivalent, 'IDR', isPrivacyMode)}
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-2 px-3 text-right tabular-nums">
                            <div className={isPrivacyMode ? 'privacy-blur' : ''}>
                              <span
                                className={`font-semibold ${
                                  pnl >= 0
                                    ? 'text-income '
                                    : 'text-expense '
                                }`}
                              >
                                {pnl >= 0 ? '+' : ''}
                                {formatMasked(pnl, inv.currency, isPrivacyMode)}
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

                          <td className="py-2 px-3 text-center">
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
        </div>

        {/* COMPACT DETAIL INSPECTION DRAWER */}
        <AnimatePresence mode="wait">
          {selectedAsset && (
            <motion.div
              key={selectedAsset.id}
              initial={{ opacity: 0, x: 14, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 10, scale: 0.985 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="border-t border-rule pt-6 w-full lg:w-80 space-y-3 shrink-0"
            >
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-rule">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-ink-soft">
                    Position Details
                  </span>
                  <h3 className="font-serif text-lg font-semibold text-ink truncate">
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
                  className="p-1 text-ink-soft hover:text-ink rounded-control hover:bg-ink/[0.06] cursor-pointer shrink-0"
                  title="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Financial Telemetry */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-ink/[0.04] border border-rule">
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

                <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-ink/[0.04] border border-rule">
                  <span className="text-xs font-medium text-ink-soft">Cost Basis</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatMasked(selectedAsset.amountInvested || 0, selectedAsset.currency, isPrivacyMode)}
                  </span>
                </div>

                <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-ink/[0.04] border border-rule">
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
                  <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-ink/[0.04] border border-rule">
                    <span className="text-xs font-medium text-ink-soft">Units / Lots</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {selectedAsset.units}
                    </span>
                  </div>
                )}

                {selectedAsset.notes && (
                  <div className="px-2.5 py-2 rounded-control bg-ink/[0.04] border border-rule text-xs text-ink-soft">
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
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-control bg-accent hover:opacity-90 text-on-accent text-xs font-semibold transition-colors cursor-pointer"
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
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-control bg-ink/[0.04] hover:bg-ink/10 text-ink text-xs font-medium border border-rule transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3 text-ink-soft" />
                    <span>Edit Asset</span>
                  </button>

                  <button
                    onClick={() => openDeleteConfirm(selectedAsset)}
                    disabled={isDeleting}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-control bg-ink/[0.04] hover:bg-expense/10 text-expense text-xs font-medium border border-rule transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{deletingId === selectedAsset.id ? 'Cancel' : 'Delete'}</span>
                  </button>
                </div>

                {deletingId === selectedAsset.id && (
                  <div className="p-2.5 rounded-control bg-ink/[0.04] border border-rule space-y-2.5 animate-in fade-in">
                    {selectedAssetRefundAmountIdr > 0 && bankCashAccounts.length > 0 ? (
                      <>
                        {/* Refund Amount Highlight */}
                        <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-income/10 border border-rule">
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
                            className="w-full h-8.5 bg-sheet border border-rule focus:border-rule rounded-control px-2 text-xs font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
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
                            className="w-full py-1.5 px-2.5 rounded-control bg-income hover:opacity-90 text-on-accent text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting
                              ? 'Refunding...'
                              : `Delete & Refund ${formatMasked(selectedAssetRefundAmountIdr, 'IDR', isPrivacyMode)}`}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDelete(selectedAsset.id, false)}
                            className="w-full py-1.5 px-2.5 rounded-control bg-expense/10 hover:bg-expense/20 text-expense border border-rule text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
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
                          className="py-1 px-2.5 rounded-control bg-expense hover:opacity-90 text-on-accent text-xs font-semibold cursor-pointer disabled:opacity-50"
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
