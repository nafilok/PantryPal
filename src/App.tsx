import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { runDepletionAndRestockAI } from './ai/depletionEngine';
import { runMenuRecommendationAI } from './ai/menuEngine';
import { getAiEngineStatus, preloadAiModels } from './ai/onnxRuntime';
import { AnalitikTab } from './components/AnalitikTab';
import { BelanjaTab } from './components/BelanjaTab';
import { BerandaTab, type StokQuickFilter } from './components/BerandaTab';
import { Layout, type MainTabId } from './components/Layout';
import { MenuAiTab, type AiSubTab } from './components/MenuAiTab';
import { PengaturanModal } from './components/PengaturanModal';
import { StokTab } from './components/StokTab';
import { HouseholdProvider, useHousehold } from './services/householdStore';
import type {
  AiEngineStatus,
  BudgetOptimizationSummary,
  DepletionPrediction,
  MenuRecommendation,
} from './types/models';
import { getStockStatus, getTodayIsoDate, getYearMonth } from './utils/format';

const EMPTY_BUDGET_SUMMARY: BudgetOptimizationSummary = {
  monthlyBudget: 2500000,
  spentThisMonth: 0,
  remainingBudget: 2500000,
  totalRecommendedCost: 0,
  totalAdjustedCost: 0,
  isOverBudget: false,
  overBudgetAmount: 0,
  savingsFromOptimization: 0,
  deferredCount: 0,
  reducedCount: 0,
};

