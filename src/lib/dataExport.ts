import type { Account, CategoryBudget, Investment, Transaction } from '../types';
import { buildXlsx, type XlsxSheet } from './xlsxWriter';
import { shareNativeFile } from './nativeBridge';

const TYPE_LABEL: Record<string, string> = {
  expense: 'Expense',
  income: 'Income',
  cc_debt: 'Credit card purchase',
  transfer: 'Transfer',
  bank_to_investment: 'To investment',
};

export function buildFinanceWorkbook(data: {
  transactions: Transaction[];
  accounts: Account[];
  investments: Investment[];
  budgets: CategoryBudget[];
}): Uint8Array {
  const accountName = new Map(data.accounts.map((a) => [a.id, a.name]));
  const investmentName = new Map(data.investments.map((i) => [i.id, i.name]));

  const transactions = [...data.transactions].sort((a, b) =>
    a.date === b.date ? (b.createdAt || '').localeCompare(a.createdAt || '') : b.date.localeCompare(a.date)
  );

  const sheets: XlsxSheet[] = [
    {
      name: 'Transactions',
      header: ['Date', 'Type', 'Category', 'Notes', 'Amount (IDR)', 'Account', 'To', 'ID'],
      widths: [12, 18, 24, 36, 16, 22, 22, 24],
      rows: transactions.map((t) => [
        { date: t.date },
        TYPE_LABEL[t.type] || t.type,
        t.category,
        t.notes || '',
        t.amount,
        accountName.get(t.accountId) || t.accountId || '',
        (t.toAccountId && accountName.get(t.toAccountId)) || (t.toInvestmentId && investmentName.get(t.toInvestmentId)) || '',
        t.id,
      ]),
    },
    {
      name: 'Accounts',
      header: ['Name', 'Type', 'Balance (IDR)', 'Credit limit', 'Billing day', 'Due day', 'Account no.'],
      widths: [24, 16, 16, 14, 11, 9, 18],
      rows: data.accounts.map((a) => [
        a.name,
        a.type,
        a.balance,
        a.creditLimit || null,
        a.billingDate || null,
        a.dueDate || null,
        a.accountNumber || a.last4Digits || '',
      ]),
    },
    {
      name: 'Investments',
      header: ['Name', 'Category', 'Platform', 'Units', 'Invested', 'Current value', 'Currency', 'Notes'],
      widths: [24, 16, 16, 10, 16, 16, 10, 30],
      rows: data.investments.map((i) => [
        i.name,
        i.category,
        i.platform || '',
        i.units ?? null,
        i.amountInvested,
        i.currentValue,
        i.currency,
        i.notes || '',
      ]),
    },
    {
      name: 'Budgets',
      header: ['Month', 'Category', 'Monthly limit (IDR)'],
      widths: [12, 24, 18],
      rows: data.budgets.map((b) => [b.month || 'Every month', b.category, b.monthlyLimit]),
    },
  ];

  return buildXlsx(sheets);
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Downloads (web) or shares (Android app) the workbook. */
export async function saveWorkbook(bytes: Uint8Array, fileName: string): Promise<'downloaded' | 'shared'> {
  const shared = await shareNativeFile({
    base64: toBase64(bytes),
    fileName,
    mimeType: XLSX_MIME,
    title: 'Save or open the export',
  });
  if (shared) return 'shared';

  const blob = new Blob([bytes as BlobPart], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export function exportFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `WealthTrack-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.xlsx`;
}
