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
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  formatIdr,
  formatUsd,
  formatMasked,
  formatDate,
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  sortTransactionsNewestFirst,
  isTransactionLocked,
} from '../lib/formatters';
import { Transaction } from '../types';

export const ExpensesView: React.FC = () => {
  const {
    transactions,
    accounts,
    investments,
    isPrivacyMode,
    setIsAddExpenseOpen,
    setTransactionInitialType,
    setEditingTransaction,
    deleteTransaction,
    showNotification,
    expenseCategories,
    incomeCategories,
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

  // Available categories based on selected type filter
  const availableCategories = React.useMemo(() => {
    if (selectedTypeFilter === 'expense') {
      return [...expenseCategories];
    }
    if (selectedTypeFilter === 'income') {
      return [...incomeCategories];
    }
    const set = new Set<string>();
    expenseCategories.forEach((c) => set.add(c));
    incomeCategories.forEach((c) => set.add(c));
    transactions.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [selectedTypeFilter, transactions, expenseCategories, incomeCategories]);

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

  // Filter transactions (Sorted newest date first)
  const filteredTransactions = sortTransactionsNewestFirst(
    transactions.filter((tx) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCat = tx.category.toLowerCase().includes(q);
        const matchNotes = tx.notes ? tx.notes.toLowerCase().includes(q) : false;
        if (!matchCat && !matchNotes) return false;
      }

      // Account filter
      if (selectedAccountFilter !== 'all') {
        if (tx.accountId !== selectedAccountFilter && tx.toAccountId !== selectedAccountFilter) {
          return false;
        }
      }

      // Type filter
      if (selectedTypeFilter !== 'all') {
        if (tx.type !== selectedTypeFilter) return false;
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

  // Calculate totals for filtered list (Exclude credit card usage from expenses; paybill from bank/cash counts as expense)
  const totalFilteredExpense = filteredTransactions
    .filter((t) => {
      if (t.type !== 'expense') return false;
      const acc = accounts.find((a) => a.id === t.accountId);
      if (acc && (acc.type === 'credit_card' || acc.type === 'paylater')) return false;
      return true;
    })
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

  const handleDelete = async (id: string) => {
    try {
      const target = transactions.find((t) => t.id === id);
      const sourceAccName = accounts.find((a) => a.id === target?.accountId)?.name;
      await deleteTransaction(id);
      showNotification({
        type: 'info',
        title: 'Transaksi Dihapus',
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="sr-only">
              Transactions
            </h2>
            <span className="text-[13px] text-ink-soft">
              {filteredTransactions.length} entries
            </span>
          </div>
          <p className="sr-only">
            Income, expenses, and liquidity movements
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
          <button
            onClick={() => {
              setIsCategoryModalOpen(true);
            }}
            className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-4 h-10 rounded-full bg-sheet text-ink-soft hover:text-ink text-[13px] font-semibold transition-colors cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Add Category</span>
          </button>

          <button
            onClick={() => {
              setEditingTransaction(null);
              setTransactionInitialType('expense');
              setIsAddExpenseOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-4 h-10 rounded-full bg-ink hover:opacity-90 text-paper text-[13px] font-bold transition-opacity cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Add Expense</span>
          </button>

          <button
            onClick={() => {
              setEditingTransaction(null);
              setTransactionInitialType('income');
              setIsAddExpenseOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 px-4 h-10 rounded-full bg-sheet text-income hover:bg-income/10 text-[13px] font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Add Income</span>
          </button>
        </div>
      </div>

      {/* FILTER & CONTROL PANEL */}
      <div className="space-y-3 min-w-0">
        {/* Search & Dropdown Primary Filters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 min-w-0">
          <div className="relative col-span-2 sm:col-span-1 min-w-0">
            <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memo or notes..."
              className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] pl-9 pr-8 py-2.5 text-[13px] text-ink placeholder:text-ink-soft focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="min-w-0">
            <select
              value={selectedAccountFilter}
              onChange={(e) => setSelectedAccountFilter(e.target.value)}
              className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
            >
              <option value="all">All Accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.type.replace('_', ' ')})
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <select
              value={selectedTypeFilter}
              onChange={(e) => {
                setSelectedTypeFilter(e.target.value);
                setSelectedCategoryFilter('all');
              }}
              className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="expense">Expenses (-)</option>
              <option value="cc_debt">Credit Card Debt (CC DEBT)</option>
              <option value="income">Income (+)</option>
              <option value="transfer">Account Transfers</option>
              <option value="bank_to_investment">Investment Funding</option>
            </select>
          </div>

          <div className="col-span-2 sm:col-span-1 min-w-0">
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
            >
              <option value="all">
                {selectedTypeFilter === 'income'
                  ? 'All Income Categories'
                  : selectedTypeFilter === 'expense'
                  ? 'All Expense Categories'
                  : 'All Categories'}
              </option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Date, Month & Year Filters */}
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
            {/* Quick Period Presets */}
            <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-0.5 p-1 rounded-full bg-ink/5 min-w-0 w-full sm:w-auto">
              <span className="hidden mx-1.5 sm:flex items-center gap-1 shrink-0 text-ink-soft">
                <Calendar className="w-3.5 h-3.5" />
              </span>
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className={`px-1 sm:px-3.5 h-8 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  datePreset === 'all' && selectedYear === 'all' && selectedMonth === 'all' && !selectedDate
                    ? 'bg-sheet text-ink font-semibold shadow-sm'
                    : 'text-ink-soft hover:text-ink hover:bg-ink/5'
                }`}
              >
                All time
              </button>
              <button
                type="button"
                onClick={() => applyPreset('today')}
                className={`px-1 sm:px-3.5 h-8 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  datePreset === 'today' || (selectedDate && selectedDate === getTodayStr())
                    ? 'bg-sheet text-ink font-semibold shadow-sm'
                    : 'text-ink-soft hover:text-ink hover:bg-ink/5'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyPreset('this_month')}
                className={`px-1 sm:px-3.5 h-8 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  datePreset === 'this_month'
                    ? 'bg-sheet text-ink font-semibold shadow-sm'
                    : 'text-ink-soft hover:text-ink hover:bg-ink/5'
                }`}
              >
                This month
              </button>
              <button
                type="button"
                onClick={() => applyPreset('this_year')}
                className={`px-1 sm:px-3.5 h-8 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  datePreset === 'this_year'
                    ? 'bg-sheet text-ink font-semibold shadow-sm'
                    : 'text-ink-soft hover:text-ink hover:bg-ink/5'
                }`}
              >
                This year
              </button>
            </div>

            {/* Clear all filters shortcut if active */}
            {isAnyFilterActive && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[13px] text-ink-soft hover:text-ink hover:underline font-medium flex items-center gap-0.5 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Granular Year, Month, and Exact Date Pickers */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
            <div className="min-w-0">
              <select
                aria-label="Filter by Year"
                value={selectedYear}
                onChange={(e) => handleYearChange(e.target.value)}
                className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
              >
                <option value="all">All years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <select
                aria-label="Filter by Month"
                value={selectedMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
              >
                <option value="all">All months</option>
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 min-w-0">
              <input
                aria-label="Specific Date"
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full bg-sheet border border-transparent focus:border-accent rounded-[14px] px-3 py-2.5 text-[13px] text-ink focus:outline-none cursor-pointer"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate('');
                    setDatePreset('custom');
                  }}
                  className="p-1 text-ink-soft hover:text-ink hover:bg-ink/5 rounded-control cursor-pointer shrink-0"
                  title="Clear specific date"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Filtered Summary Figures (Compact Strip) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[13px] min-w-0">
          <div className={`grid ${totalFilteredIncome > 0 ? 'grid-cols-3' : 'grid-cols-2'} sm:flex sm:flex-wrap items-stretch gap-2 min-w-0`}>
            <div className="min-w-0 rounded-[16px] bg-sheet px-3 py-2.5 sm:px-4">
              <span className="text-xs text-ink-soft block sm:inline sm:mr-1.5">Expenses</span>
              <span className={`text-[13px] font-medium text-expense tabular-nums truncate block sm:inline ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                {formatIdr(totalFilteredExpense)}
              </span>
            </div>

            {totalFilteredIncome > 0 && (
              <div className="min-w-0 rounded-[16px] bg-sheet px-3 py-2.5 sm:px-4">
                <span className="text-xs text-ink-soft block sm:inline sm:mr-1.5">Inflows</span>
                <span className={`text-[13px] font-medium text-income tabular-nums truncate block sm:inline ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                  {formatIdr(totalFilteredIncome)}
                </span>
              </div>
            )}

            <div className="min-w-0 rounded-[16px] bg-sheet px-3 py-2.5 sm:px-4">
              <span className="text-xs text-ink-soft block sm:inline sm:mr-1.5">Net Flow</span>
              <span
                className={`text-[13px] font-semibold tabular-nums truncate block sm:inline ${
                  netCashFlow === 0 ? 'text-ink-soft' : netCashFlow > 0 ? 'text-income' : 'text-expense'
                } ${isPrivacyMode ? 'privacy-blur' : ''}`}
              >
                {netCashFlow >= 0 ? '+' : ''}
                {formatIdr(netCashFlow)}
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
            <div className="md:hidden divide-y divide-rule">
              {filteredTransactions.map((tx) => {
                const sourceAcc = accounts.find((a) => a.id === tx.accountId);
                const destAcc = accounts.find((a) => a.id === tx.toAccountId);
                const targetInv = investments.find((i) => i.id === tx.toInvestmentId);
                const lockStatus = isTransactionLocked(tx, accounts);

                const description =
                  tx.type === 'bank_to_investment'
                    ? `Funded ${targetInv?.name || 'Investment'}`
                    : tx.type === 'transfer'
                    ? `Transfer to ${destAcc?.name || 'Cash'}`
                    : tx.category || 'General';

                return (
                  <div
                    key={tx.id}
                    className="py-3 px-3 space-y-1 hover:bg-ink/[0.03] transition-colors min-w-0"
                  >
                    {/* Top Row: Description + Type Badge & Amount */}
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-medium text-ink truncate">
                            {description}
                          </span>

                          {lockStatus.isBillPayment ? (
                            <span className="text-xs font-medium text-warn bg-warn/10 px-2 py-0.5 rounded-full">
                              Bill pay
                            </span>
                          ) : lockStatus.isAdminFee ? (
                            <span className="text-xs font-medium text-ink-soft bg-ink/5 px-2 py-0.5 rounded-full">
                              Admin fee
                            </span>
                          ) : tx.type === 'cc_debt' ||
                            (tx.type === 'expense' &&
                              sourceAcc &&
                              (sourceAcc.type === 'credit_card' || sourceAcc.type === 'paylater')) ? (
                            <span className="text-xs font-medium text-warn bg-warn/10 px-2 py-0.5 rounded-full">
                              CC debt
                            </span>
                          ) : (
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize ${
                                tx.type === 'expense'
                                  ? 'hidden'
                                  : tx.type === 'income'
                                  ? 'bg-income/10 text-income'
                                  : 'bg-ink/5 text-ink-soft'
                              }`}
                            >
                              {tx.type === 'bank_to_investment'
                                ? 'Invest'
                                : tx.type === 'transfer'
                                ? 'Transfer'
                                : tx.type}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-soft">
                          <span>{formatDate(tx.date)}</span>
                          <span>·</span>
                          <span className="truncate max-w-[140px]">{sourceAcc?.name || 'Account'}</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                            tx.type === 'cc_debt'
                              ? 'text-warn'
                              : tx.type === 'expense'
                              ? 'text-expense'
                              : tx.type === 'income'
                              ? 'text-income'
                              : tx.type === 'bank_to_investment'
                              ? 'text-ink'
                              : 'text-ink'
                          } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                        >
                          {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' ? '+' : ''}
                          {formatIdr(tx.amount)}
                        </span>
                        {tx.type === 'bank_to_investment' && tx.amountUsd && (
                          <div className="text-xs text-ink-soft tabular-nums">
                            +{formatUsd(tx.amountUsd)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bottom Row: Notes & Actions */}
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-ink-soft truncate min-w-0 flex-1">
                        {tx.notes ? tx.notes : 'No memo'}
                      </p>

                      <div className="shrink-0">
                        {lockStatus.locked ? (
                          <div
                            className="flex items-center gap-1 text-xs text-ink-soft"
                            title={lockStatus.reason || 'Locked record'}
                          >
                            <Lock className="w-2.5 h-2.5" />
                            <span>Locked</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            {(tx.type === 'expense' || tx.type === 'income' || tx.type === 'cc_debt') && (
                              <button
                                onClick={() => {
                                  setEditingTransaction(tx);
                                  setIsAddExpenseOpen(true);
                                }}
                                className="px-2 py-1 text-xs font-medium text-ink-soft hover:text-ink hover:bg-ink/5 rounded-control flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-2.5 h-2.5" />
                                <span>Edit</span>
                              </button>
                            )}

                            {deletingId === tx.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => handleDelete(tx.id)}
                                  className="px-2 py-1 bg-expense hover:opacity-90 text-on-accent text-xs font-semibold rounded-control cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  onClick={() => setDeletingId(null)}
                                  className="px-1.5 py-0.5 text-ink-soft text-xs cursor-pointer"
                                >
                                  Cancel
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
                      </div>
                    </div>
                  </div>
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
                <tbody className="divide-y divide-rule">
                  {filteredTransactions.map((tx) => {
                    const sourceAcc = accounts.find((a) => a.id === tx.accountId);
                    const destAcc = accounts.find((a) => a.id === tx.toAccountId);
                    const targetInv = investments.find((i) => i.id === tx.toInvestmentId);

                    const lockStatus = isTransactionLocked(tx, accounts);

                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-ink/[0.03] transition-colors group"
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
                          {tx.type === 'bank_to_investment'
                            ? `Funded ${targetInv?.name || 'Investment'}`
                            : tx.type === 'transfer'
                            ? `Transfer to ${destAcc?.name || 'Cash'}`
                            : tx.category || 'General'}
                        </td>

                        {/* Account */}
                        <td className="py-2 px-3 text-ink-soft text-xs whitespace-nowrap">
                          {sourceAcc?.name || 'Account'}
                        </td>

                        {/* Notes */}
                        <td className="py-2 px-3 text-ink-soft text-xs truncate max-w-xs">
                          {tx.notes ? tx.notes : '—'}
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
                            } ${isPrivacyMode ? 'privacy-blur' : ''}`}
                          >
                            {tx.type === 'cc_debt' || tx.type === 'expense' ? '-' : tx.type === 'income' ? '+' : ''}
                            {formatIdr(tx.amount)}
                          </span>
                          {tx.type === 'bank_to_investment' && tx.amountUsd && (
                            <div className="text-xs text-ink-soft tabular-nums">
                              +{formatUsd(tx.amountUsd)}
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          {lockStatus.locked ? (
                            <div
                              className="flex items-center justify-center p-1 text-ink-soft cursor-help"
                              title={lockStatus.reason || 'Locked record (protected from modification)'}
                            >
                              <Lock className="w-3.5 h-3.5 opacity-70 hover:opacity-100 transition-opacity" />
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1">
                              {(tx.type === 'expense' || tx.type === 'income' || tx.type === 'cc_debt') && (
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
