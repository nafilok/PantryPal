import { INDONESIAN_RECIPES } from '../data/recipes';
import type {
  HouseholdMode,
  HouseholdSettings,
  MatchedIngredientInfo,
  MenuFeedback,
  MenuRecommendation,
  PantryItem,
  Recipe,
  RecipeCategory,
} from '../types/models';
import {
  doesItemMatchIngredient,
  getDaysBetween,
  getDaysUntilExpiry,
  isExpiringSoon,
  normalizeText,
} from '../utils/format';
import { getMenuRankerBundle, ort } from './onnxRuntime';

function clip(val: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, val));
}

// Precompute IDF (Inverse Document Frequency) atas seluruh bahan pada dataset resep
const recipeTokenSets: Map<string, Map<string, number>> = new Map();
const idfScores: Map<string, number> = new Map();

(function initTfIdfIndex() {
  const docFreq = new Map<string, number>();
  const totalDocs = INDONESIAN_RECIPES.length;

  for (const recipe of INDONESIAN_RECIPES) {
    const tf = new Map<string, number>();
    for (const main of recipe.mainIngredients) {
      const tok = normalizeText(main.canonical);
      tf.set(tok, (tf.get(tok) ?? 0) + 2.0); // bahan utama bobot 2x
    }
    for (const opt of recipe.optionalIngredients) {
      const tok = normalizeText(opt);
      tf.set(tok, (tf.get(tok) ?? 0) + 0.65);
    }
    recipeTokenSets.set(recipe.id, tf);
    for (const tok of tf.keys()) {
      docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
    }
  }

  for (const [tok, df] of docFreq.entries()) {
    idfScores.set(tok, Math.log((totalDocs + 1) / (df + 1)) + 1.0);
  }
})();

function computeTfIdfCosine(
  recipe: Recipe,
  availableItems: PantryItem[],
): number {
  const recipeTf = recipeTokenSets.get(recipe.id);
  if (!recipeTf || availableItems.length === 0) return 0;

  // Bangun bobot stok rumah (bahan segar hampir kedaluwarsa mendapat bobot prioritas 1.8x)
  let dot = 0;
  let normRecipe = 0;
  let normPantry = 0;

  for (const [tok, tfVal] of recipeTf.entries()) {
    const idf = idfScores.get(tok) ?? 1.0;
    const rWeight = tfVal * idf;
    normRecipe += rWeight * rWeight;

    const matched = availableItems.find((it) => doesItemMatchIngredient(it.name, tok));
    if (matched) {
      const expBoost = isExpiringSoon(matched.expiryDate, 4) ? 1.8 : 1.0;
      const surplusBoost = matched.currentStock >= matched.minStock * 2 ? 1.2 : 1.0;
      const pWeight = idf * expBoost * surplusBoost;
      dot += rWeight * pWeight;
      normPantry += pWeight * pWeight;
    }
  }

  if (normRecipe <= 0 || normPantry <= 0) return 0;
  return clip(dot / (Math.sqrt(normRecipe) * Math.sqrt(normPantry)), 0, 1);
}

function computeModeTagMatch(recipe: Recipe, mode: HouseholdMode): number {
  const tags = new Set(recipe.tags);
  if (mode === 'hemat') {
    if (tags.has('hemat')) return 1.0;
    return recipe.estimatedCost <= 30000 ? 0.55 : 0.1;
  }
  if (mode === 'ada_tamu') {
    if (tags.has('tamu')) return 1.0;
    return recipe.estimatedCost >= 30000 ? 0.45 : 0.25;
  }
  if (mode === 'puasa_lebaran') {
    if (tags.has('sahur') || tags.has('berbuka')) return 0.95;
    if (tags.has('tamu') || tags.has('cepat')) return 0.75;
    return 0.4;
  }
  // normal
  if (tags.has('harian') || tags.has('cepat')) return 0.85;
  return 0.6;
}

