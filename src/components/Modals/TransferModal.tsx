import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  ArrowRightLeft,
  ArrowUpDown,
  TrendingUp,
  AlertCircle,
  RotateCcw,
  Plus,
  Layers,
  Sparkles,
  Info,
  Loader2,
  Wallet,
  Calendar,
  FileText,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { formatIdr, formatUsd, formatSameAccountTransferError } from '../../lib/formatters';
import { InvestmentCategory } from '../../types';

const DEFAULT_CATEGORY_OPTIONS: { id: InvestmentCategory; label: string; badge: string; isUsd: boolean }[] = [
  { id: 'Saham', label: 'Indonesian Stocks', badge: 'IDR', isUsd: false },
  { id: 'ETF USA', label: 'US Stocks & ETFs', badge: 'USD ($)', isUsd: true },
  { id: 'Bitcoin', label: 'Crypto (Bitcoin)', badge: 'IDR', isUsd: false },
  { id: 'RDPU', label: 'Money Market (RDPU)', badge: 'IDR', isUsd: false },
  { id: 'USD', label: 'USD Cash Buffer', badge: 'USD ($)', isUsd: true },
];

const PLATFORM_SUGGESTIONS = [
  'Stockbit',
  'Bibit',
  'Gotrade',
  'Ajaib',
  'Tokocrypto',
  'Indodax',
  'Interactive Brokers',
  'BCA Sekuritas',
];

