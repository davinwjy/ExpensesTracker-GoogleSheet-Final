/**
 * "Ketik cepat": turns a short Indonesian sentence into transaction fields.
 *   "kopi 25rb gopay"            -> expense 25.000, account GoPay, note "Kopi"
 *   "gaji 10jt bca"              -> income 10.000.000, account BCA
 *   "kemarin makan siang 45.000" -> expense, yesterday
 *   "laundry 30rb tgl 12"        -> expense on the 12th
 *   "andi bayar utang ke saya 50rb bca" -> income 50.000, Debt Repayment
 *   "kevin bayar hutang 16500 ke bca"   -> income 16.500, Debt Repayment
 */

import { parseAmount } from './searchQuery';
import { learnedCategoryFor } from './categoryMemory';
import { keywordCategoryFor } from './categoryKeywords';

export interface QuickEntryAccount {
  id: string;
  name: string;
  type: string;
  /** Current balance; for cards and PayLater this is the outstanding bill. */
  balance?: number;
}

export interface QuickEntryContext {
  accounts: QuickEntryAccount[];
  expenseCategories: string[];
  incomeCategories: string[];
  transactions?: Array<{ type?: string; category?: string; notes?: string; date?: string; createdAt?: string | number }>;
  today?: Date;
}

export interface QuickEntryResult {
  type: 'expense' | 'income';
  amount: number | null;
  accountId: string | null;
  category: string | null;
  categorySource: 'history' | 'keyword' | null;
  date: string; // YYYY-MM-DD
  notes: string;
}

const INCOME_WORDS =
  /^(gaji|gajian|salary|bonus|thr|terima|diterima|nerima|dapat|dapet|masuk|pemasukan|income|cashback|refund|dividen|bunga|komisi|jual|penjualan|freelance|honor|upah|hadiah|angpao|angpau|reimburse|reimbursement|kembalian|transferan)$/;
const FILLER_WORDS = /^(pakai|pake|pakek|via|lewat|dari|ke|di|dengan|dgn|pk|rp|idr|sebesar|seharga|total|harga|tanggal|tgl|tadi|hari|ini|yang|yg)$/;
const GENERIC_ACCOUNT_WORDS = new Set(['debit', 'bank', 'account', 'akun', 'rekening', 'tabungan', 'credit', 'card', 'kartu', 'kredit', 'wallet', 'dompet', 'utama', 'main']);
const CASH_WORDS = /^(cash|tunai|kas|cas)$/;
const CARD_WORDS = /^(cc|kk|kartu\s*kredit|credit\s*card)$/;

const pad = (n: number) => String(n).padStart(2, '0');
const toDateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Account named in the words: a distinctive word of its name, or "cash" / "cc". */
function findAccount(words: string[], accounts: QuickEntryAccount[]): { id: string; used: number[] } | null {
  let best: { id: string; used: number[]; score: number } | null = null;
  for (const acc of accounts) {
    const nameWords = acc.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !GENERIC_ACCOUNT_WORDS.has(w));
    const used: number[] = [];
    words.forEach((w, i) => {
      if (nameWords.includes(w)) used.push(i);
    });
    const wantsCard = words.some((w) => CARD_WORDS.test(w));
    const isCard = acc.type === 'credit_card' || acc.type === 'paylater';
    if (used.length > 0) {
      // "bca" matches both "Debit BCA" and "Credit Card BCA": "cc" picks the card, else the bank.
      const score = used.length * 10 + (wantsCard === isCard ? 5 : 0);
      if (!best || score > best.score) best = { id: acc.id, used, score };
    }
  }
  if (best) {
    const cardIdx = words.findIndex((w) => CARD_WORDS.test(w));
    return { id: best.id, used: cardIdx >= 0 ? [...best.used, cardIdx] : best.used };
  }

  const cashIdx = words.findIndex((w) => CASH_WORDS.test(w));
  if (cashIdx >= 0) {
    const cash = accounts.find((a) => a.type === 'cash');
    if (cash) return { id: cash.id, used: [cashIdx] };
  }
  const cardIdx = words.findIndex((w) => CARD_WORDS.test(w));
  if (cardIdx >= 0) {
    const cards = accounts.filter((a) => a.type === 'credit_card');
    if (cards.length === 1) return { id: cards[0].id, used: [cardIdx] };
  }
  return null;
}

