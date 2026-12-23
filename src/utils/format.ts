import type {
  CategoryId,
  PantryItem,
  ShoppingListItem,
  StockStatus,
  UnitType,
} from '../types/models';
import { CATEGORY_MAP } from '../types/models';

export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export function formatNumberId(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toFixed(maxDecimals));
  return rounded.toString().replace('.', ',');
}

export function formatQuantity(qty: number, unit: UnitType): string {
  const decimals = unit === 'kg' || unit === 'liter' ? 1 : 0;
  return `${formatNumberId(qty, decimals)} ${unit}`;
}

export function getUnitStep(unit: UnitType): number {
  switch (unit) {
    case 'kg':
    case 'liter':
      return 0.5;
    case 'gram':
    case 'ml':
      return 100;
    case 'butir':
    case 'bungkus':
    case 'botol':
    case 'ikat':
    case 'renteng':
    case 'dus':
    default:
      return 1;
  }
}

export function roundToUnitStep(value: number, unit: UnitType): number {
  if (value <= 0) return 0;
  const step = getUnitStep(unit);
  const rounded = Math.ceil(value / step) * step;
  return Number(rounded.toFixed(2));
}

export function getStockStatus(item: Pick<PantryItem, 'currentStock' | 'minStock'>): StockStatus {
  if (item.currentStock <= 0.001) return 'habis';
  if (item.currentStock <= item.minStock) return 'menipis';
  return 'aman';
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + Math.max(0, Math.round(days)));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysUntilExpiry(expiryDate?: string | null): number | null {
  if (!expiryDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

export function isExpiringSoon(expiryDate?: string | null, withinDays = 4): boolean {
  const diff = getDaysUntilExpiry(expiryDate);
  return diff !== null && diff <= withinDays;
}

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatShortDateId(isoOrDate: string): string {
  const normalized = isoOrDate.length === 10 ? `${isoOrDate}T00:00:00` : isoOrDate;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return `${d.getDate()} ${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatMonthLabelId(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const mIdx = Number(mStr) - 1;
  if (Number.isNaN(mIdx) || mIdx < 0 || mIdx > 11) return yearMonth;
  return `${MONTH_NAMES_SHORT[mIdx]} ${yStr.slice(2)}`;
}

export function getYearMonth(isoOrDate: string): string {
  return isoOrDate.slice(0, 7);
}

export function getDaysBetween(fromIso: string, toDate = new Date()): number {
  const from = new Date(fromIso);
  if (Number.isNaN(from.getTime())) return 0;
  return Math.max(0, (toDate.getTime() - from.getTime()) / 86400000);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateHouseholdCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `RUMAH-${code}`;
}

const INGREDIENT_SYNONYMS: Record<string, string[]> = {
  telur: ['telur ayam', 'telor', 'telur negeri', 'telur kampung'],
  beras: ['beras putih', 'beras pulen', 'beras ramos', 'beras pandan'],
  'minyak goreng': ['minyak', 'minyak kelapa', 'minyak sayur'],
  cabai: ['cabe', 'cabai merah', 'cabai rawit', 'cabe merah', 'cabe rawit'],
  'bawang merah': ['bamer', 'brambang'],
  'bawang putih': ['baput'],
  'kecap manis': ['kecap'],
  ayam: ['daging ayam', 'ayam potong', 'ayam negeri', 'ayam broiler', 'fillet ayam'],
  ikan: ['ikan kembung', 'ikan tongkol', 'ikan lele', 'ikan nila', 'ikan goreng'],
  bayam: ['daun bayam', 'bayam hijau'],
  kangkung: ['daun kangkung'],
  sawi: ['sawi hijau', 'sawi putih', 'caisim', 'pakcoy'],
  'mi instan': ['mie instan', 'indomie', 'mie goreng', 'mie kuah', 'mie telur'],
  tahu: ['tahu putih', 'tahu kuning', 'tahu pong', 'tahu sutra'],
  tempe: ['tempe papan', 'tempe daun'],
  'daun bawang': ['bawang daun', 'loncang'],
  santan: ['santan instan', 'santan kara', 'kelapa parut'],
  'tepung terigu': ['terigu', 'tepung serbaguna', 'tepung bumbu'],
  tomat: ['tomat merah', 'tomat sayur'],
  wortel: ['wortel segar'],
  kentang: ['kentang kuning'],
  buncis: ['baby buncis'],
  tauge: ['toge', 'kecambah'],
  'kacang panjang': ['kacang panjang segar'],
  'labu siam': ['jipang', 'labu'],
  kol: ['kubis'],
  jagung: ['jagung manis'],
  teri: ['ikan teri', 'teri medan', 'teri nasi'],
  roti: ['roti tawar'],
  susu: ['susu uht', 'susu cair'],
};

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mencocokkan nama bahan resep (canonical) dengan nama barang stok rumah tangga Indonesia.
 */
export function doesItemMatchIngredient(itemName: string, ingredientCanonical: string): boolean {
  const normItem = normalizeText(itemName);
  const normIng = normalizeText(ingredientCanonical);
  if (!normItem || !normIng) return false;
  if (normItem.includes(normIng) || normIng.includes(normItem)) return true;

  const synonyms = INGREDIENT_SYNONYMS[normIng] ?? [];
  for (const syn of synonyms) {
    const normSyn = normalizeText(syn);
    if (normItem.includes(normSyn) || normSyn.includes(normItem)) {
      return true;
    }
  }
  return false;
}

export function buildWhatsAppShoppingText(
  items: ShoppingListItem[],
  householdName: string,
): string {
  const pending = items.filter((i) => !i.checked);
  if (pending.length === 0) {
    return `Daftar Belanja ${householdName} saat ini sudah beres semua!`;
  }

  const grouped = new Map<CategoryId, ShoppingListItem[]>();
  for (const item of pending) {
    const list = grouped.get(item.category) ?? [];
    list.push(item);
    grouped.set(item.category, list);
  }

  let totalEst = 0;
  const lines: string[] = [
    `🛒 *Daftar Belanja ${householdName}*`,
    `📅 ${formatShortDateId(getTodayIsoDate())}`,
    '',
  ];

  for (const [catId, catItems] of grouped.entries()) {
    const meta = CATEGORY_MAP[catId];
    lines.push(`*${meta.emoji} ${meta.label}*`);
    for (const item of catItems) {
      const sub = item.quantity * item.estimatedUnitPrice;
      totalEst += sub;
      const priceNote = sub > 0 ? ` (±${formatRupiah(sub)})` : '';
      lines.push(`• ${item.name} — ${formatQuantity(item.quantity, item.unit)}${priceNote}`);
    }
    lines.push('');
  }

  if (totalEst > 0) {
    lines.push(`💰 *Perkiraan Total: ${formatRupiah(totalEst)}*`);
  }
  lines.push('_Dibuat otomatis dengan PantryPal_');
  return lines.join('\n');
}
