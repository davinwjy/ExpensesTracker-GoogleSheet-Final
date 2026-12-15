/**
 * Shared AI receipt-scan contract.
 *
 * One prompt, one response schema and one normalizer, used by:
 *  - server.ts (Express + @google/genai)
 *  - the Google Apps Script template (embedded as JSON into APPS_SCRIPT_TEMPLATE_CODE)
 *  - the client, to clean up whatever either backend returns.
 */
import type { ScannedReceiptResult } from '../types';

/** Best stable Flash model first; the rest are fallbacks if a model is retired. */
export const RECEIPT_SCAN_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Transportation',
  'Groceries',
  'Bills & Utilities',
  'Shopping',
  'Entertainment',
  'Health & Fitness',
  'Education',
  'Housing & Rent',
  'Personal Care',
  'Family & Kids',
  'Debt & Loans',
  'Other Expense',
];

/** Placeholders: {{TODAY}} and {{CATEGORIES}}. Keep free of backticks and "${": it is embedded in a template literal. */
export const RECEIPT_PROMPT_TEMPLATE = `You read Indonesian receipts and payment proofs and extract ONE expense. Inputs include printed struk/nota, invoices, restaurant bills, marketplace orders (Tokopedia, Shopee), e-wallet and m-banking screenshots (GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, BRI, QRIS), and utility bills (PLN, PDAM, BPJS, internet).

1. isReceiptOrPayment: true if the image shows any bill, receipt, invoice, order summary, or payment/transfer confirmation, even if blurry, rotated, or partly cut off. false only if it clearly is none of these; then give a short reason in rejectionReason.

2. amount: the final amount the customer actually paid, as a positive whole number of rupiah.
   - Prefer the line labelled TOTAL, GRAND TOTAL, TOTAL BAYAR, TOTAL TAGIHAN, TOTAL PEMBAYARAN, TOTAL BELANJA, JUMLAH, NOMINAL, Amount, or the big amount on a "Pembayaran Berhasil" / "Transfer Berhasil" screen.
   - It must already include discounts, tax (PPN, PB1), service charge, shipping and admin fees.
   - Never use: SUBTOTAL before tax, TUNAI / CASH tendered, KEMBALI / KEMBALIAN (change), DISKON lines, points or cashback, remaining SALDO / balance, card or account numbers, phone numbers, NPWP, reference or transaction IDs, quantities, or unit prices.
   - Indonesian format: "." separates thousands and "," marks decimals. "Rp 25.000" = 25000. "Rp1.250.500,00" = 1250500. "25,000" on an English receipt = 25000. "50K" or "50rb" = 50000. Drop the decimals.
   - If several totals appear, take the one that was paid last (after all fees).

3. date: the transaction date as YYYY-MM-DD.
   - Indonesian dates are day-first: 05/03/2026 is 5 March 2026.
   - Month names may be Indonesian: Jan, Feb, Mar, Apr, Mei, Jun, Jul, Agu/Agt, Sep, Okt, Nov, Des.
   - Two-digit years are 20xx.
   - If no date is visible, or the date you read is after {{TODAY}}, use {{TODAY}}.

4. notes: "<merchant> - <main items or service>", at most 60 characters. For a transfer use "Transfer ke <recipient>". Do not include amounts or IDs.

5. category: exactly one name copied from this list: {{CATEGORIES}}
   Guide, for names that exist in the list:
   - Food & Dining: restaurants, cafes, coffee, bakery, food delivery (GoFood, GrabFood, ShopeeFood).
   - Groceries: Indomaret, Alfamart, Superindo, Hypermart, Lotte Mart, fresh food, household supplies.
   - Bills & Utilities: PLN, token listrik, PDAM, internet / WiFi, pulsa, paket data, BPJS.
   - Transportation: GoRide, GoCar, Grab, taxi, fuel (Pertamina, Shell), toll / e-toll, parking, KAI, KRL, airlines.
   - Health & Fitness: apotek, pharmacy, clinic, hospital, doctor, lab, gym, supplements.
   - Personal Care: laundry, cuci setrika, salon, barber, spa, skincare, toiletries.
   - Housing & Rent: rent, kost, IPL, home repair.
   - Shopping: clothing, electronics, general retail, marketplace goods.
   - Entertainment: cinema (XXI, CGV), games, streaming, leisure.
   - Subscriptions: Netflix, Spotify, YouTube Premium, iCloud, apps.
   Prefer a custom category from the list when it fits better than these.

6. confidence: "high" if the total and merchant are clearly readable; "medium" if you had to infer one of them; "low" if the image is blurry, cut off, or ambiguous.`;

