import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { Sidebar } from './components/Sidebar';
import { TopHeader, PageHeading } from './components/TopHeader';
import { MobileNav } from './components/MobileNav';
import { DashboardView } from './components/DashboardView';
import { ExpensesView } from './components/ExpensesView';
import { AccountsView } from './components/AccountsView';
import { InvestmentsView } from './components/InvestmentsView';
import { BudgetingView } from './components/BudgetingView';
import { StatsView } from './components/StatsView';
import { AdminView } from './components/AdminView';
import { AuthModal } from './components/AuthModal';
import { GlobalNotificationPopup } from './components/GlobalNotificationPopup';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';
import { PullToRefresh } from './components/PullToRefresh';
import { useHomeWidgetSync } from './hooks/useHomeWidgetSync';
import { useLaunchActions } from './hooks/useLaunchActions';
import { AddExpenseModal } from './components/Modals/AddExpenseModal';
import { QuickChatSheet } from './components/Modals/QuickChatSheet';
import { TransferModal } from './components/Modals/TransferModal';
import { AccountModal } from './components/Modals/AccountModal';
import { InvestmentModal } from './components/Modals/InvestmentModal';
import { HoldingTypesModal } from './components/Modals/HoldingTypesModal';
import { CategoryModal } from './components/Modals/CategoryModal';
import { PayBillModal } from './components/Modals/PayBillModal';
import { BudgetModal } from './components/Modals/BudgetModal';
import { FirebaseSetupModal } from './components/Modals/FirebaseSetupModal';
import { GoogleSheetSetupModal } from './components/Modals/GoogleSheetSetupModal';
import { MobileAppModal } from './components/Modals/MobileAppModal';
import { PinLockScreen } from './components/PinLockScreen';
import { AccessGateScreen } from './components/AccessGateScreen';
import { GlobalAnnouncementBanner } from './components/GlobalAnnouncementBanner';
import { DataHealthView } from './components/DataHealthView';
import { useProfileHeartbeat } from './hooks/useProfileHeartbeat';
import { Wallet, Loader2 } from 'lucide-react';

const TAB_ORDER = [
  'dashboard',
  'expenses',
  'budgeting',
  'accounts',
  'investments',
  'stats',
  'health',
  'admin',
] as const;

