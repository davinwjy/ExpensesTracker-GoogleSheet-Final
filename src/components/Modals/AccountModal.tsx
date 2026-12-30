import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  CreditCard,
  RotateCcw,
  AlertCircle,
  Trash2,
  Wallet,
  Hash,
  Palette,
  Loader2,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { AccountType } from '../../types';
import { formatIdr } from '../../lib/formatters';
import { SheetGrabber } from '../SheetGrabber';

const PRESET_COLORS = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#6366f1', // indigo
  '#06b6d4', // cyan
  '#a855f7', // purple
  '#f59e0b', // amber
  '#f43f5e', // rose
  '#64748b', // slate
];

const CARD_NETWORKS = ['Visa', 'Mastercard', 'JCB', 'Amex', 'GPN', 'UnionPay'];

export const AccountModal: React.FC = () => {
  const {
    isAddAccountOpen,
    setIsAddAccountOpen,
    editingAccount,
    setEditingAccount,
    addAccount,
    updateAccount,
    deleteAccount,
    showNotification,
  } = useFinance();

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [balance, setBalance] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [color, setColor] = useState('#3b82f6');

  // Credit card specific states
  const [creditLimit, setCreditLimit] = useState('');
  const [billingDate, setBillingDate] = useState('25');
  const [dueDate, setDueDate] = useState('10');
  const [cardNetwork, setCardNetwork] = useState('Visa');
  const [last4Digits, setLast4Digits] = useState('');

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const wasOpenRef = React.useRef(false);
  const lastEditingAccountIdRef = React.useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isAddAccountOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentEditingId = editingAccount ? editingAccount.id : null;
      const isEditingAccountChanged = currentEditingId !== lastEditingAccountIdRef.current;

      if (isFreshOpen || isEditingAccountChanged) {
        setIsSubmitting(false);
        wasOpenRef.current = true;
        lastEditingAccountIdRef.current = currentEditingId;

        if (editingAccount) {
          setName(editingAccount.name);
          setType(editingAccount.type);
          setBalance(editingAccount.balance.toString());
          setAccountNumber(editingAccount.accountNumber || '');
          setColor(editingAccount.color || '#3b82f6');
          setCreditLimit(editingAccount.creditLimit ? editingAccount.creditLimit.toString() : '');
          setBillingDate(editingAccount.billingDate ? editingAccount.billingDate.toString() : '25');
          setDueDate(editingAccount.dueDate ? editingAccount.dueDate.toString() : '10');
          setCardNetwork(editingAccount.cardNetwork || 'Visa');
          setLast4Digits(editingAccount.last4Digits || '');
        } else {
          resetFields();
        }
        setError('');
        setConfirmDelete(false);
      }
    } else {
      wasOpenRef.current = false;
      lastEditingAccountIdRef.current = undefined;
    }
  }, [isAddAccountOpen, editingAccount]);

  const resetFields = () => {
    setIsSubmitting(false);
    setName('');
    setType('bank');
    setBalance('0');
    setAccountNumber('');
    setColor('#3b82f6');
    setCreditLimit('0');
    setBillingDate('25');
    setDueDate('10');
    setCardNetwork('Visa');
    setLast4Digits('');
    setError('');
  };

  const handleTypeChange = (newType: AccountType) => {
    setType(newType);
    setBalance('0');
    setCreditLimit('0');
    setError('');
  };

  const handleClose = () => {
    resetFields();
    setEditingAccount(null);
    setIsAddAccountOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter an account name');
      return;
    }

    const parsedBalance = Number(balance);
    if (isNaN(parsedBalance)) {
      setError('Please enter a valid numeric balance / debt');
      return;
    }

    let parsedLimit = undefined;
    if (type === 'credit_card' || type === 'paylater') {
      parsedLimit = Number(creditLimit);
      if (isNaN(parsedLimit) || parsedLimit <= 0) {
        setError('Please enter a valid credit limit');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        name: name.trim(),
        type,
        balance: parsedBalance,
        accountNumber: accountNumber.trim() || undefined,
        color,
      };

      if (type === 'credit_card' || type === 'paylater') {
        payload.creditLimit = parsedLimit;
        payload.billingDate = Number(billingDate) || 25;
        payload.dueDate = Number(dueDate) || 10;
        payload.cardNetwork = cardNetwork;
        payload.last4Digits = last4Digits.trim() || undefined;
      }

      if (editingAccount) {
        await updateAccount(editingAccount.id, payload);
        showNotification({
          type: 'success',
          title: 'Account Updated',
          accountName: payload.name,
        });
      } else {
        await addAccount(payload);
        showNotification({
          type: 'success',
          title: 'Account Added',
          accountName: payload.name,
          amount: payload.balance,
        });
      }

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save account');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingAccount) return;
    const accountToDeleteName = editingAccount.name;
    setIsSubmitting(true);
    try {
      await deleteAccount(editingAccount.id);
      showNotification({
        type: 'info',
        title: 'Account Deleted',
        accountName: accountToDeleteName,
      });
      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete account');
      setIsSubmitting(false);
    }
  };

  if (!isAddAccountOpen) return null;

  const isCreditFacility = type === 'credit_card' || type === 'paylater';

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
              {editingAccount ? 'Edit Account' : 'Add Account'}
            </h3>
            <p className="text-xs text-ink-soft truncate">
              {editingAccount
                ? 'Update details, balance, or credit limit'
                : 'Bank, credit card, PayLater, or cash wallet'}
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

        {/* Form Body */}
        <form
          id="account-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Segmented Account Type Selector */}
          <div className="grid grid-cols-4 p-0.5 bg-ink/5 rounded-full">
            {(
              [
                { id: 'bank', label: 'Bank' },
                { id: 'credit_card', label: 'Card' },
                { id: 'paylater', label: 'PayLater' },
                { id: 'cash', label: 'Cash' },
              ] as { id: AccountType; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => handleTypeChange(tab.id)}
                className={`py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                  type === tab.id
                    ? 'bg-sheet text-ink shadow-sm '
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Account Name */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink flex items-center gap-1">
              <Wallet className="w-3 h-3 text-ink-soft" />
              <span>{isCreditFacility ? 'Card / Provider Name' : 'Account Name'}</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                type === 'credit_card'
                  ? 'e.g. BCA Visa Platinum, Mandiri Card'
                  : type === 'paylater'
                  ? 'e.g. GoPayLater, ShopeePayLater'
                  : 'e.g. BCA Main, Cash Wallet...'
              }
              className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink placeholder:text-ink-soft focus:outline-none transition-colors"
              required
              autoFocus
            />
          </div>

          {/* Hero Balance / Debt Card */}
          <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink">
                {isCreditFacility ? 'Used Credit / Current Bill' : 'Current Balance'}
              </label>
              {balance && !isNaN(Number(balance)) && (
                <span
                  className={` font-semibold tabular-nums ${
                    isCreditFacility
                      ? 'text-warn '
                      : 'text-income '
                  }`}
                >
                  {formatIdr(Number(balance))}
                </span>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft select-none">
                Rp
              </span>
              <input
                type="number"
                step="any"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="0"
                className="w-full bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-8.5 pr-3 py-2.5 text-base font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums transition-colors"
                required
              />
            </div>

            {isCreditFacility && (
              <div className="flex items-center justify-between text-xs text-ink-soft">
                <span>Available Limit:</span>
                <strong className=" tabular-nums text-income">
                  {formatIdr(Math.max(0, Number(creditLimit || 0) - Number(balance || 0)))}
                </strong>
              </div>
            )}
          </div>

          {/* Credit Card / PayLater Specific Fields */}
          {isCreditFacility && (
            <div className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2">
              <div className={`grid ${type === 'credit_card' ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">
                    Credit Limit (IDR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft">
                      Rp
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      placeholder="20000000"
                      className="w-full h-8.5 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-7.5 pr-2 text-sm font-semibold text-ink tabular-nums focus:outline-none"
                      required
                    />
                  </div>
                </div>

                {type === 'credit_card' && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-ink">
                      Card Network
                    </label>
                    <select
                      value={cardNetwork}
                      onChange={(e) => setCardNetwork(e.target.value)}
                      className="w-full h-8.5 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none"
                    >
                      {CARD_NETWORKS.map((net) => (
                        <option key={net} value={net}>
                          {net}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className={`grid ${type === 'credit_card' ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                {type === 'credit_card' && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-ink">
                      Last 4
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={last4Digits}
                      onChange={(e) => setLast4Digits(e.target.value)}
                      placeholder="4821"
                      className="w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink focus:outline-none"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">
                    Billing Day
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={billingDate}
                    onChange={(e) => setBillingDate(e.target.value)}
                    className="w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink">
                    Due Day
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Account Number (Optional) */}
          {!isCreditFacility && type !== 'cash' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <Hash className="w-3 h-3 text-ink-soft" />
                <span>Account Number (Optional)</span>
              </label>
              <input
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="e.g. 521098231 or •••• 4821"
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none "
              />
            </div>
          )}

          {/* Color Tag */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="text-xs font-medium text-ink flex items-center gap-1 shrink-0">
              <Palette className="w-3 h-3 text-ink-soft" />
              <span>Color</span>
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                    color === c
                      ? 'scale-110 border-rule ring-2 ring-accent/30'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
        </form>

        {/* Compact Footer */}
        <div className="shrink-0 px-4 py-2.5 bg-ink/[0.04] border-t border-rule flex items-center justify-between gap-2">
          {editingAccount ? (
            confirmDelete ? (
              // Confirming takes the whole footer: one question, one way back, one red action
              <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <span className="text-sm font-medium text-ink truncate">Delete this account?</span>
                <span className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={isSubmitting}
                    className="h-11 px-5 rounded-full text-sm font-semibold text-ink-soft bg-ink/5 hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSubmitting}
                    className="h-11 px-5 rounded-full bg-expense text-sm font-bold text-on-accent hover:opacity-90 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {isSubmitting ? 'Deleting...' : 'Delete'}
                  </button>
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-9 px-3.5 flex items-center gap-1 text-xs font-semibold text-expense hover:bg-expense/10 rounded-full cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )
          ) : (
            <div />
          )}

          <div className={confirmDelete && editingAccount ? 'hidden' : 'flex items-center gap-2'}>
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
              form="account-modal-form"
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
                  <span>{editingAccount ? 'Save Changes' : 'Add Account'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
