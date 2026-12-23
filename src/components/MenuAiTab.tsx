import {
  AlertCircle,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Heart,
  Plus,
  ShoppingCart,
  Sparkles,
  ThumbsDown,
  Utensils,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AddShoppingInput } from '../services/householdStore';
import type {
  BudgetOptimizationSummary,
  DepletionPrediction,
  HouseholdSettings,
  MenuFeedbackAction,
  MenuRecommendation,
  Recipe,
} from '../types/models';
import { CATEGORY_MAP, HOUSEHOLD_MODES } from '../types/models';
import { formatQuantity, formatRupiah, formatShortDateId } from '../utils/format';

export type AiSubTab = 'menu' | 'restock';

interface MenuAiTabProps {
  activeSubTab: AiSubTab;
  onChangeSubTab: (tab: AiSubTab) => void;
  settings: HouseholdSettings;
  menuRecommendations: MenuRecommendation[];
  depletionPredictions: DepletionPrediction[];
  budgetSummary: BudgetOptimizationSummary;
  onAddShoppingItems: (inputs: AddShoppingInput[]) => Promise<number>;
  onRecordMenuFeedback: (
    recipe: Recipe,
    action: MenuFeedbackAction,
    featureVector: number[],
  ) => Promise<void>;
  onMarkRecipeCooked: (
    recipe: Recipe,
    deductions: { itemId: string; qty: number }[],
    featureVector: number[],
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

type MenuFilterId = 'semua' | 'lengkap' | 'hemat' | 'cepat' | 'tamu' | 'sayur' | 'lauk' | 'tumisan' | 'sarapan';

export function MenuAiTab({
  activeSubTab,
  onChangeSubTab,
  settings,
  menuRecommendations,
  depletionPredictions,
  budgetSummary,
  onAddShoppingItems,
  onRecordMenuFeedback,
  onMarkRecipeCooked,
  onNotify,
}: MenuAiTabProps) {
  const [menuFilter, setMenuFilter] = useState<MenuFilterId>('semua');
  const [showAllMenus, setShowAllMenus] = useState(false);
  const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);
  const [showSafeItems, setShowSafeItems] = useState(false);

  // State modal "Sudah Dimasak" untuk kurangi stok cepat
  const [cookingRec, setCookingRec] = useState<MenuRecommendation | null>(null);
  const [deductDraft, setDeductDraft] = useState<
    { itemId: string; itemName: string; unit: string; currentStock: number; qty: number; selected: boolean }[]
  >([]);

  const filteredMenus = useMemo(() => {
    return menuRecommendations.filter((rec) => {
      if (menuFilter === 'semua') return true;
      if (menuFilter === 'lengkap') return rec.missingIngredients.length === 0;
      if (menuFilter === 'hemat') return rec.recipe.tags.includes('hemat');
      if (menuFilter === 'cepat') return rec.recipe.cookTimeMinutes <= 20;
      if (menuFilter === 'tamu') return rec.recipe.tags.includes('tamu');
      if (menuFilter === 'sayur') return rec.recipe.category === 'sayur' || rec.recipe.category === 'kuah';
      return rec.recipe.category === menuFilter;
    });
  }, [menuFilter, menuRecommendations]);

  const visibleMenus = showAllMenus ? filteredMenus : filteredMenus.slice(0, 5);

  const restockNeeded = useMemo(
    () => depletionPredictions.filter((p) => p.recommendedQty > 0),
    [depletionPredictions],
  );
  const restockSafe = useMemo(
    () => depletionPredictions.filter((p) => p.recommendedQty <= 0),
    [depletionPredictions],
  );

  const currentModeMeta = HOUSEHOLD_MODES.find((m) => m.id === settings.householdMode)!;

  const openCookedModal = (rec: MenuRecommendation) => {
    const matched = rec.matchedIngredients
      .filter((m) => m.isAvailable && m.matchedPantryItem)
      .map((m) => ({
        itemId: m.matchedPantryItem!.id,
        itemName: m.matchedPantryItem!.name,
        unit: m.matchedPantryItem!.unit,
        currentStock: m.matchedPantryItem!.currentStock,
        qty: Math.min(m.matchedPantryItem!.currentStock, m.ingredient.defaultDeductQty),
        selected: true,
      }));
    setDeductDraft(matched);
    setCookingRec(rec);
  };

  const handleConfirmCooked = async () => {
    if (!cookingRec) return;
    const chosen = deductDraft
      .filter((d) => d.selected && d.qty > 0)
      .map((d) => ({ itemId: d.itemId, qty: d.qty }));
    await onMarkRecipeCooked(cookingRec.recipe, chosen, cookingRec.featureVector);
    onNotify(`"${cookingRec.recipe.name}" dicatat sudah dimasak & stok diperbarui!`);
    setCookingRec(null);
  };

  const handleAddMissingIngredients = async (rec: MenuRecommendation) => {
    if (rec.missingIngredients.length === 0) return;
    const count = await onAddShoppingItems(
      rec.missingIngredients.map((ing) => ({
        itemId: null,
        name: ing.label,
        category: ing.defaultCategory,
        quantity: ing.defaultDeductQty,
        unit: ing.unit,
        estimatedUnitPrice: Math.round(ing.estimatedPrice / Math.max(ing.defaultDeductQty, 1)),
        source: 'ai_menu',
        note: `Bahan untuk ${rec.recipe.name}`,
      })),
    );
    onNotify(`${count} bahan kurang dimasukkan ke Daftar Belanja`);
  };

  const handleAddAllRestock = async (useBudgetOptimized: boolean) => {
    const list = restockNeeded
      .map((p) => {
        const qty = useBudgetOptimized ? p.adjustedQtyForBudget : p.recommendedQty;
        return { p, qty };
      })
      .filter((x) => x.qty > 0);

    if (list.length === 0) {
      onNotify('Tidak ada barang yang perlu dibeli saat ini');
      return;
    }

    const count = await onAddShoppingItems(
      list.map(({ p, qty }) => ({
        itemId: p.item.id,
        name: p.item.name,
        category: p.item.category,
        quantity: qty,
        unit: p.item.unit,
        estimatedUnitPrice: p.item.lastUnitPrice,
        source: 'ai_restock',
        note:
          p.predictedDaysLeft <= 1
            ? 'Stok habis / kritis'
            : `Perkiraan habis ${Math.round(p.predictedDaysLeft)} hari lagi`,
      })),
    );
    onNotify(
      `${count} barang saran belanja masuk ke Daftar Belanja${useBudgetOptimized ? ' (sesuai anggaran)' : ''}!`,
    );
  };

  return (
    <div className="space-y-4">
      {/* Switch 2 Modul AI */}
      <div className="bg-stone-200/75 p-1.5 rounded-2xl grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onChangeSubTab('menu')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-extrabold text-sm transition flex items-center justify-center gap-1.5 ${
            activeSubTab === 'menu'
              ? 'bg-white text-[#1B7A4E] shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <ChefHat className="w-5 h-5 shrink-0" />
          <span>Ide Masakan</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('restock')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-extrabold text-sm transition flex items-center justify-center gap-1.5 ${
            activeSubTab === 'restock'
              ? 'bg-white text-[#1B7A4E] shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Sparkles className="w-5 h-5 shrink-0" />
          <span>Saran Belanja ({restockNeeded.length})</span>
        </button>
      </div>

      {/* ==================== PANEL 1: IDE MASAKAN HARIAN ==================== */}
      {activeSubTab === 'menu' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-4 border border-stone-200 shadow-xs">
            <h2 className="text-lg font-extrabold text-stone-900">
              🍳 Rekomendasi Masakan Hari Ini
            </h2>
            <p className="text-sm text-stone-600 mt-0.5">
              Mengutamakan bahan segar di rumah yang perlu segera dimasak, disesuaikan dengan{' '}
              <strong>
                {currentModeMeta.emoji} {currentModeMeta.label}
              </strong>
              .
            </p>

            {/* Filter Chips */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar mt-3 pb-1">
              {(
                [
                  { id: 'semua', label: '✨ Teratas' },
                  { id: 'lengkap', label: '✅ Bahan Lengkap' },
                  { id: 'hemat', label: '💰 Hemat' },
                  { id: 'cepat', label: '⚡ Cepat' },
                  { id: 'tamu', label: '🍽️ Untuk Tamu' },
                  { id: 'sayur', label: '🥬 Sayur & Kuah' },
                  { id: 'tumisan', label: '🥘 Tumisan' },
                  { id: 'lauk', label: '🍗 Lauk' },
                  { id: 'sarapan', label: '🍳 Sarapan' },
                ] as { id: MenuFilterId; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMenuFilter(f.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition ${
                    menuFilter === f.id
                      ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                      : 'bg-[#FAF7F2] text-stone-700 border-stone-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visibleMenus.length === 0 ? (
            <div className="bg-white rounded-3xl p-7 border border-stone-200 text-center">
              <p className="text-3xl mb-2">🍳</p>
              <p className="font-bold text-stone-800">Belum ada resep di filter ini</p>
              <p className="text-sm text-stone-500 mt-1">
                Coba tekan filter <strong>Teratas</strong> untuk melihat semua saran menu.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {visibleMenus.map((rec) => {
                const expanded = expandedRecipeId === rec.recipe.id;
                const missingNames = rec.missingIngredients.map((m) => m.label);

                return (
                  <article
                    key={rec.recipe.id}
                    className="bg-white rounded-3xl p-4 border border-stone-200/90 shadow-xs space-y-3"
                  >
                    {/* Header Resep */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="text-3xl leading-none mt-0.5 shrink-0">
                          {rec.recipe.emoji}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-base font-extrabold text-stone-900 leading-snug">
                            {rec.recipe.name}
                          </h3>
                          <div className="flex items-center gap-2 flex-wrap mt-1 text-xs font-semibold text-stone-500">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {rec.recipe.cookTimeMinutes} mnt
                            </span>
                            <span>•</span>
                            <span>{rec.recipe.servings} porsi</span>
                            <span>•</span>
                            <span>±{formatRupiah(rec.recipe.estimatedCost)}</span>
                          </div>
                        </div>
                      </div>

                      <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold shrink-0">
                        Cocok {rec.score}%
                      </span>
                    </div>

                    {/* Alasan Ramah Ibu */}
                    <div className="bg-[#FAF7F2] rounded-2xl px-3.5 py-2.5 text-sm text-stone-700 leading-relaxed">
                      {rec.expiringUsedNames.length > 0 && (
                        <span className="inline-block mr-1.5 px-2 py-0.5 rounded-lg bg-orange-100 text-orange-800 text-xs font-extrabold">
                          Segera Masak
                        </span>
                      )}
                      {rec.friendlyReason}
                    </div>

                    {/* Status Bahan Utama */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {rec.matchedIngredients.map((m) => (
                          <span
                            key={m.ingredient.canonical}
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1 ${
                              m.isExpiringSoon
                                ? 'bg-orange-100 text-orange-900 border border-orange-200'
                                : m.isAvailable
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {m.isAvailable ? '✓' : '✕'} {m.ingredient.label}
                          </span>
                        ))}
                      </div>

                      {missingNames.length > 0 && (
                        <p className="text-xs font-bold text-rose-700">
                          Kurang {missingNames.length} bahan: {missingNames.join(', ')}
                        </p>
                      )}
                    </div>

                    {/* Langkah Singkat (Expandable) */}
                    <button
                      type="button"
                      onClick={() => setExpandedRecipeId(expanded ? null : rec.recipe.id)}
                      className="text-xs font-bold text-[#1B7A4E] flex items-center gap-1 py-1"
                    >
                      {expanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" /> Sembunyikan cara masak
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" /> Lihat cara masak singkat
                        </>
                      )}
                    </button>

                    {expanded && (
                      <ol className="list-decimal list-inside space-y-1.5 bg-stone-50 rounded-2xl p-3.5 text-sm text-stone-700">
                        {rec.recipe.shortSteps.map((step, i) => (
                          <li key={i} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                    )}

                    {/* Tombol Aksi */}
                    <div className="space-y-2 pt-1">
                      {rec.missingIngredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleAddMissingIngredients(rec)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-amber-100 border border-amber-300 text-amber-950 font-extrabold text-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          Tambahkan Bahan Kurang ke Belanja
                        </button>
                      )}

                      <div className="grid grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => openCookedModal(rec)}
                          className="col-span-2 min-h-[46px] px-3 rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-sm active:scale-95 transition flex items-center justify-center gap-1.5"
                        >
                          <Utensils className="w-4 h-4" />
                          Sudah Dimasak
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await onRecordMenuFeedback(rec.recipe, 'liked', rec.featureVector);
                            onNotify(`Dicatat! Keluarga suka "${rec.recipe.name}"`);
                          }}
                          className="min-h-[46px] px-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs active:scale-95 transition flex items-center justify-center gap-1"
                        >
                          <Heart className="w-4 h-4" />
                          Suka
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await onRecordMenuFeedback(rec.recipe, 'skipped', rec.featureVector);
                            onNotify(`Oke, "${rec.recipe.name}" dilewati dulu`);
                          }}
                          className="min-h-[46px] px-2 rounded-2xl bg-stone-100 border border-stone-200 text-stone-600 font-bold text-xs active:scale-95 transition flex items-center justify-center gap-1"
                        >
                          <ThumbsDown className="w-4 h-4" />
                          Lewati
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}

              {filteredMenus.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllMenus((v) => !v)}
                  className="w-full min-h-[48px] rounded-2xl bg-white border border-stone-300 text-stone-800 font-bold text-sm"
                >
                  {showAllMenus
                    ? 'Tampilkan 5 Teratas Saja'
                    : `Lihat Semua ${filteredMenus.length} Ide Masakan`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== PANEL 2: SARAN BELANJA BULANAN (AI) ==================== */}
      {activeSubTab === 'restock' && (
        <div className="space-y-4">
          {/* Ringkasan Estimasi & Optimasi Anggaran */}
          <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  ✨ Perkiraan Stok Habis & Belanja
                </h2>
                <p className="text-sm text-stone-600 mt-0.5">
                  Dihitung untuk <strong>{settings.memberCount} orang</strong> •{' '}
                  <strong>
                    {currentModeMeta.emoji} {currentModeMeta.label}
                  </strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#FAF7F2] rounded-2xl p-3.5">
              <div>
                <p className="text-xs font-bold text-stone-500">Perkiraan Total Saran</p>
                <p className="text-lg font-black text-stone-900 mt-0.5">
                  {formatRupiah(budgetSummary.totalRecommendedCost)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-stone-500">Sisa Anggaran Bulan Ini</p>
                <p
                  className={`text-lg font-black mt-0.5 ${
                    budgetSummary.isOverBudget ? 'text-amber-700' : 'text-[#1B7A4E]'
                  }`}
                >
                  {formatRupiah(budgetSummary.remainingBudget)}
                </p>
              </div>
            </div>

            {budgetSummary.isOverBudget && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-sm text-amber-950 leading-relaxed">
                    <p className="font-extrabold">
                      Melebihi sisa anggaran sebesar {formatRupiah(budgetSummary.overBudgetAmount)}
                    </p>
                    <p className="text-xs mt-1 text-amber-900">
                      Tenang Bu, kami sudah pilihkan barang <strong>Pokok</strong> terlebih dahulu.
                      {budgetSummary.deferredCount > 0 &&
                        ` Ada ${budgetSummary.deferredCount} barang tambahan yang bisa ditunda dulu.`}
                      {budgetSummary.reducedCount > 0 &&
                        ` Ada ${budgetSummary.reducedCount} barang yang jumlahnya bisa dikurangi sementara.`}
                      {budgetSummary.savingsFromOptimization > 0 &&
                        ` Hemat ${formatRupiah(budgetSummary.savingsFromOptimization)} (jadi ${formatRupiah(budgetSummary.totalAdjustedCost)}).`}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              {budgetSummary.isOverBudget && (
                <button
                  type="button"
                  onClick={() => handleAddAllRestock(true)}
                  className="flex-1 min-h-[50px] px-4 rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-sm shadow-xs active:scale-[0.99] transition"
                >
                  Masukkan Sesuai Anggaran ({formatRupiah(budgetSummary.totalAdjustedCost)})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleAddAllRestock(false)}
                className={`flex-1 min-h-[50px] px-4 rounded-2xl font-extrabold text-sm active:scale-[0.99] transition ${
                  budgetSummary.isOverBudget
                    ? 'bg-white border border-stone-300 text-stone-800'
                    : 'bg-[#1B7A4E] text-white shadow-xs'
                }`}
              >
                + Masukkan Semua ke Daftar Belanja
              </button>
            </div>
          </section>

          {/* Kartu Barang Perlu Dibeli */}
          {restockNeeded.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center">
              <p className="text-3xl mb-2">🎉</p>
              <p className="font-bold text-stone-900">Semua stok di rumah masih aman!</p>
              <p className="text-sm text-stone-500 mt-1">
                Belum ada barang yang mendesak untuk dibeli dalam waktu dekat.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {restockNeeded.map((pred) => {
                const cat = CATEGORY_MAP[pred.item.category];
                const urgencyPill =
                  pred.urgency === 'segera'
                    ? { text: 'Segera Habis', cls: 'bg-red-100 text-red-700' }
                    : pred.urgency === 'minggu_ini'
                      ? { text: 'Beli Minggu Ini', cls: 'bg-amber-100 text-amber-800' }
                      : { text: 'Stok Bulanan', cls: 'bg-sky-100 text-sky-800' };

                return (
                  <div
                    key={pred.item.id}
                    className="bg-white rounded-3xl p-4 border border-stone-200 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{cat.emoji}</span>
                          <h3 className="font-extrabold text-stone-900 text-base">
                            {pred.item.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${urgencyPill.cls}`}
                          >
                            {urgencyPill.text}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap mt-1 text-xs font-semibold text-stone-500">
                          <span>
                            Sisa: {formatQuantity(pred.item.currentStock, pred.item.unit)}
                          </span>
                          <span>•</span>
                          <span>Habis tgl {formatShortDateId(pred.predictedDepletionDate)}</span>
                          <span>•</span>
                          <span
                            className={
                              pred.engineUsed === 'onnx_ml'
                                ? 'text-[#1B7A4E] font-bold'
                                : 'text-stone-500'
                            }
                          >
                            {pred.engineUsed === 'onnx_ml'
                              ? '✨ Belajar dari kebiasaan rumah'
                              : '📊 Perkiraan awal'}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold shrink-0 ${
                          pred.item.priority === 'pokok'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {pred.item.priority === 'pokok' ? 'Pokok' : 'Tambahan'}
                      </span>
                    </div>

                    <p className="text-sm text-stone-700 bg-[#FAF7F2] rounded-2xl px-3.5 py-2.5 leading-relaxed">
                      {pred.friendlyExplanation}
                    </p>

                    {pred.budgetAction !== 'beli_penuh' && (
                      <div className="text-xs font-bold px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                        {pred.budgetAction === 'tunda_dulu'
                          ? '💡 Saran hemat: Barang tambahan ini bisa ditunda dulu agar anggaran aman.'
                          : `💡 Saran hemat: Bisa beli ${formatQuantity(pred.adjustedQtyForBudget, pred.item.unit)} dulu (${formatRupiah(pred.adjustedCostForBudget)}).`}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div>
                        <p className="text-xs text-stone-500 font-semibold">Saran Beli</p>
                        <p className="text-base font-black text-stone-900">
                          {formatQuantity(pred.recommendedQty, pred.item.unit)}{' '}
                          <span className="text-sm font-bold text-[#1B7A4E]">
                            ({formatRupiah(pred.estimatedCost)})
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          await onAddShoppingItems([
                            {
                              itemId: pred.item.id,
                              name: pred.item.name,
                              category: pred.item.category,
                              quantity: pred.recommendedQty,
                              unit: pred.item.unit,
                              estimatedUnitPrice: pred.item.lastUnitPrice,
                              source: 'ai_restock',
                              note: `Perkiraan habis ${Math.max(1, Math.round(pred.predictedDaysLeft))} hari lagi`,
                            },
                          ]);
                          onNotify(`${pred.item.name} ditambahkan ke Daftar Belanja`);
                        }}
                        className="min-h-[44px] px-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#1B7A4E] font-extrabold text-sm active:scale-95 transition flex items-center gap-1"
                      >
                        <Plus className="w-4 h-4" />
                        Belanja
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Daftar Barang Masih Aman (Collapsible) */}
          {restockSafe.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowSafeItems((v) => !v)}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-white border border-stone-200 text-stone-700 font-bold text-sm flex items-center justify-between"
              >
                <span>🟢 Barang yang Stoknya Masih Aman ({restockSafe.length})</span>
                {showSafeItems ? (
                  <ChevronUp className="w-5 h-5" />
                ) : (
                  <ChevronDown className="w-5 h-5" />
                )}
              </button>

              {showSafeItems && (
                <div className="space-y-2 mt-2">
                  {restockSafe.map((pred) => (
                    <div
                      key={pred.item.id}
                      className="bg-white rounded-2xl p-3.5 border border-stone-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-stone-900 text-sm">
                          {CATEGORY_MAP[pred.item.category].emoji} {pred.item.name}
                        </p>
                        <p className="text-xs text-stone-500">
                          Sisa {formatQuantity(pred.item.currentStock, pred.item.unit)} • cukup ±
                          {Math.round(pred.predictedDaysLeft)} hari
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                        Aman
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal "Sudah Dimasak" (Opsi Kurangi Stok Bahan Utama) */}
      {cookingRec && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FAF7F2] w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-extrabold text-stone-900">
                  {cookingRec.recipe.emoji} Sudah Masak {cookingRec.recipe.name}?
                </h3>
                <p className="text-xs text-stone-600 mt-0.5">
                  Pilih bahan di bawah jika ingin sekalian dikurangi dari stok dapur:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCookingRec(null)}
                className="tap-target p-2 rounded-xl bg-white border border-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deductDraft.length === 0 ? (
              <p className="text-sm text-stone-600 bg-white rounded-2xl p-4 border border-stone-200">
                Menu ini tetap akan dicatat sebagai masakan favorit keluarga agar saran menu besok makin cocok.
              </p>
            ) : (
              <div className="space-y-2">
                {deductDraft.map((row, idx) => (
                  <div
                    key={row.itemId}
                    className="bg-white rounded-2xl p-3 border border-stone-200 flex items-center gap-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDeductDraft((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, selected: !x.selected } : x)),
                        )
                      }
                      className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center shrink-0 ${
                        row.selected
                          ? 'bg-[#1B7A4E] border-[#1B7A4E] text-white'
                          : 'border-stone-300'
                      }`}
                    >
                      {row.selected && <Check className="w-5 h-5 stroke-[3]" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-stone-900 text-sm truncate">{row.itemName}</p>
                      <p className="text-xs text-stone-500">
                        Stok saat ini: {row.currentStock} {row.unit}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max={row.currentStock}
                        value={row.qty}
                        onChange={(e) =>
                          setDeductDraft((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x,
                            ),
                          )
                        }
                        className="w-16 min-h-[40px] px-2 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold text-center"
                      />
                      <span className="text-xs font-bold text-stone-500">{row.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleConfirmCooked}
              className="w-full min-h-[52px] rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-base shadow-sm active:scale-[0.99] transition"
            >
              Catat Sudah Dimasak
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
