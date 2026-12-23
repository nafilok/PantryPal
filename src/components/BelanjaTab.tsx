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

  // Tambahan baris manual di dalam modal checkout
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

  // Saran autocomplete dari daftar stok yang ada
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
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900">Daftar Belanja Keluarga</h2>
          <p className="text-sm text-stone-500">
            Centang barang saat di pasar — otomatis tersinkron di HP ibu & anak
          </p>
        </div>
      </div>

      {/* Aksi Utama: Share WA & Catat Selesai Belanja */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleShareWhatsApp}
          className="min-h-[50px] px-3.5 py-3 rounded-2xl bg-[#16A34A] text-white font-extrabold text-sm shadow-xs hover:bg-[#15803D] active:scale-95 transition flex items-center justify-center gap-2"
        >
          <Share2 className="w-4 h-4 shrink-0" />
          <span>Bagikan ke WA</span>
        </button>

        <button
          type="button"
          onClick={() => openCheckoutFlow(checkedItems.length > 0 ? checkedItems : pendingItems)}
          className="min-h-[50px] px-3.5 py-3 rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-sm shadow-xs hover:bg-[#15633E] active:scale-95 transition flex items-center justify-center gap-2"
        >
          <Receipt className="w-4 h-4 shrink-0" />
          <span>
            {checkedItems.length > 0
              ? `Selesai (${checkedItems.length})`
              : 'Catat Belanja'}
          </span>
        </button>
      </div>

      {/* Form Tambah Cepat */}
      <form
        onSubmit={handleQuickAdd}
        className="bg-white rounded-3xl p-4 border border-stone-200/90 shadow-xs space-y-3"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Tambah titipan belanja... (misal: Gula Pasir)"
            className="flex-1 min-h-[46px] px-3.5 rounded-2xl bg-[#FAF7F2] border border-stone-200 text-base focus:outline-none focus:ring-2 focus:ring-[#1B7A4E]"
          />
          <button
            type="submit"
            className="min-h-[46px] px-4 rounded-2xl bg-stone-900 text-white font-bold text-sm active:scale-95 transition flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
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
                className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900"
              >
                {sug.name} ({sug.unit})
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[11px] font-bold text-stone-500">Jumlah</label>
            <input
              type="number"
              step="any"
              min="0.1"
              value={quickQty}
              onChange={(e) => setQuickQty(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-stone-500">Satuan</label>
            <select
              value={quickUnit}
              onChange={(e) => setQuickUnit(e.target.value as UnitType)}
              className="w-full min-h-[42px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-stone-500">Kategori</label>
            <select
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value as CategoryId)}
              className="w-full min-h-[42px] px-2 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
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

      {/* Ringkasan Perkiraan */}
      {pendingItems.length > 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-800">
              {pendingItems.length} barang belum dibeli
            </p>
            <p className="text-base font-black text-emerald-950">
              Perkiraan: {formatRupiah(estimatedTotalPending)}
            </p>
          </div>
          <ShoppingBag className="w-6 h-6 text-[#1B7A4E]" />
        </div>
      )}

      {/* Daftar Belum Dicentang */}
      {pendingItems.length === 0 && checkedItems.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center">
          <p className="text-3xl mb-2">🛒</p>
          <p className="font-bold text-stone-800">Daftar belanja masih kosong</p>
          <p className="text-sm text-stone-500 mt-1">
            Tambah titipan di atas, atau buka tab <strong>Menu & AI</strong> untuk bikin daftar belanja otomatis.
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
                className="bg-white rounded-2xl p-3.5 border border-stone-200 shadow-xs flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleShoppingItem(item.id)}
                  aria-label={`Tandai ${item.name} sudah dibeli`}
                  className="w-11 h-11 rounded-2xl border-2 border-stone-300 hover:border-[#1B7A4E] flex items-center justify-center shrink-0 active:scale-95 transition"
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span>{cat.emoji}</span>
                    <p className="font-extrabold text-stone-900 text-base leading-snug">
                      {item.name}
                    </p>
                    {item.source === 'ai_restock' && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Saran AI
                      </span>
                    )}
                    {item.source === 'ai_menu' && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        Untuk Menu
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-stone-500 mt-0.5">
                    {formatQuantity(item.quantity, item.unit)}
                    {subtotal > 0 ? ` • ±${formatRupiah(subtotal)}` : ''}
                  </p>
                  {item.note && <p className="text-xs text-stone-500 mt-0.5">{item.note}</p>}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShoppingItem(item.id, {
                        quantity: Math.max(step, Number((item.quantity - step).toFixed(2))),
                      })
                    }
                    className="w-9 h-9 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center active:scale-95"
                    aria-label="Kurangi jumlah"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateShoppingItem(item.id, {
                        quantity: Number((item.quantity + step).toFixed(2)),
                      })
                    }
                    className="w-9 h-9 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center active:scale-95"
                    aria-label="Tambah jumlah"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveShoppingItem(item.id)}
                    className="w-9 h-9 rounded-xl text-stone-400 hover:text-red-600 flex items-center justify-center"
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

      {/* Bagian Sudah Masuk Keranjang / Dicentang */}
      {checkedItems.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-stone-600">
              Sudah Masuk Keranjang ({checkedItems.length})
            </h3>
            <button
              type="button"
              onClick={onClearChecked}
              className="text-xs font-bold text-rose-600 py-1 px-2 rounded-lg hover:bg-rose-50"
            >
              Hapus yang dicentang
            </button>
          </div>

          <div className="space-y-2">
            {checkedItems.map((item) => (
              <div
                key={item.id}
                className="bg-stone-100/90 rounded-2xl p-3 border border-stone-200 flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleShoppingItem(item.id)}
                  aria-label={`Batalkan centang ${item.name}`}
                  className="w-10 h-10 rounded-xl bg-[#1B7A4E] text-white flex items-center justify-center shrink-0"
                >
                  <Check className="w-5 h-5 stroke-[3]" />
                </button>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-stone-500 line-through text-base truncate">
                    {item.name}
                  </p>
                  <p className="text-xs text-stone-500">
                    {formatQuantity(item.quantity, item.unit)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveShoppingItem(item.id)}
                  className="w-9 h-9 rounded-xl text-stone-400 hover:text-red-600 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCheckoutFlow(checkedItems)}
            className="w-full min-h-[52px] rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-base shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-5 h-5" />
            Simpan Belanja & Tambah Otomatis ke Stok
          </button>
        </section>
      )}

      {/* Modal Selesai Belanja & Catat Transaksi */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FAF7F2] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-lg font-extrabold text-stone-900">Catat Belanja Selesai</h3>
                <p className="text-xs text-stone-500">
                  Stok di dapur & harga terakhir akan ikut ter-update otomatis
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="tap-target p-2 rounded-xl bg-white border border-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmCheckout} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Tanggal Belanja
                  </label>
                  <input
                    type="date"
                    required
                    value={checkoutDate}
                    onChange={(e) => setCheckoutDate(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-2xl bg-white border border-stone-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Tempat Belanja (Opsional)
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Pasar / Warung"
                    className="w-full min-h-[46px] px-3 rounded-2xl bg-white border border-stone-300 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {STORE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setStoreName(preset)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${
                      storeName === preset
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {/* Daftar Barang yang Dibeli */}
              <div className="space-y-2.5">
                <p className="text-sm font-extrabold text-stone-800">
                  Barang yang Dibeli ({checkoutLines.length})
                </p>

                {checkoutLines.length === 0 ? (
                  <p className="text-sm text-stone-500 bg-white rounded-2xl p-4 border border-stone-200 text-center">
                    Belum ada barang. Tambahkan di kotak bawah ini ya, Bu.
                  </p>
                ) : (
                  checkoutLines.map((line, idx) => (
                    <div
                      key={line.draftId}
                      className="bg-white rounded-2xl p-3 border border-stone-200 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-extrabold text-stone-900 text-sm">
                          {CATEGORY_MAP[line.category].emoji} {line.name}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setCheckoutLines((prev) =>
                              prev.filter((x) => x.draftId !== line.draftId),
                            )
                          }
                          className="p-1.5 text-stone-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2 items-center">
                        <div>
                          <label className="text-[11px] font-semibold text-stone-500">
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
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-stone-500">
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
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
                          />
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] font-semibold text-stone-500">
                            Subtotal
                          </span>
                          <span className="text-sm font-black text-[#1B7A4E]">
                            {formatRupiah(line.subtotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tambah barang ekstra saat di kasir */}
              <div className="bg-white rounded-2xl p-3.5 border border-dashed border-stone-300 space-y-2.5">
                <p className="text-xs font-extrabold text-stone-700">
                  + Tambah Barang Lain yang Ikut Dibeli
                </p>
                <input
                  type="text"
                  value={extraName}
                  onChange={(e) => setExtraName(e.target.value)}
                  placeholder="Nama barang (misal: Kecap Manis)"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={extraQty}
                    onChange={(e) => setExtraQty(Number(e.target.value))}
                    placeholder="Qty"
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
                  />
                  <select
                    value={extraUnit}
                    onChange={(e) => setExtraUnit(e.target.value as UnitType)}
                    className="min-h-[40px] px-2 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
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
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={extraCategory}
                    onChange={(e) => setExtraCategory(e.target.value as CategoryId)}
                    className="flex-1 min-h-[40px] px-2.5 rounded-xl bg-[#FAF7F2] border border-stone-200 text-xs font-bold"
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
                    className="px-4 min-h-[40px] rounded-xl bg-stone-900 text-white text-xs font-bold"
                  >
                    Tambahkan
                  </button>
                </div>
              </div>

              {/* Grand Total & Simpan */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
                <span className="text-sm font-bold text-emerald-900">Total Belanja</span>
                <span className="text-2xl font-black text-[#1B7A4E]">
                  {formatRupiah(checkoutTotal)}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingCheckout || checkoutLines.length === 0}
                className="w-full min-h-[54px] rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-base shadow-sm disabled:opacity-50 active:scale-[0.99] transition"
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
