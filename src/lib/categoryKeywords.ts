/**
 * Keyword rules that map Indonesian / English merchant names and words to a category.
 * Shared by the on-device receipt OCR and the manual "Add expense" form, so a note like
 * "Laundry kiloan" lands in Personal Care even before the app has learned anything.
 */

export const CATEGORY_KEYWORD_RULES: Array<{ targets: string[]; pattern: RegExp }> = [
  {
    // First, so "beli kado mainan" or "hampers dari tokopedia" count as a gift.
    targets: ['Gift', 'Gifts', 'Hadiah', 'Kado', 'Hampers', 'Parsel', 'Parcel', 'Bingkisan', 'Souvenir'],
    pattern: /\b(kado|hadiah|gift|gifts|angpao|angpau|hampers|parsel|parcel|bingkisan|souvenir|suvenir|sumbangan\s*nikahan|amplop\s*(nikahan|kondangan))\b/i,
  },
  {
    targets: ['Personal Care', 'Perawatan', 'Laundry'],
    pattern:
      /\b(laun[do0]r[yi1]|l[o0]ndri|l[o0]undr[yi]|cuci|setrika|dry\s*clean|salon|barber|pangkas|spa|skincare|kosmetik|parfum|shampoo|sabun|toiletries|facial|haircut)\b/i,
  },
  {
    targets: ['Groceries', 'Belanja Harian', 'Minimarket', 'Supermarket'],
    pattern:
      /\b(indomaret|alfamart|alfamidi|superindo|hypermart|transmart|ranch\s*market|lotte|minimarket|supermarket|grocery|groceries|sembako|beras|galon|aqua|le\s*minerale|sayur|buah)\b/i,
  },
  {
    targets: ['Food & Dining', 'Food', 'Dining', 'Makan'],
    pattern:
      /\b(k[a4]nt[i1l]n|k[a4]nl[i1l]n|canteen|cafeteria|food\s*court|foodcourt|pujasera|warteg|kedai|depot|rumah\s*makan|kuliner|waroeng|angkringan|lapo|cafe|caf[e3]|c[o0]ffee|kopi|k[o0]pi|resto|restaurant|warung|bakery|roti|nasi|ayam|mie|bakmi|bakso|soto|sate|pempek|seblak|pecel|geprek|padang|gulai|rendang|martabak|dimsum|ramen|sushi|udon|pizza|burger|steak|grill|bbq|bento|gelato|dessert|ice\s*cream|gofood|grabfood|shopeefood|starbucks|mcdonald|kfc|hokben|solaria|mixue|fore|kenangan|janji\s*jiwa|makan|minum|boba|tea|jus|juice|es\s*teh|snack|kue|cake|pastry|donut|catering|eatery|kitchen|bistro|diner|dine)\b/i,
  },
  {
    targets: ['Transportation', 'Transport', 'Transportasi'],
    pattern:
      /\b(grab|gojek|goride|gocar|bluebird|blue\s*bird|taxi|taksi|pertamina|spbu|shell|bensin|bbm|pertalite|pertamax|solar|tol|toll|parkir|parking|kai|kereta|tiket|pesawat|garuda|citilink|airasia|transjakarta|mrt|krl)\b/i,
  },
  {
    targets: ['Bills & Utilities', 'Bills', 'Utilities', 'Tagihan'],
    pattern:
      /\b(pln|listrik|token|kwh|pdam|wifi|indihome|biznet|myrepublic|first\s*media|telkomsel|indosat|xl\s*axiata|tri|smartfren|pulsa|paket\s*data|bpjs|tagihan|internet|netflix|spotify|youtube|icloud|google\s*one)\b/i,
  },
  {
    targets: ['Health & Fitness', 'Health', 'Kesehatan'],
    pattern:
      /\b(apotek|apotik|pharmacy|kimia\s*farma|k[\s-]?24|guardian|watsons|klinik|clinic|rumah\s*sakit|hospital|dokter|doctor|obat|vitamin|gym|fitness|pilates)\b/i,
  },
  {
    targets: ['Housing & Rent', 'Housing', 'Rent'],
    pattern:
      /\b(sewa|rent|kos|kost|kosan|kontrakan|apartemen|apartment|ipl|service\s*charge|tukang|perbaikan|service\s*ac)\b/i,
  },
  {
    targets: ['Shopping', 'Belanja'],
    pattern:
      /\b(tokopedia|shopee|lazada|blibli|zalora|uniqlo|zara|matahari|ikea|ace\s*hardware|azko|mr\.?\s*diy|mall|store|outlet|fashion|apparel|elektronik)\b/i,
  },
  {
    targets: ['Entertainment', 'Hiburan'],
    pattern:
      /\b(cinema|xxi|cgv|cinepolis|bioskop|tiket\s*nonton|game|steam|playstation|nintendo|karaoke|billiard|wisata)\b/i,
  },
  {
    targets: ['Education', 'Pendidikan'],
    pattern: /\b(gramedia|buku|book|kursus|course|udemy|coursera|sekolah|kuliah|spp|tuition)\b/i,
  },
  {
    targets: ['Family & Kids', 'Family', 'Kids', 'Anak', 'Keluarga'],
    pattern:
      /\b(popok|pampers|diapers?|mamypoko|sweety|merries|susu\s*(formula|bayi|anak)|bebelac|sgm|dancow|mainan|toys?|daycare|baby|bayi|posyandu)\b/i,
  },
  {
    targets: ['Debt & Loans', 'Debt', 'Loans', 'Cicilan', 'Utang', 'Hutang'],
    pattern: /\b(cicilan|angsuran|kredivo|akulaku|spaylater|pinjaman|pinjol|kpr|leasing|adira|fif|bayar\s*utang|bayar\s*hutang)\b/i,
  },
];

