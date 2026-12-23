import {
  Clock,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { INDONESIAN_QUICK_PRESETS, type QuickItemPreset } from '../data/seedData';
import type { UpsertItemInput } from '../services/householdStore';
import type {
  CategoryId,
  DepletionPrediction,
  ItemPerishability,
  ItemPriority,
  PantryItem,
  UnitType,
} from '../types/models';
import { CATEGORIES, CATEGORY_MAP, UNITS } from '../types/models';
import {
  formatQuantity,
  formatRupiah,
  getDaysUntilExpiry,
  getStockStatus,
  getUnitStep,
  isExpiringSoon,
} from '../utils/format';
import type { StokQuickFilter } from './BerandaTab';

interface StokTabProps {
  items: PantryItem[];
  predictions: DepletionPrediction[];
  initialStatusFilter: StokQuickFilter;
  onClearInitialFilter: () => void;
  onAdjustStock: (itemId: string, delta: number) => Promise<void>;
  onUpsertItem: (input: UpsertItemInput) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const EMPTY_FORM: UpsertItemInput = {
  name: '',
  category: 'beras_sembako',
  currentStock: 1,
  minStock: 1,
  unit: 'kg',
  lastUnitPrice: 15000,
  priority: 'pokok',
  perishability: 'tahan_lama',
  expiryDate: '',
};

export function StokTab({
  items,
  predictions,
  initialStatusFilter,
  onClearInitialFilter,
  onAdjustStock,
  onUpsertItem,
  onDeleteItem,
  onNotify,
}: StokTabProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'semua'>('semua');
  const [statusFilter, setStatusFilter] = useState<StokQuickFilter>(initialStatusFilter);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<UpsertItemInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Sync jika user mengklik kartu status dari Beranda
  const activeStatusFilter =
    initialStatusFilter !== 'semua' ? initialStatusFilter : statusFilter;

  const predById = useMemo(() => {
    const map = new Map<string, DepletionPrediction>();
    for (const p of predictions) map.set(p.item.id, p);
    return map;
  }, [predictions]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (selectedCategory !== 'semua' && item.category !== selectedCategory) return false;
        if (q && !item.name.toLowerCase().includes(q)) return false;

        const st = getStockStatus(item);
        if (activeStatusFilter === 'habis') return st === 'habis';
        if (activeStatusFilter === 'menipis') return st === 'menipis';
        if (activeStatusFilter === 'aman') return st === 'aman';
        if (activeStatusFilter === 'kedaluwarsa') {
          return item.currentStock > 0 && isExpiringSoon(item.expiryDate, 4);
        }
        return true;
      })
      .sort((a, b) => {
        const rank = { habis: 0, menipis: 1, aman: 2 };
        const diff = rank[getStockStatus(a)] - rank[getStockStatus(b)];
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [activeStatusFilter, items, search, selectedCategory]);

  const openAddModal = () => {
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const openEditModal = (item: PantryItem) => {
    setForm({
      id: item.id,
      name: item.name,
      category: item.category,
      currentStock: item.currentStock,
      minStock: item.minStock,
      unit: item.unit,
      lastUnitPrice: item.lastUnitPrice,
      priority: item.priority,
      perishability: item.perishability,
      expiryDate: item.expiryDate ?? '',
    });
    setShowModal(true);
  };

  const applyPreset = (preset: QuickItemPreset) => {
    setForm((prev) => ({
      ...prev,
      name: preset.name,
      category: preset.category,
      unit: preset.unit,
      currentStock: preset.defaultMinStock * 2,
      minStock: preset.defaultMinStock,
      lastUnitPrice: preset.defaultPrice,
      priority: preset.priority,
      perishability: preset.perishability,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onUpsertItem({
        ...form,
        expiryDate: form.expiryDate || null,
      });
      setShowModal(false);
      onNotify(form.id ? `Data ${form.name} diperbarui` : `${form.name} ditambahkan ke stok`);
    } finally {
      setSaving(false);
    }
  };

  const handleStep = async (item: PantryItem, direction: 1 | -1) => {
    const step = getUnitStep(item.unit);
    await onAdjustStock(item.id, direction * step);
    const nextQty = Math.max(0, Number((item.currentStock + direction * step).toFixed(2)));
    onNotify(`${item.name} jadi ${formatQuantity(nextQty, item.unit)}`);
  };

  return (
    <div className="space-y-4">
      {/* Header + Tambah */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-stone-900">Stok Kebutuhan Rumah</h2>
          <p className="text-sm text-stone-500">
            Tekan tombol <strong>−</strong> atau <strong>+</strong> untuk catat cepat
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="tap-target px-4 py-2.5 rounded-2xl bg-[#1B7A4E] text-white font-bold text-sm shadow-xs hover:bg-[#15633E] active:scale-95 transition flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-5 h-5" />
          Barang
        </button>
      </div>

      {/* Pencarian */}
      <div className="relative">
        <Search className="w-5 h-5 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari beras, minyak, telur, sabun..."
          className="w-full min-h-[48px] pl-11 pr-10 py-3 rounded-2xl bg-white border border-stone-200 text-base text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#1B7A4E]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Hapus pencarian"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-stone-400 hover:text-stone-700"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Filter Status Cepat */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'semua', label: 'Semua' },
            { id: 'habis', label: '🔴 Habis' },
            { id: 'menipis', label: '🟡 Menipis' },
            { id: 'kedaluwarsa', label: '⏰ Hampir Basi' },
            { id: 'aman', label: '🟢 Aman' },
          ] as { id: StokQuickFilter; label: string }[]
        ).map((f) => {
          const active = activeStatusFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                onClearInitialFilter();
                setStatusFilter(f.id);
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-full text-sm font-bold whitespace-nowrap border transition ${
                active
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Filter Kategori */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('semua')}
          className={`min-h-[40px] px-3.5 py-2 rounded-2xl text-sm font-bold whitespace-nowrap border transition ${
            selectedCategory === 'semua'
              ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
              : 'bg-white text-stone-700 border-stone-200'
          }`}
        >
          Semua Kategori
        </button>
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-2xl text-sm font-bold whitespace-nowrap border transition flex items-center gap-1.5 ${
                active
                  ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                  : 'bg-white text-stone-700 border-stone-200'
              }`}
            >
              <span>{cat.emoji}</span>
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Daftar Kartu Stok */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center">
          <p className="text-3xl mb-2">📦</p>
          <p className="font-bold text-stone-800">Belum ada barang di filter ini</p>
          <p className="text-sm text-stone-500 mt-1">
            Coba pilih kategori lain atau tambah barang baru.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const status = getStockStatus(item);
            const cat = CATEGORY_MAP[item.category];
            const expDays = getDaysUntilExpiry(item.expiryDate);
            const expSoon = item.currentStock > 0 && isExpiringSoon(item.expiryDate, 4);
            const pred = predById.get(item.id);
            const step = getUnitStep(item.unit);

            const statusBadge =
              status === 'habis'
                ? { text: 'Habis', cls: 'bg-red-100 text-red-700 border-red-200' }
                : status === 'menipis'
                  ? { text: 'Menipis', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
                  : { text: 'Aman', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };

            return (
              <div
                key={item.id}
                className="bg-white rounded-3xl p-4 border border-stone-200/90 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-lg">{cat.emoji}</span>
                      <h3 className="text-base font-extrabold text-stone-900 leading-snug">
                        {item.name}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${statusBadge.cls}`}
                      >
                        {statusBadge.text}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap mt-1 text-xs font-semibold text-stone-500">
                      <span>{cat.shortLabel}</span>
                      <span>•</span>
                      <span>Min: {formatQuantity(item.minStock, item.unit)}</span>
                      {item.lastUnitPrice > 0 && (
                        <>
                          <span>•</span>
                          <span>
                            {formatRupiah(item.lastUnitPrice)}/{item.unit}
                          </span>
                        </>
                      )}
                    </div>

                    {expSoon && expDays !== null && (
                      <div className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-1 rounded-xl bg-orange-100 text-orange-800 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        {expDays <= 0
                          ? 'Sudah lewat tanggal segar!'
                          : expDays === 1
                            ? 'Sebaiknya dimasak besok'
                            : `Segar ${expDays} hari lagi`}
                      </div>
                    )}

                    {pred && item.currentStock > 0 && (
                      <p className="text-xs font-semibold text-stone-600 mt-1.5">
                        {pred.predictedDaysLeft <= 7
                          ? `⚡ Perkiraan habis ${Math.max(1, Math.round(pred.predictedDaysLeft))} hari lagi`
                          : `📅 Cukup sekitar ${Math.round(pred.predictedDaysLeft)} hari`}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      aria-label={`Ubah ${item.name}`}
                      className="tap-target p-2.5 rounded-xl text-stone-500 hover:bg-stone-100"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (window.confirm(`Hapus "${item.name}" dari daftar stok?`)) {
                          await onDeleteItem(item.id);
                          onNotify(`${item.name} dihapus`);
                        }
                      }}
                      aria-label={`Hapus ${item.name}`}
                      className="tap-target p-2.5 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Tombol Cepat - / + Ramah Jari Ibu */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    disabled={item.currentStock <= 0}
                    onClick={() => handleStep(item, -1)}
                    aria-label={`Kurangi ${item.name}`}
                    className="min-h-[48px] min-w-[84px] px-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-extrabold text-base active:scale-95 disabled:opacity-40 transition flex items-center justify-center gap-1"
                  >
                    <Minus className="w-5 h-5" />
                    <span>{step}</span>
                  </button>

                  <div className="text-center flex-1">
                    <p className="text-xs font-semibold text-stone-400 uppercase tracking-wide">
                      Sisa Stok
                    </p>
                    <p className="text-xl font-black text-stone-900">
                      {formatQuantity(item.currentStock, item.unit)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStep(item, 1)}
                    aria-label={`Tambah ${item.name}`}
                    className="min-h-[48px] min-w-[84px] px-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#1B7A4E] font-extrabold text-base active:scale-95 transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-5 h-5" />
                    <span>{step}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Barang */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FAF7F2] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-stone-900">
                {form.id ? 'Ubah Data Barang' : 'Tambah Barang Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="tap-target p-2 rounded-xl bg-white border border-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!form.id && (
              <div className="mb-4">
                <p className="text-xs font-bold text-stone-600 mb-2">
                  Pilihan cepat barang dapur (tinggal sentuh):
                </p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {INDONESIAN_QUICK_PRESETS.slice(0, 14).map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-800 whitespace-nowrap hover:border-[#1B7A4E] active:scale-95"
                    >
                      {CATEGORY_MAP[preset.category].emoji} {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-stone-800 mb-1">Nama Barang</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Beras Pulen, Minyak Goreng..."
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-stone-300 text-base"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-stone-800 mb-1">Kategori</label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setForm({ ...form, category: cat.id })}
                      className={`min-h-[44px] px-3 py-2 rounded-2xl border text-left text-sm font-bold flex items-center gap-2 ${
                        form.category === cat.id
                          ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                          : 'bg-white text-stone-800 border-stone-200'
                      }`}
                    >
                      <span>{cat.emoji}</span>
                      <span className="truncate">{cat.shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-stone-800 mb-1">Satuan</label>
                <div className="flex flex-wrap gap-2">
                  {UNITS.map((u: UnitType) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setForm({ ...form, unit: u })}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm font-bold ${
                        form.unit === u
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-stone-800 mb-1">
                    Stok Sekarang ({form.unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={form.currentStock}
                    onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-stone-300 text-base font-bold"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-800 mb-1">
                    Batas Menipis ({form.unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-stone-300 text-base font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-stone-800 mb-1">
                  Perkiraan Harga per {form.unit} (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={form.lastUnitPrice}
                  onChange={(e) => setForm({ ...form, lastUnitPrice: Number(e.target.value) })}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-stone-300 text-base font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-bold text-stone-800 mb-1">Prioritas</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'pokok', label: 'Pokok' },
                        { id: 'sekunder', label: 'Tambahan' },
                      ] as { id: ItemPriority; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForm({ ...form, priority: opt.id })}
                        className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                          form.priority === opt.id
                            ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-stone-800 mb-1">Ketahanan</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'tahan_lama', label: 'Awet' },
                        { id: 'cepat_busuk', label: 'Cepat Basi' },
                      ] as { id: ItemPerishability; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForm({ ...form, perishability: opt.id })}
                        className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                          form.perishability === opt.id
                            ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                            : 'bg-white text-stone-700 border-stone-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-stone-800 mb-1">
                  Tanggal Kedaluwarsa / Batas Segar (Opsional)
                </label>
                <input
                  type="date"
                  value={form.expiryDate ?? ''}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-stone-300 text-base"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[54px] rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-base shadow-sm hover:bg-[#15633E] active:scale-[0.99] transition"
              >
                {saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Simpan ke Stok'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
