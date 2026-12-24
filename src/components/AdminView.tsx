import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  FileSpreadsheet,
  Lock,
  Megaphone,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isUserAdmin } from '../lib/admin';
import {
  accessService,
  AdminUserRow,
  AnnouncementType,
  DEFAULT_SYSTEM_CONFIG,
  isPrimaryAdminEmail,
  SystemConfig,
} from '../lib/accessService';
import { formatDate, localDateOfTimestamp } from '../lib/formatters';
import { PAGE_BTN_PRIMARY, PAGE_BTN_SECONDARY } from '../lib/ui';

function timeAgo(iso?: string): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 'unknown';
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 60 ? `${days} days ago` : formatDate(localDateOfTimestamp(iso));
}

const ANN_TYPES: Array<{ id: AnnouncementType; label: string; dot: string }> = [
  { id: 'info', label: 'Info', dot: 'bg-accent' },
  { id: 'success', label: 'Good news', dot: 'bg-income' },
  { id: 'warning', label: 'Warning', dot: 'bg-warn' },
  { id: 'alert', label: 'Urgent', dot: 'bg-expense' },
];

const Section: React.FC<{ icon: React.ElementType; title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  icon: Icon,
  title,
  aside,
  children,
}) => (
  <section className="rounded-panel bg-sheet p-4 sm:p-5 min-w-0">
    <div className="flex items-center justify-between gap-3 mb-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon className="w-4 h-4 text-ink-soft" />
        {title}
      </h3>
      {aside}
    </div>
    {children}
  </section>
);

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }> = ({
  checked,
  onChange,
  label,
  disabled,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative w-10 h-6 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
      checked ? 'bg-ink' : 'bg-ink/20'
    }`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-sheet transition-transform ${
        checked ? 'translate-x-4' : ''
      }`}
    />
  </button>
);

