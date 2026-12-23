import {
  BarChart3,
  Check,
  ChefHat,
  Home,
  Package,
  Settings,
  ShoppingCart,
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
  const syncInfo = (() => {
    if (!isOnline) {
      return {
        label: 'Offline',
        dotCls: 'bg-[#D9633B]',
        textCls: 'text-[#A63F1E]',
      };
    }
    if (syncStatus === 'synced') {
      return {
        label: 'Sinkron',
        dotCls: 'bg-[#157F4B]',
        textCls: 'text-[#157F4B]',
      };
    }
    if (syncStatus === 'local_demo') {
      return {
        label: 'Di HP ini',
        dotCls: 'bg-[#7C8A83]',
        textCls: 'text-[#55645C]',
      };
    }
    return {
      label: 'Menyinkronkan',
      dotCls: 'bg-[#D97706] animate-pulse',
      textCls: 'text-[#B45309]',
    };
  })();

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#14221C] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#F7F4EE]/92 backdrop-blur-xl border-b border-[#E8E2D8]/90">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-[42px] h-[42px] rounded-[14px] overflow-hidden bg-[#16382B] ring-1 ring-black/10 shadow-[0_2px_8px_rgba(22,56,43,0.18)] shrink-0">
              <img
                src="./icons/pantrypal-logo.jpg"
                alt="PantryPal"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = './icons/pantrypal-logo.svg';
                }}
              />
            </div>

            <div className="min-w-0">
              <h1 className="text-[18px] font-bold tracking-[-0.025em] text-[#14221C] leading-none">
                PantryPal
              </h1>
              <div className="flex items-center gap-1.5 mt-1.5 text-[12px] font-medium text-[#55645C] leading-none min-w-0">
                <span className="truncate">{householdName}</span>
                <span className="text-[#C8C0B4]" aria-hidden="true">
                  •
                </span>
                <span className={`inline-flex items-center gap-1 shrink-0 font-semibold ${syncInfo.textCls}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${syncInfo.dotCls}`} />
                  {syncInfo.label}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Buka Pengaturan Rumah"
            className="tap-target px-3.5 py-2 rounded-full bg-white border border-[#E5DFD5] shadow-[0_1px_2px_rgba(22,56,43,0.05)] text-[#14221C] hover:border-[#CFC6B8] active:scale-95 transition flex items-center gap-1.5 font-semibold text-[13px] shrink-0"
          >
            <Settings className="w-[17px] h-[17px] text-[#16382B]" />
            <span>Atur</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-nav-safe">{children}</main>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[86px] left-1/2 z-50 w-[92%] max-w-md bg-[#16382B] text-[#F5EFE2] px-4 py-3 rounded-2xl shadow-[0_12px_32px_rgba(16,43,33,0.32)] ring-1 ring-white/10 text-[13px] font-medium flex items-center gap-2.5 animate-toast-in"
        >
          <span className="w-5 h-5 rounded-full bg-[#246A4D] text-[#A7F3D0] flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
          <span className="leading-snug">{toastMessage}</span>
        </div>
      )}

      {/* Bottom Navigation (5 tab utama) */}
      <nav
        aria-label="Navigasi Utama"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-[#E8E2D8] shadow-[0_-6px_24px_rgba(22,56,43,0.06)] bottom-nav-safe"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 px-2 pt-2 pb-1 gap-0.5">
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
                className="relative flex flex-col items-center justify-center py-1 rounded-2xl min-h-[54px] transition active:scale-95 group"
              >
                <div
                  className={`relative px-4 py-1.5 rounded-full transition-all duration-200 ${
                    active
                      ? 'bg-[#16382B]/10 text-[#16382B]'
                      : 'text-[#6A7871] group-hover:bg-[#F2EDE4]'
                  }`}
                >
                  <Icon className={`w-[21px] h-[21px] ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                  {badge > 0 && (
                    <span className="absolute -top-1 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D9633B] text-white text-[10px] font-bold num-tabular flex items-center justify-center ring-2 ring-white">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11px] mt-1 leading-none tracking-[-0.01em] transition-colors ${
                    active ? 'font-bold text-[#16382B]' : 'font-medium text-[#6A7871]'
                  }`}
                >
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
