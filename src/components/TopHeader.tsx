import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Menu,
  Eye,
  EyeOff,
  Plus,
  ChevronDown,
  Receipt,
  ArrowDownRight,
  TrendingUp,
  ArrowRightLeft,
  RefreshCw,
  LogOut,
  Sparkles,
  Smartphone,
  Layers,
  WifiOff,
  FileSpreadsheet,
  Sun,
  Moon,
  LayoutDashboard,
  Target,
  WalletCards,
  PieChart,
  Shield,
  Lock,
  KeyRound,
  ScanLine,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { isUserAdmin } from '../lib/admin';

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenMobileMenu,
}) => {
  const { user, logout, isFirebase, lockApp, openChangePin } = useAuth();
  const {
    activeTab,
    setActiveTab,
    isOnline,
    isSyncing,
    pendingSyncCount,
    triggerManualSync,
    isPrivacyMode,
    togglePrivacyMode,
    theme,
    toggleTheme,
    refreshData,
    isLoading,
    setIsAddExpenseOpen,
    setTransactionInitialType,
    setTransactionInitialScanOpen,
    setIsTransferOpen,
    setTransferInitialMode,
    setIsAddAccountOpen,
    setEditingTransaction,
    setEditingAccount,
    setIsGoogleSheetSetupOpen,
    isAppsScriptConnected,
    syncAppsScriptNow,
    isAppsScriptSyncing,
    isSheetsConnected,
    syncGoogleSheetsNow,
    isSheetsSyncing,
    setIsMobileAppModalOpen,
    setIsHoldingTypesModalOpen,
  } = useFinance();

  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const newMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isSyncingActive = isLoading || isAppsScriptSyncing || isSheetsSyncing;

  const handleMenuSync = async () => {
    try {
      if (isAppsScriptConnected) {
        await syncAppsScriptNow();
      } else if (isSheetsConnected) {
        await syncGoogleSheetsNow();
      } else {
        await refreshData();
      }
      setIsUserMenuOpen(false);
    } catch (err: any) {
      console.warn('Sync failed:', err);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setIsNewMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pageMeta: Record<
    string,
    { title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Net Worth & Wealth Overview',
      icon: LayoutDashboard,
    },
    expenses: {
      title: 'Transactions',
      subtitle: 'Expense, Income & Transfer Logs',
      icon: Receipt,
    },
    budgeting: {
      title: 'Budgeting',
      subtitle: 'Monthly Category Ceilings & Live Runway',
      icon: Target,
    },
    accounts: {
      title: 'Accounts & Wallets',
      subtitle: 'Bank Accounts, Cash & Credit Cards',
      icon: WalletCards,
    },
    investments: {
      title: 'Portfolio & Assets',
      subtitle: 'Crypto, Stocks, RDPU & ETFs',
      icon: TrendingUp,
    },
    stats: {
      title: 'Analytics & Reports',
      subtitle: 'Cash Flow & Asset Allocation',
      icon: PieChart,
    },
    admin: {
      title: 'Admin Console',
      subtitle: 'Users & System Configuration',
      icon: Shield,
    },
  };

  const currentMeta = pageMeta[activeTab] || pageMeta.dashboard;
  const PageIcon = currentMeta.icon;

  return (
    <header className="sticky top-0 z-20 h-16 bg-paper/95 backdrop-blur-md border-b border-rule flex items-center px-3 sm:px-5 lg:px-6 transition-colors select-none">
      <div className="flex items-center justify-between w-full gap-3">
        {/* Left: Mobile Menu Trigger + Page Icon Badge + Two-Line Contextual Title */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden flex items-center justify-center w-8 h-8 text-ink-soft hover:text-ink hover:bg-ink/5 rounded-control transition-colors cursor-pointer shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center gap-3 min-w-0"
            >
              {/* Stacked Title & Subtitle */}
              <div className="min-w-0 flex flex-col justify-center">
                <h1 className="font-serif text-lg sm:text-xl font-semibold text-ink truncate leading-tight">
                  {currentMeta.title}
                </h1>
                <p className="hidden sm:block text-xs text-ink-soft truncate leading-tight mt-0.5">
                  {currentMeta.subtitle}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Right Action Suite: Clean Uniform Fintech Toolbar */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Privacy Mode Icon Toggle */}
          <button
            type="button"
            onClick={togglePrivacyMode}
            title={
              isPrivacyMode
                ? 'Privacy Mode ON: Currency values are hidden. Click to show.'
                : 'Privacy Mode OFF: Click to hide currency values.'
            }
            className={`w-8 h-8 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
              isPrivacyMode
                ? 'bg-warn/10 hover:bg-warn/15 text-warn'
                : 'text-ink-soft hover:text-ink hover:bg-ink/5'
            }`}
            aria-label="Toggle Privacy Mode"
          >
            {isPrivacyMode ? (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {/* Theme Switcher Icon Button */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-8 h-8 rounded-control flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer"
            aria-label="Toggle Theme Mode"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-warn shrink-0" />
            ) : (
              <Moon className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {/* Quick Lock App Button */}
          <button
            type="button"
            onClick={lockApp}
            title="Lock App"
            className="w-8 h-8 rounded-control flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer"
            aria-label="Lock App"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
          </button>

          {/* Quick Action Dropdown (Desktop & Tablet) */}
          <div className="relative hidden lg:block" ref={newMenuRef}>
            <button
              type="button"
              onClick={() => setIsNewMenuOpen(!isNewMenuOpen)}
              className="h-9 flex items-center gap-1.5 px-3 rounded-control bg-accent hover:opacity-90 text-on-accent text-[13px] font-semibold transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
              <span>Quick Action</span>
              <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${isNewMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isNewMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 p-1.5 bg-sheet border border-rule rounded-panel shadow-lg z-50 animate-in fade-in zoom-in-95 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsNewMenuOpen(false);
                    setEditingTransaction(null);
                    setTransactionInitialType('expense');
                    setTransactionInitialScanOpen(true);
                    setIsAddExpenseOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left bg-accent/10 hover:bg-accent/15 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-accent text-on-accent flex items-center justify-center shrink-0">
                    <ScanLine className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Scan Bill / Payment</div>
                    <div className="text-xs text-ink-soft truncate">Camera, upload, or paste screenshot</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNewMenuOpen(false);
                    setEditingTransaction(null);
                    setTransactionInitialType('expense');
                    setTransactionInitialScanOpen(false);
                    setIsAddExpenseOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                    <Receipt className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Record Expense</div>
                    <div className="text-xs text-ink-soft truncate">Deduct from bank or cash</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNewMenuOpen(false);
                    setEditingTransaction(null);
                    setTransactionInitialType('income');
                    setTransactionInitialScanOpen(false);
                    setIsAddExpenseOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-income/10 text-income flex items-center justify-center shrink-0">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Record Income</div>
                    <div className="text-xs text-ink-soft truncate">Salary, bonus, freelance deposit</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNewMenuOpen(false);
                    setTransferInitialMode('bank_to_investment');
                    setIsTransferOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                    <TrendingUp className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Bank to Investment</div>
                    <div className="text-xs text-ink-soft truncate">Top-up stocks, crypto, USD</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNewMenuOpen(false);
                    setTransferInitialMode('account_to_account');
                    setIsTransferOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Account Transfer</div>
                    <div className="text-xs text-ink-soft truncate">Transfer between accounts</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Subtle Vertical Divider */}
          <div className="hidden sm:block w-px h-4 bg-rule mx-0.5" />

          {/* User Profile Menu Trigger */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className={`h-9 flex items-center gap-1.5 pl-1 pr-2 rounded-control border transition-colors cursor-pointer hover:bg-ink/5 ${
                isUserMenuOpen
                  ? 'border-accent/50 bg-ink/5'
                  : 'border-rule'
              }`}
              title="User Profile Menu"
            >
              <div className="w-6 h-6 rounded-control bg-ink/10 text-ink font-semibold flex items-center justify-center text-[10px]">
                {user?.name ? user.name.slice(0, 2).toUpperCase() : 'WT'}
              </div>
              <span className="hidden xl:inline-block text-[13px] font-medium text-ink max-w-[90px] truncate">
                {user?.name ? user.name.split(' ')[0] : 'Account'}
              </span>
              <ChevronDown
                className={`w-3 h-3 text-ink-soft transition-transform duration-200 ${
                  isUserMenuOpen ? 'rotate-180 text-accent' : ''
                }`}
              />
            </button>

            {isUserMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 sm:w-72 p-2 bg-sheet border border-rule rounded-panel shadow-lg z-50 animate-in fade-in zoom-in-95 space-y-0.5">
                {/* User Header Profile Card */}
                <div className="p-3 mb-1 border-b border-rule">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-control bg-ink/10 text-ink font-semibold flex items-center justify-center text-xs shrink-0">
                      {user?.name ? user.name.slice(0, 2).toUpperCase() : 'WT'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-[13px] font-semibold text-ink truncate">
                          {user?.name || 'User Account'}
                        </p>
                        {isUserAdmin(user) && (
                          <span className="text-xs px-1.5 py-0.5 rounded-control font-semibold bg-accent/10 text-accent">
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-soft truncate mt-0.5">
                        {user?.email || 'user@wealthtrack.app'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Primary Menu Options */}
                <div className="space-y-0.5">
                  {/* Google Sheet Sync Settings */}
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setIsGoogleSheetSetupOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <FileSpreadsheet className="w-4 h-4 text-ink-soft shrink-0" />
                      <span className="font-medium">Google Sheets</span>
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-control font-medium ${
                        isAppsScriptConnected || isSheetsConnected
                          ? 'bg-income/10 text-income'
                          : 'bg-ink/5 text-ink-soft'
                      }`}
                    >
                      {isAppsScriptConnected || isSheetsConnected ? 'Connected' : 'Connect'}
                    </span>
                  </button>

                  {/* Manual Data Sync */}
                  <button
                    onClick={handleMenuSync}
                    disabled={isSyncingActive}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2.5">
                      <RefreshCw
                        className={`w-4 h-4 text-ink-soft shrink-0 ${
                          isSyncingActive ? 'animate-spin text-accent' : ''
                        }`}
                      />
                      <span className="font-medium">Sync Data Now</span>
                    </span>
                    <span className="text-xs text-ink-soft">
                      {isSyncingActive ? 'Syncing...' : 'Cloud & Sheet'}
                    </span>
                  </button>

                  {/* Change 4-Digit PIN */}
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      openChangePin();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <KeyRound className="w-4 h-4 text-ink-soft shrink-0" />
                      <span className="font-medium">Change 4-Digit PIN</span>
                    </span>
                  </button>
                </div>

                <div className="border-t border-rule my-1" />

                {/* Logout Button */}
                <button
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-expense hover:bg-expense/10 rounded-control cursor-pointer transition-colors font-semibold"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