interface FeedbackStats {
  likeRateByRecipe: Map<string, number>;
  skipRateByRecipe: Map<string, number>;
  daysSinceCookedByRecipe: Map<string, number>;
  categoryAffinity: Map<RecipeCategory, number>;
}

function summarizeFeedback(feedback: MenuFeedback[]): FeedbackStats {
  const counts = new Map<string, { pos: number; skip: number; total: number }>();
  const lastCooked = new Map<string, number>();
  const catCounts = new Map<RecipeCategory, { pos: number; total: number }>();

  for (const fb of feedback) {
    const entry = counts.get(fb.recipeId) ?? { pos: 0, skip: 0, total: 0 };
    if (fb.action === 'cooked') {
      entry.pos += 1.4;
      const ageDays = getDaysBetween(fb.timestamp);
      const prevMin = lastCooked.get(fb.recipeId);
      if (prevMin === undefined || ageDays < prevMin) {
        lastCooked.set(fb.recipeId, ageDays);
      }
    } else if (fb.action === 'liked') {
      entry.pos += 1.0;
    } else if (fb.action === 'skipped') {
      entry.skip += 1.0;
    }
    entry.total += 1;
    counts.set(fb.recipeId, entry);

    const catEntry = catCounts.get(fb.recipeCategory) ?? { pos: 0, total: 0 };
    if (fb.action === 'cooked' || fb.action === 'liked') catEntry.pos += 1;
    catEntry.total += 1;
    catCounts.set(fb.recipeCategory, catEntry);
  }

  const likeRateByRecipe = new Map<string, number>();
  const skipRateByRecipe = new Map<string, number>();
  for (const [rid, c] of counts.entries()) {
    // Laplace smoothing agar resep baru mulai netral (0.5)
    likeRateByRecipe.set(rid, clip((c.pos + 1) / (c.total + 2), 0, 1));
    skipRateByRecipe.set(rid, clip((c.skip + 0.4) / (c.total + 2), 0, 1));
  }

  const categoryAffinity = new Map<RecipeCategory, number>();
  for (const [cat, c] of catCounts.entries()) {
    categoryAffinity.set(cat, clip((c.pos + 1.5) / (c.total + 3), 0, 1));
  }

  return {
    likeRateByRecipe,
    skipRateByRecipe,
    daysSinceCookedByRecipe: lastCooked,
    categoryAffinity,
  };
}

function deterministicFallbackScore(f: number[]): number {
  const [
    mainCov,
    optCov,
    missingMain,
    expRatio,
    surplusRatio,
    cookNorm,
    costNorm,
    modeMatch,
    ,
    isCepat,
    ,
    pastLike,
    pastSkip,
    daysCookedNorm,
    catAff,
    tfidfSim,
  ] = f;

  const logit =
    -2.9 +
    3.2 * mainCov +
    0.45 * optCov -
    0.55 * missingMain +
    2.0 * expRatio +
    0.55 * surplusRatio -
    0.6 * cookNorm -
    0.35 * costNorm +
    1.2 * modeMatch +
    0.25 * isCepat +
    1.35 * (pastLike - 0.5) -
    1.3 * pastSkip +
    1.0 * daysCookedNorm +
    0.7 * (catAff - 0.5) +
    1.15 * tfidfSim;

  return 1 / (1 + Math.exp(-logit));
}

function buildFriendlyMenuReason(
  recipe: Recipe,
  expiringUsedNames: string[],
  missingCount: number,
  mode: HouseholdMode,
): string {
  const parts: string[] = [];

  if (expiringUsedNames.length > 0) {
    parts.push(`Bantu habiskan ${expiringUsedNames.slice(0, 2).join(' & ')} sebelum layu`);
  }

  if (missingCount === 0) {
    parts.push('semua bahan utama sudah ada di dapur');
  } else if (missingCount === 1) {
    parts.push('tinggal tambah 1 bahan lagi');
  } else {
    parts.push(`perlu belanja ${missingCount} bahan tambahan`);
  }

  if (mode === 'hemat' && recipe.tags.includes('hemat')) {
    parts.push('pas untuk Mode Hemat');
  } else if (mode === 'ada_tamu' && recipe.tags.includes('tamu')) {
    parts.push('cocok disajikan untuk tamu');
  } else if (recipe.cookTimeMinutes <= 15) {
    parts.push(`cepat dimasak (${recipe.cookTimeMinutes} menit)`);
  }

  const combined = parts.join(' • ');
  return combined.charAt(0).toUpperCase() + combined.slice(1) + '.';
}