export const TransferModal: React.FC = () => {
  const {
    isTransferOpen,
    setIsTransferOpen,
    transferInitialMode,
    accounts,
    investments,
    holdingTypes,
    setIsHoldingTypesModalOpen,
    usdIdrRate,
    transferFunds,
    showNotification,
  } = useFinance();

  const [mode, setMode] = useState<'account_to_account' | 'bank_to_investment'>('bank_to_investment');
  const [fromAccountId, setFromAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [toInvestmentId, setToInvestmentId] = useState<string>('');

  // Target investment choice: 'existing' or 'new'
  const [targetType, setTargetType] = useState<'existing' | 'new'>('existing');

  // New investment fields (No currency selection needed - inferred by asset class)
  const [newInvName, setNewInvName] = useState<string>('');
  const [newInvCategory, setNewInvCategory] = useState<InvestmentCategory>('Saham');
  const [newInvPlatform, setNewInvPlatform] = useState<string>('');
  const [newInvUnits, setNewInvUnits] = useState<string>('');

  // Amount & Editable Conversion
  const [amountIdr, setAmountIdr] = useState<string>('');
  const [amountUsd, setAmountUsd] = useState<string>('');
  const [exchangeRate, setExchangeRate] = useState<string>(usdIdrRate.toString());
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [swapRotated, setSwapRotated] = useState(false);

  const transferableAccounts = React.useMemo(
    () => accounts.filter((a) => a.type === 'bank' || a.type === 'cash'),
    [accounts]
  );

  const destinationAccounts = React.useMemo(
    () => transferableAccounts.filter((a) => a.id !== fromAccountId),
    [transferableAccounts, fromAccountId]
  );

  const wasOpenRef = React.useRef(false);
  const lastInitialModeRef = React.useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isTransferOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentMode = transferInitialMode || 'bank_to_investment';
      const isModeChanged = currentMode !== lastInitialModeRef.current;

      if (isFreshOpen || isModeChanged) {
        setIsSubmitting(false);
        wasOpenRef.current = true;
        lastInitialModeRef.current = currentMode;
        setMode(currentMode);
        resetFields();
      }
    } else {
      wasOpenRef.current = false;
      lastInitialModeRef.current = undefined;
    }
  }, [isTransferOpen, transferInitialMode]);

  // Keep selected source/destination accounts valid and distinct without resetting typed inputs
  useEffect(() => {
    if (!isTransferOpen) return;

    const hasValidFrom = transferableAccounts.some((a) => a.id === fromAccountId);
    const effectiveFromId = hasValidFrom
      ? fromAccountId
      : transferableAccounts[0]?.id || '';

    if (effectiveFromId !== fromAccountId) {
      setFromAccountId(effectiveFromId);
    }

    const hasValidTo = transferableAccounts.some(
      (a) => a.id === toAccountId && a.id !== effectiveFromId
    );
    if (!hasValidTo) {
      const nextDest =
        transferableAccounts.find((a) => a.id !== effectiveFromId)?.id || '';
      if (nextDest !== toAccountId) {
        setToAccountId(nextDest);
      }
    }

    if (!toInvestmentId && investments.length > 0) {
      setToInvestmentId(investments[0].id);
    }
  }, [isTransferOpen, transferableAccounts, investments, fromAccountId, toAccountId, toInvestmentId]);

  const resetFields = () => {
    setIsSubmitting(false);
    const defaultFrom = transferableAccounts[0]?.id || '';
    const defaultTo =
      transferableAccounts.find((a) => a.id !== defaultFrom)?.id || '';
    setFromAccountId(defaultFrom);
    setToAccountId(defaultTo);

    const firstInv = investments.length > 0 ? investments[0] : null;
    setToInvestmentId(firstInv ? firstInv.id : '');
    setTargetType(investments.length === 0 ? 'new' : 'existing');
    setNewInvName('');
    setNewInvCategory('Saham');
    setNewInvPlatform('');
    setNewInvUnits('');
    setAmountIdr('');
    setAmountUsd('');

    const initialRate = firstInv?.customExchangeRate || usdIdrRate;
    setExchangeRate(initialRate.toString());
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setError('');
  };

  const handleFromAccountChange = (newFromId: string) => {
    const previousFromId = fromAccountId;
    setFromAccountId(newFromId);
    if (error) setError('');

    if (!toAccountId || toAccountId === newFromId) {
      const swappedDest =
        previousFromId &&
        previousFromId !== newFromId &&
        transferableAccounts.some((a) => a.id === previousFromId)
          ? previousFromId
          : transferableAccounts.find((a) => a.id !== newFromId)?.id || '';
      setToAccountId(swappedDest);
    }
  };

  const handleSwapAccounts = () => {
    if (isSubmitting || transferableAccounts.length < 2) return;
    const trimmedFrom = fromAccountId.trim();
    const trimmedTo = toAccountId.trim();
    if (!trimmedFrom || !trimmedTo || trimmedFrom === trimmedTo) return;
    setFromAccountId(trimmedTo);
    setToAccountId(trimmedFrom);
    setSwapRotated((prev) => !prev);
    if (error) setError('');
  };

  const handleClose = () => {
    resetFields();
    setIsTransferOpen(false);
  };

  const selectedSourceAccount = accounts.find((a) => a.id === fromAccountId);
  const selectedDestAccount = accounts.find((a) => a.id === toAccountId);
  const selectedInvestment = investments.find((i) => i.id === toInvestmentId);

  const numericAmount = Number(amountIdr) || 0;
  const numericRate = Number(exchangeRate) || selectedInvestment?.customExchangeRate || usdIdrRate;

  const selectedNewHoldingType = holdingTypes.find((h) => h.id === newInvCategory);

  const categoryOptions =
    holdingTypes && holdingTypes.length > 0
      ? holdingTypes.map((h) => ({
          id: h.id,
          label: h.label,
          badge: h.defaultCurrency === 'USD' ? 'USD ($)' : 'IDR',
          isUsd: h.defaultCurrency === 'USD',
        }))
      : DEFAULT_CATEGORY_OPTIONS;

  // Determine if target asset operates in USD
  const isUsdTarget =
    mode === 'bank_to_investment' &&
    (targetType === 'existing'
      ? selectedInvestment?.currency === 'USD' || selectedInvestment?.category === 'ETF USA' || selectedInvestment?.category === 'USD'
      : selectedNewHoldingType?.defaultCurrency === 'USD' || newInvCategory === 'ETF USA' || newInvCategory === 'USD');

  // Bidirectional amount handlers: user can edit IDR, USD amount, or Rate
  const handleAmountIdrChange = (val: string) => {
    setAmountIdr(val);
    const numIdr = Number(val);
    if (!isNaN(numIdr) && numIdr > 0) {
      const rate = Number(exchangeRate) || selectedInvestment?.customExchangeRate || usdIdrRate;
      if (rate > 0) {
        setAmountUsd((numIdr / rate).toFixed(2));
      }
    } else {
      setAmountUsd('');
    }
  };

  const handleAmountUsdChange = (val: string) => {
    setAmountUsd(val);
    const numUsd = Number(val);
    const numIdr = Number(amountIdr);
    if (!isNaN(numUsd) && numUsd > 0 && !isNaN(numIdr) && numIdr > 0) {
      const calculatedRate = (numIdr / numUsd).toFixed(2);
      setExchangeRate(calculatedRate);
    }
  };

  const handleExchangeRateChange = (val: string) => {
    setExchangeRate(val);
    const numRate = Number(val);
    const numIdr = Number(amountIdr);
    if (!isNaN(numRate) && numRate > 0 && !isNaN(numIdr) && numIdr > 0) {
      setAmountUsd((numIdr / numRate).toFixed(2));
    }
  };

  const handleResetToGoogleRate = () => {
    setExchangeRate(usdIdrRate.toString());
    const numIdr = Number(amountIdr);
    if (!isNaN(numIdr) && numIdr > 0 && usdIdrRate > 0) {
      setAmountUsd((numIdr / usdIdrRate).toFixed(2));
    }
  };

  const handleSelectInvestment = (invId: string) => {
    setToInvestmentId(invId);
    const inv = investments.find((i) => i.id === invId);
    const rate = inv?.customExchangeRate || usdIdrRate;
    setExchangeRate(rate.toString());
    const numIdr = Number(amountIdr);
    if (!isNaN(numIdr) && numIdr > 0 && rate > 0) {
      setAmountUsd((numIdr / rate).toFixed(2));
    }
  };

  const handleSelectCategory = (cat: InvestmentCategory) => {
    setNewInvCategory(cat);
    const rate = Number(exchangeRate) || usdIdrRate;
    const numIdr = Number(amountIdr);
    if (!isNaN(numIdr) && numIdr > 0 && rate > 0) {
      setAmountUsd((numIdr / rate).toFixed(2));
    }
  };

  const handleQuickAdd = (inc: number) => {
    const current = Number(amountIdr) || 0;
    handleAmountIdrChange((current + inc).toString());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedFromId = fromAccountId.trim();
    const trimmedToId = toAccountId.trim();

    if (!trimmedFromId) {
      setError('Select source account (Bank or Cash)');
      return;
    }

    if (numericAmount <= 0) {
      setError('Enter transfer amount in Rupiah');
      return;
    }

    if (mode === 'account_to_account') {
      if (transferableAccounts.length < 2) {
        setError('You need at least two different bank or cash accounts to make a transfer.');
        return;
      }
      if (!trimmedToId) {
        setError('Please choose a destination account.');
        return;
      }
      if (trimmedFromId === trimmedToId) {
        const conflictingAcc = accounts.find((a) => a.id === trimmedFromId) || selectedSourceAccount;
        setError(formatSameAccountTransferError(conflictingAcc?.name));
        return;
      }
    } else {
      if (targetType === 'existing') {
        if (!toInvestmentId) {
          setError('Select target investment asset or create a new one');
          return;
        }
      } else {
        if (!newInvName.trim()) {
          setError('Enter new investment asset name (e.g. BBCA, S&P 500 VOO, Bitcoin)');
          return;
        }
      }
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const numericUsd = isUsdTarget && amountUsd && !isNaN(Number(amountUsd)) ? Number(amountUsd) : undefined;
      const effectiveRate = isUsdTarget && numericRate > 0 ? numericRate : undefined;

      await transferFunds({
        type: mode,
        fromAccountId: trimmedFromId,
        toAccountId: mode === 'account_to_account' ? trimmedToId : undefined,
        toInvestmentId: mode === 'bank_to_investment' && targetType === 'existing' ? toInvestmentId : undefined,
        newInvestment:
          mode === 'bank_to_investment' && targetType === 'new'
            ? {
                name: newInvName.trim(),
                category: newInvCategory,
                currency: selectedNewHoldingType?.defaultCurrency || ((newInvCategory === 'ETF USA' || newInvCategory === 'USD') ? 'USD' : 'IDR'),
                platform: newInvPlatform.trim() || undefined,
                units: newInvUnits && !isNaN(Number(newInvUnits)) ? Number(newInvUnits) : undefined,
                notes: notes.trim() || undefined,
              }
            : undefined,
        amountIdr: numericAmount,
        amountUsd: numericUsd,
        exchangeRate: effectiveRate,
        date,
        notes: notes.trim() || undefined,
      });

      const fromAcc = accounts.find((a) => a.id === trimmedFromId);
      const toAcc = accounts.find((a) => a.id === trimmedToId);
      const toInv = investments.find((i) => i.id === toInvestmentId);
      const targetLabel = mode === 'account_to_account'
        ? (toAcc?.name || 'Destination Account')
        : (targetType === 'new' ? newInvName.trim() : (toInv?.name || 'Investment Portfolio'));

      showNotification({
        type: 'success',
        txType: 'transfer',
        title: mode === 'account_to_account' ? 'Inter-Account Transfer Successful' : 'Investment Top-Up Successful',
        message: `${fromAcc?.name || 'Account'} ➔ ${targetLabel}`,
        amount: numericAmount,
        category: mode === 'account_to_account' ? 'Cash Transfer' : newInvCategory,
        accountName: fromAcc?.name,
        date,
      });

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to complete transfer');
      setIsSubmitting(false);
    }
  };

  if (!isTransferOpen) return null;

  const isInsufficientSource = Boolean(
    selectedSourceAccount && numericAmount > selectedSourceAccount.balance
  );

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
          <div className="w-10 h-1 rounded-full bg-ink/15" />
        </div>

        {/* Compact Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 className="font-serif text-xl font-bold text-ink truncate">
              {mode === 'bank_to_investment' ? 'Fund Investment' : 'Account Transfer'}
            </h3>
            <p className="text-xs text-ink-soft truncate">
              {mode === 'bank_to_investment'
                ? 'Top up an asset from bank or cash'
                : 'Transfer balances between accounts'}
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
          id="transfer-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 p-0.5 bg-ink/5 rounded-full">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setMode('bank_to_investment');
                if (error) setError('');
              }}
              className={`py-1.5 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                mode === 'bank_to_investment'
                  ? 'bg-sheet text-ink shadow-sm '
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <TrendingUp
                className={`w-3.5 h-3.5 ${
                  mode === 'bank_to_investment' ? 'text-ink' : 'text-ink-soft'
                }`}
              />
              <span>To Investment</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setMode('account_to_account');
                if (error) setError('');
              }}
              className={`py-1.5 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                mode === 'account_to_account'
                  ? 'bg-sheet text-ink shadow-sm '
                  : 'text-ink-soft hover:text-ink '
              }`}
            >
              <ArrowRightLeft
                className={`w-3.5 h-3.5 ${
                  mode === 'account_to_account' ? 'text-ink' : 'text-ink-soft'
                }`}
              />
              <span>Between Accounts</span>
            </button>
          </div>

          {/* Hero Transfer Amount Card */}
          <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2">
            <div className="flex items-center justify-between text-xs text-ink-soft">
              <label htmlFor="transfer-amount-input" className="font-medium text-ink">
                Transfer Amount (IDR)
              </label>
              {numericAmount > 0 && (
                <span className=" font-semibold tabular-nums text-ink">
                  {formatIdr(numericAmount)}
                </span>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft select-none">
                Rp
              </span>
              <input
                id="transfer-amount-input"
                type="number"
                min="0"
                step="any"
                disabled={isSubmitting}
                value={amountIdr}
                onChange={(e) => handleAmountIdrChange(e.target.value)}
                placeholder="1,000,000"
                className={`w-full bg-sheet border rounded-control pl-8.5 pr-3 py-1.5 text-base font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums transition-colors disabled:opacity-60 ${
                  isInsufficientSource
                    ? 'border-rule focus:border-rule'
                    : 'border-rule focus:border-accent'
                }`}
                required
                autoFocus
              />
            </div>

            {/* Quick Add Chips */}
            <div className="flex flex-wrap gap-1">
              {[100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000].map(
                (inc) => (
                  <button
                    key={inc}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleQuickAdd(inc)}
                    className="px-3 py-0.5 rounded-full bg-sheet hover:bg-ink/[0.06] text-xs font-medium text-ink-soft border border-rule transition-colors cursor-pointer tabular-nums disabled:opacity-40"
                  >
                    +{inc >= 1000000 ? `${inc / 1000000}M` : `${inc / 1000}k`}
                  </button>
                )
              )}
            </div>

            {isInsufficientSource && selectedSourceAccount && (
              <div className="flex items-center gap-1.5 text-warn text-xs">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Exceeds {selectedSourceAccount.name} balance by{' '}
                  <strong className=" tabular-nums">
                    {formatIdr(numericAmount - selectedSourceAccount.balance)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Source Account */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Wallet className="w-3 h-3 text-ink-soft" />
                <span>From Account</span>
              </label>
              {selectedSourceAccount && (
                <span className="text-xs text-ink-soft">
                  Available:{' '}
                  <strong className=" tabular-nums text-income">
                    {formatIdr(selectedSourceAccount.balance)}
                  </strong>
                </span>
              )}
            </div>
            <select
              value={fromAccountId}
              disabled={isSubmitting}
              onChange={(e) => handleFromAccountChange(e.target.value)}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
              required
            >
              {transferableAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} — {formatIdr(acc.balance)}
                </option>
              ))}
            </select>
          </div>

          {/* Destination: Investment OR Account */}
          {mode === 'bank_to_investment' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-ink flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-ink-soft" />
                  <span>Target Investment</span>
                </label>

                {/* Sub-toggle: Existing vs New Holding */}
                <div className="flex p-0.5 bg-ink/5 rounded-full text-xs">
                  <button
                    type="button"
                    onClick={() => setTargetType('existing')}
                    disabled={investments.length === 0}
                    className={`px-3 py-0.5 rounded-full transition-all flex items-center gap-1 cursor-pointer font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                      targetType === 'existing'
                        ? 'bg-sheet text-ink '
                        : 'text-ink-soft hover:text-ink '
                    }`}
                  >
                    <Layers className="w-2.5 h-2.5" />
                    <span>Existing ({investments.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetType('new')}
                    className={`px-3 py-0.5 rounded-full transition-all flex items-center gap-1 cursor-pointer font-medium ${
                      targetType === 'new'
                        ? 'bg-sheet text-ink '
                        : 'text-ink-soft hover:text-ink '
                    }`}
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>New Asset</span>
                  </button>
                </div>
              </div>

              {/* OPTION A: Existing Investment */}
              {targetType === 'existing' && (
                <div className="space-y-1.5">
                  {investments.length === 0 ? (
                    <div className="p-2.5 bg-warn/10 border border-rule rounded-control text-xs text-warn flex items-center gap-2">
                      <Info className="w-3.5 h-3.5 shrink-0 text-warn" />
                      <span>No assets yet. Select "New Asset" to create one.</span>
                    </div>
                  ) : (
                    <>
                      <select
                        value={toInvestmentId}
                        onChange={(e) => handleSelectInvestment(e.target.value)}
                        className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors"
                        required
                      >
                        {investments.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            [{inv.category}] {inv.name} ({inv.currency})
                          </option>
                        ))}
                      </select>
                      {selectedInvestment && (
                        <div className="px-2.5 py-1.5 rounded-[16px] bg-ink/[0.04] text-xs text-ink-soft flex items-center justify-between">
                          <span>
                            Class: <strong className="text-ink">{selectedInvestment.category}</strong>
                          </span>
                          <strong className={isUsdTarget ? 'text-ink' : 'text-income'}>
                            {isUsdTarget ? 'USD ($) · Live FX' : 'IDR (Rupiah)'}
                          </strong>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* OPTION B: Brand-New Investment */}
              {targetType === 'new' && (
                <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2 animate-in fade-in">
                  <div className="flex items-center justify-between pb-1.5 border-b border-rule">
                    <span className="text-xs font-semibold text-ink flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>New Investment Asset</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsHoldingTypesModalOpen(true)}
                      className="text-xs font-medium text-ink hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Layers className="w-3 h-3" />
                      <span>Classes</span>
                    </button>
                  </div>

                  {/* Asset Name */}
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-ink">
                      Asset Name / Ticker
                    </label>
                    <input
                      type="text"
                      value={newInvName}
                      onChange={(e) => setNewInvName(e.target.value)}
                      placeholder="e.g. S&P 500 (VOO), BBCA, Bitcoin..."
                      className="w-full h-8.5 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink placeholder:text-ink-soft focus:outline-none"
                      required
                    />
                  </div>

                  {/* Category Selection */}
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-ink">
                      Asset Class
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                      {categoryOptions.map((cat) => {
                        const isSelected = newInvCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => handleSelectCategory(cat.id)}
                            className={`p-1.5 rounded-control text-left border transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-sheet border-accent/30 text-ink '
                                : 'bg-sheet border-rule text-ink-soft hover:text-ink '
                            }`}
                          >
                            <div className="font-semibold text-xs truncate">{cat.label}</div>
                            <div className="text-xs text-ink-soft ">{cat.badge}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Platform / Broker & Units */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-ink">
                        Broker / Platform
                      </label>
                      <input
                        type="text"
                        value={newInvPlatform}
                        onChange={(e) => setNewInvPlatform(e.target.value)}
                        placeholder="Gotrade, Bibit..."
                        className="w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-ink">
                        Units (Optional)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={newInvUnits}
                        onChange={(e) => setNewInvUnits(e.target.value)}
                        placeholder="e.g. 1.25"
                        className="w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {PLATFORM_SUGGESTIONS.slice(0, 4).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setNewInvPlatform(p)}
                        className="text-xs px-2 py-0.5 rounded-full bg-sheet hover:bg-ink/[0.06] text-ink-soft border border-rule transition-colors cursor-pointer"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {/* Quick Swap Divider Row */}
              <div className="relative flex items-center justify-center py-0.5">
                <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-rule" />
                <button
                  type="button"
                  onClick={handleSwapAccounts}
                  disabled={
                    isSubmitting ||
                    transferableAccounts.length < 2 ||
                    !fromAccountId ||
                    !toAccountId
                  }
                  title="Swap source and destination accounts"
                  aria-label="Swap From and To accounts"
                  className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sheet border border-rule hover:border-accent/30 text-xs font-medium text-ink-soft hover:text-ink transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ArrowUpDown
                    className={`w-3 h-3 transition-transform duration-200 ${
                      swapRotated ? 'rotate-180' : ''
                    }`}
                  />
                  <span>Swap</span>
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-ink flex items-center gap-1">
                    <Wallet className="w-3 h-3 text-ink-soft" />
                    <span>To Account</span>
                  </label>
                  {selectedDestAccount && (
                    <span className="text-xs text-ink-soft">
                      Balance:{' '}
                      <strong className=" tabular-nums text-income">
                        {formatIdr(selectedDestAccount.balance)}
                      </strong>
                    </span>
                  )}
                </div>

                {transferableAccounts.length < 2 ? (
                  <div className="p-2.5 bg-warn/10 border border-rule rounded-control text-xs text-warn flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 shrink-0 text-warn" />
                    <span>Add another bank or cash account to transfer funds.</span>
                  </div>
                ) : (
                  <select
                    value={toAccountId}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setToAccountId(e.target.value);
                      if (error) setError('');
                    }}
                    className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors disabled:opacity-60"
                    required
                  >
                    {destinationAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} — {formatIdr(acc.balance)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* USD Conversion Box */}
          {mode === 'bank_to_investment' && isUsdTarget && (
            <div className="p-2.5 rounded-panel bg-accent/50 border border-accent/30 space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>USD Conversion</span>
                </span>
                <button
                  type="button"
                  onClick={handleResetToGoogleRate}
                  className="text-xs text-ink-soft hover:text-ink flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Spot ({formatIdr(usdIdrRate)})</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">
                    USD Received ($)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink">
                      $
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={amountUsd}
                      onChange={(e) => handleAmountUsdChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-11 bg-ink/[0.04] border border-accent/30 focus:border-accent rounded-[14px] pl-6 pr-2 text-sm font-semibold text-income placeholder:text-ink-soft focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">
                    FX Rate (IDR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                      Rp
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={exchangeRate}
                      onChange={(e) => handleExchangeRateChange(e.target.value)}
                      className="w-full h-8.5 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-7.5 pr-2 text-sm font-semibold text-ink focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="px-2.5 py-1.5 rounded-control bg-sheet border border-accent/30 text-xs text-ink-soft flex items-center justify-between">
                <span className="truncate">Credited to {targetType === 'existing' ? (selectedInvestment?.name || 'Asset') : (newInvName || 'New Asset')}:</span>
                <strong className=" tabular-nums text-income shrink-0 ml-2">
                  {amountUsd && Number(amountUsd) > 0 ? `+${formatUsd(Number(amountUsd))}` : '$0.00'}
                </strong>
              </div>
            </div>
          )}

          {/* Date & Notes */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <Calendar className="w-3 h-3 text-ink-soft" />
                <span>Date</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <FileText className="w-3 h-3 text-ink-soft" />
                <span>Note</span>
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="DCA, transfer..."
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-colors"
              />
            </div>
          </div>
        </form>

        {/* Compact Footer */}
        <div className="shrink-0 px-4 sm:px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 border-t border-rule grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2">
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
            form="transfer-modal-form"
            disabled={isSubmitting}
            className={`h-11 px-6 rounded-full text-sm font-bold flex items-center justify-center gap-1.5 transition-all select-none ${
              isSubmitting
                ? 'bg-ink/10 text-ink-soft cursor-not-allowed opacity-60'
                : 'bg-ink hover:opacity-90 text-paper cursor-pointer'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Transferring...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>
                  {mode === 'bank_to_investment' && targetType === 'new'
                    ? 'Create & Fund'
                    : 'Confirm Transfer'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