/** Date words: kemarin, lusa-style "2 hari lalu", "tgl 12", "12/11". Returns the date and the word indexes used. */
function findDate(words: string[], today: Date): { date: string; used: number[] } {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === 'kemarin' || w === 'kmrn' || w === 'kemaren') {
      base.setDate(base.getDate() - 1);
      return { date: toDateString(base), used: [i] };
    }
    if (w === 'hariini' || (w === 'hari' && words[i + 1] === 'ini')) {
      return { date: toDateString(base), used: w === 'hari' ? [i, i + 1] : [i] };
    }
    // "2 hari lalu" / "3 hari yang lalu"
    if (/^\d{1,2}$/.test(w) && words[i + 1] === 'hari') {
      const lalu = words[i + 2] === 'lalu' ? i + 2 : words[i + 2] === 'yang' && words[i + 3] === 'lalu' ? i + 3 : -1;
      if (lalu > 0) {
        base.setDate(base.getDate() - Number(w));
        const used: number[] = [];
        for (let k = i; k <= lalu; k++) used.push(k);
        return { date: toDateString(base), used };
      }
    }
    // "tgl 12" / "tanggal 12"
    if ((w === 'tgl' || w === 'tanggal') && /^\d{1,2}$/.test(words[i + 1] || '')) {
      const day = Number(words[i + 1]);
      if (day >= 1 && day <= 31) {
        const d = new Date(base.getFullYear(), base.getMonth(), day);
        if (d > base) d.setMonth(d.getMonth() - 1); // a day still to come means last month
        return { date: toDateString(d), used: [i, i + 1] };
      }
    }
    // "12/11" (day/month)
    const dm = w.match(/^(\d{1,2})[/-](\d{1,2})$/);
    if (dm) {
      const day = Number(dm[1]);
      const month = Number(dm[2]);
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        const d = new Date(base.getFullYear(), month - 1, day);
        if (d > base) d.setFullYear(d.getFullYear() - 1);
        return { date: toDateString(d), used: [i] };
      }
    }
  }
  return { date: toDateString(base), used: [] };
}

const FIRST_PERSON = '(saya|aku|gue|gw|gua|ane)';
// Someone pays me back: "andi bayar utang ke saya", "budi transfer ke aku buat makan tadi".
const PAID_TO_ME = new RegExp(
  `\\b(bayar|bayarin|transfer|tf|kirim|ngirim|balikin|ganti|gantiin|lunasin|nyicil|cicil)\\b.*\\b(ke|buat|untuk)\\s+${FIRST_PERSON}\\b`
);
// Words that almost always mean money coming back to me.
const RETURNED_TO_ME =
  /\b(balikin|balikan|kembaliin|ngembaliin|mengembalikan|dikembalikan|dibalikin|piutang|pelunasan|ngelunasin|ganti\s+uang|gantiin\s+uang)\b/;
// "saya balikin uang andi" is me paying someone back, unless it is passive ("saya dibalikin andi").
const STARTS_WITH_ME = new RegExp(`^${FIRST_PERSON}\\b(?!\\s+di)`);

/** True when the sentence says a friend is paying back money they owed me. */
export function isRepaymentToMe(text: string): boolean {
  const value = String(text || '').toLowerCase().replace(/^\+/, '').trim();
  if (PAID_TO_ME.test(value)) return true;
  return RETURNED_TO_ME.test(value) && !STARTS_WITH_ME.test(value);
}

const DEBT_PAY_VERBS = /^(bayar|byr|bayarin|membayar|lunasin|ngelunasin|melunasi|nyicil|cicil|nyicilin)$/;
const DEBT_WORDS = /^(utang|hutang|utangnya|hutangnya|pinjaman|pinjamannya)$/;
const FIRST_PERSON_WORD = new RegExp(`^${FIRST_PERSON}$`);
// Words before the verb that are not a person: time words, "udah", "baru", ...
const NOT_A_SUBJECT =
  /^(udah|sudah|dah|uda|baru|barusan|tadi|td|lagi|mau|akan|abis|habis|kemarin|kmrn|kemaren|lalu|pagi|siang|sore|malam|malem|minggu|bulan|senin|selasa|rabu|kamis|jumat|sabtu|ahad)$/;

/**
 * "Kevin bayar hutang 16500 ke bca": someone else is named before the verb, so the debt being paid
 * is one owed to me. "bayar hutang 50rb bca" (no one named) and "bayar hutang ke kevin" stay my payment.
 * `skip` holds the word indexes already read as the amount, the date or my account.
 */
