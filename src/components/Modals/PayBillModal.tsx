import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  CreditCard,
  RotateCcw,
  AlertCircle,
  Loader2,
  Wallet,
  Calendar,
  FileText,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { formatIdr } from '../../lib/formatters';

export const PayBillModal: React.FC = () => {
  const {
    isPayBillOpen,
    setIsPayBillOpen,
    payBillCard,
    setPayBillCard,
    accounts,
    payCreditCardBill,
    showNotification,
  } = useFinance();

  const creditCards = React.useMemo(
    () => accounts.filter((a) => a.type === 'credit_card' || a.type === 'paylater'),
    [accounts]
  );
  const fundingAccounts = React.useMemo(
    () => accounts.filter((a) => a.type === 'bank' || a.type === 'cash'),
    [accounts]
  );

  const [creditCardAccountId, setCreditCardAccountId] = useState<string>('');
  const [sourceAccountId, setSourceAccountId] = useState<string>('');
  const [amountIdr, setAmountIdr] = useState<string>('');
  const [adminFee, setAdminFee] = useState<string>('');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const wasOpenRef = React.useRef(false);
  const lastPayBillCardIdRef = React.useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPayBillOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentCardId = payBillCard ? payBillCard.id : null;
      const isCardChanged = currentCardId !== lastPayBillCardIdRef.current;

      if (isFreshOpen || isCardChanged) {
        setIsSubmitting(false);
        wasOpenRef.current = true;
        lastPayBillCardIdRef.current = currentCardId;

        if (payBillCard) {
          setCreditCardAccountId(payBillCard.id);
          setAmountIdr(payBillCard.balance > 0 ? payBillCard.balance.toString() : '');
        } else if (creditCards.length > 0) {
          setCreditCardAccountId(creditCards[0].id);
          setAmountIdr(creditCards[0].balance > 0 ? creditCards[0].balance.toString() : '');
        }

        if (fundingAccounts.length > 0) {
          setSourceAccountId(fundingAccounts[0].id);
        }

        setAdminFee('');
        setDate(new Date().toISOString().split('T')[0]);
        setNotes('');
        setError('');
      }
    } else {
      wasOpenRef.current = false;
      lastPayBillCardIdRef.current = undefined;
    }
  }, [isPayBillOpen, payBillCard, creditCards, fundingAccounts]);

  // Fallback when nothing is selected yet. It runs in the same commit as the effect above, where
  // creditCardAccountId is still '', so it must prefer the card the user tapped over the first card.
  useEffect(() => {
    if (!isPayBillOpen) return;
    if (!creditCardAccountId && creditCards.length > 0) {
      const card = (payBillCard && creditCards.find((c) => c.id === payBillCard.id)) || creditCards[0];
      setCreditCardAccountId(card.id);
      if (!amountIdr && card.balance > 0) {
        setAmountIdr(card.balance.toString());
      }
    }
    if (!sourceAccountId && fundingAccounts.length > 0) {
      setSourceAccountId(fundingAccounts[0].id);
    }
  }, [isPayBillOpen, payBillCard, creditCards, fundingAccounts, creditCardAccountId, sourceAccountId, amountIdr]);

  const handleCardSelectChange = (newCardId: string) => {
    setCreditCardAccountId(newCardId);
    const card = accounts.find((a) => a.id === newCardId);
    if (card && card.balance > 0) {
      setAmountIdr(card.balance.toString());
    }
  };

  const resetForm = () => {
    setIsSubmitting(false);
    if (creditCards.length > 0) {
      setCreditCardAccountId(creditCards[0].id);
      setAmountIdr(creditCards[0].balance > 0 ? creditCards[0].balance.toString() : '');
    }
    if (fundingAccounts.length > 0) {
      setSourceAccountId(fundingAccounts[0].id);
    }
    setAdminFee('');
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setError('');
  };

  const handleClose = () => {
    resetForm();
    setPayBillCard(null);
    setIsPayBillOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');

    const parsedAmount = Number(amountIdr);
    const parsedFee = adminFee ? Number(adminFee) || 0 : 0;
    const totalDeduction = parsedAmount + parsedFee;

    if (!parsedAmount || parsedAmount <= 0) {
      setError('Please enter a valid payment amount greater than 0');
      setIsSubmitting(false);
      return;
    }

    if (!creditCardAccountId) {
      setError('Please select a credit card to pay');
      setIsSubmitting(false);
      return;
    }

    if (!sourceAccountId) {
      setError('Please select a funding source account (Bank or Cash)');
      setIsSubmitting(false);
      return;
    }

    const sourceAcc = accounts.find((a) => a.id === sourceAccountId);
    if (sourceAcc && sourceAcc.balance < totalDeduction) {
      setError(`Insufficient balance in ${sourceAcc.name} to cover bill + fee (Required: ${formatIdr(totalDeduction)}, Available: ${formatIdr(sourceAcc.balance)})`);
      setIsSubmitting(false);
      return;
    }

    try {
      await payCreditCardBill({
        creditCardAccountId,
        sourceAccountId,
        amountIdr: parsedAmount,
        adminFee: parsedFee > 0 ? parsedFee : undefined,
        date,
        notes: notes.trim() || undefined,
      });

      const targetCard = accounts.find((a) => a.id === creditCardAccountId);
      showNotification({
        type: 'success',
        txType: 'bill_pay',
        title: 'Bill Payment Successful',
        message: targetCard ? `Bill for ${targetCard.name} has been settled${parsedFee > 0 ? ` with Rp ${parsedFee.toLocaleString()} fee` : ''}` : undefined,
        amount: totalDeduction,
        category: targetCard?.type === 'paylater' ? 'PayLater Bill' : 'Credit Card Bill',
        accountName: targetCard?.name || 'Credit Card',
        date,
      });

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to pay credit card bill');
      setIsSubmitting(false);
    }
  };

  if (!isPayBillOpen) return null;

  const selectedCard = accounts.find((a) => a.id === creditCardAccountId);
  const selectedSource = accounts.find((a) => a.id === sourceAccountId);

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
              Pay Card / PayLater Bill
            </h3>
            <p className="text-xs text-ink-soft truncate">
              Settle statement balance and restore limit
            </p>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={resetForm}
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
          id="pay-bill-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Hero Payment Amount Card */}
          <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink">
                Payment Amount (IDR)
              </label>
              {amountIdr && !isNaN(Number(amountIdr)) && Number(amountIdr) > 0 && (
                <span className=" font-semibold tabular-nums text-ink">
                  {formatIdr(Number(amountIdr))}
                </span>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft select-none">
                Rp
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={amountIdr}
                onChange={(e) => setAmountIdr(e.target.value)}
                placeholder="0"
                className="w-full bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-8.5 pr-3 py-2.5 text-base font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums transition-colors"
                required
              />
            </div>

            {selectedCard && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-ink-soft">
                  Current Bill:{' '}
                  <strong className=" tabular-nums text-warn">
                    {formatIdr(selectedCard.balance)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setAmountIdr(selectedCard.balance.toString())}
                  className="px-3 py-0.5 rounded-full bg-sheet hover:bg-ink/[0.06] text-xs font-medium text-ink border border-rule cursor-pointer transition-colors"
                >
                  Pay Full Bill
                </button>
              </div>
            )}
          </div>

          {/* Target Credit Card or PayLater */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <CreditCard className="w-3 h-3 text-ink-soft" />
                <span>Card / PayLater</span>
              </label>
              {selectedCard && (
                <span className="text-xs text-ink-soft">
                  Avail Limit:{' '}
                  <strong className=" tabular-nums text-income">
                    {formatIdr(Math.max(0, (selectedCard.creditLimit || 0) - selectedCard.balance))}
                  </strong>
                </span>
              )}
            </div>
            <select
              value={creditCardAccountId}
              onChange={(e) => handleCardSelectChange(e.target.value)}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors"
              required
            >
              {creditCards.length === 0 && (
                <option value="">No credit card or PayLater accounts found</option>
              )}
              {creditCards.map((card) => {
                const tag = card.type === 'paylater' ? 'PayLater' : card.cardNetwork || 'Card';
                return (
                  <option key={card.id} value={card.id}>
                    {card.name} ({tag}) — Bill: {formatIdr(card.balance)}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Funding Source Account */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Wallet className="w-3 h-3 text-ink-soft" />
                <span>Pay From Account</span>
              </label>
              {selectedSource && (
                <span className="text-xs text-ink-soft">
                  Balance:{' '}
                  <strong className=" tabular-nums text-income">
                    {formatIdr(selectedSource.balance)}
                  </strong>
                </span>
              )}
            </div>
            <select
              value={sourceAccountId}
              onChange={(e) => setSourceAccountId(e.target.value)}
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none transition-colors"
              required
            >
              {fundingAccounts.length === 0 && (
                <option value="">No bank or cash accounts found</option>
              )}
              {fundingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} — {formatIdr(acc.balance)}
                </option>
              ))}
            </select>
          </div>

          {/* Admin / Settlement Fee */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink">
                Admin Fee (Optional)
              </label>
              {adminFee && !isNaN(Number(adminFee)) && Number(adminFee) > 0 && (
                <span className="text-xs text-ink-soft">
                  Total:{' '}
                  <strong className=" tabular-nums text-warn">
                    {formatIdr((Number(amountIdr) || 0) + Number(adminFee))}
                  </strong>
                </span>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                Rp
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={adminFee}
                onChange={(e) => setAdminFee(e.target.value)}
                placeholder="0"
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-7.5 pr-2.5 text-sm font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums"
              />
            </div>
          </div>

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
                placeholder="Statement..."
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
            form="pay-bill-form"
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
                <span>Processing...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>Pay Bill</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
