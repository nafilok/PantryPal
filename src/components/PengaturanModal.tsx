import {
  Check,
  Copy,
  Cpu,
  Download,
  Home,
  LogIn,
  LogOut,
  Minus,
  Plus,
  RefreshCcw,
  Share2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useState } from 'react';
import {
  exportFullJsonBundle,
  exportMenuFeedbackCsv,
  exportStockLogsCsv,
  exportTransactionsCsv,
} from '../services/exportData';
import type {
  AiEngineStatus,
  ExportBundle,
  HouseholdSettings,
} from '../types/models';
import { HOUSEHOLD_MODES } from '../types/models';

interface PengaturanModalProps {
  open: boolean;
  onClose: () => void;
  householdId: string;
  settings: HouseholdSettings;
  firebaseEnabled: boolean;
  user: User | null;
  aiStatus: AiEngineStatus;
  stockLogsCount: number;
  menuFeedbackCount: number;
  onUpdateSettings: (patch: Partial<Omit<HouseholdSettings, 'householdId'>>) => Promise<void>;
  onSwitchHousehold: (code: string) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onLoginGoogle: () => Promise<void>;
  onLogout: () => Promise<void>;
  buildExportBundle: () => ExportBundle;
  onNotify: (msg: string) => void;
}

export function PengaturanModal({
  open,
  onClose,
  householdId,
  settings,
  firebaseEnabled,
  user,
  aiStatus,
  stockLogsCount,
  menuFeedbackCount,
  onUpdateSettings,
  onSwitchHousehold,
  onResetDemoData,
  onLoginGoogle,
  onLogout,
  buildExportBundle,
  onNotify,
}: PengaturanModalProps) {
  const [name, setName] = useState(settings.householdName);
  const [budget, setBudget] = useState(settings.monthlyBudget);
  const [members, setMembers] = useState(settings.memberCount);
  const [horizonDays, setHorizonDays] = useState(settings.restockHorizonDays);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({
      householdName: name.trim() || 'Rumah Ibu',
      monthlyBudget: Math.max(100000, Math.round(budget)),
      memberCount: Math.max(1, Math.min(15, members)),
      restockHorizonDays: horizonDays,
    });
    onNotify('Pengaturan rumah berhasil disimpan');
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(householdId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onNotify(`Kode Rumah ${householdId} disalin!`);
    } catch {
      onNotify(`Kode Rumah Anda: ${householdId}`);
    }
  };

  const handleShareCodeWa = () => {
    const msg = `Halo! Ini Kode Rumah PantryPal kita: *${householdId}*\nMasukkan kode ini di menu Pengaturan -> Gabung Rumah agar stok & daftar belanja kita tersinkron otomatis.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length < 4) return;
    await onSwitchHousehold(joinCode);
    setJoinCode('');
    onNotify(`Berhasil berpindah ke rumah ${joinCode.trim().toUpperCase()}`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F1F18]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F7F4EE] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] px-5 pt-3 pb-6 shadow-2xl space-y-4 animate-sheet-up">
        <div className="w-10 h-1 rounded-full bg-[#CFC7BA] mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[20px] font-bold tracking-[-0.025em] text-[#14221C]">
              Pengaturan PantryPal
            </h2>
            <p className="text-[12px] text-[#55645C] mt-0.5">
              Anggaran, sinkronisasi keluarga & ekspor data AI
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan"
            className="w-10 h-10 rounded-full bg-white border border-[#E8E2D8] flex items-center justify-center text-[#55645C]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Profil Rumah & Anggaran */}
        <form
          onSubmit={handleSaveProfile}
          className="card-elevated rounded-[24px] p-4 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#16382B]/10 text-[#16382B] flex items-center justify-center">
              <Home className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#14221C] text-[15px] tracking-[-0.015em]">
              Profil & anggaran bulanan
            </h3>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#55645C] mb-1">
              Nama rumah
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[15px] font-semibold text-[#14221C] focus:outline-none focus:border-[#16382B]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#55645C] mb-1">
              Target anggaran belanja per bulan (Rp)
            </label>
            <input
              type="number"
              step="50000"
              min="100000"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[16px] font-bold text-[#16382B] num-tabular focus:outline-none focus:border-[#16382B]"
            />
          </div>

          <div className="flex items-center justify-between bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl p-3">
            <div>
              <p className="text-[13.5px] font-semibold text-[#14221C]">Anggota di rumah</p>
              <p className="text-[11.5px] text-[#7C8A83]">Mempengaruhi estimasi stok habis</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMembers((m) => Math.max(1, m - 1))}
                className="w-9 h-9 rounded-xl bg-white border border-[#E5DFD5] flex items-center justify-center text-[#14221C]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-7 text-center font-bold text-[17px] num-tabular">{members}</span>
              <button
                type="button"
                onClick={() => setMembers((m) => Math.min(15, m + 1))}
                className="w-9 h-9 rounded-xl bg-[#16382B] text-[#FAF7F1] flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#55645C] mb-1.5">
              Target stok aman saat belanja bulanan
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[14, 21, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setHorizonDays(d)}
                  className={`min-h-[42px] rounded-xl border text-[13px] font-semibold num-tabular transition ${
                    horizonDays === d
                      ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                      : 'bg-white text-[#55645C] border-[#E8E2D8]'
                  }`}
                >
                  {d} hari
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#55645C] mb-1.5">
              Kondisi rumah bulan ini
            </label>
            <div className="grid grid-cols-2 gap-2">
              {HOUSEHOLD_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ householdMode: m.id })}
                  className={`min-h-[42px] px-3 rounded-xl border text-left text-[12.5px] font-semibold flex items-center gap-2 transition ${
                    settings.householdMode === m.id
                      ? 'bg-[#16382B] text-[#FAF7F1] border-[#16382B]'
                      : 'bg-white text-[#55645C] border-[#E8E2D8]'
                  }`}
                >
                  <span>{m.emoji}</span>
                  <span>{m.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[14px] hover:bg-[#1E4D3B] active:scale-[0.99] transition"
          >
            Simpan Pengaturan
          </button>
        </form>

        {/* 2. Sinkronisasi Keluarga */}
        <section className="card-elevated rounded-[24px] p-4 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EAF7F0] text-[#157F4B] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#14221C] text-[15px] tracking-[-0.015em]">
              Sinkronisasi keluarga
            </h3>
          </div>

          <div className="bg-[#16382B] text-[#F5EFE2] rounded-2xl p-4 space-y-2.5">
            <p className="text-[11.5px] font-medium text-[#C8DFD4]">
              Kode Rumah saat ini
            </p>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <code className="text-[20px] font-bold tracking-[0.08em] text-[#FAF7F1] num-tabular">
                {householdId}
              </code>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/20 text-[#FAF7F1] text-[12px] font-semibold flex items-center gap-1 transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Disalin' : 'Salin'}
                </button>
                <button
                  type="button"
                  onClick={handleShareCodeWa}
                  className="min-h-[38px] px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-[12px] font-semibold flex items-center gap-1 transition"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WA
                </button>
              </div>
            </div>
          </div>

          <form onSubmit={handleJoin} className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Gabung Kode Rumah lain (RUMAH-...)"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#F7F4EE] border border-[#E8E2D8] text-[13px] font-semibold uppercase focus:outline-none focus:border-[#16382B]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#16382B] text-[#FAF7F1] text-[12.5px] font-semibold"
            >
              Gabung
            </button>
          </form>

          {firebaseEnabled ? (
            <div className="flex items-center justify-between pt-2 border-t border-[#EFEAE1]">
              <div className="text-[12px] text-[#55645C]">
                {user && !user.isAnonymous ? (
                  <span>
                    Masuk sebagai <strong>{user.email ?? user.displayName}</strong>
                  </span>
                ) : (
                  <span>Sinkronisasi aktif dengan kode rumah</span>
                )}
              </div>
              {user && !user.isAnonymous ? (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-2 rounded-xl bg-[#F2EDE4] text-[#14221C] text-[12px] font-semibold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Keluar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLoginGoogle}
                  className="px-3 py-2 rounded-xl bg-white border border-[#E0D9CE] text-[#14221C] text-[12px] font-semibold flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" /> Google
                </button>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-[#55645C] bg-[#F7F4EE] rounded-xl p-3 leading-relaxed">
              Berjalan dalam <strong>Mode Lokal di HP ini</strong> (100% offline). Untuk
              sinkronisasi antar HP keluarga, isi variabel <code>VITE_FIREBASE_*</code> dari
              Firebase Spark gratis.
            </p>
          )}
        </section>

        {/* 3. Ekspor Data & Retraining AI */}
        <section className="card-elevated rounded-[24px] p-4 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FDF0EB] text-[#D9633B] flex items-center justify-center">
              <Cpu className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#14221C] text-[15px] tracking-[-0.015em]">
              Ekspor data & model AI lokal
            </h3>
          </div>

          <div className="bg-[#F7F4EE] border border-[#ECE6DC] rounded-2xl p-3.5 text-[12px] space-y-1.5 text-[#55645C]">
            <div className="flex justify-between gap-2">
              <span>Prediksi stok (ONNX)</span>
              <span className="font-semibold text-[#157F4B] text-right">
                {aiStatus.depletionModelLoaded
                  ? `v${aiStatus.depletionModelVersion} • ${aiStatus.depletionAlgorithm}`
                  : aiStatus.depletionAlgorithm}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Saran menu (ONNX)</span>
              <span className="font-semibold text-[#157F4B] text-right">
                {aiStatus.menuModelLoaded
                  ? `v${aiStatus.menuModelVersion} • ${aiStatus.menuAlgorithm}`
                  : aiStatus.menuAlgorithm}
              </span>
            </div>
            <div className="flex justify-between gap-2 num-tabular">
              <span>Data siap latih ulang</span>
              <span className="font-semibold text-[#14221C]">
                {stockLogsCount} log • {menuFeedbackCount} menu
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              exportFullJsonBundle(buildExportBundle());
              onNotify('Paket data lengkap (JSON) berhasil diunduh!');
            }}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#16382B] text-[#FAF7F1] font-semibold text-[13.5px] flex items-center justify-center gap-2 hover:bg-[#1E4D3B] active:scale-[0.99] transition"
          >
            <Download className="w-4 h-4" />
            Ekspor Data Lengkap (JSON)
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                exportStockLogsCsv(buildExportBundle());
                onNotify('CSV Log Stok diunduh');
              }}
              className="min-h-[40px] px-2 rounded-xl bg-white border border-[#E0D9CE] text-[#14221C] text-[12px] font-semibold"
            >
              CSV Stok
            </button>
            <button
              type="button"
              onClick={() => {
                exportTransactionsCsv(buildExportBundle());
                onNotify('CSV Transaksi diunduh');
              }}
              className="min-h-[40px] px-2 rounded-xl bg-white border border-[#E0D9CE] text-[#14221C] text-[12px] font-semibold"
            >
              CSV Belanja
            </button>
            <button
              type="button"
              onClick={() => {
                exportMenuFeedbackCsv(buildExportBundle());
                onNotify('CSV Menu diunduh');
              }}
              className="min-h-[40px] px-2 rounded-xl bg-white border border-[#E0D9CE] text-[#14221C] text-[12px] font-semibold"
            >
              CSV Menu
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (
                window.confirm(
                  'Muat ulang data contoh dapur Indonesia? Catatan lokal saat ini akan diganti data contoh.',
                )
              ) {
                await onResetDemoData();
                onNotify('Data contoh dapur Indonesia dimuat ulang');
              }
            }}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#FDECEC] border border-[#F9C9C7] text-[#C4322B] text-[12px] font-semibold flex items-center justify-center gap-1.5"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            Muat Ulang Data Contoh
          </button>
        </section>
      </div>
    </div>
  );
}