function isDebtPaidByOther(words: string[], skip: Set<number>): boolean {
  const verbIdx = words.findIndex((w) => DEBT_PAY_VERBS.test(w));
  if (verbIdx < 0 || !words.slice(verbIdx + 1).some((w) => DEBT_WORDS.test(w))) return false;
  const namesSomeone = (w: string, i: number) =>
    !skip.has(i) && /[a-z]/.test(w) && !FILLER_WORDS.test(w) && !NOT_A_SUBJECT.test(w);
  const subject = words.slice(0, verbIdx).filter(namesSomeone);
  if (subject.length === 0 || subject.some((w) => FIRST_PERSON_WORD.test(w))) return false;
  // "... bayar hutang ke budi": the money goes to someone else, not to me or my account.
  for (let i = verbIdx + 1; i < words.length - 1; i++) {
    if (!/^(ke|buat|untuk|sama|kepada)$/.test(words[i])) continue;
    const target = words[i + 1];
    if (!skip.has(i + 1) && /[a-z]/.test(target) && !FIRST_PERSON_WORD.test(target)) return false;
  }
  return true;
}

export function parseQuickEntry(text: string, ctx: QuickEntryContext): QuickEntryResult {
  const today = ctx.today || new Date();
  const original = String(text || '').trim();
  // Keep a leading "+" as an income marker, then split into words.
  const markedIncome = /^\+/.test(original);
  // Same split for the original-case words (used for the note) and the lowercase ones (used for matching).
  const originalWords = original
    .replace(/^\+/, '')
    .replace(/\brp\.?\s*(?=\d)/gi, '')
    .split(/\s+/)
    .filter(Boolean);
  const words = originalWords.map((w) => w.toLowerCase());
  const used = new Set<number>();

  // Amount: first word that reads as a number ("25rb", "1,5jt", "45.000"); also "25 rb".
  let amount: number | null = null;
  for (let i = 0; i < words.length && amount === null; i++) {
    const unitNext = /^(rb|ribu|k|jt|juta|m)$/.test(words[i + 1] || '');
    const candidate = unitNext ? words[i] + words[i + 1] : words[i];
    // Skip day numbers that belong to a date ("tgl 12", "2 hari lalu").
    if (/^(tgl|tanggal)$/.test(words[i - 1] || '') || (words[i + 1] === 'hari' && !unitNext)) continue;
    if (/^\d{1,2}[/-]\d{1,2}$/.test(words[i])) continue;
    const value = parseAmount(candidate);
    if (value !== null) {
      amount = value;
      used.add(i);
      if (unitNext) used.add(i + 1);
    }
  }

  const dateHit = findDate(words, today);
  dateHit.used.forEach((i) => used.add(i));

  const accountHit = findAccount(
    words.map((w, i) => (used.has(i) ? '' : w)),
    ctx.accounts
  );
  accountHit?.used.forEach((i) => used.add(i));

  const repaymentToMe = isRepaymentToMe(original) || isDebtPaidByOther(words, used);
  const type: 'expense' | 'income' =
    markedIncome || repaymentToMe || words.some((w) => INCOME_WORDS.test(w)) ? 'income' : 'expense';

  const noteWords = originalWords.filter((_, i) => !used.has(i) && !FILLER_WORDS.test(words[i]));
  let notes = noteWords.join(' ').trim();
  if (notes) notes = notes.charAt(0).toUpperCase() + notes.slice(1);

  const categories = type === 'income' ? ctx.incomeCategories : ctx.expenseCategories;
  let category: string | null = null;
  let categorySource: QuickEntryResult['categorySource'] = null;
  const repaymentCategory = repaymentToMe
    ? categories.find((c) => /debt\s*repayment|piutang|pelunasan/i.test(c)) || null
    : null;
  if (repaymentCategory) {
    category = repaymentCategory;
    categorySource = 'keyword';
  } else if (notes) {
    const learned = learnedCategoryFor(notes, ctx.transactions || [], categories, type);
    if (learned) {
      category = learned;
      categorySource = 'history';
    } else {
      const keyword = keywordCategoryFor(notes, categories, type);
      if (keyword) {
        category = keyword;
        categorySource = 'keyword';
      }
    }
  }

  return { type, amount, accountId: accountHit?.id || null, category, categorySource, date: dateHit.date, notes };
}

