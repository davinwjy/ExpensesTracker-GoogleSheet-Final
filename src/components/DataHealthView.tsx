import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cloud,
  CloudOff,
  Database,
  HardDrive,
  Info,
  RefreshCw,
  Smartphone,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { appsScriptService } from '../lib/appsScriptService';
import { getGeminiApiKey } from '../lib/geminiDirect';
import { isNativeAndroid } from '../lib/nativeBridge';
import { BUILD_SHA, BUILD_TIME } from '../lib/buildInfo';
import { categoryUsage } from '../lib/categoryUsage';
import { formatDate, formatIdr, isTransactionLocked, hideDigits } from '../lib/formatters';
import { firestoreService } from '../lib/firestoreService';
import { getIdrRate, hasLiveRate, portfolioCurrencies } from '../lib/currency';
import { PAGE_ACTIONS, PAGE_BTN_ICON, PAGE_BTN_PRIMARY, PAGE_BTN_SECONDARY } from '../lib/ui';
import type { Transaction } from '../types';

const isLiability = (type: string) => type === 'credit_card' || type === 'paylater';

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 'Unknown';
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function localStorageBytes(): number {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      total += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function buildLabel(): string {
  if (!BUILD_TIME) return BUILD_SHA === 'local' ? 'Local development' : BUILD_SHA;
  try {
    const when = new Date(BUILD_TIME).toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${BUILD_SHA} · ${when}`;
  } catch {
    return 'Unknown';
  }
}

type CheckStatus = 'ok' | 'warn';

interface HealthCheck {
  id: string;
  label: string;
  okText: string;
  status: CheckStatus;
  count: number;
  hint: string;
  items: Array<{ key: string; title: string; meta: string; sensitive?: boolean; tx?: Transaction; dupSignature?: string }>;
  /** How many findings the user hid (duplicates marked as not a duplicate). */
  hidden?: number;
}

const dupSignature = (group: Transaction[]) => group.map((t) => t.id).sort().join(',');
const dismissedKey = (uid?: string) => `wealthtrack_dismissed_duplicates_${uid || 'local'}`;

function readDismissed(uid?: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(dismissedKey(uid)) || '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
    <span className="text-ink-soft">{label}</span>
    <span className="text-ink font-medium text-right min-w-0 truncate">{children}</span>
  </div>
);

const StatusDot: React.FC<{ ok: boolean }> = ({ ok }) => (
  <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${ok ? 'bg-income' : 'bg-warn'}`} />
);

const Card: React.FC<{ icon: React.ElementType; title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  icon: Icon,
  title,
  aside,
  children,
}) => (
  <section className="rounded-panel bg-sheet p-4 sm:p-5 min-w-0">
    <div className="flex items-center justify-between gap-3 mb-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon className="w-4 h-4 text-ink-soft" />
        {title}
      </h3>
      {aside}
    </div>
    {children}
  </section>
);