function PantryPalApp() {
  const store = useHousehold();

  const [activeTab, setActiveTab] = useState<MainTabId>('beranda');
  const [stokFilter, setStokFilter] = useState<StokQuickFilter>('semua');
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>('menu');
  const [autoOpenCheckout, setAutoOpenCheckout] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const [aiStatus, setAiStatus] = useState<AiEngineStatus>(getAiEngineStatus);
  const [predictions, setPredictions] = useState<DepletionPrediction[]>([]);
  const [budgetSummary, setBudgetSummary] = useState<BudgetOptimizationSummary>(EMPTY_BUDGET_SUMMARY);
  const [menuRecs, setMenuRecs] = useState<MenuRecommendation[]>([]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Total pengeluaran bulan berjalan
  const spentThisMonth = useMemo(() => {
    const currentYm = getYearMonth(getTodayIsoDate());
    return store.transactions
      .filter((tx) => getYearMonth(tx.date) === currentYm)
      .reduce((sum, tx) => sum + tx.totalAmount, 0);
  }, [store.transactions]);

  // Preload kedua model ONNX saat aplikasi dibuka (sudah di-cache Service Worker untuk offline)
  useEffect(() => {
    let active = true;
    void preloadAiModels().then((st) => {
      if (active) setAiStatus(st);
    });
    return () => {
      active = false;
    };
  }, []);

  // Jalankan Modul AI #1: Prediksi Stok Habis & Optimasi Anggaran
  useEffect(() => {
    let active = true;
    void runDepletionAndRestockAI(
      store.items,
      store.stockLogs,
      store.settings,
      spentThisMonth,
    ).then((res) => {
      if (!active) return;
      setPredictions(res.predictions);
      setBudgetSummary(res.budgetSummary);
      setAiStatus(getAiEngineStatus());
    });
    return () => {
      active = false;
    };
  }, [store.items, store.stockLogs, store.settings, spentThisMonth]);

  // Jalankan Modul AI #2: Rekomendasi Ide Menu Harian
  useEffect(() => {
    let active = true;
    void runMenuRecommendationAI(
      store.items,
      store.menuFeedback,
      store.settings,
    ).then((res) => {
      if (!active) return;
      setMenuRecs(res);
      setAiStatus(getAiEngineStatus());
    });
    return () => {
      active = false;
    };
  }, [store.items, store.menuFeedback, store.settings]);

  const pendingShoppingCount = useMemo(
    () => store.shoppingLists.filter((s) => !s.checked).length,
    [store.shoppingLists],
  );

  const urgentStockCount = useMemo(
    () => store.items.filter((i) => getStockStatus(i) !== 'aman').length,
    [store.items],
  );

  const restockUrgentCount = useMemo(
    () => predictions.filter((p) => p.recommendedQty > 0).length,
    [predictions],
  );

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={(tab) => {
        if (tab !== 'stok') setStokFilter('semua');
        setActiveTab(tab);
      }}
      householdName={store.settings.householdName}
      householdId={store.householdId}
      pendingShoppingCount={pendingShoppingCount}
      urgentStockCount={urgentStockCount}
      syncStatus={store.syncStatus}
      isOnline={store.isOnline}
      onOpenSettings={() => setSettingsOpen(true)}
      toastMessage={toast}
    >
      {activeTab === 'beranda' && (
        <BerandaTab
          items={store.items}
          settings={store.settings}
          spentThisMonth={spentThisMonth}
          topMenus={menuRecs}
          restockUrgentCount={restockUrgentCount}
          onChangeMode={async (mode) => {
            await store.updateSettings({ householdMode: mode });
            notify('Kondisi rumah diperbarui — saran belanja & menu langsung menyesuaikan!');
          }}
          onNavigateStok={(filter) => {
            setStokFilter(filter);
            setActiveTab('stok');
          }}
          onOpenQuickCheckout={() => {
            setAutoOpenCheckout(true);
            setActiveTab('belanja');
          }}
          onOpenAiRestock={() => {
            setAiSubTab('restock');
            setActiveTab('menu_ai');
          }}
          onOpenAiMenu={() => {
            setAiSubTab('menu');
            setActiveTab('menu_ai');
          }}
        />
      )}

      {activeTab === 'stok' && (
        <StokTab
          items={store.items}
          predictions={predictions}
          initialStatusFilter={stokFilter}
          onClearInitialFilter={() => setStokFilter('semua')}
          onAdjustStock={(itemId, delta) => store.adjustStock(itemId, delta)}
          onUpsertItem={store.upsertItem}
          onDeleteItem={store.deleteItem}
          onNotify={notify}
        />
      )}

      {activeTab === 'belanja' && (
        <BelanjaTab
          householdName={store.settings.householdName}
          items={store.items}
          shoppingLists={store.shoppingLists}
          autoOpenCheckout={autoOpenCheckout}
          onConsumedAutoCheckout={() => setAutoOpenCheckout(false)}
          onAddShoppingItems={store.addShoppingItems}
          onToggleShoppingItem={store.toggleShoppingItem}
          onUpdateShoppingItem={store.updateShoppingItem}
          onRemoveShoppingItem={store.removeShoppingItem}
          onClearChecked={store.clearCheckedShoppingItems}
          onCompleteCheckout={store.recordTransactionAndRestock}
          onNotify={notify}
        />
      )}

      {activeTab === 'menu_ai' && (
        <MenuAiTab
          activeSubTab={aiSubTab}
          onChangeSubTab={setAiSubTab}
          settings={store.settings}
          menuRecommendations={menuRecs}
          depletionPredictions={predictions}
          budgetSummary={budgetSummary}
          onAddShoppingItems={store.addShoppingItems}
          onRecordMenuFeedback={store.recordMenuFeedback}
          onMarkRecipeCooked={store.markRecipeCooked}
          onNotify={notify}
        />
      )}

      {activeTab === 'analitik' && (
        <AnalitikTab
          transactions={store.transactions}
          predictions={predictions}
          settings={store.settings}
        />
      )}

      <PengaturanModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        householdId={store.householdId}
        settings={store.settings}
        firebaseEnabled={store.firebaseEnabled}
        user={store.user}
        aiStatus={aiStatus}
        stockLogsCount={store.stockLogs.length}
        menuFeedbackCount={store.menuFeedback.length}
        onUpdateSettings={store.updateSettings}
        onSwitchHousehold={store.switchHousehold}
        onResetDemoData={store.resetDemoData}
        onLoginGoogle={store.loginWithGoogle}
        onLogout={store.logoutAccount}
        buildExportBundle={store.buildExportBundle}
        onNotify={notify}
      />
    </Layout>
  );
}

export default function App() {
  return (
    <HouseholdProvider>
      <PantryPalApp />
    </HouseholdProvider>
  );
}
