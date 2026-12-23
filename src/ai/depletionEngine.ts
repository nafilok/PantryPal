import type {
  BudgetOptimizationSummary,
  CategoryId,
  DepletionPrediction,
  HouseholdMode,
  HouseholdSettings,
  PantryItem,
  StockLog,
} from '../types/models';
import {
  addDaysToIsoDate,
  formatQuantity,
  getDaysBetween,
  getDaysUntilExpiry,
  roundToUnitStep,
} from '../utils/format';
import { getDepletionBundle, ort, type DepletionFeatureConfig } from './onnxRuntime';

const DEFAULT_CATEGORIES: CategoryId[] = [
  'beras_sembako',
  'bumbu_dapur',
  'bahan_segar',
  'minuman_camilan',
  'kebersihan_toiletries',
  'gas_galon_lainnya',
];

const DEFAULT_MODES: HouseholdMode[] = ['normal', 'hemat', 'ada_tamu', 'puasa_lebaran'];

const DEFAULT_MODE_MULTIPLIERS: Record<HouseholdMode, number> = {
  normal: 1.0,
  hemat: 0.84,
  ada_tamu: 1.4,
  puasa_lebaran: 1.25,
};

function clip(val: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, val));
}

interface ItemUsageStats {
  avgDailyUsage7d: number;
  avgDailyUsage30d: number;
  ewmaDailyUsage: number;
  cycleCount: number;
  daysSinceLastRestock: number;
}

/**
 * Menghitung rata-rata pemakaian harian 7 hari, 30 hari, EWMA, dan jumlah siklus
 * dari riwayat stock_logs. Untuk barang baru (belum ada log pemakaian),
 * digunakan prior heuristik yang realistis berdasarkan batas minimum & anggota keluarga.
 */
function computeUsageStats(
  item: PantryItem,
  logs: StockLog[],
  memberCount: number,
): ItemUsageStats {
  const now = new Date();
  const itemLogs = logs
    .filter((l) => l.itemId === item.id)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const usageLogs = itemLogs.filter((l) => l.type === 'pemakaian' && l.delta < 0);
  const restockLogs = itemLogs.filter((l) => l.type === 'restock' && l.delta > 0);

  // Siklus pemakaian/restock untuk menentukan kapan beralih dari EWMA ke Model ONNX
  const cycleCount = usageLogs.length > 0 ? usageLogs.length + restockLogs.length : 0;

  const daysSinceLastRestock = getDaysBetween(item.lastRestockedAt, now);

  // Hitung pemakaian 7 hari & 30 hari dari log negatif
  let totalUsed7d = 0;
  let totalUsed30d = 0;
  let oldestLogDays = 0;

  // EWMA harian (alpha = 0.35 -> lebih peka pada pola minggu terakhir)
  const dailyBuckets = new Map<number, number>();

  for (const log of usageLogs) {
    const ageDays = getDaysBetween(log.timestamp, now);
    const usedQty = Math.abs(log.delta);
    if (ageDays <= 30) {
      totalUsed30d += usedQty;
      oldestLogDays = Math.max(oldestLogDays, ageDays);
      const dayBucket = Math.floor(ageDays);
      dailyBuckets.set(dayBucket, (dailyBuckets.get(dayBucket) ?? 0) + usedQty);
    }
    if (ageDays <= 7) {
      totalUsed7d += usedQty;
    }
  }

  let avgDailyUsage7d = totalUsed7d / 7;
  const activeWindow30 = Math.max(7, Math.min(30, Math.ceil(oldestLogDays) || 14));
  let avgDailyUsage30d = totalUsed30d / activeWindow30;

  let ewmaDailyUsage = 0;
  if (totalUsed30d > 0) {
    // Hitung EWMA dari hari ke-14 (lama) menuju hari ke-0 (hari ini)
    const alpha = 0.32;
    let running = avgDailyUsage30d;
    for (let day = 14; day >= 0; day--) {
      const observed = dailyBuckets.get(day) ?? 0;
      // Hanya tarik turun perlahan saat hari tanpa log karena ibu biasanya mencatat beberapa hari sekali
      const effectiveDayVal = observed > 0 ? observed : running * 0.88;
      running = alpha * effectiveDayVal + (1 - alpha) * running;
    }
    ewmaDailyUsage = Math.max(0.01, running);
    if (avgDailyUsage7d <= 0) avgDailyUsage7d = avgDailyUsage30d;
    if (avgDailyUsage30d <= 0) avgDailyUsage30d = avgDailyUsage7d;
  } else {
    // Prior awal saat barang baru ditambahkan & belum ada riwayat pemakaian sama sekali
    const familyScale = clip(memberCount / 4, 0.5, 2.2);
    const baseWindowDays =
      item.perishability === 'cepat_busuk'
        ? 4.5
        : item.category === 'gas_galon_lainnya'
          ? 12
          : item.category === 'kebersihan_toiletries'
            ? 24
            : 14;
    const referenceStock = Math.max(item.minStock, item.currentStock * 0.5, 0.5);
    const priorDaily = (referenceStock / baseWindowDays) * familyScale;
    avgDailyUsage7d = priorDaily;
    avgDailyUsage30d = priorDaily;
    ewmaDailyUsage = priorDaily;
  }

  return {
    avgDailyUsage7d,
    avgDailyUsage30d,
    ewmaDailyUsage,
    cycleCount,
    daysSinceLastRestock,
  };
}

