import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createInitialSeedBundle } from '../data/seedData';
import type {
  CategoryId,
  ExportBundle,
  HouseholdSettings,
  MenuFeedback,
  MenuFeedbackAction,
  PantryItem,
  Recipe,
  ShoppingListItem,
  StockLog,
  StockLogType,
  SyncStatusMode,
  TransactionLineItem,
  TransactionRecord,
  UnitType,
} from '../types/models';
import {
  doesItemMatchIngredient,
  generateHouseholdCode,
  generateId,
} from '../utils/format';
import {
  auth,
  db,
  ensureSignedIn,
  isFirebaseConfigured,
  signInWithGoogleFamily,
  signOutFamily,
} from './firebase';

const STORAGE_HOUSEHOLD_KEY = 'dapuribu_active_household_id_v1';
const STORAGE_LOCAL_PREFIX = 'dapuribu_local_state_v1_';

interface LocalDbState {
  settings: HouseholdSettings;
  items: PantryItem[];
  stockLogs: StockLog[];
  shoppingLists: ShoppingListItem[];
  transactions: TransactionRecord[];
  menuFeedback: MenuFeedback[];
}

function getInitialHouseholdId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_HOUSEHOLD_KEY);
    if (saved && saved.trim().length >= 4) return saved.trim().toUpperCase();
    const fresh = generateHouseholdCode();
    localStorage.setItem(STORAGE_HOUSEHOLD_KEY, fresh);
    return fresh;
  } catch {
    return 'RUMAH-DEMO01';
  }
}

