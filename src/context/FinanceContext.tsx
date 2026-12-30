import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import {
  Account,
  AccountType,
  Transaction,
  Investment,
  DashboardStats,
  UserSettings,
  SystemAnnouncement,
  HoldingType,
  InvestmentCategory,
  CategoryBudget,
  BudgetProgress,
  NotificationPopupItem,
  CustomTransactionCategory,
} from '../types';
import { api } from '../lib/api';
import { localDb, DEFAULT_HOLDING_TYPES } from '../lib/localDb';
import { categoryUsage, listWithoutCaseDuplicates } from '../lib/categoryUsage';
import { pickDistinctColor } from '../lib/categoryColors';
import { findSimilarCategory, similarCategoryMessage } from '../lib/categorySimilarity';
import { useAuth } from './AuthContext';
import { isFirebaseActive, syncFirestoreOnline } from '../lib/firebase';
import { firestoreService } from '../lib/firestoreService';
import { computeStats } from '../lib/statsHelper';
import { exchangeRateService } from '../lib/exchangeRateService';
import { currencyInfo, formatMoney, getIdrRate, holdingIdrRate, isForeignCurrency, normalizeCurrency } from '../lib/currency';
import { buildFundingKey, buildSaleKey, parseFunding, parseSale, planSale } from '../lib/investmentSale';
import { upgradeHoldingTypes } from '../lib/holdingTypes';
import { loadNetWorthHistory, mergeNetWorthHistory, recordToday, saveNetWorthHistory, type NetWorthPoint } from '../lib/netWorthHistory';
import { closeTopPopup, useBackClose } from '../lib/backStack';
import { offlineSyncManager } from '../lib/offlineSync';
import {
  isTransactionLocked,
  findBillPaymentFee,
  billFeeIdFor,
  billPaymentError,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  CATEGORY_COLORS,
  formatSameAccountTransferError,
  findCanonicalMasterCategory,
  isMasterCategory,
  isExcludedSystemExpenseTransaction,
  getLocalDateString,
  formatIdr,
} from '../lib/formatters';
import {
  googleSheetsService,
  SHEET_TAB_NAMES,
  extractSpreadsheetId,
} from '../lib/googleSheetsService';
import { sheetsSyncQueue } from '../lib/sheetsSyncQueue';
import {
  getStoredSpreadsheetId,
  saveSpreadsheetId,
  removeSpreadsheetId,
  getCachedAccessToken,
  requestGoogleSheetsAccess,
} from '../lib/googleAuthHelper';

import {
  appsScriptService,
  getStoredAppsScriptUrl,
  saveAppsScriptUrl,
  removeAppsScriptUrl,
  saveServerAppsScriptUrl,
  fetchServerAppsScriptUrl,
  isEmailExplicitlyDisconnected,
  parseSheetMonth,
} from '../lib/appsScriptService';
import { generateIdempotencyKey } from '../lib/idempotency';

interface FinanceContextType {
  // Offline & Synchronization Status
  isOnline: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  triggerManualSync: () => Promise<void>;

  // Google Apps Script Storage & Sync
  appsScriptUrl: string;
  /** Connects the sheet. sheetWasEmpty: the sheet had no data yet (nothing was loaded from it). */
  setAppsScriptUrl: (url: string) => Promise<{ sheetWasEmpty: boolean }>;
  disconnectAppsScript: () => Promise<void>;
  isAppsScriptConnected: boolean;
  isAppsScriptSyncing: boolean;
  syncAppsScriptNow: () => Promise<void>;
  pushAllDataToGoogleSheet: (targetScriptUrl?: string) => Promise<{ success: boolean; pushedCount: { expenses: number; accounts: number; investments: number; budgets: number } }>;

  // Legacy Google Sheets OAuth Props
  spreadsheetId: string;
  setSpreadsheetId: (idOrUrl: string) => Promise<void>;
  isSheetsConnected: boolean;
  pendingSheetsQueueCount: number;
  isSheetsSyncing: boolean;
  connectGoogleSheets: () => Promise<void>;
  disconnectGoogleSheets: () => void;
  syncGoogleSheetsNow: () => Promise<void>;
  isGoogleSheetSetupOpen: boolean;
  setIsGoogleSheetSetupOpen: (v: boolean) => void;

  accounts: Account[];
  transactions: Transaction[];
  investments: Investment[];
  stats: DashboardStats | null;
  /** Net worth at the end of each recorded day, oldest first. */
  netWorthHistory: NetWorthPoint[];
  settings: UserSettings | null;
  usdIdrRate: number;
  rateSource: string;
  rateLastUpdated: string | null;
  isRateAutoUpdate: boolean;
  setIsRateAutoUpdate: (enabled: boolean) => Promise<void>;
  isRateFetching: boolean;
  fetchLatestRate: (options?: { silent?: boolean }) => Promise<{ success: boolean; rate?: number }>;
  isLoading: boolean;
  isPrivacyMode: boolean;
  togglePrivacyMode: () => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  activeTab: 'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin';
  setActiveTab: (tab: 'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin') => void;
  tabHistory: Array<'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin'>;
  goBack: () => boolean;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (v: boolean) => void;
  isMobileQuickMenuOpen: boolean;
  setIsMobileQuickMenuOpen: (v: boolean) => void;
  isQuickChatOpen: boolean;
  setIsQuickChatOpen: (v: boolean) => void;
  announcement: SystemAnnouncement | null;
  refreshAnnouncement: () => Promise<void>;
  refreshData: () => Promise<void>;

