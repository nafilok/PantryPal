import {
  Clock,
  Minus,
  PackageOpen,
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

const STATUS_FILTER_OPTIONS: { id: StokQuickFilter; label: string; dotColor?: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'habis', label: 'Habis', dotColor: 'bg-[#C4322B]' },
  { id: 'menipis', label: 'Menipis', dotColor: 'bg-[#D97706]' },
  { id: 'kedaluwarsa', label: 'Hampir Layu', dotColor: 'bg-[#D9633B]' },
  { id: 'aman', label: 'Aman', dotColor: 'bg-[#157F4B]' },
];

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
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#14221C] leading-tight">
            Stok Dapur
          </h2>
          <p className="text-[13px] text-[#55645C] mt-0.5">
            Ketuk tombol − atau + untuk catat pemakaian cepat
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="tap-target px-4 py-2.5 rounded-full bg-[#16382B] text-[#FAF7F1] font-semibold text-[14px] shadow-[0_4px_14px_-4px_rgba(22,56,43,0.45)] hover:bg-[#1E4D3B] active:scale-95 transition flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-[18px] h-[18px] stroke-[2.5]" />
          Tambah
        </button>
      </div>

      {/* Pencarian */}
      <div className="relative">
        <Search className="w-[19px] h-[19px] text-[#7C8A83] absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari beras, minyak, telur, sabun..."
          className="w-full min-h-[48px] pl-11 pr-11 py-3 rounded-2xl bg-white border border-[#E8E2D8] shadow-[0_1px_2px_rgba(22,56,43,0.03)] text-[15px] text-[#14221C] placeholder:text-[#8E9A94] focus:outline-none focus:border-[#16382B] focus:ring-2 focus:ring-[#16382B]/15 transition"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="Hapus pencarian"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full text-[#7C8A83] hover:text-[#14221C]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Filter Status (dot warna semantik) */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {STATUS_FILTER_OPTIONS.map((f) => {
          const active = activeStatusFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                onClearInitialFilter();
                setStatusFilter(f.id);
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border transition flex items-center gap-1.5 ${
                active
                  ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                  : 'bg-white text-[#55645C] border-[#E8E2D8] hover:border-[#CFC6B8]'
              }`}
            >
              {f.dotColor && (
                <span
                  className={`w-2 h-2 rounded-full ${active ? 'bg-[#F4EFE2]' : f.dotColor}`}
                />
              )}
              <span>{f.label}</span>
            </button>
          );
        })}
      </div>

      {/* Filter Kategori */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('semua')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap border transition ${
            selectedCategory === 'semua'
              ? 'bg-[#16382B]/10 text-[#16382B] border-[#16382B]/25'
              : 'bg-[#F2EDE4]/70 text-[#55645C] border-transparent hover:border-[#E2D9CB]'
          }`}
        >
          Semua kategori
        </button>
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap border transition flex items-center gap-1.5 ${
                active
                  ? 'bg-[#16382B]/10 text-[#16382B] border-[#16382B]/25'
                  : 'bg-[#F2EDE4]/70 text-[#55645C] border-transparent hover:border-[#E2D9CB]'
              }`}
            >
              <span className="text-[15px] leading-none">{cat.emoji}</span>
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Daftar Kartu Stok */}
      {filteredItems.length === 0 ? (
        <div className="card-elevated rounded-[24px] p-10 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F2EDE4] text-[#55645C] flex items-center justify-center mx-auto mb-3">
            <PackageOpen className="w-7 h-7" />
          </div>
          <p className="font-semibold text-[#14221C] text-[15px]">Belum ada barang di filter ini</p>
          <p className="text-[13px] text-[#55645C] mt-1">
            Coba pilih kategori lain atau tekan tombol Tambah di atas.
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
                ? {
                    text: 'Habis',
                    cls: 'bg-[#FDECEC] text-[#C4322B] border-[#F9C9C7]',
                    bar: 'bg-[#C4322B]',
                  }
                : status === 'menipis'
                  ? {
                      text: 'Menipis',
                      cls: 'bg-[#FEF5E6] text-[#B45309] border-[#FBE2B4]',
                      bar: 'bg-[#D97706]',
                    }
                  : {
                      text: 'Aman',
                      cls: 'bg-[#EAF7F0] text-[#157F4B] border-[#C7EBDA]',
                      bar: 'bg-[#157F4B]',
                    };

            const levelRatio =
              item.minStock > 0
                ? Math.min(100, Math.round((item.currentStock / (item.minStock * 2)) * 100))
                : item.currentStock > 0
                  ? 100
                  : 0;

            return (
              <div
                key={item.id}
                className="card-elevated rounded-[22px] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-[21px] shrink-0 border border-black/5"
                      style={{ backgroundColor: cat.bgLight }}
                    >
                      {cat.emoji}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#14221C] leading-snug">
                          {item.name}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadge.cls}`}
                        >
                          {statusBadge.text}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[12px] font-medium text-[#55645C] num-tabular">
                        <span>{cat.shortLabel}</span>
                        <span className="text-[#C8C0B4]">•</span>
                        <span>Min {formatQuantity(item.minStock, item.unit)}</span>
                        {item.lastUnitPrice > 0 && (
                          <>
                            <span className="text-[#C8C0B4]">•</span>
                            <span>
                              {formatRupiah(item.lastUnitPrice)}/{item.unit}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      aria-label={`Ubah ${item.name}`}
                      className="w-10 h-10 rounded-xl text-[#7C8A83] hover:text-[#16382B] hover:bg-[#F2EDE4] flex items-center justify-center transition"
                    >
                      <Pencil className="w-[16px] h-[16px]" />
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
                      className="w-10 h-10 rounded-xl text-[#9AA59F] hover:text-[#C4322B] hover:bg-[#FDECEC] flex items-center justify-center transition"
                    >
                      <Trash2 className="w-[16px] h-[16px]" />
                    </button>
                  </div>
                </div>

                {/* Progress level stok & metadata prediksi */}
                <div className="space-y-2">
                  <div className="w-full h-1.5 rounded-full bg-[#EFEAE1] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${statusBadge.bar}`}
                      style={{ width: `${levelRatio}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    {expSoon && expDays !== null ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF0EB] text-[#A63F1E] text-[12px] font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        {expDays <= 0
                          ? 'Lewat batas segar'
                          : expDays === 1
                            ? 'Masak besok'
                            : `Segar ${expDays} hari lagi`}
                      </span>
                    ) : (
                      <span className="text-[12px] font-medium text-[#55645C] num-tabular">
                        {pred && item.currentStock > 0
                          ? pred.predictedDaysLeft <= 7
                            ? `Perkiraan habis ${Math.max(1, Math.round(pred.predictedDaysLeft))} hari lagi`
                            : `Cukup sekitar ${Math.round(pred.predictedDaysLeft)} hari`
                          : 'Stok perlu diisi ulang'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Tactile Pill Stepper */}
                <div className="bg-[#F7F4EE] rounded-2xl p-1.5 border border-[#ECE6DC] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={item.currentStock <= 0}
                    onClick={() => handleStep(item, -1)}
                    aria-label={`Kurangi ${item.name}`}
                    className="min-h-[46px] min-w-[78px] px-3 rounded-xl bg-white border border-[#E5DFD5] shadow-[0_1px_2px_rgba(22,56,43,0.06)] text-[#C4322B] font-semibold text-[14px] num-tabular active:scale-95 disabled:opacity-40 transition flex items-center justify-center gap-1"
                  >
                    <Minus className="w-4 h-4 stroke-[2.5]" />
                    <span>{step}</span>
                  </button>

                  <div className="text-center flex-1">
                    <p className="text-[11px] font-medium text-[#7C8A83] leading-none">
                      Sisa stok
                    </p>
                    <p className="text-[19px] font-bold tracking-[-0.02em] text-[#14221C] mt-1 leading-none num-tabular">
                      {formatQuantity(item.currentStock, item.unit)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStep(item, 1)}
                    aria-label={`Tambah ${item.name}`}
                    className="min-h-[46px] min-w-[78px] px-3 rounded-xl bg-[#16382B] text-[#FAF7F1] shadow-[0_2px_8px_-2px_rgba(22,56,43,0.4)] font-semibold text-[14px] num-tabular hover:bg-[#1E4D3B] active:scale-95 transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{step}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Sheet Modal Tambah / Edit Barang */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-[#0F1F18]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#F7F4EE] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] px-5 pt-3 pb-6 shadow-2xl animate-sheet-up">
            <div className="w-10 h-1 rounded-full bg-[#CFC7BA] mx-auto mb-4 sm:hidden" />

            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[#14221C]">
                  {form.id ? 'Ubah Data Barang' : 'Tambah Barang Baru'}
                </h3>
                <p className="text-[12px] text-[#55645C] mt-0.5">
                  Isi seperlunya agar pencatatan tetap cepat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Tutup form"
                className="w-10 h-10 rounded-full bg-white border border-[#E8E2D8] flex items-center justify-center text-[#55645C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!form.id && (
              <div className="mb-4">
                <p className="text-[12px] font-semibold text-[#55645C] mb-2">
                  Pilihan cepat barang dapur
                </p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {INDONESIAN_QUICK_PRESETS.slice(0, 14).map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="px-3 py-2 rounded-xl bg-white border border-[#E8E2D8] text-[12px] font-semibold text-[#14221C] whitespace-nowrap hover:border-[#16382B] active:scale-95 transition"
                    >
                      {CATEGORY_MAP[preset.category].emoji} {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                  Nama barang
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Beras Pulen, Minyak Goreng"
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#E0D9CE] text-[15px] text-[#14221C] focus:outline-none focus:border-[#16382B] focus:ring-2 focus:ring-[#16382B]/15"
                />
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                  Kategori
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setForm({ ...form, category: cat.id })}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-[13px] font-semibold flex items-center gap-2 transition ${
                        form.category === cat.id
                          ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                          : 'bg-white text-[#14221C] border-[#E8E2D8]'
                      }`}
                    >
                      <span>{cat.emoji}</span>
                      <span className="truncate">{cat.shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                  Satuan
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {UNITS.map((u: UnitType) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setForm({ ...form, unit: u })}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-[13px] font-semibold transition ${
                        form.unit === u
                          ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                          : 'bg-white text-[#55645C] border-[#E8E2D8]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                    Stok sekarang ({form.unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={form.currentStock}
                    onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#E0D9CE] text-[15px] font-semibold num-tabular focus:outline-none focus:border-[#16382B]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                    Batas menipis ({form.unit})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#E0D9CE] text-[15px] font-semibold num-tabular focus:outline-none focus:border-[#16382B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                  Perkiraan harga per {form.unit} (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={form.lastUnitPrice}
                  onChange={(e) => setForm({ ...form, lastUnitPrice: Number(e.target.value) })}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#E0D9CE] text-[15px] font-semibold num-tabular focus:outline-none focus:border-[#16382B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                    Prioritas
                  </label>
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
                        className={`min-h-[42px] rounded-xl border text-[12px] font-semibold transition ${
                          form.priority === opt.id
                            ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                            : 'bg-white text-[#55645C] border-[#E8E2D8]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                    Ketahanan
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'tahan_lama', label: 'Awet' },
                        { id: 'cepat_busuk', label: 'Cepat basi' },
                      ] as { id: ItemPerishability; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForm({ ...form, perishability: opt.id })}
                        className={`min-h-[42px] rounded-xl border text-[12px] font-semibold transition ${
                          form.perishability === opt.id
                            ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                            : 'bg-white text-[#55645C] border-[#E8E2D8]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[#14221C] mb-1.5">
                  Batas segar / kedaluwarsa (opsional)
                </label>
                <input
                  type="date"
                  value={form.expiryDate ?? ''}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-white border border-[#E0D9CE] text-[15px] focus:outline-none focus:border-[#16382B]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[52px] rounded-2xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[15px] shadow-[0_6px_20px_-6px_rgba(22,56,43,0.5)] hover:bg-[#1E4D3B] active:scale-[0.99] transition"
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
