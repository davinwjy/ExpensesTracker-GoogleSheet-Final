import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  getDocs,
  Unsubscribe,
} from 'firebase/firestore';
import { firebaseAuth, firestoreDb } from './firebase';
import type { NetWorthPoint } from './netWorthHistory';
import { User, Account, Transaction, Investment, UserSettings, CategoryBudget, CustomTransactionCategory, HoldingType } from '../types';
import { isUserAdmin } from './admin';
import { isEmailExplicitlyDisconnected } from './appsScriptService';

/**
 * Recursively removes all properties with undefined values.
 * Firestore throws a runtime error if any field in a document is undefined.
 */
import { normalizeCategoryName } from './reconcile';

const withEnglishCategory = (tx: Transaction): Transaction =>
  tx.category ? { ...tx, category: normalizeCategoryName(tx.category) } : tx;

export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  if (Array.isArray(data)) {
    return data.map(sanitizeForFirestore) as unknown as T;
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

export const firestoreService = {
  // ---------------- AUTHENTICATION ----------------
  async register(email: string, password: string, name?: string): Promise<User> {
    if (!firebaseAuth || !firestoreDb) {
      throw new Error('Firebase is not configured yet');
    }

    const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
    const fbUser = cred.user;

    const displayName = name ? name.trim() : email.split('@')[0];
    await updateProfile(fbUser, { displayName });

    const user: User = {
      id: fbUser.uid,
      email: fbUser.email || email,
      name: displayName,
      role: isUserAdmin({ id: fbUser.uid, email: fbUser.email || email, name: displayName }) ? 'admin' : 'user',
      createdAt: new Date().toISOString(),
    };

    // Save user doc
    await setDoc(doc(firestoreDb, 'users', fbUser.uid), sanitizeForFirestore(user));

    // Create starter accounts & settings if new
    await this.seedInitialUserData(fbUser.uid);

    return user;
  },

  async login(email: string, password: string): Promise<User> {
    if (!firebaseAuth || !firestoreDb) {
      throw new Error('Firebase is not configured yet');
    }

    const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
    const fbUser = cred.user;

    const uEmail = fbUser.email || email;
    const uName = fbUser.displayName || email.split('@')[0];

    return {
      id: fbUser.uid,
      email: uEmail,
      name: uName,
      role: isUserAdmin({ id: fbUser.uid, email: uEmail, name: uName }) ? 'admin' : 'user',
      createdAt: fbUser.metadata.creationTime,
    };
  },

  /**
   * Changes the signed-in user's password. Firebase requires a recent sign-in, so the
   * current password is verified first; this also stops someone using an unlocked phone.
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const fbUser = firebaseAuth?.currentUser;
    if (!fbUser || !fbUser.email) {
      throw new Error('Sign in again before changing your password.');
    }
    if (!fbUser.providerData.some((p) => p.providerId === 'password')) {
      throw new Error('This account does not sign in with a password.');
    }
    try {
      await reauthenticateWithCredential(fbUser, EmailAuthProvider.credential(fbUser.email, currentPassword));
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('invalid-login')) {
        throw new Error('Current password is incorrect.');
      }
      if (code.includes('too-many-requests')) {
        throw new Error('Too many attempts. Wait a few minutes and try again.');
      }
      if (code.includes('network')) {
        throw new Error('No internet connection. Try again when online.');
      }
      throw new Error('Could not verify your current password. Try again.');
    }
    try {
      await updatePassword(fbUser, newPassword);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code.includes('weak-password')) throw new Error('New password is too weak. Use at least 8 characters.');
      if (code.includes('network')) throw new Error('No internet connection. Try again when online.');
      throw new Error('Could not change your password. Try again.');
    }
  },

  async logout(): Promise<void> {
    if (firebaseAuth) {
      await signOut(firebaseAuth);
    }
  },

  onAuthChanged(callback: (user: User | null) => void): Unsubscribe {
    if (!firebaseAuth) {
      callback(null);
      return () => {};
    }

    return onAuthStateChanged(firebaseAuth, (fbUser: FirebaseUser | null) => {
      if (fbUser) {
        const uEmail = fbUser.email || '';
        const uName = fbUser.displayName || (fbUser.email ? fbUser.email.split('@')[0] : 'User');
        callback({
          id: fbUser.uid,
          email: uEmail,
          name: uName,
          role: isUserAdmin({ id: fbUser.uid, email: uEmail, name: uName }) ? 'admin' : 'user',
          createdAt: fbUser.metadata.creationTime,
        });
      } else {
        callback(null);
      }
    });
  },

  // ---------------- SEED STARTER DATA ----------------
  async seedInitialUserData(userId: string): Promise<void> {
    if (!firestoreDb) return;

    // Check if user already has accounts
    const accSnap = await getDocs(query(collection(firestoreDb, 'accounts'), where('userId', '==', userId)));
    if (!accSnap.empty) return;

    const now = new Date().toISOString();
    const starterAccounts: Account[] = [
      {
        id: 'acc_' + Date.now() + '_1',
        userId,
        name: 'BCA Main',
        type: 'bank',
        balance: 10000000,
        accountNumber: '•••• 4821',
        color: '#3b82f6',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'acc_' + Date.now() + '_2',
        userId,
        name: 'Cash Wallet',
        type: 'cash',
        balance: 500000,
        color: '#10b981',
        createdAt: now,
        updatedAt: now,
      },
    ];

    for (const acc of starterAccounts) {
      await setDoc(doc(firestoreDb, 'accounts', acc.id), sanitizeForFirestore(acc));
    }

    const initialSettings: UserSettings = {
      userId,
      usdIdrRate: 15850,
      privacyModeDefault: false,
      theme: 'dark',
    };
    await setDoc(doc(firestoreDb, 'settings', userId), sanitizeForFirestore(initialSettings), { merge: true });
  },

  // ---------------- REALTIME DATA SUBSCRIPTION ----------------
  subscribeToUserData(
    userId: string,
    onData: (data: {
      accounts: Account[];
      transactions: Transaction[];
      investments: Investment[];
      budgets: CategoryBudget[];
      settings: UserSettings;
    }) => void
  ): () => void {
    if (!firestoreDb) return () => {};

    // Pre-populate from existing cached snapshot if present to prevent 0-value glitch
    let cachedSnapshot: any = null;
    try {
      const raw = localStorage.getItem('wealthtrack_financial_snapshot_v1');
      if (raw) cachedSnapshot = JSON.parse(raw);
    } catch {
      // Ignore parse failure
    }

    let currentAccounts: Account[] = cachedSnapshot?.accounts || [];
    let currentTransactions: Transaction[] = cachedSnapshot?.transactions || [];
    let currentInvestments: Investment[] = cachedSnapshot?.investments || [];
    let currentBudgets: CategoryBudget[] = cachedSnapshot?.budgets || [];
    let currentSettings: UserSettings = cachedSnapshot?.settings || {
      userId,
      usdIdrRate: cachedSnapshot?.usdIdrRate || 15850,
      privacyModeDefault: false,
      theme: 'dark',
    };

    let accountsReady = false;
    let transactionsReady = false;
    let investmentsReady = false;
    let budgetsReady = false;
    let settingsReady = false;
    let initialSettled = false;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const emitData = () => {
      onData({
        accounts: [...currentAccounts],
        transactions: [...currentTransactions],
        investments: [...currentInvestments],
        budgets: [...currentBudgets],
        settings: { ...currentSettings },
      });
    };

    const trigger = () => {
      // During initial load, only emit once all collections have fired at least once,
      // or once initialSettled is true via fallback timer.
      if (!initialSettled) {
        if (accountsReady && transactionsReady && investmentsReady && budgetsReady && settingsReady) {
          initialSettled = true;
          if (fallbackTimer) clearTimeout(fallbackTimer);
        } else {
          // Still waiting for initial batch of collections to resolve
          return;
        }
      }

      // Debounce updates by 16ms (1 animation frame) so rapid multi-listener events coalesce into 1 atomic render
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        emitData();
      }, 16);
    };

    // Safety fallback: if a collection is empty or takes longer to respond,
    // settle after 120ms so the user is never stuck without realtime data.
    fallbackTimer = setTimeout(() => {
      if (!initialSettled) {
        initialSettled = true;
        trigger();
      }
    }, 120);

    // 1. Accounts listener
    const qAccounts = query(collection(firestoreDb, 'accounts'), where('userId', '==', userId));
    const unsubAccounts = onSnapshot(qAccounts, (snapshot) => {
      currentAccounts = snapshot.docs.map((d) => d.data() as Account);
      accountsReady = true;
      trigger();
    });

    // 2. Transactions listener
    const qTransactions = query(collection(firestoreDb, 'transactions'), where('userId', '==', userId));
    const unsubTransactions = onSnapshot(qTransactions, (snapshot) => {
      const list = snapshot.docs.map((d) => withEnglishCategory(d.data() as Transaction));
      // Sort newest first
      list.sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());
      currentTransactions = list;
      transactionsReady = true;
      trigger();
    });

    // 3. Investments listener
    const qInvestments = query(collection(firestoreDb, 'investments'), where('userId', '==', userId));
    const unsubInvestments = onSnapshot(qInvestments, (snapshot) => {
      currentInvestments = snapshot.docs.map((d) => d.data() as Investment);
      investmentsReady = true;
      trigger();
    });

    // 4. Budgets listener
    const qBudgets = query(collection(firestoreDb, 'budgets'), where('userId', '==', userId));
    const unsubBudgets = onSnapshot(
      qBudgets,
      (snapshot) => {
        currentBudgets = snapshot.docs.map((d) => d.data() as CategoryBudget);
        budgetsReady = true;
        trigger();
      },
      () => {
        budgetsReady = true;
        trigger();
      }
    );

    // 5. Settings & User Profile listeners (recover appsScriptUrl from users doc if settings was overwritten)
    let userDocAppsScriptUrl = '';
    const docSettings = doc(firestoreDb, 'settings', userId);
    const unsubSettings = onSnapshot(docSettings, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as UserSettings;
        const currentEmail = firebaseAuth?.currentUser?.email;
        const explicitlyDisconnected = isEmailExplicitlyDisconnected(currentEmail || undefined);
        const effectiveUrl = explicitlyDisconnected
          ? ''
          : (data.appsScriptUrl !== undefined
              ? (data.appsScriptUrl || '')
              : (userDocAppsScriptUrl || currentSettings.appsScriptUrl || ''));

        currentSettings = {
          ...currentSettings,
          ...data,
          appsScriptUrl: effectiveUrl,
        };
      }
      settingsReady = true;
      trigger();
    });

    const docUser = doc(firestoreDb, 'users', userId);
    const unsubUser = onSnapshot(docUser, (snapshot) => {
      if (snapshot.exists()) {
        const uData = snapshot.data() as any;
        const currentEmail = firebaseAuth?.currentUser?.email;
        if (
          uData?.appsScriptUrl &&
          typeof uData.appsScriptUrl === 'string' &&
          uData.appsScriptUrl.trim() &&
          !isEmailExplicitlyDisconnected(currentEmail || undefined)
        ) {
          userDocAppsScriptUrl = uData.appsScriptUrl.trim();
        } else {
          userDocAppsScriptUrl = '';
        }
      }
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      unsubAccounts();
      unsubTransactions();
      unsubInvestments();
      unsubBudgets();
      unsubSettings();
      unsubUser();
    };
  },

  // ---------------- FETCH ALL USER DATA FOR MIGRATION ----------------
  async fetchAllUserData(userId: string): Promise<{
    accounts: Account[];
    transactions: Transaction[];
    investments: Investment[];
    budgets: CategoryBudget[];
  }> {
    if (!firestoreDb) return { accounts: [], transactions: [], investments: [], budgets: [] };

    try {
      const [accSnap, txSnap, invSnap, bgtSnap] = await Promise.all([
        getDocs(query(collection(firestoreDb, 'accounts'), where('userId', '==', userId))),
        getDocs(query(collection(firestoreDb, 'transactions'), where('userId', '==', userId))),
        getDocs(query(collection(firestoreDb, 'investments'), where('userId', '==', userId))),
        getDocs(query(collection(firestoreDb, 'budgets'), where('userId', '==', userId))),
      ]);

      const accounts = accSnap.docs.map((d) => d.data() as Account);
      const transactions = txSnap.docs.map((d) => withEnglishCategory(d.data() as Transaction));
      const investments = invSnap.docs.map((d) => d.data() as Investment);
      const budgets = bgtSnap.docs.map((d) => d.data() as CategoryBudget);

      return { accounts, transactions, investments, budgets };
    } catch (err) {
      console.warn('fetchAllUserData error:', err);
      return { accounts: [], transactions: [], investments: [], budgets: [] };
    }
  },

  // ---------------- CRUD ACTIONS ----------------
  async saveAccount(account: Account): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await setDoc(doc(firestoreDb, 'accounts', account.id), sanitizeForFirestore(account));
  },

  async deleteAccount(accountId: string): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await deleteDoc(doc(firestoreDb, 'accounts', accountId));
  },

  async saveTransaction(transaction: Transaction): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await setDoc(doc(firestoreDb, 'transactions', transaction.id), sanitizeForFirestore(transaction));
  },

  async deleteTransaction(transactionId: string): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await deleteDoc(doc(firestoreDb, 'transactions', transactionId));
  },

  async saveInvestment(investment: Investment): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await setDoc(doc(firestoreDb, 'investments', investment.id), sanitizeForFirestore(investment));
  },

  async deleteInvestment(investmentId: string): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await deleteDoc(doc(firestoreDb, 'investments', investmentId));
  },

  async saveBudget(budget: any): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await setDoc(doc(firestoreDb, 'budgets', budget.id), sanitizeForFirestore(budget));
  },

  async deleteBudget(budgetId: string): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await deleteDoc(doc(firestoreDb, 'budgets', budgetId));
  },

  /** Merge-writes only the given fields, so a stale local copy can't overwrite newer values (e.g. the rate). */
  async saveSettings(settings: Partial<UserSettings> & { userId: string }): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    await setDoc(doc(firestoreDb, 'settings', settings.userId), sanitizeForFirestore(settings), { merge: true });
  },

  async getUserAppsScriptUrl(userId: string, email?: string): Promise<string> {
    if (!firestoreDb || !userId) return '';
    try {
      // 1. Check users/{userId} doc first (never overwritten by theme/rate changes)
      const userSnap = await getDoc(doc(firestoreDb, 'users', userId));
      if (userSnap.exists()) {
        const uUrl = (userSnap.data() as any)?.appsScriptUrl?.trim();
        if (uUrl && uUrl.startsWith('https://script.google.com')) {
          return uUrl;
        }
      }

      // 2. Check settings/{userId} doc
      const settingsSnap = await getDoc(doc(firestoreDb, 'settings', userId));
      if (settingsSnap.exists()) {
        const sUrl = (settingsSnap.data() as any)?.appsScriptUrl?.trim();
        if (sUrl && sUrl.startsWith('https://script.google.com')) {
          return sUrl;
        }
      }

      // 3. Fallback: query users collection by email if provided
      if (email) {
        const qEmail = query(collection(firestoreDb, 'users'), where('email', '==', email.trim()));
        const emailSnap = await getDocs(qEmail);
        for (const d of emailSnap.docs) {
          const eUrl = (d.data() as any)?.appsScriptUrl?.trim();
          if (eUrl && eUrl.startsWith('https://script.google.com')) {
            return eUrl;
          }
        }
      }
    } catch (err) {
      console.warn('getUserAppsScriptUrl error:', err);
    }
    return '';
  },

  async saveUserAppsScriptUrl(userId: string, url: string, email?: string): Promise<void> {
    if (!firestoreDb || !userId) return;
    const cleanUrl = (url || '').trim();
    const now = new Date().toISOString();
    await Promise.allSettled([
      setDoc(
        doc(firestoreDb, 'users', userId),
        sanitizeForFirestore({
          id: userId,
          ...(email ? { email: email.trim() } : {}),
          appsScriptUrl: cleanUrl,
          updatedAt: now,
        }),
        { merge: true }
      ),
      setDoc(
        doc(firestoreDb, 'settings', userId),
        sanitizeForFirestore({
          userId,
          appsScriptUrl: cleanUrl,
          updatedAt: now,
        }),
        { merge: true }
      ),
    ]);
  },

  /** Profile picture style chosen by the user ('man' | 'woman' | 'initials'); '' when never set. */
  async getUserAvatarStyle(userId: string): Promise<string> {
    if (!firestoreDb || !userId) return '';
    try {
      const snap = await getDoc(doc(firestoreDb, 'users', userId));
      return snap.exists() ? String((snap.data() as any)?.avatarStyle || '') : '';
    } catch {
      return '';
    }
  },

  async saveUserAvatarStyle(userId: string, style: string): Promise<void> {
    if (!firestoreDb || !userId) return;
    await setDoc(
      doc(firestoreDb, 'users', userId),
      sanitizeForFirestore({ id: userId, avatarStyle: style, updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  },

  /** The user's own Gemini key for AI Scan ('' when not saved). Only this user can read users/{uid}. */
  async getUserGeminiKey(userId: string): Promise<string> {
    if (!firestoreDb || !userId) return '';
    try {
      const snap = await getDoc(doc(firestoreDb, 'users', userId));
      return snap.exists() ? String((snap.data() as any)?.geminiApiKey || '').trim() : '';
    } catch {
      return '';
    }
  },

  /**
   * Custom categories saved on the account, so they survive a reinstall and Sheet mode.
   * Returns null when the account has never saved any (lets the caller migrate the device's list).
   */
  async getUserCustomCategories(userId: string): Promise<CustomTransactionCategory[] | null> {
    if (!firestoreDb || !userId) return null;
    try {
      const userSnap = await getDoc(doc(firestoreDb, 'users', userId));
      const fromUser = userSnap.exists() ? (userSnap.data() as any)?.customCategories : undefined;
      if (Array.isArray(fromUser)) return fromUser;
      const settingsSnap = await getDoc(doc(firestoreDb, 'settings', userId));
      const fromSettings = settingsSnap.exists() ? (settingsSnap.data() as any)?.customCategories : undefined;
      return Array.isArray(fromSettings) ? fromSettings : null;
    } catch {
      return null;
    }
  },

  async saveUserCustomCategories(userId: string, list: CustomTransactionCategory[]): Promise<void> {
    if (!firestoreDb || !userId) return;
    const now = new Date().toISOString();
    await Promise.all([
      setDoc(
        doc(firestoreDb, 'users', userId),
        sanitizeForFirestore({ id: userId, customCategories: list, updatedAt: now }),
        { merge: true }
      ),
      setDoc(
        doc(firestoreDb, 'settings', userId),
        sanitizeForFirestore({ userId, customCategories: list }),
        { merge: true }
      ),
    ]);
  },

  /**
   * Asset classes saved on the account, so a class added on one device shows up on the others.
   * Returns null when the account has never saved any (lets the caller upload the device's list).
   */
  async getUserHoldingTypes(userId: string): Promise<HoldingType[] | null> {
    if (!firestoreDb || !userId) return null;
    try {
      const snap = await getDoc(doc(firestoreDb, 'settings', userId));
      const list = snap.exists() ? (snap.data() as any)?.holdingTypes : undefined;
      return Array.isArray(list) && list.length > 0 ? list : null;
    } catch {
      return null;
    }
  },

  async saveUserHoldingTypes(userId: string, list: HoldingType[]): Promise<void> {
    if (!firestoreDb || !userId) return;
    await setDoc(
      doc(firestoreDb, 'settings', userId),
      sanitizeForFirestore({ userId, holdingTypes: list }),
      { merge: true }
    );
  },

  /** Daily net worth saved on the account, so the trend chart is the same on every device. */
  async getUserNetWorthHistory(userId: string): Promise<NetWorthPoint[]> {
    if (!firestoreDb || !userId) return [];
    try {
      const snap = await getDoc(doc(firestoreDb, 'settings', userId));
      const list = snap.exists() ? (snap.data() as any)?.netWorthHistory : undefined;
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  },

  async saveUserNetWorthHistory(userId: string, list: NetWorthPoint[]): Promise<void> {
    if (!firestoreDb || !userId) return;
    await setDoc(
      doc(firestoreDb, 'settings', userId),
      sanitizeForFirestore({ userId, netWorthHistory: list }),
      { merge: true }
    );
  },

  /** Duplicate groups the user marked as "not a duplicate" in Data & Sync (sorted tx ids joined by ","). */
  async getUserDismissedDuplicates(userId: string): Promise<string[]> {
    if (!firestoreDb || !userId) return [];
    try {
      const snap = await getDoc(doc(firestoreDb, 'users', userId));
      const list = snap.exists() ? (snap.data() as any)?.dismissedDuplicates : undefined;
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  },

  async saveUserDismissedDuplicates(userId: string, list: string[]): Promise<void> {
    if (!firestoreDb || !userId) return;
    await setDoc(
      doc(firestoreDb, 'users', userId),
      sanitizeForFirestore({ id: userId, dismissedDuplicates: list, updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  },

  async saveUserGeminiKey(userId: string, key: string): Promise<void> {
    if (!firestoreDb || !userId) return;
    await setDoc(
      doc(firestoreDb, 'users', userId),
      sanitizeForFirestore({ id: userId, geminiApiKey: key.trim(), updatedAt: new Date().toISOString() }),
      { merge: true }
    );
  },

  async getUserPin(userId: string, email?: string): Promise<string> {
    if (!firestoreDb || !userId) return '';
    try {
      // 1. Check users/{userId} doc first
      const userSnap = await getDoc(doc(firestoreDb, 'users', userId));
      if (userSnap.exists()) {
        const uPin = String((userSnap.data() as any)?.appPin || '').trim();
        if (/^\d{4}$/.test(uPin)) {
          return uPin;
        }
      }

      // 2. Check settings/{userId} doc
      const settingsSnap = await getDoc(doc(firestoreDb, 'settings', userId));
      if (settingsSnap.exists()) {
        const sPin = String((settingsSnap.data() as any)?.appPin || '').trim();
        if (/^\d{4}$/.test(sPin)) {
          return sPin;
        }
      }

      // 3. Fallback: query users collection by email if provided
      if (email) {
        const qEmail = query(collection(firestoreDb, 'users'), where('email', '==', email.trim()));
        const emailSnap = await getDocs(qEmail);
        for (const d of emailSnap.docs) {
          const ePin = String((d.data() as any)?.appPin || '').trim();
          if (/^\d{4}$/.test(ePin)) {
            return ePin;
          }
        }
      }
    } catch (err) {
      console.warn('getUserPin error:', err);
    }
    return '';
  },

  async saveUserPin(userId: string, pin: string, email?: string): Promise<void> {
    if (!firestoreDb || !userId) return;
    const cleanPin = String(pin || '').trim();
    if (!/^\d{4}$/.test(cleanPin)) return;
    const now = new Date().toISOString();
    await Promise.allSettled([
      setDoc(
        doc(firestoreDb, 'users', userId),
        sanitizeForFirestore({
          id: userId,
          ...(email ? { email: email.trim() } : {}),
          appPin: cleanPin,
          pinUpdatedAt: now,
          updatedAt: now,
        }),
        { merge: true }
      ),
      setDoc(
        doc(firestoreDb, 'settings', userId),
        sanitizeForFirestore({
          userId,
          appPin: cleanPin,
          pinUpdatedAt: now,
          updatedAt: now,
        }),
        { merge: true }
      ),
    ]);
  },

  // ---------------- MIGRATE LOCAL DATA TO FIRESTORE ----------------
  async uploadLocalDataToFirestore(userId: string): Promise<number> {
    if (!firestoreDb) throw new Error('Firestore not ready');
    const storeRaw = localStorage.getItem('wealthtrack_offline_db');
    if (!storeRaw) return 0;

    let count = 0;
    try {
      const store = JSON.parse(storeRaw);
      const accounts = (store.accounts || []).map((a: any) => ({ ...a, userId }));
      const transactions = (store.transactions || []).map((t: any) => ({ ...t, userId }));
      const investments = (store.investments || []).map((i: any) => ({ ...i, userId }));

      for (const a of accounts) {
        await setDoc(doc(firestoreDb, 'accounts', a.id), sanitizeForFirestore(a));
        count++;
      }
      for (const t of transactions) {
        await setDoc(doc(firestoreDb, 'transactions', t.id), sanitizeForFirestore(t));
        count++;
      }
      for (const i of investments) {
        await setDoc(doc(firestoreDb, 'investments', i.id), sanitizeForFirestore(i));
        count++;
      }
    } catch (err) {
      console.warn('Migration error:', err);
    }
    return count;
  },
};
