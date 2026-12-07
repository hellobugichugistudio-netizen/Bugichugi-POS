import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type {
  TenantBusiness,
  MenuCategory,
  MenuProduct,
  RestaurantTable,
  PosOrder,
  Ingredient,
  InventoryMovement,
  Supplier,
  PurchaseOrder,
  CustomerProfile,
  StaffMember,
  ExpenseRecord,
  AuditLogEntry,
  SyncQueueItem,
  OrderType,
  PaymentMethod,
  KitchenStatus,
} from '../types/domain';
import { apiRequest, ApiError } from '../services/api';
import {
  saveCatalogSnapshot,
  getCatalogSnapshot,
  saveLocalOrder,
  getLocalOrdersByTenant,
  deleteLocalOrder,
  enqueueSyncItem,
  getSyncQueueByTenant,
  updateSyncQueueItem,
  clearSyncedQueueItems,
  persistOfflineOrderWithStockDeduction,
  reconcileOfflineStock,
} from '../services/indexedDb';
import { calculateOrderTotals } from '../utils/money';
import { useAuth } from './AuthContext';

export interface PosSnapshotResponse {
  tenant: TenantBusiness;
  categories: MenuCategory[];
  products: MenuProduct[];
  tables: RestaurantTable[];
  orders: PosOrder[];
  ingredients: Ingredient[];
  movements: InventoryMovement[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  customers: CustomerProfile[];
  staff: StaffMember[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLogEntry[];
}

export interface CreateOrderInput {
  orderType: OrderType;
  tableId: string | null;
  guestCount: number;
  customerId: string | null;
  billDiscountMinor: number;
  notes: string;
  priority: 'NORMAL' | 'HIGH';
  holdOpen: boolean;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPriceMinor: number;
    variationName?: string;
    addonNames: string[];
    addonTotalMinor: number;
    itemDiscountMinor: number;
    costPriceMinor: number;
    notes?: string;
  }>;
  payments: Array<{
    method: PaymentMethod;
    amountMinor: number;
    reference: string;
  }>;
}

interface PosContextValue {
  tenant: TenantBusiness | null;
  categories: MenuCategory[];
  products: MenuProduct[];
  tables: RestaurantTable[];
  orders: PosOrder[];
  ingredients: Ingredient[];
  movements: InventoryMovement[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  customers: CustomerProfile[];
  staff: StaffMember[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLogEntry[];
  syncQueue: SyncQueueItem[];
  isLoading: boolean;
  error: string | null;
  browserOnline: boolean;
  simulateOffline: boolean;
  setSimulateOffline: (val: boolean) => void;
  isEffectivelyOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  activeTableForPos: string | null;
  setActiveTableForPos: (tableId: string | null) => void;
  refreshData: () => Promise<void>;
  createOrder: (input: CreateOrderInput) => Promise<PosOrder>;
  updateKitchenStatus: (orderId: string, status: KitchenStatus) => Promise<void>;
  syncNow: () => Promise<{ synced: number; failed: number }>;
  retrySyncItem: (clientUuid: string) => Promise<void>;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({ children }: { children: React.ReactNode }) {
  const { user, backendConnected } = useAuth();
  const tenantId = user?.tenantId || '';

  const [tenant, setTenant] = useState<TenantBusiness | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [browserOnline, setBrowserOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [activeTableForPos, setActiveTableForPos] = useState<string | null>(null);

  const isEffectivelyOnline = browserOnline && !simulateOffline && backendConnected;
  const syncingRef = useRef(false);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadLocalState = useCallback(async (tid: string) => {
    const [cached, localOrders, queue] = await Promise.all([
      getCatalogSnapshot(tid),
      getLocalOrdersByTenant(tid),
      getSyncQueueByTenant(tid),
    ]);
    setSyncQueue(queue);
    if (cached) {
      setTenant(cached.tenant);
      setCategories(cached.categories);
      setProducts(cached.products);
      setTables(cached.tables);
      setIngredients(cached.ingredients);
      setCustomers(cached.customers);
    }
    return { cached, localOrders, queue };
  }, []);

  const refreshData = useCallback(async () => {
    if (!user || !user.tenantId) return;
    setIsLoading(true);
    setError(null);

    const { localOrders, queue } = await loadLocalState(user.tenantId);

    if (!browserOnline || simulateOffline) {
      if (localOrders.length > 0) {
        setOrders((prev) => {
          const map = new Map(prev.map((o) => [o.clientUuid, o]));
          for (const lo of localOrders) map.set(lo.clientUuid, lo);
          return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        });
      }
      setIsLoading(false);
      return;
    }

    try {
      const data = await apiRequest<PosSnapshotResponse>('/pos/bootstrap');
      setTenant(data.tenant);
      setCategories(data.categories);
      setProducts(data.products);
      setTables(data.tables);
      setMovements(data.movements);
      setSuppliers(data.suppliers);
      setPurchaseOrders(data.purchaseOrders);
      setCustomers(data.customers);
      setStaff(data.staff);
      setExpenses(data.expenses);
      setAuditLogs(data.auditLogs);
      setLastSyncedAt(new Date().toISOString());

      // Merge any unsynced local IndexedDB orders with server orders
      const serverUuids = new Set(data.orders.map((o) => o.clientUuid));
      const reconciledIngredients = await reconcileOfflineStock(user.tenantId, data.ingredients, serverUuids);
      setIngredients(reconciledIngredients);
      const pendingLocal: PosOrder[] = [];
      for (const lo of localOrders) {
        if (serverUuids.has(lo.clientUuid)) {
          await deleteLocalOrder(lo.clientUuid);
        } else {
          pendingLocal.push(lo);
        }
      }
      const mergedOrders = [...pendingLocal, ...data.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setOrders(mergedOrders);
      // Use the latest queue: sync may have completed while bootstrap was in flight.
      setSyncQueue(await getSyncQueueByTenant(user.tenantId));

      await saveCatalogSnapshot({
        tenantId: data.tenant.id,
        tenant: data.tenant,
        categories: data.categories,
        products: data.products,
        tables: data.tables,
        ingredients: reconciledIngredients,
        customers: data.customers,
        cachedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof ApiError && err.isNetworkError) {
        setError('Offline cache active — Cloud Firestore currently unreachable.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load restaurant data.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [user, browserOnline, simulateOffline, loadLocalState]);

  useEffect(() => {
    if (!user || !user.tenantId) {
      setTenant(null);
      setCategories([]);
      setProducts([]);
      setTables([]);
      setOrders([]);
      setIngredients([]);
      setMovements([]);
      setSuppliers([]);
      setPurchaseOrders([]);
      setCustomers([]);
      setStaff([]);
      setExpenses([]);
      setAuditLogs([]);
      setSyncQueue([]);
      setLastSyncedAt(null);
      setError(null);
      return;
    }

    // Clear previous tenant state before hydrating the active workspace
    setTenant(null);
    setCategories([]);
    setProducts([]);
    setTables([]);
    setOrders([]);
    setIngredients([]);
    setMovements([]);
    setSuppliers([]);
    setPurchaseOrders([]);
    setCustomers([]);
    setStaff([]);
    setExpenses([]);
    setAuditLogs([]);
    setSyncQueue([]);
    void refreshData();
  }, [user?.id, user?.tenantId, refreshData]);

  const processSyncQueue = useCallback(
    async (targetClientUuid?: string): Promise<{ synced: number; failed: number }> => {
      if (!user || !user.tenantId || !browserOnline || simulateOffline || !backendConnected) {
        return { synced: 0, failed: 0 };
      }
      if (syncingRef.current) return { synced: 0, failed: 0 };
      syncingRef.current = true;
      setIsSyncing(true);

      let synced = 0;
      let failed = 0;

      try {
        const queue = await getSyncQueueByTenant(user.tenantId);
        const candidates = queue.filter((q) =>
          targetClientUuid ? q.clientUuid === targetClientUuid : q.status === 'PENDING' || q.status === 'FAILED' || q.status === 'SYNCING'
        );

        const resolvedOrderIds = new Map<string, string>();
        for (const item of candidates) {
          const syncingItem: SyncQueueItem = { ...item, status: 'SYNCING', updatedAt: new Date().toISOString() };
          await updateSyncQueueItem(syncingItem);
          setSyncQueue((prev) => prev.map((q) => (q.clientUuid === item.clientUuid ? syncingItem : q)));

          try {
            const effectivePayload =
              item.type === 'UPDATE_KITCHEN_STATUS' &&
              typeof item.payload.orderId === 'string' &&
              resolvedOrderIds.has(item.payload.orderId)
                ? { ...item.payload, orderId: resolvedOrderIds.get(item.payload.orderId) }
                : item.payload;

            const res = await apiRequest<{ orderId?: string }>('/sync', {
              method: 'POST',
              body: JSON.stringify({
                type: item.type,
                clientUuid: item.clientUuid,
                payload: effectivePayload,
              }),
            });

            if (item.type === 'CREATE_ORDER' && res?.orderId) {
              resolvedOrderIds.set(item.clientUuid, res.orderId);
            }

            const doneItem: SyncQueueItem = {
              ...item,
              status: 'SYNCED',
              lastError: undefined,
              updatedAt: new Date().toISOString(),
            };
            await updateSyncQueueItem(doneItem);
            await deleteLocalOrder(item.clientUuid);
            synced += 1;
          } catch (err) {
            failed += 1;
            const errMsg = err instanceof Error ? err.message : 'Sync failed';
            const failedItem: SyncQueueItem = {
              ...item,
              status: 'FAILED',
              retryCount: item.retryCount + 1,
              lastError: errMsg,
              updatedAt: new Date().toISOString(),
            };
            await updateSyncQueueItem(failedItem);
          }
        }

        await clearSyncedQueueItems(user.tenantId);
        const updatedQueue = await getSyncQueueByTenant(user.tenantId);
        setSyncQueue(updatedQueue);

        if (synced > 0) {
          await refreshData();
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }

      return { synced, failed };
    },
    [user, browserOnline, simulateOffline, backendConnected, refreshData]
  );

  // Automatically retry pending synchronization when connectivity returns
  useEffect(() => {
    if (isEffectivelyOnline && syncQueue.some((q) => q.status === 'PENDING' || q.status === 'SYNCING')) {
      void processSyncQueue();
    }
  }, [isEffectivelyOnline, syncQueue, processSyncQueue]);

  const createOrder = useCallback(
    async (input: CreateOrderInput): Promise<PosOrder> => {
      if (!user || !tenant) {
        throw new Error('Active business session required.');
      }

      const clientUuid = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const serviceChargeBps = input.orderType === 'DINE_IN' ? tenant.serviceChargeBps : 0;

      const calc = calculateOrderTotals({
        items: input.items.map((i) => ({
          unitPriceMinor: i.unitPriceMinor,
          addonTotalMinor: i.addonTotalMinor,
          quantity: i.quantity,
          itemDiscountMinor: i.itemDiscountMinor,
        })),
        billDiscountMinor: input.billDiscountMinor,
        vatRateBps: tenant.vatRateBps,
        serviceChargeBps,
      });

      const paidMinor = input.payments.reduce((acc, p) => acc + p.amountMinor, 0);
      const isPaid = !input.holdOpen && paidMinor >= calc.totalMinor;
      const changeMinor = isPaid ? Math.max(0, paidMinor - calc.totalMinor) : 0;

      const matchedTable = input.tableId ? tables.find((t) => t.id === input.tableId) : null;
      const matchedCust = input.customerId ? customers.find((c) => c.id === input.customerId) : null;

      const localOrderNumber = `LOC-${clientUuid.slice(0, 6).toUpperCase()}`;

      const constructedOrder: PosOrder = {
        id: clientUuid,
        clientUuid,
        orderNumber: localOrderNumber,
        tenantId: tenant.id,
        orderType: input.orderType,
        tableId: input.tableId,
        tableNumber: matchedTable?.tableNumber || null,
        guestCount: input.guestCount,
        customerId: input.customerId,
        customerName: matchedCust?.name || null,
        staffId: user.id,
        staffName: user.name,
        items: input.items.map((it, idx) => ({
          id: `loc_it_${idx}_${clientUuid.slice(0, 6)}`,
          productId: it.productId,
          productName: it.productName,
          quantity: it.quantity,
          unitPriceMinor: it.unitPriceMinor,
          variationName: it.variationName,
          addonNames: it.addonNames,
          addonTotalMinor: it.addonTotalMinor,
          itemDiscountMinor: it.itemDiscountMinor,
          lineTotalMinor: (it.unitPriceMinor + it.addonTotalMinor) * it.quantity - it.itemDiscountMinor,
          costEstimateMinor: it.costPriceMinor * it.quantity,
          notes: it.notes,
        })),
        subtotalMinor: calc.grossSubtotalMinor,
        itemDiscountsMinor: calc.itemDiscountsMinor,
        billDiscountMinor: calc.billDiscountMinor,
        taxMinor: calc.taxMinor,
        serviceChargeMinor: calc.serviceChargeMinor,
        totalMinor: calc.totalMinor,
        paidMinor,
        changeMinor,
        payments: input.payments.map((p, idx) => ({
          id: `loc_pay_${idx}`,
          method: p.method,
          amountMinor: p.amountMinor,
          reference: p.reference,
          isManualRecord: p.method !== 'CASH',
          recordedAt: nowIso,
        })),
        status: isPaid ? 'PAID' : 'OPEN',
        kitchenStatus: 'PENDING',
        priority: input.priority,
        notes: input.notes,
        stockDeducted: true,
        stockReversed: false,
        syncState: 'PENDING',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const syncPayload = {
        clientUuid,
        orderType: input.orderType,
        tableId: input.tableId,
        guestCount: input.guestCount,
        customerId: input.customerId,
        billDiscountMinor: input.billDiscountMinor,
        notes: input.notes,
        priority: input.priority,
        holdOpen: input.holdOpen,
        createdAt: nowIso,
        items: input.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          variationName: i.variationName,
          addonNames: i.addonNames,
          itemDiscountMinor: i.itemDiscountMinor,
          notes: i.notes,
        })),
        payments: input.payments,
      };

      if (isEffectivelyOnline) {
        try {
          const res = await apiRequest<{
            orderId: string;
            orderNumber: string;
            status: 'PAID' | 'OPEN';
            totalMinor: number;
            syncedAt: string;
          }>('/sync', {
            method: 'POST',
            body: JSON.stringify({
              type: 'CREATE_ORDER',
              clientUuid,
              payload: syncPayload,
            }),
          });
          constructedOrder.id = res.orderId;
          constructedOrder.orderNumber = res.orderNumber;
          constructedOrder.status = res.status;
          constructedOrder.syncState = 'SYNCED';
          await refreshData();
          return constructedOrder;
        } catch (err) {
          // Only fall back to offline queue on network/server outage
          if (!(err instanceof ApiError) || !err.isNetworkError) {
            throw err;
          }
        }
      }

      // Persist order, queue item, and recipe stock deduction in one IndexedDB transaction.
      const queueItem: SyncQueueItem = {
        clientUuid,
        tenantId: tenant.id,
        type: 'CREATE_ORDER',
        payload: syncPayload,
        status: 'PENDING',
        retryCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const deductionMap = new Map<string, number>();
      for (const item of input.items) {
        const product = products.find((p) => p.id === item.productId);
        if (!product) continue;
        for (const recipe of product.recipe) {
          deductionMap.set(
            recipe.ingredientId,
            (deductionMap.get(recipe.ingredientId) ?? 0) + recipe.quantity * item.quantity
          );
        }
      }
      const localIngredients = await persistOfflineOrderWithStockDeduction(
        constructedOrder,
        queueItem,
        Array.from(deductionMap, ([ingredientId, quantity]) => ({ ingredientId, quantity }))
      );
      setSyncQueue(await getSyncQueueByTenant(tenant.id));
      setOrders((prev) => [constructedOrder, ...prev]);

      // Snapshot stock is durable across refresh; retain the in-memory fallback only
      // when this browser has not yet cached a catalog snapshot.
      if (localIngredients.length > 0) {
        setIngredients(localIngredients);
      } else {
        setIngredients((prevIngs) => {
          const nextIngs = prevIngs.map((ing) => ({ ...ing }));
          for (const [ingredientId, quantity] of deductionMap) {
            const target = nextIngs.find((ingredient) => ingredient.id === ingredientId);
            if (target) {
              target.currentStock = Math.max(0, Number((target.currentStock - quantity).toFixed(3)));
            }
          }
          return nextIngs;
        });
      }

      if (input.tableId && input.orderType === 'DINE_IN' && !isPaid) {
        setTables((prev) =>
          prev.map((t) =>
            t.id === input.tableId ? { ...t, status: 'OCCUPIED', guestCount: input.guestCount, activeOrderId: constructedOrder.id } : t
          )
        );
      }

      return constructedOrder;
    },
    [user, tenant, tables, customers, products, isEffectivelyOnline, refreshData]
  );

  const updateKitchenStatus = useCallback(
    async (orderId: string, status: KitchenStatus) => {
      const target = orders.find((o) => o.id === orderId || o.clientUuid === orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId || o.clientUuid === orderId ? { ...o, kitchenStatus: status } : o)));

      if (isEffectivelyOnline && target?.syncState !== 'PENDING') {
        try {
          await apiRequest(`/pos/orders/${orderId}/kitchen-status`, {
            method: 'PATCH',
            body: JSON.stringify({ kitchenStatus: status }),
          });
          await refreshData();
          return;
        } catch (err) {
          if (!(err instanceof ApiError) || !err.isNetworkError) {
            await refreshData();
            throw err;
          }
        }
      }

      // Queue offline / pending KDS update in strict FIFO order
      if (target) {
        const updated = { ...target, kitchenStatus: status, updatedAt: new Date().toISOString() };
        await saveLocalOrder(updated);
      }
      const qItem: SyncQueueItem = {
        clientUuid: `kds_${orderId}_${Date.now()}`,
        tenantId,
        type: 'UPDATE_KITCHEN_STATUS',
        payload: { orderId, kitchenStatus: status },
        status: 'PENDING',
        retryCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await enqueueSyncItem(qItem);
      setSyncQueue(await getSyncQueueByTenant(tenantId));
    },
    [isEffectivelyOnline, orders, tenantId, refreshData]
  );

  const syncNow = useCallback(async () => {
    return processSyncQueue();
  }, [processSyncQueue]);

  const retrySyncItem = useCallback(
    async (clientUuid: string) => {
      await processSyncQueue(clientUuid);
    },
    [processSyncQueue]
  );

  return (
    <PosContext.Provider
      value={{
        tenant,
        categories,
        products,
        tables,
        orders,
        ingredients,
        movements,
        suppliers,
        purchaseOrders,
        customers,
        staff,
        expenses,
        auditLogs,
        syncQueue,
        isLoading,
        error,
        browserOnline,
        simulateOffline,
        setSimulateOffline,
        isEffectivelyOnline,
        isSyncing,
        lastSyncedAt,
        activeTableForPos,
        setActiveTableForPos,
        refreshData,
        createOrder,
        updateKitchenStatus,
        syncNow,
        retrySyncItem,
      }}
    >
      {children}
    </PosContext.Provider>
  );
}

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error('usePos must be used inside PosProvider');
  return ctx;
}
