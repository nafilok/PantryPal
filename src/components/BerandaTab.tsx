import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Plus,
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
  if (hour < 11) return 'Selamat pagi, Bu';
  if (hour < 15) return 'Selamat siang, Bu';
  if (hour < 18) return 'Selamat sore, Bu';
  return 'Selamat malam, Bu';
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
    budgetPct >= 100 ? 'bg-[#F87171]' : budgetPct >= 80 ? 'bg-[#FBBF24]' : 'bg-[#6EE7B7]';

  const statusCards = [
    {
      key: 'habis' as const,
      label: 'Stok Habis',
      count: habisCount,
      sub: habisCount > 0 ? 'Perlu segera dibeli' : 'Tidak ada yang habis',
      iconWrap: 'bg-[#FDECEC] text-[#C4322B]',
      num: habisCount > 0 ? 'text-[#C4322B]' : 'text-[#14221C]',
      icon: AlertTriangle,
    },
    {
      key: 'menipis' as const,
      label: 'Menipis',
      count: menipisCount,
      sub: menipisCount > 0 ? 'Siap masuk belanja' : 'Semua masih cukup',
      iconWrap: 'bg-[#FEF5E6] text-[#B45309]',
      num: menipisCount > 0 ? 'text-[#B45309]' : 'text-[#14221C]',
      icon: Clock,
    },
    {
      key: 'kedaluwarsa' as const,
      label: 'Hampir Layu',
      count: expiringCount,
      sub: expiringCount > 0 ? 'Olahan prioritas' : 'Semua masih segar',
      iconWrap: 'bg-[#FDF0EB] text-[#D9633B]',
      num: expiringCount > 0 ? 'text-[#C2410C]' : 'text-[#14221C]',
      icon: Flame,
    },
    {
      key: 'aman' as const,
      label: 'Stok Aman',
      count: amanCount,
      sub: `Dari ${items.length} kebutuhan`,
      iconWrap: 'bg-[#EAF7F0] text-[#157F4B]',
      num: 'text-[#157F4B]',
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Hero Summary Card (Deep Pine + Terracotta accent) */}
      <section className="relative overflow-hidden rounded-[26px] p-5 bg-gradient-to-br from-[#16382B] via-[#194032] to-[#1F4E3C] text-[#FAF7F1] shadow-[0_14px_32px_-14px_rgba(22,56,43,0.55)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 w-48 h-48 rounded-full bg-[#D9633B]/25 blur-3xl"
        />

        <div className="relative space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium text-[#C8DFD4]">{getGreetingId()}</p>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold num-tabular ${
                budgetPct >= 100
                  ? 'bg-[#F87171]/20 text-[#FECACA]'
                  : budgetPct >= 80
                    ? 'bg-[#FBBF24]/20 text-[#FDE68A]'
                    : 'bg-white/12 text-[#E6F4EC]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              {budgetPct}% terpakai
            </span>
          </div>

          <div>
            <p className="text-[12px] font-medium text-[#B7D1C5] tracking-[0.01em]">
              Belanja bulan ini
            </p>
            <div className="flex items-baseline justify-between gap-2 flex-wrap mt-1">
              <h2 className="text-[32px] font-bold tracking-[-0.03em] leading-none text-[#FAF7F1] num-tabular">
                {formatRupiah(spentThisMonth)}
              </h2>
              <p className="text-[13px] font-medium text-[#C8DFD4] num-tabular">
                dari {formatRupiah(settings.monthlyBudget)}
              </p>
            </div>
          </div>

          <div>
            <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${Math.min(100, budgetPct)}%` }}
              />
            </div>
            <p className="text-[13px] text-[#DCEAE3] mt-2 leading-relaxed">
              {remainingBudget >= 0 ? (
                <>
                  Sisa anggaran masih{' '}
                  <span className="font-semibold text-white num-tabular">
                    {formatRupiah(remainingBudget)}
                  </span>{' '}
                  untuk bulan ini.
                </>
              ) : (
                <>
                  Melebihi anggaran{' '}
                  <span className="font-semibold text-[#FECACA] num-tabular">
                    {formatRupiah(Math.abs(remainingBudget))}
                  </span>
                  . Aktifkan Mode Hemat di bawah ya, Bu.
                </>
              )}
            </p>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenQuickCheckout}
              className="min-h-[48px] px-4 rounded-2xl bg-[#FAF7F1] text-[#16382B] font-semibold text-[14px] hover:bg-white active:scale-[0.98] transition flex items-center justify-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Catat Belanja</span>
            </button>

            <button
              type="button"
              onClick={onOpenAiRestock}
              className="min-h-[48px] px-4 rounded-2xl bg-[#D9633B] text-white font-semibold text-[14px] hover:bg-[#C6552F] active:scale-[0.98] transition flex items-center justify-center gap-1.5 shadow-xs"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="truncate num-tabular">
                Belanja AI{restockUrgentCount > 0 ? ` (${restockUrgentCount})` : ''}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigateStok('semua')}
            className="w-full min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[#F4EFE2] font-medium text-[13px] active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Update Stok Dapur Cepat</span>
          </button>
        </div>
      </section>

      {/* Kondisi Rumah Bulan Ini */}
      <section className="card-elevated rounded-[22px] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[#14221C] tracking-[-0.015em]">
              Kondisi rumah bulan ini
            </h3>
            <p className="text-[12px] text-[#55645C] mt-0.5">
              Menyesuaikan takaran belanja & saran masakan
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {HOUSEHOLD_MODES.map((m) => {
            const active = settings.householdMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`min-h-[46px] px-3 py-2 rounded-2xl border text-left transition active:scale-[0.98] flex items-center gap-2.5 ${
                  active
                    ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B] shadow-xs'
                    : 'bg-[#F7F4EE] text-[#14221C] border-[#E8E2D8] hover:border-[#CFC6B8]'
                }`}
              >
                <span className="text-[17px] leading-none">{m.emoji}</span>
                <span className="text-[13px] font-semibold leading-tight truncate">
                  {m.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4 Kartu Status Cepat */}
      <section aria-label="Status Stok Rumah" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-[16px] font-bold tracking-[-0.02em] text-[#14221C]">
            Kondisi stok dapur
          </h3>
          <button
            type="button"
            onClick={() => onNavigateStok('semua')}
            className="text-[13px] font-semibold text-[#16382B] flex items-center gap-0.5 py-1"
          >
            Semua
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {statusCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onNavigateStok(card.key)}
                className="card-elevated rounded-[22px] p-4 text-left transition hover:border-[#CFC6B8] active:scale-[0.98] group"
              >
                <div className="flex items-center justify-between">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.iconWrap}`}>
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#A7B0AB] group-hover:text-[#16382B] transition" />
                </div>
                <p className={`text-[28px] font-bold tracking-[-0.03em] mt-3 leading-none num-tabular ${card.num}`}>
                  {card.count}
                </p>
                <p className="text-[14px] font-semibold text-[#14221C] mt-1.5 leading-tight">
                  {card.label}
                </p>
                <p className="text-[12px] text-[#55645C] mt-0.5">{card.sub}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cuplikan 2 Ide Masakan Hari Ini */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div>
            <h3 className="text-[16px] font-bold tracking-[-0.02em] text-[#14221C]">
              Ide masakan hari ini
            </h3>
            <p className="text-[12px] text-[#55645C]">
              Dipilihkan dari bahan segar yang tersedia
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiMenu}
            className="text-[13px] font-semibold text-[#16382B] flex items-center gap-1 py-1.5 px-2.5 rounded-full hover:bg-[#16382B]/8 transition"
          >
            Lihat semua
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {topMenus.slice(0, 2).map((rec) => (
            <button
              key={rec.recipe.id}
              type="button"
              onClick={onOpenAiMenu}
              className="card-elevated w-full text-left rounded-[22px] p-4 hover:border-[#CFC6B8] transition active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#F7F4EE] border border-[#E8E2D8] flex items-center justify-center text-2xl shrink-0">
                    {rec.recipe.emoji}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-semibold text-[#14221C] text-[15px] leading-snug tracking-[-0.015em]">
                      {rec.recipe.name}
                    </h4>
                    <p className="text-[12px] font-medium text-[#55645C] mt-1 num-tabular">
                      {rec.recipe.cookTimeMinutes} menit • Bahan siap {rec.availableMainCount}/
                      {rec.totalMainCount}
                    </p>
                  </div>
                </div>

                <span className="px-2.5 py-1 rounded-full bg-[#16382B]/10 text-[#16382B] text-[11px] font-bold num-tabular shrink-0">
                  {rec.score}%
                </span>
              </div>

              <p className="text-[13px] text-[#55645C] mt-3 leading-relaxed">
                {rec.expiringUsedNames.length > 0 && (
                  <span className="inline-block mr-1.5 px-2 py-0.5 rounded-md bg-[#FDF0EB] text-[#A63F1E] text-[11px] font-semibold">
                    Prioritas segar
                  </span>
                )}
                {rec.friendlyReason}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
