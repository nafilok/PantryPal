import {
  ArrowDownRight,
  ArrowUpRight,
  Flame,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CategoryId,
  DepletionPrediction,
  HouseholdSettings,
  TransactionRecord,
} from '../types/models';
import { CATEGORIES, CATEGORY_MAP } from '../types/models';
import {
  formatMonthLabelId,
  formatQuantity,
  formatRupiah,
  formatShortDateId,
  getYearMonth,
} from '../utils/format';

interface AnalitikTabProps {
  transactions: TransactionRecord[];
  predictions: DepletionPrediction[];
  settings: HouseholdSettings;
}

function getLastNYearMonths(n: number): string[] {
  const result: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    result.push(ym);
  }
  return result;
}

function formatCompactRupiah(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  if (val >= 1_000) return `${Math.round(val / 1_000)} rb`;
  return String(val);
}

export function AnalitikTab({
  transactions,
  predictions,
  settings,
}: AnalitikTabProps) {
  const [monthsRange, setMonthsRange] = useState<4 | 6>(4);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);

  const monthKeys = useMemo(() => getLastNYearMonths(monthsRange), [monthsRange]);
  const thisMonthKey = monthKeys[monthKeys.length - 1];
  const prevMonthKey = monthKeys[monthKeys.length - 2];

  const monthlyTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const k of monthKeys) map.set(k, 0);
    for (const tx of transactions) {
      const ym = getYearMonth(tx.date);
      if (map.has(ym)) {
        map.set(ym, (map.get(ym) ?? 0) + tx.totalAmount);
      }
    }
    return monthKeys.map((ym) => ({
      ym,
      label: formatMonthLabelId(ym),
      total: map.get(ym) ?? 0,
    }));
  }, [monthKeys, transactions]);

  const thisMonthSpend = monthlyTotals[monthlyTotals.length - 1]?.total ?? 0;
  const prevMonthSpend = monthlyTotals[monthlyTotals.length - 2]?.total ?? 0;
  const diffRp = thisMonthSpend - prevMonthSpend;
  const diffPct =
    prevMonthSpend > 0 ? Math.round((diffRp / prevMonthSpend) * 100) : 0;

  // Proporsi per kategori bulan ini
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<CategoryId, number>();
    for (const c of CATEGORIES) totals.set(c.id, 0);

    for (const tx of transactions) {
      if (getYearMonth(tx.date) !== thisMonthKey) continue;
      for (const line of tx.items) {
        totals.set(line.category, (totals.get(line.category) ?? 0) + line.subtotal);
      }
    }

    const sumAll = Array.from(totals.values()).reduce((a, b) => a + b, 0);
    return CATEGORIES.map((c) => {
      const amount = totals.get(c.id) ?? 0;
      return {
        meta: c,
        amount,
        pct: sumAll > 0 ? Math.round((amount / sumAll) * 100) : 0,
      };
    })
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [thisMonthKey, transactions]);

  // Barang paling cepat habis / paling besar pengeluaran estimasi bulanan
  const fastestDepleting = useMemo(() => {
    return [...predictions]
      .map((p) => {
        const monthlyRateCost = Math.round(
          Math.max(p.avgDailyUsage7d, p.avgDailyUsage30d) * 30 * p.item.lastUnitPrice,
        );
        return { pred: p, monthlyRateCost };
      })
      .sort((a, b) => b.monthlyRateCost - a.monthlyRateCost)
      .slice(0, 5);
  }, [predictions]);

  const chartMax = useMemo(() => {
    const maxData = Math.max(...monthlyTotals.map((m) => m.total), settings.monthlyBudget, 500000);
    return Math.ceil(maxData / 500000) * 500000;
  }, [monthlyTotals, settings.monthlyBudget]);

  const highlightedMonth =
    monthlyTotals.find((m) => m.ym === selectedMonth) ??
    monthlyTotals[monthlyTotals.length - 1];

  // SVG Donut calculation
  const donutSegments = useMemo(() => {
    const total = categoryBreakdown.reduce((s, x) => s + x.amount, 0);
    if (total <= 0) return [];
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return categoryBreakdown.map((seg) => {
      const frac = seg.amount / total;
      const length = frac * circumference;
      const item = {
        ...seg,
        dashArray: `${length} ${circumference - length}`,
        dashOffset: -offset,
      };
      offset += length;
      return item;
    });
  }, [categoryBreakdown]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-stone-900">Laporan Belanja & Stok</h2>
        <p className="text-sm text-stone-500">
          Pantau pengeluaran bulanan agar belanja keluarga makin terkendali
        </p>
      </div>

      {/* Perbandingan Bulan Ini vs Bulan Lalu */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-extrabold text-stone-700">
            Bulan Ini vs {formatMonthLabelId(prevMonthKey)}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${
              diffRp <= 0
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-700'
            }`}
          >
            {diffRp <= 0 ? (
              <ArrowDownRight className="w-4 h-4" />
            ) : (
              <ArrowUpRight className="w-4 h-4" />
            )}
            {diffRp <= 0 ? 'Turun' : 'Naik'} {Math.abs(diffPct)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#FAF7F2] rounded-2xl p-3.5">
            <p className="text-xs font-bold text-stone-500">
              Bulan Ini ({formatMonthLabelId(thisMonthKey)})
            </p>
            <p className="text-xl font-black text-stone-900 mt-1">
              {formatRupiah(thisMonthSpend)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-2xl p-3.5">
            <p className="text-xs font-bold text-stone-500">
              Bulan Lalu ({formatMonthLabelId(prevMonthKey)})
            </p>
            <p className="text-xl font-black text-stone-700 mt-1">
              {formatRupiah(prevMonthSpend)}
            </p>
          </div>
        </div>

        <p className="text-sm text-stone-700">
          {diffRp <= 0 ? (
            <>
              Lebih hemat{' '}
              <strong className="text-[#1B7A4E]">{formatRupiah(Math.abs(diffRp))}</strong> dibanding
              bulan lalu. Pertahankan ya, Bu!
            </>
          ) : (
            <>
              Selisih naik{' '}
              <strong className="text-rose-700">{formatRupiah(diffRp)}</strong> dari bulan lalu.
            </>
          )}
        </p>
      </section>

      {/* Grafik Tren Pengeluaran 4-6 Bulan Terakhir */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#1B7A4E]" />
            <h3 className="text-base font-extrabold text-stone-900">Tren Pengeluaran</h3>
          </div>
          <div className="flex bg-stone-100 rounded-xl p-1">
            {([4, 6] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMonthsRange(n)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${
                  monthsRange === n ? 'bg-white text-[#1B7A4E] shadow-xs' : 'text-stone-500'
                }`}
              >
                {n} Bln
              </button>
            ))}
          </div>
        </div>

        {highlightedMonth && (
          <div className="flex items-center justify-between bg-emerald-50/70 rounded-2xl px-3.5 py-2 text-sm">
            <span className="font-bold text-emerald-900">
              Bulan {highlightedMonth.label}
            </span>
            <span className="font-black text-[#1B7A4E]">
              {formatRupiah(highlightedMonth.total)}
            </span>
          </div>
        )}

        {/* Responsive Accessible SVG Bar Chart */}
        <div className="w-full pt-2">
          <svg
            viewBox="0 0 360 190"
            className="w-full h-auto overflow-visible"
            role="img"
            aria-label="Grafik tren pengeluaran bulanan"
          >
            {/* Garis batas anggaran */}
            {settings.monthlyBudget > 0 && (
              <>
                <line
                  x1="12"
                  x2="348"
                  y1={150 - (settings.monthlyBudget / chartMax) * 125}
                  y2={150 - (settings.monthlyBudget / chartMax) * 125}
                  stroke="#D97706"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <text
                  x="348"
                  y={145 - (settings.monthlyBudget / chartMax) * 125}
                  textAnchor="end"
                  className="fill-amber-700 text-[10px] font-bold"
                >
                  Anggaran {formatCompactRupiah(settings.monthlyBudget)}
                </text>
              </>
            )}

            {/* Batang per bulan */}
            {monthlyTotals.map((m, idx) => {
              const slotW = 336 / monthlyTotals.length;
              const barW = Math.min(44, slotW * 0.56);
              const cx = 12 + slotW * idx + slotW / 2;
              const barH = Math.max(4, (m.total / chartMax) * 125);
              const y = 150 - barH;
              const isSelected = highlightedMonth?.ym === m.ym;
              const isOver = m.total > settings.monthlyBudget;

              return (
                <g
                  key={m.ym}
                  onClick={() => setSelectedMonth(m.ym)}
                  className="cursor-pointer"
                >
                  <rect
                    x={cx - barW / 2}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={8}
                    fill={
                      isOver
                        ? isSelected
                          ? '#DC2626'
                          : '#F87171'
                        : isSelected
                          ? '#1B7A4E'
                          : '#86EFAC'
                    }
                  />
                  <text
                    x={cx}
                    y={y - 6}
                    textAnchor="middle"
                    className="fill-stone-700 text-[10px] font-bold"
                  >
                    {m.total > 0 ? formatCompactRupiah(m.total) : '0'}
                  </text>
                  <text
                    x={cx}
                    y={172}
                    textAnchor="middle"
                    className={`text-[11px] ${
                      isSelected ? 'fill-stone-900 font-extrabold' : 'fill-stone-500 font-semibold'
                    }`}
                  >
                    {m.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Proporsi Pengeluaran per Kategori Bulan Ini */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-4">
        <h3 className="text-base font-extrabold text-stone-900">
          Pengeluaran per Kategori Bulan Ini
        </h3>

        {categoryBreakdown.length === 0 ? (
          <p className="text-sm text-stone-500 text-center py-4">
            Belum ada catatan belanja di bulan ini.
          </p>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Donut SVG */}
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="#F5F5F4"
                  strokeWidth="20"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.meta.id}
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    stroke={seg.meta.color}
                    strokeWidth="20"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[11px] font-bold text-stone-400">Total</span>
                <span className="text-sm font-black text-stone-900">
                  {formatCompactRupiah(thisMonthSpend)}
                </span>
              </div>
            </div>

            {/* Legend & Progress Bars */}
            <div className="flex-1 w-full space-y-2.5">
              {categoryBreakdown.map((seg) => (
                <div key={seg.meta.id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-stone-800">
                      {seg.meta.emoji} {seg.meta.shortLabel}
                    </span>
                    <span className="font-extrabold text-stone-900">
                      {formatRupiah(seg.amount)}{' '}
                      <span className="text-xs font-semibold text-stone-500">({seg.pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${seg.pct}%`, backgroundColor: seg.meta.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Barang Paling Cepat Habis / Paling Besar Biaya Bulanan */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Flame className="w-5 h-5 text-orange-600" />
          <h3 className="text-base font-extrabold text-stone-900">
            Barang Paling Cepat Habis & Terbesar Biayanya
          </h3>
        </div>

        <div className="space-y-2.5">
          {fastestDepleting.map(({ pred, monthlyRateCost }, idx) => {
            const cat = CATEGORY_MAP[pred.item.category];
            return (
              <div
                key={pred.item.id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#FAF7F2]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-white border border-stone-200 text-xs font-black text-stone-700 flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-extrabold text-stone-900 text-sm truncate">
                      {cat.emoji} {pred.item.name}
                    </p>
                    <p className="text-xs text-stone-500">
                      Pemakaian ±{formatQuantity(Math.max(pred.avgDailyUsage7d, pred.avgDailyUsage30d) * 7, pred.item.unit)}/minggu
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-black text-stone-900">
                    {formatRupiah(monthlyRateCost)}
                  </p>
                  <p className="text-[11px] font-semibold text-stone-500">per bulan</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Riwayat Belanja Terbaru */}
      <section className="bg-white rounded-3xl p-5 border border-stone-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Receipt className="w-5 h-5 text-[#1B7A4E]" />
          <h3 className="text-base font-extrabold text-stone-900">Catatan Belanja Terbaru</h3>
        </div>

        {transactions.length === 0 ? (
          <p className="text-sm text-stone-500">Belum ada riwayat transaksi belanja.</p>
        ) : (
          <div className="space-y-2.5">
            {transactions.slice(0, 6).map((tx) => (
              <div
                key={tx.id}
                className="p-3.5 rounded-2xl border border-stone-200 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-extrabold text-stone-900 text-sm truncate">
                    {tx.storeName}
                  </p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {formatShortDateId(tx.date)} • {tx.items.length} jenis barang
                  </p>
                </div>
                <p className="font-black text-[#1B7A4E] text-base shrink-0">
                  {formatRupiah(tx.totalAmount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
