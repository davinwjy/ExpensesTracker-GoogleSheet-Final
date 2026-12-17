import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowDownRight, ArrowUpRight, Check, CopyCheck, CreditCard, SendHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { useAuth } from '../../context/AuthContext';
import { billPaymentError, formatIdr, getLocalDateString } from '../../lib/formatters';
import { parseBillPayment, parseQuickEntry } from '../../lib/quickEntry';
import { findLikelyDuplicate } from '../../lib/duplicateCheck';
import type { Transaction } from '../../types';

/** A transaction the assistant read from a sentence, editable until it is saved. */
interface Draft {
  type: 'expense' | 'income';
  amount: number;
  accountId: string;
  category: string;
  date: string;
  notes: string;
  status: 'draft' | 'saving' | 'saved' | 'cancelled';
  duplicate?: Transaction | null;
  error?: string;
}

/** A card / PayLater bill payment read from a sentence ("bayar tagihan gopaylater 50rb bca admin 2rb"). */
interface BillDraft {
  cardId: string;
  sourceAccountId: string;
  amount: number;
  adminFee: number;
  date: string;
  /** No amount was written: the amount follows the selected card's bill. */
  payFull: boolean;
  status: 'draft' | 'saving' | 'saved' | 'cancelled';
  error?: string;
}

type Message =
  | { id: number; from: 'user'; text: string }
  | { id: number; from: 'bot'; text: string; examples?: boolean }
  | { id: number; from: 'bot'; draft: Draft }
  | { id: number; from: 'bot'; bill: BillDraft };

type MessageInput = Message extends infer M ? (M extends Message ? Omit<M, 'id'> : never) : never;

const EXAMPLES = [
  'kopi 25rb gopay',
  'gaji 12jt bca',
  'andi bayar utang ke saya 50rb bca',
  'bayar tagihan paylater 50rb bca admin 2rb',
];

const greeting = (): Message => ({
  id: 0,
  from: 'bot',
  examples: true,
  text: 'Tulis transaksinya seperti chat biasa: apa, berapa, pakai akun apa. Tanggal boleh ditambah (kemarin, tgl 12).',
});

// Chat history is kept per user on this device, so closing the chat does not lose it.
const HISTORY_LIMIT = 80;
const historyKey = (userId?: string) => `wealthtrack_quick_chat_${userId || 'local'}`;

function loadHistory(userId?: string): Message[] {
  try {
    const raw = localStorage.getItem(historyKey(userId));
    const saved = raw ? (JSON.parse(raw) as Message[]) : [];
    if (!Array.isArray(saved) || saved.length === 0) return [greeting()];
    // A save that was cut off by closing the app goes back to an editable draft.
    return saved.map((m) => {
      if ('draft' in m && m.draft.status === 'saving') return { ...m, draft: { ...m.draft, status: 'draft' } };
      if ('bill' in m && m.bill.status === 'saving') return { ...m, bill: { ...m.bill, status: 'draft' } };
      return m;
    });
  } catch {
    return [greeting()];
  }
}

function saveHistory(userId: string | undefined, messages: Message[]) {
  try {
    const keep = messages.length > HISTORY_LIMIT ? [greeting(), ...messages.slice(-HISTORY_LIMIT)] : messages;
    localStorage.setItem(historyKey(userId), JSON.stringify(keep));
  } catch {
    // Storage full or unavailable: the chat still works, it just is not kept.
  }
}

