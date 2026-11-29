import React, { useState } from 'react';
import {
  X,
  Plus,
  Tag,
  Trash2,
  AlertCircle,
  Check,
  ShieldCheck,
  Palette,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, CATEGORY_COLORS } from '../../lib/formatters';

const PRESET_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f97316', // orange
  '#ec4899', // pink
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#6366f1', // indigo
  '#eab308', // yellow
  '#f43f5e', // rose
  '#14b8a6', // teal
  '#84cc16', // lime
  '#64748b', // slate
];

export const CategoryModal: React.FC = () => {
  const {
    isCategoryModalOpen,
    setIsCategoryModalOpen,
    customCategories,
    expenseCategories,
    incomeCategories,
    addCustomCategory,
    deleteCustomCategory,
    transactions,
    showNotification,
  } = useFinance();

  const [activeType, setActiveType] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#10b981');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (!isCategoryModalOpen) return null;

  const handleClose = () => {
    setName('');
    setError('');
    setSuccess('');
    setDeletingId(null);
    setIsCategoryModalOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a category name');
      return;
    }

    setIsSubmitting(true);
    try {
      await addCustomCategory(trimmed, activeType, color);
      showNotification({
        type: 'success',
        title: 'Category Added',
        message: `"${trimmed}" added to ${activeType === 'expense' ? 'Expense' : 'Income'} categories.`,
      });
      setSuccess(`Category "${trimmed}" added successfully.`);
      setName('');
    } catch (err: any) {
      setError(err?.message || 'Failed to add category');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, catName: string) => {
    setError('');
    setSuccess('');
    try {
      await deleteCustomCategory(id);
      showNotification({
        type: 'info',
        title: 'Category Deleted',
        message: `"${catName}" has been removed.`,
      });
      setSuccess(`Category "${catName}" removed.`);
      setDeletingId(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete category');
    }
  };

  const allDisplayedCategories = [
    ...expenseCategories.map((catName) => ({ name: catName, type: 'expense' as const })),
    ...incomeCategories.map((catName) => ({ name: catName, type: 'income' as const })),
  ];
  const expenseSystemSet = new Set<string>([...EXPENSE_CATEGORIES]);
  const incomeSystemSet = new Set<string>([...INCOME_CATEGORIES]);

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
              Manage Categories
            </h3>
            <p className="text-xs text-ink-soft truncate">
              Custom expense & income categories
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="w-7 h-7 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 overscroll-contain">
          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-control bg-expense/10 border border-rule text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-expense" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-2.5 rounded-control bg-income/10 border border-rule text-income text-xs">
              <Check className="w-3.5 h-3.5 shrink-0 text-income" />
              <span>{success}</span>
            </div>
          )}

          {/* Add New Category Card */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 rounded-panel bg-ink/[0.04] border border-rule space-y-2"
          >
            <div className="grid grid-cols-2 p-0.5 bg-ink/10 rounded-control border border-rule">
              <button
                type="button"
                onClick={() => {
                  setActiveType('expense');
                  setError('');
                  setSuccess('');
                }}
                className={`py-1 rounded-control text-xs font-semibold transition-all cursor-pointer ${
                  activeType === 'expense'
                    ? 'bg-sheet text-ink '
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveType('income');
                  setError('');
                  setSuccess('');
                }}
                className={`py-1 rounded-control text-xs font-semibold transition-all cursor-pointer ${
                  activeType === 'income'
                    ? 'bg-sheet text-ink '
                    : 'text-ink-soft hover:text-ink '
                }`}
              >
                Income
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-ink flex items-center gap-1">
                <Tag className="w-3 h-3 text-ink-soft" />
                <span>Category Name</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  activeType === 'expense'
                    ? 'e.g. Subscriptions, Coffee, Pet Care...'
                    : 'e.g. Royalties, Consulting, Dividends...'
                }
                className="w-full h-9 bg-sheet border border-rule focus:border-accent rounded-control px-2.5 text-xs font-medium text-ink placeholder:text-ink-soft focus:outline-none"
                required
                autoFocus
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-ink flex items-center gap-1 shrink-0">
                <Palette className="w-3 h-3 text-ink-soft" />
                <span>Color</span>
              </label>
              <div className="flex items-center gap-1 flex-wrap justify-end">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-5 h-5 rounded-control border transition-transform cursor-pointer ${
                      color === c
                        ? 'scale-110 border-rule ring-2 ring-accent/30'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end pt-0.5">
              <button
                type="submit"
                disabled={isSubmitting || !name.trim()}
                className="h-8 px-3 rounded-control text-xs font-semibold flex items-center gap-1 bg-accent hover:opacity-90 text-on-accent cursor-pointer transition-all disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Adding...' : 'Add Category'}</span>
              </button>
            </div>
          </form>

          {/* Registered Categories List */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Available Categories ({allDisplayedCategories.length})
              </span>
            </div>

            <div className="divide-y divide-rule rounded-panel border border-rule bg-ink/[0.04] overflow-hidden max-h-56 overflow-y-auto">
              {allDisplayedCategories.map(({ name: catName, type: catType }) => {
                const isSystem =
                  catType === 'expense'
                    ? expenseSystemSet.has(catName)
                    : incomeSystemSet.has(catName);
                const customObj = customCategories.find(
                  (c) => c.type === catType && c.name.toLowerCase() === catName.toLowerCase()
                );
                const dotColor = customObj?.color || CATEGORY_COLORS[catName] || '#154cc2';
                const txCount = transactions.filter(
                  (t) => t.category === catName && (t.type || 'expense') === catType
                ).length;

                return (
                  <div
                    key={`${catType}-${catName}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-ink/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="font-medium text-xs text-ink truncate">
                        {catName}
                      </span>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded-control font-medium capitalize shrink-0 ${
                          catType === 'expense'
                            ? 'bg-ink/10 text-ink '
                            : 'bg-income/10 text-income '
                        }`}
                      >
                        {catType}
                      </span>
                      {isSystem ? (
                        <span className="text-xs px-1.5 py-0.5 rounded-control bg-ink/10 text-ink-soft flex items-center gap-0.5 shrink-0">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>Default</span>
                        </span>
                      ) : (
                        <span className="text-xs px-1.5 py-0.5 rounded-control bg-accent/10 text-accent shrink-0">
                          Custom
                        </span>
                      )}
                      {txCount > 0 && (
                        <span className="text-xs text-ink-soft tabular-nums shrink-0">
                          · {txCount} tx
                        </span>
                      )}
                    </div>

                    {!isSystem && customObj && (
                      <div className="shrink-0">
                        {deletingId === customObj.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(customObj.id, catName)}
                              className="px-2 py-0.5 rounded-control bg-expense hover:opacity-90 text-on-accent text-xs font-semibold cursor-pointer"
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
                            onClick={() => setDeletingId(customObj.id)}
                            title="Delete custom category"
                            className="p-1 rounded-control text-ink-soft hover:text-expense hover:bg-expense/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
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
            className="h-8 px-3.5 rounded-control text-xs font-semibold text-ink hover:bg-ink/10 border border-rule transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
