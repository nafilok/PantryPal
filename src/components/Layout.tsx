import {
  BarChart3,
  ChefHat,
  Cloud,
  CloudOff,
  Home,
  Package,
  Settings,
  ShoppingCart,
  Smartphone,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SyncStatusMode } from '../types/models';

export type MainTabId = 'beranda' | 'stok' | 'belanja' | 'menu_ai' | 'analitik';

interface LayoutProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  householdName: string;
  householdId: string;
  pendingShoppingCount: number;
  urgentStockCount: number;
  syncStatus: SyncStatusMode;
  isOnline: boolean;
  onOpenSettings: () => void;
  toastMessage: string | null;
  children: ReactNode;
}

const NAV_ITEMS: { id: MainTabId; label: string; icon: typeof Home }[] = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'stok', label: 'Stok', icon: Package },
  { id: 'belanja', label: 'Belanja', icon: ShoppingCart },
  { id: 'menu_ai', label: 'Menu & AI', icon: ChefHat },
  { id: 'analitik', label: 'Analitik', icon: BarChart3 },
];

export function Layout({
  activeTab,
  onSelectTab,
  householdName,
  pendingShoppingCount,
  urgentStockCount,
  syncStatus,
  isOnline,
  onOpenSettings,
  toastMessage,
  children,
}: LayoutProps) {
  const syncBadge = (() => {
    if (!isOnline) {
      return {
        label: 'Offline (Aman)',
        icon: CloudOff,
        cls: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    }
    if (syncStatus === 'synced') {
      return {
        label: 'Sinkron Keluarga',
        icon: Cloud,
        cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    }
    if (syncStatus === 'local_demo') {
      return {
        label: 'Tersimpan di HP',
        icon: Smartphone,
        cls: 'bg-stone-100 text-stone-700 border-stone-200',
      };
    }
    return {
      label: 'Menyinkronkan...',
      icon: Cloud,
      cls: 'bg-sky-100 text-sky-800 border-sky-200',
    };
  })();

  const SyncIcon = syncBadge.icon;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F2937] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#1B7A4E] text-white flex items-center justify-center text-xl shadow-sm shrink-0">
              🧺
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-stone-900 leading-tight truncate">
                  {householdName}
                </h1>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${syncBadge.cls}`}
                >
                  <SyncIcon className="w-3.5 h-3.5" />
                  {syncBadge.label}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Buka Pengaturan Rumah"
            className="tap-target px-3 py-2 rounded-2xl bg-white border border-stone-200 shadow-xs text-stone-700 hover:bg-stone-50 active:scale-95 transition flex items-center gap-1.5 font-semibold text-sm shrink-0"
          >
            <Settings className="w-5 h-5 text-[#1B7A4E]" />
            <span className="hidden xs:inline">Atur</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-nav-safe">{children}</main>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-stone-900 text-white px-4 py-3 rounded-2xl shadow-lg text-sm font-semibold text-center animate-fade-in"
        >
          {toastMessage}
        </div>
      )}

      {/* Bottom Navigation (5 tab utama) */}
      <nav
        aria-label="Navigasi Utama"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] bottom-nav-safe"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 px-1 pt-1.5 pb-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge =
              item.id === 'belanja'
                ? pendingShoppingCount
                : item.id === 'stok'
                  ? urgentStockCount
                  : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl min-h-[54px] transition active:scale-95 ${
                  active ? 'text-[#1B7A4E] bg-emerald-50/90' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-6 h-6 ${active ? 'stroke-[2.5]' : 'stroke-[2]'}`} />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className={`text-[12px] mt-1 leading-none ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
