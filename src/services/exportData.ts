import type { ExportBundle } from '../types/models';
import { getTodayIsoDate } from '../utils/format';

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv<T extends object>(rows: T[], headers: (keyof T)[]): string {
  const headLine = headers.map((h) => escapeCsvCell(String(h))).join(',');
  const bodyLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h])).join(','),
  );
  return [headLine, ...bodyLines].join('\r\n');
}

export function exportFullJsonBundle(bundle: ExportBundle): void {
  const dateTag = getTodayIsoDate();
  downloadTextFile(
    `pantrypal-export-${bundle.householdId.toLowerCase()}-${dateTag}.json`,
    JSON.stringify(bundle, null, 2),
    'application/json;charset=utf-8',
  );
}

export function exportStockLogsCsv(bundle: ExportBundle): void {
  const dateTag = getTodayIsoDate();
  const csv = toCsv(bundle.stock_logs, [
    'id',
    'itemId',
    'itemName',
    'category',
    'unit',
    'delta',
    'previousStock',
    'newStock',
    'type',
    'timestamp',
    'householdMode',
    'memberCount',
    'note',
  ]);
  downloadTextFile(
    `pantrypal-stock-logs-${dateTag}.csv`,
    csv,
    'text/csv;charset=utf-8',
  );
}

export function exportMenuFeedbackCsv(bundle: ExportBundle): void {
  const dateTag = getTodayIsoDate();
  const csv = toCsv(bundle.menu_feedback, [
    'id',
    'recipeId',
    'recipeName',
    'recipeCategory',
    'action',
    'timestamp',
    'householdMode',
    'featureSnapshot',
  ]);
  downloadTextFile(
    `pantrypal-menu-feedback-${dateTag}.csv`,
    csv,
    'text/csv;charset=utf-8',
  );
}

export function exportTransactionsCsv(bundle: ExportBundle): void {
  const dateTag = getTodayIsoDate();
  const flatRows = bundle.transactions.flatMap((tx) =>
    tx.items.map((line) => ({
      transactionId: tx.id,
      date: tx.date,
      storeName: tx.storeName,
      itemName: line.name,
      category: line.category,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      subtotal: line.subtotal,
      transactionTotal: tx.totalAmount,
    })),
  );
  const csv = toCsv(flatRows, [
    'transactionId',
    'date',
    'storeName',
    'itemName',
    'category',
    'quantity',
    'unit',
    'unitPrice',
    'subtotal',
    'transactionTotal',
  ]);
  downloadTextFile(
    `pantrypal-transaksi-${dateTag}.csv`,
    csv,
    'text/csv;charset=utf-8',
  );
}
