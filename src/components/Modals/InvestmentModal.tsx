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
import { formatIdr } from '../../lib/formatters';
import { currencySymbol, formatMoney, getIdrRate, holdingIdrRate, isForeignCurrency, normalizeCurrency } from '../../lib/currency';
import { symbolPad } from '../../lib/ui';
import { isSaleTransaction } from '../../lib/investmentSale';
import { isMultiCurrencyClass } from '../../lib/holdingTypes';
import { SheetGrabber } from '../SheetGrabber';

const DEFAULT_INVESTMENT_CATEGORIES: { id: InvestmentCategory; label: string; defaultCurrency: string; multiCurrency?: boolean; example: string }[] = [
  { id: 'Saham', label: 'Indonesian Stocks (Saham)', defaultCurrency: 'IDR', example: 'e.g. BBCA, BBRI, ASII' },
  { id: 'RDPU', label: 'Money Market (RDPU)', defaultCurrency: 'IDR', example: 'e.g. Sucorinvest Stable Fund' },
  { id: 'Bitcoin', label: 'Crypto (Bitcoin)', defaultCurrency: 'IDR', example: 'e.g. Cold storage, Indodax, Pintu' },
  { id: 'ETF USA', label: 'US Stocks & ETFs', defaultCurrency: 'USD', example: 'e.g. VOO, QQQ, SCHD, SPY' },
  { id: 'USD', label: 'Forex Holdings & Cash', defaultCurrency: 'USD', multiCurrency: true, example: 'e.g. USD, SGD, EUR cash' },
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
  const [currency, setCurrency] = useState<string>('IDR');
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
            multiCurrency: isMultiCurrencyClass(h),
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
  const isForeign = isForeignCurrency(currency);
  const symbol = currencySymbol(currency);
  // Market rate of the holding's currency in IDR
  const spotRate = getIdrRate(currency, usdIdrRate);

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
          // An existing asset keeps the currency its amounts were recorded in
          const resolvedCurrency = normalizeCurrency(
            editingInvestment.currency ||
              matched?.defaultCurrency ||
              (editingInvestment.category === 'ETF USA' || editingInvestment.category === 'USD' ? 'USD' : 'IDR')
          );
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

  // A class can take this asset when it holds any currency, or exactly the asset's currency.
  // Moving it anywhere else would turn its amounts into another currency.
  const canMoveToClass = (cat: { defaultCurrency: string; multiCurrency?: boolean }) =>
    !!cat.multiCurrency || normalizeCurrency(cat.defaultCurrency) === normalizeCurrency(currency);

  const handleCategoryChange = (newCat: InvestmentCategory) => {
    const matched = categoriesList.find((c) => c.id === newCat);
    if (editingInvestment) {
      if (matched && !canMoveToClass(matched)) return;
      setCategory(newCat);
      return;
    }
    setCategory(newCat);
    const resolvedCurrency = matched ? normalizeCurrency(matched.defaultCurrency) : ((newCat === 'ETF USA' || newCat === 'USD') ? 'USD' : 'IDR');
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

    const parsedCustomRate = isForeign && customExchangeRate && !isNaN(Number(customExchangeRate)) && Number(customExchangeRate) > 0
      ? Number(customExchangeRate)
      : undefined;

    const matched = categoriesList.find((c) => c.id === category);
    const resolvedCurrency: string = normalizeCurrency(currency);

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
          amount: resolvedCurrency === 'IDR' ? parsedInvested : Math.round(parsedInvested * (parsedCustomRate || getIdrRate(resolvedCurrency, usdIdrRate))),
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
    ? isForeignCurrency(editingInvestment.currency)
      ? Math.round(
          (editingInvestment.currentValue || editingInvestment.amountInvested || 0) *
            holdingIdrRate(editingInvestment, usdIdrRate)
        )
      : Math.round(editingInvestment.currentValue || editingInvestment.amountInvested || 0)
    : 0;
  const refundAmountIdr = linkedFundingTotalIdr > 0 ? linkedFundingTotalIdr : fallbackAssetIdr;
  // After a sale, refunding the funding would pay that money out twice
  const hasSales = editingInvestment
    ? transactions.some((t) => isSaleTransaction(t) && t.toInvestmentId === editingInvestment.id)
    : false;
  const canRefundToBank = !hasSales && refundAmountIdr > 0 && bankCashAccounts.length > 0;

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
  // The same amounts in rupiah: cost at the rate it was bought, value at today's rate
  const purchaseRate = isForeign ? (Number(customExchangeRate) > 0 ? Number(customExchangeRate) : spotRate) : 1;
  const costIdr = invNumber * purchaseRate;
  const valueIdr = curNumber * (isForeign ? spotRate : 1);
  const resultIdr = valueIdr - costIdr;
  const resultPercent = costIdr > 0 ? (resultIdr / costIdr) * 100 : 0;
  // Classes offered in the picker: every class for a new asset, only compatible ones for an existing asset
  const classOptions = editingInvestment
    ? categoriesList.filter((cat) => cat.id === category || canMoveToClass(cat))
    : categoriesList;

  if (!isAddInvestmentOpen || !editingInvestment) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-exit className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-black/60 animate-in fade-in"
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] sm:max-h-[86vh] z-10 overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        {/* Mobile Drag Handle */}
        <SheetGrabber />

        {/* Compact Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 className="font-serif text-xl font-bold text-ink truncate">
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
              className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              aria-label="Close modal"
              className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="investment-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Asset class: only the classes this asset can belong to, by name */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="holding-class" className="font-medium text-ink flex items-center gap-1">
                <Layers className="w-3 h-3 text-ink-soft" />
                <span>Asset Class</span>
              </label>
              <button
                type="button"
                onClick={() => setIsHoldingTypesModalOpen(true)}
                className="text-xs font-medium text-ink-soft hover:text-ink hover:underline cursor-pointer"
              >
                Manage classes
              </button>
            </div>
            <select
              id="holding-class"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none"
            >
              {classOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label} · {cat.multiCurrency ? 'any currency' : cat.defaultCurrency}
                </option>
              ))}
            </select>
            {editingInvestment && (
              <p className="text-xs text-ink-soft">
                Held in {currency}.{' '}
                {classOptions.length > 1
                  ? 'Only classes that can hold this currency are listed.'
                  : 'No other class can hold this currency.'}
              </p>
            )}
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
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink placeholder:text-ink-soft focus:outline-none"
              required
            />
          </div>

          {/* Amounts in the asset's own currency, with what they mean in rupiah */}
          <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="holding-cost" className="text-xs font-medium text-ink">
                  Cost Basis ({currency})
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                    {symbol}
                  </span>
                  <input
                    id="holding-cost"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={amountInvested}
                    onChange={(e) => setAmountInvested(e.target.value)}
                    placeholder={isForeign ? '100.00' : '1,000,000'}
                    className={`w-full h-11 bg-sheet border border-transparent focus:border-accent rounded-[14px] pr-2 text-sm font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums ${symbolPad(symbol)}`}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="holding-value" className="text-xs font-medium text-ink">
                  Market Value ({currency})
                </label>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                    {symbol}
                  </span>
                  <input
                    id="holding-value"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={currentValue}
                    onChange={(e) => setCurrentValue(e.target.value)}
                    placeholder={amountInvested || (isForeign ? '100.00' : '1,000,000')}
                    className={`w-full h-11 bg-sheet border border-transparent focus:border-accent rounded-[14px] pr-2 text-sm font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums ${symbolPad(symbol)}`}
                  />
                </div>
              </div>
            </div>

            {/* Rate the asset was bought at (other currencies only) */}
            {isForeign && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="holding-rate" className="font-medium text-ink">
                    Purchase rate (IDR per {currency})
                  </label>
                  <span className="text-ink-soft tabular-nums shrink-0">Today: {formatIdr(spotRate)}</span>
                </div>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">Rp</span>
                  <input
                    id="holding-rate"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={customExchangeRate}
                    onChange={(e) => setCustomExchangeRate(e.target.value)}
                    placeholder={spotRate.toString()}
                    className={`w-full h-11 bg-sheet border border-transparent focus:border-accent rounded-[14px] pr-2 text-sm font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums ${symbolPad('Rp')}`}
                  />
                </div>
              </div>
            )}

            {/* What it adds up to in rupiah */}
            {invNumber > 0 && (
              <div className="px-3 py-2.5 bg-sheet rounded-[14px] space-y-1 text-xs">
                {isForeign && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-soft">Cost at purchase rate</span>
                      <span className="font-semibold text-ink tabular-nums">{formatIdr(costIdr)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-soft">Value at today's rate</span>
                      <span className="font-semibold text-ink tabular-nums">{formatIdr(valueIdr)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-soft">{isForeign ? 'Result in rupiah' : 'Result'}</span>
                  <strong className={`tabular-nums ${resultIdr >= 0 ? 'text-income' : 'text-expense'}`}>
                    {resultIdr >= 0 ? '+' : '-'}
                    {formatIdr(Math.abs(resultIdr))} ({resultPercent >= 0 ? '+' : ''}
                    {resultPercent.toFixed(2)}%)
                  </strong>
                </div>
                {isForeign && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-soft">Of which price change</span>
                    <span className={`font-medium tabular-nums ${pnl >= 0 ? 'text-income' : 'text-expense'}`}>
                      {pnl >= 0 ? '+' : ''}
                      {formatMoney(pnl, currency)} ({pnlPercent >= 0 ? '+' : ''}
                      {pnlPercent.toFixed(2)}%)
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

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
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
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
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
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
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
            />
          </div>
        </form>

        {/* Inline Delete Confirmation Panel with Refund Amount & Target Account Picker */}
        {editingInvestment && confirmDelete && canRefundToBank && (
          <div className="shrink-0 mx-4 mb-2 p-2.5 rounded-[16px] bg-ink/[0.04] space-y-2.5 animate-in fade-in">
            {/* Refund Amount Readout */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-[14px] bg-income/10">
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
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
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
                className="h-8 px-3 rounded-full bg-income hover:opacity-90 text-xs font-semibold text-on-accent cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Refunding...' : `Delete & Refund ${formatIdr(refundAmountIdr)}`}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(false)}
                disabled={isSubmitting}
                className="h-8 px-3 rounded-full bg-expense/10 hover:opacity-90 text-expense hover:text-ink border border-rule text-xs font-semibold cursor-pointer disabled:opacity-50"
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
                  className="h-9 px-3.5 rounded-full bg-expense text-xs font-semibold text-on-accent hover:opacity-90 cursor-pointer"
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
                className="h-9 px-3.5 flex items-center gap-1 text-xs font-semibold text-expense hover:bg-expense/10 rounded-full cursor-pointer transition-colors"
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
              className="h-11 px-5 rounded-full text-sm font-semibold text-ink-soft bg-ink/5 hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="investment-modal-form"
              disabled={isSubmitting}
              className="h-11 px-6 rounded-full text-sm font-bold flex items-center justify-center gap-1.5 bg-ink hover:opacity-90 text-paper cursor-pointer disabled:opacity-50 transition-all"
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
