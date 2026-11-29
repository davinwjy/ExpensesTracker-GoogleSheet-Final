import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  TrendingUp,
  RotateCcw,
  AlertCircle,
  Trash2,
  Layers,
  FileText,
  Loader2,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { InvestmentCategory } from '../../types';
import { formatIdr, formatUsd } from '../../lib/formatters';

const DEFAULT_INVESTMENT_CATEGORIES: { id: InvestmentCategory; label: string; defaultCurrency: 'IDR' | 'USD'; example: string }[] = [
  { id: 'Saham', label: 'Indonesian Stocks (Saham)', defaultCurrency: 'IDR', example: 'e.g. BBCA, BBRI, ASII' },
  { id: 'RDPU', label: 'Money Market (RDPU)', defaultCurrency: 'IDR', example: 'e.g. Sucorinvest Stable Fund' },
  { id: 'Bitcoin', label: 'Crypto (Bitcoin)', defaultCurrency: 'IDR', example: 'e.g. Cold storage, Indodax, Pintu' },
  { id: 'ETF USA', label: 'US Stocks & ETFs', defaultCurrency: 'USD', example: 'e.g. VOO, QQQ, SCHD, SPY' },
  { id: 'USD', label: 'USD Holdings & Cash', defaultCurrency: 'USD', example: 'e.g. Wise USD balance, Broker cash' },
];

