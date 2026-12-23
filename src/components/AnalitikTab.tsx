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
        <h2 className="text-[22px] font-bold tracking-[-0.025em] text-[#14221C] leading-tight">
          Analitik Pengeluaran
        </h2>
        <p className="text-[13px] text-[#55645C] mt-0.5">
          Ringkasan belanja bulanan supaya keuangan rumah tetap tenang
        </p>
      </div>

      {/* Perbandingan Bulan Ini vs Bulan Lalu */}
      <section className="card-elevated rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-[#55645C]">
            Bulan ini vs {formatMonthLabelId(prevMonthKey)}
          </span>
          <span
            className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold num-tabular ${
              diffRp <= 0
                ? 'bg-[#EAF7F0] text-[#157F4B]'
                : 'bg-[#FDECEC] text-[#C4322B]'
            }`}
          >
            {diffRp <= 0 ? (
              <ArrowDownRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5" />
            )}
            {diffRp <= 0 ? 'Turun' : 'Naik'} {Math.abs(diffPct)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl p-3.5">
            <p className="text-[11.5px] font-medium text-[#7C8A83]">
              Bulan ini ({formatMonthLabelId(thisMonthKey)})
            </p>
            <p className="text-[20px] font-bold tracking-[-0.025em] text-[#14221C] mt-1 num-tabular">
              {formatRupiah(thisMonthSpend)}
            </p>
          </div>
          <div className="bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl p-3.5">
            <p className="text-[11.5px] font-medium text-[#7C8A83]">
              Bulan lalu ({formatMonthLabelId(prevMonthKey)})
            </p>
            <p className="text-[20px] font-bold tracking-[-0.025em] text-[#55645C] mt-1 num-tabular">
              {formatRupiah(prevMonthSpend)}
            </p>
          </div>
        </div>

        <p className="text-[13px] text-[#55645C] leading-relaxed">
          {diffRp <= 0 ? (
            <>
              Lebih hemat{' '}
              <span className="font-semibold text-[#157F4B] num-tabular">
                {formatRupiah(Math.abs(diffRp))}
              </span>{' '}
              dibanding bulan lalu. Pertahankan ya, Bu.
            </>
          ) : (
            <>
              Selisih naik{' '}
              <span className="font-semibold text-[#C4322B] num-tabular">
                {formatRupiah(diffRp)}
              </span>{' '}
              dari bulan lalu.
            </>
          )}
        </p>
      </section>

      {/* Grafik Tren Pengeluaran */}
      <section className="card-elevated rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#16382B]/10 text-[#16382B] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[#14221C]">
              Tren pengeluaran
            </h3>
          </div>
          <div className="flex bg-[#F2EDE4] rounded-xl p-1">
            {([4, 6] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMonthsRange(n)}
                className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition ${
                  monthsRange === n
                    ? 'bg-white text-[#16382B] shadow-2xs'
                    : 'text-[#55645C]'
                }`}
              >
                {n} Bln
              </button>
            ))}
          </div>
        </div>

        {highlightedMonth && (
          <div className="flex items-center justify-between bg-[#F7F4EE] border border-[#ECE6DC] rounded-xl px-3.5 py-2.5 text-[13px]">
            <span className="font-medium text-[#55645C]">
              Bulan {highlightedMonth.label}
            </span>
            <span className="font-bold text-[#16382B] num-tabular">
              {formatRupiah(highlightedMonth.total)}
            </span>
          </div>
        )}

        <div className="w-full pt-1">
          <svg
            viewBox="0 0 360 192"
            className="w-full h-auto overflow-visible"
            role="img"
            aria-label="Grafik tren pengeluaran bulanan"
          >
            {/* Grid horizontal halus */}
            {[0.25, 0.5, 0.75, 1].map((ratio) => (
              <line
                key={ratio}
                x1="12"
                x2="348"
                y1={150 - ratio * 125}
                y2={150 - ratio * 125}
                stroke="#ECE7DD"
                strokeWidth="1"
              />
            ))}

            {/* Garis batas anggaran */}
            {settings.monthlyBudget > 0 && (
              <>
                <line
                  x1="12"
                  x2="348"
                  y1={150 - (settings.monthlyBudget / chartMax) * 125}
                  y2={150 - (settings.monthlyBudget / chartMax) * 125}
                  stroke="#D9633B"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <text
                  x="348"
                  y={144 - (settings.monthlyBudget / chartMax) * 125}
                  textAnchor="end"
                  className="fill-[#A63F1E] text-[9.5px] font-semibold"
                >
                  Target {formatCompactRupiah(settings.monthlyBudget)}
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
                          ? '#C4322B'
                          : '#E69995'
                        : isSelected
                          ? '#16382B'
                          : '#B9CEC3'
                    }
                  />
                  <text
                    x={cx}
                    y={y - 7}
                    textAnchor="middle"
                    className="fill-[#55645C] text-[9.5px] font-semibold"
                  >
                    {m.total > 0 ? formatCompactRupiah(m.total) : '0'}
                  </text>
                  <text
                    x={cx}
                    y={172}
                    textAnchor="middle"
                    className={`text-[11px] ${
                      isSelected ? 'fill-[#14221C] font-bold' : 'fill-[#7C8A83] font-medium'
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

      {/* Proporsi Pengeluaran per Kategori */}
      <section className="card-elevated rounded-[24px] p-5 space-y-4">
        <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[#14221C]">
          Pengeluaran per kategori bulan ini
        </h3>

        {categoryBreakdown.length === 0 ? (
          <p className="text-[13px] text-[#55645C] text-center py-4">
            Belum ada catatan belanja di bulan ini.
          </p>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="#F2EDE4"
                  strokeWidth="18"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.meta.id}
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    stroke={seg.meta.color}
                    strokeWidth="18"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[11px] font-medium text-[#7C8A83]">Total</span>
                <span className="text-[14px] font-bold text-[#14221C] num-tabular">
                  {formatCompactRupiah(thisMonthSpend)}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3">
              {categoryBreakdown.map((seg) => (
                <div key={seg.meta.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-[#14221C]">
                      {seg.meta.emoji} {seg.meta.shortLabel}
                    </span>
                    <span className="font-semibold text-[#14221C] num-tabular">
                      {formatRupiah(seg.amount)}{' '}
                      <span className="text-[11.5px] font-medium text-[#7C8A83]">
                        ({seg.pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#EFEAE1] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${seg.pct}%`, backgroundColor: seg.meta.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Barang Paling Cepat Habis */}
      <section className="card-elevated rounded-[24px] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#FDF0EB] text-[#D9633B] flex items-center justify-center">
            <Flame className="w-4 h-4" />
          </div>
          <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[#14221C]">
            Barang terbesar biayanya
          </h3>
        </div>

        <div className="space-y-2">
          {fastestDepleting.map(({ pred, monthlyRateCost }, idx) => {
            const cat = CATEGORY_MAP[pred.item.category];
            return (
              <div
                key={pred.item.id}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#F7F4EE] border border-[#ECE6DC]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-white border border-[#E5DFD5] text-[12px] font-bold text-[#16382B] num-tabular flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-[#14221C] text-[13.5px] truncate">
                      {cat.emoji} {pred.item.name}
                    </p>
                    <p className="text-[11.5px] text-[#55645C] num-tabular">
                      ±{formatQuantity(Math.max(pred.avgDailyUsage7d, pred.avgDailyUsage30d) * 7, pred.item.unit)}/minggu
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[13.5px] font-bold text-[#14221C] num-tabular">
                    {formatRupiah(monthlyRateCost)}
                  </p>
                  <p className="text-[11px] font-medium text-[#7C8A83]">per bulan</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Riwayat Belanja Terbaru */}
      <section className="card-elevated rounded-[24px] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#EAF7F0] text-[#157F4B] flex items-center justify-center">
            <Receipt className="w-4 h-4" />
          </div>
          <h3 className="text-[15.5px] font-bold tracking-[-0.015em] text-[#14221C]">
            Catatan belanja terbaru
          </h3>
        </div>

        {transactions.length === 0 ? (
          <p className="text-[13px] text-[#55645C]">Belum ada riwayat transaksi belanja.</p>
        ) : (
          <div className="divide-y divide-[#EFEAE1]">
            {transactions.slice(0, 6).map((tx) => (
              <div
                key={tx.id}
                className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#14221C] text-[14px] truncate">
                    {tx.storeName}
                  </p>
                  <p className="text-[12px] text-[#7C8A83] mt-0.5 num-tabular">
                    {formatShortDateId(tx.date)} • {tx.items.length} jenis barang
                  </p>
                </div>
                <p className="font-bold text-[#16382B] text-[15px] num-tabular shrink-0">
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
