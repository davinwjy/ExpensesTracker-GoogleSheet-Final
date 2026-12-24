import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
  LockKeyhole,
  ShieldCheck,
  ScanLine,
  Fingerprint,
  MessageSquareText,
  Download,
  Pencil,
  Activity,
} from 'lucide-react';
import { AppLogo } from './AppLogo';
import { useAuth } from '../context/AuthContext';
import {
  authenticateBiometric,
  isBiometricAvailable,
  isBiometricUnlockEnabled,
  setBiometricUnlockEnabled,
} from '../lib/nativeBridge';
import { useFinance } from '../context/FinanceContext';
import { isUserAdmin } from '../lib/admin';
import { useNavItems } from './Sidebar';
import { AiScanKeyModal } from './Modals/AiScanKeyModal';
import { ChangePasswordModal } from './Modals/ChangePasswordModal';
import { isDemoAccountEmail } from '../lib/accessService';
import { useBackClose } from '../lib/backStack';
import { AvatarPicker, UserAvatar, applyAvatarStyleFromAccount, setAvatarRemoteSaver } from './UserAvatar';
import { firestoreService } from '../lib/firestoreService';
import { buildFinanceWorkbook, exportFileName, saveWorkbook } from '../lib/dataExport';
import { applyGeminiKeyFromAccount, getGeminiApiKey, setGeminiKeyRemoteSaver } from '../lib/geminiDirect';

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
  health: {
    title: 'Data & Sync',
    subtitle: 'Sync Status, Data Checks & App Info',
    icon: Activity,
  },
  admin: {
    title: 'Admin Console',
    subtitle: 'Users, Approvals & Announcements',
    icon: Shield,
  },
};


/** Judul halaman untuk desktop (di mobile judul tampil di header). */
export const PageHeading: React.FC = () => {
  const { activeTab } = useFinance();
  const meta = pageMeta[activeTab] || pageMeta.dashboard;
  return (
    <div className="hidden lg:block mb-5">
      <h1 className="font-serif text-[28px] font-bold text-ink leading-tight">{meta.title}</h1>
      <p className="text-sm text-ink-soft mt-0.5">{meta.subtitle}</p>
    </div>
  );
};

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