const tabTransitionVariants = {
  initial: (direction: number) => ({
    opacity: 0,
    y: 4,
    x: direction * 6,
  }),
  animate: {
    opacity: 1,
    y: 0,
    x: 0,
    transition: {
      duration: 0.2,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  },
  exit: (direction: number) => ({
    opacity: 0,
    y: -2,
    x: direction * -4,
    transition: {
      duration: 0.13,
      ease: [0.4, 0, 1, 1] as [number, number, number, number],
    },
  }),
};

const MainAppContent: React.FC = () => {
  const {
    isAuthenticated,
    isLoading: authLoading,
    isPinChecking,
    isPinLocked,
    hasPin,
    isChangePinOpen,
    accessStatus,
    user,
    logout,
  } = useAuth();
  const {
    activeTab,
    isFirebaseSetupOpen,
    setIsFirebaseSetupOpen,
    isMobileAppModalOpen,
    setIsMobileAppModalOpen,
    isGoogleSheetSetupOpen,
    setIsGoogleSheetSetupOpen,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    isAppsScriptConnected,
  } = useFinance();

  // Keeps the non-sensitive profile the Admin Console shows (last active, platform, version, Sheet).
  useProfileHeartbeat(user, isAppsScriptConnected);

  // Home-screen shortcuts and images shared to the app open the Add Expense modal once unlocked.
  useLaunchActions(isAuthenticated && !authLoading && !isPinChecking && hasPin && !isPinLocked && !isChangePinOpen);
  // Android home screen widget: today / month spending and budget left.
  useHomeWidgetSync(isAuthenticated && !authLoading);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('wealthtrack_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wealthtrack_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const mainRef = useRef<HTMLElement | null>(null);
  const prevTabIdxRef = useRef<number>(0);

  const currentTabIdx = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const tabDirection =
    currentTabIdx === prevTabIdxRef.current
      ? 0
      : currentTabIdx > prevTabIdxRef.current
      ? 1
      : -1;

  useEffect(() => {
    prevTabIdxRef.current = currentTabIdx;
  }, [currentTabIdx]);

  // Automatically scroll viewport and container to top whenever menu/page changes
  useEffect(() => {
    // 1. Immediate scroll
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if (mainRef.current) {
        mainRef.current.scrollTop = 0;
      }
    } catch {}

    // 2. Post-render frame tick to guarantee top position after React DOM replacement
    const rafId = requestAnimationFrame(() => {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        if (mainRef.current) {
          mainRef.current.scrollTop = 0;
        }
      } catch {}
    });

    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  if (authLoading || (isAuthenticated && isPinChecking)) {
    return (
      <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-panel flex items-center justify-center bg-accent text-on-accent animate-pulse">
          <Wallet className="w-6 h-6" />
        </div>
        <div className="flex items-center gap-2 text-ink-soft text-xs">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>Synchronizing WealthTrack session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthModal />;
  }

  if (accessStatus === 'pending' || accessStatus === 'blocked') {
    return <AccessGateScreen status={accessStatus} email={user?.email} onSignOut={logout} />;
  }

  const isPinGateActive = isPinLocked || !hasPin || isChangePinOpen;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-paper text-ink flex flex-col transition-colors duration-150">
      {/* Modern Desktop Left Sidebar & Contextual Header */}
      <div
        className={`flex flex-row min-h-screen w-full min-w-0 transition-all duration-200 ${
          isPinLocked || !hasPin ? 'blur-[6px] pointer-events-none select-none opacity-60' : ''
        }`}
      >
        <Sidebar
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
          <GlobalAnnouncementBanner />
          <TopHeader
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          />
          <OfflineSyncBanner />

          <PullToRefresh>
            <main ref={mainRef} className="flex-1 max-w-[1320px] w-full min-w-0 overflow-x-hidden mx-auto px-4 sm:px-5 lg:px-8 py-4 sm:py-5 lg:py-7 pb-28 lg:pb-10">
              <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
                <motion.div
                  key={activeTab}
                  custom={tabDirection}
                  variants={tabTransitionVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="w-full min-w-0"
                >
                  <PageHeading />
                  {activeTab === 'dashboard' && <DashboardView />}
                  {activeTab === 'expenses' && <ExpensesView />}
                  {activeTab === 'budgeting' && <BudgetingView />}
                  {activeTab === 'accounts' && <AccountsView />}
                  {activeTab === 'investments' && <InvestmentsView />}
                  {activeTab === 'stats' && <StatsView />}
                  {activeTab === 'health' && <DataHealthView />}
                  {activeTab === 'admin' && <AdminView />}
                </motion.div>
              </AnimatePresence>
            </main>
          </PullToRefresh>
        </div>
      </div>

      {/* Mobile Floating Bottom Dock */}
      {!(isPinLocked || !hasPin) && <MobileNav />}

      {/* Global Modals */}
      <AddExpenseModal />
      <QuickChatSheet />
      <TransferModal />
      <AccountModal />
      <InvestmentModal />
      <HoldingTypesModal />
      <CategoryModal />
      <PayBillModal />
      <BudgetModal />
      <FirebaseSetupModal
        isOpen={isFirebaseSetupOpen}
        onClose={() => setIsFirebaseSetupOpen(false)}
      />
      <GoogleSheetSetupModal
        isOpen={isGoogleSheetSetupOpen}
        onClose={() => setIsGoogleSheetSetupOpen(false)}
      />
      <MobileAppModal
        isOpen={isMobileAppModalOpen}
        onClose={() => setIsMobileAppModalOpen(false)}
      />

      {/* Minimalist Compact PIN Dialog Overlay */}
      <AnimatePresence>
        {isPinGateActive && <PinLockScreen />}
      </AnimatePresence>

      {/* Global Success & Toast Popup Notification */}
      <GlobalNotificationPopup />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <FinanceProvider>
        <MainAppContent />
      </FinanceProvider>
    </AuthProvider>
  );
}