/**
 * Membangun vektor 22 fitur float32 yang 100% identik dengan ml_pipeline/train_depletion_model.py
 */
export function buildDepletionFeatureVector(
  item: PantryItem,
  stats: ItemUsageStats,
  settings: HouseholdSettings,
  config?: DepletionFeatureConfig | null,
): number[] {
  const bounds = config?.bounds ?? {
    days_since_last_restock: [0, 180],
    member_count: [1, 15],
    stock_to_min_ratio: [0, 20],
    naive_days_left_7d: [0, 120],
    naive_days_left_30d: [0, 120],
    usage_acceleration: [0.1, 5.0],
    days_to_expiry: [0, 180],
  };

  const categories = config?.categories ?? DEFAULT_CATEGORIES;
  const modes = config?.household_modes ?? DEFAULT_MODES;

  const currentStock = Math.max(0, item.currentStock);
  const minStock = Math.max(0.05, item.minStock);
  const avg7d = Math.max(0, stats.avgDailyUsage7d);
  const avg30d = Math.max(0, stats.avgDailyUsage30d);

  const daysSinceRestock = clip(
    stats.daysSinceLastRestock,
    bounds.days_since_last_restock[0],
    bounds.days_since_last_restock[1],
  );
  const memberCount = clip(
    settings.memberCount,
    bounds.member_count[0],
    bounds.member_count[1],
  );
  const stockToMinRatio = clip(
    currentStock / Math.max(minStock, 0.1),
    bounds.stock_to_min_ratio[0],
    bounds.stock_to_min_ratio[1],
  );
  const naiveDays7d = clip(
    currentStock / Math.max(avg7d, 0.01),
    bounds.naive_days_left_7d[0],
    bounds.naive_days_left_7d[1],
  );
  const naiveDays30d = clip(
    currentStock / Math.max(avg30d, 0.01),
    bounds.naive_days_left_30d[0],
    bounds.naive_days_left_30d[1],
  );
  const usageAccel = clip(
    avg7d / Math.max(avg30d, 0.01),
    bounds.usage_acceleration[0],
    bounds.usage_acceleration[1],
  );

  const isPerishable = item.perishability === 'cepat_busuk' ? 1 : 0;
  const isStaple = item.priority === 'pokok' ? 1 : 0;
  const rawExpiry = getDaysUntilExpiry(item.expiryDate);
  const daysToExpiry = clip(
    rawExpiry === null ? 180 : Math.max(0, rawExpiry),
    bounds.days_to_expiry[0],
    bounds.days_to_expiry[1],
  );

  const catOhe = categories.map((c) => (item.category === c ? 1 : 0));
  const modeOhe = modes.map((m) => (settings.householdMode === m ? 1 : 0));

  return [
    Math.log1p(currentStock),
    Math.log1p(avg7d),
    Math.log1p(avg30d),
    daysSinceRestock,
    memberCount,
    stockToMinRatio,
    naiveDays7d,
    naiveDays30d,
    usageAccel,
    isPerishable,
    isStaple,
    daysToExpiry,
    ...catOhe,
    ...modeOhe,
  ];
}

function buildFriendlyExplanation(
  item: PantryItem,
  predictedDaysLeft: number,
  recommendedQty: number,
  horizonDays: number,
): string {
  const horizonLabel = horizonDays <= 7 ? '1 minggu' : horizonDays <= 15 ? '2 minggu' : '1 bulan';

  if (item.currentStock <= 0.001) {
    return `Stok sudah habis. Disarankan beli ${formatQuantity(recommendedQty, item.unit)} agar aman untuk ${horizonLabel}.`;
  }

  const roundedDays = Math.max(1, Math.round(predictedDaysLeft));
  if (recommendedQty <= 0) {
    return `Stok masih aman sekitar ${roundedDays} hari lagi, belum perlu belanja sekarang.`;
  }

  if (roundedDays <= 3) {
    return `Diperkirakan habis ${roundedDays} hari lagi! Sebaiknya segera beli ${formatQuantity(recommendedQty, item.unit)} untuk aman ${horizonLabel}.`;
  }

  return `Diperkirakan habis ${roundedDays} hari lagi, disarankan beli ${formatQuantity(recommendedQty, item.unit)} untuk aman ${horizonLabel}.`;
}