  // Account Operations
  addAccount: (data: {
    name: string;
    type: AccountType;
    balance: number;
    accountNumber?: string;
    color?: string;
    creditLimit?: number;
    billingDate?: number;
    dueDate?: number;
    cardNetwork?: string;
    last4Digits?: string;
  }) => Promise<void>;
  updateAccount: (id: string, data: Partial<Account>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  payCreditCardBill: (data: {
    creditCardAccountId: string;
    sourceAccountId: string;
    amountIdr: number;
    adminFee?: number;
    date?: string;
    notes?: string;
  }) => Promise<void>;

  // Transaction Operations
  addTransaction: (data: {
    type: 'expense' | 'income';
    amount: number;
    accountId: string;
    category: string;
    date: string;
    notes?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  updateTransaction: (id: string, data: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;

  // Transfer Operations
  transferFunds: (data: {
    type: 'account_to_account' | 'bank_to_investment';
    fromAccountId: string;
    toAccountId?: string;
    toInvestmentId?: string;
    newInvestment?: {
      name: string;
      category: InvestmentCategory;
      currency?: string;
      platform?: string;
      units?: number;
      notes?: string;
    };
    amountIdr: number;
    amountUsd?: number;
    exchangeRate?: number;
    date?: string;
    notes?: string;
  }) => Promise<void>;

  // Investment Operations
  addInvestment: (data: {
    name: string;
    category: InvestmentCategory;
    currency?: string;
    amountInvested: number;
    currentValue?: number;
    customExchangeRate?: number;
    units?: number;
    platform?: string;
    notes?: string;
  }) => Promise<void>;
  updateInvestment: (id: string, data: Partial<Investment>) => Promise<void>;
  /** Sells part or all of an asset into a bank or cash account. Returns the result against cost, in IDR. */
  sellInvestment: (data: {
    investmentId: string;
    /** Amount to sell, in the asset's own currency. */
    amount: number;
    /** Money received, in IDR. */
    proceedsIdr: number;
    toAccountId: string;
    date?: string;
    notes?: string;
  }) => Promise<{ realizedIdr: number }>;
  deleteInvestment: (
    id: string,
    options?: { refundToBank?: boolean; refundAccountId?: string; refundAmountIdr?: number }
  ) => Promise<void>;
  // Holding Types (Master Data)
  holdingTypes: HoldingType[];
  addHoldingType: (data: {
    id?: string;
    label: string;
    defaultCurrency: string;
    multiCurrency?: boolean;
    example?: string;
    badgeColor?: string;
  }) => Promise<void>;
  updateHoldingType: (id: string, data: Partial<HoldingType>) => Promise<void>;
  deleteHoldingType: (id: string) => Promise<void>;

  // Transaction Categories (Default + Custom)
  customCategories: CustomTransactionCategory[];
  expenseCategories: string[];
  incomeCategories: string[];
  addCustomCategory: (name: string, type: 'expense' | 'income', color?: string) => Promise<void>;
  deleteCustomCategory: (id: string) => Promise<void>;
  isCategoryModalOpen: boolean;
  setIsCategoryModalOpen: (v: boolean) => void;

  // Settings
  updateRate: (newRate: number, source?: string) => Promise<void>;

  // Modal states
  isHoldingTypesModalOpen: boolean;
  setIsHoldingTypesModalOpen: (v: boolean) => void;
  isAddExpenseOpen: boolean;
  setIsAddExpenseOpen: (v: boolean) => void;
  transactionInitialType: 'expense' | 'income';
  setTransactionInitialType: (type: 'expense' | 'income') => void;
  transactionInitialScanOpen: boolean;
  setTransactionInitialScanOpen: (v: boolean) => void;
  isTransferOpen: boolean;
  setIsTransferOpen: (v: boolean) => void;
  transferInitialMode: 'account_to_account' | 'bank_to_investment';
  setTransferInitialMode: (mode: 'account_to_account' | 'bank_to_investment') => void;
  isAddAccountOpen: boolean;
  setIsAddAccountOpen: (v: boolean) => void;
  isAddInvestmentOpen: boolean;
  setIsAddInvestmentOpen: (v: boolean) => void;
  editingAccount: Account | null;
  setEditingAccount: (a: Account | null) => void;
  editingInvestment: Investment | null;
  setEditingInvestment: (i: Investment | null) => void;
  editingTransaction: Transaction | null;
  setEditingTransaction: (t: Transaction | null) => void;
  isFirebaseSetupOpen: boolean;
  setIsFirebaseSetupOpen: (v: boolean) => void;
  isMobileAppModalOpen: boolean;
  setIsMobileAppModalOpen: (v: boolean) => void;
  isPayBillOpen: boolean;
  setIsPayBillOpen: (v: boolean) => void;
  payBillCard: Account | null;
  setPayBillCard: (a: Account | null) => void;

  // Budgeting Operations
  budgets: CategoryBudget[];
  saveBudget: (category: string, monthlyLimit: number, month?: string, id?: string) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  saveBudgetsToSheet: () => Promise<{ savedCount: number }>;
  loadBudgetsFromSheet: () => Promise<CategoryBudget[]>;
  isBudgetSyncing: boolean;
  applySmartBudgetsFromLastMonth: (
    targetMonthStr: string,
    multiplier?: number
  ) => Promise<{ updatedCount: number; totalNewLimit: number }>;
  isBudgetModalOpen: boolean;
  setIsBudgetModalOpen: (v: boolean) => void;
  editingBudget: CategoryBudget | null;
  setEditingBudget: (b: CategoryBudget | null) => void;
  getBudgetProgressForMonth: (targetMonthStr?: string) => {
    items: BudgetProgress[];
    unbudgetedItems: Array<{
      category: string;
      actualSpent: number;
      transactionCount: number;
      prevMonthSpent: number;
      suggestedSmartLimit: number;
    }>;
    prevMonthCategories: Array<{
      category: string;
      prevMonthSpent: number;
      prevMonthCount: number;
      currentSpent: number;
      currentLimit: number;
      budgetId?: string;
      suggestedSmartLimit: number;
    }>;
    prevMonthStr: string;
    totalBudgeted: number;
    totalSpent: number;
    totalPrevMonthSpent: number;
    totalMomDeltaAmount: number;
    totalMomDeltaPercent: number | null;
    totalRemaining: number;
    overallPercent: number;
    isOverBudget: boolean;
    overBudgetCount: number;
  };

  // Popup Notification
  notification: NotificationPopupItem | null;
  showNotification: (item: Omit<NotificationPopupItem, 'id'>) => void;
  closeNotification: () => void;
}

const FinanceContext = createContext<FinanceContextType | undefined>(undefined);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, isLoading: isAuthLoading, isFirebase } = useAuth();

  // Load cached snapshot for immediate 0ms offline dashboard availability
  const cachedSnapshot = offlineSyncManager.getSnapshot();

  const [accounts, setAccounts] = useState<Account[]>(() => cachedSnapshot?.accounts || []);
  const [transactions, setTransactions] = useState<Transaction[]>(() => cachedSnapshot?.transactions || []);
  const [investments, setInvestments] = useState<Investment[]>(() => cachedSnapshot?.investments || []);
  const [budgets, setBudgets] = useState<CategoryBudget[]>(() =>
    (cachedSnapshot?.budgets || []).map((b) => ({
      ...b,
      month: parseSheetMonth(b.month, b.id),
    }))
  );
  const budgetsRef = useRef<CategoryBudget[]>(budgets);
  useEffect(() => {
    budgetsRef.current = budgets;
  }, [budgets]);
  const [stats, setStats] = useState<DashboardStats | null>(() => {
    if (cachedSnapshot?.stats) return cachedSnapshot.stats;
    const initAccs = cachedSnapshot?.accounts || [];
    const initTxs = cachedSnapshot?.transactions || [];
    const initInvs = cachedSnapshot?.investments || [];
    const initRate = cachedSnapshot?.usdIdrRate || 15850;
    if (initAccs.length > 0 || initTxs.length > 0 || initInvs.length > 0) {
      return computeStats(initAccs, initTxs, initInvs, initRate);
    }
    return null;
  });
  const [settings, setSettings] = useState<UserSettings | null>(() => cachedSnapshot?.settings || null);
  // The rate and the time it was fetched always travel together; pick whichever stored pair is newest.
  const initialRateInfo = React.useMemo(() => {
    const local = exchangeRateService.getLastRateInfo();
    const snapTs = cachedSnapshot?.rateLastUpdated || null;
    const snapRate = cachedSnapshot?.usdIdrRate || null;
    const localIsNewer =
      local.rate && local.timestamp && (!snapTs || Date.parse(local.timestamp) >= Date.parse(snapTs));
    if (localIsNewer) {
      return { rate: local.rate as number, timestamp: local.timestamp, source: local.source };
    }
    return {
      rate: snapRate || local.rate || 15850,
      timestamp: snapRate && snapTs ? snapTs : null,
      source: cachedSnapshot?.rateSource || local.source,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [usdIdrRate, setUsdIdrRate] = useState<number>(() => initialRateInfo.rate);
  const usdIdrRateRef = useRef<number>(usdIdrRate);
  useEffect(() => {
    usdIdrRateRef.current = usdIdrRate;
  }, [usdIdrRate]);

  // Idempotency tracking ref to prevent duplicate transaction submissions in-flight
  const recentIdempotencyKeysRef = useRef<Map<string, number>>(new Map());

  const [rateSource, setRateSource] = useState<string>(() => initialRateInfo.source);
  const [rateLastUpdated, setRateLastUpdated] = useState<string | null>(() => initialRateInfo.timestamp);
  const rateLastUpdatedRef = useRef<string | null>(rateLastUpdated);
  const rateSourceRef = useRef<string>(rateSource);
  useEffect(() => {
    rateLastUpdatedRef.current = rateLastUpdated;
  }, [rateLastUpdated]);
  useEffect(() => {
    rateSourceRef.current = rateSource;
  }, [rateSource]);

  /**
   * Applies the rate from loaded settings only when it is at least as new as the one we already have.
   * Settings without a rate timestamp (defaults, cached placeholders) never replace a fetched rate.
   */
  const applyIncomingRate = useCallback(
    (incoming?: Partial<UserSettings> | null): { rate: number; timestamp: string | null; source: string } => {
      const incomingRate = Number(incoming?.usdIdrRate) || 0;
      const incomingTs = incoming?.rateLastUpdated || null;
      const currentRate = usdIdrRateRef.current;
      const currentTs = rateLastUpdatedRef.current;
      const isNewer =
        incomingRate > 0 &&
        ((incomingTs && (!currentTs || Date.parse(incomingTs) >= Date.parse(currentTs))) ||
          (!incomingTs && !currentTs));
      if (isNewer) {
        const source = incoming?.rateSource || rateSourceRef.current;
        usdIdrRateRef.current = incomingRate;
        rateLastUpdatedRef.current = incomingTs;
        rateSourceRef.current = source;
        setUsdIdrRate(incomingRate);
        setRateLastUpdated(incomingTs);
        setRateSource(source);
        if (incomingTs) exchangeRateService.saveLastRateInfo({ rate: incomingRate, timestamp: incomingTs, source });
        return { rate: incomingRate, timestamp: incomingTs, source };
      }
      return { rate: currentRate || incomingRate || 15850, timestamp: currentTs, source: rateSourceRef.current };
    },
    []
  );
  const [isRateAutoUpdate, setIsRateAutoUpdateState] = useState<boolean>(() => {
    return exchangeRateService.getAutoUpdateEnabled();
  });
  const [isRateFetching, setIsRateFetching] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(false);

  // Connectivity & Background Sync Status
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => offlineSyncManager.getPendingQueue().length);

  // Google Sheets Storage & Synchronization State
  const [spreadsheetId, setSpreadsheetIdState] = useState<string>(() => getStoredSpreadsheetId());
  const [isSheetsSyncing, setIsSheetsSyncing] = useState<boolean>(false);
  const [pendingSheetsQueueCount, setPendingSheetsQueueCount] = useState<number>(() => sheetsSyncQueue.getPendingCount());
  const [isGoogleSheetSetupOpen, setIsGoogleSheetSetupOpen] = useState<boolean>(false);

  const isSheetsConnected = Boolean(spreadsheetId && spreadsheetId.length > 5);

  const connectGoogleSheets = useCallback(async () => {
    const { accessToken } = await requestGoogleSheetsAccess();
    if (spreadsheetId) {
      await googleSheetsService.ensureSpreadsheetStructure(spreadsheetId, accessToken);
    }
  }, [spreadsheetId]);

  const disconnectGoogleSheets = useCallback(() => {
    removeSpreadsheetId();
    setSpreadsheetIdState('');
  }, []);

  const setSpreadsheetId = useCallback(async (inputUrlOrId: string) => {
    const cleanId = saveSpreadsheetId(inputUrlOrId);
    setSpreadsheetIdState(cleanId);
    if (!cleanId) return;

    let token = getCachedAccessToken();
    if (!token) {
      const res = await requestGoogleSheetsAccess();
      token = res.accessToken;
    }
    if (token) {
      await googleSheetsService.ensureSpreadsheetStructure(cleanId, token);
      const sheetData = await googleSheetsService.readAllSheetData(cleanId, token);
      if (sheetData.accounts.length > 0 || sheetData.transactions.length > 0 || sheetData.investments.length > 0 || sheetData.budgets.length > 0) {
        setAccounts(sheetData.accounts);
        setTransactions(sheetData.transactions);
        setInvestments(sheetData.investments);
        if (sheetData.budgets.length > 0) {
          budgetsRef.current = sheetData.budgets;
          setBudgets(sheetData.budgets);
          offlineSyncManager.saveSnapshot({ budgets: sheetData.budgets });
        }
        const nextStats = computeStats(sheetData.accounts, sheetData.transactions, sheetData.investments, usdIdrRate);
        setStats(nextStats);
      }
    }
  }, [usdIdrRate]);

  const syncGoogleSheetsNow = useCallback(async () => {
    if (!spreadsheetId || isSheetsSyncing) return;
    let token = getCachedAccessToken();
    if (!token) {
      const res = await requestGoogleSheetsAccess();
      token = res.accessToken;
    }
    if (!token) throw new Error('Google Sheets access has not been granted.');

    setIsSheetsSyncing(true);
    try {
      await sheetsSyncQueue.processQueue(spreadsheetId, token);
      setPendingSheetsQueueCount(sheetsSyncQueue.getPendingCount());

      const freshData = await googleSheetsService.readAllSheetData(spreadsheetId, token);
      setAccounts(freshData.accounts);
      setTransactions(freshData.transactions);
      setInvestments(freshData.investments);
      if (freshData.budgets.length > 0) {
        budgetsRef.current = freshData.budgets;
        setBudgets(freshData.budgets);
        offlineSyncManager.saveSnapshot({ budgets: freshData.budgets });
      }
      const nextStats = computeStats(freshData.accounts, freshData.transactions, freshData.investments, usdIdrRate);
      setStats(nextStats);
    } catch (err: any) {
      console.warn('Sync Google Sheets error:', err);
      throw err;
    } finally {
      setIsSheetsSyncing(false);
    }
  }, [spreadsheetId, isSheetsSyncing, usdIdrRate]);

  // Google Apps Script Storage State & Methods
  const [appsScriptUrl, setAppsScriptUrlState] = useState<string>(() => getStoredAppsScriptUrl(user?.email));
  const [isAppsScriptSyncing, setIsAppsScriptSyncing] = useState<boolean>(false);

  const isAppsScriptConnected = Boolean(
    appsScriptUrl &&
    appsScriptUrl.startsWith('https://script.google.com') &&
    !isEmailExplicitlyDisconnected(user?.email)
  );

  // Strict Account Isolation + Per-Account URL Restoration
  const activeUserIdRef = useRef<string | undefined>(user?.id);
  useEffect(() => {
    if (activeUserIdRef.current !== user?.id) {
      activeUserIdRef.current = user?.id;
      if (!user || user.email === 'demo@wealthtrack.pro') {
        removeAppsScriptUrl();
        setAppsScriptUrlState('');
      } else {
        const storedForEmail = getStoredAppsScriptUrl(user.email);
        setAppsScriptUrlState(storedForEmail || '');
      }
    }
  }, [user]);

  const setAppsScriptUrl = useCallback(async (url: string) => {
    const saved = saveAppsScriptUrl(url, user?.email);
    setAppsScriptUrlState(saved);

    // Bind URL directly to user's Firebase account in Firestore + server DB
    if (user?.email && user.email !== 'demo@wealthtrack.pro') {
      saveServerAppsScriptUrl(user.email, saved).catch(() => {});
    }
    if (user?.id && user?.email !== 'demo@wealthtrack.pro') {
      firestoreService.saveUserAppsScriptUrl(user.id, saved, user.email).catch((err) => {
        console.warn('Failed to bind Apps Script URL to Firestore:', err);
      });
      if (settings) {
        const nextSettings: UserSettings = { ...settings, appsScriptUrl: saved };
        setSettings(nextSettings);
        firestoreService.saveSettings({ userId: user.id, appsScriptUrl: saved }).catch(() => {});
      }
    }

    if (!saved) return { sheetWasEmpty: false };

    await appsScriptService.initStructure(saved);
    const fresh = await appsScriptService.readAllData(saved);
    const sheetHasData =
      fresh.accounts.length > 0 || fresh.transactions.length > 0 || fresh.investments.length > 0 || fresh.budgets.length > 0;
    if (sheetHasData) {
      setAccounts(fresh.accounts);
      setTransactions(fresh.transactions);
      setInvestments(fresh.investments);
      if (fresh.budgets.length > 0) {
        budgetsRef.current = fresh.budgets;
        setBudgets(fresh.budgets);
        offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
      }
      const nextStats = computeStats(fresh.accounts, fresh.transactions, fresh.investments, usdIdrRate);
      setStats(nextStats);
    }
    return { sheetWasEmpty: !sheetHasData };
  }, [user?.id, user?.email, settings, usdIdrRate]);

  // Automatically restore or backfill Apps Script URL when user logs in
  useEffect(() => {
    if (!user?.id || !user?.email || user.email === 'demo@wealthtrack.pro') return;

    if (isEmailExplicitlyDisconnected(user.email)) {
      return;
    }

    const localForUser = getStoredAppsScriptUrl(user.email);
    if (localForUser && localForUser.startsWith('https://script.google.com')) {
      if (appsScriptUrl !== localForUser) {
        setAppsScriptUrlState(localForUser);
      }
      // Ensure both Server DB and Firestore always have a backup copy bound to this user
      saveServerAppsScriptUrl(user.email, localForUser).catch(() => {});
      if (isFirebase) {
        firestoreService.saveUserAppsScriptUrl(user.id, localForUser, user.email).catch(() => {});
      }
      return;
    }

    // If not in localStorage, check Firestore (users/{uid}, settings/{uid}, or users by email) and Server DB
    if (!appsScriptUrl) {
      let cancelled = false;
      (async () => {
        let recoveredUrl = '';
        if (isFirebase) {
          recoveredUrl = await firestoreService.getUserAppsScriptUrl(user.id, user.email);
        }
        if (!recoveredUrl) {
          recoveredUrl = await fetchServerAppsScriptUrl(user.email);
        }
        if (cancelled || !recoveredUrl) return;
        const saved = saveAppsScriptUrl(recoveredUrl, user.email);
        setAppsScriptUrlState(saved);
        saveServerAppsScriptUrl(user.email, saved).catch(() => {});
        if (isFirebase) {
          firestoreService.saveUserAppsScriptUrl(user.id, saved, user.email).catch(() => {});
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [user?.id, user?.email, isFirebase, appsScriptUrl]);

  const syncAppsScriptNow = useCallback(async () => {
    if (!appsScriptUrl || isAppsScriptSyncing) return;
    setIsAppsScriptSyncing(true);
    try {
      await appsScriptService.flushQueue();
      const fresh = await appsScriptService.readAllData(appsScriptUrl);
      setAccounts(fresh.accounts);
      setTransactions(fresh.transactions);
      setInvestments(fresh.investments);
      if (fresh.budgets.length > 0) {
        budgetsRef.current = fresh.budgets;
        setBudgets(fresh.budgets);
        offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
      }
      const nextStats = computeStats(fresh.accounts, fresh.transactions, fresh.investments, usdIdrRate);
      setStats(nextStats);
    } catch (err) {
      console.warn('Sync Apps Script error:', err);
      throw err;
    } finally {
      setIsAppsScriptSyncing(false);
    }
  }, [appsScriptUrl, isAppsScriptSyncing, usdIdrRate]);

  // Helper to sync record operations via 0ms background queue to Google Apps Script / Sheets
  const syncToSheets = useCallback(
    async (
      tabName: string,
      action: 'CREATE' | 'UPDATE' | 'DELETE',
      recordId: string,
      rowValues?: any[]
    ) => {
      // 1. Zero-latency persistent background queue for Google Apps Script
      if (appsScriptUrl) {
        appsScriptService.enqueueSync(appsScriptUrl, tabName, action, recordId, rowValues);
        return;
      }

      // 2. Fallback to Google Sheets REST API
      if (!spreadsheetId) return;

      const token = getCachedAccessToken();
      if (isOnline && token) {
        try {
          if (action === 'CREATE' && rowValues) {
            // Use updateRowById (upsert) to protect against duplicate rows if ID already exists
            await googleSheetsService.updateRowById(spreadsheetId, token, tabName, recordId, rowValues);
          } else if (action === 'UPDATE' && rowValues) {
            await googleSheetsService.updateRowById(spreadsheetId, token, tabName, recordId, rowValues);
          } else if (action === 'DELETE') {
            await googleSheetsService.deleteRowById(spreadsheetId, token, tabName, recordId);
          }
          return;
        } catch (err) {
          console.warn(`Direct Sheets sync error for ${action} on ${tabName}:`, err);
        }
      }

      sheetsSyncQueue.enqueue({
        tabName,
        action,
        recordId,
        rowValues,
      });
      setPendingSheetsQueueCount(sheetsSyncQueue.getPendingCount());
    },
    [appsScriptUrl, spreadsheetId, isOnline]
  );

  const [announcement, setAnnouncement] = useState<SystemAnnouncement | null>(null);
  const [activeTab, setActiveTabState] = useState<'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin'>('dashboard');
  const [tabHistory, setTabHistory] = useState<Array<'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin'>>(['dashboard']);

  const setActiveTab = useCallback((tab: 'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin') => {
    setActiveTabState((prevTab) => {
      if (prevTab === tab) return prevTab;
      setTabHistory((prevHist) => {
        if (prevHist[prevHist.length - 1] === tab) return prevHist;
        return [...prevHist, tab].slice(-30);
      });
      return tab;
    });

    try {
      window.history.pushState({ tab }, '', '#' + tab);
    } catch {}

    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {}
  }, []);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<CategoryBudget | null>(null);

  const refreshAnnouncement = useCallback(async () => {
    try {
      const res = await api.getPublicAnnouncement();
      if (res.announcement && res.announcement.enabled && res.announcement.message) {
        setAnnouncement(res.announcement);
      } else {
        setAnnouncement(null);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshAnnouncement();
  }, [refreshAnnouncement]);

  // Theme mode: 'dark' | 'light'
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('wealthtrack_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {}
    return 'dark';
  });

  const applyTheme = useCallback((targetTheme: 'dark' | 'light') => {
    const root = document.documentElement;
    if (targetTheme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme', 'dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      root.style.colorScheme = 'light';
    }
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme, applyTheme]);

  const setTheme = useCallback((newTheme: 'dark' | 'light') => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('wealthtrack_theme', newTheme);
    } catch {}
    applyTheme(newTheme);
    if (user) {
      if (isFirebase && settings) {
        firestoreService.saveSettings({ userId: settings.userId || user.id, theme: newTheme }).catch(() => {});
      } else {
        api.updateSettings({ theme: newTheme }).catch(() => {});
      }
    }
  }, [applyTheme, user, isFirebase, settings]);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  // Privacy mode persistent in localStorage
  const [isPrivacyMode, setIsPrivacyMode] = useState<boolean>(() => {
    return localStorage.getItem('wealthtrack_privacy_mode') === 'true';
  });

  // Holding Types state
  const [holdingTypes, setHoldingTypes] = useState<HoldingType[]>(DEFAULT_HOLDING_TYPES);

  // Asset classes are saved on the device. With Firebase sign-in the regular refresh is skipped,
  // so they were never read back: a class added earlier vanished after a reload while saving it
  // again failed with "already exists". Load them whenever the signed-in user is known.
  // With Firebase sign-in they always live on the device. The dev server must not be used there:
  // it serves its own list to anyone but refuses writes without its own login, so a class was
  // saved on the device and then read back from the server, where it does not exist.
  const holdingTypeStore = isFirebase ? localDb : api;

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => holdingTypeStore.getHoldingTypes())
      .then((res) => {
        if (!cancelled && res?.holdingTypes?.length) setHoldingTypes(res.holdingTypes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isFirebase, user?.id]);

  // The account's list wins, so a class added on the phone also exists on the web and the other
  // way round. An account that never saved one gets this device's list uploaded once.
  useEffect(() => {
    if (!isFirebase || !user?.id) return;
    let cancelled = false;
    firestoreService.getUserHoldingTypes(user.id).then((remote) => {
      if (cancelled) return;
      if (remote) {
        try {
          setHoldingTypes(localDb.replaceHoldingTypes(remote).holdingTypes);
        } catch {
          setHoldingTypes(remote);
        }
        return;
      }
      try {
        const local = localDb.getHoldingTypes().holdingTypes;
        if (local.some((h) => !h.isSystem)) firestoreService.saveUserHoldingTypes(user.id, local).catch(() => {});
      } catch {}
    });
    return () => {
      cancelled = true;
    };
  }, [isFirebase, user?.id]);

  /** Copies this device's asset classes to the account after a change. */
  const syncHoldingTypesToAccount = async () => {
    if (!isFirebase || !user?.id) return;
    try {
      const list = localDb.getHoldingTypes().holdingTypes;
      await firestoreService.saveUserHoldingTypes(user.id, list);
    } catch (err) {
      console.warn('Saving asset classes to the account failed:', err);
    }
  };

  // A holding synced from the Sheet can use a class this device has never seen (it was added on
  // another device). Show such a class too, in the holding's own currency, so it is not hidden.
  const visibleHoldingTypes = React.useMemo(() => {
    const known = new Set(holdingTypes.map((h) => h.id));
    const extra: HoldingType[] = [];
    for (const inv of investments) {
      if (!inv.category || known.has(inv.category)) continue;
      known.add(inv.category);
      extra.push({
        id: inv.category,
        label: inv.category.replace(/_/g, ' '),
        defaultCurrency: normalizeCurrency(inv.currency),
        isSystem: false,
      });
    }
    // Saved lists are brought up to date here, in one place, whatever source they came from
    return upgradeHoldingTypes(extra.length > 0 ? [...holdingTypes, ...extra] : holdingTypes);
  }, [holdingTypes, investments]);
  const [isHoldingTypesModalOpen, setIsHoldingTypesModalOpen] = useState(false);

  // Custom Transaction Categories state
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [customCategories, setCustomCategories] = useState<CustomTransactionCategory[]>(() => {
    try {
      const saved = localStorage.getItem(`wealthtrack_custom_categories_${user?.id || 'default'}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach((cat: CustomTransactionCategory) => {
            if (cat.name && cat.color) {
              CATEGORY_COLORS[cat.name] = cat.color;
            }
          });
          return parsed;
        }
      }
    } catch {}
    return [];
  });

  const customCategoriesKey = `wealthtrack_custom_categories_${user?.id || 'default'}`;
  const applyCustomCategories = useCallback((list: CustomTransactionCategory[]) => {
    list.forEach((cat) => {
      if (cat.name && cat.color) CATEGORY_COLORS[cat.name] = cat.color;
    });
    setCustomCategories(list);
  }, []);

  // This device's list (or the settings copy when the device has none).
  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(customCategoriesKey) || 'null');
      if (Array.isArray(parsed)) {
        applyCustomCategories(parsed);
        return;
      }
    } catch {}
    if (settings?.customCategories && Array.isArray(settings.customCategories)) {
      applyCustomCategories(settings.customCategories);
    }
  }, [customCategoriesKey, settings?.customCategories, applyCustomCategories]);

  // The account's list wins, so categories come back after a reinstall or on another phone,
  // also in Google Sheet mode (which never loads the Firestore settings).
  useEffect(() => {
    if (!isFirebase || !user?.id) return;
    let cancelled = false;
    firestoreService.getUserCustomCategories(user.id).then((remote) => {
      if (cancelled) return;
      if (remote) {
        applyCustomCategories(remote);
        try {
          localStorage.setItem(customCategoriesKey, JSON.stringify(remote));
        } catch {}
        return;
      }
      // Never saved on the account yet: upload this device's list once.
      let local: CustomTransactionCategory[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem(customCategoriesKey) || 'null');
        if (Array.isArray(parsed)) local = parsed;
      } catch {}
      if (local.length) firestoreService.saveUserCustomCategories(user.id, local).catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [isFirebase, user?.id, customCategoriesKey, applyCustomCategories]);

  // Categories still used by transactions stay in the lists even if their custom entry was lost.
  const usedCategories = React.useMemo(() => categoryUsage(transactions), [transactions]);

  const expenseCategories = React.useMemo(() => {
    const customExp = customCategories
      .filter((c) => c.type === 'expense')
      .map((c) => c.name);
    const usedExp = usedCategories.filter((u) => u.kind === 'expense').map((u) => u.name);
    return listWithoutCaseDuplicates([...EXPENSE_CATEGORIES, ...customExp, ...usedExp]);
  }, [customCategories, usedCategories]);

  const incomeCategories = React.useMemo(() => {
    const customInc = customCategories
      .filter((c) => c.type === 'income')
      .map((c) => c.name);
    const usedInc = usedCategories.filter((u) => u.kind === 'income').map((u) => u.name);
    return listWithoutCaseDuplicates([...INCOME_CATEGORIES, ...customInc, ...usedInc]);
  }, [customCategories, usedCategories]);

  // Modal states
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [transactionInitialType, setTransactionInitialType] = useState<'expense' | 'income'>('expense');
  const [transactionInitialScanOpen, setTransactionInitialScanOpen] = useState(false);
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [transferInitialMode, setTransferInitialMode] = useState<'account_to_account' | 'bank_to_investment'>('account_to_account');
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isAddInvestmentOpen, setIsAddInvestmentOpen] = useState(false);

  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editingInvestment, setEditingInvestment] = useState<Investment | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isFirebaseSetupOpen, setIsFirebaseSetupOpen] = useState(false);
  const [isMobileAppModalOpen, setIsMobileAppModalOpen] = useState(false);
  const [isPayBillOpen, setIsPayBillOpen] = useState(false);
  const [payBillCard, setPayBillCard] = useState<Account | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileQuickMenuOpen, setIsMobileQuickMenuOpen] = useState(false);
  const [isQuickChatOpen, setIsQuickChatOpen] = useState(false);
  const [isBudgetSyncing, setIsBudgetSyncing] = useState(false);

  // Popup Notification State
  const [notification, setNotification] = useState<NotificationPopupItem | null>(null);

  const showNotification = useCallback((item: Omit<NotificationPopupItem, 'id'>) => {
    const id = 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    setNotification({ ...item, id });
  }, []);

  const closeNotification = useCallback(() => {
    setNotification(null);
  }, []);

  const disconnectAppsScript = useCallback(async () => {
    removeAppsScriptUrl(user?.email, true);
    setAppsScriptUrlState('');
    if (user?.email && user.email !== 'demo@wealthtrack.pro') {
      saveServerAppsScriptUrl(user.email, '').catch(() => {});
    }
    if (settings) {
      const nextSettings: UserSettings = { ...settings, appsScriptUrl: '' };
      setSettings(nextSettings);
      if (isFirebase) {
        firestoreService.saveSettings({ userId: settings.userId, appsScriptUrl: '' }).catch(() => {});
      }
    }
    if (user?.id && user?.email !== 'demo@wealthtrack.pro') {
      if (isFirebase) {
        try {
          await firestoreService.saveUserAppsScriptUrl(user.id, '', user.email);
        } catch (err) {
          console.warn('saveUserAppsScriptUrl disconnect error:', err);
        }
      }
    }
    showNotification({
      title: 'Google Sheet Disconnected',
      message: 'The Apps Script connection was removed from your account.',
      type: 'info',
    });
  }, [user?.id, user?.email, settings, isFirebase, showNotification]);

  const pushAllDataToGoogleSheet = useCallback(async (targetScriptUrl?: string) => {
    const scriptUrl = targetScriptUrl || appsScriptUrl;
    if (!scriptUrl && !spreadsheetId) {
      throw new Error('No Google Sheet / Apps Script is connected yet.');
    }

    let sourceAccounts = accounts;
    let sourceTransactions = transactions;
    let sourceInvestments = investments;
    let sourceBudgets = budgets;

    // Direct fetch from Firestore if Firebase is active to ensure 100% of documents are retrieved
    if (isFirebase && user) {
      const fbData = await firestoreService.fetchAllUserData(user.id);
      if (fbData.accounts.length > 0) sourceAccounts = fbData.accounts;
      if (fbData.transactions.length > 0) sourceTransactions = fbData.transactions;
      if (fbData.investments.length > 0) sourceInvestments = fbData.investments;
      if (fbData.budgets.length > 0) sourceBudgets = fbData.budgets;
    }

    const expensesRows = sourceTransactions.map((tx) => [
      tx.id,
      tx.date,
      tx.amount,
      tx.category,
      tx.notes || '',
      tx.accountId,
      tx.type,
      tx.toAccountId || '',
      tx.toInvestmentId || '',
      tx.createdAt || new Date().toISOString(),
      new Date().toISOString(),
    ]);

    const accountsRows = sourceAccounts.map((acc) => [
      acc.id,
      acc.name,
      acc.type,
      acc.balance,
      'IDR',
      acc.accountNumber || '',
      acc.creditLimit || 0,
      acc.billingDate || '',
      acc.dueDate || '',
      acc.cardNetwork || '',
      acc.last4Digits || '',
      acc.createdAt || new Date().toISOString(),
      acc.updatedAt || new Date().toISOString(),
    ]);

    const investmentsRows = sourceInvestments.map((inv) => [
      inv.id,
      inv.name,
      inv.category,
      inv.units || 1,
      inv.amountInvested,
      inv.currentValue || inv.amountInvested,
      inv.currency || 'IDR',
      inv.customExchangeRate || '',
      inv.platform || '',
      inv.notes || '',
      inv.createdAt || new Date().toISOString(),
      inv.updatedAt || new Date().toISOString(),
    ]);

    const budgetsRows = sourceBudgets.map((b) => [
      b.id,
      b.category,
      b.monthlyLimit,
      b.month || '',
      b.createdAt || new Date().toISOString(),
      b.updatedAt || new Date().toISOString(),
    ]);

    const counts = {
      expenses: expensesRows.length,
      accounts: accountsRows.length,
      investments: investmentsRows.length,
      budgets: budgetsRows.length,
    };
    if (counts.expenses + counts.accounts + counts.investments + counts.budgets === 0) {
      return { success: true, pushedCount: counts };
    }

    if (scriptUrl) {
      await appsScriptService.bulkUploadData(scriptUrl, {
        expenses: expensesRows,
        accounts: accountsRows,
        investments: investmentsRows,
        budgets: budgetsRows,
      });
    } else if (spreadsheetId) {
      const token = getCachedAccessToken();
      if (!token) throw new Error('Google Sheets access has not been granted.');
      await googleSheetsService.ensureSpreadsheetStructure(spreadsheetId, token);
      for (const row of expensesRows) {
        await googleSheetsService.appendRow(spreadsheetId, token, SHEET_TAB_NAMES.EXPENSES, row);
      }
      for (const row of accountsRows) {
        await googleSheetsService.appendRow(spreadsheetId, token, SHEET_TAB_NAMES.ACCOUNTS, row);
      }
      for (const row of investmentsRows) {
        await googleSheetsService.appendRow(spreadsheetId, token, SHEET_TAB_NAMES.INVESTMENTS, row);
      }
      for (const row of budgetsRows) {
        await googleSheetsService.appendRow(spreadsheetId, token, SHEET_TAB_NAMES.BUDGETS, row);
      }
    }

    showNotification({
      title: 'Existing data copied to Google Sheet',
      message: `${counts.expenses} transactions, ${counts.accounts} accounts, ${counts.investments} investments and ${counts.budgets} budgets copied.`,
      type: 'success',
      durationMs: 5000,
    });

    return { success: true, pushedCount: counts };
  }, [appsScriptUrl, spreadsheetId, transactions, accounts, investments, budgets, isFirebase, user, showNotification]);

  useEffect(() => {
    if (!notification) return;
    const duration = notification.durationMs || 4500;
    const timer = setTimeout(() => {
      setNotification(null);
    }, duration);
    return () => clearTimeout(timer);
  }, [notification]);

  // Ref trackers to guarantee zero stale closure issues in hardware/gesture back handlers
  const isMobileQuickMenuOpenRef = useRef(false);
  const isQuickChatOpenRef = useRef(false);
  const isMobileMenuOpenRef = useRef(false);
  const isAddExpenseOpenRef = useRef(false);
  const isTransferOpenRef = useRef(false);
  const isAddAccountOpenRef = useRef(false);
  const isAddInvestmentOpenRef = useRef(false);
  const isBudgetModalOpenRef = useRef(false);
  const isPayBillOpenRef = useRef(false);
  const isHoldingTypesModalOpenRef = useRef(false);
  const isCategoryModalOpenRef = useRef(false);
  const isFirebaseSetupOpenRef = useRef(false);
  const isGoogleSheetSetupOpenRef = useRef(false);
  const isMobileAppModalOpenRef = useRef(false);
  const activeTabRef = useRef<'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin'>('dashboard');
  const tabHistoryRef = useRef<Array<'dashboard' | 'expenses' | 'accounts' | 'investments' | 'budgeting' | 'stats' | 'health' | 'admin'>>(['dashboard']);
  const lastBackPressTimeRef = useRef<number>(0);

  useEffect(() => { isMobileQuickMenuOpenRef.current = isMobileQuickMenuOpen; }, [isMobileQuickMenuOpen]);
  useEffect(() => { isQuickChatOpenRef.current = isQuickChatOpen; }, [isQuickChatOpen]);
  useEffect(() => { isMobileMenuOpenRef.current = isMobileMenuOpen; }, [isMobileMenuOpen]);
  useEffect(() => { isAddExpenseOpenRef.current = isAddExpenseOpen; }, [isAddExpenseOpen]);
  useEffect(() => { isTransferOpenRef.current = isTransferOpen; }, [isTransferOpen]);
  useEffect(() => { isAddAccountOpenRef.current = isAddAccountOpen; }, [isAddAccountOpen]);
  useEffect(() => { isAddInvestmentOpenRef.current = isAddInvestmentOpen; }, [isAddInvestmentOpen]);
  useEffect(() => { isBudgetModalOpenRef.current = isBudgetModalOpen; }, [isBudgetModalOpen]);
  useEffect(() => { isPayBillOpenRef.current = isPayBillOpen; }, [isPayBillOpen]);
  useEffect(() => { isHoldingTypesModalOpenRef.current = isHoldingTypesModalOpen; }, [isHoldingTypesModalOpen]);
  useEffect(() => { isCategoryModalOpenRef.current = isCategoryModalOpen; }, [isCategoryModalOpen]);
  useEffect(() => { isFirebaseSetupOpenRef.current = isFirebaseSetupOpen; }, [isFirebaseSetupOpen]);
  useEffect(() => { isGoogleSheetSetupOpenRef.current = isGoogleSheetSetupOpen; }, [isGoogleSheetSetupOpen]);
  useEffect(() => { isMobileAppModalOpenRef.current = isMobileAppModalOpen; }, [isMobileAppModalOpen]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { tabHistoryRef.current = tabHistory; }, [tabHistory]);

  // Register app-level popups on the shared back stack so the back button closes the most
  // recently opened one (e.g. Add Transaction opened on top of Reconcile) before changing page.
  useBackClose(isMobileQuickMenuOpen, () => setIsMobileQuickMenuOpen(false));
  useBackClose(isQuickChatOpen, () => setIsQuickChatOpen(false));
  useBackClose(isMobileMenuOpen, () => setIsMobileMenuOpen(false));
  useBackClose(isGoogleSheetSetupOpen, () => setIsGoogleSheetSetupOpen(false));
  useBackClose(isCategoryModalOpen, () => setIsCategoryModalOpen(false));
  useBackClose(isAddExpenseOpen, () => {
    setIsAddExpenseOpen(false);
    setEditingTransaction(null);
  });
  useBackClose(isTransferOpen, () => setIsTransferOpen(false));
  useBackClose(isAddAccountOpen, () => {
    setIsAddAccountOpen(false);
    setEditingAccount(null);
  });
  useBackClose(isAddInvestmentOpen, () => {
    setIsAddInvestmentOpen(false);
    setEditingInvestment(null);
  });
  useBackClose(isBudgetModalOpen, () => {
    setIsBudgetModalOpen(false);
    setEditingBudget(null);
  });
  useBackClose(isPayBillOpen, () => {
    setIsPayBillOpen(false);
    setPayBillCard(null);
  });
  useBackClose(isHoldingTypesModalOpen, () => setIsHoldingTypesModalOpen(false));
  useBackClose(isFirebaseSetupOpen, () => setIsFirebaseSetupOpen(false));
  useBackClose(isMobileAppModalOpen, () => setIsMobileAppModalOpen(false));

  const goBack = useCallback((): boolean => {
    // 1. Close the most recently opened popup (app-level or page-level) first
    if (closeTopPopup()) return true;

    // Fallback for app-level popups that were not on the back stack
    if (isMobileQuickMenuOpenRef.current) {
      setIsMobileQuickMenuOpen(false);
      return true;
    }
    if (isQuickChatOpenRef.current) {
      setIsQuickChatOpen(false);
      return true;
    }
    if (isMobileMenuOpenRef.current) {
      setIsMobileMenuOpen(false);
      return true;
    }
    if (isGoogleSheetSetupOpenRef.current) {
      setIsGoogleSheetSetupOpen(false);
      return true;
    }
    if (isCategoryModalOpenRef.current) {
      setIsCategoryModalOpen(false);
      return true;
    }
    if (isAddExpenseOpenRef.current) {
      setIsAddExpenseOpen(false);
      setEditingTransaction(null);
      return true;
    }
    if (isTransferOpenRef.current) {
      setIsTransferOpen(false);
      return true;
    }
    if (isAddAccountOpenRef.current) {
      setIsAddAccountOpen(false);
      setEditingAccount(null);
      return true;
    }
    if (isAddInvestmentOpenRef.current) {
      setIsAddInvestmentOpen(false);
      setEditingInvestment(null);
      return true;
    }
    if (isBudgetModalOpenRef.current) {
      setIsBudgetModalOpen(false);
      setEditingBudget(null);
      return true;
    }
    if (isPayBillOpenRef.current) {
      setIsPayBillOpen(false);
      setPayBillCard(null);
      return true;
    }
    if (isHoldingTypesModalOpenRef.current) {
      setIsHoldingTypesModalOpen(false);
      return true;
    }
    if (isFirebaseSetupOpenRef.current) {
      setIsFirebaseSetupOpen(false);
      return true;
    }
    if (isMobileAppModalOpenRef.current) {
      setIsMobileAppModalOpen(false);
      return true;
    }

    // 2. Check tab history stack: navigate to previous menu/page
    const history = tabHistoryRef.current;
    if (history.length > 1) {
      const nextHistory = [...history];
      nextHistory.pop(); // remove current active tab
      const previousTab = nextHistory[nextHistory.length - 1];
      tabHistoryRef.current = nextHistory;
      setTabHistory(nextHistory);
      activeTabRef.current = previousTab;
      setActiveTabState(previousTab);
      try {
        window.history.replaceState({ tab: previousTab }, '', '#' + previousTab);
      } catch {}
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      } catch {}
      return true;
    }

    // 3. If currently not on root dashboard, return to dashboard
    if (activeTabRef.current !== 'dashboard') {
      tabHistoryRef.current = ['dashboard'];
      setTabHistory(['dashboard']);
      activeTabRef.current = 'dashboard';
      setActiveTabState('dashboard');
      try {
        window.history.replaceState({ tab: 'dashboard' }, '', '#dashboard');
      } catch {}
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      } catch {}
      return true;
    }

    // 4. At root dashboard with nothing open to dismiss
    return false;
  }, []);

  // Hardware Back Button and Browser Popstate Handler
  useEffect(() => {
    let removeCapacitorListener: (() => void) | null = null;

    const handleBackEvent = async () => {
      const handled = goBack();
      if (handled) {
        return;
      }

      // Root level with no open modals: Exit app directly
      try {
        await CapApp.exitApp();
      } catch (err) {
        console.warn('exitApp error', err);
      }
    };

    // 1. Capacitor Native Android Back Button Listener (Android APK)
    try {
      CapApp.addListener('backButton', () => {
        handleBackEvent();
      }).then((handle) => {
        removeCapacitorListener = () => {
          handle.remove();
        };
      }).catch(() => {});
    } catch {}

    // 2. Browser / PWA popstate listener
    const onPopState = () => {
      handleBackEvent();
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      if (removeCapacitorListener) {
        removeCapacitorListener();
      }
      window.removeEventListener('popstate', onPopState);
    };
  }, [goBack, showNotification]);

  const togglePrivacyMode = () => {
    setIsPrivacyMode((prev) => {
      const next = !prev;
      localStorage.setItem('wealthtrack_privacy_mode', String(next));
      return next;
    });
  };

  // 1. FIREBASE REALTIME SUBSCRIPTION
  useEffect(() => {
    if (!isFirebase || !user) return;

    // If Apps Script or Google Sheets is connected, use Google Sheets as the primary storage
    if (appsScriptUrl || spreadsheetId) {
      if (appsScriptUrl) {
        setIsLoading(true);
        appsScriptService
          .readAllData(appsScriptUrl)
          .then(async (fresh) => {
            setAccounts(fresh.accounts);
            setTransactions(fresh.transactions);
            setInvestments(fresh.investments);
            if (fresh.budgets.length > 0) {
              budgetsRef.current = fresh.budgets;
              setBudgets(fresh.budgets);
              offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
              fresh.budgets.forEach((b) => {
                try {
                  localDb.saveBudget({
                    id: b.id,
                    category: b.category,
                    monthlyLimit: b.monthlyLimit,
                    month: b.month,
                  });
                } catch {}
              });
            } else if (user?.id) {
              // Fallback to Firestore budgets if sheet had no budgets yet
              const fbData = await firestoreService.fetchAllUserData(user.id);
              if (fbData.budgets.length > 0) {
                budgetsRef.current = fbData.budgets;
                setBudgets(fbData.budgets);
                offlineSyncManager.saveSnapshot({ budgets: fbData.budgets });
                appsScriptService.syncBudgetsToSheet(appsScriptUrl, fbData.budgets).catch(() => {});
              } else if (budgetsRef.current.length > 0) {
                appsScriptService.syncBudgetsToSheet(appsScriptUrl, budgetsRef.current).catch(() => {});
              }
            }
            setStats(computeStats(fresh.accounts, fresh.transactions, fresh.investments, usdIdrRateRef.current || 15850));
          })
          .catch((err) => console.warn('Apps Script initial load error:', err))
          .finally(() => setIsLoading(false));
      } else if (spreadsheetId) {
        const token = getCachedAccessToken();
        if (token) {
          setIsLoading(true);
          googleSheetsService
            .readAllSheetData(spreadsheetId, token)
            .then(async (fresh) => {
              setAccounts(fresh.accounts);
              setTransactions(fresh.transactions);
              setInvestments(fresh.investments);
              if (fresh.budgets.length > 0) {
                budgetsRef.current = fresh.budgets;
                setBudgets(fresh.budgets);
                offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
              } else if (budgetsRef.current.length > 0) {
                googleSheetsService.replaceBudgetsSheet(spreadsheetId, token, budgetsRef.current).catch(() => {});
              }
              setStats(computeStats(fresh.accounts, fresh.transactions, fresh.investments, usdIdrRateRef.current || 15850));
            })
            .catch((err) => console.warn('Google Sheets initial load error:', err))
            .finally(() => setIsLoading(false));
        }
      }
      return;
    }

    setIsLoading(true);

    const unsubscribe = firestoreService.subscribeToUserData(user.id, (data) => {
      // Normalize Bitcoin currency to IDR
      const normalizedInvestments = data.investments.map((inv) =>
        inv.category === 'Bitcoin' && inv.currency !== 'IDR'
          ? { ...inv, currency: 'IDR' as const }
          : inv
      );

      setAccounts(data.accounts);
      setTransactions(data.transactions);
      if (data.budgets && data.budgets.length > 0) {
        budgetsRef.current = data.budgets;
        setBudgets(data.budgets);
      }
      setSettings(data.settings);

      // Account-bound Apps Script URL restoration and auto-sync
      const boundUrl = data.settings?.appsScriptUrl?.trim() || '';
      if (
        boundUrl &&
        boundUrl.startsWith('https://script.google.com') &&
        !isEmailExplicitlyDisconnected(user?.email)
      ) {
        if (boundUrl !== appsScriptUrl) {
          saveAppsScriptUrl(boundUrl, user?.email);
          setAppsScriptUrlState(boundUrl);
          // Auto-connect and sync data immediately on login
          appsScriptService
            .readAllData(boundUrl)
            .then((fresh) => {
              if (fresh.accounts.length > 0 || fresh.transactions.length > 0 || fresh.investments.length > 0 || fresh.budgets.length > 0) {
                setAccounts(fresh.accounts);
                setTransactions(fresh.transactions);
                setInvestments(fresh.investments);
                if (fresh.budgets.length > 0) {
                  budgetsRef.current = fresh.budgets;
                  setBudgets(fresh.budgets);
                  offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
                }
                const nextStats = computeStats(fresh.accounts, fresh.transactions, fresh.investments, usdIdrRateRef.current || 15850);
                setStats(nextStats);
              }
            })
            .catch((err) => {
              console.warn('Initial auto-sync with bound Apps Script URL error:', err);
            });
        }
      }

      const rateInfo = applyIncomingRate(data.settings);
      const rate = rateInfo.rate;
      if (data.settings?.autoUpdateRate !== undefined) {
        setIsRateAutoUpdateState(data.settings.autoUpdateRate);
        exchangeRateService.setAutoUpdateEnabled(data.settings.autoUpdateRate);
      }

      const computed = computeStats(data.accounts, data.transactions, normalizedInvestments, rate);
      setStats(computed);
      setIsLoading(false);

      // Persist snapshot to local cache for instant offline dashboard access
      offlineSyncManager.saveSnapshot({
        accounts: data.accounts,
        transactions: data.transactions,
        investments: normalizedInvestments,
        budgets: data.budgets && data.budgets.length > 0 ? data.budgets : budgetsRef.current,
        settings: data.settings,
        usdIdrRate: rate,
        rateSource: rateInfo.source,
        rateLastUpdated: rateInfo.timestamp || undefined,
        stats: computed,
      });
    });

    return () => unsubscribe();
  }, [isFirebase, user, appsScriptUrl, spreadsheetId, applyIncomingRate]);

  // 2. STANDARD SERVER / LOCAL REFRESH (when not Firebase)
  const refreshData = useCallback(async () => {
    if (!isAuthenticated) return;
    if (isFirebase) return; // Handled by realtime onSnapshot or Apps Script load

    setIsLoading(true);
    try {
      const [accRes, txRes, invRes, statsRes, setRes, htRes, bgtRes] = await Promise.all([
        api.getAccounts(),
        api.getTransactions(),
        api.getInvestments(),
        api.getDashboardStats(),
        api.getSettings(),
        api.getHoldingTypes(),
        api.getBudgets(),
      ]);

      const normalizedInvestments = invRes.investments.map((inv) =>
        inv.category === 'Bitcoin' && inv.currency !== 'IDR'
          ? { ...inv, currency: 'IDR' as const }
          : inv
      );

      setAccounts(accRes.accounts);
      setTransactions(txRes.transactions);
      setInvestments(normalizedInvestments);
      if (htRes?.holdingTypes && htRes.holdingTypes.length > 0) {
        setHoldingTypes(htRes.holdingTypes);
      }
      if (bgtRes?.budgets) {
        setBudgets(bgtRes.budgets);
      }
      setStats(statsRes);
      setSettings(setRes.settings);
      const rateInfo = applyIncomingRate(setRes.settings);
      if (setRes.settings?.autoUpdateRate !== undefined) {
        setIsRateAutoUpdateState(setRes.settings.autoUpdateRate);
        exchangeRateService.setAutoUpdateEnabled(setRes.settings.autoUpdateRate);
      }

      // If Apps Script or Google Sheets is connected in non-Firebase mode, hydrate latest sheet data (especially budgets)
      if (appsScriptUrl) {
        try {
          const fresh = await appsScriptService.readAllData(appsScriptUrl);
          if (fresh.accounts.length > 0) setAccounts(fresh.accounts);
          if (fresh.transactions.length > 0) setTransactions(fresh.transactions);
          if (fresh.investments.length > 0) setInvestments(fresh.investments);
          if (fresh.budgets.length > 0) {
            budgetsRef.current = fresh.budgets;
            setBudgets(fresh.budgets);
            fresh.budgets.forEach((b) => {
              try {
                localDb.saveBudget({
                  id: b.id,
                  category: b.category,
                  monthlyLimit: b.monthlyLimit,
                  month: b.month,
                });
              } catch {}
            });
          } else if (bgtRes?.budgets && bgtRes.budgets.length > 0) {
            appsScriptService.syncBudgetsToSheet(appsScriptUrl, bgtRes.budgets).catch(() => {});
          }
        } catch (sheetErr) {
          console.warn('Apps Script refresh fallback warning:', sheetErr);
        }
      } else if (spreadsheetId) {
        const token = getCachedAccessToken();
        if (token) {
          try {
            const fresh = await googleSheetsService.readAllSheetData(spreadsheetId, token);
            if (fresh.accounts.length > 0) setAccounts(fresh.accounts);
            if (fresh.transactions.length > 0) setTransactions(fresh.transactions);
            if (fresh.investments.length > 0) setInvestments(fresh.investments);
            if (fresh.budgets.length > 0) {
              budgetsRef.current = fresh.budgets;
              setBudgets(fresh.budgets);
            } else if (bgtRes?.budgets && bgtRes.budgets.length > 0) {
              googleSheetsService.replaceBudgetsSheet(spreadsheetId, token, bgtRes.budgets).catch(() => {});
            }
          } catch (sheetErr) {
            console.warn('Google Sheets refresh fallback warning:', sheetErr);
          }
        }
      }

      // Persist snapshot to local cache
      offlineSyncManager.saveSnapshot({
        accounts: accRes.accounts,
        transactions: txRes.transactions,
        investments: normalizedInvestments,
        budgets: budgetsRef.current.length > 0 ? budgetsRef.current : bgtRes?.budgets,
        holdingTypes: htRes?.holdingTypes,
        stats: statsRes,
        settings: setRes.settings,
        usdIdrRate: rateInfo.rate,
        rateSource: rateInfo.source,
        rateLastUpdated: rateInfo.timestamp || undefined,
      });
    } catch (err) {
      console.error('Failed to load finance data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, isFirebase, appsScriptUrl, spreadsheetId]);

  useEffect(() => {
    // Preserve cached snapshot while authentication session is resolving
    if (isAuthLoading) return;

    if (isAuthenticated && !isFirebase) {
      refreshData();
    } else if (!isAuthenticated) {
      setAccounts([]);
      setTransactions([]);
      setInvestments([]);
      setStats(null);
    }
  }, [isAuthenticated, isFirebase, isAuthLoading, refreshData]);

  // Keep the on-device snapshot in step with whatever is on screen. Data read from Google Sheet
  // (on open, Sync now, pull-to-refresh) used to skip the cache, so every launch first showed
  // stale numbers and then jumped once the Sheet finished loading.
  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    const id = window.setTimeout(() => {
      offlineSyncManager.saveSnapshot({ accounts, transactions, investments, stats });
    }, 400);
    return () => window.clearTimeout(id);
  }, [isAuthLoading, isAuthenticated, accounts, transactions, investments, stats]);

  // ---- Net worth history: one entry per day, for the trend chart ----
  const [netWorthHistory, setNetWorthHistory] = useState<NetWorthPoint[]>([]);
  const historyUserId = user?.id || '';

  // This device's list first, then joined with the account's, so every device shows the same trend
  useEffect(() => {
    if (!isAuthenticated || !historyUserId) {
      setNetWorthHistory([]);
      return;
    }
    const local = loadNetWorthHistory(historyUserId);
    setNetWorthHistory(local);
    if (!isFirebase) return;
    let cancelled = false;
    firestoreService.getUserNetWorthHistory(historyUserId).then((remote) => {
      if (cancelled || remote.length === 0) return;
      // A day recorded on this device is kept; days it has never seen come from the account
      setNetWorthHistory((current) => {
        const merged = mergeNetWorthHistory(remote, current);
        saveNetWorthHistory(historyUserId, merged);
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isFirebase, historyUserId]);

  // Records today's totals once the data has settled. Waiting a few seconds skips the numbers
  // shown from the cache while the Sheet is still loading; a later change today replaces the entry.
  useEffect(() => {
    if (isAuthLoading || !isAuthenticated || !historyUserId || isLoading || !stats) return;
    if (accounts.length === 0 && investments.length === 0) return;
    const id = window.setTimeout(() => {
      setNetWorthHistory((current) => {
        const next = recordToday(current, {
          netWorth: stats.totalNetWorthIdr,
          cash: stats.totalLiquidCashIdr,
          investments: stats.totalInvestmentValueIdr,
        });
        if (next === current) return current;
        saveNetWorthHistory(historyUserId, next);
        if (isFirebase) {
          firestoreService
            .saveUserNetWorthHistory(historyUserId, next)
            .catch((err) => console.warn('Saving net worth history to the account failed:', err));
        }
        return next;
      });
    }, 4000);
    return () => window.clearTimeout(id);
  }, [isAuthLoading, isAuthenticated, historyUserId, isFirebase, isLoading, stats, accounts.length, investments.length]);

  // ---------------- OPERATIONS ----------------

  const assertOnline = (actionLabel: string = 'Data modification') => {
    const currentlyOnline =
      typeof navigator !== 'undefined' ? navigator.onLine !== false && isOnline : isOnline;
    if (!currentlyOnline) {
      const msg = `Internet connection required. ${actionLabel} is locked while your device is offline.`;
      showNotification({
        title: 'Offline Protection Active',
        message: msg,
        type: 'warning',
        durationMs: 4000,
      });
      throw new Error(msg);
    }
  };

  // Accounts
  const addAccount = async (data: {
    name: string;
    type: AccountType;
    balance: number;
    accountNumber?: string;
    color?: string;
    creditLimit?: number;
    billingDate?: number;
    dueDate?: number;
    cardNetwork?: string;
    last4Digits?: string;
  }) => {
    assertOnline('Creating an account');
    const now = new Date().toISOString();
    const newAccount: Account = {
      id: 'acc_' + Date.now(),
      userId: user?.id || 'usr_local',
      name: data.name.trim(),
      type: data.type,
      balance: Number(data.balance) || 0,
      color: data.color || '#3b82f6',
      createdAt: now,
      updatedAt: now,
      ...(data.accountNumber?.trim() ? { accountNumber: data.accountNumber.trim() } : {}),
      ...(data.creditLimit !== undefined ? { creditLimit: Number(data.creditLimit) } : {}),
      ...(data.billingDate !== undefined ? { billingDate: Number(data.billingDate) } : {}),
      ...(data.dueDate !== undefined ? { dueDate: Number(data.dueDate) } : {}),
      ...(data.cardNetwork?.trim() ? { cardNetwork: data.cardNetwork.trim() } : {}),
      ...(data.last4Digits?.trim() ? { last4Digits: data.last4Digits.trim() } : {}),
    };

    setAccounts((prev) => {
      const next = [...prev, newAccount];
      offlineSyncManager.saveSnapshot({ accounts: next });
      return next;
    });
    // Totals (net worth, liquid cash) follow the account list right away, not only after a refresh
    setStats(computeStats([...accounts, newAccount], transactions, investments, usdIdrRate));

    syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'CREATE', newAccount.id, [
      newAccount.id,
      newAccount.name,
      newAccount.type,
      newAccount.balance,
      'IDR',
      newAccount.accountNumber || '',
      newAccount.creditLimit || 0,
      newAccount.billingDate || '',
      newAccount.dueDate || '',
      newAccount.cardNetwork || '',
      newAccount.last4Digits || '',
      newAccount.createdAt,
      newAccount.updatedAt || new Date().toISOString(),
    ]);

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (!isOnline) {
      offlineSyncManager.queueItem({
        id: newAccount.id,
        type: 'account',
        action: 'create',
        data: newAccount,
      });
      return;
    }

    if (isFirebase && user) {
      await firestoreService.saveAccount(newAccount);
      return;
    }

    await api.createAccount(data);
    await refreshData();
  };

  const updateAccount = async (id: string, data: Partial<Account>) => {
    assertOnline('Updating an account');
    const target = accounts.find((a) => a.id === id);
    if (target) {
      const updated: Account = {
        ...target,
        ...data,
        updatedAt: new Date().toISOString(),
      };
      setAccounts((prev) => {
        const next = prev.map((a) => (a.id === id ? updated : a));
        offlineSyncManager.saveSnapshot({ accounts: next });
        return next;
      });
      // Totals (net worth, liquid cash) follow the account list right away, not only after a refresh
      setStats(computeStats(accounts.map((a) => (a.id === id ? updated : a)), transactions, investments, usdIdrRate));

      syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updated.id, [
        updated.id,
        updated.name,
        updated.type,
        updated.balance,
        'IDR',
        updated.accountNumber || '',
        updated.creditLimit || 0,
        updated.billingDate || '',
        updated.dueDate || '',
        updated.cardNetwork || '',
        updated.last4Digits || '',
        updated.createdAt,
        updated.updatedAt || new Date().toISOString(),
      ]);

      if (appsScriptUrl || spreadsheetId) {
        return;
      }

      if (!isOnline) {
        offlineSyncManager.queueItem({
          id,
          type: 'account',
          action: 'update',
          data: updated,
        });
        return;
      }

      if (isFirebase && user) {
        await firestoreService.saveAccount(updated);
        return;
      }

      await api.updateAccount(id, data);
      await refreshData();
    }
  };

  const deleteAccount = async (id: string) => {
    assertOnline('Deleting an account');
    setAccounts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      offlineSyncManager.saveSnapshot({ accounts: next });
      return next;
    });
    // Totals (net worth, liquid cash) follow the account list right away, not only after a refresh
    setStats(computeStats(accounts.filter((a) => a.id !== id), transactions, investments, usdIdrRate));

    syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'DELETE', id);

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (!isOnline) {
      offlineSyncManager.queueItem({
        id,
        type: 'account',
        action: 'delete',
        data: { id },
      });
      return;
    }

    if (isFirebase) {
      await firestoreService.deleteAccount(id);
      return;
    }

    await api.deleteAccount(id);
    await refreshData();
  };

  // Transactions
  const addTransaction = async (data: {
    type: 'expense' | 'income';
    amount: number;
    accountId: string;
    category: string;
    date: string;
    notes?: string;
    idempotencyKey?: string;
  }) => {
    assertOnline('Recording a transaction');
    const parsedAmount = Math.abs(Number(data.amount));
    const now = new Date().toISOString();
    const txId = 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

    const targetAcc = accounts.find((a) => a.id === data.accountId);
    if (!targetAcc) throw new Error('Funding account not found');

    const effectiveType: 'expense' | 'income' | 'cc_debt' =
      (targetAcc.type === 'credit_card' || targetAcc.type === 'paylater') && data.type === 'expense'
        ? 'cc_debt'
        : data.type;

    // 1. Generate unique idempotency key (hash of timestamp, amount, category, and account)
    const idempotencyKey =
      data.idempotencyKey ||
      (await generateIdempotencyKey({
        date: data.date,
        amount: parsedAmount,
        category: data.category,
        accountId: data.accountId,
        notes: data.notes,
        type: effectiveType,
      }));

    // 2. Before writing to the data layer, check if this key already exists to prevent duplicate submissions
    const keyAlreadyExistsInState = transactions.some(
      (t) => t.idempotencyKey && t.idempotencyKey === idempotencyKey
    );
    const keyAlreadyInFlight = recentIdempotencyKeysRef.current.has(idempotencyKey);

    if (keyAlreadyExistsInState || keyAlreadyInFlight) {
      console.warn(`[Deduplication] Blocked duplicate submission with idempotency key: ${idempotencyKey}`);
      showNotification({
        title: 'Duplicate Submission Prevented',
        message: 'This transaction was already recorded and has been prevented from duplicating.',
        type: 'info',
        durationMs: 3500,
      });
      return;
    }

    // Register idempotency key to prevent concurrent or rapid duplicate submissions
    recentIdempotencyKeysRef.current.set(idempotencyKey, Date.now());
    if (recentIdempotencyKeysRef.current.size > 200) {
      const expiration = Date.now() - 5 * 60 * 1000;
      for (const [k, time] of recentIdempotencyKeysRef.current.entries()) {
        if (time < expiration) recentIdempotencyKeysRef.current.delete(k);
      }
    }

    if (data.type === 'expense' || effectiveType === 'cc_debt') {
      if (targetAcc.type === 'credit_card' || targetAcc.type === 'paylater') {
        if (targetAcc.creditLimit !== undefined && targetAcc.balance + parsedAmount > targetAcc.creditLimit) {
          recentIdempotencyKeysRef.current.delete(idempotencyKey);
          const avail = Math.max(0, targetAcc.creditLimit - targetAcc.balance);
          throw new Error(`Insufficient credit limit (${avail.toLocaleString('en-US')}). Spending cannot be submitted.`);
        }
      } else {
        if (parsedAmount > targetAcc.balance) {
          recentIdempotencyKeysRef.current.delete(idempotencyKey);
          throw new Error(`Insufficient balance (${targetAcc.balance.toLocaleString('en-US')}). Spending cannot be submitted.`);
        }
      }
    }

    let updatedAccounts = [...accounts];
    let updatedAcc: Account | null = null;

    if (targetAcc) {
      let newBal = targetAcc.balance;
      if (targetAcc.type === 'credit_card' || targetAcc.type === 'paylater') {
        newBal = (data.type === 'expense' || effectiveType === 'cc_debt') ? targetAcc.balance + parsedAmount : targetAcc.balance - parsedAmount;
      } else {
        newBal = data.type === 'expense' ? targetAcc.balance - parsedAmount : targetAcc.balance + parsedAmount;
      }
      updatedAcc = {
        ...targetAcc,
        balance: newBal,
        updatedAt: now,
      };
      updatedAccounts = updatedAccounts.map((a) => (a.id === updatedAcc!.id ? updatedAcc! : a));
    }

    const newTx: Transaction = {
      id: txId,
      userId: user?.id || 'usr_local',
      type: effectiveType,
      amount: parsedAmount,
      accountId: data.accountId,
      category: data.category,
      date: data.date,
      createdAt: now,
      idempotencyKey,
      ...(data.notes?.trim() ? { notes: data.notes.trim() } : {}),
    };

    // Immediate optimistic state update
    const nextTxs = [newTx, ...transactions];
    setAccounts(updatedAccounts);
    setTransactions(nextTxs);
    const nextStats = computeStats(updatedAccounts, nextTxs, investments, usdIdrRate);
    setStats(nextStats);

    // Save to snapshot immediately for instant offline dashboard access
    offlineSyncManager.saveSnapshot({
      accounts: updatedAccounts,
      transactions: nextTxs,
      investments,
      stats: nextStats,
    });

    // Auto sync to Google Sheets / Apps Script
    syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', newTx.id, [
      newTx.id,
      newTx.date,
      newTx.amount,
      newTx.category,
      newTx.notes || '',
      newTx.accountId,
      newTx.type,
      newTx.toAccountId || '',
      newTx.toInvestmentId || '',
      newTx.createdAt,
      new Date().toISOString(),
      newTx.idempotencyKey || '',
    ]);

    if (updatedAcc) {
      syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedAcc.id, [
        updatedAcc.id,
        updatedAcc.name,
        updatedAcc.type,
        updatedAcc.balance,
        'IDR',
        updatedAcc.accountNumber || '',
        updatedAcc.creditLimit || 0,
        updatedAcc.billingDate || '',
        updatedAcc.dueDate || '',
        updatedAcc.cardNetwork || '',
        updatedAcc.last4Digits || '',
        updatedAcc.createdAt,
        updatedAcc.updatedAt || new Date().toISOString(),
      ]);
    }

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (!isOnline) {
      offlineSyncManager.queueItem({
        id: newTx.id,
        type: 'transaction',
        action: 'create',
        data: newTx,
      });
      if (updatedAcc) {
        offlineSyncManager.queueItem({
          id: updatedAcc.id,
          type: 'account',
          action: 'update',
          data: updatedAcc,
        });
      }
      return;
    }

    if (isFirebase && user) {
      const promises: Promise<any>[] = [firestoreService.saveTransaction(newTx)];
      if (updatedAcc) {
        promises.push(firestoreService.saveAccount(updatedAcc));
      }
      await Promise.all(promises);
      return;
    }

    await api.createTransaction({
      ...data,
      idempotencyKey,
    });
    await refreshData();
  };

  const payCreditCardBill = async (data: {
    creditCardAccountId: string;
    sourceAccountId: string;
    amountIdr: number;
    adminFee?: number;
    date?: string;
    notes?: string;
  }) => {
    assertOnline('Paying a bill');
    const sourceAcc = accounts.find((a) => a.id === data.sourceAccountId);
    const ccAcc = accounts.find((a) => a.id === data.creditCardAccountId);
    if (!sourceAcc || !ccAcc) throw new Error('Accounts not found');

    const amount = Math.abs(Number(data.amountIdr));
    const adminFee = Math.abs(Number(data.adminFee || 0));
    const totalDeduction = amount + adminFee;
    const validationError = billPaymentError({ card: ccAcc, source: sourceAcc, amount, adminFee });
    if (validationError) throw new Error(validationError);
    const now = new Date().toISOString();
    const txId = 'tx_cc_' + Date.now();
    const txDate = data.date || getLocalDateString();
    const isPayLater = ccAcc.type === 'paylater';

    const billIdempotencyKey = await generateIdempotencyKey({
      date: txDate,
      amount,
      category: isPayLater ? 'PayLater Payment' : 'Credit Card Payment',
      accountId: data.sourceAccountId,
      notes: data.notes,
      type: 'expense',
    });

    if (
      transactions.some((t) => t.idempotencyKey && t.idempotencyKey === billIdempotencyKey) ||
      recentIdempotencyKeysRef.current.has(billIdempotencyKey)
    ) {
      console.warn(`[Deduplication] Blocked duplicate bill payment: ${billIdempotencyKey}`);
      showNotification({
        title: 'Duplicate Payment Prevented',
        message: 'This bill payment was already submitted and has been prevented from duplicating.',
        type: 'info',
        durationMs: 3500,
      });
      return;
    }
    recentIdempotencyKeysRef.current.set(billIdempotencyKey, Date.now());

    const updatedSource: Account = {
      ...sourceAcc,
      balance: sourceAcc.balance - totalDeduction,
      updatedAt: now,
    };
    const updatedCc: Account = {
      ...ccAcc,
      balance: Math.max(0, ccAcc.balance - amount),
      updatedAt: now,
    };

    const tx: Transaction = {
      id: txId,
      userId: user?.id || 'usr_local',
      type: 'expense',
      amount,
      accountId: data.sourceAccountId,
      toAccountId: data.creditCardAccountId,
      category: isPayLater ? `PayLater Payment (${ccAcc.name})` : `Credit Card Payment (${ccAcc.name})`,
      date: txDate,
      notes: data.notes || `Paid ${isPayLater ? 'PayLater' : 'credit card'} bill for ${ccAcc.name} from ${sourceAcc.name}${adminFee > 0 ? ` (Admin Fee: Rp ${adminFee.toLocaleString()})` : ''}`,
      createdAt: now,
      idempotencyKey: billIdempotencyKey,
    };

    let feeTx: Transaction | null = null;
    if (adminFee > 0) {
      feeTx = {
        // Same suffix as the payment, so the pair stays linked in Firebase and the Sheet.
        id: billFeeIdFor(txId),
        userId: user?.id || 'usr_local',
        type: 'expense',
        amount: adminFee,
        accountId: data.sourceAccountId,
        category: 'Admin / Settlement Fee',
        date: txDate,
        notes: `Admin settlement fee for ${ccAcc.name} bill payment`,
        createdAt: now,
      };
    }

    // Immediate optimistic state update
    const updatedAccounts = accounts.map((a) => (a.id === updatedSource.id ? updatedSource : a.id === updatedCc.id ? updatedCc : a));
    const updatedTxs = [tx, ...(feeTx ? [feeTx] : []), ...transactions];
    setAccounts(updatedAccounts);
    setTransactions(updatedTxs);
    const nextStats = computeStats(updatedAccounts, updatedTxs, investments, usdIdrRate);
    setStats(nextStats);

    // Save to snapshot immediately for instant offline dashboard access
    offlineSyncManager.saveSnapshot({
      accounts: updatedAccounts,
      transactions: updatedTxs,
      investments,
      stats: nextStats,
    });

    // Auto sync to Google Sheets / Apps Script
    syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedSource.id, [
      updatedSource.id, updatedSource.name, updatedSource.type, updatedSource.balance, 'IDR',
      updatedSource.accountNumber || '', updatedSource.creditLimit || 0, updatedSource.billingDate || '', updatedSource.dueDate || '', updatedSource.cardNetwork || '', updatedSource.last4Digits || '', updatedSource.createdAt, updatedSource.updatedAt
    ]);
    syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedCc.id, [
      updatedCc.id, updatedCc.name, updatedCc.type, updatedCc.balance, 'IDR',
      updatedCc.accountNumber || '', updatedCc.creditLimit || 0, updatedCc.billingDate || '', updatedCc.dueDate || '', updatedCc.cardNetwork || '', updatedCc.last4Digits || '', updatedCc.createdAt, updatedCc.updatedAt
    ]);
    syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', tx.id, [
      tx.id, tx.date, tx.amount, tx.category, tx.notes || '', tx.accountId, tx.type, tx.toAccountId || '', tx.toInvestmentId || '', tx.createdAt, now
    ]);
    if (feeTx) {
      syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', feeTx.id, [
        feeTx.id, feeTx.date, feeTx.amount, feeTx.category, feeTx.notes || '', feeTx.accountId, feeTx.type, feeTx.toAccountId || '', feeTx.toInvestmentId || '', feeTx.createdAt, now
      ]);
    }

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (isFirebase && user) {
      await firestoreService.saveAccount(updatedSource);
      await firestoreService.saveAccount(updatedCc);
      await firestoreService.saveTransaction(tx);
      if (feeTx) {
        await firestoreService.saveTransaction(feeTx);
      }
      return;
    }

    await api.payCreditCardBill(data);
    await refreshData();
  };

  const updateTransaction = async (id: string, data: Partial<Transaction>) => {
    assertOnline('Updating a transaction');
    const oldTx = transactions.find((t) => t.id === id);
    if (!oldTx) return;

    const lockStatus = isTransactionLocked(oldTx, accounts);
    if (lockStatus.locked) {
      throw new Error(lockStatus.reason || 'This transaction is locked and cannot be modified.');
    }

    const newAmount = data.amount !== undefined ? Math.abs(Number(data.amount)) : oldTx.amount;
    const requestedType = data.type || oldTx.type;
    const newAccountId = data.accountId || oldTx.accountId;
    const now = new Date().toISOString();

    const oldAcc = accounts.find((a) => a.id === oldTx.accountId);
    const newAcc = accounts.find((a) => a.id === newAccountId);
    if (!newAcc) throw new Error('Target account not found');

    const effectiveType = (newAcc.type === 'credit_card' || newAcc.type === 'paylater') && (requestedType === 'expense' || requestedType === 'cc_debt')
      ? 'cc_debt'
      : requestedType;

    // Validate available balance/credit for updated expense
    if (requestedType === 'expense' || effectiveType === 'cc_debt') {
      if (newAcc.type === 'credit_card' || newAcc.type === 'paylater') {
        if (newAcc.creditLimit !== undefined) {
          let revertedDebt = newAcc.balance;
          if (oldAcc && oldAcc.id === newAcc.id && (oldTx.type === 'expense' || oldTx.type === 'cc_debt')) {
            revertedDebt = Math.max(0, revertedDebt - oldTx.amount);
          }
          if (revertedDebt + newAmount > newAcc.creditLimit) {
            const avail = Math.max(0, newAcc.creditLimit - revertedDebt);
            throw new Error(`Insufficient credit limit (${avail.toLocaleString('en-US')}). Spending cannot be submitted.`);
          }
        }
      } else {
        let revertedBal = newAcc.balance;
        if (oldAcc && oldAcc.id === newAcc.id && (oldTx.type === 'expense' || oldTx.type === 'cc_debt')) {
          revertedBal += oldTx.amount;
        }
        if (newAmount > revertedBal) {
          throw new Error(`Insufficient balance (${revertedBal.toLocaleString('en-US')}). Spending cannot be submitted.`);
        }
      }
    }

    const updatedTx: Transaction = {
      ...oldTx,
      ...data,
      amount: newAmount,
      type: effectiveType as any,
      accountId: newAccountId,
    };

    let updatedAccounts = [...accounts];

    // Auto sync transaction to Google Sheets / Apps Script
    syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'UPDATE', updatedTx.id, [
      updatedTx.id,
      updatedTx.date,
      updatedTx.amount,
      updatedTx.category,
      updatedTx.notes || '',
      updatedTx.accountId,
      updatedTx.type,
      updatedTx.toAccountId || '',
      updatedTx.toInvestmentId || '',
      updatedTx.createdAt || now,
      now,
    ]);

    if (oldAcc && newAcc && oldAcc.id === newAcc.id) {
      // Modifying transaction within the same account
      let bal = oldAcc.balance;

      // 1. Revert previous transaction effect
      if (oldAcc.type === 'credit_card' || oldAcc.type === 'paylater') {
        if (oldTx.type === 'expense' || oldTx.type === 'cc_debt') bal -= oldTx.amount;
        else if (oldTx.type === 'income') bal += oldTx.amount;
      } else {
        if (oldTx.type === 'expense' || oldTx.type === 'cc_debt') bal += oldTx.amount;
        else if (oldTx.type === 'income') bal -= oldTx.amount;
      }

      // 2. Apply new transaction effect
      if (oldAcc.type === 'credit_card' || oldAcc.type === 'paylater') {
        if (effectiveType === 'expense' || effectiveType === 'cc_debt') bal += newAmount;
        else if (effectiveType === 'income') bal -= newAmount;
      } else {
        if (effectiveType === 'expense' || effectiveType === 'cc_debt') bal -= newAmount;
        else if (effectiveType === 'income') bal += newAmount;
      }

      const modAcc = { ...oldAcc, balance: bal, updatedAt: now };
      updatedAccounts = updatedAccounts.map((a) => (a.id === modAcc.id ? modAcc : a));

      // Sync account update to Google Sheets
      syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', modAcc.id, [
        modAcc.id, modAcc.name, modAcc.type, modAcc.balance, 'IDR',
        modAcc.accountNumber || '', modAcc.creditLimit || 0, modAcc.billingDate || '', modAcc.dueDate || '', modAcc.cardNetwork || '', modAcc.last4Digits || '', modAcc.createdAt, modAcc.updatedAt
      ]);

      // Immediate optimistic update
      const nextTxs = transactions.map((t) => (t.id === id ? updatedTx : t));
      setAccounts(updatedAccounts);
      setTransactions(nextTxs);
      setStats(computeStats(updatedAccounts, nextTxs, investments, usdIdrRate));

      if (appsScriptUrl || spreadsheetId) {
        return;
      }

      if (isFirebase && user) {
        await Promise.all([
          firestoreService.saveTransaction(updatedTx),
          firestoreService.saveAccount(modAcc),
        ]);
        return;
      }
    } else {
      // Account was changed to a different one
      let modOldAcc = oldAcc ? { ...oldAcc } : null;
      let modNewAcc = newAcc ? { ...newAcc } : null;

      if (modOldAcc) {
        let bal = modOldAcc.balance;
        if (modOldAcc.type === 'credit_card' || modOldAcc.type === 'paylater') {
          if (oldTx.type === 'expense' || oldTx.type === 'cc_debt') bal -= oldTx.amount;
          else if (oldTx.type === 'income') bal += oldTx.amount;
        } else {
          if (oldTx.type === 'expense' || oldTx.type === 'cc_debt') bal += oldTx.amount;
          else if (oldTx.type === 'income') bal -= oldTx.amount;
        }
        modOldAcc.balance = bal;
        modOldAcc.updatedAt = now;

        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', modOldAcc.id, [
          modOldAcc.id, modOldAcc.name, modOldAcc.type, modOldAcc.balance, 'IDR',
          modOldAcc.accountNumber || '', modOldAcc.creditLimit || 0, modOldAcc.billingDate || '', modOldAcc.dueDate || '', modOldAcc.cardNetwork || '', modOldAcc.last4Digits || '', modOldAcc.createdAt, modOldAcc.updatedAt
        ]);
      }

      if (modNewAcc) {
        let bal = modNewAcc.balance;
        if (modNewAcc.type === 'credit_card' || modNewAcc.type === 'paylater') {
          if (effectiveType === 'expense' || effectiveType === 'cc_debt') bal += newAmount;
          else if (effectiveType === 'income') bal -= newAmount;
        } else {
          if (effectiveType === 'expense' || effectiveType === 'cc_debt') bal -= newAmount;
          else if (effectiveType === 'income') bal += newAmount;
        }
        modNewAcc.balance = bal;
        modNewAcc.updatedAt = now;

        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', modNewAcc.id, [
          modNewAcc.id, modNewAcc.name, modNewAcc.type, modNewAcc.balance, 'IDR',
          modNewAcc.accountNumber || '', modNewAcc.creditLimit || 0, modNewAcc.billingDate || '', modNewAcc.dueDate || '', modNewAcc.cardNetwork || '', modNewAcc.last4Digits || '', modNewAcc.createdAt, modNewAcc.updatedAt
        ]);
      }

      if (modOldAcc) {
        updatedAccounts = updatedAccounts.map((a) => (a.id === modOldAcc!.id ? modOldAcc! : a));
      }
      if (modNewAcc) {
        updatedAccounts = updatedAccounts.map((a) => (a.id === modNewAcc!.id ? modNewAcc! : a));
      }

      // Immediate optimistic update
      const nextTxs = transactions.map((t) => (t.id === id ? updatedTx : t));
      setAccounts(updatedAccounts);
      setTransactions(nextTxs);
      setStats(computeStats(updatedAccounts, nextTxs, investments, usdIdrRate));

      if (appsScriptUrl || spreadsheetId) {
        return;
      }

      if (isFirebase && user) {
        const promises: Promise<any>[] = [firestoreService.saveTransaction(updatedTx)];
        if (modOldAcc) promises.push(firestoreService.saveAccount(modOldAcc));
        if (modNewAcc) promises.push(firestoreService.saveAccount(modNewAcc));
        await Promise.all(promises);
        return;
      }
    }

    await api.updateTransaction(id, data);
    await refreshData();
  };

  const deleteTransaction = async (id: string) => {
    assertOnline('Deleting a transaction');
    const target = transactions.find((t) => t.id === id);
    if (!target) return;

    const lockStatus = isTransactionLocked(target, accounts);
    if (lockStatus.locked && !lockStatus.canDelete) {
      throw new Error(lockStatus.reason || 'This transaction is locked and cannot be deleted.');
    }

    // A bill payment takes its admin fee with it, so the bank gets both amounts back.
    const billCard = lockStatus.isBillPayment && target.toAccountId
      ? accounts.find((a) => a.id === target.toAccountId && (a.type === 'credit_card' || a.type === 'paylater'))
      : undefined;
    const pairedFee = lockStatus.isBillPayment ? findBillPaymentFee(target, transactions, billCard?.name) : undefined;
    const deletedIds = pairedFee ? [id, pairedFee.id] : [id];

    const now = new Date().toISOString();
    let updatedAccounts = [...accounts];
    const modifiedAccounts: Account[] = [];

    // 1. Revert source account balance
    const targetAcc = updatedAccounts.find((a) => a.id === target.accountId);
    if (targetAcc) {
      let newBal = targetAcc.balance + (pairedFee ? pairedFee.amount : 0);
      const isLiability = targetAcc.type === 'credit_card' || targetAcc.type === 'paylater';
      if (isLiability) {
        if (target.type === 'expense' || target.type === 'cc_debt') {
          newBal = targetAcc.balance - target.amount;
        } else if (target.type === 'income') {
          newBal = targetAcc.balance + target.amount;
        }
      } else {
        // Outflows from bank/cash (expense, cc_debt, inter-account transfer, bank_to_investment) refund (+) on delete
        if (
          target.type === 'expense' ||
          target.type === 'cc_debt' ||
          target.type === 'transfer' ||
          target.type === 'bank_to_investment'
        ) {
          newBal = targetAcc.balance + target.amount;
        } else if (target.type === 'income') {
          newBal = targetAcc.balance - target.amount;
        }
      }

      const modAcc: Account = {
        ...targetAcc,
        balance: newBal,
        updatedAt: now,
      };
      modifiedAccounts.push(modAcc);
      updatedAccounts = updatedAccounts.map((a) => (a.id === modAcc.id ? modAcc : a));
    }

    // 2. Revert destination account balance (transfer, or the card a bill payment paid off)
    if ((target.type === 'transfer' || billCard) && target.toAccountId && target.toAccountId !== target.accountId) {
      const destAcc = updatedAccounts.find((a) => a.id === target.toAccountId);
      if (destAcc) {
        const isDestLiability = destAcc.type === 'credit_card' || destAcc.type === 'paylater';
        const destNewBal = isDestLiability
          ? destAcc.balance + target.amount
          : destAcc.balance - target.amount;
        const modDest: Account = {
          ...destAcc,
          balance: destNewBal,
          updatedAt: now,
        };
        modifiedAccounts.push(modDest);
        updatedAccounts = updatedAccounts.map((a) => (a.id === modDest.id ? modDest : a));
      }
    }

    // 3. Revert target investment if bank_to_investment and the investment still exists
    let updatedInvestments = [...investments];
    let modInv: Investment | null = null;
    if (target.type === 'bank_to_investment' && target.toInvestmentId) {
      const targetInv = updatedInvestments.find((inv) => inv.id === target.toInvestmentId);
      if (targetInv) {
        const isForeign = isForeignCurrency(targetInv.currency);
        // The record itself says how much was bought when it can; otherwise it is worked out from the rate
        const funded = parseFunding(target);
        const effectiveRate = target.exchangeRate || funded?.rate || holdingIdrRate(targetInv, usdIdrRate);
        const deductAmount = isForeign
          ? (target.amountUsd && target.amountUsd > 0
              ? target.amountUsd
              : funded?.amount ?? Number((target.amount / effectiveRate).toFixed(2)))
          : target.amount;
        const decimals = isForeign ? currencyInfo(targetInv.currency).decimals : 0;
        modInv = {
          ...targetInv,
          amountInvested: Math.max(0, Number(((targetInv.amountInvested || 0) - deductAmount).toFixed(decimals))),
          currentValue: Math.max(0, Number(((targetInv.currentValue || 0) - deductAmount).toFixed(decimals))),
          updatedAt: now,
        };
        updatedInvestments = updatedInvestments.map((inv) => (inv.id === modInv!.id ? modInv! : inv));
      }
    }

    // 3b. Deleting a sale puts the sold part (and its cost) back into the asset
    const sale = parseSale(target);
    if (sale) {
      const soldInv = updatedInvestments.find((inv) => inv.id === sale.investmentId);
      if (soldInv) {
        const decimals = isForeignCurrency(soldInv.currency) ? currencyInfo(soldInv.currency).decimals : 0;
        modInv = {
          ...soldInv,
          amountInvested: Number(((soldInv.amountInvested || 0) + sale.costRemoved).toFixed(decimals)),
          currentValue: Number(((soldInv.currentValue || 0) + sale.sold).toFixed(decimals)),
          updatedAt: now,
        };
        updatedInvestments = updatedInvestments.map((inv) => (inv.id === modInv!.id ? modInv! : inv));
      }
    }

    // Immediate optimistic update
    const nextTxs = transactions.filter((t) => !deletedIds.includes(t.id));
    setAccounts(updatedAccounts);
    setTransactions(nextTxs);
    if (modInv) {
      setInvestments(updatedInvestments);
    }
    const nextStats = computeStats(updatedAccounts, nextTxs, updatedInvestments, usdIdrRate);
    setStats(nextStats);

    offlineSyncManager.saveSnapshot({
      accounts: updatedAccounts,
      transactions: nextTxs,
      investments: updatedInvestments,
      stats: nextStats,
    });

    // Auto sync to Google Sheets / Apps Script
    for (const deletedId of deletedIds) {
      syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'DELETE', deletedId);
    }
    for (const acc of modifiedAccounts) {
      syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', acc.id, [
        acc.id, acc.name, acc.type, acc.balance, 'IDR',
        acc.accountNumber || '', acc.creditLimit || 0, acc.billingDate || '', acc.dueDate || '', acc.cardNetwork || '', acc.last4Digits || '', acc.createdAt, acc.updatedAt
      ]);
    }
    if (modInv) {
      syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'UPDATE', modInv.id, [
        modInv.id, modInv.name, modInv.category, modInv.units || 1, modInv.amountInvested, modInv.currentValue, modInv.currency || 'IDR', modInv.customExchangeRate || '', modInv.platform || '', modInv.notes || '', modInv.createdAt, modInv.updatedAt
      ]);
    }

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (!isOnline) {
      for (const deletedId of deletedIds) {
        offlineSyncManager.queueItem({
          id: deletedId,
          type: 'transaction',
          action: 'delete',
          data: { id: deletedId },
        });
      }
      for (const acc of modifiedAccounts) {
        offlineSyncManager.queueItem({
          id: acc.id,
          type: 'account',
          action: 'update',
          data: acc,
        });
      }
      if (modInv) {
        offlineSyncManager.queueItem({
          id: modInv.id,
          type: 'investment',
          action: 'update',
          data: modInv,
        });
      }
      return;
    }

    if (isFirebase && user) {
      const promises: Promise<any>[] = deletedIds.map((deletedId) => firestoreService.deleteTransaction(deletedId));
      for (const acc of modifiedAccounts) {
        promises.push(firestoreService.saveAccount(acc));
      }
      if (modInv) {
        promises.push(firestoreService.saveInvestment(modInv));
      }
      await Promise.all(promises);
      return;
    }

    await api.deleteTransaction(id);
    await refreshData();
  };

  // Transfers
  /**
   * Shows a change on screen right away and recomputes the totals. The snapshot effect then
   * saves it to the on-device cache, so it is still there after a reload while the Sheet
   * queue is being sent. Later reads from the Sheet / Firestore simply replace it.
   */
  const applyLocalChange = (next: {
    accounts?: Account[];
    transactions?: Transaction[];
    investments?: Investment[];
  }) => {
    const nextAccounts = next.accounts ?? accounts;
    const nextTransactions = next.transactions ?? transactions;
    const nextInvestments = next.investments ?? investments;
    if (next.accounts) setAccounts(nextAccounts);
    if (next.transactions) setTransactions(nextTransactions);
    if (next.investments) setInvestments(nextInvestments);
    setStats(computeStats(nextAccounts, nextTransactions, nextInvestments, usdIdrRate));
  };

  /** IDR rate for the cost basis after adding `addedAmount` (asset currency) bought at `rate`. */
  const averageCostRate = (inv: Investment, addedAmount: number, rate: number): number => {
    const held = Number(inv.amountInvested) || 0;
    const heldRate = holdingIdrRate(inv, usdIdrRate);
    const total = held + addedAmount;
    if (total <= 0 || held <= 0) return rate;
    return Number(((held * heldRate + addedAmount * rate) / total).toFixed(2));
  };

  const transferFunds = async (data: {
    type: 'account_to_account' | 'bank_to_investment';
    fromAccountId: string;
    toAccountId?: string;
    toInvestmentId?: string;
    newInvestment?: {
      name: string;
      category: InvestmentCategory;
      currency?: string;
      platform?: string;
      units?: number;
      notes?: string;
    };
    amountIdr: number;
    amountUsd?: number;
    exchangeRate?: number;
    date?: string;
    notes?: string;
  }) => {
    assertOnline('Transferring funds');
    const now = new Date().toISOString();
    const txId = 'tx_' + Date.now();
    const normalizedFromId = String(data.fromAccountId || '').trim();
    const normalizedToId = String(data.toAccountId || '').trim();

    if (data.type === 'account_to_account') {
      if (!normalizedFromId) {
        throw new Error('Select source account (Bank or Cash)');
      }
      if (!normalizedToId) {
        throw new Error('Please choose a destination account.');
      }

      const fromAcc = accounts.find((a) => a.id === normalizedFromId);
      if (normalizedFromId === normalizedToId) {
        throw new Error(formatSameAccountTransferError(fromAcc?.name));
      }

      const toAcc = accounts.find((a) => a.id === normalizedToId);
      if (fromAcc && toAcc) {
        const transferKey = await generateIdempotencyKey({
          date: data.date || getLocalDateString(),
          amount: data.amountIdr,
          category: `Transfer to ${toAcc.name}`,
          accountId: normalizedFromId,
          notes: data.notes,
          type: 'transfer',
        });

        if (
          transactions.some((t) => t.idempotencyKey && t.idempotencyKey === transferKey) ||
          recentIdempotencyKeysRef.current.has(transferKey)
        ) {
          console.warn(`[Deduplication] Blocked duplicate transfer: ${transferKey}`);
          showNotification({
            title: 'Duplicate Transfer Prevented',
            message: 'This transfer has already been submitted.',
            type: 'info',
            durationMs: 3500,
          });
          return;
        }
        recentIdempotencyKeysRef.current.set(transferKey, Date.now());

        const updatedFrom = { ...fromAcc, balance: fromAcc.balance - data.amountIdr, updatedAt: now };
        const updatedTo = { ...toAcc, balance: toAcc.balance + data.amountIdr, updatedAt: now };
        const tx: Transaction = {
          id: txId,
          userId: user?.id || 'usr_local',
          type: 'transfer',
          amount: data.amountIdr,
          accountId: normalizedFromId,
          toAccountId: normalizedToId,
          category: `Transfer to ${toAcc.name}`,
          date: data.date || getLocalDateString(),
          notes: data.notes,
          createdAt: now,
          idempotencyKey: transferKey,
        };

        applyLocalChange({
          accounts: accounts.map((a) => (a.id === updatedFrom.id ? updatedFrom : a.id === updatedTo.id ? updatedTo : a)),
          transactions: [tx, ...transactions],
        });

        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedFrom.id, [
          updatedFrom.id, updatedFrom.name, updatedFrom.type, updatedFrom.balance, 'IDR',
          updatedFrom.accountNumber || '', updatedFrom.creditLimit || 0, updatedFrom.billingDate || '', updatedFrom.dueDate || '', updatedFrom.cardNetwork || '', updatedFrom.last4Digits || '', updatedFrom.createdAt, updatedFrom.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedTo.id, [
          updatedTo.id, updatedTo.name, updatedTo.type, updatedTo.balance, 'IDR',
          updatedTo.accountNumber || '', updatedTo.creditLimit || 0, updatedTo.billingDate || '', updatedTo.dueDate || '', updatedTo.cardNetwork || '', updatedTo.last4Digits || '', updatedTo.createdAt, updatedTo.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', tx.id, [
          tx.id, tx.date, tx.amount, tx.category, tx.notes || '', tx.accountId, tx.type, tx.toAccountId || '', tx.toInvestmentId || '', tx.createdAt, now
        ]);

        if (appsScriptUrl || spreadsheetId) {
          return;
        }

        if (isFirebase && user) {
          await firestoreService.saveAccount(updatedFrom);
          await firestoreService.saveAccount(updatedTo);
          await firestoreService.saveTransaction(tx);
          return;
        }
      }
    } else if (data.type === 'bank_to_investment') {
      const fromAcc = accounts.find((a) => a.id === data.fromAccountId);
      if (!fromAcc) throw new Error('Source account not found');

      let targetInv = data.toInvestmentId ? investments.find((i) => i.id === data.toInvestmentId) : undefined;
      let targetInvId = data.toInvestmentId;

      if (!targetInv && data.newInvestment) {
        const targetCurrency = data.newInvestment.currency
          ? normalizeCurrency(data.newInvestment.currency)
          : ((data.newInvestment.category === 'USD' || data.newInvestment.category === 'ETF USA') ? 'USD' : 'IDR');
        const isForeign = isForeignCurrency(targetCurrency);
        let rate = data.exchangeRate || getIdrRate(targetCurrency, usdIdrRate);
        let initialCost = data.amountIdr;
        let amountUsd = undefined;

        if (isForeign) {
          const parsedUsd = Number(data.amountUsd);
          if (!isNaN(parsedUsd) && parsedUsd > 0) {
            initialCost = Number(parsedUsd.toFixed(2));
            amountUsd = initialCost;
            if (data.amountIdr > 0) {
              rate = data.exchangeRate || Number((data.amountIdr / initialCost).toFixed(2));
            }
          } else {
            initialCost = Number((data.amountIdr / rate).toFixed(2));
            amountUsd = initialCost;
          }
        }

        targetInvId = 'inv_' + Date.now();
        targetInv = {
          id: targetInvId,
          userId: user?.id || 'usr_local',
          name: data.newInvestment.name.trim(),
          category: data.newInvestment.category,
          currency: targetCurrency,
          amountInvested: initialCost,
          currentValue: initialCost,
          customExchangeRate: isForeign ? rate : undefined,
          createdAt: now,
          updatedAt: now,
          ...(data.newInvestment.units !== undefined ? { units: data.newInvestment.units } : {}),
          ...(data.newInvestment.platform?.trim() ? { platform: data.newInvestment.platform.trim() } : {}),
          ...(data.newInvestment.notes?.trim() ? { notes: data.newInvestment.notes.trim() } : {}),
        };

        const updatedFrom = { ...fromAcc, balance: fromAcc.balance - data.amountIdr, updatedAt: now };
        const tx: Transaction = {
          id: txId,
          userId: user?.id || 'usr_local',
          type: 'bank_to_investment',
          amount: data.amountIdr,
          accountId: data.fromAccountId,
          toInvestmentId: targetInvId,
          amountUsd: isForeign ? amountUsd : undefined,
          exchangeRate: isForeign ? rate : undefined,
          // Kept in the record so the asset's history can show the amount and rate later
          idempotencyKey: isForeign && amountUsd ? buildFundingKey({ amount: amountUsd, rate }, Date.now()) : undefined,
          category: `Funded ${targetInv.name}`,
          date: data.date || getLocalDateString(),
          notes: data.notes || `Initial funding for ${targetInv.name} from ${fromAcc.name}`,
          createdAt: now,
        };

        applyLocalChange({
          accounts: accounts.map((a) => (a.id === updatedFrom.id ? updatedFrom : a)),
          transactions: [tx, ...transactions],
          investments: [...investments, targetInv],
        });

        syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'CREATE', targetInv.id, [
          targetInv.id, targetInv.name, targetInv.category, targetInv.units || 1, targetInv.amountInvested, targetInv.currentValue, targetInv.currency || 'IDR', targetInv.customExchangeRate || '', targetInv.platform || '', targetInv.notes || '', targetInv.createdAt, targetInv.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedFrom.id, [
          updatedFrom.id, updatedFrom.name, updatedFrom.type, updatedFrom.balance, 'IDR', updatedFrom.accountNumber || '', updatedFrom.creditLimit || 0, updatedFrom.billingDate || '', updatedFrom.dueDate || '', updatedFrom.cardNetwork || '', updatedFrom.last4Digits || '', updatedFrom.createdAt, updatedFrom.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', tx.id, [
          tx.id, tx.date, tx.amount, tx.category, tx.notes || '', tx.accountId, tx.type, tx.toAccountId || '', tx.toInvestmentId || '', tx.createdAt, now, tx.idempotencyKey || ''
        ]);

        if (appsScriptUrl || spreadsheetId) {
          return;
        }

        if (isFirebase && user) {
          await firestoreService.saveInvestment(targetInv);
          await firestoreService.saveAccount(updatedFrom);
          await firestoreService.saveTransaction(tx);
          return;
        }
      } else if (fromAcc && targetInv) {
        const isForeign = isForeignCurrency(targetInv.currency);
        let rate = data.exchangeRate || holdingIdrRate(targetInv, usdIdrRate);
        let addedCost = data.amountIdr;
        let addedVal = data.amountIdr;
        let amountUsd = undefined;

        if (isForeign) {
          const parsedUsd = Number(data.amountUsd);
          if (!isNaN(parsedUsd) && parsedUsd > 0) {
            addedCost = Number(parsedUsd.toFixed(2));
            addedVal = addedCost;
            amountUsd = addedCost;
            if (data.amountIdr > 0) {
              rate = data.exchangeRate || Number((data.amountIdr / addedCost).toFixed(2));
            }
          } else {
            addedCost = Number((data.amountIdr / rate).toFixed(2));
            addedVal = addedCost;
            amountUsd = addedCost;
          }
        }

        const updatedInv = {
          ...targetInv,
          amountInvested: targetInv.amountInvested + addedCost,
          currentValue: targetInv.currentValue + addedVal,
          // Cost basis rate: average of what was already held and this top-up, weighted by amount
          customExchangeRate: isForeign ? averageCostRate(targetInv, addedCost, rate) : targetInv.customExchangeRate,
          updatedAt: now,
        };
        const updatedFrom = { ...fromAcc, balance: fromAcc.balance - data.amountIdr, updatedAt: now };
        const tx: Transaction = {
          id: txId,
          userId: user?.id || 'usr_local',
          type: 'bank_to_investment',
          amount: data.amountIdr,
          accountId: data.fromAccountId,
          toInvestmentId: data.toInvestmentId,
          amountUsd: isForeign ? amountUsd : undefined,
          exchangeRate: isForeign ? rate : undefined,
          // Kept in the record so the asset's history can show the amount and rate later
          idempotencyKey: isForeign && amountUsd ? buildFundingKey({ amount: amountUsd, rate }, Date.now()) : undefined,
          category: `Funded ${targetInv.name}`,
          date: data.date || getLocalDateString(),
          notes: data.notes,
          createdAt: now,
        };

        applyLocalChange({
          accounts: accounts.map((a) => (a.id === updatedFrom.id ? updatedFrom : a)),
          transactions: [tx, ...transactions],
          investments: investments.map((i) => (i.id === updatedInv.id ? updatedInv : i)),
        });

        syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'UPDATE', updatedInv.id, [
          updatedInv.id, updatedInv.name, updatedInv.category, updatedInv.units || 1, updatedInv.amountInvested, updatedInv.currentValue, updatedInv.currency || 'IDR', updatedInv.customExchangeRate || '', updatedInv.platform || '', updatedInv.notes || '', updatedInv.createdAt, updatedInv.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedFrom.id, [
          updatedFrom.id, updatedFrom.name, updatedFrom.type, updatedFrom.balance, 'IDR', updatedFrom.accountNumber || '', updatedFrom.creditLimit || 0, updatedFrom.billingDate || '', updatedFrom.dueDate || '', updatedFrom.cardNetwork || '', updatedFrom.last4Digits || '', updatedFrom.createdAt, updatedFrom.updatedAt
        ]);
        syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', tx.id, [
          tx.id, tx.date, tx.amount, tx.category, tx.notes || '', tx.accountId, tx.type, tx.toAccountId || '', tx.toInvestmentId || '', tx.createdAt, now, tx.idempotencyKey || ''
        ]);

        if (appsScriptUrl || spreadsheetId) {
          return;
        }

        if (isFirebase && user) {
          await firestoreService.saveInvestment(updatedInv);
          await firestoreService.saveAccount(updatedFrom);
          await firestoreService.saveTransaction(tx);
          return;
        }
      }
    }

    if (data.type === 'bank_to_investment' && data.newInvestment) {
      const created = await api.createInvestment({
        name: data.newInvestment.name.trim(),
        category: data.newInvestment.category,
        currency: data.newInvestment.currency,
        amountInvested: 0,
        currentValue: 0,
        customExchangeRate: data.exchangeRate,
        platform: data.newInvestment.platform,
        units: data.newInvestment.units,
        notes: data.newInvestment.notes,
      });

      await api.executeTransfer({
        type: 'bank_to_investment',
        fromAccountId: data.fromAccountId,
        toInvestmentId: created.investment.id,
        amountIdr: data.amountIdr,
        amountUsd: data.amountUsd,
        exchangeRate: data.exchangeRate,
        date: data.date,
        notes: data.notes || `Initial funding for ${created.investment.name}`,
      });
      await refreshData();
      return;
    }

    await api.executeTransfer({
      ...data,
      fromAccountId: normalizedFromId,
      toAccountId: data.type === 'account_to_account' ? normalizedToId : data.toAccountId,
    });
    await refreshData();
  };

  // Investments
  const addInvestment = async (data: {
    name: string;
    category: InvestmentCategory;
    currency?: string;
    amountInvested: number;
    currentValue?: number;
    customExchangeRate?: number;
    units?: number;
    platform?: string;
    notes?: string;
  }) => {
    assertOnline('Adding an investment');
    const now = new Date().toISOString();
    const chosenCurrency = data.currency
      ? normalizeCurrency(data.currency)
      : (data.category === 'USD' || data.category === 'ETF USA' ? 'USD' : 'IDR');
    const newInv: Investment = {
      id: 'inv_' + Date.now(),
      userId: user?.id || 'usr_local',
      name: data.name,
      category: data.category,
      currency: chosenCurrency,
      amountInvested: data.amountInvested,
      currentValue: data.currentValue ?? data.amountInvested,
      customExchangeRate: data.customExchangeRate,
      createdAt: now,
      updatedAt: now,
      ...(data.units !== undefined ? { units: data.units } : {}),
      ...(data.platform?.trim() ? { platform: data.platform.trim() } : {}),
      ...(data.notes?.trim() ? { notes: data.notes.trim() } : {}),
    };

    applyLocalChange({ investments: [...investments, newInv] });

    // Auto sync to Google Sheets / Apps Script
    syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'CREATE', newInv.id, [
      newInv.id,
      newInv.name,
      newInv.category,
      newInv.units || 1,
      newInv.amountInvested,
      newInv.currentValue || newInv.amountInvested,
      newInv.currency || 'IDR',
      newInv.customExchangeRate || '',
      newInv.platform || '',
      newInv.notes || '',
      newInv.createdAt,
      newInv.updatedAt,
    ]);

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (isFirebase && user) {
      await firestoreService.saveInvestment(newInv);
      return;
    }

    await api.createInvestment(data);
    await refreshData();
  };

  const updateInvestment = async (id: string, data: Partial<Investment>) => {
    assertOnline('Updating an investment');
    const target = investments.find((i) => i.id === id);
    if (target) {
      const nextCategory = data.category || target.category;
      const nextCurrency =
        data.currency ??
        target.currency ??
        (nextCategory === 'USD' || nextCategory === 'ETF USA' ? 'USD' : 'IDR');
      const updatedInv: Investment = {
        ...target,
        ...data,
        currency: nextCurrency,
        updatedAt: new Date().toISOString(),
      };

      // Auto sync to Google Sheets / Apps Script
      applyLocalChange({ investments: investments.map((i) => (i.id === updatedInv.id ? updatedInv : i)) });

      syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'UPDATE', updatedInv.id, [
        updatedInv.id,
        updatedInv.name,
        updatedInv.category,
        updatedInv.units || 1,
        updatedInv.amountInvested,
        updatedInv.currentValue || updatedInv.amountInvested,
        updatedInv.currency || 'IDR',
        updatedInv.customExchangeRate || '',
        updatedInv.platform || '',
        updatedInv.notes || '',
        updatedInv.createdAt,
        updatedInv.updatedAt,
      ]);

      if (appsScriptUrl || spreadsheetId) {
        return;
      }

      if (isFirebase && user) {
        await firestoreService.saveInvestment(updatedInv);
        return;
      }
    }

    await api.updateInvestment(id, data);
    await refreshData();
  };

  const sellInvestment = async (data: {
    investmentId: string;
    amount: number;
    proceedsIdr: number;
    toAccountId: string;
    date?: string;
    notes?: string;
  }): Promise<{ realizedIdr: number }> => {
    assertOnline('Selling an asset');
    if (!appsScriptUrl && !spreadsheetId && !(isFirebase && user)) {
      throw new Error('Selling an asset needs a signed-in account or a connected Google Sheet.');
    }
    const inv = investments.find((i) => i.id === data.investmentId);
    if (!inv) throw new Error('Asset not found');
    const toAcc = accounts.find((a) => a.id === data.toAccountId);
    if (!toAcc || (toAcc.type !== 'bank' && toAcc.type !== 'cash')) {
      throw new Error('Choose a bank or cash account to receive the money.');
    }
    const amount = Number(data.amount);
    const proceeds = Math.round(Number(data.proceedsIdr));
    const held = Number(inv.currentValue) || 0;
    if (!(amount > 0)) throw new Error('Enter how much to sell.');
    if (amount > held + 1e-9) throw new Error(`You can sell at most ${formatMoney(held, inv.currency)}.`);
    if (!(proceeds > 0)) throw new Error('Enter the money received.');

    const foreign = isForeignCurrency(inv.currency);
    const plan = planSale({
      currentValue: held,
      amountInvested: inv.amountInvested,
      amount,
      proceedsIdr: proceeds,
      costRate: holdingIdrRate(inv, usdIdrRate),
      decimals: foreign ? currencyInfo(inv.currency).decimals : 0,
    });

    const now = new Date().toISOString();
    const stamp = Date.now();
    const updatedInv: Investment = {
      ...inv,
      currentValue: plan.remainingValue,
      amountInvested: plan.remainingCost,
      updatedAt: now,
    };
    const updatedTo: Account = { ...toAcc, balance: toAcc.balance + proceeds, updatedAt: now };
    const result = `${plan.realizedIdr >= 0 ? 'gain' : 'loss'} ${formatIdr(Math.abs(plan.realizedIdr))}`;
    const tx: Transaction = {
      id: 'tx_sale_' + stamp,
      userId: user?.id || 'usr_local',
      type: 'transfer',
      amount: proceeds,
      accountId: '',
      toAccountId: toAcc.id,
      toInvestmentId: inv.id,
      amountUsd: foreign ? plan.sold : undefined,
      category: `Sold ${inv.name}`,
      date: data.date || getLocalDateString(),
      notes: data.notes?.trim() || `Sold ${formatMoney(plan.sold, inv.currency)} of ${inv.name} · ${result}`,
      createdAt: now,
      idempotencyKey: buildSaleKey({ investmentId: inv.id, sold: plan.sold, costRemoved: plan.costRemoved }, stamp),
    };

    applyLocalChange({
      accounts: accounts.map((a) => (a.id === updatedTo.id ? updatedTo : a)),
      transactions: [tx, ...transactions],
      investments: investments.map((i) => (i.id === updatedInv.id ? updatedInv : i)),
    });

    syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'UPDATE', updatedInv.id, [
      updatedInv.id, updatedInv.name, updatedInv.category, updatedInv.units || 1, updatedInv.amountInvested, updatedInv.currentValue, updatedInv.currency || 'IDR', updatedInv.customExchangeRate || '', updatedInv.platform || '', updatedInv.notes || '', updatedInv.createdAt, updatedInv.updatedAt
    ]);
    syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', updatedTo.id, [
      updatedTo.id, updatedTo.name, updatedTo.type, updatedTo.balance, 'IDR',
      updatedTo.accountNumber || '', updatedTo.creditLimit || 0, updatedTo.billingDate || '', updatedTo.dueDate || '', updatedTo.cardNetwork || '', updatedTo.last4Digits || '', updatedTo.createdAt, updatedTo.updatedAt
    ]);
    syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'CREATE', tx.id, [
      tx.id, tx.date, tx.amount, tx.category, tx.notes || '', tx.accountId, tx.type, tx.toAccountId || '', tx.toInvestmentId || '', tx.createdAt, now, tx.idempotencyKey || ''
    ]);

    if (!appsScriptUrl && !spreadsheetId && isFirebase && user) {
      await firestoreService.saveInvestment(updatedInv);
      await firestoreService.saveAccount(updatedTo);
      await firestoreService.saveTransaction(tx);
    }
    return { realizedIdr: plan.realizedIdr };
  };

  const deleteInvestment = async (
    id: string,
    options?: { refundToBank?: boolean; refundAccountId?: string; refundAmountIdr?: number }
  ) => {
    assertOnline('Deleting an investment');
    const refundToBank = Boolean(options?.refundToBank);
    const normalizedRefundAccountId = options?.refundAccountId?.trim() || '';
    const now = new Date().toISOString();

    const targetInv = investments.find((inv) => inv.id === id);
    const linkedTxs = refundToBank
      ? transactions.filter((t) => t.type === 'bank_to_investment' && t.toInvestmentId === id)
      : [];

    const linkedTotalIdr = linkedTxs.reduce((sum, t) => sum + (t.amount || 0), 0);
    const fallbackAssetIdr = targetInv
      ? isForeignCurrency(targetInv.currency)
        ? Math.round(
            (targetInv.currentValue || targetInv.amountInvested || 0) * holdingIdrRate(targetInv, usdIdrRate)
          )
        : Math.round(targetInv.currentValue || targetInv.amountInvested || 0)
      : 0;
    const effectiveRefundAmount =
      options?.refundAmountIdr !== undefined && Number(options.refundAmountIdr) > 0
        ? Math.round(Number(options.refundAmountIdr))
        : linkedTotalIdr > 0
          ? linkedTotalIdr
          : fallbackAssetIdr;

    let updatedAccounts = [...accounts];
    const modifiedAccounts: Account[] = [];

    if (refundToBank && effectiveRefundAmount > 0) {
      if (normalizedRefundAccountId) {
        updatedAccounts = updatedAccounts.map((acc) => {
          if (acc.id !== normalizedRefundAccountId) return acc;
          const isLiability = acc.type === 'credit_card' || acc.type === 'paylater';
          const modAcc: Account = {
            ...acc,
            balance: isLiability
              ? acc.balance - effectiveRefundAmount
              : acc.balance + effectiveRefundAmount,
            updatedAt: now,
          };
          modifiedAccounts.push(modAcc);
          return modAcc;
        });
      } else if (linkedTxs.length > 0) {
        const refundByAccountId = new Map<string, number>();
        for (const tx of linkedTxs) {
          if (tx.accountId && tx.amount > 0) {
            refundByAccountId.set(tx.accountId, (refundByAccountId.get(tx.accountId) || 0) + tx.amount);
          }
        }

        updatedAccounts = updatedAccounts.map((acc) => {
          const refundAmount = refundByAccountId.get(acc.id);
          if (!refundAmount) return acc;
          const isLiability = acc.type === 'credit_card' || acc.type === 'paylater';
          const modAcc: Account = {
            ...acc,
            balance: isLiability ? acc.balance - refundAmount : acc.balance + refundAmount,
            updatedAt: now,
          };
          modifiedAccounts.push(modAcc);
          return modAcc;
        });
      }
    }

    const linkedTxIds = new Set(linkedTxs.map((t) => t.id));
    const nextInvestments = investments.filter((inv) => inv.id !== id);
    const nextTransactions = linkedTxIds.size > 0
      ? transactions.filter((t) => !linkedTxIds.has(t.id))
      : transactions;

    // Immediate optimistic update
    setInvestments(nextInvestments);
    if (modifiedAccounts.length > 0) {
      setAccounts(updatedAccounts);
    }
    if (linkedTxIds.size > 0) {
      setTransactions(nextTransactions);
    }
    const nextStats = computeStats(updatedAccounts, nextTransactions, nextInvestments, usdIdrRate);
    setStats(nextStats);

    offlineSyncManager.saveSnapshot({
      accounts: updatedAccounts,
      transactions: nextTransactions,
      investments: nextInvestments,
      stats: nextStats,
    });

    // Auto sync to Google Sheets / Apps Script
    syncToSheets(SHEET_TAB_NAMES.INVESTMENTS, 'DELETE', id);
    for (const tx of linkedTxs) {
      syncToSheets(SHEET_TAB_NAMES.EXPENSES, 'DELETE', tx.id);
    }
    for (const acc of modifiedAccounts) {
      syncToSheets(SHEET_TAB_NAMES.ACCOUNTS, 'UPDATE', acc.id, [
        acc.id, acc.name, acc.type, acc.balance, 'IDR',
        acc.accountNumber || '', acc.creditLimit || 0, acc.billingDate || '', acc.dueDate || '', acc.cardNetwork || '', acc.last4Digits || '', acc.createdAt, acc.updatedAt
      ]);
    }

    if (appsScriptUrl || spreadsheetId) {
      return;
    }

    if (!isOnline) {
      offlineSyncManager.queueItem({
        id,
        type: 'investment',
        action: 'delete',
        data: { id },
      });
      for (const tx of linkedTxs) {
        offlineSyncManager.queueItem({
          id: tx.id,
          type: 'transaction',
          action: 'delete',
          data: { id: tx.id },
        });
      }
      for (const acc of modifiedAccounts) {
        offlineSyncManager.queueItem({
          id: acc.id,
          type: 'account',
          action: 'update',
          data: acc,
        });
      }
      return;
    }

    if (isFirebase && user) {
      const promises: Promise<any>[] = [firestoreService.deleteInvestment(id)];
      for (const tx of linkedTxs) {
        promises.push(firestoreService.deleteTransaction(tx.id));
      }
      for (const acc of modifiedAccounts) {
        promises.push(firestoreService.saveAccount(acc));
      }
      await Promise.all(promises);
      return;
    }

    await api.deleteInvestment(id, {
      refundToBank,
      refundAccountId: normalizedRefundAccountId || undefined,
      refundAmountIdr: refundToBank && effectiveRefundAmount > 0 ? effectiveRefundAmount : undefined,
    });
    await refreshData();
  };

  // Holding Types Operations
  const addHoldingType = async (data: {
    id?: string;
    label: string;
    defaultCurrency: string;
    multiCurrency?: boolean;
    example?: string;
    badgeColor?: string;
  }) => {
    assertOnline('Adding a holding type');
    const res = await holdingTypeStore.addHoldingType(data);
    setHoldingTypes((prev) => [...prev.filter((h) => h.id !== res.holdingType.id), res.holdingType]);
    await syncHoldingTypesToAccount();
    await refreshData();
  };

  const updateHoldingType = async (id: string, data: Partial<HoldingType>) => {
    assertOnline('Updating a holding type');
    const res = await holdingTypeStore.updateHoldingType(id, data);
    setHoldingTypes((prev) => prev.map((h) => (h.id === id ? res.holdingType : h)));
    await syncHoldingTypesToAccount();
    await refreshData();
  };

  const deleteHoldingType = async (id: string) => {
    assertOnline('Deleting a holding type');
    await holdingTypeStore.deleteHoldingType(id);
    setHoldingTypes((prev) => prev.filter((h) => h.id !== id));
    await syncHoldingTypesToAccount();
    await refreshData();
  };

  // ---------------- CUSTOM TRANSACTION CATEGORIES OPERATIONS ----------------
  const addCustomCategory = async (name: string, type: 'expense' | 'income', pickedColor?: string) => {
    assertOnline('Adding a category');
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('Please enter a category name');
    }

    // Compared with the categories of the same kind, so near-duplicates are never created.
    const similar = findSimilarCategory(trimmed, { expense: expenseCategories, income: incomeCategories }, type);
    if (similar) {
      throw new Error(similarCategoryMessage(trimmed, similar));
    }

    // No color chosen: take the one most unlike the colors other categories already use.
    const color =
      pickedColor ||
      pickDistinctColor(
        [...expenseCategories, ...incomeCategories]
          .map((n) => customCategories.find((c) => c.name === n)?.color || CATEGORY_COLORS[n])
          .filter(Boolean) as string[]
      );

    const newCat: CustomTransactionCategory = {
      id: 'cat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: trimmed,
      type,
      color,
      createdAt: new Date().toISOString(),
    };

    CATEGORY_COLORS[trimmed] = color;

    await persistCustomCategories([...customCategories, newCat]);
  };

  /** Saves the list on this device and on the account (Firestore even in Google Sheet mode). */
  const persistCustomCategories = async (nextCustom: CustomTransactionCategory[]) => {
    setCustomCategories(nextCustom);
    try {
      localStorage.setItem(customCategoriesKey, JSON.stringify(nextCustom));
    } catch {}
    if (settings) setSettings({ ...settings, customCategories: nextCustom });
    if (isFirebase && user) {
      await firestoreService
        .saveUserCustomCategories(user.id, nextCustom)
        .catch((err) => console.warn('Saving categories to the account failed:', err));
    } else {
      await api.updateSettings({ customCategories: nextCustom } as any).catch(() => {});
    }
  };

  const deleteCustomCategory = async (id: string) => {
    assertOnline('Deleting a category');
    await persistCustomCategories(customCategories.filter((c) => c.id !== id));
  };

  // ---------------- BUDGETING OPERATIONS ----------------
  const saveBudget = useCallback(
    async (category: string, monthlyLimit: number, month?: string, id?: string) => {
      assertOnline('Saving a budget');
      const cleanCategory = category.trim();
      const normalizedMonth = parseSheetMonth(month);
      const slug =
        cleanCategory
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || 'cat';

      // Check if an existing budget matches by explicit ID or by (category, month)
      const existing = budgetsRef.current.find((b) => {
        if (id && b.id === id) return true;
        const bMonth = parseSheetMonth(b.month, b.id);
        return (
          b.category.trim().toLowerCase() === cleanCategory.toLowerCase() &&
          (bMonth || '') === (normalizedMonth || '')
        );
      });

      const budgetId = id || existing?.id || `bgt_${slug}_${normalizedMonth || 'recurring'}`;
      const now = new Date().toISOString();
      const budgetItem: CategoryBudget = {
        id: budgetId,
        userId: user?.id || 'usr_local',
        category: cleanCategory,
        monthlyLimit: Number(monthlyLimit) || 0,
        month: normalizedMonth,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      const prevList = budgetsRef.current;
      const idx = prevList.findIndex((b) => b.id === budgetId);
      const nextList = idx >= 0 ? [...prevList] : [...prevList, budgetItem];
      if (idx >= 0) nextList[idx] = budgetItem;
      budgetsRef.current = nextList;
      setBudgets(nextList);
      offlineSyncManager.saveSnapshot({ budgets: nextList });

      // Auto sync to Google Sheets / Apps Script
      if (appsScriptUrl && !appsScriptService.isBudgetsTabSupported(appsScriptUrl)) {
        appsScriptService.syncBudgetsToSheet(appsScriptUrl, nextList).catch((err) =>
          console.warn('Apps Script budget sync fallback warning:', err)
        );
      } else {
        syncToSheets(SHEET_TAB_NAMES.BUDGETS, 'CREATE', budgetItem.id, [
          budgetItem.id,
          budgetItem.category,
          budgetItem.monthlyLimit,
          budgetItem.month || '',
          budgetItem.createdAt,
          budgetItem.updatedAt,
        ]);
      }

      // Always keep localDb & Firestore in sync so budgets are never lost across reloads
      try {
        localDb.saveBudget({
          id: budgetItem.id,
          category: budgetItem.category,
          monthlyLimit: budgetItem.monthlyLimit,
          month: budgetItem.month,
        });
      } catch {
        // ignore
      }

      if (!isOnline) {
        offlineSyncManager.queueItem({
          id: budgetId,
          type: 'budget',
          action: 'create',
          data: budgetItem,
        });
        return;
      }

      try {
        await api.saveBudget({
          id: budgetItem.id,
          category: budgetItem.category,
          monthlyLimit: budgetItem.monthlyLimit,
          month: budgetItem.month,
        });
        if (isFirebase && user) {
          await firestoreService.saveBudget(budgetItem);
        }
      } catch {
        if (!appsScriptUrl && !spreadsheetId) {
          offlineSyncManager.queueItem({
            id: budgetId,
            type: 'budget',
            action: 'create',
            data: budgetItem,
          });
        }
      }
    },
    [user, isOnline, isFirebase, appsScriptUrl, spreadsheetId, syncToSheets]
  );

  const deleteBudget = useCallback(
    async (id: string) => {
      assertOnline('Deleting a budget');
      const nextList = budgetsRef.current.filter((b) => b.id !== id);
      budgetsRef.current = nextList;
      setBudgets(nextList);
      offlineSyncManager.saveSnapshot({ budgets: nextList });

      // Auto sync to Google Sheets / Apps Script
      syncToSheets(SHEET_TAB_NAMES.BUDGETS, 'DELETE', id);

      try {
        localDb.deleteBudget(id);
      } catch {
        // ignore
      }

      if (!isOnline) {
        offlineSyncManager.queueItem({
          id,
          type: 'budget',
          action: 'delete',
          data: { id },
        });
        return;
      }

      try {
        await api.deleteBudget(id);
        if (isFirebase && user) {
          await firestoreService.deleteBudget(id);
        }
      } catch {
        if (!appsScriptUrl && !spreadsheetId) {
          offlineSyncManager.queueItem({
            id,
            type: 'budget',
            action: 'delete',
            data: { id },
          });
        }
      }
    },
    [user, isOnline, isFirebase, appsScriptUrl, spreadsheetId, syncToSheets]
  );

  const getBudgetProgressForMonth = useCallback(
    (targetMonthStr?: string) => {
      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const month = parseSheetMonth(targetMonthStr) || defaultMonth;

      // Compute previous month string YYYY-MM
      const [yNum, mNum] = month.split('-').map(Number);
      const prevDate = new Date(yNum || now.getFullYear(), (mNum || 1) - 2, 1);
      const prevMonthStr = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

      const roundSmartLimit = (rawAmount: number): number => {
        if (rawAmount <= 0) return 500000;
        return Math.max(100000, Math.ceil(rawAmount / 50000) * 50000);
      };

      // Group actual expenses for target month and previous month by normalized category key
      const spentByCatKey: Record<string, { displayCategory: string; total: number; count: number }> = {};
      const prevSpentByCatKey: Record<string, { displayCategory: string; total: number; count: number }> = {};
      let totalPrevMonthSpent = 0;

      transactions.forEach((tx) => {
        if (!tx.date) return;
        // Exclude transfers, credit card/PayLater payments, PayLater/CC account entries, and settlement fees
        if (isExcludedSystemExpenseTransaction(tx, accounts)) return;

        // Only include master expense categories (default + custom master expense categories)
        const canonicalMasterCat = findCanonicalMasterCategory(tx.category, expenseCategories);
        if (!canonicalMasterCat) return;

        const catKey = canonicalMasterCat.toLowerCase();
        const cleanDate = tx.date.trim();
        if (cleanDate.startsWith(month)) {
          if (!spentByCatKey[catKey]) {
            spentByCatKey[catKey] = { displayCategory: canonicalMasterCat, total: 0, count: 0 };
          }
          spentByCatKey[catKey].total += tx.amount;
          spentByCatKey[catKey].count += 1;
        } else if (cleanDate.startsWith(prevMonthStr)) {
          if (!prevSpentByCatKey[catKey]) {
            prevSpentByCatKey[catKey] = { displayCategory: canonicalMasterCat, total: 0, count: 0 };
          }
          prevSpentByCatKey[catKey].total += tx.amount;
          prevSpentByCatKey[catKey].count += 1;
          totalPrevMonthSpent += tx.amount;
        }
      });

      // Filter budgets that apply to this month (master expense categories only)
      const activeBudgets: CategoryBudget[] = [];
      const categorySeen = new Set<string>();
      const budgetByCatLower: Record<string, CategoryBudget> = {};

      // Month-specific budgets first
      budgets
        .filter((b) => parseSheetMonth(b.month, b.id) === month && isMasterCategory(b.category, expenseCategories))
        .forEach((b) => {
          const key = b.category.trim().toLowerCase();
          if (!categorySeen.has(key)) {
            activeBudgets.push(b);
            categorySeen.add(key);
            budgetByCatLower[key] = b;
          }
        });

      // Generic recurring budgets if not overridden for this month
      budgets
        .filter((b) => !parseSheetMonth(b.month, b.id) && isMasterCategory(b.category, expenseCategories))
        .forEach((b) => {
          const key = b.category.trim().toLowerCase();
          if (!categorySeen.has(key)) {
            activeBudgets.push(b);
            categorySeen.add(key);
            budgetByCatLower[key] = b;
          }
        });

      let totalBudgeted = 0;
      let totalSpent = 0;
      let overBudgetCount = 0;

      const items: BudgetProgress[] = activeBudgets.map((b) => {
        const key = b.category.trim().toLowerCase();
        const catData = spentByCatKey[key] || { displayCategory: b.category, total: 0, count: 0 };
        const prevData = prevSpentByCatKey[key] || { displayCategory: b.category, total: 0, count: 0 };
        const spent = catData.total;
        const prevSpent = prevData.total;
        const limit = b.monthlyLimit;
        const remaining = limit - spent;
        const percentUsed = limit > 0 ? (spent / limit) * 100 : 0;
        const status: 'safe' | 'warning' | 'danger' =
          spent > limit ? 'danger' : percentUsed >= 75 ? 'warning' : 'safe';

        if (status === 'danger') {
          overBudgetCount++;
        }

        totalBudgeted += limit;
        totalSpent += spent;

        const momDeltaAmount = spent - prevSpent;
        const momDeltaPercent = prevSpent > 0 ? ((spent - prevSpent) / prevSpent) * 100 : null;
        const suggestedSmartLimit = roundSmartLimit(prevSpent > 0 ? prevSpent : spent * 1.15);

        return {
          category: b.category,
          budgetId: b.id,
          monthlyLimit: limit,
          actualSpent: spent,
          remaining,
          percentUsed,
          status,
          transactionCount: catData.count,
          prevMonthSpent: prevSpent,
          prevMonthTransactionCount: prevData.count,
          momDeltaAmount,
          momDeltaPercent,
          suggestedSmartLimit,
        };
      });

      // Any categories with expenses in current month that do not have a budget limit configured
      const unbudgetedItems: Array<{
        category: string;
        actualSpent: number;
        transactionCount: number;
        prevMonthSpent: number;
        suggestedSmartLimit: number;
      }> = [];

      Object.entries(spentByCatKey).forEach(([catKey, data]) => {
        if (!categorySeen.has(catKey)) {
          const prevData = prevSpentByCatKey[catKey] || { displayCategory: data.displayCategory, total: 0, count: 0 };
          const suggestedSmartLimit = roundSmartLimit(
            prevData.total > 0 ? prevData.total : data.total * 1.15
          );
          unbudgetedItems.push({
            category: data.displayCategory,
            actualSpent: data.total,
            transactionCount: data.count,
            prevMonthSpent: prevData.total,
            suggestedSmartLimit,
          });
          totalSpent += data.total;
        }
      });

      // Build list of all categories from last month's expenses for Smart Monthly Budget comparison
      const allComparisonKeys = new Set<string>([
        ...Object.keys(prevSpentByCatKey),
        ...Object.keys(spentByCatKey),
      ]);
      const prevMonthCategories = Array.from(allComparisonKeys)
        .map((catKey) => {
          const prev = prevSpentByCatKey[catKey] || { displayCategory: '', total: 0, count: 0 };
          const curr = spentByCatKey[catKey] || { displayCategory: '', total: 0, count: 0 };
          const existingBudget = budgetByCatLower[catKey];
          const displayCategory =
            existingBudget?.category || prev.displayCategory || curr.displayCategory || catKey;
          const baseForSmart = prev.total > 0 ? prev.total : curr.total;
          return {
            category: displayCategory,
            prevMonthSpent: prev.total,
            prevMonthCount: prev.count,
            currentSpent: curr.total,
            currentLimit: existingBudget?.monthlyLimit || 0,
            budgetId: existingBudget?.id,
            suggestedSmartLimit: roundSmartLimit(baseForSmart),
          };
        })
        .filter((c) => c.prevMonthSpent > 0 || c.currentSpent > 0)
        .sort((a, b) => b.prevMonthSpent - a.prevMonthSpent || b.currentSpent - a.currentSpent);

      // Sort items: danger first, then warning, then highest percentage
      items.sort((a, b) => {
        const order = { danger: 0, warning: 1, safe: 2 };
        if (order[a.status] !== order[b.status]) {
          return order[a.status] - order[b.status];
        }
        return b.percentUsed - a.percentUsed;
      });

      const totalRemaining = Math.max(0, totalBudgeted - totalSpent);
      const overallPercent = totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0;
      const isOverBudget = totalBudgeted > 0 && totalSpent > totalBudgeted;
      const totalMomDeltaAmount = totalSpent - totalPrevMonthSpent;
      const totalMomDeltaPercent =
        totalPrevMonthSpent > 0
          ? ((totalSpent - totalPrevMonthSpent) / totalPrevMonthSpent) * 100
          : null;

      return {
        items,
        unbudgetedItems,
        prevMonthCategories,
        prevMonthStr,
        totalBudgeted,
        totalSpent,
        totalPrevMonthSpent,
        totalMomDeltaAmount,
        totalMomDeltaPercent,
        totalRemaining,
        overallPercent,
        isOverBudget,
        overBudgetCount,
      };
    },
    [budgets, transactions, accounts, expenseCategories]
  );

  const saveBudgetsToSheet = useCallback(async (): Promise<{ savedCount: number }> => {
    setIsBudgetSyncing(true);
    try {
      const currentBudgets = budgetsRef.current;
      offlineSyncManager.saveSnapshot({ budgets: currentBudgets });

      // Persist all current budgets to localDb & API/Firestore
      for (const b of currentBudgets) {
        try {
          localDb.saveBudget({
            id: b.id,
            category: b.category,
            monthlyLimit: b.monthlyLimit,
            month: b.month,
          });
        } catch {}

        if (isOnline) {
          api
            .saveBudget({
              id: b.id,
              category: b.category,
              monthlyLimit: b.monthlyLimit,
              month: b.month,
            })
            .catch(() => {});
          if (isFirebase && user) {
            firestoreService.saveBudget(b).catch(() => {});
          }
        }
      }

      if (appsScriptUrl) {
        await appsScriptService.syncBudgetsToSheet(appsScriptUrl, currentBudgets);
        const nowStr = new Date().toISOString();
        localStorage.setItem('wealthtrack_sheets_last_sync', nowStr);
      } else if (spreadsheetId) {
        let token = getCachedAccessToken();
        if (!token) {
          const authRes = await requestGoogleSheetsAccess();
          token = authRes.accessToken;
        }
        if (token) {
          await googleSheetsService.replaceBudgetsSheet(spreadsheetId, token, currentBudgets);
          const nowStr = new Date().toISOString();
          localStorage.setItem('wealthtrack_sheets_last_sync', nowStr);
        }
      }

      return { savedCount: currentBudgets.length };
    } finally {
      setIsBudgetSyncing(false);
    }
  }, [appsScriptUrl, spreadsheetId, isOnline, isFirebase, user]);

  const loadBudgetsFromSheet = useCallback(async (): Promise<CategoryBudget[]> => {
    if (!appsScriptUrl && !spreadsheetId) {
      return budgetsRef.current;
    }

    setIsBudgetSyncing(true);
    try {
      if (appsScriptUrl) {
        const fresh = await appsScriptService.readAllData(appsScriptUrl);
        if (fresh.budgets.length > 0) {
          budgetsRef.current = fresh.budgets;
          setBudgets(fresh.budgets);
          offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
          fresh.budgets.forEach((b) => {
            try {
              localDb.saveBudget({
                id: b.id,
                category: b.category,
                monthlyLimit: b.monthlyLimit,
                month: b.month,
              });
            } catch {}
          });
          return fresh.budgets;
        } else if (budgetsRef.current.length > 0) {
          await appsScriptService.syncBudgetsToSheet(appsScriptUrl, budgetsRef.current);
          return budgetsRef.current;
        }
      } else if (spreadsheetId) {
        const token = getCachedAccessToken();
        if (token) {
          const fresh = await googleSheetsService.readAllSheetData(spreadsheetId, token);
          if (fresh.budgets.length > 0) {
            budgetsRef.current = fresh.budgets;
            setBudgets(fresh.budgets);
            offlineSyncManager.saveSnapshot({ budgets: fresh.budgets });
            fresh.budgets.forEach((b) => {
              try {
                localDb.saveBudget({
                  id: b.id,
                  category: b.category,
                  monthlyLimit: b.monthlyLimit,
                  month: b.month,
                });
              } catch {}
            });
            return fresh.budgets;
          } else if (budgetsRef.current.length > 0) {
            await googleSheetsService.replaceBudgetsSheet(spreadsheetId, token, budgetsRef.current);
            return budgetsRef.current;
          }
        }
      }
      return budgetsRef.current;
    } catch (err) {
      console.warn('loadBudgetsFromSheet warning:', err);
      return budgetsRef.current;
    } finally {
      setIsBudgetSyncing(false);
    }
  }, [appsScriptUrl, spreadsheetId]);

  const applySmartBudgetsFromLastMonth = useCallback(
    async (
      targetMonthStr: string,
      multiplier: number = 1.0
    ): Promise<{ updatedCount: number; totalNewLimit: number }> => {
      const normalizedTargetMonth = parseSheetMonth(targetMonthStr);
      const progress = getBudgetProgressForMonth(normalizedTargetMonth);
      const candidates = progress.prevMonthCategories;
      if (candidates.length === 0) {
        return { updatedCount: 0, totalNewLimit: 0 };
      }

      let updatedCount = 0;
      let totalNewLimit = 0;
      const now = new Date().toISOString();
      const nextBudgets = [...budgetsRef.current];

      for (const item of candidates) {
        const baseAmount = item.prevMonthSpent > 0 ? item.prevMonthSpent : item.currentSpent;
        if (baseAmount <= 0) continue;

        const smartLimit = Math.max(100000, Math.round((baseAmount * multiplier) / 50000) * 50000);
        const cleanCategory = item.category.trim();
        const slug =
          cleanCategory
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '') || 'cat';

        const existingIdx = nextBudgets.findIndex(
          (b) =>
            b.category.trim().toLowerCase() === cleanCategory.toLowerCase() &&
            (parseSheetMonth(b.month, b.id) || '') === (normalizedTargetMonth || '')
        );

        const budgetId =
          existingIdx >= 0
            ? nextBudgets[existingIdx].id
            : `bgt_${slug}_${normalizedTargetMonth || 'recurring'}`;

        const budgetItem: CategoryBudget = {
          id: budgetId,
          userId: user?.id || 'usr_local',
          category: cleanCategory,
          monthlyLimit: smartLimit,
          month: normalizedTargetMonth,
          createdAt: existingIdx >= 0 ? nextBudgets[existingIdx].createdAt || now : now,
          updatedAt: now,
        };

        if (existingIdx >= 0) {
          nextBudgets[existingIdx] = budgetItem;
        } else {
          nextBudgets.push(budgetItem);
        }

        updatedCount += 1;
        totalNewLimit += smartLimit;
      }

      if (updatedCount > 0) {
        budgetsRef.current = nextBudgets;
        setBudgets(nextBudgets);
        await saveBudgetsToSheet();
      }

      return { updatedCount, totalNewLimit };
    },
    [getBudgetProgressForMonth, saveBudgetsToSheet, user?.id]
  );

  // Fetch latest rate from Google Finance / market feeds
  const fetchLatestRate = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsRateFetching(true);
    }
    try {
      // Other currencies first, so the stats recomputed below already use their fresh rates
      const [, res] = await Promise.all([
        exchangeRateService.fetchOtherCurrencyRates().catch(() => false),
        exchangeRateService.fetchUsdIdrRate(),
      ]);
      const newRate = res.rate;
      const src = res.source;
      const ts = res.timestamp;

      usdIdrRateRef.current = newRate;
      rateLastUpdatedRef.current = ts;
      rateSourceRef.current = src;
      setUsdIdrRate(newRate);
      setRateSource(src);
      setRateLastUpdated(ts);
      // Persist immediately so the next app start uses this rate even before the cloud responds.
      offlineSyncManager.saveSnapshot({ usdIdrRate: newRate, rateSource: src, rateLastUpdated: ts });
      setSettings((prev) => (prev ? { ...prev, usdIdrRate: newRate, rateSource: src, rateLastUpdated: ts } : prev));

      // Recompute stats with new rate
      setStats((prevStats) => {
        if (!prevStats && accounts.length === 0 && investments.length === 0) return prevStats;
        return computeStats(accounts, transactions, investments, newRate);
      });

      if (isFirebase && user) {
        await firestoreService.saveSettings({
          userId: user.id,
          usdIdrRate: newRate,
          rateSource: src,
          rateLastUpdated: ts,
          autoUpdateRate: isRateAutoUpdate,
        });
      } else {
        await api.updateSettings({
          usdIdrRate: newRate,
          rateSource: src,
          rateLastUpdated: ts,
          autoUpdateRate: isRateAutoUpdate,
        });
      }

      return { success: true, rate: newRate };
    } catch (err: any) {
      console.warn('Failed to fetch latest exchange rate:', err);
      return { success: false, error: err?.message || 'Failed to fetch rate' };
    } finally {
      setIsRateFetching(false);
    }
  }, [accounts, transactions, investments, isFirebase, user, isRateAutoUpdate]);

  // Auto update every 12 hours from Google Finance / market feeds
  useEffect(() => {
    if (!isRateAutoUpdate) return;
    const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000; // 12 hours

    // Check on mount if never fetched or older than 12 hours
    const checkOnMount = () => {
      const last = rateLastUpdated ? new Date(rateLastUpdated).getTime() : 0;
      const now = Date.now();
      if (now - last >= TWELVE_HOURS_MS) {
        fetchLatestRate({ silent: true });
      }
    };
    checkOnMount();

    // Set recurring 12-hour timer (43,200,000 ms)
    const intervalId = setInterval(() => {
      fetchLatestRate({ silent: true });
    }, TWELVE_HOURS_MS);

    // Refresh when tab gains focus if stale (> 12 hours)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const last = rateLastUpdated ? new Date(rateLastUpdated).getTime() : 0;
        if (Date.now() - last >= TWELVE_HOURS_MS) {
          fetchLatestRate({ silent: true });
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRateAutoUpdate, rateLastUpdated, fetchLatestRate]);

  const setIsRateAutoUpdate = async (enabled: boolean) => {
    setIsRateAutoUpdateState(enabled);
    exchangeRateService.setAutoUpdateEnabled(enabled);

    if (isFirebase && user) {
      await firestoreService.saveSettings({ userId: user.id, autoUpdateRate: enabled });
    } else {
      await api.updateSettings({ autoUpdateRate: enabled });
    }

    if (enabled) {
      fetchLatestRate();
    }
  };

  const updateRate = async (newRate: number, source: string = 'Manual Custom') => {
    const ts = new Date().toISOString();
    usdIdrRateRef.current = newRate;
    rateLastUpdatedRef.current = ts;
    rateSourceRef.current = source;
    setUsdIdrRate(newRate);
    setRateSource(source);
    setRateLastUpdated(ts);
    exchangeRateService.saveLastRateInfo({ source, timestamp: ts, rate: newRate });
    offlineSyncManager.saveSnapshot({ usdIdrRate: newRate, rateSource: source, rateLastUpdated: ts });
    setSettings((prev) => (prev ? { ...prev, usdIdrRate: newRate, rateSource: source, rateLastUpdated: ts } : prev));

    setStats((prevStats) => {
      if (!prevStats && accounts.length === 0 && investments.length === 0) return prevStats;
      return computeStats(accounts, transactions, investments, newRate);
    });

    if (isFirebase && user) {
      await firestoreService.saveSettings({
        userId: user.id,
        usdIdrRate: newRate,
        rateSource: source,
        rateLastUpdated: ts,
      });
      return;
    }

    await api.updateSettings({
      usdIdrRate: newRate,
      rateSource: source,
      rateLastUpdated: ts,
    });
    await refreshData();
  };

  // ---------------- AUTOMATIC OFFLINE TO FIREBASE SYNCHRONIZATION ----------------
  const triggerManualSync = useCallback(async () => {
    if (!user || isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await offlineSyncManager.syncPendingToFirebase();
      setPendingSyncCount(offlineSyncManager.getPendingQueue().length);
      if (res.syncedCount > 0) {
        showNotification({
          title: 'Sync Complete',
          message: `${res.syncedCount} offline change${res.syncedCount === 1 ? '' : 's'} synced to Firebase.`,
          type: 'success',
          durationMs: 4000,
        });
      }
      if (isFirebase) {
        fetchLatestRate({ silent: true }).catch(() => {});
      }
    } catch (err) {
      console.warn('Manual sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [user, isSyncing, isFirebase, fetchLatestRate, showNotification]);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await syncFirestoreOnline();

      // Automatically sync offline queued mutations to Firebase once the device is online
      if (user && isFirebase) {
        setIsSyncing(true);
        try {
          const res = await offlineSyncManager.syncPendingToFirebase();
          setPendingSyncCount(offlineSyncManager.getPendingQueue().length);
          if (res.syncedCount > 0) {
            showNotification({
              title: 'Back Online',
              message: `${res.syncedCount} offline change${res.syncedCount === 1 ? '' : 's'} synced to Firebase automatically.`,
              type: 'info',
              durationMs: 4000,
            });
          }
          fetchLatestRate({ silent: true }).catch(() => {});
        } catch (err) {
          console.warn('Automatic online sync error:', err);
        } finally {
          setIsSyncing(false);
        }
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handlePendingChange = (e: any) => {
      if (e?.detail?.count !== undefined) {
        setPendingSyncCount(e.detail.count);
      } else {
        setPendingSyncCount(offlineSyncManager.getPendingQueue().length);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('wealthtrack:pending_sync_change', handlePendingChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('wealthtrack:pending_sync_change', handlePendingChange);
    };
  }, [user, isFirebase, fetchLatestRate, showNotification]);

  return (
    <FinanceContext.Provider
      value={{
        accounts,
        transactions,
        investments,
        stats,
        netWorthHistory,
        settings,
        usdIdrRate,
        rateSource,
        rateLastUpdated,
        isRateAutoUpdate,
        setIsRateAutoUpdate,
        isRateFetching,
        fetchLatestRate,
        isLoading,
        isPrivacyMode,
        togglePrivacyMode,
        theme,
        toggleTheme,
        setTheme,
        isOnline,
        isSyncing,
        pendingSyncCount,
        triggerManualSync,

        // Google Apps Script Storage & Sync
        appsScriptUrl,
        setAppsScriptUrl,
        disconnectAppsScript,
        isAppsScriptConnected,
        isAppsScriptSyncing,
        syncAppsScriptNow,
        pushAllDataToGoogleSheet,

        // Google Sheets Storage & Sync
        spreadsheetId,
        setSpreadsheetId,
        isSheetsConnected,
        pendingSheetsQueueCount,
        isSheetsSyncing,
        connectGoogleSheets,
        disconnectGoogleSheets,
        syncGoogleSheetsNow,
        isGoogleSheetSetupOpen,
        setIsGoogleSheetSetupOpen,
        activeTab,
        setActiveTab,
        tabHistory,
        goBack,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        isMobileQuickMenuOpen,
        setIsMobileQuickMenuOpen,
        isQuickChatOpen,
        setIsQuickChatOpen,
        announcement,
        refreshAnnouncement,
        refreshData,
        addAccount,
        updateAccount,
        deleteAccount,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        transferFunds,
        addInvestment,
        updateInvestment,
        sellInvestment,
        deleteInvestment,
        updateRate,
        payCreditCardBill,

        // Holding Types (Master Data)
        holdingTypes: visibleHoldingTypes,
        addHoldingType,
        updateHoldingType,
        deleteHoldingType,

        // Transaction Categories (Default + Custom)
        customCategories,
        expenseCategories,
        incomeCategories,
        addCustomCategory,
        deleteCustomCategory,
        isCategoryModalOpen,
        setIsCategoryModalOpen,

        // Modal states
        isHoldingTypesModalOpen,
        setIsHoldingTypesModalOpen,
        isAddExpenseOpen,
        setIsAddExpenseOpen,
        transactionInitialType,
        setTransactionInitialType,
        transactionInitialScanOpen,
        setTransactionInitialScanOpen,
        isTransferOpen,
        setIsTransferOpen,
        transferInitialMode,
        setTransferInitialMode,
        isAddAccountOpen,
        setIsAddAccountOpen,
        isAddInvestmentOpen,
        setIsAddInvestmentOpen,
        editingAccount,
        setEditingAccount,
        editingInvestment,
        setEditingInvestment,
        editingTransaction,
        setEditingTransaction,
        isFirebaseSetupOpen,
        setIsFirebaseSetupOpen,
        isMobileAppModalOpen,
        setIsMobileAppModalOpen,
        isPayBillOpen,
        setIsPayBillOpen,
        payBillCard,
        setPayBillCard,

        // Budgeting
        budgets,
        saveBudget,
        deleteBudget,
        saveBudgetsToSheet,
        loadBudgetsFromSheet,
        isBudgetSyncing,
        applySmartBudgetsFromLastMonth,
        isBudgetModalOpen,
        setIsBudgetModalOpen,
        editingBudget,
        setEditingBudget,
        getBudgetProgressForMonth,

        // Popup Notification
        notification,
        showNotification,
        closeNotification,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) {
    throw new Error('useFinance must be used within a FinanceProvider');
  }
  return context;
}
