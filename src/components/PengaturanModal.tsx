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
    const msg = `Halo! Ini Kode Rumah DapurIbu kita: *${householdId}*\nMasukkan kode ini di menu Pengaturan -> Gabung Rumah agar stok & daftar belanja kita tersinkron otomatis.`;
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#FAF7F2] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-stone-900">Pengaturan Rumah</h2>
            <p className="text-xs text-stone-500">Anggaran, sinkronisasi keluarga & ekspor data AI</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan"
            className="tap-target p-2 rounded-xl bg-white border border-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Profil Rumah & Anggaran */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-3xl p-4 border border-stone-200 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Home className="w-5 h-5 text-[#1B7A4E]" />
            <h3 className="font-extrabold text-stone-900 text-base">Profil & Anggaran Bulanan</h3>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">Nama Rumah</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-2xl bg-[#FAF7F2] border border-stone-200 text-base font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Target Anggaran Belanja per Bulan (Rp)
            </label>
            <input
              type="number"
              step="50000"
              min="100000"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full min-h-[46px] px-3.5 rounded-2xl bg-[#FAF7F2] border border-stone-200 text-base font-black text-[#1B7A4E]"
            />
          </div>

          <div className="flex items-center justify-between bg-[#FAF7F2] rounded-2xl p-3">
            <div>
              <p className="text-sm font-bold text-stone-800">Jumlah Anggota di Rumah</p>
              <p className="text-xs text-stone-500">Mempengaruhi perkiraan kecepatan stok habis</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMembers((m) => Math.max(1, m - 1))}
                className="w-10 h-10 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-7 text-center font-black text-lg">{members}</span>
              <button
                type="button"
                onClick={() => setMembers((m) => Math.min(15, m + 1))}
                className="w-10 h-10 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1.5">
              Target Stok Aman Saat Belanja Bulanan
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[14, 21, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setHorizonDays(d)}
                  className={`min-h-[44px] rounded-xl border text-sm font-bold ${
                    horizonDays === d
                      ? 'bg-[#1B7A4E] text-white border-[#1B7A4E]'
                      : 'bg-white text-stone-700 border-stone-200'
                  }`}
                >
                  {d} Hari
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1.5">
              Kondisi Rumah Bulan Ini
            </label>
            <div className="grid grid-cols-2 gap-2">
              {HOUSEHOLD_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ householdMode: m.id })}
                  className={`min-h-[44px] px-3 rounded-xl border text-left text-xs font-bold flex items-center gap-1.5 ${
                    settings.householdMode === m.id
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-white text-stone-700 border-stone-200'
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
            className="w-full min-h-[48px] rounded-2xl bg-[#1B7A4E] text-white font-extrabold text-sm shadow-xs"
          >
            Simpan Pengaturan Rumah
          </button>
        </form>

        {/* 2. Sinkronisasi HP Ibu & HP Anak */}
        <section className="bg-white rounded-3xl p-4 border border-stone-200 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1B7A4E]" />
            <h3 className="font-extrabold text-stone-900 text-base">
              Sinkronisasi Keluarga (HP Ibu & Anak)
            </h3>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
            <p className="text-xs font-bold text-emerald-800">Kode Rumah Saat Ini:</p>
            <div className="flex items-center justify-between gap-2 mt-1">
              <code className="text-xl font-black tracking-wider text-emerald-950">
                {householdId}
              </code>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-[40px] px-3 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-1"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Disalin' : 'Salin'}
                </button>
                <button
                  type="button"
                  onClick={handleShareCodeWa}
                  className="min-h-[40px] px-3 rounded-xl bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1"
                >
                  <Share2 className="w-4 h-4" />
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
              placeholder="Masukkan Kode Rumah lain (misal: RUMAH-AB12CD)"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#FAF7F2] border border-stone-200 text-sm font-bold uppercase"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-stone-900 text-white text-xs font-bold"
            >
              Gabung
            </button>
          </form>

          {firebaseEnabled ? (
            <div className="flex items-center justify-between pt-2 border-t border-stone-100">
              <div className="text-xs text-stone-600">
                {user && !user.isAnonymous ? (
                  <span>
                    Masuk sebagai <strong>{user.email ?? user.displayName}</strong>
                  </span>
                ) : (
                  <span>Sinkronisasi aktif (akses kode rumah otomatis)</span>
                )}
              </div>
              {user && !user.isAnonymous ? (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1"
                >
                  <LogOut className="w-4 h-4" /> Keluar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLoginGoogle}
                  className="px-3 py-2 rounded-xl bg-white border border-stone-300 text-stone-800 text-xs font-bold flex items-center gap-1"
                >
                  <LogIn className="w-4 h-4" /> Masuk Google
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-stone-500 bg-stone-50 rounded-xl p-3 leading-relaxed">
              Saat ini berjalan dalam <strong>Mode Lokal di HP ini</strong> (tetap 100% offline).
              Untuk sinkronisasi real-time antar HP ibu & HP anak, isi variabel{' '}
              <code>VITE_FIREBASE_*</code> dari proyek Firebase Spark gratis.
            </p>
          )}
        </section>

        {/* 3. Menu Khusus Anak: Ekspor Data & Retraining AI */}
        <section className="bg-white rounded-3xl p-4 border border-stone-200 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-[#1B7A4E]" />
            <h3 className="font-extrabold text-stone-900 text-base">
              Ekspor Data & Model AI Lokal (Untuk Anak)
            </h3>
          </div>

          <div className="bg-[#FAF7F2] rounded-2xl p-3 text-xs space-y-1.5 text-stone-700">
            <div className="flex justify-between">
              <span>Model Prediksi Stok (ONNX):</span>
              <span className="font-bold text-[#1B7A4E]">
                {aiStatus.depletionModelLoaded
                  ? `Aktif v${aiStatus.depletionModelVersion} (${aiStatus.depletionAlgorithm})`
                  : aiStatus.depletionAlgorithm}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Model Saran Menu (ONNX):</span>
              <span className="font-bold text-[#1B7A4E]">
                {aiStatus.menuModelLoaded
                  ? `Aktif v${aiStatus.menuModelVersion} (${aiStatus.menuAlgorithm})`
                  : aiStatus.menuAlgorithm}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Data terkumpul untuk latih ulang:</span>
              <span className="font-bold">
                {stockLogsCount} log stok • {menuFeedbackCount} respons menu
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              exportFullJsonBundle(buildExportBundle());
              onNotify('Paket data lengkap (JSON) berhasil diunduh!');
            }}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-stone-900 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <Download className="w-4 h-4" />
            Ekspor Data Lengkap (JSON) untuk Retraining
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                exportStockLogsCsv(buildExportBundle());
                onNotify('CSV Log Stok diunduh');
              }}
              className="min-h-[42px] px-2 rounded-xl bg-white border border-stone-300 text-stone-800 text-xs font-bold"
            >
              CSV Log Stok
            </button>
            <button
              type="button"
              onClick={() => {
                exportTransactionsCsv(buildExportBundle());
                onNotify('CSV Transaksi diunduh');
              }}
              className="min-h-[42px] px-2 rounded-xl bg-white border border-stone-300 text-stone-800 text-xs font-bold"
            >
              CSV Belanja
            </button>
            <button
              type="button"
              onClick={() => {
                exportMenuFeedbackCsv(buildExportBundle());
                onNotify('CSV Menu diunduh');
              }}
              className="min-h-[42px] px-2 rounded-xl bg-white border border-stone-300 text-stone-800 text-xs font-bold"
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
            className="w-full min-h-[44px] px-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <RefreshCcw className="w-4 h-4" />
            Muat Ulang Data Contoh Dapur Indonesia
          </button>
        </section>
      </div>
    </div>
  );
}