function readLocalState(householdId: string): LocalDbState {
  try {
    const raw = localStorage.getItem(`${STORAGE_LOCAL_PREFIX}${householdId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDbState;
      if (parsed && parsed.settings && Array.isArray(parsed.items)) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
  }
  const seeded = createInitialSeedBundle(householdId);
  writeLocalState(householdId, seeded);
  return seeded;
}

function writeLocalState(householdId: string, state: LocalDbState): void {
  try {
    localStorage.setItem(`${STORAGE_LOCAL_PREFIX}${householdId}`, JSON.stringify(state));
  } catch {
    // ignore quota error
  }
}

export interface AddShoppingInput {
  itemId?: string | null;
  name: string;
  category: CategoryId;
  quantity: number;
  unit: UnitType;
  estimatedUnitPrice: number;
  source: 'manual' | 'ai_restock' | 'ai_menu';
  note?: string;
}

export interface CheckoutInput {
  date: string;
  storeName: string;
  items: TransactionLineItem[];
  note?: string;
  clearShoppingIds?: string[];
}

export interface UpsertItemInput {
  id?: string;
  name: string;
  category: CategoryId;
  currentStock: number;
  minStock: number;
  unit: UnitType;
  lastUnitPrice: number;
  priority: PantryItem['priority'];
  perishability: PantryItem['perishability'];
  expiryDate?: string | null;
}

export interface HouseholdContextValue {
  householdId: string;
  settings: HouseholdSettings;
  items: PantryItem[];
  stockLogs: StockLog[];
  shoppingLists: ShoppingListItem[];
  transactions: TransactionRecord[];
  menuFeedback: MenuFeedback[];
  syncStatus: SyncStatusMode;
  isOnline: boolean;
  firebaseEnabled: boolean;
  user: User | null;
  loading: boolean;
  adjustStock: (
    itemId: string,
    delta: number,
    type?: StockLogType,
    note?: string,
  ) => Promise<void>;
  upsertItem: (input: UpsertItemInput) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
  addShoppingItems: (inputs: AddShoppingInput[]) => Promise<number>;
  toggleShoppingItem: (id: string) => Promise<void>;
  updateShoppingItem: (
    id: string,
    patch: Partial<Pick<ShoppingListItem, 'quantity' | 'estimatedUnitPrice' | 'note' | 'name'>>,
  ) => Promise<void>;
  removeShoppingItem: (id: string) => Promise<void>;
  clearCheckedShoppingItems: () => Promise<void>;
  recordTransactionAndRestock: (input: CheckoutInput) => Promise<void>;
  recordMenuFeedback: (
    recipe: Recipe,
    action: MenuFeedbackAction,
    featureVector: number[],
  ) => Promise<void>;
  markRecipeCooked: (
    recipe: Recipe,
    deductions: { itemId: string; qty: number }[],
    featureVector: number[],
  ) => Promise<void>;
  updateSettings: (patch: Partial<Omit<HouseholdSettings, 'householdId'>>) => Promise<void>;
  switchHousehold: (code: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logoutAccount: () => Promise<void>;
  buildExportBundle: () => ExportBundle;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const [householdId, setHouseholdId] = useState<string>(getInitialHouseholdId);
  const [state, setState] = useState<LocalDbState>(() => readLocalState(householdId));
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatusMode>(
    isFirebaseConfigured ? 'syncing' : 'local_demo',
  );
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auth listener saat Firebase aktif
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  // Real-time Firestore subscriptions (offline-first via IndexedDB cache)
  useEffect(() => {
    if (!isFirebaseConfigured || !db) {
      const local = readLocalState(householdId);
      setState(local);
      setSyncStatus('local_demo');
      setLoading(false);
      return;
    }

    const firestore = db;
    let active = true;
    const unsubs: (() => void)[] = [];

    const connect = async () => {
      setLoading(true);
      setSyncStatus('syncing');
      try {
        const signedUser = await ensureSignedIn();
        if (!active) return;

        const householdRef = doc(firestore, 'households', householdId);
        const settingsRef = doc(firestore, 'households', householdId, 'settings', 'main');

        // Daftarkan perangkat ke household (mendukung kode akses keluarga)
        await setDoc(
          householdRef,
          {
            householdId,
            openJoin: true,
            updatedAt: new Date().toISOString(),
            ...(signedUser ? { memberUids: arrayUnion(signedUser.uid) } : {}),
          },
          { merge: true },
        );

        const existingSettings = await getDoc(settingsRef);
        if (!existingSettings.exists()) {
          // Rumah baru -> isi data contoh dapur Indonesia agar ibu langsung mudah pakai
          const seeded = createInitialSeedBundle(householdId);
          const batch = writeBatch(firestore);
          batch.set(settingsRef, seeded.settings);
          for (const it of seeded.items) {
            batch.set(doc(firestore, 'households', householdId, 'items', it.id), it);
          }
          for (const lg of seeded.stockLogs) {
            batch.set(doc(firestore, 'households', householdId, 'stock_logs', lg.id), lg);
          }
          for (const sp of seeded.shoppingLists) {
            batch.set(doc(firestore, 'households', householdId, 'shopping_lists', sp.id), sp);
          }
          for (const tx of seeded.transactions) {
            batch.set(doc(firestore, 'households', householdId, 'transactions', tx.id), tx);
          }
          for (const fb of seeded.menuFeedback) {
            batch.set(doc(firestore, 'households', householdId, 'menu_feedback', fb.id), fb);
          }
          await batch.commit();
        }

        if (!active) return;

        unsubs.push(
          onSnapshot(settingsRef, (snap) => {
            if (!snap.exists()) return;
            const data = snap.data() as HouseholdSettings;
            setState((prev) => ({ ...prev, settings: data }));
            setSyncStatus(snap.metadata.fromCache && !navigator.onLine ? 'offline_cached' : 'synced');
            setLoading(false);
          }),
        );

        unsubs.push(
          onSnapshot(collection(firestore, 'households', householdId, 'items'), (snap) => {
            const list = snap.docs.map((d) => d.data() as PantryItem);
            setState((prev) => ({ ...prev, items: list }));
          }),
        );

        unsubs.push(
          onSnapshot(
            query(
              collection(firestore, 'households', householdId, 'stock_logs'),
              orderBy('timestamp', 'desc'),
              limit(500),
            ),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as StockLog);
              setState((prev) => ({ ...prev, stockLogs: list }));
            },
          ),
        );

        unsubs.push(
          onSnapshot(collection(firestore, 'households', householdId, 'shopping_lists'), (snap) => {
            const list = snap.docs.map((d) => d.data() as ShoppingListItem);
            setState((prev) => ({ ...prev, shoppingLists: list }));
          }),
        );

        unsubs.push(
          onSnapshot(
            query(
              collection(firestore, 'households', householdId, 'transactions'),
              orderBy('date', 'desc'),
              limit(200),
            ),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as TransactionRecord);
              setState((prev) => ({ ...prev, transactions: list }));
            },
          ),
        );

        unsubs.push(
          onSnapshot(
            query(
              collection(firestore, 'households', householdId, 'menu_feedback'),
              orderBy('timestamp', 'desc'),
              limit(300),
            ),
            (snap) => {
              const list = snap.docs.map((d) => d.data() as MenuFeedback);
              setState((prev) => ({ ...prev, menuFeedback: list }));
            },
          ),
        );
      } catch (err) {
        console.warn('[Firestore] Beralih ke cache lokal karena kendala koneksi:', err);
        setSyncStatus(navigator.onLine ? 'error' : 'offline_cached');
        setLoading(false);
      }
    };

    void connect();

    return () => {
      active = false;
      for (const u of unsubs) u();
    };
  }, [householdId]);

  // Helper mutasi lokal (dipakai langsung di Mode Lokal & sebagai cache cadangan)
  const commitLocal = useCallback(
    (updater: (prev: LocalDbState) => LocalDbState) => {
      setState((prev) => {
        const next = updater(prev);
        writeLocalState(householdId, next);
        return next;
      });
    },
    [householdId],
  );

  const adjustStock = useCallback(
    async (itemId: string, delta: number, explicitType?: StockLogType, note?: string) => {
      const target = state.items.find((i) => i.id === itemId);
      if (!target || Math.abs(delta) < 1e-6) return;

      const nowIso = new Date().toISOString();
      const prevStock = target.currentStock;
      const newStock = Number(Math.max(0, prevStock + delta).toFixed(2));
      const actualDelta = Number((newStock - prevStock).toFixed(2));
      if (Math.abs(actualDelta) < 1e-6) return;

      const logType: StockLogType =
        explicitType ?? (actualDelta > 0 ? 'restock' : 'pemakaian');

      const updatedItem: PantryItem = {
        ...target,
        currentStock: newStock,
        lastRestockedAt: logType === 'restock' ? nowIso : target.lastRestockedAt,
        updatedAt: nowIso,
      };

      const logEntry: StockLog = {
        id: generateId('log'),
        itemId: target.id,
        itemName: target.name,
        category: target.category,
        unit: target.unit,
        delta: actualDelta,
        previousStock: prevStock,
        newStock,
        type: logType,
        timestamp: nowIso,
        householdMode: state.settings.householdMode,
        memberCount: state.settings.memberCount,
        ...(note ? { note } : {}),
      };

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'households', householdId, 'items', updatedItem.id), updatedItem);
        batch.set(doc(db, 'households', householdId, 'stock_logs', logEntry.id), logEntry);
        await batch.commit();
      } else {
        commitLocal((prev) => ({
          ...prev,
          items: prev.items.map((it) => (it.id === updatedItem.id ? updatedItem : it)),
          stockLogs: [logEntry, ...prev.stockLogs].slice(0, 600),
        }));
      }
    },
    [commitLocal, householdId, state.items, state.settings.householdMode, state.settings.memberCount],
  );

  const upsertItem = useCallback(
    async (input: UpsertItemInput) => {
      const nowIso = new Date().toISOString();
      const existing = input.id ? state.items.find((i) => i.id === input.id) : undefined;
      const itemId = existing?.id ?? generateId('item');

      const itemObj: PantryItem = {
        id: itemId,
        name: input.name.trim(),
        category: input.category,
        currentStock: Number(Math.max(0, input.currentStock).toFixed(2)),
        minStock: Number(Math.max(0, input.minStock).toFixed(2)),
        unit: input.unit,
        lastUnitPrice: Math.max(0, Math.round(input.lastUnitPrice)),
        priority: input.priority,
        perishability: input.perishability,
        expiryDate: input.expiryDate || null,
        lastRestockedAt: existing?.lastRestockedAt ?? nowIso,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      let logEntry: StockLog | null = null;
      if (!existing && itemObj.currentStock > 0) {
        logEntry = {
          id: generateId('log'),
          itemId: itemObj.id,
          itemName: itemObj.name,
          category: itemObj.category,
          unit: itemObj.unit,
          delta: itemObj.currentStock,
          previousStock: 0,
          newStock: itemObj.currentStock,
          type: 'restock',
          timestamp: nowIso,
          householdMode: state.settings.householdMode,
          memberCount: state.settings.memberCount,
          note: 'Stok awal barang baru',
        };
      } else if (existing && Math.abs(existing.currentStock - itemObj.currentStock) > 1e-6) {
        const diff = Number((itemObj.currentStock - existing.currentStock).toFixed(2));
        logEntry = {
          id: generateId('log'),
          itemId: itemObj.id,
          itemName: itemObj.name,
          category: itemObj.category,
          unit: itemObj.unit,
          delta: diff,
          previousStock: existing.currentStock,
          newStock: itemObj.currentStock,
          type: 'koreksi',
          timestamp: nowIso,
          householdMode: state.settings.householdMode,
          memberCount: state.settings.memberCount,
          note: 'Ubah data stok',
        };
      }

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'households', householdId, 'items', itemObj.id), itemObj);
        if (logEntry) {
          batch.set(doc(db, 'households', householdId, 'stock_logs', logEntry.id), logEntry);
        }
        await batch.commit();
      } else {
        commitLocal((prev) => ({
          ...prev,
          items: existing
            ? prev.items.map((it) => (it.id === itemObj.id ? itemObj : it))
            : [itemObj, ...prev.items],
          stockLogs: logEntry ? [logEntry, ...prev.stockLogs].slice(0, 600) : prev.stockLogs,
        }));
      }
    },
    [commitLocal, householdId, state.items, state.settings.householdMode, state.settings.memberCount],
  );

  const deleteItem = useCallback(
    async (itemId: string) => {
      if (isFirebaseConfigured && db) {
        await deleteDoc(doc(db, 'households', householdId, 'items', itemId));
      } else {
        commitLocal((prev) => ({
          ...prev,
          items: prev.items.filter((it) => it.id !== itemId),
        }));
      }
    },
    [commitLocal, householdId],
  );

  const addShoppingItems = useCallback(
    async (inputs: AddShoppingInput[]): Promise<number> => {
      if (inputs.length === 0) return 0;
      const nowIso = new Date().toISOString();
      const toWrite: ShoppingListItem[] = [];

      const working = [...state.shoppingLists];
      let addedCount = 0;

      for (const inp of inputs) {
        if (!inp.name.trim() || inp.quantity <= 0) continue;
        const existingIdx = working.findIndex(
          (s) =>
            !s.checked &&
            ((inp.itemId && s.itemId === inp.itemId) ||
              s.name.toLowerCase() === inp.name.trim().toLowerCase()),
        );

        if (existingIdx >= 0) {
          const updated: ShoppingListItem = {
            ...working[existingIdx],
            quantity: Number(Math.max(working[existingIdx].quantity, inp.quantity).toFixed(2)),
            estimatedUnitPrice:
              inp.estimatedUnitPrice > 0
                ? inp.estimatedUnitPrice
                : working[existingIdx].estimatedUnitPrice,
            note: inp.note ?? working[existingIdx].note,
            updatedAt: nowIso,
          };
          working[existingIdx] = updated;
          toWrite.push(updated);
          addedCount += 1;
        } else {
          const fresh: ShoppingListItem = {
            id: generateId('shop'),
            itemId: inp.itemId ?? null,
            name: inp.name.trim(),
            category: inp.category,
            quantity: Number(inp.quantity.toFixed(2)),
            unit: inp.unit,
            estimatedUnitPrice: Math.max(0, Math.round(inp.estimatedUnitPrice)),
            checked: false,
            source: inp.source,
            ...(inp.note ? { note: inp.note } : {}),
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          working.unshift(fresh);
          toWrite.push(fresh);
          addedCount += 1;
        }
      }

      if (toWrite.length === 0) return 0;

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        for (const item of toWrite) {
          batch.set(doc(db, 'households', householdId, 'shopping_lists', item.id), item);
        }
        await batch.commit();
      } else {
        commitLocal((prev) => ({ ...prev, shoppingLists: working }));
      }
      return addedCount;
    },
    [commitLocal, householdId, state.shoppingLists],
  );

  const toggleShoppingItem = useCallback(
    async (id: string) => {
      const target = state.shoppingLists.find((s) => s.id === id);
      if (!target) return;
      const updated: ShoppingListItem = {
        ...target,
        checked: !target.checked,
        updatedAt: new Date().toISOString(),
      };
      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, 'households', householdId, 'shopping_lists', id), updated);
      } else {
        commitLocal((prev) => ({
          ...prev,
          shoppingLists: prev.shoppingLists.map((s) => (s.id === id ? updated : s)),
        }));
      }
    },
    [commitLocal, householdId, state.shoppingLists],
  );

  const updateShoppingItem = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ShoppingListItem, 'quantity' | 'estimatedUnitPrice' | 'note' | 'name'>>,
    ) => {
      const target = state.shoppingLists.find((s) => s.id === id);
      if (!target) return;
      const updated: ShoppingListItem = {
        ...target,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, 'households', householdId, 'shopping_lists', id), updated);
      } else {
        commitLocal((prev) => ({
          ...prev,
          shoppingLists: prev.shoppingLists.map((s) => (s.id === id ? updated : s)),
        }));
      }
    },
    [commitLocal, householdId, state.shoppingLists],
  );

  const removeShoppingItem = useCallback(
    async (id: string) => {
      if (isFirebaseConfigured && db) {
        await deleteDoc(doc(db, 'households', householdId, 'shopping_lists', id));
      } else {
        commitLocal((prev) => ({
          ...prev,
          shoppingLists: prev.shoppingLists.filter((s) => s.id !== id),
        }));
      }
    },
    [commitLocal, householdId],
  );

  const clearCheckedShoppingItems = useCallback(async () => {
    const checkedIds = state.shoppingLists.filter((s) => s.checked).map((s) => s.id);
    if (checkedIds.length === 0) return;

    if (isFirebaseConfigured && db) {
      const batch = writeBatch(db);
      for (const id of checkedIds) {
        batch.delete(doc(db, 'households', householdId, 'shopping_lists', id));
      }
      await batch.commit();
    } else {
      commitLocal((prev) => ({
        ...prev,
        shoppingLists: prev.shoppingLists.filter((s) => !s.checked),
      }));
    }
  }, [commitLocal, householdId, state.shoppingLists]);

  const recordTransactionAndRestock = useCallback(
    async (input: CheckoutInput) => {
      if (input.items.length === 0) return;
      const nowIso = new Date().toISOString();
      const totalAmount = input.items.reduce((sum, line) => sum + line.subtotal, 0);

      const tx: TransactionRecord = {
        id: generateId('tx'),
        date: input.date,
        storeName: input.storeName.trim() || 'Belanja Harian',
        totalAmount: Math.round(totalAmount),
        items: input.items,
        ...(input.note ? { note: input.note } : {}),
        createdAt: nowIso,
      };

      const nextItems = [...state.items];
      const modifiedItems: PantryItem[] = [];
      const newLogs: StockLog[] = [];

      for (const line of input.items) {
        const matchedIdx = nextItems.findIndex(
          (it) =>
            (line.itemId && it.id === line.itemId) ||
            doesItemMatchIngredient(it.name, line.name),
        );

        if (matchedIdx >= 0) {
          const prevIt = nextItems[matchedIdx];
          const newStock = Number((prevIt.currentStock + line.quantity).toFixed(2));
          const updatedIt: PantryItem = {
            ...prevIt,
            currentStock: newStock,
            lastUnitPrice: line.unitPrice > 0 ? Math.round(line.unitPrice) : prevIt.lastUnitPrice,
            lastRestockedAt: nowIso,
            updatedAt: nowIso,
          };
          nextItems[matchedIdx] = updatedIt;
          modifiedItems.push(updatedIt);

          newLogs.push({
            id: generateId('log'),
            itemId: updatedIt.id,
            itemName: updatedIt.name,
            category: updatedIt.category,
            unit: updatedIt.unit,
            delta: line.quantity,
            previousStock: prevIt.currentStock,
            newStock,
            type: 'restock',
            timestamp: nowIso,
            householdMode: state.settings.householdMode,
            memberCount: state.settings.memberCount,
            note: `Belanja di ${tx.storeName}`,
          });
        } else {
          const freshIt: PantryItem = {
            id: generateId('item'),
            name: line.name.trim(),
            category: line.category,
            currentStock: Number(line.quantity.toFixed(2)),
            minStock: line.quantity >= 2 ? 1 : Number((line.quantity * 0.5).toFixed(1)),
            unit: line.unit,
            lastUnitPrice: Math.round(line.unitPrice),
            priority: line.category === 'minuman_camilan' ? 'sekunder' : 'pokok',
            perishability: line.category === 'bahan_segar' ? 'cepat_busuk' : 'tahan_lama',
            expiryDate: null,
            lastRestockedAt: nowIso,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          nextItems.unshift(freshIt);
          modifiedItems.push(freshIt);

          newLogs.push({
            id: generateId('log'),
            itemId: freshIt.id,
            itemName: freshIt.name,
            category: freshIt.category,
            unit: freshIt.unit,
            delta: line.quantity,
            previousStock: 0,
            newStock: freshIt.currentStock,
            type: 'restock',
            timestamp: nowIso,
            householdMode: state.settings.householdMode,
            memberCount: state.settings.memberCount,
            note: `Belanja baru di ${tx.storeName}`,
          });
        }
      }

      const clearSet = new Set(input.clearShoppingIds ?? []);

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'households', householdId, 'transactions', tx.id), tx);
        for (const it of modifiedItems) {
          batch.set(doc(db, 'households', householdId, 'items', it.id), it);
        }
        for (const lg of newLogs) {
          batch.set(doc(db, 'households', householdId, 'stock_logs', lg.id), lg);
        }
        for (const sid of clearSet) {
          batch.delete(doc(db, 'households', householdId, 'shopping_lists', sid));
        }
        await batch.commit();
      } else {
        commitLocal((prev) => ({
          ...prev,
          items: nextItems,
          transactions: [tx, ...prev.transactions],
          stockLogs: [...newLogs, ...prev.stockLogs].slice(0, 600),
          shoppingLists: prev.shoppingLists.filter((s) => !clearSet.has(s.id)),
        }));
      }
    },
    [commitLocal, householdId, state.items, state.settings.householdMode, state.settings.memberCount],
  );

  const recordMenuFeedback = useCallback(
    async (recipe: Recipe, action: MenuFeedbackAction, featureVector: number[]) => {
      const fb: MenuFeedback = {
        id: generateId('fb'),
        recipeId: recipe.id,
        recipeName: recipe.name,
        recipeCategory: recipe.category,
        action,
        timestamp: new Date().toISOString(),
        householdMode: state.settings.householdMode,
        featureSnapshot: featureVector.map((v) => Number(v.toFixed(4))),
      };

      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, 'households', householdId, 'menu_feedback', fb.id), fb);
      } else {
        commitLocal((prev) => ({
          ...prev,
          menuFeedback: [fb, ...prev.menuFeedback].slice(0, 400),
        }));
      }
    },
    [commitLocal, householdId, state.settings.householdMode],
  );

  const markRecipeCooked = useCallback(
    async (
      recipe: Recipe,
      deductions: { itemId: string; qty: number }[],
      featureVector: number[],
    ) => {
      const nowIso = new Date().toISOString();
      const fb: MenuFeedback = {
        id: generateId('fb'),
        recipeId: recipe.id,
        recipeName: recipe.name,
        recipeCategory: recipe.category,
        action: 'cooked',
        timestamp: nowIso,
        householdMode: state.settings.householdMode,
        featureSnapshot: featureVector.map((v) => Number(v.toFixed(4))),
      };

      const nextItems = [...state.items];
      const modifiedItems: PantryItem[] = [];
      const newLogs: StockLog[] = [];

      for (const d of deductions) {
        if (d.qty <= 0) continue;
        const idx = nextItems.findIndex((i) => i.id === d.itemId);
        if (idx < 0) continue;
        const prevIt = nextItems[idx];
        const newStock = Number(Math.max(0, prevIt.currentStock - d.qty).toFixed(2));
        const actualDelta = Number((newStock - prevIt.currentStock).toFixed(2));
        if (Math.abs(actualDelta) < 1e-6) continue;

        const updatedIt: PantryItem = {
          ...prevIt,
          currentStock: newStock,
          updatedAt: nowIso,
        };
        nextItems[idx] = updatedIt;
        modifiedItems.push(updatedIt);

        newLogs.push({
          id: generateId('log'),
          itemId: updatedIt.id,
          itemName: updatedIt.name,
          category: updatedIt.category,
          unit: updatedIt.unit,
          delta: actualDelta,
          previousStock: prevIt.currentStock,
          newStock,
          type: 'pemakaian',
          timestamp: nowIso,
          householdMode: state.settings.householdMode,
          memberCount: state.settings.memberCount,
          note: `Masak: ${recipe.name}`,
        });
      }

      if (isFirebaseConfigured && db) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'households', householdId, 'menu_feedback', fb.id), fb);
        for (const it of modifiedItems) {
          batch.set(doc(db, 'households', householdId, 'items', it.id), it);
        }
        for (const lg of newLogs) {
          batch.set(doc(db, 'households', householdId, 'stock_logs', lg.id), lg);
        }
        await batch.commit();
      } else {
        commitLocal((prev) => ({
          ...prev,
          items: nextItems,
          stockLogs: [...newLogs, ...prev.stockLogs].slice(0, 600),
          menuFeedback: [fb, ...prev.menuFeedback].slice(0, 400),
        }));
      }
    },
    [commitLocal, householdId, state.items, state.settings.householdMode, state.settings.memberCount],
  );

  const updateSettings = useCallback(
    async (patch: Partial<Omit<HouseholdSettings, 'householdId'>>) => {
      const updated: HouseholdSettings = {
        ...state.settings,
        ...patch,
        householdId,
        updatedAt: new Date().toISOString(),
      };
      if (isFirebaseConfigured && db) {
        await setDoc(doc(db, 'households', householdId, 'settings', 'main'), updated, {
          merge: true,
        });
      } else {
        commitLocal((prev) => ({ ...prev, settings: updated }));
      }
    },
    [commitLocal, householdId, state.settings],
  );

  const switchHousehold = useCallback(async (code: string) => {
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleaned.length < 4) return;
    localStorage.setItem(STORAGE_HOUSEHOLD_KEY, cleaned);
    setHouseholdId(cleaned);
  }, []);

  const resetDemoData = useCallback(async () => {
    const seeded = createInitialSeedBundle(householdId);
    if (isFirebaseConfigured && db) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'households', householdId, 'settings', 'main'), seeded.settings);
      for (const it of seeded.items) {
        batch.set(doc(db, 'households', householdId, 'items', it.id), it);
      }
      for (const lg of seeded.stockLogs) {
        batch.set(doc(db, 'households', householdId, 'stock_logs', lg.id), lg);
      }
      for (const sp of seeded.shoppingLists) {
        batch.set(doc(db, 'households', householdId, 'shopping_lists', sp.id), sp);
      }
      for (const tx of seeded.transactions) {
        batch.set(doc(db, 'households', householdId, 'transactions', tx.id), tx);
      }
      for (const fb of seeded.menuFeedback) {
        batch.set(doc(db, 'households', householdId, 'menu_feedback', fb.id), fb);
      }
      await batch.commit();
    } else {
      writeLocalState(householdId, seeded);
      setState(seeded);
    }
  }, [householdId]);

  const loginWithGoogle = useCallback(async () => {
    const u = await signInWithGoogleFamily();
    if (u && isFirebaseConfigured && db) {
      await setDoc(
        doc(db, 'households', householdId),
        { memberUids: arrayUnion(u.uid), updatedAt: new Date().toISOString() },
        { merge: true },
      );
    }
  }, [householdId]);

  const logoutAccount = useCallback(async () => {
    await signOutFamily();
  }, []);

  const buildExportBundle = useCallback((): ExportBundle => {
    return {
      exportedAt: new Date().toISOString(),
      appVersion: '1.0.0',
      householdId,
      settings: state.settings,
      items: state.items,
      stock_logs: state.stockLogs,
      shopping_lists: state.shoppingLists,
      transactions: state.transactions,
      menu_feedback: state.menuFeedback,
    };
  }, [householdId, state]);

  const value = useMemo<HouseholdContextValue>(
    () => ({
      householdId,
      settings: state.settings,
      items: state.items,
      stockLogs: state.stockLogs,
      shoppingLists: state.shoppingLists,
      transactions: state.transactions,
      menuFeedback: state.menuFeedback,
      syncStatus,
      isOnline,
      firebaseEnabled: isFirebaseConfigured,
      user,
      loading,
      adjustStock,
      upsertItem,
      deleteItem,
      addShoppingItems,
      toggleShoppingItem,
      updateShoppingItem,
      removeShoppingItem,
      clearCheckedShoppingItems,
      recordTransactionAndRestock,
      recordMenuFeedback,
      markRecipeCooked,
      updateSettings,
      switchHousehold,
      resetDemoData,
      loginWithGoogle,
      logoutAccount,
      buildExportBundle,
    }),
    [
      householdId,
      state,
      syncStatus,
      isOnline,
      user,
      loading,
      adjustStock,
      upsertItem,
      deleteItem,
      addShoppingItems,
      toggleShoppingItem,
      updateShoppingItem,
      removeShoppingItem,
      clearCheckedShoppingItems,
      recordTransactionAndRestock,
      recordMenuFeedback,
      markRecipeCooked,
      updateSettings,
      switchHousehold,
      resetDemoData,
      loginWithGoogle,
      logoutAccount,
      buildExportBundle,
    ],
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): HouseholdContextValue {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHousehold harus dipanggil di dalam HouseholdProvider');
  return ctx;
}
