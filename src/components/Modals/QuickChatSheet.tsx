import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowDownRight, ArrowUpRight, Check, CopyCheck, SendHorizontal, Sparkles, X } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { formatIdr, getLocalDateString } from '../../lib/formatters';
import { parseQuickEntry } from '../../lib/quickEntry';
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

type Message =
  | { id: number; from: 'user'; text: string }
  | { id: number; from: 'bot'; text: string; examples?: boolean }
  | { id: number; from: 'bot'; draft: Draft };

type MessageInput = Message extends infer M ? (M extends Message ? Omit<M, 'id'> : never) : never;

const EXAMPLES = ['kopi 25rb gopay', 'gaji 12jt bca', 'kemarin makan siang 45rb cash', 'andi bayar utang ke saya 50rb bca'];

const greeting = (): Message => ({
  id: 0,
  from: 'bot',
  examples: true,
  text: 'Tulis transaksinya seperti chat biasa: apa, berapa, pakai akun apa. Tanggal boleh ditambah (kemarin, tgl 12).',
});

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
    isPrivacyMode,
  } = useFinance();

  const [messages, setMessages] = useState<Message[]>(() => [greeting()]);
  const [input, setInput] = useState('');
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Start fresh each time the chat opens.
  useEffect(() => {
    if (isQuickChatOpen) {
      setMessages([greeting()]);
      setInput('');
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isQuickChatOpen]);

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

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    setInput('');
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