const formatDay = (iso: string) => {
  if (iso === getLocalDateString()) return 'Hari ini';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

export const QuickChatSheet: React.FC = () => {
  const {
    isQuickChatOpen,
    setIsQuickChatOpen,
    accounts,
    transactions,
    expenseCategories,
    incomeCategories,
    addTransaction,
    payCreditCardBill,
    isPrivacyMode,
  } = useFinance();
  const { user } = useAuth();

  const [messages, setMessages] = useState<Message[]>(() => loadHistory(user?.id));
  const [input, setInput] = useState('');
  const nextId = useRef(1);
  const skipSaveRef = useRef(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reopen with the saved history (also when another account signs in).
  useEffect(() => {
    if (isQuickChatOpen) {
      const history = loadHistory(user?.id);
      // The save effect below runs in this same commit with the old messages; skip that one.
      skipSaveRef.current = true;
      setMessages(history);
      nextId.current = history.reduce((max, m) => Math.max(max, m.id), 0) + 1;
      setInput('');
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isQuickChatOpen, user?.id]);

  useEffect(() => {
    if (!isQuickChatOpen) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    saveHistory(user?.id, messages);
  }, [messages, isQuickChatOpen, user?.id]);

  const clearHistory = () => {
    localStorage.removeItem(historyKey(user?.id));
    setMessages([greeting()]);
    nextId.current = 1;
  };

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const accountsFor = useMemo(
    () => (type: 'expense' | 'income') =>
      type === 'expense'
        ? accounts
        : accounts.filter(
            (a) => !(a.type === 'credit_card' || a.type === 'paylater') || (Number(a.balance) || 0) > 0
          ),
    [accounts]
  );

  if (!isQuickChatOpen) return null;

  const push = (...items: MessageInput[]) =>
    setMessages((prev) => [...prev, ...items.map((m) => ({ ...m, id: nextId.current++ }) as Message)]);

  const updateDraft = (id: number, patch: Partial<Draft>) =>
    setMessages((prev) =>
      prev.map((m) => (m.id === id && 'draft' in m ? { ...m, draft: { ...m.draft, ...patch } } : m))
    );

  const updateBill = (id: number, patch: Partial<BillDraft>) =>
    setMessages((prev) =>
      prev.map((m) => (m.id === id && 'bill' in m ? { ...m, bill: { ...m.bill, ...patch } } : m))
    );

  const cardAccounts = accounts.filter((a) => a.type === 'credit_card' || a.type === 'paylater');
  const fundingAccounts = accounts.filter((a) => a.type === 'bank' || a.type === 'cash');

  const saveBill = async (id: number, bill: BillDraft) => {
    const problem = billPaymentError({
      card: accounts.find((a) => a.id === bill.cardId),
      source: accounts.find((a) => a.id === bill.sourceAccountId),
      amount: bill.amount,
      adminFee: bill.adminFee,
    });
    if (problem) {
      updateBill(id, { error: problem });
      return;
    }
    updateBill(id, { status: 'saving', error: undefined });
    try {
      await payCreditCardBill({
        creditCardAccountId: bill.cardId,
        sourceAccountId: bill.sourceAccountId,
        amountIdr: bill.amount,
        adminFee: bill.adminFee > 0 ? bill.adminFee : undefined,
        date: bill.date,
      });
      updateBill(id, { status: 'saved' });
      push({ from: 'bot', text: 'Tagihan tercatat lunas. Ada lagi?' });
    } catch (err: any) {
      updateBill(id, { status: 'draft', error: err?.message || 'Gagal membayar tagihan' });
    }
  };

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    setInput('');

    const bill = parseBillPayment(text, { accounts, expenseCategories, incomeCategories, transactions });
    if (bill) {
      if (bill.payFull && bill.cardId && !bill.amount) {
        const card = accounts.find((a) => a.id === bill.cardId);
        push({ from: 'user', text }, { from: 'bot', text: `Tagihan ${card?.name || 'kartu ini'} sudah lunas, tidak ada yang perlu dibayar.` });
        return;
      }
      if (!bill.amount) {
        push({ from: 'user', text }, { from: 'bot', text: 'Berapa yang dibayar? Misalnya "bayar tagihan gopaylater 50rb bca", atau "bayar semua tagihan gopaylater".' });
        return;
      }
      if (!bill.cardId || !bill.sourceAccountId) {
        push({ from: 'user', text }, { from: 'bot', text: 'Belum ada kartu/PayLater atau rekening bank. Tambahkan dulu di menu Accounts.' });
        return;
      }
      push(
        { from: 'user', text },
        {
          from: 'bot',
          bill: {
            cardId: bill.cardId,
            sourceAccountId: bill.sourceAccountId,
            amount: bill.amount,
            adminFee: bill.adminFee,
            date: bill.date,
            payFull: bill.payFull,
            status: 'draft',
          },
        }
      );
      return;
    }
    const r = parseQuickEntry(text, { accounts, expenseCategories, incomeCategories, transactions });
    if (!r.amount) {
      push({ from: 'user', text }, { from: 'bot', text: 'Nominalnya berapa? Tulis lagi dengan jumlahnya, misalnya "kopi 25rb gopay".' });
      return;
    }
    const validAccounts = accountsFor(r.type);
    const account = validAccounts.find((a) => a.id === r.accountId) || validAccounts[0];
    if (!account) {
      push({ from: 'user', text }, { from: 'bot', text: 'Belum ada akun. Tambahkan akun dulu di menu Accounts.' });
      return;
    }
    const cats = r.type === 'income' ? incomeCategories : expenseCategories;
    const fallbackCategory =
      r.type === 'income' && (account.type === 'credit_card' || account.type === 'paylater')
        ? 'Cashback & Refunds'
        : cats.find((c) => /other|lain/i.test(c)) || cats[0] || '';
    push(
      { from: 'user', text },
      {
        from: 'bot',
        draft: {
          type: r.type,
          amount: r.amount,
          accountId: account.id,
          category: r.category || fallbackCategory,
          date: r.date,
          notes: r.notes,
          status: 'draft',
        },
      }
    );
  };

  const save = async (id: number, draft: Draft, force = false) => {
    if (!force) {
      const dup = findLikelyDuplicate(
        { type: draft.type, amount: draft.amount, date: draft.date, notes: draft.notes, accountId: draft.accountId },
        transactions
      );
      if (dup) {
        updateDraft(id, { duplicate: dup, error: undefined });
        return;
      }
    }
    updateDraft(id, { status: 'saving', error: undefined, duplicate: null });
    try {
      await addTransaction({
        type: draft.type,
        amount: draft.amount,
        accountId: draft.accountId,
        category: draft.category,
        date: draft.date,
        notes: draft.notes,
        // "Tetap simpan" needs its own key so the exact-duplicate guard does not drop it.
        ...(force ? { idempotencyKey: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` } : {}),
      });
      updateDraft(id, { status: 'saved' });
      push({ from: 'bot', text: 'Tercatat. Ada lagi?' });
    } catch (err: any) {
      updateDraft(id, { status: 'draft', error: err?.message || 'Gagal menyimpan transaksi' });
    }
  };

  const money = (v: number) => (isPrivacyMode ? 'Rp •••••' : formatIdr(v));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-chat-title"
      className="no-pull-to-refresh fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div onClick={() => setIsQuickChatOpen(false)} className="fixed inset-0 bg-black/60 transition-opacity" />

      <div className="relative w-full max-w-md h-[85vh] sm:h-[640px] sm:max-h-[86vh] bg-sheet border-t sm:border border-rule rounded-t-panel sm:rounded-panel flex flex-col z-10 overflow-hidden animate-in slide-in-from-bottom-5 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95 text-ink">
        <div className="sm:hidden flex justify-center pt-1.5 pb-0.5 shrink-0">
          <div className="w-10 h-1 rounded-full bg-ink/15" />
        </div>

        <div className="flex items-center gap-2.5 px-4 sm:px-5 pt-3 pb-2.5 border-b border-rule shrink-0">
          <div className="w-9 h-9 rounded-full bg-hero text-on-hero flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="quick-chat-title" className="text-[15px] font-semibold text-ink truncate">
              Log via Chat
            </h3>
            <p className="text-xs text-ink-soft truncate">Ketik transaksi, cek, lalu simpan</p>
          </div>
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Hapus semua riwayat chat? Transaksi yang sudah tersimpan tidak ikut terhapus.')) clearHistory();
              }}
              aria-label="Hapus riwayat chat"
              title="Hapus riwayat chat"
              className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-expense rounded-full bg-ink/5 hover:bg-expense/10 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsQuickChatOpen(false)}
            aria-label="Tutup"
            className="w-9 h-9 flex items-center justify-center text-ink-soft hover:text-ink rounded-full bg-ink/5 hover:bg-ink/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2.5 overscroll-contain bg-paper/60">
          {messages.map((m) => {
            if (m.from === 'user') {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[80%] px-3 py-2 rounded-[18px] rounded-br-[6px] bg-ink text-paper text-[13px] leading-snug break-words">
                    {m.text}
                  </div>
                </div>
              );
            }
            if ('text' in m) {
              return (
                <div key={m.id} className="flex justify-start">
                  <div className="max-w-[85%] space-y-2">
                    <div className="px-3 py-2 rounded-[18px] rounded-bl-[6px] bg-sheet border border-rule text-[13px] leading-snug">
                      {m.text}
                    </div>
                    {m.examples && (
                      <div className="flex flex-wrap gap-1.5">
                        {EXAMPLES.map((ex) => (
                          <button
                            key={ex}
                            type="button"
                            onClick={() => send(ex)}
                            className="h-7 px-2.5 rounded-full bg-accent/10 hover:bg-accent/20 text-accent text-xs font-medium cursor-pointer transition-colors"
                          >
                            {ex}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            if ('bill' in m) {
              const b = m.bill;
              const card = accounts.find((a) => a.id === b.cardId);
              const billLocked = b.status !== 'draft';
              return (
                <div key={m.id} className="flex justify-start">
                  <div
                    className={`w-[88%] rounded-[18px] rounded-bl-[6px] bg-sheet border p-3 space-y-2.5 ${
                      b.status === 'saved' ? 'border-income/40' : 'border-rule'
                    } ${b.status === 'cancelled' ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold bg-warn/10 text-warn">
                        <CreditCard className="w-3 h-3" />
                        Bayar tagihan
                      </span>
                      {b.status === 'saved' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-income">
                          <Check className="w-3.5 h-3.5" /> Tersimpan
                        </span>
                      )}
                      {b.status === 'cancelled' && <span className="text-[11px] text-ink-soft">Dibatalkan</span>}
                    </div>

                    <div>
                      <p className="text-xl font-bold tabular-nums text-ink">{money(b.amount)}</p>
                      {b.payFull && <p className="text-[11px] font-semibold text-accent">Lunas semua tagihan</p>}
                      <p className="text-[13px] text-ink-soft">
                        {b.adminFee > 0 ? `+ admin ${money(b.adminFee)} · total ${money(b.amount + b.adminFee)}` : 'Tanpa biaya admin'}
                      </p>
                      {card && !b.payFull && (
                        <p className="text-[11px] text-ink-soft">Tagihan {card.name} sekarang: {money(Math.max(0, card.balance))}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="min-w-0">
                        <span className="block text-[10px] text-ink-soft mb-0.5">Kartu / PayLater</span>
                        <select
                          value={b.cardId}
                          disabled={billLocked}
                          onChange={(e) => {
                            const next = accounts.find((a) => a.id === e.target.value);
                            updateBill(m.id, {
                              cardId: e.target.value,
                              error: undefined,
                              ...(b.payFull ? { amount: Math.max(0, Number(next?.balance) || 0) } : {}),
                            });
                          }}
                          className="w-full h-8 bg-ink/[0.04] rounded-[10px] px-2 text-xs text-ink focus:outline-none disabled:opacity-80 cursor-pointer"
                        >
                          {cardAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="min-w-0">
                        <span className="block text-[10px] text-ink-soft mb-0.5">Bayar dari</span>
                        <select
                          value={b.sourceAccountId}
                          disabled={billLocked}
                          onChange={(e) => updateBill(m.id, { sourceAccountId: e.target.value, error: undefined })}
                          className="w-full h-8 bg-ink/[0.04] rounded-[10px] px-2 text-xs text-ink focus:outline-none disabled:opacity-80 cursor-pointer"
                        >
                          {fundingAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <p className="text-[11px] text-ink-soft">Tanggal: {formatDay(b.date)}</p>

                    {b.error && (
                      <div role="alert" className="flex items-start gap-2 p-2 rounded-[12px] bg-expense/10 text-[11px] text-expense">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{b.error}</span>
                      </div>
                    )}

                    {(b.status === 'draft' || b.status === 'saving') && (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={b.status === 'saving'}
                          onClick={() => updateBill(m.id, { status: 'cancelled' })}
                          className="h-8 px-3 rounded-full bg-ink/[0.06] hover:bg-ink/[0.1] text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={b.status === 'saving'}
                          onClick={() => saveBill(m.id, b)}
                          className="h-8 px-3.5 rounded-full bg-ink text-paper text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {b.status === 'saving' ? 'Membayar…' : 'Bayar'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            const d = m.draft;
            const locked = d.status !== 'draft';
            const cats = d.type === 'income' ? incomeCategories : expenseCategories;
            const catOptions = cats.includes(d.category) ? cats : [d.category, ...cats];
            const isIncome = d.type === 'income';
            return (
              <div key={m.id} className="flex justify-start">
                <div
                  className={`w-[88%] rounded-[18px] rounded-bl-[6px] bg-sheet border p-3 space-y-2.5 ${
                    d.status === 'saved' ? 'border-income/40' : 'border-rule'
                  } ${d.status === 'cancelled' ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold ${
                        isIncome ? 'bg-income/12 text-income' : 'bg-expense/10 text-expense'
                      }`}
                    >
                      {isIncome ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                      {isIncome ? 'Pemasukan' : 'Pengeluaran'}
                    </span>
                    {d.status === 'saved' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-income">
                        <Check className="w-3.5 h-3.5" /> Tersimpan
                      </span>
                    )}
                    {d.status === 'cancelled' && <span className="text-[11px] text-ink-soft">Dibatalkan</span>}
                  </div>

                  <div>
                    <p className={`text-xl font-bold tabular-nums ${isIncome ? 'text-income' : 'text-ink'}`}>
                      {money(d.amount)}
                    </p>
                    <p className="text-[13px] text-ink-soft truncate">{d.notes || 'Tanpa catatan'}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="min-w-0">
                      <span className="block text-[10px] text-ink-soft mb-0.5">Akun</span>
                      <select
                        value={d.accountId}
                        disabled={locked}
                        onChange={(e) => updateDraft(m.id, { accountId: e.target.value, duplicate: null })}
                        className="w-full h-8 bg-ink/[0.04] rounded-[10px] px-2 text-xs text-ink focus:outline-none disabled:opacity-80 cursor-pointer"
                      >
                        {accountsFor(d.type).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="min-w-0">
                      <span className="block text-[10px] text-ink-soft mb-0.5">Kategori</span>
                      <select
                        value={d.category}
                        disabled={locked}
                        onChange={(e) => updateDraft(m.id, { category: e.target.value })}
                        className="w-full h-8 bg-ink/[0.04] rounded-[10px] px-2 text-xs text-ink focus:outline-none disabled:opacity-80 cursor-pointer"
                      >
                        {catOptions.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="text-[11px] text-ink-soft">Tanggal: {formatDay(d.date)}</p>

                  {d.duplicate && d.status === 'draft' && (
                    <div className="flex items-start gap-2 p-2 rounded-[12px] bg-warn/10 text-[11px] text-ink">
                      <CopyCheck className="w-3.5 h-3.5 text-warn shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-warn">Sepertinya sudah dicatat</strong>: {money(d.duplicate.amount)} ·{' '}
                        {d.duplicate.notes || d.duplicate.category} · tanggal yang sama.
                      </span>
                    </div>
                  )}
                  {d.error && (
                    <div role="alert" className="flex items-start gap-2 p-2 rounded-[12px] bg-expense/10 text-[11px] text-expense">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{d.error}</span>
                    </div>
                  )}

                  {(d.status === 'draft' || d.status === 'saving') && (
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={d.status === 'saving'}
                        onClick={() => updateDraft(m.id, { status: 'cancelled' })}
                        className="h-8 px-3 rounded-full bg-ink/[0.06] hover:bg-ink/[0.1] text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={d.status === 'saving'}
                        onClick={() => save(m.id, d, Boolean(d.duplicate))}
                        className="h-8 px-3.5 rounded-full bg-ink text-paper text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {d.status === 'saving' ? 'Menyimpan…' : d.duplicate ? 'Tetap simpan' : 'Simpan'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-center gap-2 p-3 border-t border-rule shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            enterKeyHint="send"
            autoComplete="off"
            aria-label="Tulis transaksi"
            placeholder="kopi 25rb gopay"
            className="flex-1 min-w-0 h-11 bg-ink/[0.05] border border-transparent focus:border-accent rounded-full px-4 text-sm text-ink placeholder:text-ink-soft focus:outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Kirim"
            className="w-11 h-11 rounded-full bg-ink text-paper flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
