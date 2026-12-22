import { collection, doc, getDoc, onSnapshot, setDoc, Unsubscribe } from 'firebase/firestore';
import { firestoreDb } from './firebase';
import { PRIMARY_ADMIN_EMAIL } from './admin';
import type { User } from '../types';

/**
 * Multi-user access control backed by Firestore (see firestore.rules):
 * - access/{uid}:   role + status, changed only by admins
 * - profiles/{uid}: non-sensitive info admins may see (no money, no PIN, no keys)
 * - system/config:  announcement banner + invite-only sign-up
 */

export type AccessStatus = 'active' | 'pending' | 'blocked';
export type AccessRole = 'user' | 'admin';

export interface AccessEntry {
  role: AccessRole;
  status: AccessStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  email: string;
  name: string;
  createdAt?: string;
  lastActiveAt?: string;
  platform?: string;
  appVersion?: string;
  sheetConnected?: boolean;
}

export interface AdminUserRow extends UserProfile {
  uid: string;
  role: AccessRole;
  status: AccessStatus;
  hasAccessEntry: boolean;
}

export type AnnouncementType = 'info' | 'success' | 'warning' | 'alert';

export interface SystemConfig {
  inviteOnly: boolean;
  announcement: {
    id: string;
    enabled: boolean;
    message: string;
    type: AnnouncementType;
    updatedAt: string;
  };
}

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  inviteOnly: false,
  announcement: { id: '', enabled: false, message: '', type: 'info', updatedAt: '' },
};

/** Demo accounts are shared and never gated. */
const EXEMPT_EMAILS = new Set(['davin@wealthtrack.app', 'demo@wealthtrack.pro']);

