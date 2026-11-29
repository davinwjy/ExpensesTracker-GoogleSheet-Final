import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  AlertCircle,
  Trash2,
  Target,
  Calendar,
  Tag,
  Loader2,
  Plus,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { EXPENSE_CATEGORIES, formatIdr } from '../../lib/formatters';

const PRESET_AMOUNTS = [
  { label: '500k', value: 500000 },
  { label: '1M', value: 1000000 },
  { label: '2M', value: 2000000 },
  { label: '3M', value: 3000000 },
  { label: '5M', value: 5000000 },
  { label: '10M', value: 10000000 },
];

export const BudgetModal: React.FC = () => {
  const {
    isBudgetModalOpen,
    setIsBudgetModalOpen,
    editingBudget,
    setEditingBudget,
    saveBudget,
    deleteBudget,
    transactions,
    showNotification,
    expenseCategories,
  } = useFinance();

  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState<string>('');
  const [isCustomCategory, setIsCustomCategory] = useState<boolean>(false);
  const [limit, setLimit] = useState<string>('');
  const [scope, setScope] = useState<'recurring' | 'specific'>('recurring');
  const [specificMonth, setSpecificMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const availableCategories = React.useMemo(() => {
    return Array.from(new Set<string>(expenseCategories));
  }, [expenseCategories]);

  // Compute last month & current month spending for the currently selected category
  const categoryBenchmark = React.useMemo(() => {
    const activeCat = (isCustomCategory ? customCategory : category).trim().toLowerCase();
    const now = new Date();
    const baseMonthStr =
      scope === 'specific' && specificMonth
        ? specificMonth.slice(0, 7)
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const [yNum, mNum] = baseMonthStr.split('-').map(Number);
    const prevDate = new Date(yNum || now.getFullYear(), (mNum || 1) - 2, 1);
    const prevMonthStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevMonthLabel = prevDate.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });

    let prevSpent = 0;
    let currSpent = 0;

    if (activeCat) {
      transactions.forEach((tx) => {
        if (tx.type !== 'expense' || !tx.date) return;
        if ((tx.category || '').trim().toLowerCase() !== activeCat) return;
        const cleanDate = tx.date.trim();
        if (cleanDate.startsWith(prevMonthStr)) {
          prevSpent += tx.amount;
        } else if (cleanDate.startsWith(baseMonthStr)) {
          currSpent += tx.amount;
        }
      });
    }

    const round50k = (val: number) => Math.max(100000, Math.round(val / 50000) * 50000);
    const refAmount = prevSpent > 0 ? prevSpent : currSpent;

    return {
      prevMonthLabel,
      prevSpent,
      currSpent,
      hasBenchmark: refAmount > 0,
      saverLimit: round50k(refAmount * 0.9),
      matchLimit: prevSpent > 0 ? prevSpent : round50k(currSpent),
      bufferLimit: round50k(refAmount * 1.1),
    };
  }, [isCustomCategory, customCategory, category, scope, specificMonth, transactions]);

  const wasOpenRef = React.useRef(false);
  const lastEditingBudgetIdRef = React.useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isBudgetModalOpen) {
      const isFreshOpen = !wasOpenRef.current;
      const currentEditingId = editingBudget ? editingBudget.id : null;
      const isEditingBudgetChanged = currentEditingId !== lastEditingBudgetIdRef.current;

      if (isFreshOpen || isEditingBudgetChanged) {
        setError('');
        setIsSubmitting(false);
        setConfirmDelete(false);
        wasOpenRef.current = true;
        lastEditingBudgetIdRef.current = currentEditingId;

        if (editingBudget) {
          if (availableCategories.includes(editingBudget.category)) {
            setCategory(editingBudget.category);
            setIsCustomCategory(false);
            setCustomCategory('');
          } else {
            setIsCustomCategory(true);
            setCustomCategory(editingBudget.category);
          }
          setLimit(editingBudget.monthlyLimit ? String(editingBudget.monthlyLimit) : '');
          if (editingBudget.month) {
            setScope('specific');
            setSpecificMonth(editingBudget.month);
          } else {
            setScope('recurring');
          }
        } else {
          setCategory(availableCategories[0] || EXPENSE_CATEGORIES[0]);
          setIsCustomCategory(false);
          setCustomCategory('');
          setLimit('2000000');
          setScope('recurring');
        }
      }
    } else {
      wasOpenRef.current = false;
      lastEditingBudgetIdRef.current = undefined;
    }
  }, [isBudgetModalOpen, editingBudget, availableCategories]);

  if (!isBudgetModalOpen) return null;

  const handleClose = () => {
    setIsBudgetModalOpen(false);
    setEditingBudget(null);
    setConfirmDelete(false);
  };

  const handlePresetClick = (amount: number) => {
    setLimit(String(amount));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    const targetCategory = isCustomCategory ? customCategory.trim() : category.trim();
    if (!targetCategory) {
      setError('Please select or enter a category name');
      return;
    }

    const parsedLimit = parseFloat(limit.replace(/[^0-9.]/g, ''));
    if (isNaN(parsedLimit) || parsedLimit <= 0) {
      setError('Please enter a valid monthly limit greater than Rp 0');
      return;
    }

    const targetMonth = scope === 'specific' ? specificMonth : undefined;

    setIsSubmitting(true);
    try {
      await saveBudget(
        targetCategory,
        parsedLimit,
        targetMonth,
        editingBudget?.id || undefined
      );

      showNotification({
        type: 'success',
        title: editingBudget ? 'Budget Limit Updated' : 'Budget Limit Saved',
        message: `${targetCategory}: monthly target ${formatIdr(parsedLimit)}`,
        amount: parsedLimit,
        category: targetCategory,
      });

      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save budget limit');
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingBudget?.id) return;
    const cat = editingBudget.category;
    setIsSubmitting(true);
    try {
      await deleteBudget(editingBudget.id);
      showNotification({
        type: 'info',
        title: 'Budget Limit Removed',
        category: cat,
      });
      handleClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to remove budget');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentLimitNumber = parseFloat(limit.replace(/[^0-9.]/g, '')) || 0;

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
              {editingBudget ? 'Edit Category Budget' : 'Set Category Budget'}
            </h3>
            <p className="text-xs text-ink-soft truncate">
              Monthly spending target and alerts
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="w-7 h-7 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/[0.06] transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="budget-modal-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-3.5 space-y-2.5 overscroll-contain"
        >
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-control bg-expense/10 border border-rule text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {/* Category Selection */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Tag className="w-3 h-3 text-ink-soft" />
                <span>Expense Category</span>
              </label>
              <button
                type="button"
                onClick={() => setIsCustomCategory(!isCustomCategory)}
                className="flex items-center gap-0.5 text-xs font-medium text-ink hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>{isCustomCategory ? 'From list' : 'Custom'}</span>
              </button>
            </div>

            {isCustomCategory ? (
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="e.g. Gym, Subscriptions..."
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs font-medium text-ink placeholder:text-ink-soft focus:outline-none transition-colors"
                required
                autoFocus
              />
            ) : (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs font-medium text-ink focus:outline-none transition-colors cursor-pointer"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Hero Monthly Limit Input Card */}
          <div className="p-2.5 rounded-panel bg-ink/[0.04] border border-rule space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-ink flex items-center gap-1">
                <Target className="w-3 h-3 text-ink-soft" />
                <span>Monthly Limit</span>
              </label>
              {currentLimitNumber > 0 && (
                <span className=" font-semibold tabular-nums text-ink">
                  {formatIdr(currentLimitNumber)}
                </span>
              )}
            </div>

            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft select-none">
                Rp
              </span>
              <input
                type="text"
                value={limit}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setLimit(val);
                }}
                placeholder="2000000"
                className="w-full bg-sheet border border-rule focus:border-accent rounded-control pl-8.5 pr-3 py-1.5 text-base font-semibold text-ink placeholder:text-ink-soft focus:outline-none tabular-nums transition-colors"
                required
              />
            </div>

            {/* Quick preset amount chips */}
            <div className="flex flex-wrap gap-1">
              {PRESET_AMOUNTS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePresetClick(p.value)}
                  className={`px-2 py-0.5 rounded-control text-xs font-medium border transition-colors cursor-pointer tabular-nums ${
                    currentLimitNumber === p.value
                      ? 'bg-accent/15 border-accent/30 text-accent font-semibold'
                      : 'bg-sheet hover:bg-ink/[0.06] text-ink-soft border-rule '
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Last Month Benchmark Box */}
          <div className="p-2.5 rounded-panel bg-ink/[0.04] border border-rule space-y-1.5">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between gap-1">
                <span className="text-ink-soft truncate">
                  {categoryBenchmark.prevMonthLabel}:
                </span>
                <strong className="text-ink tabular-nums shrink-0">
                  {formatIdr(categoryBenchmark.prevSpent)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-1 pl-2 border-l border-rule">
                <span className="text-ink-soft truncate">This mo:</span>
                <span className="text-ink tabular-nums shrink-0">
                  {formatIdr(categoryBenchmark.currSpent)}
                </span>
              </div>
            </div>
            {categoryBenchmark.hasBenchmark && (
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => handlePresetClick(categoryBenchmark.saverLimit)}
                  className="px-2 py-1 rounded-control text-xs font-medium bg-income/10 hover:bg-income/20 border border-rule text-income transition-colors cursor-pointer text-center"
                >
                  Save -10%
                </button>
                <button
                  type="button"
                  onClick={() => handlePresetClick(categoryBenchmark.matchLimit)}
                  className="px-2 py-1 rounded-control text-xs font-semibold bg-accent hover:opacity-90 text-on-accent transition-colors cursor-pointer text-center"
                >
                  Match 100%
                </button>
                <button
                  type="button"
                  onClick={() => handlePresetClick(categoryBenchmark.bufferLimit)}
                  className="px-2 py-1 rounded-control text-xs font-medium bg-accent/10 hover:bg-accent/20 border border-accent/30 text-accent transition-colors cursor-pointer text-center"
                >
                  Buffer +10%
                </button>
              </div>
            )}
          </div>

          {/* Budget Scope (Recurring vs Month-Specific) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-ink flex items-center gap-1">
              <Calendar className="w-3 h-3 text-ink-soft" />
              <span>Budget Period</span>
            </label>

            <div className="grid grid-cols-2 p-0.5 bg-ink/[0.04] rounded-control border border-rule">
              <button
                type="button"
                onClick={() => setScope('recurring')}
                className={`py-1.5 rounded-control text-xs font-semibold transition-all cursor-pointer ${
                  scope === 'recurring'
                    ? 'bg-sheet text-ink border border-rule '
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Every Month
              </button>

              <button
                type="button"
                onClick={() => setScope('specific')}
                className={`py-1.5 rounded-control text-xs font-semibold transition-all cursor-pointer ${
                  scope === 'specific'
                    ? 'bg-sheet text-ink border border-rule '
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Specific Month
              </button>
            </div>

            {scope === 'specific' && (
              <input
                type="month"
                value={specificMonth}
                onChange={(e) => setSpecificMonth(e.target.value)}
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs font-medium text-ink focus:outline-none"
              />
            )}
          </div>
        </form>

        {/* Compact Footer */}
        <div className="shrink-0 px-4 py-2.5 bg-ink/[0.04] border-t border-rule flex items-center justify-between gap-2">
          {editingBudget ? (
            confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSubmitting}
                  className="h-8 px-2.5 rounded-control bg-expense hover:opacity-90 text-on-accent text-xs font-semibold transition-all cursor-pointer"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-8 px-2 text-ink-soft hover:text-ink text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="h-8 px-2.5 flex items-center gap-1 rounded-control text-expense hover:bg-expense/10 text-xs font-medium transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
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
              form="budget-modal-form"
              disabled={isSubmitting}
              className="h-8 px-3.5 rounded-control text-xs font-semibold flex items-center justify-center gap-1.5 bg-accent hover:opacity-90 text-on-accent transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>{editingBudget ? 'Update Budget' : 'Save Budget'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