/** Income-side keywords (only used for income entries). */
export const INCOME_KEYWORD_RULES: Array<{ targets: string[]; pattern: RegExp }> = [
  { targets: ['Salary / Wage', 'Salary', 'Gaji', 'Wage'], pattern: /\b(gaji|gajian|salary|upah|payroll)\b/i },
  { targets: ['Bonus & Allowance', 'Bonus', 'Allowance', 'Tunjangan'], pattern: /\b(bonus|thr|tunjangan|insentif|allowance)\b/i },
  { targets: ['Freelance & Side Gig', 'Freelance', 'Side'], pattern: /\b(freelance|proyek|project|honor|komisi|fee|side\s*job)\b/i },
  { targets: ['Selling Items', 'Selling', 'Jual'], pattern: /\b(jual|penjualan|terjual|preloved)\b/i },
  { targets: ['Reimbursement', 'Reimburse'], pattern: /\b(reimburse|reimbursement|klaim|penggantian)\b/i },
  { targets: ['Debt Repayment', 'Piutang'], pattern: /\b(bayar\s*utang|bayar\s*hutang|pelunasan|piutang|balikin)\b/i },
  { targets: ['Investment Return / Dividends', 'Investment', 'Dividend'], pattern: /\b(dividen|dividend|bunga|imbal|kupon|profit\s*saham)\b/i },
  { targets: ['Gift & Grants', 'Gift', 'Hadiah', 'Kado', 'Angpao', 'Angpau', 'Hibah', 'Grant'], pattern: /\b(hadiah|angpao|angpau|kado|gift|hibah)\b/i },
  { targets: ['Cashback & Refunds', 'Cashback', 'Refund'], pattern: /\b(cashback|refund|kembalian\s*dana|pengembalian)\b/i },
];

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Category for a note / merchant text from keywords, limited to the user's categories.
 * 1. A category whose own name appears in the text (custom "Laundry", "Kopi", ...).
 * 2. The first keyword rule that matches, mapped to the first existing target category.
 * Returns null when nothing fits.
 */
export function keywordCategoryFor(
  text: string | undefined | null,
  categories: string[],
  type: 'expense' | 'income' = 'expense'
): string | null {
  const value = String(text || '').trim();
  if (value.length < 3 || !categories?.length) return null;
  const lower = value.toLowerCase();

  for (const cat of categories) {
    const name = cat.trim().toLowerCase();
    if (name.length < 4 || /\b(other|lain)/.test(name)) continue;
    if (new RegExp(`(^|[^a-z])${escapeRegExp(name)}([^a-z]|$)`).test(lower)) return cat;
  }

  const rules = type === 'income' ? INCOME_KEYWORD_RULES : CATEGORY_KEYWORD_RULES;
  for (const rule of rules) {
    if (!rule.pattern.test(value)) continue;
    for (const target of rule.targets) {
      const t = target.toLowerCase();
      const exact = categories.find((c) => c.toLowerCase() === t);
      if (exact) return exact;
    }
    for (const target of rule.targets) {
      const t = target.toLowerCase();
      const partial = categories.find((c) => c.toLowerCase().includes(t));
      if (partial) return partial;
    }
  }
  return null;
}
