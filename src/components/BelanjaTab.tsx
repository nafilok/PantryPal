import {
  Check,
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  Share2,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AddShoppingInput, CheckoutInput } from '../services/householdStore';
import type {
  CategoryId,
  PantryItem,
  ShoppingListItem,
  TransactionLineItem,
  UnitType,
} from '../types/models';
import { CATEGORIES, CATEGORY_MAP, UNITS } from '../types/models';
import {
  buildWhatsAppShoppingText,
  formatQuantity,
  formatRupiah,
  getTodayIsoDate,
  getUnitStep,
} from '../utils/format';

interface BelanjaTabProps {
  householdName: string;
  items: PantryItem[];
  shoppingLists: ShoppingListItem[];
  autoOpenCheckout: boolean;
  onConsumedAutoCheckout: () => void;
  onAddShoppingItems: (inputs: AddShoppingInput[]) => Promise<number>;
  onToggleShoppingItem: (id: string) => Promise<void>;
  onUpdateShoppingItem: (
    id: string,
    patch: Partial<Pick<ShoppingListItem, 'quantity' | 'estimatedUnitPrice'>>,
  ) => Promise<void>;
  onRemoveShoppingItem: (id: string) => Promise<void>;
  onClearChecked: () => Promise<void>;
  onCompleteCheckout: (input: CheckoutInput) => Promise<void>;
  onNotify: (msg: string) => void;
}

const STORE_PRESETS = ['Pasar Pagi', 'Warung Dekat Rumah', 'Minimarket', 'Supermarket', 'Agen Sembako'];

interface DraftCheckoutLine extends TransactionLineItem {
  draftId: string;
  shoppingItemId?: string;
}

