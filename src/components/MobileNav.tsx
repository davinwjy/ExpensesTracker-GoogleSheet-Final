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
  MessageSquareText,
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
    setIsQuickChatOpen,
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
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setIsQuickMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
        )}

        {/* Streamlined Quick Action Sheet */}
        {isQuickMenuOpen && (
          <motion.div
            key="quick-menu-sheet"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.2, ease: [0.25, 1, 0.5, 1] } }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] inset-x-4 z-50 p-3.5 bg-sheet border border-rule rounded-panel shadow-lg space-y-3 max-w-sm mx-auto"
          >
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink">Quick Actions</span>
              <button
                onClick={() => setIsQuickMenuOpen(false)}
                aria-label="Close quick actions"
                className="w-7 h-7 -mr-1 flex items-center justify-center text-ink-soft hover:text-ink rounded-full hover:bg-ink/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Fast capture: scan or chat */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setEditingTransaction(null);
                  setTransactionInitialType('expense');
                  setTransactionInitialScanOpen(true);
                  setIsAddExpenseOpen(true);
                }}
                className="flex flex-col items-start gap-2 p-3 rounded-[16px] bg-hero text-on-hero text-left hover:opacity-95 transition-opacity cursor-pointer min-w-0"
              >
                <span className="w-8 h-8 rounded-[10px] bg-white/15 flex items-center justify-center">
                  <ScanLine className="w-4 h-4" />
                </span>
                <span className="min-w-0 w-full">
                  <span className="block text-[13px] font-semibold leading-tight">Scan Bill</span>
                </span>
              </button>

              <button
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setIsQuickChatOpen(true);
                }}
                className="flex flex-col items-start gap-2 p-3 rounded-[16px] bg-accent/10 hover:bg-accent/15 text-ink text-left transition-colors cursor-pointer min-w-0"
              >
                <span className="w-8 h-8 rounded-[10px] bg-accent text-on-accent flex items-center justify-center">
                  <MessageSquareText className="w-4 h-4" />
                </span>
                <span className="min-w-0 w-full">
                  <span className="block text-[13px] font-semibold leading-tight">Log via Chat</span>
                </span>
              </button>
            </div>

            {/* Manual entries */}
            <div className="grid grid-cols-4 gap-1">
              {[
                {
                  label: 'Expense',
                  icon: Receipt,
                  tone: 'bg-expense/10 text-expense',
                  onClick: () => {
                    setEditingTransaction(null);
                    setTransactionInitialType('expense');
                    setTransactionInitialScanOpen(false);
                    setIsAddExpenseOpen(true);
                  },
                },
                {
                  label: 'Income',
                  icon: ArrowDownRight,
                  tone: 'bg-income/10 text-income',
                  onClick: () => {
                    setEditingTransaction(null);
                    setTransactionInitialType('income');
                    setTransactionInitialScanOpen(false);
                    setIsAddExpenseOpen(true);
                  },
                },
                {
                  label: 'Invest',
                  icon: TrendingUp,
                  tone: 'bg-ink/[0.06] text-ink',
                  onClick: () => {
                    setTransferInitialMode('bank_to_investment');
                    setIsTransferOpen(true);
                  },
                },
                {
                  label: 'Transfer',
                  icon: ArrowRightLeft,
                  tone: 'bg-ink/[0.06] text-ink',
                  onClick: () => {
                    setTransferInitialMode('account_to_account');
                    setIsTransferOpen(true);
                  },
                },
              ].map(({ label, icon: Icon, tone, onClick }) => (
                <button
                  key={label}
                  onClick={() => {
                    setIsQuickMenuOpen(false);
                    onClick();
                  }}
                  className="flex flex-col items-center gap-1.5 py-2 rounded-[14px] hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <span className={`w-11 h-11 rounded-[14px] flex items-center justify-center ${tone}`}>
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-[11px] font-medium text-ink">{label}</span>
                </button>
              ))}
            </div>

            {/* Workspace shortcuts */}
            <div className="grid grid-cols-2 gap-1.5 pt-2.5 border-t border-rule">
              {[
                { tab: 'budgeting' as const, label: 'Budgeting', icon: Target },
                { tab: 'stats' as const, label: 'Analytics', icon: PieChart },
              ].map(({ tab, label, icon: Icon }) => (
                <button
                  key={tab}
                  onClick={() => {
                    setIsQuickMenuOpen(false);
                    setActiveTab(tab);
                  }}
                  className={`h-9 flex items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === tab ? 'bg-accent/12 text-accent' : 'bg-ink/[0.04] text-ink hover:bg-ink/[0.08]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Glassmorphic Bottom Dock (Visible on Mobile & Tablet < 1024px) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-sheet/95 backdrop-blur-md border-t border-rule px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] select-none"
      >
        <div className="grid grid-cols-5 items-center w-full max-w-md mx-auto">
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
                <div className="relative z-10 flex items-center justify-center w-12 h-7 rounded-full">
                  {isActive && (
                    <motion.div
                      layoutId="mobile-dock-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-accent/12 pointer-events-none"
                    />
                  )}
                  <Icon
                    className={`relative w-5 h-5 shrink-0 transition-all duration-150 ${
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
              className={`relative flex items-center justify-center w-12 h-12 rounded-[16px] transition-colors duration-200 cursor-pointer focus:outline-none ${
                isQuickMenuOpen
                  ? 'bg-amber text-on-amber'
                  : 'bg-ink text-paper hover:opacity-90'
              }`}
            >
              <Plus
                className={`w-5 h-5 stroke-[2.8] transition-transform duration-200 ${
                  isQuickMenuOpen ? 'rotate-45' : 'rotate-0'
                }`}
              />
            </button>
            <span className="sr-only">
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
                <div className="relative z-10 flex items-center justify-center w-12 h-7 rounded-full">
                  {isActive && (
                    <motion.div
                      layoutId="mobile-dock-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-accent/12 pointer-events-none"
                    />
                  )}
                  <Icon
                    className={`relative w-5 h-5 shrink-0 transition-all duration-150 ${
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

              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