export interface DepletionEngineResult {
  predictions: DepletionPrediction[];
  budgetSummary: BudgetOptimizationSummary;
}

/**
 * Menjalankan Modul AI #1 (Hybrid EWMA Cold-Start + ONNX Runtime Web Regressor)
 * beserta optimasi anggaran bulanan.
 */
export async function runDepletionAndRestockAI(
  items: PantryItem[],
  stockLogs: StockLog[],
  settings: HouseholdSettings,
  spentThisMonth: number,
): Promise<DepletionEngineResult> {
  const bundle = await getDepletionBundle();
  const minCyclesForMl = bundle?.config.cold_start_min_cycles ?? 3;
  const modeMultipliers =
    (bundle?.config.mode_multipliers as Record<HouseholdMode, number> | undefined) ??
    DEFAULT_MODE_MULTIPLIERS;
  const modeMult = modeMultipliers[settings.householdMode] ?? 1.0;

  const statsMap = new Map<string, ItemUsageStats>();
  const mlCandidates: { item: PantryItem; vector: number[] }[] = [];

  for (const item of items) {
    const stats = computeUsageStats(item, stockLogs, settings.memberCount);
    statsMap.set(item.id, stats);
    if (bundle && stats.cycleCount >= minCyclesForMl && item.currentStock > 0) {
      mlCandidates.push({
        item,
        vector: buildDepletionFeatureVector(item, stats, settings, bundle.config),
      });
    }
  }

  // Batch ONNX inference langsung di browser untuk semua barang yang sudah lulus cold-start
  const onnxDaysMap = new Map<string, number>();
  if (bundle && mlCandidates.length > 0) {
    try {
      const featureLen = bundle.config.feature_count;
      const flat = new Float32Array(mlCandidates.length * featureLen);
      mlCandidates.forEach((entry, rowIdx) => {
        for (let c = 0; c < featureLen; c++) {
          flat[rowIdx * featureLen + c] = entry.vector[c] ?? 0;
        }
      });

      const inputTensor = new ort.Tensor('float32', flat, [mlCandidates.length, featureLen]);
      const results = await bundle.session.run({
        [bundle.config.input_name]: inputTensor,
      });
      const outTensor = results[bundle.config.output_name];
      const outData = outTensor.data as Float32Array;

      mlCandidates.forEach((entry, rowIdx) => {
        const predDays = clip(Number(outData[rowIdx] ?? 0), 0, 120);
        onnxDaysMap.set(entry.item.id, predDays);
      });
    } catch (err) {
      console.warn('[AI Depletion] Gagal menjalankan sesi ONNX, pakai fallback EWMA:', err);
    }
  }

  const rawPredictions: DepletionPrediction[] = items.map((item) => {
    const stats = statsMap.get(item.id)!;
    const usedOnnx = onnxDaysMap.has(item.id);

    let predictedDaysLeft = 0;
    if (item.currentStock <= 0.001) {
      predictedDaysLeft = 0;
    } else if (usedOnnx) {
      predictedDaysLeft = onnxDaysMap.get(item.id)!;
    } else {
      // Fase Cold-Start: EWMA + mode rumah + batas kedaluwarsa
      const blendedDaily = (0.65 * stats.ewmaDailyUsage + 0.35 * stats.avgDailyUsage30d) * modeMult;
      const rawDays = item.currentStock / Math.max(blendedDaily, 0.01);
      const expDays = getDaysUntilExpiry(item.expiryDate);
      predictedDaysLeft =
        item.perishability === 'cepat_busuk' && expDays !== null && expDays >= 0 && expDays < rawDays
          ? clip(0.75 * expDays + 0.25 * rawDays, 0, 120)
          : clip(rawDays, 0, 120);
    }

    // Laju pemakaian efektif harian yang konsisten dengan prediksi sisa hari
    const effectiveDailyUsage =
      item.currentStock > 0.001 && predictedDaysLeft > 0.4
        ? item.currentStock / predictedDaysLeft
        : Math.max(stats.ewmaDailyUsage, stats.avgDailyUsage30d) * modeMult;

    // Bahan cepat busuk cukup direkomendasikan stok segar 7 hari agar tidak mubazir
    const targetHorizonDays =
      item.perishability === 'cepat_busuk'
        ? Math.min(7, settings.restockHorizonDays)
        : settings.restockHorizonDays;

    const safetyBuffer = item.minStock * (item.priority === 'pokok' ? 0.45 : 0.2);
    const shouldRestock =
      item.currentStock <= item.minStock ||
      predictedDaysLeft <= (item.perishability === 'cepat_busuk' ? 4 : 10);

    let recommendedQty = 0;
    if (shouldRestock) {
      const targetQty = effectiveDailyUsage * targetHorizonDays + safetyBuffer;
      const needed = Math.max(targetQty - item.currentStock, item.minStock * 0.5);
      recommendedQty = roundToUnitStep(needed, item.unit);
    }

    const estimatedCost = Math.round(recommendedQty * item.lastUnitPrice);

    let urgency: DepletionPrediction['urgency'] = 'aman';
    if (item.currentStock <= 0.001 || predictedDaysLeft <= 3) {
      urgency = 'segera';
    } else if (predictedDaysLeft <= 7 || item.currentStock <= item.minStock) {
      urgency = 'minggu_ini';
    } else if (recommendedQty > 0) {
      urgency = 'bulanan';
    }

    return {
      item,
      predictedDaysLeft: Number(predictedDaysLeft.toFixed(1)),
      predictedDepletionDate: addDaysToIsoDate(predictedDaysLeft),
      recommendedQty,
      estimatedCost,
      avgDailyUsage7d: Number(stats.avgDailyUsage7d.toFixed(2)),
      avgDailyUsage30d: Number(stats.avgDailyUsage30d.toFixed(2)),
      cycleCount: stats.cycleCount,
      engineUsed: usedOnnx ? 'onnx_ml' : 'ewma_cold_start',
      urgency,
      friendlyExplanation: buildFriendlyExplanation(
        item,
        predictedDaysLeft,
        recommendedQty,
        targetHorizonDays,
      ),
      budgetAction: 'beli_penuh',
      adjustedQtyForBudget: recommendedQty,
      adjustedCostForBudget: estimatedCost,
    };
  });

  // Urutkan: paling mendesak dulu, lalu pokok sebelum sekunder, lalu sisa hari terpendek
  const urgencyRank = { segera: 0, minggu_ini: 1, bulanan: 2, aman: 3 };
  rawPredictions.sort((a, b) => {
    if (urgencyRank[a.urgency] !== urgencyRank[b.urgency]) {
      return urgencyRank[a.urgency] - urgencyRank[b.urgency];
    }
    if (a.item.priority !== b.item.priority) {
      return a.item.priority === 'pokok' ? -1 : 1;
    }
    return a.predictedDaysLeft - b.predictedDaysLeft;
  });

  // ================= OPTIMASI ANGGARAN BULANAN =================
  const remainingBudget = Math.max(0, settings.monthlyBudget - spentThisMonth);
  const totalRecommendedCost = rawPredictions.reduce((sum, p) => sum + p.estimatedCost, 0);
  const isOverBudget = totalRecommendedCost > remainingBudget;

  let runningCost = totalRecommendedCost;
  let deferredCount = 0;
  let reducedCount = 0;

  if (isOverBudget) {
    // Langkah 1: Tunda barang sekunder yang belum habis benar
    for (let i = rawPredictions.length - 1; i >= 0 && runningCost > remainingBudget; i--) {
      const p = rawPredictions[i];
      if (p.recommendedQty <= 0) continue;
      if (p.item.priority === 'sekunder') {
        p.budgetAction = 'tunda_dulu';
        p.adjustedQtyForBudget = 0;
        p.adjustedCostForBudget = 0;
        runningCost -= p.estimatedCost;
        deferredCount += 1;
      }
    }

    // Langkah 2: Jika masih melebihi anggaran, kurangi separuh jumlah beli barang pokok yang belum kritis
    for (let i = rawPredictions.length - 1; i >= 0 && runningCost > remainingBudget; i--) {
      const p = rawPredictions[i];
      if (p.adjustedQtyForBudget <= 0) continue;
      if (p.item.priority === 'pokok' && p.predictedDaysLeft > 2) {
        const reducedQty = roundToUnitStep(p.recommendedQty * 0.55, p.item.unit);
        if (reducedQty < p.recommendedQty) {
          const reducedCost = Math.round(reducedQty * p.item.lastUnitPrice);
          runningCost -= p.adjustedCostForBudget - reducedCost;
          p.budgetAction = 'kurangi_dulu';
          p.adjustedQtyForBudget = reducedQty;
          p.adjustedCostForBudget = reducedCost;
          reducedCount += 1;
        }
      }
    }
  }

  const totalAdjustedCost = rawPredictions.reduce((sum, p) => sum + p.adjustedCostForBudget, 0);

  return {
    predictions: rawPredictions,
    budgetSummary: {
      monthlyBudget: settings.monthlyBudget,
      spentThisMonth,
      remainingBudget,
      totalRecommendedCost,
      totalAdjustedCost,
      isOverBudget,
      overBudgetAmount: Math.max(0, totalRecommendedCost - remainingBudget),
      savingsFromOptimization: Math.max(0, totalRecommendedCost - totalAdjustedCost),
      deferredCount,
      reducedCount,
    },
  };
}