/** Every user's own sync status, data health checks, app info and maintenance tools. */
export const DataHealthView: React.FC = () => {
  const { user } = useAuth();
  const {
    accounts,
    transactions,
    investments,
    budgets,
    customCategories,
    isPrivacyMode,
    isOnline,
    isSyncing,
    pendingSyncCount,
    triggerManualSync,
    isAppsScriptConnected,
    isAppsScriptSyncing,
    syncAppsScriptNow,
    usdIdrRate,
    rateSource,
    rateLastUpdated,
    isRateAutoUpdate,
    isRateFetching,
    fetchLatestRate,
    setEditingTransaction,
    setIsAddExpenseOpen,
  } = useFinance();

  const [tick, setTick] = useState(0); // re-reads queue sizes and storage
  const [openCheck, setOpenCheck] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearMsg, setClearMsg] = useState('');

  // Duplicate groups the user marked as "not a duplicate". Kept on the device and on the
  // account, so the mark follows the user to other devices.
  const [dismissedDups, setDismissedDups] = useState<string[]>(() => readDismissed(user?.id));
  useEffect(() => {
    setDismissedDups(readDismissed(user?.id));
    if (!user?.id) return;
    let alive = true;
    firestoreService.getUserDismissedDuplicates(user.id).then((remote) => {
      if (!alive || remote.length === 0) return;
      setDismissedDups((local) => {
        const merged = [...new Set([...local, ...remote])];
        try {
          localStorage.setItem(dismissedKey(user.id), JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
    });
    return () => {
      alive = false;
    };
  }, [user?.id]);

  const saveDismissed = useCallback(
    (next: string[]) => {
      setDismissedDups(next);
      try {
        localStorage.setItem(dismissedKey(user?.id), JSON.stringify(next));
      } catch {
        // ignore
      }
      if (user?.id) firestoreService.saveUserDismissedDuplicates(user.id, next).catch(() => undefined);
    },
    [user?.id]
  );

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 5000);
    return () => window.clearInterval(id);
  }, []);

  const sheetQueue = useMemo(() => appsScriptService.getPendingCount(), [tick, isAppsScriptSyncing]);
  const storageBytes = useMemo(() => localStorageBytes(), [tick]);
  const hasGeminiKey = useMemo(() => Boolean(getGeminiApiKey()), [tick]);
  const lastSheetsSync = useMemo(() => {
    try {
      return localStorage.getItem('wealthtrack_sheets_last_sync');
    } catch {
      return null;
    }
  }, [tick, isAppsScriptSyncing]);

  const isStandalone =
    typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
  const platform = isNativeAndroid() ? 'Android app' : isStandalone ? 'Installed web app' : 'Web browser';
  const busy = isSyncing || isAppsScriptSyncing;

  const syncNow = useCallback(async () => {
    if (isAppsScriptConnected) await syncAppsScriptNow();
    else await triggerManualSync();
    setTick((t) => t + 1);
  }, [isAppsScriptConnected, syncAppsScriptNow, triggerManualSync]);

  const checks = useMemo<HealthCheck[]>(() => {
    const accountIds = new Set(accounts.map((a) => a.id));
    const accountName = (id?: string) => accounts.find((a) => a.id === id)?.name || 'Unknown account';
    const invIds = new Set(investments.map((i) => i.id));
    const txMeta = (tx: Transaction) => `${formatDate(tx.date)} · ${formatIdr(tx.amount)}`;
    const txTitle = (tx: Transaction) => tx.notes?.trim() || tx.category || tx.type;

    // 1. Transactions pointing at an account or investment that no longer exists
    const orphans = transactions.filter(
      (tx) =>
        !accountIds.has(tx.accountId) ||
        (tx.type === 'transfer' && tx.toAccountId && !accountIds.has(tx.toAccountId)) ||
        (tx.type === 'bank_to_investment' && tx.toInvestmentId && !invIds.has(tx.toInvestmentId))
    );

    // 2. Possible duplicates: same type, date, amount, account and category
    const groups = new Map<string, Transaction[]>();
    transactions.forEach((tx) => {
      const key = [tx.type, tx.date, Math.round(Number(tx.amount) || 0), tx.accountId, (tx.category || '').toLowerCase()].join('|');
      const list = groups.get(key);
      if (list) list.push(tx);
      else groups.set(key, [tx]);
    });
    // A group stays hidden only while it holds exactly the transactions that were marked;
    // a new look-alike entry brings it back.
    const dismissed = new Set(dismissedDups);
    const allDupGroups = [...groups.values()].filter((g) => g.length > 1);
    const dupGroups = allDupGroups
      .filter((g) => !dismissed.has(dupSignature(g)))
      .sort((a, b) => (a[0].date < b[0].date ? 1 : -1));
    const hiddenDups = allDupGroups.length - dupGroups.length;

    // 3. Custom categories with no transactions
    const used = new Set(categoryUsage(transactions).map((u) => `${u.kind}|${u.name.toLowerCase()}`));
    const unusedCats = customCategories.filter((c) => !used.has(`${c.type}|${c.name.trim().toLowerCase()}`));

    // 4. Credit cards / PayLater without a due date (the Bills & Debt card needs it)
    const noDue = accounts.filter((a) => isLiability(a.type) && !(Number(a.dueDate) >= 1));

    // 5. Bank or cash accounts below zero
    const negative = accounts.filter((a) => !isLiability(a.type) && (Number(a.balance) || 0) < 0);

    return [
      {
        id: 'orphans',
        label: 'Transactions without an account',
        okText: 'Every transaction has its account',
        status: orphans.length ? 'warn' : 'ok',
        count: orphans.length,
        hint: 'The account or holding was deleted. Edit them to pick another account.',
        items: orphans.slice(0, 20).map((tx) => ({ key: tx.id, title: txTitle(tx), meta: `${txMeta(tx)} · ${accountName(tx.accountId)}`, tx })),
      },
      {
        id: 'duplicates',
        label: 'Possible duplicates',
        okText: 'No duplicate transactions',
        status: dupGroups.length ? 'warn' : 'ok',
        count: dupGroups.length,
        hint: 'Same date, amount, account and category. Delete the extra entry, or mark it as not a duplicate if both are real.',
        hidden: hiddenDups,
        items: dupGroups.slice(0, 20).map((g) => ({
          key: g[0].id,
          title: `${txTitle(g[0])} ×${g.length}`,
          meta: `${txMeta(g[0])} · ${accountName(g[0].accountId)}`,
          tx: g[0],
          dupSignature: dupSignature(g),
        })),
      },
      {
        id: 'unused-categories',
        label: 'Unused custom categories',
        okText: 'All custom categories are in use',
        status: unusedCats.length ? 'warn' : 'ok',
        count: unusedCats.length,
        hint: 'No transaction uses them yet. Delete them in Categories if you no longer need them.',
        items: unusedCats.map((c) => ({ key: c.id, title: c.name, meta: c.type === 'income' ? 'Income' : 'Expense' })),
      },
      {
        id: 'no-due-date',
        label: 'Cards without a due date',
        okText: 'All cards have a due date',
        status: noDue.length ? 'warn' : 'ok',
        count: noDue.length,
        hint: 'Set a due date on these accounts so the Bills & Debt card can remind you.',
        items: noDue.map((a) => ({ key: a.id, title: a.name, meta: a.type === 'paylater' ? 'PayLater' : 'Credit card' })),
      },
      {
        id: 'negative',
        label: 'Negative balances',
        okText: 'No bank or cash account below zero',
        status: negative.length ? 'warn' : 'ok',
        count: negative.length,
        hint: 'Usually a missing income or transfer. Use Cocokkan on the account to fix the balance.',
        items: negative.map((a) => ({ key: a.id, title: a.name, meta: formatIdr(Number(a.balance) || 0), sensitive: true })),
      },
    ];
  }, [accounts, transactions, investments, customCategories, dismissedDups]);

  const issueCount = checks.filter((c) => c.status === 'warn').length;
  const syncOk = isOnline && sheetQueue === 0 && pendingSyncCount === 0;

  const clearAppCache = async () => {
    setConfirmClear(false);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
      }
      setClearMsg('Cache cleared. Reloading…');
      window.setTimeout(() => window.location.reload(), 700);
    } catch {
      setClearMsg('Could not clear the cache on this device.');
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-12 min-w-0">
      <h2 className="sr-only">Data and sync</h2>

      {/* Header: overall status + actions */}
      <div className="space-y-2.5 min-w-0">
        <span className="flex items-center gap-2 text-[13px] text-ink-soft">
          <StatusDot ok={issueCount === 0 && syncOk} />
          {issueCount === 0 && syncOk
            ? 'Everything looks good'
            : [
                !syncOk ? 'sync needs attention' : '',
                issueCount ? `${issueCount} data check${issueCount === 1 ? '' : 's'} to review` : '',
              ]
                .filter(Boolean)
                .join(' · ')
                .replace(/^./, (c) => c.toUpperCase())}
        </span>
        <div className={`${PAGE_ACTIONS} grid-cols-2`}>
          <button type="button" onClick={() => setTick((t) => t + 1)} className={PAGE_BTN_SECONDARY}>
            <Activity className={PAGE_BTN_ICON} />
            Re-check
          </button>
          <button type="button" onClick={syncNow} disabled={busy || !isOnline} className={PAGE_BTN_PRIMARY}>
            <RefreshCw className={`${PAGE_BTN_ICON} ${busy ? 'animate-spin' : ''}`} />
            {busy ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        {/* Sync */}
        <Card
          icon={isOnline ? Cloud : CloudOff}
          title="Sync"
          aside={
            <span className={`text-xs font-semibold ${syncOk ? 'text-income' : 'text-warn'}`}>
              {syncOk ? 'Up to date' : isOnline ? 'Pending' : 'Offline'}
            </span>
          }
        >
          <div className="divide-y divide-rule">
            <Row label="Connection">
              <span className="inline-flex items-center gap-1.5">
                <StatusDot ok={isOnline} />
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </Row>
            <Row label="Google Sheet">{isAppsScriptConnected ? 'Connected' : 'Not connected'}</Row>
            <Row label="Waiting to send to Sheet">
              <span className={sheetQueue > 0 ? 'text-warn' : ''}>
                {sheetQueue} change{sheetQueue === 1 ? '' : 's'}
              </span>
            </Row>
            <Row label="Saved offline, not synced">
              <span className={pendingSyncCount > 0 ? 'text-warn' : ''}>
                {pendingSyncCount} change{pendingSyncCount === 1 ? '' : 's'}
              </span>
            </Row>
            {lastSheetsSync && <Row label="Last full sync">{timeAgo(lastSheetsSync)}</Row>}
          </div>
        </Card>

        {/* Data health */}
        <Card
          icon={Database}
          title="Data health"
          aside={
            <span className={`text-xs font-semibold ${issueCount ? 'text-warn' : 'text-income'}`}>
              {issueCount ? `${issueCount} to review` : 'All clear'}
            </span>
          }
        >
          <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-2 mb-2">
            {[
              { label: 'Accounts', value: accounts.length },
              { label: 'Transactions', value: transactions.length },
              { label: 'Holdings', value: investments.length },
              { label: 'Budgets', value: budgets.length },
            ].map((s) => (
              <div key={s.label} className="rounded-control bg-ink/[0.04] px-2 py-2 text-center min-w-0">
                <div className="text-base font-semibold text-ink tabular-nums">{s.value}</div>
                <div className="text-[11px] text-ink-soft truncate">{s.label}</div>
              </div>
            ))}
          </div>
          <div className="divide-y divide-rule">
            {checks.map((c) => {
              const canOpen = c.status === 'warn' && c.items.length > 0;
              const open = canOpen && openCheck === c.id;
              return (
                <div key={c.id}>
                  <button
                    type="button"
                    onClick={() => canOpen && setOpenCheck(open ? null : c.id)}
                    className={`w-full flex items-center gap-2.5 py-2.5 text-left text-[13px] ${canOpen ? 'cursor-pointer' : 'cursor-default'}`}
                    aria-expanded={canOpen ? open : undefined}
                  >
                    {c.status === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 text-income shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-warn shrink-0" />
                    )}
                    <span className={`flex-1 min-w-0 ${c.status === 'ok' ? 'text-ink-soft' : 'text-ink font-medium'}`}>
                      {c.status === 'ok' ? c.okText : c.label}
                    </span>
                    {c.status === 'warn' && (
                      <span className="text-xs font-semibold text-warn tabular-nums">{c.count}</span>
                    )}
                    {canOpen && (
                      <ChevronDown className={`w-4 h-4 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} />
                    )}
                  </button>
                  {!!c.hidden && !open && (
                    <p className="-mt-1 pb-2.5 pl-6.5 text-xs text-ink-soft">
                      {c.hidden} marked as not a duplicate ·{' '}
                      <button
                        type="button"
                        onClick={() => saveDismissed([])}
                        className="font-semibold text-ink-soft underline underline-offset-2 hover:text-ink cursor-pointer"
                      >
                        Show again
                      </button>
                    </p>
                  )}
                  {open && (
                    <div className="pb-3 pl-6.5 space-y-1.5">
                      <p className="text-xs text-ink-soft">{c.hint}</p>
                      {c.items.map((it) => {
                        const editable =
                          it.tx &&
                          !isTransactionLocked(it.tx, accounts).locked &&
                          (it.tx.type === 'expense' || it.tx.type === 'income' || it.tx.type === 'cc_debt');
                        const body = (
                          <>
                            <span className="block text-[13px] text-ink truncate">{it.title}</span>
                            <span className="block text-xs text-ink-soft truncate">{it.sensitive ? hideDigits(it.meta, isPrivacyMode) : it.meta}</span>
                          </>
                        );
                        const main = editable ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTransaction(it.tx!);
                              setIsAddExpenseOpen(true);
                            }}
                            className="flex-1 min-w-0 text-left px-3 py-2 cursor-pointer hover:bg-ink/[0.03] rounded-control"
                          >
                            {body}
                          </button>
                        ) : (
                          <div className="flex-1 min-w-0 px-3 py-2">{body}</div>
                        );
                        return (
                          <div key={it.key} className="flex items-center gap-1 rounded-control bg-ink/[0.04] pr-1.5">
                            {main}
                            {it.dupSignature && (
                              <button
                                type="button"
                                onClick={() => saveDismissed([...dismissedDups, it.dupSignature!])}
                                className="shrink-0 px-2.5 py-1.5 rounded-control text-xs font-semibold text-ink-soft hover:text-ink hover:bg-ink/[0.06] cursor-pointer whitespace-nowrap"
                              >
                                Not a duplicate
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {!!c.hidden && (
                        <p className="pt-1 text-xs text-ink-soft">
                          {c.hidden} marked as not a duplicate ·{' '}
                          <button
                            type="button"
                            onClick={() => saveDismissed([])}
                            className="font-semibold underline underline-offset-2 hover:text-ink cursor-pointer"
                          >
                            Show again
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* App info */}
        <Card icon={Info} title="App">
          <div className="divide-y divide-rule">
            <Row label="Build">{buildLabel()}</Row>
            <Row label="Running as">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-ink-soft" />
                {platform}
              </span>
            </Row>
            <Row label="Signed in as">{user?.email}</Row>
            <Row label="AI Scan">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-ink-soft" />
                {hasGeminiKey ? 'Gemini key set' : 'On-device only'}
              </span>
            </Row>
            <div className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
              <div className="min-w-0">
                <div className="text-ink-soft">USD/IDR rate</div>
                <div className="text-xs text-ink-soft truncate">
                  {rateSource} · {timeAgo(rateLastUpdated)}
                  {isRateAutoUpdate ? ' · auto' : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-ink font-medium tabular-nums">{formatIdr(usdIdrRate)}</span>
                <button
                  type="button"
                  onClick={() => fetchLatestRate()}
                  disabled={isRateFetching || !isOnline}
                  className="p-1.5 rounded-full text-ink-soft hover:bg-ink/[0.06] disabled:opacity-40 cursor-pointer"
                  aria-label="Update rate"
                  title="Update rate"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRateFetching ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            {/* Other currencies held in the portfolio: same source, time and sync as USD */}
            {portfolioCurrencies(investments)
              .filter((code) => code !== 'USD')
              .map((code) => (
                <div key={code} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                  <div className="min-w-0">
                    <div className="text-ink-soft">{code}/IDR rate</div>
                    <div className="text-xs text-ink-soft truncate">
                      {hasLiveRate(code)
                        ? `${rateSource} · ${timeAgo(rateLastUpdated)}${isRateAutoUpdate ? ' · auto' : ''}`
                        : 'Estimate until rates sync'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-ink font-medium tabular-nums">{formatIdr(getIdrRate(code, usdIdrRate))}</span>
                    {/* One sync refreshes every currency, so each row offers it */}
                    <button
                      type="button"
                      onClick={() => fetchLatestRate()}
                      disabled={isRateFetching || !isOnline}
                      className="p-1.5 rounded-full text-ink-soft hover:bg-ink/[0.06] disabled:opacity-40 cursor-pointer"
                      aria-label={`Update ${code} rate`}
                      title="Update rate"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRateFetching ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </Card>

        {/* Maintenance */}
        <Card icon={Wrench} title="Maintenance">
          <div className="divide-y divide-rule">
            <Row label="Data stored on this device">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-ink-soft" />
                {formatBytes(storageBytes)}
              </span>
            </Row>
            <div className="py-2.5 space-y-2">
              <p className="text-xs text-ink-soft">
                Clearing the app cache forces the newest version to load. Your transactions and settings are not
                touched.
              </p>
              {confirmClear ? (
                <div className="flex gap-2">
                  <button type="button" onClick={clearAppCache} className={`${PAGE_BTN_PRIMARY} flex-1`}>
                    Clear and reload
                  </button>
                  <button type="button" onClick={() => setConfirmClear(false)} className={`${PAGE_BTN_SECONDARY} flex-1`}>
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setConfirmClear(true)} className={`${PAGE_BTN_SECONDARY} flex-1`}>
                    Clear app cache
                  </button>
                  <button type="button" onClick={() => window.location.reload()} className={`${PAGE_BTN_SECONDARY} flex-1`}>
                    Reload app
                  </button>
                </div>
              )}
              {clearMsg && <p className="text-xs text-ink-soft">{clearMsg}</p>}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
