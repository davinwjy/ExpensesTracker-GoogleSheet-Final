import React, { useState } from 'react';
import {
  X,
  Plus,
  Layers,
  Trash2,
  AlertCircle,
  Check,
  ShieldCheck,
  TrendingUp,
  Edit2,
  RotateCcw,
  Lock,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { HoldingType } from '../../types';
import { SheetGrabber } from '../SheetGrabber';
import { CURRENCIES, getIdrRate, hasLiveRate, isForeignCurrency, normalizeCurrency } from '../../lib/currency';
import { formatIdr } from '../../lib/formatters';
import { isMultiCurrencyClass } from '../../lib/holdingTypes';

const COLOR_OPTIONS: { id: string; label: string; class: string; border: string }[] = [
  { id: 'emerald', label: 'Emerald', class: 'bg-[#5e8c61]/15 text-[#3e6f43] dark:text-[#8fc293]', border: 'border-[#5e8c61]/50' },
  { id: 'blue', label: 'Blue', class: 'bg-[#4f7cac]/15 text-[#2f5f8f] dark:text-[#9bbde0]', border: 'border-[#4f7cac]/50' },
  { id: 'purple', label: 'Purple', class: 'bg-[#7d6ba8]/15 text-[#5d4a8a] dark:text-[#b5a6d8]', border: 'border-[#7d6ba8]/50' },
  { id: 'amber', label: 'Amber', class: 'bg-[#c9a227]/15 text-[#8a6d12] dark:text-[#e0c56a]', border: 'border-[#c9a227]/50' },
  { id: 'teal', label: 'Teal', class: 'bg-[#3e9099]/15 text-[#2a6f77] dark:text-[#7fc4cc]', border: 'border-[#3e9099]/50' },
  { id: 'rose', label: 'Rose', class: 'bg-[#b5607a]/15 text-[#8f3f58] dark:text-[#e0a0b3]', border: 'border-[#b5607a]/50' },
  { id: 'indigo', label: 'Indigo', class: 'bg-[#5b6fa8]/15 text-[#42538a] dark:text-[#a3b1de]', border: 'border-[#5b6fa8]/50' },
];

/** Select value standing for "any currency" (not a currency code). */
const MULTI_VALUE = '__multi__';

export const HoldingTypesModal: React.FC = () => {
  const {
    isHoldingTypesModalOpen,
    setIsHoldingTypesModalOpen,
    holdingTypes,
    addHoldingType,
    updateHoldingType,
    deleteHoldingType,
    investments,
    usdIdrRate,
    showNotification,
  } = useFinance();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [defaultCurrency, setDefaultCurrency] = useState<string>('IDR');
  // True when the class holds several currencies and each asset picks its own
  const [isMulti, setIsMulti] = useState(false);
  const [example, setExample] = useState('');
  const [badgeColor, setBadgeColor] = useState('blue');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (!isHoldingTypesModalOpen) return null;

  // A class that already holds assets keeps its currency: their amounts are recorded in it,
  // so switching would silently turn e.g. $35 into Rp 35.
  const editingAssetCount = editingId ? investments.filter((i) => i.category === editingId).length : 0;
  const isCurrencyLocked = editingAssetCount > 0;

  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setDefaultCurrency('IDR');
    setIsMulti(false);
    setExample('');
    setBadgeColor('blue');
    setError('');
    setDeletingId(null);
  };

  const handleClose = () => {
    resetForm();
    setSuccess('');
    setIsHoldingTypesModalOpen(false);
  };

  const handleStartEdit = (ht: HoldingType) => {
    setEditingId(ht.id);
    setLabel(ht.label);
    setDefaultCurrency(normalizeCurrency(ht.defaultCurrency));
    setIsMulti(isMultiCurrencyClass(ht));
    setExample(ht.example || '');
    setBadgeColor(ht.badgeColor || (isForeignCurrency(ht.defaultCurrency) ? 'purple' : 'blue'));
    setError('');
    setSuccess('');
    setDeletingId(null);
  };

  const handleCancelEdit = () => {
    resetForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError('Please enter a holding type name');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingId) {
        await updateHoldingType(editingId, {
          label: trimmedLabel,
          defaultCurrency: isMulti ? 'USD' : defaultCurrency,
          multiCurrency: isMulti,
          // Sent even when empty, so clearing the field really clears it
          example: example.trim(),
          badgeColor,
        });
        showNotification({
          type: 'success',
          title: 'Asset Class Updated',
          accountName: trimmedLabel,
        });
        setSuccess(`Asset class "${trimmedLabel}" updated.`);
        resetForm();
      } else {
        await addHoldingType({
          label: trimmedLabel,
          defaultCurrency: isMulti ? 'USD' : defaultCurrency,
          multiCurrency: isMulti,
          example: example.trim() || undefined,
          badgeColor,
        });
        showNotification({
          type: 'success',
          title: 'Asset Class Added',
          accountName: trimmedLabel,
        });
        setSuccess(`Asset class "${trimmedLabel}" created.`);
        resetForm();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save holding type');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    setSuccess('');
    try {
      const target = holdingTypes.find((h) => h.id === id);
      await deleteHoldingType(id);
      showNotification({
        type: 'info',
        title: 'Asset Class Deleted',
        accountName: target?.label,
      });
      setSuccess('Asset class deleted.');
      setDeletingId(null);
      if (editingId === id) {
        resetForm();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to delete holding type');
    }
  };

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
              Manage Asset Classes
            </h3>
            <p className="text-xs text-ink-soft truncate">
              Holding categories & their currency
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="w-7 h-8 flex items-center justify-center text-ink-soft hover:text-ink rounded-full hover:bg-ink/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain">
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-2.5 rounded-[14px] bg-income/10 text-income text-xs">
              <Check className="w-3.5 h-3.5 shrink-0 text-income" />
              <span>{success}</span>
            </div>
          )}

          {/* Form: Add or Edit Holding Type */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 rounded-[18px] bg-ink/[0.04] space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink flex items-center gap-1">
                {editingId ? (
                  <Edit2 className="w-3 h-3 text-warn" />
                ) : (
                  <Layers className="w-3 h-3 text-ink" />
                )}
                <span>
                  {editingId ? `Edit: ${label || editingId}` : 'New Asset Class'}
                </span>
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-xs text-ink-soft hover:text-ink flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Cancel Edit</span>
                </button>
              )}
            </div>

            {/* Name / Label & Example */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-ink">
                  Class Name
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Gold, SBN Bonds..."
                  className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink placeholder:text-ink-soft focus:outline-none"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-ink">
                  Examples (Optional)
                </label>
                <input
                  type="text"
                  value={example}
                  onChange={(e) => setExample(e.target.value)}
                  placeholder="Antam, ORI024..."
                  className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm text-ink placeholder:text-ink-soft focus:outline-none"
                />
              </div>
            </div>

            {/* Currency the assets of this class are held in */}
            <div className="space-y-1">
              <label htmlFor="holding-type-currency" className="text-xs font-medium text-ink">
                Currency
              </label>
              <select
                id="holding-type-currency"
                value={isMulti ? MULTI_VALUE : defaultCurrency}
                onChange={(e) => {
                  const multi = e.target.value === MULTI_VALUE;
                  setIsMulti(multi);
                  if (!multi) setDefaultCurrency(e.target.value);
                }}
                disabled={isCurrencyLocked}
                aria-describedby={isCurrencyLocked ? 'holding-type-currency-locked' : undefined}
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] px-3 text-sm font-medium text-ink focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value={MULTI_VALUE}>Any currency · chosen for each asset</option>
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
              {isCurrencyLocked && (
                <p id="holding-type-currency-locked" className="text-xs text-ink-soft flex items-start gap-1">
                  <Lock className="w-3 h-3 mt-0.5 shrink-0" />
                  <span>
                    Locked: {editingAssetCount} {editingAssetCount === 1 ? 'asset uses' : 'assets use'} this class, and
                    {' '}{isMulti ? 'each keeps its own currency.' : `their amounts are recorded in ${defaultCurrency}. Make a new class for another currency.`}
                  </span>
                </p>
              )}
              {isMulti && !isCurrencyLocked && (
                <p className="text-xs text-ink-soft">You pick the currency when you add an asset to this class.</p>
              )}
              {!isMulti && isForeignCurrency(defaultCurrency) && (
                <p className="text-xs text-ink-soft tabular-nums">
                  1 {defaultCurrency} ≈ {formatIdr(getIdrRate(defaultCurrency, usdIdrRate))}
                  {hasLiveRate(defaultCurrency) ? '' : ' (estimate, updates when rates refresh)'}
                </p>
              )}
            </div>

            {/* Color Accent */}
            <div className="flex flex-wrap gap-1">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setBadgeColor(c.id)}
                  className={`px-2 py-0.5 rounded-control text-xs font-medium border transition-all cursor-pointer ${c.class} ${
                    badgeColor === c.id
                      ?`${c.border} ring-1 ring-ink/30 font-semibold`
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="h-9 px-3.5 rounded-full text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1 bg-ink hover:opacity-90 text-paper cursor-pointer transition-all disabled:opacity-50"
              >
                {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>
                  {isSubmitting
                    ? 'Saving...'
                    : editingId
                    ? 'Save Changes'
                    : 'Add Asset Class'}
                </span>
              </button>
            </div>
          </form>

          {/* List of Existing Holding Types */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Registered Asset Classes ({holdingTypes.length})
              </span>
            </div>

            <div className="divide-y divide-rule rounded-panel border border-rule bg-ink/[0.04] max-h-72 overflow-y-auto overscroll-contain">
              {holdingTypes.map((ht) => {
                const isForeign = isMultiCurrencyClass(ht) || isForeignCurrency(ht.defaultCurrency);
                const taggedCount = investments.filter((i) => i.category === ht.id).length;
                const isBeingEdited = editingId === ht.id;

                return (
                  <div
                    key={ht.id}
                    className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      isBeingEdited
                        ? 'bg-accent/5 '
                        : 'hover:bg-ink/[0.06] '
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-xs text-ink">
                          {ht.label}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                            isForeign
                              ? 'bg-accent/10 text-accent '
                              : 'bg-income/10 text-income '
                          }`}
                        >
                          {isMultiCurrencyClass(ht) ? 'Multi' : ht.defaultCurrency}
                        </span>
                        {ht.isSystem && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-ink/10 text-ink-soft flex items-center gap-0.5">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            <span>Default</span>
                          </span>
                        )}
                        <span className="text-xs text-ink-soft flex items-center gap-0.5 tabular-nums">
                          <TrendingUp className="w-2.5 h-2.5" />
                          <span>{taggedCount}</span>
                        </span>
                      </div>
                      {ht.example && (
                        <p className="text-xs text-ink-soft mt-0.5 truncate">
                          {ht.example}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(ht)}
                        title="Edit asset class"
                        className="p-1 rounded-control text-ink-soft hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {!ht.isSystem && (
                        <div>
                          {deletingId === ht.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(ht.id)}
                                className="px-3 py-0.5 rounded-full bg-expense hover:opacity-90 text-on-accent text-xs font-semibold cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingId(null)}
                                className="px-1.5 py-0.5 text-ink-soft hover:text-ink text-xs cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeletingId(ht.id)}
                              disabled={taggedCount > 0}
                              title={
                                taggedCount > 0
                                  ? 'Cannot delete while active assets use this class'
                                  : 'Delete asset class'
                              }
                              className={`p-1 rounded-control transition-colors ${
                                taggedCount > 0
                                  ? 'text-ink-soft cursor-not-allowed opacity-40'
                                  : 'text-ink-soft hover:text-expense hover:bg-expense/10 cursor-pointer'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Compact Footer */}
        <div className="shrink-0 px-4 py-2.5 bg-ink/[0.04] border-t border-rule flex items-center justify-end">
          <button
            type="button"
            onClick={handleClose}
            className="h-9 px-3.5 rounded-full text-xs font-semibold text-ink hover:bg-ink/10 border border-rule transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