export const isPrimaryAdminEmail = (email?: string | null) =>
  (email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;

export const isAccessExempt = (email?: string | null) =>
  isPrimaryAdminEmail(email) || EXEMPT_EMAILS.has((email || '').trim().toLowerCase());

/** The shared demo sign-ins: nobody may change their password. */
export const isDemoAccountEmail = (email?: string | null) => EXEMPT_EMAILS.has((email || '').trim().toLowerCase());

const isPermissionError = (err: unknown) =>
  String((err as any)?.code || (err as any)?.message || '').includes('permission');

function normalizeConfig(data: any): SystemConfig {
  const ann = data?.announcement || {};
  return {
    inviteOnly: data?.inviteOnly === true,
    announcement: {
      id: String(ann.id || ''),
      enabled: ann.enabled === true,
      message: String(ann.message || ''),
      type: (['info', 'success', 'warning', 'alert'].includes(ann.type) ? ann.type : 'info') as AnnouncementType,
      updatedAt: String(ann.updatedAt || ''),
    },
  };
}

export const accessService = {
  isAvailable(): boolean {
    return Boolean(firestoreDb);
  },

  /**
   * Watches the signed-in user's own access entry, creating it on first sign-in
   * (pending when the app is invite-only). Fails open: when the rules are not
   * published yet or Firestore errors, the user is treated as active.
   */
  watchOwnAccess(user: User, onStatus: (status: AccessStatus, role: AccessRole) => void): Unsubscribe {
    const db = firestoreDb;
    if (!db || !user?.id || isAccessExempt(user.email)) {
      onStatus('active', isPrimaryAdminEmail(user?.email) ? 'admin' : 'user');
      return () => {};
    }
    const ref = doc(db, 'access', user.id);
    let creating = false;
    return onSnapshot(
      ref,
      async (snap) => {
        if (snap.exists()) {
          const d = snap.data() as AccessEntry;
          onStatus(d.status || 'active', d.role === 'admin' ? 'admin' : 'user');
          return;
        }
        if (creating) return;
        creating = true;
        try {
          const cfgSnap = await getDoc(doc(db, 'system', 'config'));
          const inviteOnly = cfgSnap.exists() && (cfgSnap.data() as any)?.inviteOnly === true;
          const now = new Date().toISOString();
          await setDoc(ref, { role: 'user', status: inviteOnly ? 'pending' : 'active', createdAt: now, updatedAt: now });
        } catch {
          onStatus('active', 'user');
        }
      },
      () => onStatus('active', 'user')
    );
  },

  /** Updates the user's non-sensitive profile (what admins can see). */
  async touchProfile(user: User, extra: Partial<UserProfile>): Promise<void> {
    const db = firestoreDb;
    if (!db || !user?.id || !user.email) return;
    const data: Record<string, unknown> = {
      email: user.email,
      name: user.name || user.email.split('@')[0],
      lastActiveAt: new Date().toISOString(),
    };
    const created = user.createdAt ? new Date(user.createdAt) : null;
    if (created && Number.isFinite(created.getTime())) data.createdAt = created.toISOString();
    Object.entries(extra).forEach(([k, v]) => {
      if (v !== undefined) data[k] = v;
    });
    try {
      await setDoc(doc(db, 'profiles', user.id), data, { merge: true });
    } catch {
      // Rules not published yet: nothing to do.
    }
  },

  /** Announcement + sign-up policy, readable by every signed-in user. */
  watchConfig(onConfig: (cfg: SystemConfig) => void, onError?: (permission: boolean) => void): Unsubscribe {
    const db = firestoreDb;
    if (!db) {
      onConfig(DEFAULT_SYSTEM_CONFIG);
      return () => {};
    }
    return onSnapshot(
      doc(db, 'system', 'config'),
      (snap) => onConfig(snap.exists() ? normalizeConfig(snap.data()) : DEFAULT_SYSTEM_CONFIG),
      (err) => onError?.(isPermissionError(err))
    );
  },

  async saveConfig(patch: Partial<SystemConfig>): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore is not available');
    await setDoc(doc(firestoreDb, 'system', 'config'), patch, { merge: true });
  },

  /** Admin only: every profile joined with its access entry, live. */
  watchUsers(onRows: (rows: AdminUserRow[]) => void, onError: (permission: boolean) => void): Unsubscribe {
    const db = firestoreDb;
    if (!db) {
      onRows([]);
      return () => {};
    }
    let profiles = new Map<string, UserProfile>();
    let access = new Map<string, AccessEntry>();
    let gotProfiles = false;
    let gotAccess = false;
    const emit = () => {
      if (!gotProfiles || !gotAccess) return;
      const ids = new Set([...profiles.keys(), ...access.keys()]);
      const rows: AdminUserRow[] = [...ids].map((uid) => {
        const p = profiles.get(uid);
        const a = access.get(uid);
        const email = p?.email || '';
        return {
          uid,
          email,
          name: p?.name || email.split('@')[0] || 'Unknown user',
          createdAt: p?.createdAt || a?.createdAt,
          lastActiveAt: p?.lastActiveAt,
          platform: p?.platform,
          appVersion: p?.appVersion,
          sheetConnected: p?.sheetConnected,
          role: isPrimaryAdminEmail(email) ? 'admin' : a?.role === 'admin' ? 'admin' : 'user',
          status: isPrimaryAdminEmail(email) ? 'active' : a?.status || 'active',
          hasAccessEntry: Boolean(a),
        };
      });
      rows.sort((x, y) => String(y.lastActiveAt || '').localeCompare(String(x.lastActiveAt || '')));
      onRows(rows);
    };
    const fail = (err: unknown) => onError(isPermissionError(err));
    const unsubP = onSnapshot(
      collection(db, 'profiles'),
      (snap) => {
        profiles = new Map(snap.docs.map((d) => [d.id, d.data() as UserProfile]));
        gotProfiles = true;
        emit();
      },
      fail
    );
    const unsubA = onSnapshot(
      collection(db, 'access'),
      (snap) => {
        access = new Map(snap.docs.map((d) => [d.id, d.data() as AccessEntry]));
        gotAccess = true;
        emit();
      },
      fail
    );
    return () => {
      unsubP();
      unsubA();
    };
  },

  /** Admin only: approve, block, or change a user's role. */
  async setAccess(uid: string, patch: Partial<Pick<AccessEntry, 'role' | 'status'>>): Promise<void> {
    if (!firestoreDb) throw new Error('Firestore is not available');
    const now = new Date().toISOString();
    await setDoc(doc(firestoreDb, 'access', uid), { ...patch, updatedAt: now }, { merge: true });
  },
};
