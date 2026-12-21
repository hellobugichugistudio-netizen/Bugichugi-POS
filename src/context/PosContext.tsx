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
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  KitchenStatus,
  SyncState,
} from '../types/domain';
import { apiRequest, ApiError, isRetryableApiError } from '../services/api';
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
} from '../services/indexedDb';
import { calculateOrderTotals } from '../utils/money';
import { evaluateProductRecipeCost, roundIngredientQuantity } from '../services/recipeCosting';
import { computeSettlementTransition } from '../services/paymentSettlement';
import { recordDiagnosticsEvent } from '../services/clientTelemetry';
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
    accountId: string;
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
  catalogCachedAt: string | null;
  activeTableForPos: string | null;
  setActiveTableForPos: (tableId: string | null) => void;
  refreshData: () => Promise<void>;
  createOrder: (input: CreateOrderInput) => Promise<PosOrder>;
  settleOrder: (
    orderId: string,
    payments: Array<{ method: PaymentMethod; amountMinor: number; reference: string; accountId: string }>,
    idempotencyKey?: string
  ) => Promise<{
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    paidMinor: number;
    changeMinor: number;
    syncState: SyncState;
  }>;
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
  const [catalogCachedAt, setCatalogCachedAt] = useState<string | null>(null);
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
      setCatalogCachedAt(cached.cachedAt);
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
      setIngredients(data.ingredients);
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
      setSyncQueue(queue);

      const snapshotCachedAt = new Date().toISOString();
      await saveCatalogSnapshot({
        tenantId: data.tenant.id,
        tenant: data.tenant,
        categories: data.categories,
        products: data.products,
        tables: data.tables,
        ingredients: data.ingredients,
        customers: data.customers,
        cachedAt: snapshotCachedAt,
      });
      setCatalogCachedAt(snapshotCachedAt);
    } catch (err) {
      if (err instanceof ApiError && err.isNetworkError) {
        setError('Offline cache active — Cloudflare Worker API currently unreachable.');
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
      setCatalogCachedAt(null);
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
          targetClientUuid
            ? q.clientUuid === targetClientUuid
            : q.status === 'PENDING' || (q.status === 'FAILED' && (!q.nextRetryAt || Date.parse(q.nextRetryAt) <= Date.now()))
        );

        const resolvedOrderIds = new Map<string, string>();
        for (const item of candidates) {
          const syncingItem: SyncQueueItem = { ...item, status: 'SYNCING', updatedAt: new Date().toISOString() };
          await updateSyncQueueItem(syncingItem);
          setSyncQueue((prev) => prev.map((q) => (q.clientUuid === item.clientUuid ? syncingItem : q)));

          try {
            const effectivePayload =
              (item.type === 'UPDATE_KITCHEN_STATUS' || item.type === 'SETTLE_ORDER') &&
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
              const queuedPayments = Array.isArray(item.payload.payments)
                ? item.payload.payments as Array<{ method: string; amountMinor: number; reference?: string }>
                : [];
              if (queuedPayments.length > 0) {
                const settlementIdempotencyKey = String(item.payload.settlementIdempotencyKey || `stl_${item.clientUuid}`);
                await apiRequest(`/pos/orders/${res.orderId}/settle`, {
                  method: 'POST',
                  body: JSON.stringify({
                    idempotencyKey: settlementIdempotencyKey,
                    payments: queuedPayments,
                    holdOpen: Boolean(item.payload.holdOpen),
                  }),
                });
              }
            }

            const doneItem: SyncQueueItem = {
              ...item,
              status: 'SYNCED',
              lastError: undefined,
              nextRetryAt: undefined,
              updatedAt: new Date().toISOString(),
            };
            await updateSyncQueueItem(doneItem);
            await deleteLocalOrder(item.clientUuid);
            synced += 1;
          } catch (err) {
            failed += 1;
            const errMsg = err instanceof Error ? err.message : 'Sync failed';
            recordDiagnosticsEvent('ERROR', 'SYNC', errMsg, {
              type: item.type,
              retryCount: item.retryCount + 1,
            });
            const retryCount = item.retryCount + 1;
            const retryDelayMs = Math.min(5 * 60 * 1000, 1000 * (2 ** Math.min(retryCount - 1, 8)));
            const failedItem: SyncQueueItem = {
              ...item,
              status: 'FAILED',
              retryCount,
              lastError: errMsg,
              nextRetryAt: new Date(Date.now() + retryDelayMs).toISOString(),
              updatedAt: new Date().toISOString(),
            };
            await updateSyncQueueItem(failedItem);
          }
        }

        await clearSyncedQueueItems(user.tenantId);
        const updatedQueue = await getSyncQueueByTenant(user.tenantId);
        setSyncQueue(updatedQueue);

        if (synced > 0) {
          recordDiagnosticsEvent('INFO', 'SYNC', `Synchronized ${synced} offline transaction(s).`, {
            synced,
            failed,
          });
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
    if (!isEffectivelyOnline) return;
    const now = Date.now();
    const hasDueItems = syncQueue.some((item) =>
      item.status === 'PENDING' ||
      (item.status === 'FAILED' && (!item.nextRetryAt || Date.parse(item.nextRetryAt) <= now))
    );
    if (hasDueItems) {
      void processSyncQueue();
      return;
    }
    const nextRetryAt = syncQueue
      .filter((item) => item.status === 'FAILED' && item.nextRetryAt)
      .map((item) => Date.parse(item.nextRetryAt as string))
      .filter((value) => Number.isFinite(value) && value > now)
      .sort((a,b) => a-b)[0];
    if (!nextRetryAt) return;
    const timer = window.setTimeout(() => { void processSyncQueue(); }, Math.max(0,nextRetryAt-Date.now()));
    return () => window.clearTimeout(timer);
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

      // Payment amounts are intentionally not calculated or applied on the client.

      const matchedTable = input.tableId ? tables.find((t) => t.id === input.tableId) : null;
      const matchedCust = input.customerId ? customers.find((c) => c.id === input.customerId) : null;

      const localOrderNumber = `LOC-${clientUuid.slice(0, 6).toUpperCase()}`;
      const prodMap = new Map(products.map((p) => [p.id, p]));
      const ingMap = new Map(ingredients.map((i) => [i.id, i]));
      const offlineStockDeductions: Array<{ ingredientId: string; totalQuantity: number }> = [];

      const evaluatedItems = input.items.map((it, idx) => {
        const prod = prodMap.get(it.productId);
        const evalResult = prod
          ? evaluateProductRecipeCost(prod, ingMap, {
              quantity: it.quantity,
              currency: tenant.currency || 'BDT',
              calculatedAt: nowIso,
              source: isEffectivelyOnline ? 'SERVER_TRANSACTION' : 'OFFLINE_CACHE',
              catalogCachedAt: !isEffectivelyOnline ? (catalogCachedAt || undefined) : undefined,
              tenantId: tenant.id,
            })
          : {
              snapshot: {
                unitCostMinor: 0,
                totalCostMinor: 0,
                currency: tenant.currency || 'BDT',
                method: 'UNAVAILABLE' as const,
                status: 'UNAVAILABLE' as const,
                completenessRatio: 0,
                verifiedComponentCount: 0,
                totalComponentCount: 0,
                recipeVersion: 'rv_missing_catalog',
                calculatedAt: nowIso,
                ...(catalogCachedAt ? { catalogCachedAt } : {}),
                source: 'OFFLINE_CACHE' as const,
                warnings: [`Offline catalog does not contain product "${it.productName}" (${it.productId}).`],
                ingredientBreakdown: [],
              },
              stockDeductions: [],
            };

        for (const ded of evalResult.stockDeductions) {
          offlineStockDeductions.push({ ingredientId: ded.ingredientId, totalQuantity: ded.totalQuantity });
        }

        const snapshot = evalResult.snapshot;
        const costEstimateMinor =
          snapshot.method === 'RECIPE_BOM' || snapshot.method === 'LEGACY_ESTIMATE' ? snapshot.totalCostMinor : 0;

        return {
          orderItem: {
            id: `loc_it_${idx}_${clientUuid.slice(0, 6)}`,
            productId: it.productId,
            productName: it.productName,
            quantity: it.quantity,
            unitPriceMinor: it.unitPriceMinor,
            variationName: it.variationName,
            addonNames: it.addonNames,
            addonTotalMinor: it.addonTotalMinor,
            itemDiscountMinor: it.itemDiscountMinor,
            lineTotalMinor: Math.round((it.unitPriceMinor + it.addonTotalMinor) * it.quantity) - it.itemDiscountMinor,
            costEstimateMinor,
            costSnapshot: snapshot,
            notes: it.notes,
          },
          syncItemOnline: {
            productId: it.productId,
            quantity: it.quantity,
            variationName: it.variationName,
            addonNames: it.addonNames,
            itemDiscountMinor: it.itemDiscountMinor,
            notes: it.notes,
          },
          syncItemOffline: {
            productId: it.productId,
            quantity: it.quantity,
            variationName: it.variationName,
            addonNames: it.addonNames,
            itemDiscountMinor: it.itemDiscountMinor,
            clientCostSnapshot: {
              ...snapshot,
              source: 'OFFLINE_CACHE' as const,
              ...(catalogCachedAt ? { catalogCachedAt } : {}),
            },
            notes: it.notes,
          },
        };
      });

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
        items: evaluatedItems.map((e) => e.orderItem),
        subtotalMinor: calc.grossSubtotalMinor,
        itemDiscountsMinor: calc.itemDiscountsMinor,
        billDiscountMinor: calc.billDiscountMinor,
        taxMinor: calc.taxMinor,
        serviceChargeMinor: calc.serviceChargeMinor,
        totalMinor: calc.totalMinor,
        // The order itself is always created unpaid; payment state is applied only after the server settles it.
        paidMinor: 0,
        changeMinor: 0,
        payments: [],
        paymentStatus: 'UNPAID',
        loyaltyAwarded: false,
        status: 'OPEN',
        kitchenStatus: 'PENDING',
        priority: input.priority,
        notes: input.notes,
        stockDeducted: true,
        stockReversed: false,
        syncState: 'PENDING',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const baseSyncPayload = {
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
        payments: input.payments,
        settlementIdempotencyKey: `stl_${clientUuid}`,
      };

      if (isEffectivelyOnline) {
        try {
          const res = await apiRequest<{
            orderId: string;
            orderNumber: string;
            status: 'PAID' | 'OPEN';
            paymentStatus?: PaymentStatus;
            totalMinor: number;
            syncedAt: string;
          }>('/sync', {
            method: 'POST',
            body: JSON.stringify({
              type: 'CREATE_ORDER',
              clientUuid,
              payload: {
                ...baseSyncPayload,
                items: evaluatedItems.map((e) => e.syncItemOnline),
              },
            }),
          });
          constructedOrder.id = res.orderId;
          constructedOrder.orderNumber = res.orderNumber;
          constructedOrder.status = res.status;
          if (res.paymentStatus) constructedOrder.paymentStatus = res.paymentStatus;
          let settlementPending = false;
          if (input.payments.length > 0) {
            try {
              const settled = await apiRequest<{
                status: OrderStatus;
                paymentStatus: PaymentStatus;
                paidMinor: number;
                changeMinor: number;
              }>(`/pos/orders/${res.orderId}/settle`, {
                method: 'POST',
                body: JSON.stringify({
                  idempotencyKey: `stl_${clientUuid}`,
                  payments: input.payments,
                  holdOpen: Boolean(input.holdOpen),
                }),
              });
              constructedOrder.status = settled.status;
              constructedOrder.paymentStatus = settled.paymentStatus;
              constructedOrder.paidMinor = settled.paidMinor;
              constructedOrder.changeMinor = settled.changeMinor;
            } catch (settlementError) {
              // Only transient failures are replayable. Authorization/validation failures must not loop forever.
              if (!isRetryableApiError(settlementError)) {
                const message = settlementError instanceof Error ? settlementError.message : 'Settlement was rejected.';
                recordDiagnosticsEvent('ERROR', 'SETTLEMENT', message, { orderId: res.orderId, idempotencyKey: `stl_${clientUuid}` });
                await refreshData();
                throw new Error(`Order ${res.orderNumber} was saved unpaid. Payment was not recorded: ${message}`);
              }
              // The order is already persisted unpaid. Queue only its settlement; never recreate the order.
              settlementPending = true;
              constructedOrder.pendingPayments = input.payments.map((payment, index) => ({
                id: `pending_stl_${clientUuid}_${index}`,
                method: payment.method,
                amountMinor: payment.amountMinor,
                reference: payment.reference,
                accountId: payment.accountId,
                isManualRecord: payment.method !== 'CASH',
                verificationStatus: 'PENDING',
                recordedByUid: user.id,
                recordedByName: user.name,
                idempotencyKey: `stl_${clientUuid}`,
                recordedAt: new Date().toISOString(),
              }));
              const settlementQueueItem: SyncQueueItem = {
                tenantId: tenant.id,
                clientUuid: `settle_${clientUuid}`,
                type: 'SETTLE_ORDER',
                payload: {
                  orderId: res.orderId,
                  idempotencyKey: `stl_${clientUuid}`,
                  payments: input.payments,
                  holdOpen: Boolean(input.holdOpen),
                },
                status: 'PENDING',
                retryCount: 0,
                lastError: settlementError instanceof Error ? settlementError.message : 'Settlement pending retry',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              await enqueueSyncItem(settlementQueueItem);
              setSyncQueue(await getSyncQueueByTenant(tenant.id));
              recordDiagnosticsEvent('ERROR', 'SYNC', settlementQueueItem.lastError || 'Settlement pending retry', {
                type: 'SETTLE_ORDER',
                orderId: res.orderId,
                idempotencyKey: `stl_${clientUuid}`,
              });
            }
          }
          constructedOrder.syncState = settlementPending ? 'PENDING' : 'SYNCED';
          await refreshData();
          return constructedOrder;
        } catch (err) {
          // Only fall back to offline queue on network/server outage
          if (!(err instanceof ApiError) || !err.isNetworkError) {
            throw err;
          }
        }
      }

      // Persist offline in IndexedDB and update local POS/KDS/Inventory state immediately
      const offlineOrder: PosOrder = {
        ...constructedOrder,
        pendingPayments: input.payments.map((payment, index) => ({
          id: `pending_stl_${clientUuid}_${index}`,
          method: payment.method,
          amountMinor: payment.amountMinor,
          reference: payment.reference,
          accountId: payment.accountId,
          isManualRecord: payment.method !== 'CASH',
          verificationStatus: 'PENDING',
          recordedByUid: user.id,
          recordedByName: user.name,
          idempotencyKey: `stl_${clientUuid}`,
          recordedAt: nowIso,
        })),
        items: constructedOrder.items.map((it) => ({
          ...it,
          costSnapshot: it.costSnapshot
            ? {
                ...it.costSnapshot,
                source: 'OFFLINE_CACHE',
                ...(catalogCachedAt ? { catalogCachedAt } : {}),
              }
            : undefined,
        })),
      };
      const offlineSyncPayload = {
        ...baseSyncPayload,
        items: evaluatedItems.map((e) => e.syncItemOffline),
      };
      await saveLocalOrder(offlineOrder);
      const queueItem: SyncQueueItem = {
        clientUuid,
        tenantId: tenant.id,
        type: 'CREATE_ORDER',
        payload: offlineSyncPayload,
        status: 'PENDING',
        retryCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await enqueueSyncItem(queueItem);
      setSyncQueue(await getSyncQueueByTenant(tenant.id));
      setOrders((prev) => [offlineOrder, ...prev]);

      // Update local ingredient cache for immediate offline stock visibility using validated unit conversions
      setIngredients((prevIngs) => {
        const nextIngs = prevIngs.map((ing) => ({ ...ing }));
        for (const ded of offlineStockDeductions) {
          const target = nextIngs.find((i) => i.id === ded.ingredientId);
          if (target) {
            target.currentStock = Math.max(0, roundIngredientQuantity(target.currentStock - ded.totalQuantity));
          }
        }
        return nextIngs;
      });

      if (input.tableId && input.orderType === 'DINE_IN') {
        setTables((prev) =>
          prev.map((t) =>
            t.id === input.tableId ? { ...t, status: 'OCCUPIED', guestCount: input.guestCount, activeOrderId: constructedOrder.id } : t
          )
        );
      }

      return constructedOrder;
    },
    [user, tenant, tables, customers, products, ingredients, catalogCachedAt, isEffectivelyOnline, refreshData]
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

  const settleOrder = useCallback(
    async (
      orderId: string,
      paymentsInput: Array<{ method: PaymentMethod; amountMinor: number; reference: string; accountId: string }>,
      providedKey?: string
    ): Promise<{
      status: OrderStatus;
      paymentStatus: PaymentStatus;
      paidMinor: number;
      changeMinor: number;
      syncState: SyncState;
    }> => {
      if (!user || !tenant) {
        throw new Error('Active business session required.');
      }
      const target = orders.find((o) => o.id === orderId || o.clientUuid === orderId);
      if (!target) {
        throw new Error('Order not found in current workspace.');
      }

      const idempotencyKey =
        providedKey && providedKey.trim().length >= 6
          ? providedKey.trim()
          : `stl_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
      const nowIso = new Date().toISOString();

      // Pre-validate locally with deterministic rules before hitting network or offline queue
      const transition = computeSettlementTransition({
        orderTotalMinor: target.totalMinor,
        existingPaidMinor: target.paidMinor,
        currentOrderStatus: target.status,
        holdOpen: false,
        customerId: target.customerId,
        loyaltyAwarded: Boolean(target.loyaltyAwarded),
        payments: paymentsInput,
        recordedByUid: user.id,
        recordedByName: user.name,
        idempotencyKey,
        recordedAtIso: nowIso,
      });

      if (isEffectivelyOnline && target.syncState !== 'PENDING') {
        try {
          const res = await apiRequest<{
            ok: boolean;
            status: OrderStatus;
            paymentStatus?: PaymentStatus;
            paidMinor: number;
            changeMinor: number;
          }>(`/pos/orders/${target.id}/settle`, {
            method: 'POST',
            body: JSON.stringify({
              payments: paymentsInput,
              idempotencyKey,
            }),
          });
          await refreshData();
          return {
            status: res.status,
            paymentStatus: res.paymentStatus || transition.nextPaymentStatus,
            paidMinor: res.paidMinor,
            changeMinor: res.changeMinor,
            syncState: 'SYNCED',
          };
        } catch (err) {
          if (!isRetryableApiError(err)) throw err;
        }
      }

      // Queue offline / pending settlement in IndexedDB with stable idempotencyKey
      const pendingPaymentRecords: PaymentRecord[] = paymentsInput.map((payment, index) => ({
        id: `pending_${idempotencyKey}_${index}`,
        method: payment.method,
        amountMinor: payment.amountMinor,
        reference: payment.reference,
        accountId: payment.accountId,
        isManualRecord: payment.method !== 'CASH',
        verificationStatus: 'PENDING',
        recordedByUid: user.id,
        recordedByName: user.name,
        idempotencyKey,
        recordedAt: nowIso,
      }));
      const updatedOrder: PosOrder = {
        ...target,
        pendingPayments: [
          ...(target.pendingPayments || []).filter((payment) => payment.idempotencyKey !== idempotencyKey),
          ...pendingPaymentRecords,
        ],
        // Offline tender is pending only. Do not change server-authoritative paid totals/status.
        syncState: 'PENDING',
        updatedAt: nowIso,
      };
      await saveLocalOrder(updatedOrder);
      setOrders((prev) =>
        prev.map((o) => (o.id === target.id || o.clientUuid === target.clientUuid ? updatedOrder : o))
      );

      const qItem: SyncQueueItem = {
        clientUuid: idempotencyKey,
        tenantId: tenant.id,
        type: 'SETTLE_ORDER',
        payload: {
          orderId: target.id || target.clientUuid,
          idempotencyKey,
          payments: paymentsInput,
        },
        status: 'PENDING',
        retryCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await enqueueSyncItem(qItem);
      setSyncQueue(await getSyncQueueByTenant(tenant.id));

      return {
        status: target.status,
        paymentStatus: target.paymentStatus || 'UNPAID',
        paidMinor: target.paidMinor,
        changeMinor: target.changeMinor,
        syncState: 'PENDING',
      };
    },
    [user, tenant, orders, isEffectivelyOnline, refreshData]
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
        catalogCachedAt,
        activeTableForPos,
        setActiveTableForPos,
        refreshData,
        createOrder,
        settleOrder,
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