export function BelanjaTab({
  householdName,
  items,
  shoppingLists,
  autoOpenCheckout,
  onConsumedAutoCheckout,
  onAddShoppingItems,
  onToggleShoppingItem,
  onUpdateShoppingItem,
  onRemoveShoppingItem,
  onClearChecked,
  onCompleteCheckout,
  onNotify,
}: BelanjaTabProps) {
  const [quickName, setQuickName] = useState('');
  const [quickQty, setQuickQty] = useState(1);
  const [quickUnit, setQuickUnit] = useState<UnitType>('bungkus');
  const [quickCategory, setQuickCategory] = useState<CategoryId>('beras_sembako');
  const [quickPrice, setQuickPrice] = useState(0);

  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [checkoutDate, setCheckoutDate] = useState(getTodayIsoDate());
  const [storeName, setStoreName] = useState('Pasar Pagi');
  const [checkoutLines, setCheckoutLines] = useState<DraftCheckoutLine[]>([]);
  const [savingCheckout, setSavingCheckout] = useState(false);

  const [extraName, setExtraName] = useState('');
  const [extraQty, setExtraQty] = useState(1);
  const [extraUnit, setExtraUnit] = useState<UnitType>('bungkus');
  const [extraPrice, setExtraPrice] = useState(10000);
  const [extraCategory, setExtraCategory] = useState<CategoryId>('bahan_segar');

  const pendingItems = useMemo(
    () => shoppingLists.filter((s) => !s.checked),
    [shoppingLists],
  );
  const checkedItems = useMemo(
    () => shoppingLists.filter((s) => s.checked),
    [shoppingLists],
  );

  const estimatedTotalPending = useMemo(
    () => pendingItems.reduce((sum, s) => sum + s.quantity * s.estimatedUnitPrice, 0),
    [pendingItems],
  );

  const openCheckoutFlow = (sourceList: ShoppingListItem[]) => {
    setCheckoutDate(getTodayIsoDate());
    const mapped: DraftCheckoutLine[] = sourceList.map((s) => ({
      draftId: `draft_${s.id}`,
      shoppingItemId: s.id,
      itemId: s.itemId ?? null,
      name: s.name,
      category: s.category,
      quantity: s.quantity,
      unit: s.unit,
      unitPrice: s.estimatedUnitPrice,
      subtotal: Math.round(s.quantity * s.estimatedUnitPrice),
    }));
    setCheckoutLines(mapped);
    setShowCheckoutModal(true);
  };

  useEffect(() => {
    if (autoOpenCheckout) {
      const seedList = checkedItems.length > 0 ? checkedItems : pendingItems;
      openCheckoutFlow(seedList);
      onConsumedAutoCheckout();
    }
  }, [autoOpenCheckout, checkedItems, onConsumedAutoCheckout, pendingItems]);

  const matchedPantrySuggestions = useMemo(() => {
    const q = quickName.trim().toLowerCase();
    if (q.length < 1) return [];
    return items.filter((i) => i.name.toLowerCase().includes(q)).slice(0, 4);
  }, [items, quickName]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    const matched = items.find(
      (i) => i.name.toLowerCase() === quickName.trim().toLowerCase(),
    );
    await onAddShoppingItems([
      {
        itemId: matched?.id ?? null,
        name: quickName.trim(),
        category: matched?.category ?? quickCategory,
        quantity: Math.max(0.1, quickQty),
        unit: matched?.unit ?? quickUnit,
        estimatedUnitPrice: quickPrice > 0 ? quickPrice : matched?.lastUnitPrice ?? 0,
        source: 'manual',
      },
    ]);
    onNotify(`${quickName.trim()} masuk ke Daftar Belanja`);
    setQuickName('');
    setQuickQty(1);
    setQuickPrice(0);
  };

  const handleShareWhatsApp = async () => {
    const text = buildWhatsAppShoppingText(shoppingLists, householdName);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // clipboard opsional
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    onNotify('Daftar belanja siap dikirim ke WhatsApp (juga disalin!)');
  };

  const handleAddExtraCheckoutLine = () => {
    if (!extraName.trim() || extraQty <= 0) return;
    const matched = items.find(
      (i) => i.name.toLowerCase() === extraName.trim().toLowerCase(),
    );
    const unitPrice = Math.max(0, Math.round(extraPrice));
    setCheckoutLines((prev) => [
      ...prev,
      {
        draftId: `extra_${Date.now()}`,
        itemId: matched?.id ?? null,
        name: extraName.trim(),
        category: matched?.category ?? extraCategory,
        quantity: extraQty,
        unit: matched?.unit ?? extraUnit,
        unitPrice,
        subtotal: Math.round(extraQty * unitPrice),
      },
    ]);
    setExtraName('');
    setExtraQty(1);
    setExtraPrice(10000);
  };

  const checkoutTotal = useMemo(
    () => checkoutLines.reduce((sum, l) => sum + l.subtotal, 0),
    [checkoutLines],
  );

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkoutLines.length === 0) return;
    setSavingCheckout(true);
    try {
      await onCompleteCheckout({
        date: checkoutDate,
        storeName,
        items: checkoutLines.map((l) => ({
          itemId: l.itemId,
          name: l.name,
          category: l.category,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          subtotal: l.subtotal,
        })),
        clearShoppingIds: checkoutLines
          .map((l) => l.shoppingItemId)
          .filter((id): id is string => Boolean(id)),
      });
      setShowCheckoutModal(false);
      onNotify(`Belanja ${formatRupiah(checkoutTotal)} tersimpan & stok otomatis bertambah!`);
    } finally {
      setSavingCheckout(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#14221C] leading-tight">
          Daftar Belanja
        </h2>
        <p className="text-[13px] text-[#55645C] mt-0.5">
          Centang saat di pasar — otomatis tersinkron di HP keluarga
        </p>
      </div>

      {/* Summary & Primary Actions Card */}
      <section className="card-elevated rounded-[24px] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium text-[#55645C] num-tabular">
              {pendingItems.length > 0
                ? `${pendingItems.length} barang belum dibeli`
                : 'Semua barang sudah dibeli'}
            </p>
            <p className="text-[24px] font-bold tracking-[-0.025em] text-[#14221C] mt-0.5 leading-none num-tabular">
              {formatRupiah(estimatedTotalPending)}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#EAF7F0] text-[#157F4B] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="min-h-[48px] px-3.5 rounded-2xl bg-[#15803D] text-white font-semibold text-[13.5px] hover:bg-[#166534] active:scale-[0.98] transition flex items-center justify-center gap-2 shadow-xs"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Kirim ke WA</span>
          </button>

          <button
            type="button"
            onClick={() => openCheckoutFlow(checkedItems.length > 0 ? checkedItems : pendingItems)}
            className="min-h-[48px] px-3.5 rounded-2xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13.5px] hover:bg-[#1E4D3B] active:scale-[0.98] transition flex items-center justify-center gap-2 shadow-xs"
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span className="num-tabular">
              {checkedItems.length > 0 ? `Selesai (${checkedItems.length})` : 'Catat Selesai'}
            </span>
          </button>
        </div>
      </section>

      {/* Form Tambah Cepat */}
      <form
        onSubmit={handleQuickAdd}
        className="card-elevated rounded-[22px] p-4 space-y-3"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Tambah titipan... (misal: Gula Pasir)"
            className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[14.5px] text-[#14221C] placeholder:text-[#8E9A94] focus:outline-none focus:border-[#16382B] focus:bg-white transition"
          />
          <button
            type="submit"
            className="min-h-[46px] px-4 rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13.5px] hover:bg-[#1E4D3B] active:scale-95 transition flex items-center gap-1 shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Tambah
          </button>
        </div>

        {matchedPantrySuggestions.length > 0 && (
          <div className="flex gap-1.5 flex-wrap">
            {matchedPantrySuggestions.map((sug) => (
              <button
                key={sug.id}
                type="button"
                onClick={() => {
                  setQuickName(sug.name);
                  setQuickUnit(sug.unit);
                  setQuickCategory(sug.category);
                  setQuickPrice(sug.lastUnitPrice);
                }}
                className="px-3 py-1.5 rounded-full bg-[#16382B]/8 border border-[#16382B]/15 text-[12px] font-semibold text-[#16382B]"
              >
                {sug.name} ({sug.unit})
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-[#7C8A83] mb-1">Jumlah</label>
            <input
              type="number"
              step="any"
              min="0.1"
              value={quickQty}
              onChange={(e) => setQuickQty(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold num-tabular focus:outline-none focus:border-[#16382B]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#7C8A83] mb-1">Satuan</label>
            <select
              value={quickUnit}
              onChange={(e) => setQuickUnit(e.target.value as UnitType)}
              className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold focus:outline-none focus:border-[#16382B]"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#7C8A83] mb-1">Kategori</label>
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as CategoryId)}
              className="w-full min-h-[40px] px-2 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold focus:outline-none focus:border-[#16382B]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>

      {/* Daftar Belum Dicentang */}
      {pendingItems.length === 0 && checkedItems.length === 0 ? (
        <div className="card-elevated rounded-[24px] p-10 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F2EDE4] text-[#55645C] flex items-center justify-center mx-auto mb-3">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <p className="font-semibold text-[#14221C] text-[15px]">Daftar belanja masih kosong</p>
          <p className="text-[13px] text-[#55645C] mt-1">
            Tambah titipan di atas, atau buka tab Menu & AI untuk buat otomatis.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {pendingItems.map((item) => {
            const cat = CATEGORY_MAP[item.category];
            const step = getUnitStep(item.unit);
            const subtotal = item.quantity * item.estimatedUnitPrice;

            return (
              <div
                key={item.id}
                className="card-elevated rounded-[20px] p-3.5 flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleShoppingItem(item.id)}
                  aria-label={`Tandai ${item.name} sudah dibeli`}
                  className="w-10 h-10 rounded-xl border-2 border-[#CFC6B8] hover:border-[#16382B] bg-[#FAF8F4] flex items-center justify-center shrink-0 active:scale-95 transition"
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[15px] leading-none">{cat.emoji}</span>
                    <p className="font-semibold text-[#14221C] text-[14.5px] leading-snug tracking-[-0.01em]">
                      {item.name}
                    </p>
                    {item.source === 'ai_restock' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FDF0EB] text-[#A63F1E] text-[10px] font-semibold">
                        Saran AI
                      </span>
                    )}
                    {item.source === 'ai_menu' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#16382B]/10 text-[#16382B] text-[10px] font-semibold">
                        Untuk Menu
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] font-medium text-[#55645C] mt-0.5 num-tabular">
                    {formatQuantity(item.quantity, item.unit)}
                    {subtotal > 0 ? ` • ±${formatRupiah(subtotal)}` : ''}
                  </p>
                  {item.note && (
                    <p className="text-[11.5px] text-[#7C8A83] mt-0.5">{item.note}</p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-center bg-[#F7F4EE] border border-[#ECE6DC] rounded-xl p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShoppingItem(item.id, {
                          quantity: Math.max(step, Number((item.quantity - step).toFixed(2))),
                        })
                      }
                      className="w-8 h-8 rounded-lg bg-white text-[#55645C] hover:text-[#14221C] flex items-center justify-center active:scale-95 shadow-2xs"
                      aria-label="Kurangi jumlah"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShoppingItem(item.id, {
                          quantity: Number((item.quantity + step).toFixed(2)),
                        })
                      }
                      className="w-8 h-8 rounded-lg bg-white text-[#16382B] flex items-center justify-center active:scale-95 shadow-2xs"
                      aria-label="Tambah jumlah"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveShoppingItem(item.id)}
                    className="w-8 h-8 rounded-lg text-[#9AA59F] hover:text-[#C4322B] hover:bg-[#FDECEC] flex items-center justify-center transition"
                    aria-label="Hapus item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bagian Sudah Masuk Keranjang */}
      {checkedItems.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[13px] font-semibold text-[#55645C] num-tabular">
              Sudah masuk keranjang ({checkedItems.length})
            </h3>
            <button
              type="button"
              onClick={onClearChecked}
              className="text-[12px] font-semibold text-[#C4322B] py-1 px-2 rounded-lg hover:bg-[#FDECEC]"
            >
              Bersihkan
            </button>
          </div>

          <div className="space-y-2">
            {checkedItems.map((item) => (
              <div
                key={item.id}
                className="bg-[#EFEAE1]/75 rounded-2xl p-3 border border-[#E5DFD5] flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleShoppingItem(item.id)}
                  aria-label={`Batalkan centang ${item.name}`}
                  className="w-10 h-10 rounded-xl bg-[#16382B] text-[#FAF7F1] flex items-center justify-center shrink-0 active:scale-95 transition"
                >
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </button>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-[#6A7871] line-through text-[14.5px] truncate">
                    {item.name}
                  </p>
                  <p className="text-[12px] text-[#7C8A83] num-tabular">
                    {formatQuantity(item.quantity, item.unit)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveShoppingItem(item.id)}
                  className="w-9 h-9 rounded-xl text-[#9AA59F] hover:text-[#C4322B] flex items-center justify-center"
                  aria-label={`Hapus ${item.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCheckoutFlow(checkedItems)}
            className="w-full min-h-[52px] rounded-2xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[15px] shadow-[0_6px_20px_-6px_rgba(22,56,43,0.45)] active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-5 h-5" />
            Simpan & Tambah Otomatis ke Stok
          </button>
        </section>
      )}

      {/* Bottom Sheet Modal Selesai Belanja */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-[#0F1F18]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#F7F4EE] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] px-5 pt-3 pb-6 shadow-2xl animate-sheet-up">
            <div className="w-10 h-1 rounded-full bg-[#CFC7BA] mx-auto mb-4 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[#14221C]">
                  Catat Belanja Selesai
                </h3>
                <p className="text-[12px] text-[#55645C] mt-0.5">
                  Stok dapur & harga terakhir akan diperbarui otomatis
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                aria-label="Tutup modal belanja"
                className="w-10 h-10 rounded-full bg-white border border-[#E8E2D8] flex items-center justify-center text-[#55645C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckout} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[#55645C] mb-1">
                    Tanggal belanja
                  </label>
                  <input
                    type="date"
                    required
                    value={checkoutDate}
                    onChange={(e) => setCheckoutDate(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-white border border-[#E0D9CE] text-[14px] font-medium focus:outline-none focus:border-[#16382B]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#55645C] mb-1">
                    Tempat (opsional)
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Pasar / Warung"
                    className="w-full min-h-[46px] px-3 rounded-xl bg-white border border-[#E0D9CE] text-[14px] font-medium focus:outline-none focus:border-[#16382B]"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {STORE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStoreName(preset)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap border transition ${
                      storeName === preset
                        ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                        : 'bg-white text-[#55645C] border-[#E8E2D8]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {/* Barang yang Dibeli */}
              <div className="space-y-2.5">
                <p className="text-[13px] font-semibold text-[#14221C] num-tabular">
                  Barang yang dibeli ({checkoutLines.length})
                </p>

                {checkoutLines.length === 0 ? (
                  <p className="text-[13px] text-[#55645C] bg-white rounded-2xl p-4 border border-[#E8E2D8] text-center">
                    Belum ada barang. Tambahkan di kotak bawah ini ya, Bu.
                  </p>
                ) : (
                  checkoutLines.map((line, idx) => (
                    <div
                      key={line.draftId}
                      className="bg-white rounded-2xl p-3.5 border border-[#E8E2D8] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#14221C] text-[14px]">
                          {CATEGORY_MAP[line.category].emoji} {line.name}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutLines((prev) =>
                              prev.filter((x) => x.draftId !== line.draftId),
                            )
                          }
                          className="p-1.5 text-[#9AA59F] hover:text-[#C4322B]"
                          aria-label={`Hapus ${line.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2 items-center">
                        <div>
                          <label className="text-[11px] font-medium text-[#7C8A83]">
                            Jumlah ({line.unit})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0.1"
                            value={line.quantity}
                            onChange={(e) => {
                              const qty = Math.max(0.1, Number(e.target.value));
                              setCheckoutLines((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, quantity: qty, subtotal: Math.round(qty * x.unitPrice) }
                                    : x,
                                ),
                              );
                            }}
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13.5px] font-semibold num-tabular"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-[#7C8A83]">
                            Harga/{line.unit}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={line.unitPrice}
                            onChange={(e) => {
                              const price = Math.max(0, Number(e.target.value));
                              setCheckoutLines((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? { ...x, unitPrice: price, subtotal: Math.round(x.quantity * price) }
                                    : x,
                                ),
                              );
                            }}
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13.5px] font-semibold num-tabular"
                          />
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] font-medium text-[#7C8A83]">
                            Subtotal
                          </span>
                          <span className="text-[13.5px] font-bold text-[#16382B] num-tabular">
                            {formatRupiah(line.subtotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tambah Barang Ekstra */}
              <div className="bg-white rounded-2xl p-3.5 border border-dashed border-[#CFC6B8] space-y-2.5">
                <p className="text-[12px] font-semibold text-[#55645C]">
                  + Tambah barang lain yang ikut dibeli
                </p>
                <input
                  type="text"
                  value={extraName}
                  onChange={(e) => setExtraName(e.target.value)}
                  placeholder="Nama barang (misal: Kecap Manis)"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13.5px]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={extraQty}
                    onChange={(e) => setExtraQty(Number(e.target.value))}
                    placeholder="Qty"
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold num-tabular"
                  />
                  <select
                    value={extraUnit}
                    onChange={(e) => setExtraUnit(e.target.value as UnitType)}
                    className="min-h-[40px] px-2 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={extraPrice}
                    onChange={(e) => setExtraPrice(Number(e.target.value))}
                    placeholder="Harga satuan"
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold num-tabular"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={extraCategory}
                    onChange={(e) => setExtraCategory(e.target.value as CategoryId)}
                    className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[12px] font-semibold"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddExtraCheckoutLine}
                    className="px-4 min-h-[40px] rounded-xl bg-[#16382B] text-[#FAF7F1] text-[12px] font-semibold"
                  >
                    Tambahkan
                  </button>
                </div>
              </div>

              {/* Total & Submit */}
              <div className="bg-[#16382B] text-[#FAF7F1] rounded-2xl p-4 flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#C8DFD4]">Total belanja</span>
                <span className="text-[22px] font-bold tracking-[-0.02em] num-tabular">
                  {formatRupiah(checkoutTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingCheckout || checkoutLines.length === 0}
                className="w-full min-h-[52px] rounded-2xl bg-[#D9633B] text-white font-semibold text-[15px] shadow-sm hover:bg-[#C6552F] disabled:opacity-50 active:scale-[0.99] transition"
              >
                {savingCheckout ? 'Menyimpan...' : 'Simpan & Tambah ke Stok Rumah'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