/** Admin-only: users, approvals, roles, announcement and sign-up policy, all stored in Firestore. */
export const AdminView: React.FC = () => {
  const { user, isFirebase } = useAuth();
  const isAdmin = isUserAdmin(user);

  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [usersError, setUsersError] = useState<'permission' | 'other' | null>(null);
  const [config, setConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [search, setSearch] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  // Announcement draft (saved with the button)
  const [annEnabled, setAnnEnabled] = useState(false);
  const [annMessage, setAnnMessage] = useState('');
  const [annType, setAnnType] = useState<AnnouncementType>('info');
  const [annDirty, setAnnDirty] = useState(false);
  const [savingAnn, setSavingAnn] = useState(false);
  const [savingInvite, setSavingInvite] = useState(false);

  useEffect(() => {
    if (!isAdmin || !isFirebase) return;
    const unsubUsers = accessService.watchUsers(
      (r) => {
        setRows(r);
        setUsersError(null);
      },
      (permission) => setUsersError(permission ? 'permission' : 'other')
    );
    const unsubCfg = accessService.watchConfig(setConfig);
    return () => {
      unsubUsers();
      unsubCfg();
    };
  }, [isAdmin, isFirebase]);

  // Load the saved announcement into the form until the admin starts editing
  useEffect(() => {
    if (annDirty) return;
    setAnnEnabled(config.announcement.enabled);
    setAnnMessage(config.announcement.message);
    setAnnType(config.announcement.type);
  }, [config, annDirty]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(id);
  }, [notice]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || []).filter((r) => !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q));
  }, [rows, search]);
  const pending = (rows || []).filter((r) => r.status === 'pending');
  const counts = useMemo(() => {
    const list = rows || [];
    const weekAgo = Date.now() - 7 * 86400000;
    return {
      total: list.length,
      active7d: list.filter((r) => r.lastActiveAt && new Date(r.lastActiveAt).getTime() > weekAgo).length,
      admins: list.filter((r) => r.role === 'admin').length,
      blocked: list.filter((r) => r.status === 'blocked').length,
    };
  }, [rows]);

  if (!isAdmin) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6">
        <div className="w-14 h-14 rounded-[18px] bg-expense/10 flex items-center justify-center text-expense mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-ink mb-1">Restricted</h2>
        <p className="text-ink-soft max-w-md text-sm">Only admins can open the Admin Console.</p>
      </div>
    );
  }

  const run = async (uid: string, fn: () => Promise<void>, done: string) => {
    setBusyUid(uid);
    try {
      await fn();
      setNotice({ text: done });
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not save the change', error: true });
    } finally {
      setBusyUid(null);
      setConfirmBlock(null);
    }
  };

  const saveAnnouncement = async () => {
    setSavingAnn(true);
    try {
      const now = new Date().toISOString();
      const changedText = annMessage.trim() !== config.announcement.message.trim();
      await accessService.saveConfig({
        announcement: {
          // A new id re-shows the banner to users who dismissed the previous message
          id: changedText || !config.announcement.id ? `ann_${Date.now()}` : config.announcement.id,
          enabled: annEnabled && Boolean(annMessage.trim()),
          message: annMessage.trim(),
          type: annType,
          updatedAt: now,
        },
      });
      setAnnDirty(false);
      setNotice({ text: annEnabled && annMessage.trim() ? 'Announcement is live' : 'Announcement turned off' });
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not save the announcement', error: true });
    } finally {
      setSavingAnn(false);
    }
  };

  const setInviteOnly = async (value: boolean) => {
    setSavingInvite(true);
    try {
      await accessService.saveConfig({ inviteOnly: value });
      setNotice({ text: value ? 'New users now need approval' : 'Anyone can sign up again' });
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not save the setting', error: true });
    } finally {
      setSavingInvite(false);
    }
  };

  const badge = (r: AdminUserRow) => {
    if (r.status === 'blocked') return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-expense/10 text-expense">Blocked</span>;
    if (r.status === 'pending') return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-warn/10 text-warn">Waiting</span>;
    if (r.role === 'admin') return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent/10 text-accent">Admin</span>;
    return null;
  };

  const rulesMissing = usersError === 'permission';

  return (
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-12 min-w-0">
      <h2 className="sr-only">Admin console</h2>

      {notice && (
        <div
          role="status"
          className={`fixed z-50 bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-full text-[13px] font-medium shadow-lg ${
            notice.error ? 'bg-expense text-white' : 'bg-ink text-paper'
          }`}
        >
          {notice.text}
        </div>
      )}

      {!isFirebase && (
        <div className="rounded-panel bg-warn/10 text-warn p-4 text-[13px]">
          The Admin Console needs Firebase. This session runs without it, so there is nothing to manage here.
        </div>
      )}

      {rulesMissing && (
        <div className="rounded-panel bg-warn/10 p-4 sm:p-5 space-y-1.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-warn">
            <AlertTriangle className="w-4 h-4" />
            Firestore rules are not published yet
          </p>
          <p className="text-[13px] text-ink-soft">
            Copy <code className="font-mono text-ink">firestore.rules</code> from the project into Firebase Console →
            Firestore Database → Rules, then press Publish. The user list, approvals and the announcement work after that.
          </p>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Users', value: counts.total },
          { label: 'Active this week', value: counts.active7d },
          { label: 'Waiting for approval', value: pending.length, warn: pending.length > 0 },
          { label: 'Blocked', value: counts.blocked },
        ].map((s) => (
          <div key={s.label} className="rounded-panel bg-sheet p-4 min-w-0">
            <div className={`text-2xl font-semibold tabular-nums ${s.warn ? 'text-warn' : 'text-ink'}`}>
              {rows ? s.value : '–'}
            </div>
            <div className="text-xs text-ink-soft truncate mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <div className="space-y-3 sm:space-y-4 min-w-0">
          {/* Approvals */}
          {pending.length > 0 && (
            <Section icon={UserCheck} title="Waiting for approval" aside={<span className="text-xs font-semibold text-warn">{pending.length}</span>}>
              <div className="divide-y divide-rule">
                {pending.map((r) => (
                  <div key={r.uid} className="py-3 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[10rem]">
                      <div className="text-[13px] font-semibold text-ink truncate">{r.name}</div>
                      <div className="text-xs text-ink-soft truncate">
                        {r.email} · signed up {timeAgo(r.createdAt)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyUid === r.uid}
                        onClick={() => run(r.uid, () => accessService.setAccess(r.uid, { status: 'blocked' }), `${r.name} blocked`)}
                        className={PAGE_BTN_SECONDARY}
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        disabled={busyUid === r.uid}
                        onClick={() => run(r.uid, () => accessService.setAccess(r.uid, { status: 'active', role: 'user' }), `${r.name} approved`)}
                        className={PAGE_BTN_PRIMARY}
                      >
                        <Check className="w-4 h-4" />
                        Approve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Users */}
          <Section icon={Users} title="Users" aside={<span className="text-xs text-ink-soft">{counts.admins} admin{counts.admins === 1 ? '' : 's'}</span>}>
            <div className="relative mb-2">
              <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email"
                className="w-full pl-9 pr-3 py-2 bg-ink/[0.04] border border-rule rounded-control text-[13px] text-ink focus:outline-none focus:border-ink/40"
              />
            </div>
            {!rows && !usersError && <p className="py-6 text-center text-[13px] text-ink-soft">Loading users…</p>}
            {usersError === 'other' && <p className="py-6 text-center text-[13px] text-expense">Could not load users. Check the connection.</p>}
            {rows && filtered.length === 0 && (
              <p className="py-6 text-center text-[13px] text-ink-soft">
                {rows.length === 0 ? 'No users yet. People appear here after they open the app.' : 'No user matches your search.'}
              </p>
            )}
            <div className="divide-y divide-rule">
              {filtered.map((r) => {
                const isSelf = r.uid === user?.id;
                const locked = isSelf || isPrimaryAdminEmail(r.email);
                const busy = busyUid === r.uid;
                return (
                  <div key={r.uid} className="py-3 space-y-2">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-full bg-accent/10 text-accent flex items-center justify-center text-sm font-semibold shrink-0">
                        {(r.name || r.email || '?').trim().charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-semibold text-ink truncate">{r.name}</span>
                          {isSelf && <span className="text-[11px] text-ink-soft">(you)</span>}
                          {badge(r)}
                        </div>
                        <div className="text-xs text-ink-soft truncate">{r.email || r.uid}</div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-soft">
                          <span>Active {timeAgo(r.lastActiveAt)}</span>
                          {r.platform && <span>{r.platform}</span>}
                          {r.sheetConnected && (
                            <span className="inline-flex items-center gap-1">
                              <FileSpreadsheet className="w-3 h-3" />
                              Sheet
                            </span>
                          )}
                          {r.appVersion && <span>Build {r.appVersion}</span>}
                          {r.createdAt && <span>Joined {formatDate(localDateOfTimestamp(r.createdAt))}</span>}
                        </div>
                      </div>
                    </div>
                    {!locked && (
                      <div className="flex flex-wrap justify-end gap-2 pl-12">
                        {confirmBlock === r.uid ? (
                          <>
                            <span className="text-xs text-ink-soft self-center mr-auto">They lose access to the app and their data.</span>
                            <button type="button" onClick={() => setConfirmBlock(null)} className={PAGE_BTN_SECONDARY}>
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => run(r.uid, () => accessService.setAccess(r.uid, { status: 'blocked' }), `${r.name} blocked`)}
                              className={`${PAGE_BTN_PRIMARY} !bg-expense !text-white`}
                            >
                              Block
                            </button>
                          </>
                        ) : (
                          <>
                            {r.status === 'active' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    r.uid,
                                    () => accessService.setAccess(r.uid, { role: r.role === 'admin' ? 'user' : 'admin' }),
                                    r.role === 'admin' ? `${r.name} is no longer an admin` : `${r.name} is now an admin`
                                  )
                                }
                                className={PAGE_BTN_SECONDARY}
                              >
                                {r.role === 'admin' ? <ShieldOff className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                                {r.role === 'admin' ? 'Remove admin' : 'Make admin'}
                              </button>
                            )}
                            {r.status === 'blocked' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => run(r.uid, () => accessService.setAccess(r.uid, { status: 'active' }), `${r.name} unblocked`)}
                                className={PAGE_BTN_SECONDARY}
                              >
                                <Check className="w-4 h-4" />
                                Unblock
                              </button>
                            ) : (
                              r.status !== 'pending' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmBlock(r.uid)}
                                  className={`${PAGE_BTN_SECONDARY} hover:!text-expense`}
                                >
                                  <Ban className="w-4 h-4" />
                                  Block
                                </button>
                              )
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="pt-2 text-[11px] text-ink-soft">
              Admins never see balances, transactions or investments. Deleting a sign-in account is done in Firebase
              Console → Authentication.
            </p>
          </Section>
        </div>

        <div className="space-y-3 sm:space-y-4 min-w-0">
          {/* Announcement */}
          <Section
            icon={Megaphone}
            title="Announcement"
            aside={
              <span className={`text-xs font-semibold ${config.announcement.enabled ? 'text-income' : 'text-ink-soft'}`}>
                {config.announcement.enabled ? 'Live' : 'Off'}
              </span>
            }
          >
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 text-[13px] text-ink">
                Show to all users
                <Toggle
                  label="Show announcement"
                  checked={annEnabled}
                  onChange={(v) => {
                    setAnnEnabled(v);
                    setAnnDirty(true);
                  }}
                />
              </label>
              <textarea
                rows={3}
                value={annMessage}
                onChange={(e) => {
                  setAnnMessage(e.target.value);
                  setAnnDirty(true);
                }}
                maxLength={280}
                placeholder="Sheet sync maintenance on Sunday at 02:00 WIB"
                className="w-full p-3 bg-ink/[0.04] border border-rule rounded-control text-[13px] text-ink focus:outline-none focus:border-ink/40 resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {ANN_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAnnType(t.id);
                      setAnnDirty(true);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                      annType === t.id ? 'border-ink text-ink' : 'border-rule text-ink-soft'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={saveAnnouncement}
                disabled={savingAnn || !annDirty || rulesMissing}
                className={`${PAGE_BTN_PRIMARY} w-full`}
              >
                {savingAnn ? 'Saving…' : annDirty ? 'Save announcement' : 'Saved'}
              </button>
            </div>
          </Section>

          {/* Sign-up policy */}
          <Section icon={UserCheck} title="New users">
            <label className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[13px] text-ink font-medium">Require approval</span>
                <span className="block text-xs text-ink-soft mt-0.5">
                  New sign-ups wait on a "Waiting for approval" screen until you approve them here.
                </span>
              </span>
              <Toggle
                label="Require approval"
                checked={config.inviteOnly}
                disabled={savingInvite || rulesMissing}
                onChange={setInviteOnly}
              />
            </label>
          </Section>
        </div>
      </div>
    </div>
  );
};
