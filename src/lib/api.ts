import {
  User,
  Account,
  Transaction,
  Investment,
  UserSettings,
  DashboardStats,
  AdminOverviewStats,
  AdminUserListItem,
  SystemSettings,
  SystemAnnouncement,
  HoldingType,
  InvestmentCategory,
  CategoryBudget,
  ScannedReceiptResult,
} from '../types';
import { localDb } from './localDb';
import { firebaseAuth } from './firebase';
import { saveAdminEmails } from './admin';
import { scanReceiptLocally } from './localReceiptOcr';
import { getGeminiApiKey, scanReceiptWithGeminiKey } from './geminiDirect';
import { appsScriptService, getStoredAppsScriptUrl } from './appsScriptService';
import { cleanCategories, normalizeReceiptResult, ReceiptScanRejected } from './receiptPrompt';

const TOKEN_KEY = 'wealthtrack_auth_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function removeAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// Track if server backend is reachable
let isServerAvailable: boolean | null = null;

async function checkServer(): Promise<boolean> {
  if (isServerAvailable !== null) return isServerAvailable;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      isServerAvailable = true;
      return true;
    }

    isServerAvailable = false;
    return false;
  } catch {
    isServerAvailable = false;
    return false;
  }
}

const CONFIGURED_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

function resolveApiUrl(endpoint: string): string {
  if (/^https?:\/\//i.test(endpoint)) return endpoint;
  return CONFIGURED_API_BASE ? `${CONFIGURED_API_BASE}${endpoint}` : endpoint;
}

function isCapacitorOrStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, origin } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if (hostname.endsWith('.github.io')) return true;
  // Capacitor Android WebView runs on https://localhost without an Express API server
  if (origin === 'https://localhost' || (hostname === 'localhost' && !window.location.port)) {
    return true;
  }
  return false;
}

class NonJsonApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NonJsonApiError';
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const fbUser = firebaseAuth?.currentUser;
  const fbEmail = fbUser?.email || '';
  const fbUid = fbUser?.uid || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(fbEmail ? { 'X-Admin-Email': fbEmail, 'X-User-Email': fbEmail } : {}),
    ...(fbUid ? { 'X-Firebase-Uid': fbUid } : {}),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(resolveApiUrl(endpoint), {
    ...options,
    headers,
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    const rawBody = await response.text().catch(() => '');

    if (response.status === 413) {
      throw new Error('Receipt image is too large for the server. Please crop or use a smaller photo.');
    }

    const looksLikeAppShell =
      rawBody.includes('WealthTrack') ||
      (rawBody.includes('<div id="root"') && rawBody.includes('<!doctype html'));

    if (looksLikeAppShell || isCapacitorOrStaticHost()) {
      throw new NonJsonApiError(
        'Static/APK host detected — live Express API server not present on this origin.'
      );
    }

    if (response.redirected || rawBody.includes('accounts.google.com') || response.status === 401 || response.status === 403) {
      throw new NonJsonApiError('Proxy auth redirect or expired session.');
    }

    throw new NonJsonApiError(`Non-JSON response from server (HTTP ${response.status}).`);
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || `HTTP error ${response.status}`);
  }

  return data as T;
}

