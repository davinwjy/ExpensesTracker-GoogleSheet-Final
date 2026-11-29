import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Receipt,
  WalletCards,
  TrendingUp,
  PieChart,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Wallet,
  Shield,
  Target,
  LogOut,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { formatIdr, formatUsd } from '../lib/formatters';
import { isUserAdmin } from '../lib/admin';

interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
}) => {
  const { user, logout, lockApp } = useAuth();
  const {
    activeTab,
    setActiveTab,
    accounts,
    transactions,
    investments,
    budgets,
    stats,
    usdIdrRate,
    isPrivacyMode,
    togglePrivacyMode,
  } = useFinance();

  const isAdmin = isUserAdmin(user);

  const displayName = React.useMemo(() => {
    if (user?.name && user.name.trim()) return user.name.trim();
    if (user?.email) {
      const localPart = user.email.split('@')[0] || 'User';
      return localPart
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (l) => l.toUpperCase());
    }
    return 'Guest User';
  }, [user]);

  const userInitials = React.useMemo(() => {
    const parts = displayName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase() || 'WT';
  }, [displayName]);

  const navItems = [
    {
      id: 'dashboard' as const,
      label: 'Dashboard',
      icon: LayoutDashboard,
      count: null,
    },
    {
      id: 'expenses' as const,
      label: 'Transactions',
      icon: Receipt,
      count: transactions.length > 0 ? transactions.length : null,
    },
    {
      id: 'budgeting' as const,
      label: 'Budgeting',
      icon: Target,
      count: budgets.length > 0 ? budgets.length : null,
    },
    {
      id: 'accounts' as const,
      label: 'Accounts',
      icon: WalletCards,
      count: accounts.length > 0 ? accounts.length : null,
    },
    {
      id: 'investments' as const,
      label: 'Portfolio',
      icon: TrendingUp,
      count: investments.length > 0 ? investments.length : null,
    },
    {
      id: 'stats' as const,
      label: 'Analytics',
      icon: PieChart,
      count: null,
    },
    ...(isAdmin
      ? [
          {
            id: 'admin' as const,
            label: 'Admin Console',
            icon: Shield,
            count: 'Admin',
          },
        ]
      : []),
  ];

  const netWorthIdr = stats?.totalNetWorthIdr || 0;
  const netWorthUsd = usdIdrRate > 0 ? netWorthIdr / usdIdrRate : 0;

  const handleSelectNav = (
    tabId: 'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'admin'
  ) => {
    setActiveTab(tabId);
    onCloseMobile();
  };

  // Drawer mobile tidak pernah ciut: state ciut hanya berlaku untuk sidebar desktop.
  const renderSidebarContent = (layoutScope: 'desktop' | 'mobile') =>
    renderSidebarBody(layoutScope, layoutScope === 'desktop' ? isCollapsed : false);

  const renderSidebarBody = (layoutScope: 'desktop' | 'mobile', isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-paper border-r border-rule text-ink select-none">
      {/* 1. CLEAN BRAND HEADER (Aligned with h-16 TopHeader) */}
      <div
        className={`h-16 border-b border-rule flex items-center justify-between shrink-0 ${
          isCollapsed ? 'px-2.5 justify-center' : 'px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectNav('dashboard')}
          className="flex items-center gap-2.5 text-left focus:outline-none cursor-pointer group min-w-0"
          title="WealthTrack Pro"
        >
          <div className="w-7 h-7 flex items-center justify-center text-accent group-hover:opacity-80 transition-opacity shrink-0">
            <Wallet className="w-5 h-5 stroke-[1.8]" />
          </div>
          {!isCollapsed && (
            <span className="font-serif font-semibold text-lg text-ink truncate whitespace-nowrap">
              WealthTrack
            </span>
          )}
        </button>

        {/* Mobile Close Button */}
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden w-7 h-7 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/5 transition-colors cursor-pointer shrink-0"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Desktop Collapse Toggle */}
        {!isCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex w-7 h-7 items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/5 transition-colors cursor-pointer shrink-0"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Expand button when collapsed on desktop */}
      {isCollapsed && (
        <div className="hidden lg:flex justify-center pt-3 pb-1">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-8 h-8 flex items-center justify-center text-ink-soft hover:text-ink rounded-control hover:bg-ink/5 transition-colors cursor-pointer"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. UNIFIED NAVIGATION MENU */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`relative w-full flex items-center gap-3 px-3 py-2 text-[13px] rounded-control transition-colors cursor-pointer group ${
                isActive
                  ? 'text-ink font-semibold'
                  : 'text-ink-soft hover:text-ink hover:bg-ink/5'
              } ${isCollapsed ? 'justify-center px-0 h-10 w-10 mx-auto' : ''}`}
              title={isCollapsed ? item.label : undefined}
            >
              {isActive && (
                <motion.div
                  layoutId={`sidebar-solid-pill-${layoutScope}`}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent pointer-events-none"
                />
              )}

              <Icon
                className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                  isActive
                    ? 'text-accent stroke-[2]'
                    : 'text-ink-soft group-hover:text-ink'
                }`}
              />

              {!isCollapsed && (
                <>
                  <span className="relative z-10 flex-1 text-left truncate whitespace-nowrap">
                    {item.label}
                  </span>
                  {item.count !== null && (
                    <span
                      className={`relative z-10 text-xs tabular-nums whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'text-accent font-semibold'
                          : 'text-ink-soft'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. QUIET BOTTOM NET WORTH FOOTNOTE (Only when expanded) */}
      {!isCollapsed && (
        <div className="px-4 py-3 border-t border-rule shrink-0">
          <div className="flex items-center justify-between text-xs text-ink-soft mb-1">
            <span className="font-medium">Total Net Worth</span>
            <button
              type="button"
              onClick={togglePrivacyMode}
              className="text-ink-soft hover:text-ink p-0.5 rounded-control transition-colors cursor-pointer"
              title={isPrivacyMode ? 'Show values' : 'Hide values'}
            >
              {isPrivacyMode ? (
                <EyeOff className="w-3.5 h-3.5 text-warn" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div
            className={`font-serif font-semibold text-lg text-ink truncate lining-nums tabular-nums ${
              isPrivacyMode ? 'privacy-blur' : ''
            }`}
          >
            {formatIdr(netWorthIdr)}
          </div>

          <div
            className={`text-xs text-ink-soft truncate mt-0.5 tabular-nums ${
              isPrivacyMode ? 'privacy-blur' : ''
            }`}
          >
            ≈ {formatUsd(netWorthUsd)}
          </div>
        </div>
      )}

      {/* 4. USER PROFILE FOOTER */}
      <div
        className={`border-t border-rule shrink-0 ${
          isCollapsed ? 'p-2.5 flex justify-center' : 'px-3.5 py-3'
        }`}
      >
        {isCollapsed ? (
          <div
            className="w-8 h-8 rounded-control bg-ink/10 text-ink font-semibold text-xs flex items-center justify-center"
            title={`${displayName}${user?.email ? ` (${user.email})` : ''}`}
          >
            {userInitials}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-control bg-ink/10 text-ink font-semibold text-xs flex items-center justify-center shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-ink truncate leading-tight">
                  {displayName}
                </div>
                {user?.email && (
                  <div className="text-xs text-ink-soft truncate leading-tight mt-0.5">
                    {user.email}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  lockApp();
                }}
                title="Lock App"
                className="w-7 h-7 rounded-control flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={logout}
                title="Sign Out"
                className="w-7 h-7 rounded-control flex items-center justify-center text-ink-soft hover:text-expense hover:bg-expense/10 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Left Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-300 ease-in-out ${
          isCollapsed ? 'w-18' : 'w-56'
        }`}
      >
        <div
          className="fixed inset-y-0 left-0 z-30 transition-all duration-300 ease-in-out"
          style={{ width: isCollapsed ? '4.5rem' : '14rem' }}
        >
          {renderSidebarContent('desktop')}
        </div>
      </aside>

      {/* Mobile Drawer (with backdrop) */}
      <AnimatePresence>
        {isMobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className="relative w-64 max-w-[85vw] h-full shadow-2xl z-10"
            >
              {renderSidebarContent('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