/** Gemini REST responseSchema (OpenAPI subset). Category enum is added per request. */
export function buildReceiptResponseSchema(categories: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      isReceiptOrPayment: { type: 'BOOLEAN' },
      amount: { type: 'NUMBER', description: 'Final amount paid, whole rupiah.' },
      date: { type: 'STRING', description: 'YYYY-MM-DD' },
      notes: { type: 'STRING' },
      category: { type: 'STRING', enum: categories },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
      rejectionReason: { type: 'STRING' },
    },
    propertyOrdering: ['isReceiptOrPayment', 'amount', 'date', 'notes', 'category', 'confidence', 'rejectionReason'],
    required: ['isReceiptOrPayment', 'amount', 'date', 'notes', 'category', 'confidence'],
  };
}

export function cleanCategories(categories: unknown): string[] {
  const list = Array.isArray(categories)
    ? Array.from(
        new Set(
          categories
            .map((c) => (typeof c === 'string' ? c.trim() : ''))
            .filter(Boolean)
        )
      )
    : [];
  return list.length > 0 ? list : [...DEFAULT_EXPENSE_CATEGORIES];
}

export function buildReceiptPrompt(categories: string[], today: string): string {
  return RECEIPT_PROMPT_TEMPLATE.split('{{TODAY}}')
    .join(today)
    .split('{{CATEGORIES}}')
    .join(JSON.stringify(categories));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Parse an amount the model may return as a number or as text like "Rp 25.000". */
export function parseReceiptAmount(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(Math.abs(raw)) : NaN;
  if (typeof raw !== 'string') return NaN;
  let s = raw.toLowerCase().replace(/rp\.?|idr|\s/g, '');
  let mult = 1;
  const suffix = s.match(/(k|rb|ribu|jt|juta)$/);
  if (suffix) {
    mult = suffix[1] === 'jt' || suffix[1] === 'juta' ? 1_000_000 : 1_000;
    s = s.slice(0, -suffix[1].length);
    // "1,5jt" / "2.5k": the separator is a decimal point here.
    const short = Number(s.replace(',', '.')) * mult;
    return Number.isFinite(short) ? Math.round(Math.abs(short)) : NaN;
  }
  // Drop a trailing decimal part (",00" or ".00") before removing thousands separators.
  s = s.replace(/[.,]\d{1,2}$/, '');
  s = s.replace(/[.,]/g, '');
  const n = Number(s) * mult;
  return Number.isFinite(n) ? Math.round(Math.abs(n)) : NaN;
}

export class ReceiptScanRejected extends Error {}

/**
 * Turn raw model output into a safe ScannedReceiptResult.
 * Throws ReceiptScanRejected when the image is not a receipt or has no usable total.
 */
export function normalizeReceiptResult(parsed: any, categories: string[], today: string): ScannedReceiptResult {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI returned an unexpected response format. Please try scanning again.');
  }
  if (parsed.isReceiptOrPayment === false || parsed.isReceiptOrPayment === 'false') {
    const reason = typeof parsed.rejectionReason === 'string' ? parsed.rejectionReason.trim() : '';
    throw new ReceiptScanRejected(reason || 'No readable bill or payment confirmation was detected in this image.');
  }

  const amount = parseReceiptAmount(parsed.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ReceiptScanRejected('Could not detect a valid expense total on this receipt. Please try a clearer photo.');
  }

  const rawCategory = typeof parsed.category === 'string' ? parsed.category.trim().toLowerCase() : '';
  const category =
    categories.find((c) => c.toLowerCase() === rawCategory) ||
    categories.find((c) => /other/i.test(c)) ||
    categories[categories.length - 1];

  const rawDate = typeof parsed.date === 'string' ? parsed.date.trim() : '';
  const date = ISO_DATE.test(rawDate) && (!ISO_DATE.test(today) || rawDate <= today) ? rawDate : today;

  const notes = typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 80) : '';

  const rawConf = typeof parsed.confidence === 'string' ? parsed.confidence.toLowerCase() : 'medium';
  const confidence: 'high' | 'medium' | 'low' = rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium';

  return { isReceiptOrPayment: true, amount, category, date, notes, confidence };
}
