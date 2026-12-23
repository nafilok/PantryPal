import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type {
  HouseholdMode,
  HouseholdSettings,
  MenuRecommendation,
  PantryItem,
} from '../types/models';
import { HOUSEHOLD_MODES } from '../types/models';
import {
  formatRupiah,
  getStockStatus,
  isExpiringSoon,
} from '../utils/format';

export type StokQuickFilter = 'semua' | 'habis' | 'menipis' | 'kedaluwarsa' | 'aman';

interface BerandaTabProps {
  items: PantryItem[];
  settings: HouseholdSettings;
  spentThisMonth: number;
  topMenus: MenuRecommendation[];
  restockUrgentCount: number;
  onChangeMode: (mode: HouseholdMode) => void;
  onNavigateStok: (filter: StokQuickFilter) => void;
  onOpenQuickCheckout: () => void;
  onOpenAiRestock: () => void;
  onOpenAiMenu: () => void;
}

function getGreetingId(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat Pagi, Bu';
  if (hour < 15) return 'Selamat Siang, Bu';
  if (hour < 18) return 'Selamat Sore, Bu';
  return 'Selamat Malam, Bu';
}

export function BerandaTab({
  items,
  settings,
  spentThisMonth,
  topMenus,
  restockUrgentCount,
  onChangeMode,
  onNavigateStok,
  onOpenQuickCheckout,
  onOpenAiRestock,
  onOpenAiMenu,
}: BerandaTabProps) {
  const habisCount = items.filter((i) => getStockStatus(i) === 'habis').length;
  const menipisCount = items.filter((i) => getStockStatus(i) === 'menipis').length;
  const expiringCount = items.filter(
    (i) => i.currentStock > 0 && isExpiringSoon(i.expiryDate, 4),
  ).length;
  const amanCount = items.filter((i) => getStockStatus(i) === 'aman').length;

  const budgetRatio =
    settings.monthlyBudget > 0 ? Math.min(1.5, spentThisMonth / settings.monthlyBudget) : 0;
  const budgetPct = Math.round(budgetRatio * 100);
  const remainingBudget = settings.monthlyBudget - spentThisMonth;

  const barColor =
    budgetPct >= 100 ? 'bg-red-600' : budgetPct >= 80 ? 'bg-amber-500' : 'bg-[#1B7A4E]';

  const statusCards = [
    {
      key: 'habis' as const,
      label: 'Stok Habis',
      count: habisCount,
      sub: habisCount > 0 ? 'Perlu segera dibeli' : 'Tidak ada yang habis',
      bg: 'bg-red-50 border-red-200',
      text: 'text-red-700',
      num: 'text-red-700',
      icon: AlertTriangle,
    },
    {
      key: 'menipis' as const,
      label: 'Mulai Menipis',
      count: menipisCount,
      sub: menipisCount > 0 ? 'Siap-siap belanja' : 'Semua cukup',
      bg: 'bg-amber-50 border-amber-200',
      text: 'text-amber-800',
      num: 'text-amber-700',
      icon: Clock,
    },
    {
      key: 'kedaluwarsa' as const,
      label: 'Hampir Layu/Basi',
      count: expiringCount,
      sub: expiringCount > 0 ? 'Segera dimasak dulu' : 'Semua masih segar',
      bg: 'bg-orange-50 border-orange-200',
      text: 'text-orange-800',
      num: 'text-orange-700',
      icon: Clock,
    },
    {
      key: 'aman' as const,
      label: 'Stok Aman',
      count: amanCount,
      sub: `Dari ${items.length} jenis barang`,
      bg: 'bg-emerald-50 border-emerald-200',
      text: 'text-emerald-800',
      num: 'text-[#1B7A4E]',
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Greeting & Kondisi Rumah */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs">
        <p className="text-sm font-semibold text-[#1B7A4E]">{getGreetingId()} 🌿</p>
        <h2 className="text-xl font-extrabold text-stone-900 mt-0.5">
          Ringkasan Dapur & Belanja Hari Ini
        </h2>
        <p className="text-sm text-stone-600 mt-1">
          Pilih kondisi rumah bulan ini supaya saran belanja & menu makin pas:
        </p>

        <div className="grid grid-cols-2 gap-2 mt-3">
          {HOUSEHOLD_MODES.map((m) => {
            const active = settings.householdMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`tap-target px-3 py-2.5 rounded-2xl border text-left transition active:scale-[0.98] flex items-center gap-2 ${
                  active
                    ? 'bg-[#1B7A4E] text-white border-[#1B7A4E] shadow-xs'
                    : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100'
                }`}
              >
                <span className="text-lg">{m.emoji}</span>
                <span className="text-sm font-bold leading-tight">{m.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4 Kartu Status Cepat */}
      <section aria-label="Status Stok Rumah">
        <div className="grid grid-cols-2 gap-3">
          {statusCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onNavigateStok(card.key)}
                className={`p-4 rounded-3xl border text-left transition active:scale-[0.98] shadow-xs ${card.bg}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-sm font-bold ${card.text}`}>{card.label}</span>
                  <Icon className={`w-5 h-5 ${card.text}`} />
                </div>
                <p className={`text-3xl font-black mt-2 leading-none ${card.num}`}>
                  {card.count}
                </p>
                <p className="text-xs font-medium text-stone-600 mt-1.5">{card.sub}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tombol Aksi Cepat */}
      <section className="space-y-2.5" aria-label="Aksi Cepat">
        <button
          type="button"
          onClick={onOpenQuickCheckout}
          className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-base shadow-sm hover:bg-[#15633E] active:scale-[0.99] transition flex items-center justify-center gap-2.5"
        >
          <PlusCircle className="w-5 h-5" />
          + Catat Belanja Baru
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateStok('semua')}
            className="min-h-[50px] px-3.5 py-3 rounded-2xl bg-white border border-stone-300 text-stone-900 font-bold text-sm shadow-xs hover:bg-stone-50 active:scale-[0.98] transition flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4 text-[#1B7A4E]" />
            Update Stok
          </button>

          <button
            type="button"
            onClick={onOpenAiRestock}
            className="min-h-[50px] px-3.5 py-3 rounded-2xl bg-amber-100 border border-amber-300 text-amber-950 font-bold text-sm shadow-xs hover:bg-amber-200/70 active:scale-[0.98] transition flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="truncate">
              Daftar Belanja AI{restockUrgentCount > 0 ? ` (${restockUrgentCount})` : ''}
            </span>
          </button>
        </div>
      </section>

      {/* Ringkasan Belanja Bulan Ini vs Anggaran */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#1B7A4E]" />
            <h3 className="text-base font-extrabold text-stone-900">Belanja Bulan Ini</h3>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold ${
              budgetPct >= 100
                ? 'bg-red-100 text-red-700'
                : budgetPct >= 80
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {budgetPct}% dari anggaran
          </span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2 flex-wrap">
          <p className="text-2xl font-black text-stone-900">{formatRupiah(spentThisMonth)}</p>
          <p className="text-sm font-semibold text-stone-500">
            Target: {formatRupiah(settings.monthlyBudget)}
          </p>
        </div>

        <div className="w-full h-3.5 bg-stone-100 rounded-full overflow-hidden mt-3">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${Math.min(100, budgetPct)}%` }}
          />
        </div>

        <p className="text-sm font-medium text-stone-700 mt-2.5">
          {remainingBudget >= 0 ? (
            <>
              Sisa anggaran bulan ini masih{' '}
              <span className="font-extrabold text-[#1B7A4E]">{formatRupiah(remainingBudget)}</span>.
            </>
          ) : (
            <>
              Bulan ini sudah melebihi anggaran sebesar{' '}
              <span className="font-extrabold text-red-600">
                {formatRupiah(Math.abs(remainingBudget))}
              </span>
              . Coba aktifkan <strong>Mode Hemat</strong> di atas ya, Bu.
            </>
          )}
        </p>
      </section>

      {/* Cuplikan 2 Ide Menu Hari Ini */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-extrabold text-stone-900">
              🍳 Ide Masakan Cepat Hari Ini
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Dipilihkan dari bahan segar yang ada di dapur rumah
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiMenu}
            className="text-sm font-bold text-[#1B7A4E] flex items-center gap-1 py-2 px-2 rounded-xl hover:bg-emerald-50"
          >
            Lihat semua
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {topMenus.slice(0, 2).map((rec) => (
            <button
              key={rec.recipe.id}
              type="button"
              onClick={onOpenAiMenu}
              className="w-full text-left p-4 rounded-2xl bg-[#FAF7F2] border border-stone-200 hover:border-emerald-300 transition active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-2xl shrink-0">{rec.recipe.emoji}</span>
                  <div className="min-w-0">
                    <h4 className="font-extrabold text-stone-900 text-base leading-snug">
                      {rec.recipe.name}
                    </h4>
                    <p className="text-xs font-semibold text-stone-500 mt-0.5">
                      ⏱️ {rec.recipe.cookTimeMinutes} menit • Bahan siap {rec.availableMainCount}/
                      {rec.totalMainCount}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold shrink-0">
                  Cocok {rec.score}%
                </span>
              </div>

              <p className="text-sm text-stone-700 mt-2 leading-relaxed">{rec.friendlyReason}</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