export const api = {
  // Auth
  async register(email: string, password: string, name?: string): Promise<{ token: string; user: User }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, name }),
        });
        setAuthToken(res.token);
        return res;
      } catch (err: any) {
        if (err.message === 'Non-JSON response from server') {
          isServerAvailable = false;
        } else {
          throw err;
        }
      }
    }

    // Static / Offline fallback for GitHub Pages
    const localRes = localDb.register(email, password, name);
    setAuthToken(localRes.token);
    return localRes;
  },

  async login(email: string, password: string): Promise<{ token: string; user: User }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        return res;
      } catch (err: any) {
        if (err.message === 'Non-JSON response from server') {
          isServerAvailable = false;
        } else {
          throw err;
        }
      }
    }

    // Static / Offline fallback for GitHub Pages
    const localRes = localDb.login(email, password);
    setAuthToken(localRes.token);
    return localRes;
  },

  async forgotPassword(email: string): Promise<{ success: boolean; message: string }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean; message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
      } catch (err: any) {
        if (err.message === 'Non-JSON response from server') {
          isServerAvailable = false;
        } else {
          throw err;
        }
      }
    }
    return { success: true, message: 'Password reset instructions sent.' };
  },
  async getCurrentUser(): Promise<{ user: User }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ user: User }>('/api/auth/me');
      } catch (err: any) {
        if (err.message === 'Non-JSON response from server') {
          isServerAvailable = false;
        } else {
          throw err;
        }
      }
    }

    return localDb.getCurrentUser();
  },

  // Accounts
  async getAccounts(): Promise<{ accounts: Account[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ accounts: Account[] }>('/api/accounts');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getAccounts();
  },

  async createAccount(data: {
    name: string;
    type: 'bank' | 'cash' | 'credit_card' | 'paylater';
    balance: number;
    accountNumber?: string;
    color?: string;
    creditLimit?: number;
    billingDate?: number;
    dueDate?: number;
    cardNetwork?: string;
    last4Digits?: string;
  }): Promise<{ account: Account }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ account: Account }>('/api/accounts', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.createAccount(data);
  },

  async updateAccount(id: string, data: Partial<Account>): Promise<{ account: Account }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ account: Account }>(`/api/accounts/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.updateAccount(id, data);
  },

  async deleteAccount(id: string): Promise<{ success: boolean }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean }>(`/api/accounts/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.deleteAccount(id);
  },

  // Transactions
  async getTransactions(params?: { type?: string; accountId?: string; limit?: number }): Promise<{ transactions: Transaction[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const query = new URLSearchParams();
        if (params?.type) query.append('type', params.type);
        if (params?.accountId) query.append('accountId', params.accountId);
        if (params?.limit) query.append('limit', String(params.limit));

        const qs = query.toString() ? `?${query.toString()}` : '';
        return await request<{ transactions: Transaction[] }>(`/api/transactions${qs}`);
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getTransactions(params);
  },

  async createTransaction(data: {
    type: 'expense' | 'income';
    amount: number;
    accountId: string;
    category: string;
    date: string;
    notes?: string;
    idempotencyKey?: string;
  }): Promise<{ transaction: Transaction; updatedAccount: Account }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ transaction: Transaction; updatedAccount: Account }>('/api/transactions', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.createTransaction(data);
  },

  async updateTransaction(id: string, data: Partial<Transaction>): Promise<{ transaction: Transaction }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ transaction: Transaction }>(`/api/transactions/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.updateTransaction(id, data);
  },

  async deleteTransaction(id: string): Promise<{ success: boolean }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean }>(`/api/transactions/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.deleteTransaction(id);
  },

  // Transfers
  async executeTransfer(data: {
    type: 'account_to_account' | 'bank_to_investment';
    fromAccountId: string;
    toAccountId?: string;
    toInvestmentId?: string;
    amountIdr: number;
    amountUsd?: number;
    exchangeRate?: number;
    date?: string;
    notes?: string;
  }): Promise<{ success: boolean; transaction: Transaction }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean; transaction: Transaction }>('/api/transfers', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.executeTransfer(data);
  },

  async payCreditCardBill(data: {
    creditCardAccountId: string;
    sourceAccountId: string;
    amountIdr: number;
    date?: string;
    notes?: string;
  }): Promise<{ success: boolean; transaction: Transaction }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean; transaction: Transaction }>('/api/pay-cc-bill', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.payCreditCardBill(data);
  },

  // Investments
  async getInvestments(): Promise<{ investments: Investment[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ investments: Investment[] }>('/api/investments');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getInvestments();
  },

  async createInvestment(data: {
    name: string;
    category: InvestmentCategory;
    currency?: string;
    amountInvested: number;
    currentValue?: number;
    customExchangeRate?: number;
    units?: number;
    platform?: string;
    notes?: string;
  }): Promise<{ investment: Investment }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ investment: Investment }>('/api/investments', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.createInvestment(data);
  },

  async updateInvestment(id: string, data: Partial<Investment>): Promise<{ investment: Investment }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ investment: Investment }>(`/api/investments/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.updateInvestment(id, data);
  },

  async deleteInvestment(
    id: string,
    options?: { refundToBank?: boolean; refundAccountId?: string; refundAmountIdr?: number }
  ): Promise<{ success: boolean }> {
    const params = new URLSearchParams();
    if (options?.refundToBank) params.set('refundToBank', 'true');
    if (options?.refundAccountId?.trim()) params.set('refundAccountId', options.refundAccountId.trim());
    if (options?.refundAmountIdr !== undefined && options.refundAmountIdr > 0) {
      params.set('refundAmountIdr', String(Math.round(options.refundAmountIdr)));
    }
    const queryStr = params.toString() ? `?${params.toString()}` : '';
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean }>(`/api/investments/${id}${queryStr}`, {
          method: 'DELETE',
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.deleteInvestment(id, options);
  },

  // Holding Types (Master Data)
  async getHoldingTypes(): Promise<{ holdingTypes: HoldingType[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ holdingTypes: HoldingType[] }>('/api/holding-types');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getHoldingTypes();
  },

  async addHoldingType(data: {
    id?: string;
    label: string;
    defaultCurrency: string;
    multiCurrency?: boolean;
    example?: string;
    badgeColor?: string;
  }): Promise<{ holdingType: HoldingType }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ holdingType: HoldingType }>('/api/holding-types', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.addHoldingType(data);
  },

  async updateHoldingType(id: string, data: Partial<HoldingType>): Promise<{ holdingType: HoldingType }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ holdingType: HoldingType }>(`/api/holding-types/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.updateHoldingType(id, data);
  },

  async deleteHoldingType(id: string): Promise<{ success: boolean }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean }>(`/api/holding-types/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.deleteHoldingType(id);
  },

  // Budgets
  async getBudgets(): Promise<{ budgets: CategoryBudget[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ budgets: CategoryBudget[] }>('/api/budgets');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getBudgets();
  },

  async saveBudget(data: {
    id?: string;
    category: string;
    monthlyLimit: number;
    month?: string;
  }): Promise<{ budget: CategoryBudget }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ budget: CategoryBudget }>('/api/budgets', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.saveBudget(data);
  },

  async deleteBudget(id: string): Promise<{ success: boolean }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean }>(`/api/budgets/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.deleteBudget(id);
  },

  // Settings
  async getSettings(): Promise<{ settings: UserSettings }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ settings: UserSettings }>('/api/settings');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getSettings();
  },

  async updateSettings(data: Partial<UserSettings>): Promise<{ settings: UserSettings }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ settings: UserSettings }>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.updateSettings(data);
  },

  // Stats
  async getDashboardStats(): Promise<DashboardStats> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<DashboardStats>('/api/stats/dashboard');
      } catch (err) {
        isServerAvailable = false;
      }
    }
    return localDb.getDashboardStats();
  },

  // Public Announcement
  async getPublicAnnouncement(): Promise<{ announcement: SystemAnnouncement; maintenanceMode: boolean }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ announcement: SystemAnnouncement; maintenanceMode: boolean }>('/api/public/announcement');
      } catch (err) {
        // fallback
      }
    }
    return localDb.getPublicAnnouncement();
  },

  // Admin Methods
  async getAdminOverview(): Promise<AdminOverviewStats> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<AdminOverviewStats>('/api/admin/overview');
        const localOverview = await localDb.getAdminOverview();
        // If local storage has customized admin emails, keep the most up-to-date list
        const hasLocalCustom = localStorage.getItem('wealthtrack_admin_emails') !== null;
        const effectiveAdmins = hasLocalCustom
          ? localOverview.registeredAdmins
          : res.registeredAdmins || localOverview.registeredAdmins;
        return {
          ...res,
          registeredAdmins: effectiveAdmins,
          adminCount: effectiveAdmins.length,
          totalUsers: Math.max(res.totalUsers || 0, localOverview.totalUsers || 0),
        };
      } catch (err) {
        // fallback to localDb
      }
    }
    return localDb.getAdminOverview();
  },

  async getAdminUsers(): Promise<{ users: AdminUserListItem[] }> {
    const localRes = await localDb.getAdminUsers();
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const serverRes = await request<{ users: AdminUserListItem[] }>('/api/admin/users');
        const localRoleByEmail = new Map<string, 'admin' | 'user'>();
        for (const lu of localRes.users || []) {
          localRoleByEmail.set(lu.email.toLowerCase(), lu.role);
        }
        // Merge server users and local/Firebase users so all accounts are visible and reflect current role
        const byEmail = new Map<string, AdminUserListItem>();
        for (const u of serverRes.users || []) {
          const emailKey = u.email.toLowerCase();
          byEmail.set(emailKey, {
            ...u,
            role: localRoleByEmail.get(emailKey) ?? u.role,
          });
        }
        for (const u of localRes.users || []) {
          if (!byEmail.has(u.email.toLowerCase())) {
            byEmail.set(u.email.toLowerCase(), u);
          }
        }
        return { users: Array.from(byEmail.values()) };
      } catch (err) {
        // fallback
      }
    }
    return localRes;
  },

  async setAdminUserRole(id: string, role: 'admin' | 'user', email?: string): Promise<{ success: boolean; user: any }> {
    // Always update localDb so client-side state & storage are in sync
    const localResult = await localDb.setAdminUserRole(id, role, email);
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<{ success: boolean; user: any; adminEmails?: string[] }>(`/api/admin/users/${id}/role`, {
          method: 'POST',
          body: JSON.stringify({ role, email }),
        });
        if (res.adminEmails) {
          saveAdminEmails(res.adminEmails);
        }
        return res;
      } catch (err) {
        // return localResult if server fails
      }
    }
    return localResult;
  },

  async addAdminEmail(email: string): Promise<{ success: boolean; adminEmails: string[] }> {
    const localResult = await localDb.addAdminEmail(email);
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<{ success: boolean; adminEmails: string[] }>('/api/admin/add-admin-email', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        if (res.adminEmails) {
          saveAdminEmails(res.adminEmails);
        }
        return res;
      } catch (err) {
        // return localResult
      }
    }
    return localResult;
  },

  async removeAdminEmail(email: string): Promise<{ success: boolean; adminEmails: string[] }> {
    const localResult = await localDb.removeAdminEmail(email);
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        const res = await request<{ success: boolean; adminEmails: string[] }>(
          `/api/admin/remove-admin-email?email=${encodeURIComponent(email)}`,
          {
            method: 'DELETE',
            body: JSON.stringify({ email }),
          }
        );
        if (res.adminEmails) {
          saveAdminEmails(res.adminEmails);
        }
        return res;
      } catch (err) {
        // return localResult
      }
    }
    return localResult;
  },

  async deleteAdminUser(id: string): Promise<{ success: boolean; message: string }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean; message: string }>(`/api/admin/users/${id}`, {
          method: 'DELETE',
        });
      } catch (err) {
        // fallback
      }
    }
    return localDb.deleteAdminUser(id);
  },

  async getAdminTransactions(limit: number = 100): Promise<{ transactions: any[] }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ transactions: any[] }>(`/api/admin/transactions?limit=${limit}`);
      } catch (err) {
        // fallback
      }
    }
    return localDb.getAdminTransactions(limit);
  },

  async getAdminSystemSettings(): Promise<{ settings: SystemSettings }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ settings: SystemSettings }>('/api/admin/system-settings');
      } catch (err) {
        // fallback
      }
    }
    return localDb.getAdminSystemSettings();
  },

  async updateAdminSystemSettings(data: Partial<SystemSettings>): Promise<{ success: boolean; settings: SystemSettings }> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<{ success: boolean; settings: SystemSettings }>('/api/admin/system-settings', {
          method: 'PUT',
          body: JSON.stringify(data),
        });
      } catch (err) {
        // fallback
      }
    }
    return localDb.updateAdminSystemSettings(data);
  },

  async exportDatabase(): Promise<any> {
    const hasServer = await checkServer();
    if (hasServer) {
      try {
        return await request<any>('/api/admin/export-database');
      } catch (err) {
        // fallback
      }
    }
    return localDb.exportDatabase();
  },

  // AI Receipt & Payment Proof Scanner.
  // Order: Express server Gemini (when a server exists and has a key) -> the user's own Gemini key ->
  // the user's Apps Script Gemini
  // (key kept in Script Properties) -> on-device OCR as the last resort (offline / no AI configured).
  async scanReceiptImage(data: {
    imageBase64: string;
    mimeType: string;
    categories: string[];
    todayDate: string;
    userEmail?: string;
    userId?: string;
    previewDataUrl?: string;
    ocrDataUrl?: string;
    getOcrDataUrl?: () => string | undefined;
  }): Promise<{ result: ScannedReceiptResult }> {
    const { userEmail, userId, previewDataUrl, ocrDataUrl, getOcrDataUrl, ...payload } = data;
    // Built only when we actually fall back to on-device OCR (it is slow on phones).
    const getLocalDataUrl = () =>
      ocrDataUrl ||
      getOcrDataUrl?.() ||
      previewDataUrl ||
      `data:${payload.mimeType || 'image/jpeg'};base64,${payload.imageBase64}`;
    const categories = cleanCategories(payload.categories);
    let aiUnavailableReason = '';

    // 1. Express server (local dev / self-hosted). Skipped on GitHub Pages and the Android APK.
    if (CONFIGURED_API_BASE || !isCapacitorOrStaticHost()) {
      const extraHeaders: Record<string, string> = {};
      if (userEmail) extraHeaders['X-User-Email'] = userEmail;
      if (userId) extraHeaders['X-User-Id'] = userId;

      try {
        const serverRes = await request<{ result: ScannedReceiptResult }>('/api/ai/scan-receipt', {
          method: 'POST',
          headers: Object.keys(extraHeaders).length > 0 ? extraHeaders : undefined,
          body: JSON.stringify(payload),
        });
        return { result: { ...serverRes.result, source: 'ai' } };
      } catch (err: any) {
        const message = String(err?.message || '');
        const serverCannotScan =
          err instanceof NonJsonApiError ||
          err?.name === 'TypeError' ||
          /failed to fetch|networkerror|load failed|non-json|not configured|api key|authentication required/i.test(message);
        if (!serverCannotScan) throw err; // e.g. "not a receipt": a real answer from the AI
        aiUnavailableReason = message;
      }
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

    // 2. The user's own Gemini API key, called straight from the app (no server or Apps Script needed).
    const geminiKey = getGeminiApiKey();
    if (geminiKey && isOnline) {
      try {
        const raw = await scanReceiptWithGeminiKey(geminiKey, {
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          categories,
          todayDate: payload.todayDate,
        });
        return { result: { ...normalizeReceiptResult(raw, categories, payload.todayDate), source: 'ai' } };
      } catch (err: any) {
        if (err instanceof ReceiptScanRejected) throw err;
        aiUnavailableReason = String(err?.message || '') || 'AI Scan with the Gemini API key failed.';
      }
    }

    // 3. The user's Google Apps Script, which calls Gemini with the key stored in Script Properties.
    const scriptUrl = getStoredAppsScriptUrl(userEmail);
    if (scriptUrl && isOnline) {
      try {
        const raw = await appsScriptService.scanReceipt(scriptUrl, {
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          categories,
          todayDate: payload.todayDate,
        });
        return { result: { ...normalizeReceiptResult(raw, categories, payload.todayDate), source: 'ai' } };
      } catch (err: any) {
        if (err instanceof ReceiptScanRejected) throw err;
        const message = String(err?.message || '');
        aiUnavailableReason = /unknown action/i.test(message)
          ? 'Apps Script has not been updated to a version that supports AI Scan.'
          : message || 'AI Scan through Apps Script failed.';
      }
    } else if (!aiUnavailableReason) {
      aiUnavailableReason =
        !isOnline && (scriptUrl || geminiKey)
          ? 'You are offline.'
          : 'AI Scan is not set up. Add a Gemini API key in the AI Scan menu.';
    }

    // 4. On-device OCR fallback.
    const local = await scanReceiptLocally({
      imageDataUrl: getLocalDataUrl(),
      categories,
      todayDate: payload.todayDate,
    });
    return { result: { ...local.result, aiUnavailableReason } };
  },
};