/** "Unlock with fingerprint" switch; only rendered in the Android app on devices with a sensor. */
const BiometricUnlockToggle: React.FC<{ userId?: string }> = ({ userId }) => {
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState(() => isBiometricUnlockEnabled(userId));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isBiometricAvailable().then((ok) => {
      if (!cancelled) setAvailable(ok);
    });
    setEnabled(isBiometricUnlockEnabled(userId));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!available || !userId) return null;

  const toggle = async () => {
    if (busy) return;
    if (enabled) {
      setBiometricUnlockEnabled(userId, false);
      setEnabled(false);
      return;
    }
    // Confirm the finger once before turning it on.
    setBusy(true);
    const ok = await authenticateBiometric();
    setBusy(false);
    if (ok) {
      setBiometricUnlockEnabled(userId, true);
      setEnabled(true);
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => void toggle()}
      className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
    >
      <span className="flex items-center gap-2.5">
        <Fingerprint className="w-4 h-4 text-ink-soft shrink-0" />
        <span className="font-medium">Fingerprint Unlock</span>
      </span>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
          enabled ? 'bg-accent' : 'bg-ink/15'
        } ${busy ? 'opacity-60' : ''}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-paper shadow transition-transform ${
            enabled ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
};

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
    setIsQuickChatOpen,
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
    transactions,
    accounts,
    investments,
    budgets,
    showNotification,
  } = useFinance();

  const navItems = useNavItems();
  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isAiScanKeyOpen, setIsAiScanKeyOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  useEffect(() => {
    if (!isUserMenuOpen) setIsAvatarPickerOpen(false);
    if (!isUserMenuOpen) setIsSecurityOpen(false);
  }, [isUserMenuOpen]);
  useBackClose(isNewMenuOpen, () => setIsNewMenuOpen(false));
  useBackClose(isUserMenuOpen, () => setIsUserMenuOpen(false));

  // Profile picture follows the account: load it on sign-in, save changes to Firebase.
  useEffect(() => {
    if (!isFirebase || !user?.id) {
      setAvatarRemoteSaver(null);
      return;
    }
    const userId = user.id;
    let cancelled = false;
    setAvatarRemoteSaver((id, style) => {
      firestoreService.saveUserAvatarStyle(id, style).catch((err) => console.warn('Saving avatar failed:', err));
    });
    firestoreService.getUserAvatarStyle(userId).then((style) => {
      if (!cancelled && style) applyAvatarStyleFromAccount(userId, style);
    });

    // AI Scan key: keep it in the account so a reinstall / new device gets it back.
    setGeminiKeyRemoteSaver((key) => firestoreService.saveUserGeminiKey(userId, key));
    firestoreService.getUserGeminiKey(userId).then((remoteKey) => {
      if (cancelled) return;
      if (remoteKey) {
        applyGeminiKeyFromAccount(remoteKey);
      } else {
        // Key saved on this device before this feature: copy it to the account once.
        const localKey = getGeminiApiKey();
        if (localKey) firestoreService.saveUserGeminiKey(userId, localKey).catch(() => {});
      }
    });
    return () => {
      cancelled = true;
      setAvatarRemoteSaver(null);
      setGeminiKeyRemoteSaver(null);
    };
  }, [isFirebase, user?.id]);
  const userInitials = user?.name ? user.name.slice(0, 2).toUpperCase() : 'WT';
  const [isExporting, setIsExporting] = useState(false);
  const hasGeminiKey = isUserMenuOpen ? Boolean(getGeminiApiKey()) : false;

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const bytes = buildFinanceWorkbook({ transactions, accounts, investments, budgets });
      const how = await saveWorkbook(bytes, exportFileName());
      setIsUserMenuOpen(false);
      showNotification({
        title: 'Export ready',
        message:
          how === 'shared'
            ? 'Choose where to save it, or open it with Google Sheets.'
            : 'The Excel file was downloaded. Open it in Excel or upload it to Google Sheets.',
        type: 'success',
      });
    } catch (err: any) {
      showNotification({ title: 'Export failed', message: err?.message || 'Could not create the file.', type: 'error' });
    } finally {
      setIsExporting(false);
    }
  };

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

  const currentMeta = pageMeta[activeTab] || pageMeta.dashboard;
  const PageIcon = currentMeta.icon;

  return (
    <header className="sticky top-0 z-20 bg-paper/90 lg:bg-sheet/95 backdrop-blur-md border-b border-rule px-3 sm:px-5 lg:px-6 transition-colors select-none">
      <div className="flex flex-wrap items-center w-full gap-x-3 gap-y-2 min-h-16 py-2 lg:py-3">
        {/* Left: Mobile Menu Trigger + Two-Line Contextual Title (mobile) / Brand (desktop) */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 xl:flex-none">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden flex items-center justify-center w-10 h-10 -ml-1 text-ink hover:bg-ink/5 rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Desktop brand */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="hidden lg:flex items-center gap-2.5 shrink-0 cursor-pointer"
            title="WealthTrack Pro"
          >
            <AppLogo className="w-8 h-8 shrink-0" />
            <span className="font-serif text-lg font-bold text-ink">WealthTrack</span>
          </button>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="lg:hidden flex items-center gap-3 min-w-0"
            >
              {/* Stacked Title & Subtitle */}
              <div className="min-w-0 flex flex-col justify-center">
                <h1 className="font-serif text-xl font-bold text-ink truncate leading-tight">
                  {currentMeta.title}
                </h1>
                <p className="hidden sm:block text-xs text-ink-soft truncate leading-tight mt-0.5">
                  {currentMeta.subtitle}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Desktop pill navigation (wraps to its own row below xl) */}
        <nav
          aria-label="Main navigation"
          className="hidden lg:flex order-last w-full xl:order-none xl:w-auto xl:flex-1 xl:justify-center min-w-0"
        >
          <div className="flex items-center gap-0.5 p-1 rounded-full bg-ink/5 overflow-x-auto max-w-full">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                    isActive ? 'text-ink font-semibold' : 'text-ink-soft font-medium hover:text-ink'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="desktop-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-sheet shadow-sm pointer-events-none"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                  {item.count !== null && (
                    <span className={`relative z-10 text-[11px] tabular-nums ${isActive ? 'text-accent' : 'text-ink-soft'}`}>
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Right Action Suite: Clean Uniform Fintech Toolbar */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto">
          {/* Privacy Mode Icon Toggle */}
          <button
            type="button"
            onClick={togglePrivacyMode}
            title={
              isPrivacyMode
                ? 'Privacy Mode ON: Currency values are hidden. Click to show.'
                : 'Privacy Mode OFF: Click to hide currency values.'
            }
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isPrivacyMode
                ? 'bg-warn/15 hover:bg-warn/20 text-warn'
                : 'bg-sheet lg:bg-ink/5 text-ink-soft hover:text-ink hover:bg-ink/10'
            }`}
            aria-label="Toggle Privacy Mode"
          >
            {isPrivacyMode ? (
              <EyeOff className="w-4 h-4 shrink-0" />
            ) : (
              <Eye className="w-4 h-4 shrink-0" />
            )}
          </button>

          {/* Theme Switcher Icon Button */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-sheet lg:bg-ink/5 text-ink-soft hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer"
            aria-label="Toggle Theme Mode"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-warn shrink-0" />
            ) : (
              <Moon className="w-4 h-4 shrink-0" />
            )}
          </button>

          {/* Quick Lock App Button */}
          <button
            type="button"
            onClick={lockApp}
            title="Lock App"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-sheet lg:bg-ink/5 text-ink-soft hover:text-ink hover:bg-ink/10 transition-colors cursor-pointer"
            aria-label="Lock App"
          >
            <Lock className="w-4 h-4 shrink-0" />
          </button>

          {/* Quick Action Dropdown (Desktop & Tablet) */}
          <div className="relative hidden lg:block" ref={newMenuRef}>
            <button
              type="button"
              onClick={() => setIsNewMenuOpen(!isNewMenuOpen)}
              className="h-9 flex items-center gap-1.5 pl-3.5 pr-3 rounded-full bg-amber hover:opacity-90 text-on-amber text-[13px] font-bold transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
              <span>Quick Action</span>
              <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${isNewMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isNewMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 p-1.5 bg-sheet border border-rule rounded-panel shadow-lg z-50 origin-top-right animate-in fade-in zoom-in-95 space-y-0.5">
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
                    setIsQuickChatOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-control text-left hover:bg-ink/5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-control bg-hero text-on-hero flex items-center justify-center shrink-0">
                    <MessageSquareText className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-ink">Log via Chat</div>
                    <div className="text-xs text-ink-soft truncate">Type one sentence to record</div>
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
          <div className="hidden lg:block w-px h-5 bg-rule mx-0.5" />

          {/* User Profile Menu Trigger */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className={`h-9 flex items-center gap-1.5 pl-1 pr-2 rounded-full border transition-colors cursor-pointer hover:bg-ink/5 ${
                isUserMenuOpen
                  ? 'border-accent/50 bg-ink/5'
                  : 'border-rule bg-sheet lg:bg-transparent'
              }`}
              title="User Profile Menu"
            >
              <UserAvatar
                userId={user?.id}
                initials={userInitials}
                className="w-7 h-7 rounded-full"
                initialsClassName="font-bold text-[10px]"
              />
              <span className="hidden 2xl:inline-block text-[13px] font-medium text-ink max-w-[90px] truncate">
                {user?.name ? user.name.split(' ')[0] : 'Account'}
              </span>
              <ChevronDown
                className={`w-3 h-3 text-ink-soft transition-transform duration-200 ${
                  isUserMenuOpen ? 'rotate-180 text-accent' : ''
                }`}
              />
            </button>

            {isUserMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 sm:w-72 p-2 bg-sheet border border-rule rounded-panel shadow-lg z-50 origin-top-right animate-in fade-in zoom-in-95 space-y-0.5">
                {/* User Header Profile Card */}
                <div className="p-3 mb-1 border-b border-rule">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsAvatarPickerOpen((v) => !v)}
                      aria-expanded={isAvatarPickerOpen}
                      aria-label="Change profile picture"
                      title="Change profile picture"
                      className="relative rounded-full cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <UserAvatar
                        userId={user?.id}
                        initials={userInitials}
                        className="w-10 h-10 rounded-full"
                        initialsClassName="font-semibold text-xs"
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-sheet border border-rule flex items-center justify-center">
                        <Pencil className="w-2.5 h-2.5 text-ink-soft" />
                      </span>
                    </button>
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
                  {isAvatarPickerOpen && (
                    <div className="mt-3">
                      <AvatarPicker userId={user?.id} initials={userInitials} onPicked={() => setIsAvatarPickerOpen(false)} />
                    </div>
                  )}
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
                      {isAppsScriptConnected || isSheetsConnected ? 'Connected' : 'Optional'}
                    </span>
                  </button>

                  {/* Export everything to an Excel file. Hidden once a Google Sheet is connected:
                      the data already lives in that sheet. */}
                  {!(isAppsScriptConnected || isSheetsConnected) && (
                  <button
                    onClick={handleExport}
                    disabled={isExporting}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2.5">
                      <Download className="w-4 h-4 text-ink-soft shrink-0" />
                      <span className="font-medium">Export Data</span>
                    </span>
                    <span className="text-xs text-ink-soft">{isExporting ? 'Preparing…' : '.xlsx'}</span>
                  </button>
                  )}

                  {/* Gemini key for AI Scan */}
                  <button
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setIsAiScanKeyOpen(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <ScanLine className="w-4 h-4 text-ink-soft shrink-0" />
                      <span className="font-medium">AI Scan</span>
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-control font-medium ${
                        hasGeminiKey ? 'bg-income/10 text-income' : 'bg-ink/5 text-ink-soft'
                      }`}
                    >
                      {hasGeminiKey ? 'On' : 'Set up'}
                    </span>
                  </button>

                  {/* Manual sync: only meaningful with a Google Sheet (or the self-hosted server).
                      Firebase-only accounts already sync in realtime. */}
                  {(isAppsScriptConnected || isSheetsConnected || !isFirebase) && (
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
                      {isSyncingActive ? 'Syncing...' : isAppsScriptConnected || isSheetsConnected ? 'Google Sheet' : 'Server'}
                    </span>
                  </button>
                  )}

                  {/* Security: PIN, password and biometric unlock, folded into one row */}
                  <button
                    type="button"
                    onClick={() => setIsSecurityOpen((o) => !o)}
                    aria-expanded={isSecurityOpen}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-ink-soft shrink-0" />
                      <span className="font-medium">Security</span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-ink-soft transition-transform duration-200 ${isSecurityOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isSecurityOpen && (
                    <div className="ml-[1.375rem] pl-2 border-l border-rule space-y-0.5">
                      <button
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          openChangePin();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                      >
                        <KeyRound className="w-4 h-4 text-ink-soft shrink-0" />
                        <span className="font-medium">Change PIN</span>
                      </button>

                      {/* Sign-in password (Firebase accounts; the shared demo account is excluded) */}
                      {isFirebase && !isDemoAccountEmail(user?.email) && (
                        <button
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            setIsChangePasswordOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-ink hover:bg-ink/5 rounded-control cursor-pointer transition-colors"
                        >
                          <LockKeyhole className="w-4 h-4 text-ink-soft shrink-0" />
                          <span className="font-medium">Change Password</span>
                        </button>
                      )}

                      <BiometricUnlockToggle userId={user?.id} />
                    </div>
                  )}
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
      {createPortal(
        <>
          <AiScanKeyModal isOpen={isAiScanKeyOpen} onClose={() => setIsAiScanKeyOpen(false)} />
          <ChangePasswordModal
            isOpen={isChangePasswordOpen}
            onClose={() => setIsChangePasswordOpen(false)}
            email={user?.email}
          />
        </>,
        document.body
      )}
    </header>
  );
};
