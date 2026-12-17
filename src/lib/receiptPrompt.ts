/**
 * Shared AI receipt-scan contract.
 *
 * One prompt, one response schema and one normalizer, used by:
 *  - server.ts (Express + @google/genai)
 *  - the Google Apps Script template (embedded as JSON into APPS_SCRIPT_TEMPLATE_CODE)
 *  - the client, to clean up whatever either backend returns.
 */
import type { ScannedReceiptResult } from '../types';

/**
 * Low-latency Flash-Lite models, fastest first. Thinking is set to "minimal" (the lowest
 * setting Gemini 3.x offers; thinkingBudget is the older 2.5-era switch).
 * Override with GEMINI_MODEL (server env or Apps Script property), e.g. gemini-3.8-flash for
 * higher accuracy at higher latency.
 */
export const RECEIPT_SCAN_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

/** Kinds of image the scanner distinguishes. */
export const RECEIPT_DOCUMENT_TYPES = [
  'retail_receipt',
  'bank_transfer',
  'qris_payment',
  'ewallet_payment',
  'bill_payment',
  'other',
] as const;
export type ReceiptDocumentType = (typeof RECEIPT_DOCUMENT_TYPES)[number];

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
  'Gift',
  'Debt & Loans',
  'Other Expense',
];

/** Placeholders: {{TODAY}} and {{CATEGORIES}}. Keep free of backticks and "${": it is embedded in a template literal. */
export const RECEIPT_PROMPT_TEMPLATE = `Extract ONE expense from this Indonesian image. Answer only with the JSON fields.

STEP 1 - documentType:
- "retail_receipt": printed cashier receipt / struk / nota / restaurant bill (item lines, SUBTOTAL, PPN, TOTAL, TUNAI, KEMBALI).
- "bank_transfer": m-banking or internet-banking proof (BCA, Mandiri, BRI, BNI, BSI, CIMB, Jago, SeaBank, blu...): "Transfer Berhasil", "Bukti Transfer", rekening tujuan, nama penerima, BI-FAST, no. referensi.
- "qris_payment": QRIS payment proof: "Pembayaran QRIS", merchant name, NMID, terminal ID.
- "ewallet_payment": GoPay, OVO, DANA, ShopeePay, LinkAja payment or top-up proof.
- "bill_payment": PLN / token listrik, PDAM, BPJS, internet, pulsa, or other biller payment.
- "other": anything else. Set isReceiptOrPayment=false only if the image is clearly not a bill, receipt or payment proof, and give a short rejectionReason.

STEP 2 - fields:
- merchant: retail_receipt / qris_payment = store or merchant name (top of receipt or QRIS merchant). bank_transfer = "Transfer ke <recipient name>" (add the destination bank if shown). ewallet / bill = biller or merchant name.
- itemSummary: main items or purpose in a few words, or "" if none. Max 40 characters. No amounts or IDs.
- date: transaction date as YYYY-MM-DD. Day comes first (05/03/2026 = 5 March 2026). Indonesian months: Jan, Feb, Mar, Apr, Mei, Jun, Jul, Agu/Agt, Sep, Okt, Nov, Des. Two-digit years are 20xx. If missing or after {{TODAY}}, use {{TODAY}}.
- baseAmount: the main amount before admin fee. Retail: the final TOTAL after discounts and tax. Transfer / QRIS / e-wallet: the transfer or payment nominal ("Nominal", "Jumlah", "Amount").
- adminFee: admin / transfer / service fee charged to the payer ("Biaya Admin", "Biaya Transfer", "Fee"). 0 if none or free ("Gratis").
- totalPaid: the total that left the payer's account: "Total", "Total Bayar", "Total Pembayaran", "Total Debet". If not printed, baseAmount + adminFee.
- Amount rules: whole rupiah integers. "." separates thousands and "," marks decimals: "Rp 25.000" = 25000, "Rp1.250.500,00" = 1250500, "50rb"/"50K" = 50000. Never use SUBTOTAL before tax, TUNAI / CASH tendered, KEMBALI / KEMBALIAN, DISKON lines, remaining SALDO, points, card / account / phone / reference numbers.
- category: exactly one name from {{CATEGORIES}}. Pick by merchant and items: minimarket/supermarket = Groceries; restaurant, cafe, GoFood/GrabFood = Food & Dining; PLN, PDAM, BPJS, internet, pulsa = Bills & Utilities; Grab/Gojek ride, fuel, toll, parking, KAI = Transportation; apotek, clinic = Health & Fitness; laundry, salon = Personal Care; a transfer to a person with no clear purpose = the closest "Other" category. Prefer a custom category from the list when it fits better.
- confidence: "high" if totalPaid and merchant are clearly readable, "medium" if one was inferred, "low" if blurry, cut off or ambiguous.`;

