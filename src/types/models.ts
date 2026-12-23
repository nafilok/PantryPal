export type CategoryId =
  | 'beras_sembako'
  | 'bumbu_dapur'
  | 'bahan_segar'
  | 'minuman_camilan'
  | 'kebersihan_toiletries'
  | 'gas_galon_lainnya';

export type UnitType =
  | 'kg'
  | 'gram'
  | 'liter'
  | 'ml'
  | 'bungkus'
  | 'botol'
  | 'ikat'
  | 'butir'
  | 'renteng'
  | 'dus';

export type HouseholdMode = 'normal' | 'hemat' | 'ada_tamu' | 'puasa_lebaran';

export type ItemPriority = 'pokok' | 'sekunder';
export type ItemPerishability = 'cepat_busuk' | 'tahan_lama';
export type StockStatus = 'habis' | 'menipis' | 'aman';
export type StockLogType = 'restock' | 'pemakaian' | 'koreksi';
export type MenuFeedbackAction = 'cooked' | 'liked' | 'skipped';
export type RecipeCategory = 'sayur' | 'lauk' | 'tumisan' | 'sarapan' | 'kuah';
export type RecipeTag = 'hemat' | 'cepat' | 'tamu' | 'harian' | 'sahur' | 'berbuka' | 'sehat';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  bgLight: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'beras_sembako',
    label: 'Beras & Sembako',
    shortLabel: 'Sembako',
    emoji: '🌾',
    color: '#D97706',
    bgLight: '#FEF3C7',
  },
  {
    id: 'bumbu_dapur',
    label: 'Bumbu Dapur',
    shortLabel: 'Bumbu',
    emoji: '🧄',
    color: '#B45309',
    bgLight: '#FFEDD5',
  },
  {
    id: 'bahan_segar',
    label: 'Bahan Segar',
    shortLabel: 'Segar',
    emoji: '🥬',
    color: '#15803D',
    bgLight: '#DCFCE7',
  },
  {
    id: 'minuman_camilan',
    label: 'Minuman & Camilan',
    shortLabel: 'Minuman',
    emoji: '☕',
    color: '#7C3AED',
    bgLight: '#EDE9FE',
  },
  {
    id: 'kebersihan_toiletries',
    label: 'Kebersihan & Mandi',
    shortLabel: 'Kebersihan',
    emoji: '🧼',
    color: '#0284C7',
    bgLight: '#E0F2FE',
  },
  {
    id: 'gas_galon_lainnya',
    label: 'Gas, Galon & Lainnya',
    shortLabel: 'Gas & Galon',
    emoji: '🔥',
    color: '#DC2626',
    bgLight: '#FEE2E2',
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CategoryId, CategoryMeta>,
);

export const UNITS: UnitType[] = [
  'kg',
  'gram',
  'liter',
  'ml',
  'bungkus',
  'botol',
  'ikat',
  'butir',
  'renteng',
  'dus',
];

export interface HouseholdModeMeta {
  id: HouseholdMode;
  label: string;
  shortLabel: string;
  description: string;
  emoji: string;
  multiplier: number;
}

export const HOUSEHOLD_MODES: HouseholdModeMeta[] = [
  {
    id: 'normal',
    label: 'Hari Biasa',
    shortLabel: 'Normal',
    description: 'Pola masak dan belanja rutin sehari-hari',
    emoji: '🏡',
    multiplier: 1.0,
  },
  {
    id: 'hemat',
    label: 'Mode Hemat',
    shortLabel: 'Hemat',
    description: 'Prioritaskan bahan pokok & menu ekonomis',
    emoji: '💰',
    multiplier: 0.84,
  },
  {
    id: 'ada_tamu',
    label: 'Ada Tamu / Acara',
    shortLabel: 'Ada Tamu',
    description: 'Stok cepat terpakai, sarankan menu istimewa',
    emoji: '🍽️',
    multiplier: 1.4,
  },
  {
    id: 'puasa_lebaran',
    label: 'Puasa / Lebaran',
    shortLabel: 'Puasa/Lebaran',
    description: 'Kebutuhan sembako, bumbu & minuman meningkat',
    emoji: '🌙',
    multiplier: 1.25,
  },
];

/** Firestore: households/{householdId}/items/{itemId} */
export interface PantryItem {
  id: string;
  name: string;
  category: CategoryId;
  currentStock: number;
  minStock: number;
  unit: UnitType;
  lastUnitPrice: number;
  priority: ItemPriority;
  perishability: ItemPerishability;
  expiryDate?: string | null; // YYYY-MM-DD
  lastRestockedAt: string; // ISO string
  createdAt: string;
  updatedAt: string;
}

