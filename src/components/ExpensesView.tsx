import React, { useState } from 'react';
import {
  Receipt,
  Plus,
  Filter,
  Search,
  Calendar,
  Trash2,
  Edit2,
  ArrowDownRight,
  TrendingUp,
  ArrowRightLeft,
  X,
  CreditCard,
  Lock,
  Tag,
  SlidersHorizontal,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { isSaleTransaction } from '../lib/investmentSale';
import {
  formatIdr,
  formatCurrency,
  formatMasked,
  formatDate,
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  sortTransactionsNewestFirst,
  isTransactionLocked,
  isSpendingTransaction,
  billRowText,
} from '../lib/formatters';
import { matchesSearch, parseSearchQuery } from '../lib/searchQuery';
import { Transaction } from '../types';
import { PAGE_ACTIONS, PAGE_BTN_ICON, PAGE_BTN_PRIMARY, PAGE_BTN_SECONDARY, STAGGER_ITEM, staggerStyle } from '../lib/ui';

const FILTER_FIELD =
  'w-full h-10 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[12px] text-[13px] text-ink placeholder:text-ink-soft focus:outline-none transition-colors';
const FILTER_LABEL = 'block text-[11px] font-medium text-ink-soft px-0.5';

// "Expenses" means everything spent, so it also covers card and PayLater purchases
function matchesTypeFilter(tx: Transaction, filter: string): boolean {
  if (filter === 'expense') {
    return tx.type === 'expense' || (tx.type === 'cc_debt' && isSpendingTransaction(tx));
  }
  return tx.type === filter;
}

export const ExpensesView: React.FC = () => {
  const {
    transactions,
    accounts,
    investments,
    setIsAddExpenseOpen,
    setTransactionInitialType,
    setEditingTransaction,
    deleteTransaction,
    showNotification,
    setIsCategoryModalOpen,
  } = useFinance();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAccountFilter, setSelectedAccountFilter] = useState<string>('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const getTodayStr = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Date, Month, Year filter states - default to This Month
  const [selectedYear, setSelectedYear] = useState<string>(() => getTodayStr().slice(0, 4));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayStr().slice(5, 7));
  const [selectedDate, setSelectedDate] = useState<string>(''); // YYYY-MM-DD
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'this_month' | 'this_year' | 'custom'>('this_month');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const MONTH_OPTIONS = [
    { value: '01', label: 'January' },
    { value: '02', label: 'February' },
    { value: '03', label: 'March' },
    { value: '04', label: 'April' },
    { value: '05', label: 'May' },
    { value: '06', label: 'June' },
    { value: '07', label: 'July' },
    { value: '08', label: 'August' },
    { value: '09', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
  ];

  // Available years based on transactions + current year
  const availableYears = React.useMemo(() => {
    const currentYear = new Date().getFullYear().toString();
    const yearSet = new Set<string>([currentYear]);
    transactions.forEach((tx) => {
      if (tx.date) {
        const parts = tx.date.split('-');
        if (parts[0] && parts[0].length === 4) {
          yearSet.add(parts[0]);
        }
      }
    });
    return Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  // Category filter: only categories that actually have transactions of the chosen type,
  // grouped (Pengeluaran / Pemasukan / Tagihan & biaya / Transfer & investasi) with a count.
  const categoryGroups = React.useMemo(() => {
    const groups: Record<string, Map<string, number>> = {
      expense: new Map(),
      income: new Map(),
      bills: new Map(),
      transfer: new Map(),
    };
    transactions.forEach((t) => {
      if (!t.category) return;
      if (selectedTypeFilter !== 'all' && !matchesTypeFilter(t, selectedTypeFilter)) return;
      const lock = isTransactionLocked(t, accounts);
      const key =
        t.type === 'income'
          ? 'income'
          : t.type === 'transfer' || t.type === 'bank_to_investment'
          ? 'transfer'
          : lock.isBillPayment || lock.isAdminFee
          ? 'bills'
          : 'expense';
      const map = groups[key];
      map.set(t.category, (map.get(t.category) || 0) + 1);
    });
    const labels: Record<string, string> = {
      expense: 'Expenses',
      income: 'Income',
      bills: 'Bills & admin fees',
      transfer: 'Transfers & investments',
    };
    return (['expense', 'income', 'bills', 'transfer'] as const)
      .map((key) => ({
        key,
        label: labels[key],
        items: Array.from(groups[key].entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((g) => g.items.length > 0);
  }, [selectedTypeFilter, transactions, accounts]);

  const applyPreset = (preset: 'all' | 'today' | 'this_month' | 'this_year') => {
    const today = getTodayStr();
    setDatePreset(preset);
    if (preset === 'all') {
      setSelectedYear('all');
      setSelectedMonth('all');
      setSelectedDate('');
    } else if (preset === 'today') {
      setSelectedDate(today);
      setSelectedYear(today.slice(0, 4));
      setSelectedMonth(today.slice(5, 7));
    } else if (preset === 'this_month') {
      setSelectedDate('');
      setSelectedYear(today.slice(0, 4));
      setSelectedMonth(today.slice(5, 7));
    } else if (preset === 'this_year') {
      setSelectedDate('');
      setSelectedYear(today.slice(0, 4));
      setSelectedMonth('all');
    }
  };

  const handleYearChange = (year: string) => {
    setSelectedYear(year);
    setSelectedDate('');
    setDatePreset('custom');
  };

  const handleMonthChange = (month: string) => {
    setSelectedMonth(month);
    setSelectedDate('');
    setDatePreset('custom');
  };

  const handleDateChange = (date: string) => {
    setSelectedDate(date);
    if (date) {
      const parts = date.split('-');
      if (parts[0]) setSelectedYear(parts[0]);
      if (parts[1]) setSelectedMonth(parts[1]);
      setDatePreset(date === getTodayStr() ? 'today' : 'custom');
    } else {
      setDatePreset('custom');
    }
  };

  const isAnyFilterActive =
    searchQuery.trim() !== '' ||
    selectedAccountFilter !== 'all' ||
    selectedTypeFilter !== 'all' ||
    selectedCategoryFilter !== 'all' ||
    selectedYear !== 'all' ||
    selectedMonth !== 'all' ||
    selectedDate !== '';

  // Filters beyond search + period presets (badge on the mobile "Filter" button).
  const advancedFilterCount =
    (selectedAccountFilter !== 'all' ? 1 : 0) +
    (selectedTypeFilter !== 'all' ? 1 : 0) +
    (selectedCategoryFilter !== 'all' ? 1 : 0) +
    (selectedDate ? 1 : 0);

  const TYPE_FILTER_LABELS: Record<string, string> = {
    expense: 'Expenses',
    cc_debt: 'Card & PayLater',
    income: 'Income',
    transfer: 'Transfers',
    bank_to_investment: 'Investment funding',
  };

  const activeFilterChips: { key: string; label: string; clear: () => void }[] = [
    ...(searchQuery.trim() ? [{ key: 'q', label: `“${searchQuery.trim()}”`, clear: () => setSearchQuery('') }] : []),
    ...(selectedAccountFilter !== 'all'
      ? [{
          key: 'acc',
          label: accounts.find((a) => a.id === selectedAccountFilter)?.name || 'Account',
          clear: () => setSelectedAccountFilter('all'),
        }]
      : []),
    ...(selectedTypeFilter !== 'all'
      ? [{
          key: 'type',
          label: TYPE_FILTER_LABELS[selectedTypeFilter] || selectedTypeFilter,
          clear: () => {
            setSelectedTypeFilter('all');
            setSelectedCategoryFilter('all');
          },
        }]
      : []),
    ...(selectedCategoryFilter !== 'all'
      ? [{ key: 'cat', label: selectedCategoryFilter, clear: () => setSelectedCategoryFilter('all') }]
      : []),
    ...(selectedDate
      ? [{ key: 'date', label: formatDate(selectedDate), clear: () => { setSelectedDate(''); setDatePreset('custom'); } }]
      : datePreset === 'custom' && (selectedYear !== 'all' || selectedMonth !== 'all')
      ? [{
          key: 'period',
          label: [
            selectedMonth !== 'all' ? MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label : '',
            selectedYear !== 'all' ? selectedYear : '',
          ].filter(Boolean).join(' '),
          clear: () => applyPreset('all'),
        }]
      : []),
  ];

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedAccountFilter('all');
    setSelectedTypeFilter('all');
    setSelectedCategoryFilter('all');
    setSelectedYear('all');
    setSelectedMonth('all');
    setSelectedDate('');
    setDatePreset('all');
  };

  // Smart search: text + amount filters such as "> 100rb", "50k", "100rb-250rb"
  const parsedSearch = parseSearchQuery(searchQuery);

  // Replays the list's staggered entrance when the results change (search waits
  // until typing pauses, so the list doesn't restart on every key).
  const [settledSearch, setSettledSearch] = useState(searchQuery);
  React.useEffect(() => {
    const t = setTimeout(() => setSettledSearch(searchQuery), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const listKey = [
    settledSearch,
    selectedAccountFilter,
    selectedTypeFilter,
    selectedCategoryFilter,
    selectedYear,
    selectedMonth,
    selectedDate,
  ].join('|');

  // Filter transactions (Sorted newest date first)
  const filteredTransactions = sortTransactionsNewestFirst(
    transactions.filter((tx) => {
      // Search
      if (searchQuery.trim()) {
        if (!matchesSearch(tx, parsedSearch)) return false;
      }

      // Account filter
      if (selectedAccountFilter !== 'all') {
        if (tx.accountId !== selectedAccountFilter && tx.toAccountId !== selectedAccountFilter) {
          return false;
        }
      }

      // Type filter
      if (selectedTypeFilter !== 'all') {
        if (!matchesTypeFilter(tx, selectedTypeFilter)) return false;
      }

      // Category filter
      if (selectedCategoryFilter !== 'all') {
        if (tx.category !== selectedCategoryFilter) return false;
      }

      // Date, Month, Year filter
      if (selectedDate) {
        if (tx.date !== selectedDate) return false;
      } else {
        if (selectedYear !== 'all') {
          const txYear = tx.date ? tx.date.split('-')[0] : '';
          if (txYear !== selectedYear) return false;
        }
        if (selectedMonth !== 'all') {
          const txMonth = tx.date ? tx.date.split('-')[1] : '';
          if (txMonth !== selectedMonth) return false;
        }
      }

      return true;
    })
  );

  // Card purchases count when made; card bill payments are debt settlement, not new spending
  const totalFilteredExpense = filteredTransactions
    .filter((t) => isSpendingTransaction(t))
    .reduce((sum, t) => sum + t.amount, 0);

  const totalFilteredIncome = filteredTransactions
    .filter((t) => {
      if (t.type !== 'income') return false;
      const acc = accounts.find((a) => a.id === t.accountId);
      if (acc && (acc.type === 'credit_card' || acc.type === 'paylater')) return false;
      return true;
    })
    .reduce((sum, t) => sum + t.amount, 0);

  const netCashFlow = totalFilteredIncome - totalFilteredExpense;

  // Money moved into assets; sales are shown on their own rows and are not subtracted here
  const totalFilteredInvested = filteredTransactions
    .filter((t) => t.type === 'bank_to_investment')
    .reduce((sum, t) => sum + t.amount, 0);

  const handleDelete = async (id: string) => {
    try {
      const target = transactions.find((t) => t.id === id);
      const sourceAccName = accounts.find((a) => a.id === target?.accountId)?.name;
      await deleteTransaction(id);
      showNotification({
        type: 'info',
        title: 'Transaction Deleted',
        message:
          target?.type === 'bank_to_investment'
            ? `Refunded back to ${sourceAccName || 'source account'}`
            : target?.type === 'transfer'
              ? `Reversed transfer balances`
              : undefined,
        amount: target?.amount,
        category: target?.category,
        accountName: sourceAccName,
      });
      setDeletingId(null);
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in pb-12 min-w-0">
      {/* Header & Main CTAs */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h2 className="sr-only">Transactions</h2>
          <p className="sr-only">Income, expenses, and liquidity movements</p>
          <span className="text-[13px] text-ink-soft">{filteredTransactions.length} entries</span>
        </div>

        <div className={`${PAGE_ACTIONS} grid-cols-3`}>
          <button type="button" onClick={() => setIsCategoryModalOpen(true)} className={PAGE_BTN_SECONDARY}>
            <Tag className={PAGE_BTN_ICON} />
            <span className="truncate">
              <span className="hidden sm:inline">Add </span>Category
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTransaction(null);
              setTransactionInitialType('income');
              setIsAddExpenseOpen(true);
            }}
            className={PAGE_BTN_SECONDARY}
          >
            <Plus className={PAGE_BTN_ICON} />
            <span className="truncate">
              <span className="hidden sm:inline">Add </span>Income
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTransaction(null);
              setTransactionInitialType('expense');
              setIsAddExpenseOpen(true);
            }}
            className={PAGE_BTN_PRIMARY}
          >
            <Plus className={PAGE_BTN_ICON} />
            <span className="truncate">
              <span className="hidden sm:inline">Add </span>Expense
            </span>
          </button>
        </div>
      </div>

      {/* FILTER & CONTROL PANEL */}
      <div className="space-y-3 min-w-0">
        <div className="rounded-panel bg-sheet p-3 sm:p-4 space-y-3 min-w-0">
          {/* Search + filter toggle */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, category, or > 100rb"
                className={`${FILTER_FIELD} pl-9 pr-8`}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              aria-expanded={showMoreFilters}
              className={`lg:hidden relative flex items-center gap-1.5 h-10 px-3.5 rounded-[12px] text-[13px] font-medium transition-colors cursor-pointer shrink-0 ${
                showMoreFilters || advancedFilterCount > 0
                  ? 'bg-accent/15 text-ink'
                  : 'bg-ink/[0.04] text-ink-soft hover:text-ink'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Filter</span>
              {advancedFilterCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-on-accent text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {advancedFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Quick Period Presets */}
          <div className="grid grid-cols-4 gap-0.5 p-1 rounded-full bg-ink/[0.04] min-w-0">
            {(
              [
                ['all', 'All time', datePreset === 'all' && selectedYear === 'all' && selectedMonth === 'all' && !selectedDate],
                ['today', 'Today', datePreset === 'today' || (!!selectedDate && selectedDate === getTodayStr())],
                ['this_month', 'This month', datePreset === 'this_month'],
                ['this_year', 'This year', datePreset === 'this_year'],
              ] as const
            ).map(([preset, label, active]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`h-8 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'bg-sheet text-ink font-semibold shadow-sm' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Detailed filters: collapsible on mobile, always shown on desktop */}
          <div className={`${showMoreFilters ? 'grid' : 'hidden'} lg:grid grid-cols-2 lg:grid-cols-6 gap-2 min-w-0`}>
            <label className="min-w-0 space-y-1 lg:col-span-1">
              <span className={FILTER_LABEL}>Account</span>
              <select
                value={selectedAccountFilter}
                onChange={(e) => setSelectedAccountFilter(e.target.value)}
                className={`${FILTER_FIELD} px-3 cursor-pointer`}
              >
                <option value="all">All Accounts</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.type.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-0 space-y-1 lg:col-span-1">
              <span className={FILTER_LABEL}>Type</span>
              <select
                value={selectedTypeFilter}
                onChange={(e) => {
                  setSelectedTypeFilter(e.target.value);
                  setSelectedCategoryFilter('all');
                }}
                className={`${FILTER_FIELD} px-3 cursor-pointer`}
              >
                <option value="all">All Types</option>
                <option value="expense">Expenses (-), incl. card purchases</option>
                <option value="cc_debt">Card & PayLater only</option>
                <option value="income">Income (+)</option>
                <option value="transfer">Account Transfers</option>
                <option value="bank_to_investment">Investment Funding</option>
              </select>
            </label>

            <label className="col-span-2 lg:col-span-1 min-w-0 space-y-1">
              <span className={FILTER_LABEL}>Category</span>
              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                className={`${FILTER_FIELD} px-3 cursor-pointer`}
              >
                <option value="all">
                  {selectedTypeFilter === 'income'
                    ? 'All Income Categories'
                    : selectedTypeFilter === 'expense'
                    ? 'All Expense Categories'
                    : 'All Categories'}
                </option>
                {categoryGroups.length === 1
                  ? categoryGroups[0].items.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.count})
                      </option>
                    ))
                  : categoryGroups.map((g) => (
                      <optgroup key={g.key} label={g.label}>
                        {g.items.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name} ({c.count})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                {selectedCategoryFilter !== 'all' &&
                  !categoryGroups.some((g) => g.items.some((c) => c.name === selectedCategoryFilter)) && (
                    <option value={selectedCategoryFilter}>{selectedCategoryFilter} (0)</option>
                  )}
              </select>
            </label>

            <label className="min-w-0 space-y-1">
              <span className={FILTER_LABEL}>Year</span>
              <select
                aria-label="Filter by Year"
                value={selectedYear}
                onChange={(e) => handleYearChange(e.target.value)}
                className={`${FILTER_FIELD} px-3 cursor-pointer`}
              >
                <option value="all">All years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-0 space-y-1">
              <span className={FILTER_LABEL}>Month</span>
              <select
                aria-label="Filter by Month"
                value={selectedMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                className={`${FILTER_FIELD} px-3 cursor-pointer`}
              >
                <option value="all">All months</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="col-span-2 lg:col-span-1 min-w-0 space-y-1">
              <span className={FILTER_LABEL}>Specific date</span>
              <div className="relative">
                <input
                  aria-label="Specific Date"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className={`${FILTER_FIELD} px-3 cursor-pointer ${selectedDate ? 'pr-9' : ''}`}
                />
                {selectedDate && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setSelectedDate('');
                      setDatePreset('custom');
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-soft hover:text-ink rounded-control cursor-pointer"
                    title="Clear specific date"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </label>
          </div>

          {/* Active filters summary */}
          {activeFilterChips.length > 0 && (
            <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.clear}
                    className="shrink-0 inline-flex items-center gap-1 h-7 pl-2.5 pr-2 rounded-full bg-ink/[0.05] text-xs text-ink hover:bg-ink/10 transition-colors cursor-pointer"
                  >
                    <span className="max-w-[140px] truncate">{chip.label}</span>
                    <X className="w-3 h-3 text-ink-soft" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs text-ink-soft hover:text-ink font-medium shrink-0 cursor-pointer"
              >
                Reset all
              </button>
            </div>
          )}
        </div>

        {/* Filtered Summary Figures (Compact Strip) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[13px] min-w-0">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 min-w-0">
            {[
              { label: 'Expenses', value: totalFilteredExpense, tone: 'text-expense' },
              { label: 'Inflows', value: totalFilteredIncome, tone: 'text-income' },
              { label: 'Invested', value: totalFilteredInvested, tone: 'text-accent' },
            ].map((card) => (
              <div key={card.label} className="min-w-0 rounded-[16px] bg-sheet px-3 py-2.5 sm:px-4">
                <span className="text-xs text-ink-soft block sm:inline sm:mr-1.5">{card.label}</span>
                <span
                  className={`text-[13px] font-medium tabular-nums truncate block sm:inline ${
                    card.value > 0 ? card.tone : 'text-ink-soft'
                  }`}
                >
                  {card.value > 0 ? formatIdr(card.value) : '–'}
                </span>
              </div>
            ))}

            <div className="min-w-0 rounded-[16px] bg-sheet px-3 py-2.5 sm:px-4">
              <span className="text-xs text-ink-soft block sm:inline sm:mr-1.5">Net Flow</span>
              <span
                className={`text-[13px] font-semibold tabular-nums truncate block sm:inline ${
                  netCashFlow === 0 ? 'text-ink-soft' : netCashFlow > 0 ? 'text-income' : 'text-expense'
                }`}
              >
                {netCashFlow === 0 ? '–' : `${netCashFlow > 0 ? '+' : ''}${formatIdr(netCashFlow)}`}
              </span>
            </div>
          </div>

          <div className="text-xs text-ink-soft shrink-0">
            <strong className="text-ink tabular-nums">{filteredTransactions.length}</strong> /{' '}
            <strong className="text-ink tabular-nums">{transactions.length}</strong> entries
          </div>
        </div>
      </div>

      {/* TRANSACTIONS LIST (MOBILE CARDS + DESKTOP TABLE) */}
      <div className="min-w-0 rounded-panel bg-sheet p-1.5 sm:p-2">
        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="w-7 h-7 text-ink-soft mx-auto mb-2" />
            <p className="text-sm font-semibold text-ink">No transactions found</p>
            <p className="text-xs text-ink-soft mt-1">
              Adjust your search keywords, category, or date range filter.
            </p>
          </div>
        ) : (
          <>
            {/* MOBILE CARD STACK (< 768px) */}
            <div key={`m-${listKey}`} className="md:hidden px-1 pb-1">
              {filteredTransactions.map((tx, index) => {
                const sourceAcc = accounts.find((a) => a.id === tx.accountId);
                const destAcc = accounts.find((a) => a.id === tx.toAccountId);
                const targetInv = investments.find((i) => i.id === tx.toInvestmentId);
                const lockStatus = isTransactionLocked(tx, accounts);
                const isEditable =
                  !lockStatus.locked && (tx.type === 'expense' || tx.type === 'income' || tx.type === 'cc_debt');
                const onCredit =
                  tx.type === 'cc_debt' ||
                  (tx.type === 'expense' &&
                    !!sourceAcc &&
                    (sourceAcc.type === 'credit_card' || sourceAcc.type === 'paylater'));

                const description =
                  tx.type === 'bank_to_investment'
                    ? `Funded ${targetInv?.name || 'Investment'}`
                    : tx.type === 'transfer'
                    ? isSaleTransaction(tx)
                    ? `Sold ${targetInv?.name || 'Investment'}`
                    : `Transfer to ${destAcc?.name || 'Cash'}`
                    : tx.category || 'General';

                const badge = lockStatus.isBillPayment
                  ? { label: 'Bill pay', cls: 'text-warn bg-warn/10' }
                  : lockStatus.isAdminFee
                  ? { label: 'Admin fee', cls: 'text-ink-soft bg-ink/5' }
                  : onCredit
                  ? { label: 'CC debt', cls: 'text-warn bg-warn/10' }
                  : null;

                const tone = lockStatus.isBillPayment || onCredit
                  ? 'bg-warn/10 text-warn'
                  : lockStatus.isAdminFee
                  ? 'bg-ink/5 text-ink-soft'
                  : tx.type === 'income'
                  ? 'bg-income/10 text-income'
                  : tx.type === 'expense'
                  ? 'bg-expense/10 text-expense'
                  : tx.type === 'bank_to_investment'
                  ? 'bg-accent/10 text-accent'
                  : 'bg-ink/5 text-ink-soft';

                const Icon = lockStatus.isBillPayment || onCredit
                  ? CreditCard
                  : lockStatus.isAdminFee || tx.type === 'expense'
                  ? Receipt
                  : tx.type === 'income'
                  ? ArrowDownRight
                  : tx.type === 'bank_to_investment'
                  ? TrendingUp
                  : ArrowRightLeft;

                const dayLabel = formatDate(tx.date);
                const showDayHeader = index === 0 || formatDate(filteredTransactions[index - 1].date) !== dayLabel;
                const billText = billRowText(tx, accounts, lockStatus);
                const rowTitle = billText ? billText.title : description;
                const notes = billText ? billText.notes : (tx.notes || '').trim();

                return (
                  <React.Fragment key={tx.id}>
                    {showDayHeader && (
                      <div
                        style={staggerStyle(index)}
                        className={`${STAGGER_ITEM} px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-soft ${
                          index === 0 ? 'pt-1.5' : 'pt-3'
                        }`}
                      >
                        {dayLabel}
                      </div>
                    )}
                    <div
                      onClick={() => {
                        if (isEditable && deletingId !== tx.id) {
                          setEditingTransaction(tx);
                          setIsAddExpenseOpen(true);
                        }
                      }}
                      style={staggerStyle(index)}
                      className={`${STAGGER_ITEM} flex items-center gap-2.5 px-1.5 py-1.5 rounded-control transition-colors min-w-0 ${
                        isEditable ? 'cursor-pointer hover:bg-ink/[0.04]' : 'cursor-default'
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${tone}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[13px] font-semibold text-ink truncate">{rowTitle}</span>
                          {badge && (
                            <span className={`shrink-0 text-[10px] font-semibold px-1.5 rounded-full ${badge.cls}`}>
                              {badge.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] leading-4 text-ink-soft min-w-0">
                          {notes && <span className="truncate">{notes}</span>}
                          {notes && <span aria-hidden="true">·</span>}
                          <span className={notes ? 'truncate shrink-0 max-w-[45%]' : 'truncate'}>
                            {sourceAcc?.name || destAcc?.name || 'Account'}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div
                          className={`text-[13px] font-semibold tabular-nums whitespace-nowrap ${
                            onCredit || tx.type === 'cc_debt'
                              ? 'text-warn'
                              : tx.type === 'expense'
                              ? 'text-expense'
                              : tx.type === 'income'
                              ? 'text-income'
                              : 'text-ink'
                          }`}
                        >
                          {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' || isSaleTransaction(tx) ? '+' : ''}
                          {formatIdr(tx.amount)}
                        </div>
                        {tx.type === 'bank_to_investment' && tx.amountUsd && (
                          <div className="text-[11px] leading-4 text-ink-soft tabular-nums">+{formatCurrency(tx.amountUsd, targetInv?.currency || 'USD')}</div>
                        )}
                      </div>

                      {/* Fixed-width action slot so amounts line up on every row. */}
                      {lockStatus.locked && !lockStatus.canDelete ? (
                        <div
                          className="shrink-0 w-7 flex items-center justify-center text-ink-soft/70"
                          title={lockStatus.reason || 'Locked record'}
                          aria-label={lockStatus.reason || 'Locked record'}
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div
                          className={`shrink-0 flex items-center justify-end ${deletingId === tx.id ? '' : 'w-7'}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {deletingId === tx.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDelete(tx.id)}
                                className="px-2 py-1 bg-expense hover:opacity-90 text-on-accent text-[11px] font-semibold rounded-control cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                onClick={() => setDeletingId(null)}
                                className="p-1 text-ink-soft hover:text-ink cursor-pointer"
                                aria-label="Cancel delete"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeletingId(tx.id)}
                              className="w-7 h-7 flex items-center justify-center text-ink-soft/70 hover:text-expense rounded-control hover:bg-expense/10 transition-colors cursor-pointer"
                              title={lockStatus.isBillPayment ? 'Delete payment (restores the bill and removes its admin fee)' : 'Delete transaction'}
                              aria-label="Delete transaction"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            {/* DESKTOP HIGH-DENSITY TABLE (>= 768px) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-rule text-xs text-ink-soft select-none">
                    <th className="py-2.5 px-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Type</th>
                    <th className="py-2.5 px-3 font-medium">Description / Category</th>
                    <th className="py-2.5 px-3 font-medium">Funding Account</th>
                    <th className="py-2.5 px-3 font-medium">Memo / Notes</th>
                    <th className="py-2.5 px-3 font-medium text-right">Amount (IDR)</th>
                    <th className="py-2.5 px-3 font-medium text-center">Action</th>
                  </tr>
                </thead>
                <tbody key={`d-${listKey}`} className="divide-y divide-rule">
                  {filteredTransactions.map((tx, index) => {
                    const sourceAcc = accounts.find((a) => a.id === tx.accountId);
                    const destAcc = accounts.find((a) => a.id === tx.toAccountId);
                    const targetInv = investments.find((i) => i.id === tx.toInvestmentId);

                    const lockStatus = isTransactionLocked(tx, accounts);
                    const billText = billRowText(tx, accounts, lockStatus);
                    const tableNotes = billText ? billText.notes : tx.notes || '';

                    return (
                      <tr
                        key={tx.id}
                        style={staggerStyle(index)}
                        className={`${STAGGER_ITEM} hover:bg-ink/[0.03] transition-colors group`}
                      >
                        {/* Date */}
                        <td className="py-2 px-3 text-xs tabular-nums text-ink-soft whitespace-nowrap">
                          {formatDate(tx.date)}
                        </td>

                        {/* Type */}
                        <td className="py-2 px-3 text-xs whitespace-nowrap">
                          {lockStatus.isBillPayment ? (
                            <span className="font-medium text-warn bg-warn/10 px-2 py-0.5 rounded-full">
                              Bill pay
                            </span>
                          ) : lockStatus.isAdminFee ? (
                            <span className="font-medium text-ink-soft bg-ink/5 px-2 py-0.5 rounded-full">
                              Admin fee
                            </span>
                          ) : tx.type === 'cc_debt' || (tx.type === 'expense' && sourceAcc && (sourceAcc.type === 'credit_card' || sourceAcc.type === 'paylater')) ? (
                            <span className="font-medium text-warn bg-warn/10 px-2 py-0.5 rounded-full">
                              CC debt
                            </span>
                          ) : (
                            <span
                              className={`capitalize font-medium ${
                                tx.type === 'expense'
                                  ? 'hidden'
                                  : tx.type === 'income'
                                  ? 'text-income'
                                  : 'text-ink-soft'
                              }`}
                            >
                              {tx.type === 'bank_to_investment'
                                ? 'Invest'
                                : tx.type === 'transfer'
                                ? 'Transfer'
                                : tx.type}
                            </span>
                          )}
                        </td>

                        {/* Description / Category */}
                        <td className="py-2 px-3 text-ink font-medium text-[13px]">
                          {billText
                            ? billText.title
                            : tx.type === 'bank_to_investment'
                            ? `Funded ${targetInv?.name || 'Investment'}`
                            : tx.type === 'transfer'
                            ? isSaleTransaction(tx)
                    ? `Sold ${targetInv?.name || 'Investment'}`
                    : `Transfer to ${destAcc?.name || 'Cash'}`
                            : tx.category || 'General'}
                        </td>

                        {/* Account */}
                        <td className="py-2 px-3 text-ink-soft text-xs whitespace-nowrap">
                          {sourceAcc?.name || destAcc?.name || 'Account'}
                        </td>

                        {/* Notes */}
                        <td className="py-2 px-3 text-ink-soft text-xs truncate max-w-xs">
                          {tableNotes || '—'}
                        </td>

                        {/* Amount */}
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`font-semibold text-[13px] ${
                              tx.type === 'cc_debt'
                                ? 'text-warn'
                                : tx.type === 'expense'
                                ? 'text-expense'
                                : tx.type === 'income'
                                ? 'text-income'
                                : tx.type === 'bank_to_investment'
                                ? 'text-ink'
                                : 'text-ink'
                            }`}
                          >
                            {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' || isSaleTransaction(tx) ? '+' : ''}
                            {formatIdr(tx.amount)}
                          </span>
                          {tx.type === 'bank_to_investment' && tx.amountUsd && (
                            <div className="text-xs text-ink-soft tabular-nums">
                              +{formatCurrency(tx.amountUsd, targetInv?.currency || 'USD')}
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          {lockStatus.locked && !lockStatus.canDelete ? (
                            <div
                              className="flex items-center justify-center p-1 text-ink-soft cursor-help"
                              title={lockStatus.reason || 'Locked record (protected from modification)'}
                            >
                              <Lock className="w-3.5 h-3.5 opacity-70 hover:opacity-100 transition-opacity" />
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1">
                              {!lockStatus.locked && (tx.type === 'expense' || tx.type === 'income' || tx.type === 'cc_debt') && (
                                <button
                                  onClick={() => {
                                    setEditingTransaction(tx);
                                    setIsAddExpenseOpen(true);
                                  }}
                                  className="p-1 text-ink-soft hover:text-ink rounded-control hover:bg-ink/5 transition-colors cursor-pointer"
                                  title="Edit transaction"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              )}

                              {deletingId === tx.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleDelete(tx.id)}
                                    className="px-1.5 py-0.5 bg-expense hover:opacity-90 text-on-accent text-xs font-semibold rounded-control cursor-pointer"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    onClick={() => setDeletingId(null)}
                                    className="px-1 py-0.5 text-ink-soft text-xs cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setDeletingId(tx.id)}
                                  className="p-1 text-ink-soft hover:text-expense rounded-control hover:bg-expense/10 transition-colors cursor-pointer"
                                  title="Delete transaction"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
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
    </div>
  );
};
