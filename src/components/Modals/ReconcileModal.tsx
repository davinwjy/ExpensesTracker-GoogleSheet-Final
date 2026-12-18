import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, Plus, Scale, Trash2, Wand2, X } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { formatDate, formatIdr, formatMasked, getLocalDateString, isTransactionLocked } from '../../lib/formatters';
import {
  ADJUSTMENT_CATEGORY,
  adjustmentFor,
  balanceEffect,
  findSuspects,
  getReconcileRecords,
  isLiabilityAccount,
  parseRealBalance,
  saveReconcileRecord,
  transactionsSince,
  type SuspectReason,
} from '../../lib/reconcile';
import { SheetGrabber } from '../SheetGrabber';
import { useBackClose } from '../../lib/backStack';

interface ReconcileModalProps {
  accountId: string | null;
  onClose: () => void;
}

const REASON_TEXT: Record<SuspectReason, string> = {
  double: 'Kemungkinan tercatat dua kali',
  exact: 'Nominalnya sama persis dengan selisih',
  typo: 'Kemungkinan salah ketik nominal',
};

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return getLocalDateString(d);
};

export const ReconcileModal: React.FC<ReconcileModalProps> = ({ accountId, onClose }) => {
  const {
    accounts,
    transactions,
    isPrivacyMode,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    setIsAddExpenseOpen,
  } = useFinance();

  const account = accounts.find((a) => a.id === accountId) || null;
  const [realInput, setRealInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [matched, setMatched] = useState(false);

  useEffect(() => {
    setRealInput('');
    setError('');
    setBusyId(null);
    setConfirmDeleteId(null);
    setMatched(false);
  }, [accountId]);

  useBackClose(accountId !== null, onClose);

  const record = accountId ? getReconcileRecords()[accountId] : undefined;
  const realBalance = parseRealBalance(realInput);
  const diff = account && realBalance !== null ? Math.round(realBalance - account.balance) : null;

  const sinceDate = record?.date || daysAgo(14);
  // Look for causes only among entries that can still be fixed: since the last match
  // (or the last 60 days) and not locked by a closed card statement.
  const suspectSince = record?.date || daysAgo(60);
  const suspects = useMemo(() => {
    if (!account || realBalance === null) return [];
    const pool = transactions.filter(
      (tx) => String(tx.date).slice(0, 10) >= suspectSince && !isTransactionLocked(tx, accounts).locked
    );
    return findSuspects(account, realBalance, pool, 3);
  }, [account, accounts, realBalance, transactions, suspectSince]);
  const recent = useMemo(
    () => (account ? transactionsSince(account, transactions, sinceDate) : []),
    [account, transactions, sinceDate]
  );

  // Record a successful match once the numbers agree.
  useEffect(() => {
    if (account && diff === 0 && !matched) {
      saveReconcileRecord(account.id, getLocalDateString());
      setMatched(true);
    }
  }, [account, diff, matched]);

  if (!accountId || !account) return null;

  const liability = isLiabilityAccount(account.type);
  const money = (v: number) => formatMasked(v, 'IDR', isPrivacyMode);
  const blur = isPrivacyMode ? 'privacy-blur' : '';
  const adjustment = realBalance !== null ? adjustmentFor(account, realBalance) : null;

  // Plain-language hint about what the gap usually means.
  let hint = '';
  if (diff !== null && diff !== 0) {
    const appHigher = diff < 0;
    if (liability) {
      hint =
        diff > 0
          ? 'Tagihan asli lebih besar: mungkin ada transaksi kartu yang belum dicatat, atau ada pembayaran yang tercatat dua kali.'
          : 'Tagihan asli lebih kecil: mungkin ada pembayaran tagihan atau refund yang belum dicatat.';
    } else {
      hint = appHigher
        ? 'Saldo asli lebih kecil: biasanya ada pengeluaran yang lupa dicatat (biaya admin, transfer, belanja), atau pemasukan yang tercatat dua kali.'
        : 'Saldo asli lebih besar: biasanya ada pemasukan yang belum dicatat (gaji, bunga, cashback, refund), atau pengeluaran yang tercatat dua kali.';
    }
  }

  const run = async (id: string, fn: () => Promise<void>) => {
    setError('');
    setBusyId(id);
    try {
      await fn();
      setConfirmDeleteId(null);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan perubahan');
    } finally {
      setBusyId(null);
    }
  };

  const applyAdjustment = () =>
    adjustment &&
    run('adjust', async () => {
      await addTransaction({
        type: adjustment.type,
        amount: adjustment.amount,
        accountId: account.id,
        category: ADJUSTMENT_CATEGORY,
        date: getLocalDateString(),
        notes: 'Rekonsiliasi saldo',
        idempotencyKey: `reconcile_${account.id}_${Date.now()}`,
      });
    });

  const openAddTransaction = () => {
    onClose();
    setIsAddExpenseOpen(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reconcile-title"
      data-exit className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div onClick={onClose} className="fixed inset-0 bg-black/60 animate-in fade-in" />

      <div className="relative w-full max-w-md bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col max-h-[90vh] sm:max-h-[86vh] z-10 overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        <SheetGrabber />

        <div className="flex items-center justify-between px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="min-w-0">
            <h3 id="reconcile-title" className="font-serif text-xl font-bold text-ink truncate">
              Cocokkan saldo
            </h3>
            <p className="text-xs text-ink-soft truncate">{account.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 overscroll-contain">
          {/* App vs real */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-[16px] bg-ink/[0.04] min-w-0">
              <p className="text-[11px] text-ink-soft">{liability ? 'Tagihan di aplikasi' : 'Saldo di aplikasi'}</p>
              <p className={`text-base font-semibold tabular-nums truncate ${blur}`}>{money(account.balance)}</p>
            </div>
            <div className="p-3 rounded-[16px] bg-ink/[0.04] min-w-0">
              <p className="text-[11px] text-ink-soft">Terakhir dicocokkan</p>
              <p className="text-base font-semibold truncate">{record ? formatDate(record.date).replace(/^Today$/, 'Hari ini').replace(/^Yesterday$/, 'Kemarin') : 'Belum pernah'}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reconcile-real" className="text-xs font-medium text-ink">
              {liability ? 'Tagihan asli (aplikasi bank / kartu)' : 'Saldo asli di m-banking / dompet'}
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft select-none">
                Rp
              </span>
              <input
                id="reconcile-real"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                value={realInput}
                onChange={(e) => {
                  setRealInput(e.target.value);
                  setMatched(false);
                }}
                placeholder="2.450.000"
                className="w-full h-11 bg-ink/[0.04] border border-transparent focus:border-accent rounded-[14px] pl-9 pr-3 text-base font-semibold text-ink placeholder:text-ink-soft/70 focus:outline-none tabular-nums transition-colors"
              />
            </div>
            {realInput && realBalance === null && (
              <p className="text-xs text-expense">Nominal tidak dikenali. Contoh: 2.450.000 atau 2,45jt</p>
            )}
          </div>

          {error && (
            <div role="alert" className="flex items-center gap-2 p-2.5 rounded-[14px] bg-expense/10 text-expense text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {diff === 0 && (
            <div className="flex items-start gap-2.5 p-3 rounded-[16px] bg-income/10 text-income">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold">Saldo sudah cocok</p>
                <p className="opacity-90">Tanggal pencocokan disimpan, jadi lain kali cukup periksa transaksi setelah hari ini.</p>
              </div>
            </div>
          )}

          {diff !== null && diff !== 0 && (
            <>
              <div className="p-3 rounded-[16px] bg-warn/10 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-warn flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5" /> Selisih
                  </span>
                  <span className={`text-base font-bold tabular-nums text-warn ${blur}`}>
                    {diff > 0 ? '+' : '−'}
                    {money(Math.abs(diff))}
                  </span>
                </div>
                <p className="text-xs text-ink-soft leading-relaxed">{hint}</p>
              </div>

              {suspects.length > 0 && (
                <section className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-ink">Kemungkinan penyebab</h4>
                  <div className="rounded-[16px] border border-rule divide-y divide-rule">
                    {suspects.map(({ tx, reason, fixedBalance }) => {
                      const correctedAmount =
                        reason === 'typo' ? Math.abs(balanceEffect(tx, account) + diff) : 0;
                      return (
                        <div key={tx.id} className="p-2.5 space-y-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-warn/15 text-warn flex items-center justify-center shrink-0">
                              {reason === 'double' ? <Copy className="w-3.5 h-3.5" /> : reason === 'typo' ? <Wand2 className="w-3.5 h-3.5" /> : <Scale className="w-3.5 h-3.5" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-medium truncate">{tx.notes || tx.category}</p>
                              <p className="text-[11px] text-ink-soft truncate">{formatDate(tx.date)} · {tx.category}</p>
                              <p className="text-[11px] font-medium text-warn">{REASON_TEXT[reason]}</p>
                            </div>
                            <span className={`text-[13px] font-semibold tabular-nums shrink-0 ${blur}`}>
                              {money(tx.amount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            {reason === 'typo' ? (
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => run(tx.id, () => updateTransaction(tx.id, { amount: correctedAmount }))}
                                className="h-8 px-3 rounded-full bg-ink text-paper text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {busyId === tx.id ? 'Menyimpan…' : `Ubah jadi ${formatIdr(correctedAmount)}`}
                              </button>
                            ) : confirmDeleteId === tx.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-8 px-3 rounded-full bg-ink/[0.06] text-xs font-medium cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => run(tx.id, () => deleteTransaction(tx.id))}
                                  className="h-8 px-3 rounded-full bg-expense text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {busyId === tx.id ? 'Menghapus…' : 'Ya, hapus'}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tx.id)}
                                title={`Setelah dihapus, saldo jadi ${formatIdr(fixedBalance)}`}
                                className="h-8 px-3 rounded-full bg-ink/[0.06] hover:bg-ink/[0.1] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Hapus transaksi ini
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={openAddTransaction}
                  className="h-10 px-3 rounded-full bg-ink/[0.06] hover:bg-ink/[0.1] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Catat yang terlupa
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={applyAdjustment}
                  className="h-10 px-3 rounded-full bg-ink text-paper text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {busyId === 'adjust' ? 'Menyimpan…' : 'Sesuaikan saldo'}
                </button>
              </div>
              {adjustment && (
                <p className="text-[11px] text-ink-soft leading-relaxed">
                  "Sesuaikan saldo" mencatat {adjustment.type === 'expense' ? 'pengeluaran' : 'pemasukan'}{' '}
                  <span className={blur}>{formatIdr(adjustment.amount)}</span> berkategori "{ADJUSTMENT_CATEGORY}". Transaksi ini
                  tidak dihitung di grafik pengeluaran dan anggaran.
                </p>
              )}
            </>
          )}

          {/* Entries to check against the bank statement */}
          <section className="space-y-1.5 pt-1">
            <h4 className="text-xs font-semibold text-ink">
              Transaksi sejak {record ? formatDate(record.date) : '14 hari terakhir'}{' '}
              <span className="text-ink-soft font-normal">({recent.length})</span>
            </h4>
            {recent.length === 0 ? (
              <p className="text-xs text-ink-soft py-2">Belum ada transaksi di periode ini.</p>
            ) : (
              <div className="rounded-[16px] border border-rule divide-y divide-rule">
                {recent.map((tx) => {
                  const effect = balanceEffect(tx, account);
                  const up = liability ? effect < 0 : effect > 0;
                  return (
                    <div key={tx.id} className="flex items-center gap-2 px-2.5 py-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] truncate">{tx.notes || tx.category}</p>
                        <p className="text-[11px] text-ink-soft truncate">
                          {formatDate(tx.date)} · {tx.category}
                        </p>
                      </div>
                      <span className={`text-[13px] font-semibold tabular-nums shrink-0 ${up ? 'text-income' : 'text-expense'} ${blur}`}>
                        {effect > 0 ? '+' : '−'}
                        {money(Math.abs(effect))}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