/** Firestore: households/{householdId}/stock_logs/{logId} */
export interface StockLog {
  id: string;
  itemId: string;
  itemName: string;
  category: CategoryId;
  unit: UnitType;
  delta: number; // positif = masuk/restock, negatif = pemakaian
  previousStock: number;
  newStock: number;
  type: StockLogType;
  timestamp: string; // ISO string
  householdMode: HouseholdMode;
  memberCount: number;
  note?: string;
}

/** Firestore: households/{householdId}/shopping_lists/{shopItemId} */
export interface ShoppingListItem {
  id: string;
  itemId?: string | null;
  name: string;
  category: CategoryId;
  quantity: number;
  unit: UnitType;
  estimatedUnitPrice: number;
  checked: boolean;
  source: 'manual' | 'ai_restock' | 'ai_menu';
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionLineItem {
  itemId?: string | null;
  name: string;
  category: CategoryId;
  quantity: number;
  unit: UnitType;
  unitPrice: number;
  subtotal: number;
}

/** Firestore: households/{householdId}/transactions/{txId} */
export interface TransactionRecord {
  id: string;
  date: string; // YYYY-MM-DD
  storeName: string;
  totalAmount: number;
  items: TransactionLineItem[];
  note?: string;
  createdAt: string;
}

/** Firestore: households/{householdId}/menu_feedback/{fbId} */
export interface MenuFeedback {
  id: string;
  recipeId: string;
  recipeName: string;
  recipeCategory: RecipeCategory;
  action: MenuFeedbackAction;
  timestamp: string; // ISO string
  householdMode: HouseholdMode;
  featureSnapshot: number[]; // exact 16 float32 vector untuk retraining Python
}

/** Firestore: households/{householdId}/settings/main */
export interface HouseholdSettings {
  householdId: string;
  householdName: string;
  monthlyBudget: number;
  memberCount: number;
  householdMode: HouseholdMode;
  restockHorizonDays: number;
  updatedAt: string;
}

export interface RecipeIngredient {
  canonical: string;
  label: string;
  defaultDeductQty: number;
  unit: UnitType;
  defaultCategory: CategoryId;
  estimatedPrice: number;
}

export interface Recipe {
  id: string;
  name: string;
  emoji: string;
  category: RecipeCategory;
  cookTimeMinutes: number;
  servings: number;
  estimatedCost: number;
  tags: RecipeTag[];
  mainIngredients: RecipeIngredient[];
  optionalIngredients: string[];
  shortSteps: string[];
}

export interface DepletionPrediction {
  item: PantryItem;
  predictedDaysLeft: number;
  predictedDepletionDate: string; // YYYY-MM-DD
  recommendedQty: number;
  estimatedCost: number;
  avgDailyUsage7d: number;
  avgDailyUsage30d: number;
  cycleCount: number;
  engineUsed: 'onnx_ml' | 'ewma_cold_start';
  urgency: 'segera' | 'minggu_ini' | 'bulanan' | 'aman';
  friendlyExplanation: string;
  budgetAction: 'beli_penuh' | 'kurangi_dulu' | 'tunda_dulu';
  adjustedQtyForBudget: number;
  adjustedCostForBudget: number;
}

export interface BudgetOptimizationSummary {
  monthlyBudget: number;
  spentThisMonth: number;
  remainingBudget: number;
  totalRecommendedCost: number;
  totalAdjustedCost: number;
  isOverBudget: boolean;
  overBudgetAmount: number;
  savingsFromOptimization: number;
  deferredCount: number;
  reducedCount: number;
}

export interface MatchedIngredientInfo {
  ingredient: RecipeIngredient;
  matchedPantryItem: PantryItem | null;
  isAvailable: boolean;
  isExpiringSoon: boolean;
  daysUntilExpiry: number | null;
}

export interface MenuRecommendation {
  recipe: Recipe;
  score: number; // 0..100
  engineUsed: 'onnx_ml' | 'hybrid_fallback';
  matchedIngredients: MatchedIngredientInfo[];
  missingIngredients: RecipeIngredient[];
  availableMainCount: number;
  totalMainCount: number;
  expiringUsedNames: string[];
  friendlyReason: string;
  featureVector: number[]; // disimpan ke menu_feedback saat ibu memberi respons
}

export interface ExportBundle {
  exportedAt: string;
  appVersion: string;
  householdId: string;
  settings: HouseholdSettings;
  items: PantryItem[];
  stock_logs: StockLog[];
  shopping_lists: ShoppingListItem[];
  transactions: TransactionRecord[];
  menu_feedback: MenuFeedback[];
}

export interface AiEngineStatus {
  depletionModelLoaded: boolean;
  menuModelLoaded: boolean;
  depletionModelVersion: string;
  menuModelVersion: string;
  depletionAlgorithm: string;
  menuAlgorithm: string;
  lastError?: string;
}

export type SyncStatusMode = 'local_demo' | 'syncing' | 'synced' | 'offline_cached' | 'error';
