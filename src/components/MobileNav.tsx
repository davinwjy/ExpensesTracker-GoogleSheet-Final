import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Receipt,
  WalletCards,
  PieChart,
  Plus,
  ArrowRightLeft,
  TrendingUp,
  ArrowDownRight,
  Target,
  X,
  ScanLine,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

export const MobileNav: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    setIsAddExpenseOpen,
    setTransactionInitialType,
    setTransactionInitialScanOpen,
    setIsTransferOpen,
    setTransferInitialMode,
    setEditingTransaction,
    isMobileQuickMenuOpen: isQuickMenuOpen,
    setIsMobileQuickMenuOpen: setIsQuickMenuOpen,
  } = useFinance();

  const leftNavTabs = [
    { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'expenses' as const, label: 'Transaction', icon: Receipt },
  ];

  const rightNavTabs = [
    { id: 'investments' as const, label: 'Portfolio', icon: TrendingUp },
    { id: 'accounts' as const, label: 'Accounts', icon: WalletCards },
  ];

  return (
    <>
      <AnimatePresence>
        {/* Backdrop */}
        {isQuickMenuOpen && (
          <motion.div
            key="quick-menu-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setIsQuickMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
        )}

        {/* Streamlined Quick Action Sheet */}
        {isQuickMenuOpen && (
          <motion.div
            key="quick-menu-sheet"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-20 inset-x-4 z-50 p-4 bg-sheet border border-rule rounded-panel shadow-lg space-y-2.5 max-w-sm mx-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-rule">
              <span className="text-[13px] font-semibold text-ink">Quick Actions</span>
              <button
                onClick={() => setIsQuickMenuOpen(false)}
                className="p-1 text-ink-soft hover:text-ink rounded-control cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setEditingTransaction(null);
                  setTransactionInitialType('expense');
                  setTransactionInitialScanOpen(true);
                  setIsAddExpenseOpen(true);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-control bg-accent/10 hover:bg-accent/15 text-ink transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-control bg-accent text-on-accent flex items-center justify-center shrink-0">
                  <ScanLine className="w-4 h-4" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Scan Bill / Payment</p>
                  <p className="text-xs text-ink-soft truncate">Camera, upload, or paste screenshot</p>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setEditingTransaction(null);
                  setTransactionInitialType('expense');
                  setTransactionInitialScanOpen(false);
                  setIsAddExpenseOpen(true);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-control hover:bg-ink/5 text-ink transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Record Expense</p>
                  <p className="text-xs text-ink-soft truncate">Deduct from bank or cash</p>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setEditingTransaction(null);
                  setTransactionInitialType('income');
                  setTransactionInitialScanOpen(false);
                  setIsAddExpenseOpen(true);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-control hover:bg-ink/5 text-ink transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-control bg-income/10 text-income flex items-center justify-center shrink-0">
                  <ArrowDownRight className="w-4 h-4" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Record Income</p>
                  <p className="text-xs text-ink-soft truncate">Salary, bonus, freelance deposit</p>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setTransferInitialMode('bank_to_investment');
                  setIsTransferOpen(true);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-control hover:bg-ink/5 text-ink transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Bank to Investment</p>
                  <p className="text-xs text-ink-soft truncate">Directly fund stocks, crypto, USD</p>
                </div>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setTransferInitialMode('account_to_account');
                  setIsTransferOpen(true);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-control hover:bg-ink/5 text-ink transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-control bg-ink/5 text-ink-soft flex items-center justify-center shrink-0">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Account Transfer</p>
                  <p className="text-xs text-ink-soft truncate">Transfer between accounts</p>
                </div>
              </button>
            </div>

            {/* 1-Tap Workspace Shortcuts for Budgeting & Analytics */}
            <div className="pt-2 border-t border-rule grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setActiveTab('budgeting');
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-control text-[13px] font-semibold border transition-colors cursor-pointer ${
                  activeTab === 'budgeting'
                    ? 'bg-accent/10 text-accent border-accent/30'
                    : 'text-ink border-rule hover:bg-ink/5'
                }`}
              >
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span>Budgeting</span>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setActiveTab('stats');
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-control text-[13px] font-semibold border transition-colors cursor-pointer ${
                  activeTab === 'stats'
                    ? 'bg-accent/10 text-accent border-accent/30'
                    : 'text-ink border-rule hover:bg-ink/5'
                }`}
              >
                <PieChart className="w-3.5 h-3.5 shrink-0" />
                <span>Analytics</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Glassmorphic Bottom Dock (Visible on Mobile & Tablet < 1024px) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-2.5 inset-x-3 sm:inset-x-6 z-30 max-w-md mx-auto rounded-panel bg-sheet border border-rule shadow-lg px-2 py-1.5 select-none"
      >
        <div className="grid grid-cols-5 items-center w-full">
          {leftNavTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (isQuickMenuOpen) setIsQuickMenuOpen(false);
                  setActiveTab(tab.id);
                }}
                className="group relative w-full min-h-[48px] flex flex-col items-center justify-center py-1 px-1 rounded-control cursor-pointer transition-colors duration-150 focus:outline-none"
              >
                {/* Active Soft Frosted Glass Capsule */}
                {isActive && (
                  <motion.div
                    layoutId="mobile-dock-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1 inset-y-0.5 rounded-control bg-ink/5 pointer-events-none"
                  />
                )}

                <div className="relative z-10 flex items-center justify-center w-7 h-6">
                  <Icon
                    className={`w-[19px] h-[19px] shrink-0 transition-all duration-150 ${
                      isActive
                        ? 'text-accent stroke-[2.2]'
                        : 'text-ink-soft group-hover:text-ink stroke-[1.9]'
                    }`}
                  />
                </div>

                <span
                  className={`relative z-10 text-[11px] leading-none mt-0.5 truncate max-w-full transition-colors duration-150 ${
                    isActive
                      ? 'text-accent font-semibold'
                      : 'text-ink-soft font-medium group-hover:text-ink'
                  }`}
                >
                  {tab.label}
                </span>

                {/* Active Bottom Dot Indicator */}
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-bottom-dot"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="relative z-10 mt-1 w-4 h-0.5 rounded-full bg-accent"
                  />
                )}
              </button>
            );
          })}

          {/* Elevated Floating Center Action Orb */}
          <div className="flex flex-col items-center justify-center w-full h-full">
            <button
              type="button"
              onClick={() => setIsQuickMenuOpen(!isQuickMenuOpen)}
              aria-label="Quick Actions"
              aria-expanded={isQuickMenuOpen}
              className={`relative -mt-6 flex items-center justify-center w-12 h-12 rounded-full ring-4 ring-sheet transition-colors duration-200 cursor-pointer focus:outline-none ${
                isQuickMenuOpen
                  ? 'bg-ink text-paper'
                  : 'bg-accent text-on-accent hover:opacity-90'
              }`}
            >
              <Plus
                className={`w-5 h-5 stroke-[2.8] transition-transform duration-200 ${
                  isQuickMenuOpen ? 'rotate-45' : 'rotate-0'
                }`}
              />
            </button>
            <span className="text-[11px] font-semibold text-accent mt-0.5">
              {isQuickMenuOpen ? 'Close' : 'Action'}
            </span>
          </div>

          {rightNavTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (isQuickMenuOpen) setIsQuickMenuOpen(false);
                  setActiveTab(tab.id);
                }}
                className="group relative w-full min-h-[48px] flex flex-col items-center justify-center py-1 px-1 rounded-control cursor-pointer transition-colors duration-150 focus:outline-none"
              >
                {/* Active Soft Frosted Glass Capsule */}
                {isActive && (
                  <motion.div
                    layoutId="mobile-dock-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-1 inset-y-0.5 rounded-control bg-ink/5 pointer-events-none"
                  />
                )}

                <div className="relative z-10 flex items-center justify-center w-7 h-6">
                  <Icon
                    className={`w-[19px] h-[19px] shrink-0 transition-all duration-150 ${
                      isActive
                        ? 'text-accent stroke-[2.2]'
                        : 'text-ink-soft group-hover:text-ink stroke-[1.9]'
                    }`}
                  />
                </div>

                <span
                  className={`relative z-10 text-[11px] leading-none mt-0.5 truncate max-w-full transition-colors duration-150 ${
                    isActive
                      ? 'text-accent font-semibold'
                      : 'text-ink-soft font-medium group-hover:text-ink'
                  }`}
                >
                  {tab.label}
                </span>

                {/* Active Bottom Dot Indicator */}
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-bottom-dot"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="relative z-10 mt-1 w-4 h-0.5 rounded-full bg-accent"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