export interface BillPaymentResult {
  cardId: string | null;
  sourceAccountId: string | null;
  /** For a full payment this is the card's current bill (may be 0 when nothing is owed). */
  amount: number | null;
  adminFee: number;
  date: string;
  /** "bayar semua tagihan yup" / "lunasin yup": no amount written, pay whatever the bill is. */
  payFull: boolean;
}

const BILL_WORDS = /^(tagihan|tagihannya|bill|lunasin|lunas|pelunasan|melunasi|ngelunasin)$/;
const PAY_WORDS = /^(bayar|byr|bayarin|membayar|lunasin|pelunasan|melunasi|ngelunasin)$/;
const FEE_WORDS = /^(admin|adm|biaya|fee)$/;
// Pay the whole bill when no amount is written: "semua", "full", "lunas", "sampai lunas", ...
const FULL_WORDS = /^(semua|semuanya|seluruh|seluruhnya|full|penuh|lunas|lunasin|pelunasan|melunasi|ngelunasin|habis|total)$/;
const isCardType = (t: string) => t === 'credit_card' || t === 'paylater';

/** Amounts in the words, with the word indexes each one used ("25rb", "25 rb", "2.500"). */
function findAmounts(words: string[]): Array<{ value: number; used: number[] }> {
  const out: Array<{ value: number; used: number[] }> = [];
  for (let i = 0; i < words.length; i++) {
    const unitNext = /^(rb|ribu|k|jt|juta|m)$/.test(words[i + 1] || '');
    if (/^(tgl|tanggal)$/.test(words[i - 1] || '') || (words[i + 1] === 'hari' && !unitNext)) continue;
    if (/^\d{1,2}[/-]\d{1,2}$/.test(words[i])) continue;
    const value = parseAmount(unitNext ? words[i] + words[i + 1] : words[i]);
    if (value !== null) {
      out.push({ value, used: unitNext ? [i, i + 1] : [i] });
      if (unitNext) i++;
    }
  }
  return out;
}

const nameWordsOf = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    // "paylater" alone means any PayLater, not the one whose name ends in "PayLater".
    .filter((w) => w.length >= 3 && !GENERIC_ACCOUNT_WORDS.has(w) && w !== 'paylater');

/**
 * The card named in the words. A word that is also in a bank's name ("bca" in "Debit BCA") only
 * counts when nothing more specific matches, so "bayar tagihan gopaylater 50rb bca" pays GoPayLater.
 */
function findCard(
  words: string[],
  cards: QuickEntryAccount[],
  funding: QuickEntryAccount[],
  paylaterOnly: boolean
): { id: string; used: number[] } | null {
  const bankWords = new Set(funding.flatMap((f) => nameWordsOf(f.name)));
  const wantsCreditCard = words.some((w) => CARD_WORDS.test(w));
  let best: { id: string; used: number[]; score: number } | null = null;
  for (const card of cards) {
    if (paylaterOnly && card.type !== 'paylater') continue;
    const nameWords = nameWordsOf(card.name);
    const used: number[] = [];
    let score = 0;
    words.forEach((w, i) => {
      if (!nameWords.includes(w)) return;
      used.push(i);
      score += bankWords.has(w) ? 1 : 10;
    });
    if (!used.length) continue;
    // A shared word like "bca" alone only picks the card when "cc" / "kartu kredit" is said.
    if (score < 10 && !(wantsCreditCard && card.type === 'credit_card')) continue;
    if (wantsCreditCard && card.type === 'credit_card') score += 5;
    if (!best || score > best.score) best = { id: card.id, used, score };
  }
  return best ? { id: best.id, used: best.used } : null;
}

/**
 * A card / PayLater bill payment written as a sentence, or null when the sentence is something else.
 *   "bayar tagihan gopaylater 50rb bca"          -> pay GoPayLater 50.000 from BCA
 *   "bayar tagihan paylater 50rb bca admin 2rb"  -> same, plus a 2.000 admin fee
 *   "bayar cc mandiri 280rb jago"                -> pay the Mandiri card from Jago
 * "bayar makan pakai gopaylater 25rb" stays a purchase: the card must come right after "bayar",
 * or the sentence must say "tagihan" / "lunasin".
 */