/**
 * Menjalankan Modul AI #2: Perankingan Ide Menu Harian Client-Side
 * (Pencocokan Bahan + TF-IDF Cosine + Prioritas Anti-Mubazir + ONNX Ranker Model)
 */
export async function runMenuRecommendationAI(
  items: PantryItem[],
  feedback: MenuFeedback[],
  settings: HouseholdSettings,
): Promise<MenuRecommendation[]> {
  const availableItems = items.filter((it) => it.currentStock > 0.001);
  const fbStats = summarizeFeedback(feedback);
  const bundle = await getMenuRankerBundle();

  interface PreparedCandidate {
    recipe: Recipe;
    matchedIngredients: MatchedIngredientInfo[];
    missingIngredients: Recipe['mainIngredients'];
    availableMainCount: number;
    expiringUsedNames: string[];
    featureVector: number[];
  }

  const prepared: PreparedCandidate[] = INDONESIAN_RECIPES.map((recipe) => {
    const matchedIngredients: MatchedIngredientInfo[] = recipe.mainIngredients.map((ing) => {
      const matchedPantry =
        availableItems.find((it) => doesItemMatchIngredient(it.name, ing.canonical)) ?? null;
      const daysExp = matchedPantry ? getDaysUntilExpiry(matchedPantry.expiryDate) : null;
      return {
        ingredient: ing,
        matchedPantryItem: matchedPantry,
        isAvailable: matchedPantry !== null,
        isExpiringSoon: matchedPantry !== null && isExpiringSoon(matchedPantry.expiryDate, 4),
        daysUntilExpiry: daysExp,
      };
    });

    const availableMain = matchedIngredients.filter((m) => m.isAvailable);
    const missingIngredients = matchedIngredients
      .filter((m) => !m.isAvailable)
      .map((m) => m.ingredient);
    const expiringUsedNames = availableMain
      .filter((m) => m.isExpiringSoon && m.matchedPantryItem)
      .map((m) => m.matchedPantryItem!.name);

    const totalMain = Math.max(1, recipe.mainIngredients.length);
    const mainCoverage = availableMain.length / totalMain;

    const optMatchedCount = recipe.optionalIngredients.filter((opt) =>
      availableItems.some((it) => doesItemMatchIngredient(it.name, opt)),
    ).length;
    const optCoverage =
      recipe.optionalIngredients.length > 0
        ? optMatchedCount / recipe.optionalIngredients.length
        : 0.7;

    const expiringRatio = availableMain.filter((m) => m.isExpiringSoon).length / totalMain;
    const surplusRatio =
      availableMain.filter(
        (m) =>
          m.matchedPantryItem &&
          m.matchedPantryItem.currentStock >= Math.max(m.matchedPantryItem.minStock * 1.8, 1),
      ).length / totalMain;

    const cookTimeNorm = clip(recipe.cookTimeMinutes / 90, 0, 1.5);
    const estCostNorm = clip(recipe.estimatedCost / 100000, 0, 2.0);
    const modeTagMatch = computeModeTagMatch(recipe, settings.householdMode);

    const isHemat = recipe.tags.includes('hemat') ? 1 : 0;
    const isCepat = recipe.tags.includes('cepat') ? 1 : 0;
    const isTamu = recipe.tags.includes('tamu') ? 1 : 0;

    const pastLikeRate = fbStats.likeRateByRecipe.get(recipe.id) ?? 0.5;
    const pastSkipRate = fbStats.skipRateByRecipe.get(recipe.id) ?? 0.2;
    const daysSinceCooked = fbStats.daysSinceCookedByRecipe.get(recipe.id);
    const daysSinceCookedNorm =
      daysSinceCooked === undefined ? 1.0 : clip(daysSinceCooked / 14, 0, 1);
    const categoryAffinity = fbStats.categoryAffinity.get(recipe.category) ?? 0.5;
    const tfidfSim = computeTfIdfCosine(recipe, availableItems);

    // Exact 16 fitur float32 identik dengan ml_pipeline/train_menu_ranker.py
    const featureVector: number[] = [
      clip(mainCoverage, 0, 1),
      clip(optCoverage, 0, 1),
      clip(missingIngredients.length, 0, 10),
      clip(expiringRatio, 0, 1),
      clip(surplusRatio, 0, 1),
      cookTimeNorm,
      estCostNorm,
      clip(modeTagMatch, 0, 1),
      isHemat,
      isCepat,
      isTamu,
      clip(pastLikeRate, 0, 1),
      clip(pastSkipRate, 0, 1),
      clip(daysSinceCookedNorm, 0, 1),
      clip(categoryAffinity, 0, 1),
      clip(tfidfSim, 0, 1),
    ];

    return {
      recipe,
      matchedIngredients,
      missingIngredients,
      availableMainCount: availableMain.length,
      expiringUsedNames,
      featureVector,
    };
  });

  // Batch ONNX inference atas seluruh 43 resep sekaligus (< 2 ms)
  let onnxProbs: number[] | null = null;
  if (bundle) {
    try {
      const featureLen = bundle.config.feature_count;
      const flat = new Float32Array(prepared.length * featureLen);
      prepared.forEach((cand, rowIdx) => {
        for (let c = 0; c < featureLen; c++) {
          flat[rowIdx * featureLen + c] = cand.featureVector[c] ?? 0;
        }
      });

      const inputTensor = new ort.Tensor('float32', flat, [prepared.length, featureLen]);
      const results = await bundle.session.run({
        [bundle.config.input_name]: inputTensor,
      });
      const probTensor = results[bundle.config.output_name];
      const data = probTensor.data as Float32Array;
      const posIdx = bundle.config.positive_class_index ?? 1;
      const numClasses = probTensor.dims[1] ?? 2;

      onnxProbs = prepared.map((_, idx) => clip(Number(data[idx * numClasses + posIdx] ?? 0), 0, 1));
    } catch (err) {
      console.warn('[AI Menu] Gagal menjalankan ONNX ranker, pakai skor lokal:', err);
      onnxProbs = null;
    }
  }

  const recommendations: MenuRecommendation[] = prepared.map((cand, idx) => {
    const rawProb = onnxProbs
      ? onnxProbs[idx]
      : deterministicFallbackScore(cand.featureVector);

    // Penalti halus jika sama sekali tidak punya bahan utama agar tidak naik ke posisi teratas
    const adjustedProb = cand.availableMainCount === 0 ? rawProb * 0.25 : rawProb;

    return {
      recipe: cand.recipe,
      score: Math.round(clip(adjustedProb * 100, 1, 99)),
      engineUsed: onnxProbs ? 'onnx_ml' : 'hybrid_fallback',
      matchedIngredients: cand.matchedIngredients,
      missingIngredients: cand.missingIngredients,
      availableMainCount: cand.availableMainCount,
      totalMainCount: cand.recipe.mainIngredients.length,
      expiringUsedNames: cand.expiringUsedNames,
      friendlyReason: buildFriendlyMenuReason(
        cand.recipe,
        cand.expiringUsedNames,
        cand.missingIngredients.length,
        settings.householdMode,
      ),
      featureVector: cand.featureVector,
    };
  });

  recommendations.sort((a, b) => b.score - a.score);
  return recommendations;
}