/** Gemini REST responseSchema (OpenAPI subset). Category enum is added per request. */
export function buildReceiptResponseSchema(categories: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      isReceiptOrPayment: { type: 'BOOLEAN' },
      documentType: { type: 'STRING', enum: [...RECEIPT_DOCUMENT_TYPES] },
      merchant: { type: 'STRING', description: 'Store, merchant, biller, or "Transfer ke <recipient>".' },
      itemSummary: { type: 'STRING', description: 'Main items or purpose, max 40 characters, may be empty.' },
      date: { type: 'STRING', description: 'YYYY-MM-DD' },
      baseAmount: { type: 'INTEGER', description: 'Main amount before admin fee, whole rupiah.' },
      adminFee: { type: 'INTEGER', description: 'Admin or transfer fee, whole rupiah, 0 if none.' },
      totalPaid: { type: 'INTEGER', description: 'Total paid including admin fee, whole rupiah.' },
      category: { type: 'STRING', enum: categories },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
      rejectionReason: { type: 'STRING' },
    },
    propertyOrdering: [
      'isReceiptOrPayment',
      'documentType',
      'merchant',
      'itemSummary',
      'date',
      'baseAmount',
      'adminFee',
      'totalPaid',
      'category',
      'confidence',
      'rejectionReason',
    ],
    required: [
      'isReceiptOrPayment',
      'documentType',
      'merchant',
      'itemSummary',
      'date',
      'baseAmount',
      'adminFee',
      'totalPaid',
      'category',
      'confidence',
    ],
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

const formatRupiah = (n: number) => 'Rp ' + n.toLocaleString('id-ID');

/**
 * Turn raw model output into a safe ScannedReceiptResult.
 * Accepts the current schema (totalPaid / baseAmount / adminFee / merchant) and the older
 * one (amount / notes), so a not-yet-updated Apps Script keeps working.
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

  const positive = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const baseAmount = positive(parseReceiptAmount(parsed.baseAmount));
  const adminFee = positive(parseReceiptAmount(parsed.adminFee));
  let amount = positive(parseReceiptAmount(parsed.totalPaid));
  if (!amount && baseAmount) amount = baseAmount + adminFee;
  if (!amount) amount = positive(parseReceiptAmount(parsed.amount)); // older schema
  if (!amount) {
    throw new ReceiptScanRejected('Could not detect a valid expense total on this receipt. Please try a clearer photo.');
  }

  const documentType: ReceiptDocumentType = (RECEIPT_DOCUMENT_TYPES as readonly string[]).includes(parsed.documentType)
    ? parsed.documentType
    : 'other';

  const rawCategory = typeof parsed.category === 'string' ? parsed.category.trim().toLowerCase() : '';
  const category =
    categories.find((c) => c.toLowerCase() === rawCategory) ||
    categories.find((c) => /other/i.test(c)) ||
    categories[categories.length - 1];

  const rawDate = typeof parsed.date === 'string' ? parsed.date.trim() : '';
  const date = ISO_DATE.test(rawDate) && (!ISO_DATE.test(today) || rawDate <= today) ? rawDate : today;

  const merchant = typeof parsed.merchant === 'string' ? parsed.merchant.trim() : '';
  const itemSummary = typeof parsed.itemSummary === 'string' ? parsed.itemSummary.trim() : '';
  let notes: string;
  if (merchant || itemSummary) {
    notes = [merchant, itemSummary].filter(Boolean).join(' - ');
    if (adminFee > 0) notes += ` (admin ${formatRupiah(adminFee)})`;
  } else {
    notes = typeof parsed.notes === 'string' ? parsed.notes.trim() : '';
  }
  notes = notes.slice(0, 80);

  const rawConf = typeof parsed.confidence === 'string' ? parsed.confidence.toLowerCase() : 'medium';
  const confidence: 'high' | 'medium' | 'low' = rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium';

  return {
    isReceiptOrPayment: true,
    amount,
    category,
    date,
    notes,
    confidence,
    documentType,
    baseAmount: baseAmount || undefined,
    adminFee,
  };
}