export function parseBillPayment(text: string, ctx: QuickEntryContext): BillPaymentResult | null {
  const words = String(text || '')
    .toLowerCase()
    .replace(/\brp\.?\s*(?=\d)/gi, '')
    .replace(/[+,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const cards = ctx.accounts.filter((a) => isCardType(a.type));
  const funding = ctx.accounts.filter((a) => a.type === 'bank' || a.type === 'cash');
  if (cards.length === 0 || !words.some((w) => PAY_WORDS.test(w))) return null;

  const mentionsBill = words.some((w) => BILL_WORDS.test(w));
  const genericPaylater = words.findIndex((w) => w === 'paylater');
  const genericCard = words.findIndex((w) => CARD_WORDS.test(w));
  const cardHit = findCard(words, cards, funding, genericPaylater >= 0);
  const payIdx = words.findIndex((w) => PAY_WORDS.test(w));
  // "bayar <card>" right away, allowing "tagihan" / "semua" in between ("bayar semua cc mandiri").
  const nextAfterPay = words.slice(payIdx + 1).find((w) => !BILL_WORDS.test(w) && !FULL_WORDS.test(w)) || '';
  const nextIdx = words.indexOf(nextAfterPay, payIdx + 1);
  const cardRightAfterPay =
    (cardHit && cardHit.used.includes(nextIdx)) || nextIdx === genericPaylater || nextIdx === genericCard;
  if (!mentionsBill && !cardRightAfterPay) return null;
  if (!cardHit && genericPaylater < 0 && genericCard < 0) {
    // "bayar semua tagihan" with no card named: only when nothing else is said
    // ("bayar semua tagihan listrik" is an electricity bill, not a card).
    const bankWords = new Set(funding.flatMap((f) => nameWordsOf(f.name)));
    const leftover = words.filter(
      (w) =>
        !PAY_WORDS.test(w) &&
        !BILL_WORDS.test(w) &&
        !FULL_WORDS.test(w) &&
        !FILLER_WORDS.test(w) &&
        !CASH_WORDS.test(w) &&
        !bankWords.has(w) &&
        !/^(pada|untuk|buat|saya|aku|gue|ku|kartu|semua|sekarang)$/.test(w)
    );
    const fullNoAmount = words.some((w) => FULL_WORDS.test(w)) && findAmounts(words).length === 0;
    if (!(mentionsBill && fullNoAmount && leftover.length === 0)) return null;
  }

  const amounts = findAmounts(words);
  // An amount right after "admin" / "biaya admin" / "fee" is the fee; the first other one is the payment.
  const feeHit = amounts.find((a) => {
    const before = words.slice(Math.max(0, a.used[0] - 3), a.used[0]);
    return before.some((w) => FEE_WORDS.test(w));
  });
  const payHit = amounts.find((a) => a !== feeHit) || null;
  const payFull = !payHit && words.some((w) => FULL_WORDS.test(w));
  let amount = payHit ? payHit.value : null;

  let cardId = cardHit?.id || null;
  if (!cardId && payFull) {
    // "bayar semua tagihan paylater": the first one that still has a bill.
    const pool = cards.filter((c) => (genericPaylater >= 0 ? c.type === 'paylater' : genericCard >= 0 ? c.type === 'credit_card' : true));
    cardId = pool.find((c) => (Number(c.balance) || 0) > 0)?.id || pool[0]?.id || null;
  }
  if (!cardId) {
    const pool = cards.filter((c) => (genericPaylater >= 0 ? c.type === 'paylater' : c.type === 'credit_card'));
    const withBill = (c: QuickEntryAccount) => (Number(c.balance) || 0) > 0;
    // Prefer the card whose bill matches the amount, then any card that has a bill.
    cardId =
      (amount !== null && pool.find((c) => Number(c.balance) === amount)?.id) ||
      pool.find(withBill)?.id ||
      pool[0]?.id ||
      null;
  }

  if (payFull && cardId) {
    amount = Math.max(0, Number(cards.find((c) => c.id === cardId)?.balance) || 0);
  }

  const usedByCard = new Set(cardHit?.used || []);
  const sourceHit = findAccount(
    words.map((w, i) => (usedByCard.has(i) ? '' : w)),
    funding
  );

  return {
    cardId,
    sourceAccountId: sourceHit?.id || funding[0]?.id || null,
    amount,
    adminFee: feeHit ? feeHit.value : 0,
    date: findDate(words, ctx.today || new Date()).date,
    payFull,
  };
}
