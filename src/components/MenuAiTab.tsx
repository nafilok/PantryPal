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

const MENU_FILTERS: { id: MenuFilterId; label: string }[] = [
  { id: 'semua', label: 'Teratas' },
  { id: 'lengkap', label: 'Bahan lengkap' },
  { id: 'hemat', label: 'Hemat' },
  { id: 'cepat', label: 'Cepat' },
  { id: 'tamu', label: 'Untuk tamu' },
  { id: 'sayur', label: 'Sayur & kuah' },
  { id: 'tumisan', label: 'Tumisan' },
  { id: 'lauk', label: 'Lauk' },
  { id: 'sarapan', label: 'Sarapan' },
];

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
      {/* Header */}
      <div>
        <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#14221C] leading-tight">
          Menu & Saran AI
        </h2>
        <p className="text-[13px] text-[#55645C] mt-0.5">
          Diproses langsung di HP ibu — tetap jalan tanpa internet
        </p>
      </div>

      {/* Modern Segmented Control */}
      <div className="bg-[#EBE5DA] p-1 rounded-2xl grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => onChangeSubTab('menu')}
          className={`min-h-[46px] px-3 py-2 rounded-xl font-semibold text-[13.5px] transition flex items-center justify-center gap-1.5 ${
            activeSubTab === 'menu'
              ? 'bg-white text-[#16382B] shadow-[0_1px_3px_rgba(22,56,43,0.1)]'
              : 'text-[#55645C] hover:text-[#14221C]'
          }`}
        >
          <ChefHat className="w-[18px] h-[18px] shrink-0" />
          <span>Ide Masakan</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('restock')}
          className={`min-h-[46px] px-3 py-2 rounded-xl font-semibold text-[13.5px] transition flex items-center justify-center gap-1.5 num-tabular ${
            activeSubTab === 'restock'
              ? 'bg-white text-[#16382B] shadow-[0_1px_3px_rgba(22,56,43,0.1)]'
              : 'text-[#55645C] hover:text-[#14221C]'
          }`}
        >
          <Sparkles className="w-[18px] h-[18px] shrink-0" />
          <span>Saran Belanja ({restockNeeded.length})</span>
        </button>
      </div>

      {/* ==================== PANEL 1: IDE MASAKAN HARIAN ==================== */}
      {activeSubTab === 'menu' && (
        <div className="space-y-4">
          <div className="card-elevated rounded-[22px] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] text-[#55645C] leading-relaxed">
                Mengutamakan bahan segar di rumah yang perlu segera dimasak untuk{' '}
                <span className="font-semibold text-[#14221C]">
                  {currentModeMeta.emoji} {currentModeMeta.label}
                </span>
                .
              </p>
            </div>

            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {MENU_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMenuFilter(f.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap border transition ${
                    menuFilter === f.id
                      ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                      : 'bg-[#F7F4EE] text-[#55645C] border-[#E8E2D8] hover:border-[#CFC6B8]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {visibleMenus.length === 0 ? (
            <div className="card-elevated rounded-[24px] p-8 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#F2EDE4] text-[#55645C] flex items-center justify-center mx-auto mb-3">
                <ChefHat className="w-6 h-6" />
              </div>
              <p className="font-semibold text-[#14221C]">Belum ada resep di filter ini</p>
              <p className="text-[13px] text-[#55645C] mt-1">
                Pilih filter Teratas untuk melihat semua rekomendasi.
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
                    className="card-elevated rounded-[24px] p-5 space-y-3.5"
                  >
                    {/* Header Resep */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-[#F7F4EE] border border-[#E8E2D8] flex items-center justify-center text-[26px] shrink-0">
                          {rec.recipe.emoji}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-[16px] font-bold tracking-[-0.015em] text-[#14221C] leading-snug">
                            {rec.recipe.name}
                          </h3>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[12px] font-medium text-[#55645C] num-tabular">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#7C8A83]" />
                              {rec.recipe.cookTimeMinutes} mnt
                            </span>
                            <span className="text-[#C8C0B4]">•</span>
                            <span>{rec.recipe.servings} porsi</span>
                            <span className="text-[#C8C0B4]">•</span>
                            <span>±{formatRupiah(rec.recipe.estimatedCost)}</span>
                          </div>
                        </div>
                      </div>

                      <span className="px-2.5 py-1 rounded-full bg-[#16382B] text-[#F5EFE2] text-[11px] font-bold num-tabular shrink-0">
                        {rec.score}%
                      </span>
                    </div>

                    {/* Alasan Ramah Ibu */}
                    <div className="bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl px-3.5 py-2.5 text-[13px] text-[#33413A] leading-relaxed">
                      {rec.expiringUsedNames.length > 0 && (
                        <span className="inline-block mr-1.5 px-2 py-0.5 rounded-md bg-[#FDF0EB] text-[#A63F1E] text-[11px] font-semibold">
                          Segera masak
                        </span>
                      )}
                      {rec.friendlyReason}
                    </div>

                    {/* Status Bahan Utama */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {rec.matchedIngredients.map((m) => (
                          <span
                            key={m.ingredient.canonical}
                            className={`px-2.5 py-1 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 border ${
                              m.isExpiringSoon
                                ? 'bg-[#FDF0EB] text-[#A63F1E] border-[#F5C5B2]'
                                : m.isAvailable
                                  ? 'bg-[#EAF7F0] text-[#157F4B] border-[#C7EBDA]'
                                  : 'bg-[#FDECEC] text-[#C4322B] border-[#F9C9C7]'
                            }`}
                          >
                            {m.isAvailable ? (
                              <Check className="w-3 h-3 stroke-[2.8]" />
                            ) : (
                              <X className="w-3 h-3 stroke-[2.8]" />
                            )}
                            {m.ingredient.label}
                          </span>
                        ))}
                      </div>

                      {missingNames.length > 0 && (
                        <p className="text-[12px] font-semibold text-[#C4322B]">
                          Kurang {missingNames.length} bahan: {missingNames.join(', ')}
                        </p>
                      )}
                    </div>

                    {/* Langkah Singkat */}
                    <button
                      type="button"
                      onClick={() => setExpandedRecipeId(expanded ? null : rec.recipe.id)}
                      className="text-[13px] font-semibold text-[#16382B] flex items-center gap-1 py-0.5"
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
                      <ol className="space-y-2 bg-[#F7F4EE] rounded-2xl p-3.5 text-[13.5px] text-[#33413A]">
                        {rec.recipe.shortSteps.map((step, i) => (
                          <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                            <span className="w-5 h-5 rounded-full bg-[#16382B] text-[#FAF7F1] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 num-tabular">
                              {i + 1}
                            </span>
                            <span>{step}</span>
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
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FDF0EB] border border-[#F2C3B2] text-[#A63F1E] font-semibold text-[13px] hover:bg-[#FAE4DC] active:scale-[0.99] transition flex items-center justify-center gap-2"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          Tambah Bahan Kurang ke Belanja
                        </button>
                      )}

                      <div className="grid grid-cols-4 gap-2">
                        <button
                          type="button"
                          onClick={() => openCookedModal(rec)}
                          className="col-span-2 min-h-[46px] px-3 rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13.5px] hover:bg-[#1E4D3B] active:scale-95 transition flex items-center justify-center gap-1.5"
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
                          className="min-h-[46px] px-2 rounded-xl bg-[#EAF7F0] border border-[#C7EBDA] text-[#157F4B] font-semibold text-[12px] active:scale-95 transition flex items-center justify-center gap-1"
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
                          className="min-h-[46px] px-2 rounded-xl bg-[#F2EDE4] border border-[#E5DFD5] text-[#55645C] font-semibold text-[12px] active:scale-95 transition flex items-center justify-center gap-1"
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
                  className="w-full min-h-[48px] rounded-2xl bg-white border border-[#E0D9CE] text-[#14221C] font-semibold text-[13.5px] hover:border-[#CFC6B8] transition"
                >
                  {showAllMenus
                    ? 'Tampilkan 5 teratas saja'
                    : `Lihat semua ${filteredMenus.length} ide masakan`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== PANEL 2: SARAN BELANJA BULANAN ==================== */}
      {activeSubTab === 'restock' && (
        <div className="space-y-4">
          <section className="card-elevated rounded-[24px] p-5 space-y-3.5">
            <div>
              <h3 className="text-[17px] font-bold tracking-[-0.02em] text-[#14221C]">
                Perkiraan stok habis & belanja
              </h3>
              <p className="text-[13px] text-[#55645C] mt-0.5 num-tabular">
                Untuk <span className="font-semibold text-[#14221C]">{settings.memberCount} orang</span> •{' '}
                {currentModeMeta.emoji} {currentModeMeta.label}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl p-3.5">
              <div>
                <p className="text-[11.5px] font-medium text-[#7C8A83]">Perkiraan total saran</p>
                <p className="text-[18px] font-bold tracking-[-0.02em] text-[#14221C] mt-0.5 num-tabular">
                  {formatRupiah(budgetSummary.totalRecommendedCost)}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium text-[#7C8A83]">Sisa anggaran</p>
                <p
                  className={`text-[18px] font-bold tracking-[-0.02em] mt-0.5 num-tabular ${
                    budgetSummary.isOverBudget ? 'text-[#C2410C]' : 'text-[#157F4B]'
                  }`}
                >
                  {formatRupiah(budgetSummary.remainingBudget)}
                </p>
              </div>
            </div>

            {budgetSummary.isOverBudget && (
              <div className="bg-[#FFF7ED] border border-[#F5CBA7] rounded-2xl p-3.5 flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-[#C2410C] shrink-0 mt-0.5" />
                <div className="text-[13px] text-[#7C2D12] leading-relaxed">
                  <p className="font-semibold num-tabular">
                    Melebihi sisa anggaran sebesar {formatRupiah(budgetSummary.overBudgetAmount)}
                  </p>
                  <p className="text-[12px] mt-1 text-[#9A3412] num-tabular">
                    Barang <strong>Pokok</strong> tetap diprioritaskan.
                    {budgetSummary.deferredCount > 0 &&
                      ` ${budgetSummary.deferredCount} barang tambahan bisa ditunda.`}
                    {budgetSummary.reducedCount > 0 &&
                      ` ${budgetSummary.reducedCount} barang dikurangi sementara.`}
                    {budgetSummary.savingsFromOptimization > 0 &&
                      ` Hemat ${formatRupiah(budgetSummary.savingsFromOptimization)}.`}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {budgetSummary.isOverBudget && (
                <button
                  type="button"
                  onClick={() => handleAddAllRestock(true)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13.5px] active:scale-[0.99] transition num-tabular"
                >
                  Masukkan Sesuai Anggaran ({formatRupiah(budgetSummary.totalAdjustedCost)})
                </button>
              )}
              <button
                type="button"
                onClick={() => handleAddAllRestock(false)}
                className={`w-full min-h-[48px] px-4 rounded-xl font-semibold text-[13.5px] active:scale-[0.99] transition ${
                  budgetSummary.isOverBudget
                    ? 'bg-white border border-[#E0D9CE] text-[#14221C]'
                    : 'bg-[#16382B] text-[#FAF7F1] shadow-xs'
                }`}
              >
                + Masukkan Semua ke Daftar Belanja
              </button>
            </div>
          </section>

          {restockNeeded.length === 0 ? (
            <div className="card-elevated rounded-[24px] p-9 text-center">
              <p className="text-3xl mb-2">🌿</p>
              <p className="font-semibold text-[#14221C] text-[15px]">Semua stok masih aman</p>
              <p className="text-[13px] text-[#55645C] mt-1">
                Belum ada kebutuhan yang mendesak untuk dibeli dalam waktu dekat.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {restockNeeded.map((pred) => {
                const cat = CATEGORY_MAP[pred.item.category];
                const urgencyPill =
                  pred.urgency === 'segera'
                    ? { text: 'Segera habis', cls: 'bg-[#FDECEC] text-[#C4322B]' }
                    : pred.urgency === 'minggu_ini'
                      ? { text: 'Minggu ini', cls: 'bg-[#FEF5E6] text-[#B45309]' }
                      : { text: 'Bulanan', cls: 'bg-[#EAF3F8] text-[#1E5B7B]' };

                return (
                  <div
                    key={pred.item.id}
                    className="card-elevated rounded-[22px] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-[19px] shrink-0 border border-black/5"
                          style={{ backgroundColor: cat.bgLight }}
                        >
                          {cat.emoji}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-semibold text-[#14221C] text-[15px] leading-snug">
                              {pred.item.name}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${urgencyPill.cls}`}
                            >
                              {urgencyPill.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11.5px] font-medium text-[#55645C] num-tabular">
                            <span>Sisa {formatQuantity(pred.item.currentStock, pred.item.unit)}</span>
                            <span className="text-[#C8C0B4]">•</span>
                            <span>{formatShortDateId(pred.predictedDepletionDate)}</span>
                            <span className="text-[#C8C0B4]">•</span>
                            <span
                              className={
                                pred.engineUsed === 'onnx_ml'
                                  ? 'text-[#157F4B] font-semibold'
                                  : 'text-[#7C8A83]'
                              }
                            >
                              {pred.engineUsed === 'onnx_ml'
                                ? 'Pola rumah ibu'
                                : 'Perkiraan awal'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold shrink-0 ${
                          pred.item.priority === 'pokok'
                            ? 'bg-[#EAF7F0] text-[#157F4B]'
                            : 'bg-[#F2EDE4] text-[#55645C]'
                        }`}
                      >
                        {pred.item.priority === 'pokok' ? 'Pokok' : 'Tambahan'}
                      </span>
                    </div>

                    <p className="text-[13px] text-[#33413A] bg-[#F7F4EE] rounded-xl px-3.5 py-2.5 leading-relaxed">
                      {pred.friendlyExplanation}
                    </p>

                    {pred.budgetAction !== 'beli_penuh' && (
                      <div className="text-[12px] font-semibold px-3 py-2 rounded-xl bg-[#FFF7ED] border border-[#F5CBA7] text-[#9A3412] num-tabular">
                        {pred.budgetAction === 'tunda_dulu'
                          ? 'Saran hemat: Barang tambahan ini bisa ditunda dulu agar anggaran aman.'
                          : `Saran hemat: Beli ${formatQuantity(pred.adjustedQtyForBudget, pred.item.unit)} dulu (${formatRupiah(pred.adjustedCostForBudget)}).`}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div>
                        <p className="text-[11px] font-medium text-[#7C8A83]">Saran beli</p>
                        <p className="text-[15.5px] font-bold text-[#14221C] num-tabular">
                          {formatQuantity(pred.recommendedQty, pred.item.unit)}{' '}
                          <span className="text-[13px] font-semibold text-[#16382B]">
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
                        className="min-h-[42px] px-4 rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13px] hover:bg-[#1E4D3B] active:scale-95 transition flex items-center gap-1"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        Belanja
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {restockSafe.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowSafeItems((v) => !v)}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-white border border-[#E8E2D8] text-[#14221C] font-semibold text-[13.5px] flex items-center justify-between num-tabular"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#157F4B]" />
                  Barang yang stoknya masih aman ({restockSafe.length})
                </span>
                {showSafeItems ? (
                  <ChevronUp className="w-4 h-4 text-[#7C8A83]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#7C8A83]" />
                )}
              </button>

              {showSafeItems && (
                <div className="space-y-2 mt-2">
                  {restockSafe.map((pred) => (
                    <div
                      key={pred.item.id}
                      className="bg-white rounded-2xl p-3.5 border border-[#E8E2D8] flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#14221C] text-[13.5px]">
                          {CATEGORY_MAP[pred.item.category].emoji} {pred.item.name}
                        </p>
                        <p className="text-[12px] text-[#55645C] num-tabular">
                          Sisa {formatQuantity(pred.item.currentStock, pred.item.unit)} • cukup ±
                          {Math.round(pred.predictedDaysLeft)} hari
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EAF7F0] text-[#157F4B] text-[11px] font-semibold">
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

      {/* Bottom Sheet Modal "Sudah Dimasak" */}
      {cookingRec && (
        <div className="fixed inset-0 z-50 bg-[#0F1F18]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#F7F4EE] w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] px-5 pt-3 pb-6 shadow-2xl space-y-4 animate-sheet-up">
            <div className="w-10 h-1 rounded-full bg-[#CFC7BA] mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[#14221C]">
                  {cookingRec.recipe.emoji} Sudah masak {cookingRec.recipe.name}?
                </h3>
                <p className="text-[12.5px] text-[#55645C] mt-0.5">
                  Pilih bahan di bawah jika ingin sekalian dikurangi dari stok dapur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCookingRec(null)}
                aria-label="Tutup"
                className="w-10 h-10 rounded-full bg-white border border-[#E8E2D8] flex items-center justify-center text-[#55645C] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deductDraft.length === 0 ? (
              <p className="text-[13.5px] text-[#55645C] bg-white rounded-2xl p-4 border border-[#E8E2D8]">
                Menu ini tetap dicatat sebagai favorit keluarga agar saran menu berikutnya makin sesuai.
              </p>
            ) : (
              <div className="space-y-2">
                {deductDraft.map((row, idx) => (
                  <div
                    key={row.itemId}
                    className="bg-white rounded-2xl p-3 border border-[#E8E2D8] flex items-center gap-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDeductDraft((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, selected: !x.selected } : x)),
                        )
                      }
                      className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center shrink-0 transition ${
                        row.selected
                          ? 'bg-[#16382B] border-[#16382B] text-[#FAF7F1]'
                          : 'border-[#CFC6B8]'
                      }`}
                    >
                      {row.selected && <Check className="w-4 h-4 stroke-[2.8]" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[#14221C] text-[13.5px] truncate">
                        {row.itemName}
                      </p>
                      <p className="text-[11.5px] text-[#7C8A83] num-tabular">
                        Stok sekarang: {row.currentStock} {row.unit}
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
                        className="w-16 min-h-[38px] px-2 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold text-center num-tabular"
                      />
                      <span className="text-[11.5px] font-semibold text-[#55645C]">{row.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleConfirmCooked}
              className="w-full min-h-[52px] rounded-2xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[15px] shadow-xs active:scale-[0.99] transition"
            >
              Catat Sudah Dimasak
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