export const InvestmentModal: React.FC = () => {
  const {
    isAddInvestmentOpen,
    setIsAddInvestmentOpen,
    editingInvestment,
    setEditingInvestment,
    accounts,
    transactions,
    holdingTypes,
    setIsHoldingTypesModalOpen,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    usdIdrRate,
    showNotification,
  } = useFinance();

  const [category, setCategory] = useState<InvestmentCategory>('Saham');
  const [currency, setCurrency] = useState<'IDR' | 'USD'>('IDR');
  const [customExchangeRate, setCustomExchangeRate] = useState<string>('');
  const [name, setName] = useState('');
  const [amountInvested, setAmountInvested] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [units, setUnits] = useState('');
  const [platform, setPlatform] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [refundAccountId, setRefundAccountId] = useState<string>('');

  const bankCashAccounts = React.useMemo(
    () => accounts.filter((a) => a.type === 'bank' || a.type === 'cash'),
    [accounts]
  );

  const categoriesList = React.useMemo(
    () =>
      holdingTypes && holdingTypes.length > 0
        ? holdingTypes.map((h) => ({
            id: h.id,
            label: h.label,
            defaultCurrency: h.defaultCurrency,
            example: h.example || `e.g. ${h.label}`,
          }))
        : DEFAULT_INVESTMENT_CATEGORIES,
    [holdingTypes]
  );

  const selectedCategoryMeta = categoriesList.find((c) => c.id === category) || {
    id: category,
    label: category,
    defaultCurrency: currency,
    example: '',
  };
  const isUsd = currency === 'USD';
  const effectiveRate = isUsd
    ? (Number(customExchangeRate) > 0 ? Number(customExchangeRate) : usdIdrRate)
    : usdIdrRate;

  const wasOpenRef = React.useRef(false);
  const lastEditingInvestmentIdRef = React.useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isAddInvestmentOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentEditingId = editingInvestment ? editingInvestment.id : null;
      const isEditingInvestmentChanged = currentEditingId !== lastEditingInvestmentIdRef.current;

      if (isFreshOpen || isEditingInvestmentChanged) {
        setIsSubmitting(false);
        wasOpenRef.current = true;
        lastEditingInvestmentIdRef.current = currentEditingId;

        if (editingInvestment) {
          setCategory(editingInvestment.category);
          const matched = categoriesList.find((c) => c.id === editingInvestment.category);
          const resolvedCurrency = matched ? matched.defaultCurrency : ((editingInvestment.category === 'ETF USA' || editingInvestment.category === 'USD') ? 'USD' : 'IDR');
          setCurrency(resolvedCurrency);
          setCustomExchangeRate(editingInvestment.customExchangeRate ? editingInvestment.customExchangeRate.toString() : '');
          setName(editingInvestment.name);
          setAmountInvested(editingInvestment.amountInvested.toString());
          setCurrentValue(editingInvestment.currentValue.toString());
          setUnits(editingInvestment.units !== undefined ? editingInvestment.units.toString() : '');
          setPlatform(editingInvestment.platform || '');
          setNotes(editingInvestment.notes || '');
        } else {
          resetFields();
        }
        setError('');
        setConfirmDelete(false);
      }
    } else {
      wasOpenRef.current = false;
      lastEditingInvestmentIdRef.current = undefined;
    }
  }, [isAddInvestmentOpen, editingInvestment, categoriesList]);

  const resetFields = () => {
    setIsSubmitting(false);
    setCategory('Saham');
    setCurrency('IDR');
    setCustomExchangeRate('');
    setName('');
    setAmountInvested('');
    setCurrentValue('');
    setUnits('');
    setPlatform('');
    setNotes('');
    setError('');
  };

  const handleClose = () => {
    resetFields();
    setEditingInvestment(null);
    setIsAddInvestmentOpen(false);
  };

  const handleCategoryChange = (newCat: InvestmentCategory) => {
    setCategory(newCat);
    const matched = categoriesList.find((c) => c.id === newCat);
    const resolvedCurrency = matched ? matched.defaultCurrency : ((newCat === 'ETF USA' || newCat === 'USD') ? 'USD' : 'IDR');
    setCurrency(resolvedCurrency);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter an investment name or ticker');
      return;
    }

    const parsedInvested = Number(amountInvested);
    if (isNaN(parsedInvested) || parsedInvested < 0) {
      setError('Please enter a valid invested amount');
      return;
    }

    const parsedCurrent = currentValue !== '' ? Number(currentValue) : parsedInvested;
    if (isNaN(parsedCurrent) || parsedCurrent < 0) {
      setError('Please enter a valid current value');
      return;
    }

    const parsedCustomRate = isUsd && customExchangeRate && !isNaN(Number(customExchangeRate)) && Number(customExchangeRate) > 0
      ? Number(customExchangeRate)
      : undefined;

    const matched = categoriesList.find((c) => c.id === category);
    const resolvedCurrency: 'IDR' | 'USD' = matched ? matched.defaultCurrency : ((category === 'ETF USA' || category === 'USD') ? 'USD' : 'IDR');

    setIsSubmitting(true);
    try {
      if (editingInvestment) {
        await updateInvestment(editingInvestment.id, {
          name: name.trim(),
          category,
          currency: resolvedCurrency,
          amountInvested: parsedInvested,
          currentValue: parsedCurrent,
          customExchangeRate: parsedCustomRate,
          units: units ? Number(units) : undefined,
          platform: platform.trim() || undefined,
          notes: notes.trim() || undefined,
        });
        showNotification({
          type: 'success',
          title: 'Holding Updated',
          accountName: name.trim(),
        });
      } else {
        await addInvestment({
          name: name.trim(),
          category,
          currency: resolvedCurrency,
          amountInvested: parsedInvested,
          currentValue: parsedCurrent,
          customExchangeRate: parsedCustomRate,
          units: units ? Number(units) : undefined,
          platform: platform.trim() || undefined,
          notes: notes.trim() || undefined,
        });
        showNotification({
          type: 'success',
          title: 'Holding Added',
          accountName: name.trim(),
          amount: resolvedCurrency === 'IDR' ? parsedInvested : Math.round(parsedInvested * (parsedCustomRate || usdIdrRate)),
        });
      }

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save investment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const linkedFundingTxs = editingInvestment
    ? transactions.filter(
        (t) => t.type === 'bank_to_investment' && t.toInvestmentId === editingInvestment.id
      )
    : [];
  const linkedFundingTotalIdr = linkedFundingTxs.reduce((sum, t) => sum + (t.amount || 0), 0);
  const fallbackAssetIdr = editingInvestment
    ? editingInvestment.currency === 'USD'
      ? Math.round(
          (editingInvestment.currentValue || editingInvestment.amountInvested || 0) *
            (editingInvestment.customExchangeRate || usdIdrRate || 15850)
        )
      : Math.round(editingInvestment.currentValue || editingInvestment.amountInvested || 0)
    : 0;
  const refundAmountIdr = linkedFundingTotalIdr > 0 ? linkedFundingTotalIdr : fallbackAssetIdr;
  const canRefundToBank = refundAmountIdr > 0 && bankCashAccounts.length > 0;

  const toggleConfirmDelete = () => {
    if (confirmDelete) {
      setConfirmDelete(false);
      return;
    }
    const preferredAccountId = linkedFundingTxs[0]?.accountId;
    const defaultAccountId =
      (preferredAccountId && bankCashAccounts.some((a) => a.id === preferredAccountId)
        ? preferredAccountId
        : bankCashAccounts[0]?.id) || '';
    setRefundAccountId(defaultAccountId);
    setConfirmDelete(true);
  };

  const handleDelete = async (refundToBank: boolean = false) => {
    if (!editingInvestment) return;
    const targetName = editingInvestment.name;
    const refundTotal = refundToBank ? refundAmountIdr : 0;
    const targetBankAcc = refundToBank
      ? bankCashAccounts.find((a) => a.id === refundAccountId)
      : undefined;
    setIsSubmitting(true);
    try {
      await deleteInvestment(editingInvestment.id, {
        refundToBank,
        refundAccountId: refundToBank ? refundAccountId : undefined,
        refundAmountIdr: refundToBank && refundTotal > 0 ? refundTotal : undefined,
      });
      showNotification({
        type: refundToBank && refundTotal > 0 ? 'success' : 'info',
        title: refundToBank && refundTotal > 0 ? 'Holding Deleted & Refunded' : 'Holding Removed',
        message:
          refundToBank && refundTotal > 0
            ? `Refunded ${formatIdr(refundTotal)} to ${targetBankAcc?.name || 'selected account'}`
            : undefined,
        amount: refundToBank && refundTotal > 0 ? refundTotal : undefined,
        accountName: targetBankAcc?.name || targetName,
      });
      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete investment');
      setIsSubmitting(false);
    }
  };

  const invNumber = Number(amountInvested) || 0;
  const curNumber = currentValue !== '' ? Number(currentValue) : invNumber;
  const pnl = curNumber - invNumber;
  const pnlPercent = invNumber > 0 ? (pnl / invNumber) * 100 : 0;

  if (!isAddInvestmentOpen || !editingInvestment) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-black/60 transition-opacity"
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] sm:max-h-[86vh] z-10 overflow-hidden animate-in slide-in-from-bottom-5 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        {/* Mobile Drag Handle */}
        <div className="sm:hidden flex justify-center pt-1.5 pb-0.5 shrink-0">
          <div className="w-8 h-1 rounded-full bg-ink/10" />
        </div>

        {/* Compact Header */}
        <div className="flex items-center justify-between px-4 pt-2.5 pb-2 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 className="font-serif text-lg font-semibold text-ink truncate">
              Edit Investment Holding
            </h3>
            <p className="text-xs text-ink-soft truncate">
              Update valuation, cost basis, and broker details
            </p>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={resetFields}
              disabled={isSubmitting}
              title="Reset form"
              className="w-7 h-7 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/[0.06] transition-colors cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label="Close modal"
              className="w-7 h-7 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/[0.06] transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="investment-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-3.5 space-y-2.5 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-control bg-expense/10 border border-rule text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Category Selector */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Layers className="w-3 h-3 text-ink-soft" />
                <span>Asset Class</span>
              </label>
              <button
                type="button"
                onClick={() => setIsHoldingTypesModalOpen(true)}
                className="text-xs font-medium text-ink hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Layers className="w-3 h-3" />
                <span>Manage</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1 p-0.5 bg-ink/[0.04] rounded-control border border-rule">
              {categoriesList.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleCategoryChange(cat.id)}
                  className={`py-1 px-2 rounded-control text-center whitespace-nowrap transition-all cursor-pointer flex-1 min-w-[68px] ${
                    category === cat.id
                      ? 'bg-sheet text-ink border border-rule font-semibold'
                      : 'text-ink-soft hover:text-ink border border-transparent'
                  }`}
                >
                  <span className="block text-xs leading-tight">{cat.id}</span>
                  <span className="block text-xs opacity-70 leading-tight">
                    {cat.defaultCurrency}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Asset Name / Ticker */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink flex items-center gap-1">
              <TrendingUp className="w-3 h-3 text-ink-soft" />
              <span>Asset Name / Ticker</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={selectedCategoryMeta.example}
              className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs font-medium text-ink placeholder:text-ink-soft focus:outline-none"
              required
              autoFocus
            />
          </div>

          {/* Hero Principal & Market Valuation Card */}
          <div className="p-2.5 rounded-panel bg-ink/[0.04] border border-rule space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink">
                  Cost Basis ({isUsd ? 'USD' : 'IDR'})
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                    {isUsd ? '$' : 'Rp'}
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={amountInvested}
                    onChange={(e) => setAmountInvested(e.target.value)}
                    placeholder={isUsd ? '100.00' : '1,000,000'}
                    className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control pl-7.5 pr-2 text-xs font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-ink">
                  Market Value ({isUsd ? 'USD' : 'IDR'})
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                    {isUsd ? '$' : 'Rp'}
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={currentValue}
                    onChange={(e) => setCurrentValue(e.target.value)}
                    placeholder={amountInvested || (isUsd ? '100.00' : '1,000,000')}
                    className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control pl-7.5 pr-2 text-xs font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Live PnL Preview */}
            {invNumber > 0 && (
              <div className="px-2.5 py-1.5 bg-sheet rounded-control border border-rule flex flex-wrap items-center justify-between text-xs gap-1.5">
                <div>
                  <span className="text-ink-soft">PnL: </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      pnl >= 0
                        ? 'text-income '
                        : 'text-expense '
                    }`}
                  >
                    {pnl >= 0 ? '+' : ''}
                    {isUsd ? formatUsd(pnl) : formatIdr(pnl)} ({pnlPercent >= 0 ? '+' : ''}
                    {pnlPercent.toFixed(2)}%)
                  </span>
                </div>
                {isUsd && (
                  <div className="text-ink-soft">
                    IDR:{' '}
                    <strong className="text-ink tabular-nums">
                      {formatIdr(curNumber * effectiveRate)}
                    </strong>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Custom Broker Exchange Rate (Only shown when currency is USD) */}
          {isUsd && (
            <div className="p-2.5 rounded-panel bg-accent/50 border border-accent/30 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-ink">
                  Broker FX Rate (IDR/USD)
                </label>
                <span className="text-xs text-ink-soft ">
                  Spot: {formatIdr(usdIdrRate)}
                </span>
              </div>
              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                  Rp
                </span>
                <input
                  type="number"
                  step="any"
                  value={customExchangeRate}
                  onChange={(e) => setCustomExchangeRate(e.target.value)}
                  placeholder={usdIdrRate.toString()}
                  className="w-full h-8.5 bg-sheet border border-rule focus:border-accent rounded-control pl-7.5 pr-2.5 text-xs font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
                />
              </div>
            </div>
          )}

          {/* Units & Platform */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink">
                Units (Optional)
              </label>
              <input
                type="number"
                step="any"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                placeholder={category === 'Bitcoin' ? '0.015' : '10'}
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink">
                Platform (Optional)
              </label>
              <input
                type="text"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                placeholder="GoTrade, Bibit..."
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs text-ink placeholder:text-ink-soft focus:outline-none"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink flex items-center gap-1">
              <FileText className="w-3 h-3 text-ink-soft" />
              <span>Note (Optional)</span>
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Monthly DCA, long-term hold..."
              className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs text-ink placeholder:text-ink-soft focus:outline-none"
            />
          </div>
        </form>

        {/* Inline Delete Confirmation Panel with Refund Amount & Target Account Picker */}
        {editingInvestment && confirmDelete && canRefundToBank && (
          <div className="shrink-0 mx-4 mb-2 p-2.5 rounded-control bg-ink/[0.04] border border-rule space-y-2.5 animate-in fade-in">
            {/* Refund Amount Readout */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-control bg-income/10 border border-rule">
              <div className="min-w-0">
                <span className="text-xs font-medium text-ink block">
                  Refund Amount
                </span>
                <span className="text-xs text-ink-soft block">
                  {linkedFundingTxs.length > 0
                    ? `From ${linkedFundingTxs.length} linked funding ${linkedFundingTxs.length === 1 ? 'transaction' : 'transactions'}`
                    : 'Based on asset value (IDR)'}
                </span>
              </div>
              <strong className=" text-xs font-semibold tabular-nums text-income shrink-0 ml-2">
                +{formatIdr(refundAmountIdr)}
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
                disabled={isSubmitting}
                onChange={(e) => setRefundAccountId(e.target.value)}
                className="w-full h-8.5 bg-sheet border border-rule focus:border-rule rounded-control px-2 text-xs font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
              >
                {bankCashAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — {formatIdr(acc.balance)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleDelete(true)}
                disabled={isSubmitting || !refundAccountId}
                className="h-7 px-2.5 rounded-control bg-income hover:opacity-90 text-xs font-semibold text-on-accent cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Refunding...' : `Delete & Refund ${formatIdr(refundAmountIdr)}`}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(false)}
                disabled={isSubmitting}
                className="h-7 px-2.5 rounded-control bg-expense/10 hover:opacity-90 text-expense hover:text-ink border border-rule text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Delete Asset Only
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={isSubmitting}
                className="h-7 px-2 text-xs font-medium text-ink-soft hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Compact Footer */}
        <div className="shrink-0 px-4 py-2.5 bg-ink/[0.04] border-t border-rule flex items-center justify-between gap-2">
          {editingInvestment ? (
            confirmDelete && !canRefundToBank ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleDelete(false)}
                  disabled={isSubmitting}
                  className="h-8 px-2.5 rounded-control bg-expense text-xs font-semibold text-on-accent hover:opacity-90 cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-8 px-2 text-xs font-medium text-ink-soft hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={toggleConfirmDelete}
                className="h-8 px-2.5 flex items-center gap-1 text-xs font-medium text-expense hover:bg-expense/10 rounded-control cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmDelete ? 'Cancel' : 'Delete'}</span>
              </button>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="h-8 px-3 rounded-control text-xs font-medium text-ink-soft hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="investment-modal-form"
              disabled={isSubmitting}
              className="h-8 px-3.5 rounded-control text-xs font-semibold flex items-center justify-center gap-1.5 bg-accent hover:opacity-90 text-on-accent cursor-pointer disabled:opacity-50 transition-all"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
