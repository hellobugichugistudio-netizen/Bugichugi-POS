import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  TenantBusiness,
  MenuCategory,
  MenuProduct,
  RestaurantTable,
  Ingredient,
  PosOrder,
  SyncQueueItem,
  CustomerProfile,
} from '../types/domain';

export interface CachedTenantCatalog {
  tenantId: string;
  tenant: TenantBusiness;
  categories: MenuCategory[];
  products: MenuProduct[];
  tables: RestaurantTable[];
  ingredients: Ingredient[];
  customers: CustomerProfile[];
  cachedAt: string;
}

interface BugichugiOfflineSchema extends DBSchema {
  catalog_snapshots: {
    key: string;
    value: CachedTenantCatalog;
  };
  local_orders: {
    key: string; // clientUuid
    value: PosOrder;
    indexes: { 'by-tenant': string };
  };
  sync_queue: {
    key: string; // clientUuid
    value: SyncQueueItem;
    indexes: { 'by-tenant': string; 'by-status': string };
  };
  stock_deductions: {
    key: string; // clientUuid — one local deduction per order
    value: { clientUuid: string; tenantId: string; deltas: Array<{ ingredientId: string; quantity: number }>; createdAt: string; confirmedAt?: string };
    indexes: { 'by-tenant': string };
  };
}

let dbPromise: Promise<IDBPDatabase<BugichugiOfflineSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BugichugiOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BugichugiOfflineSchema>('bugichugi_pos_offline_v1', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('catalog_snapshots')) {
          db.createObjectStore('catalog_snapshots', { keyPath: 'tenantId' });
        }
        if (!db.objectStoreNames.contains('local_orders')) {
          const orderStore = db.createObjectStore('local_orders', { keyPath: 'clientUuid' });
          orderStore.createIndex('by-tenant', 'tenantId');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const syncStore = db.createObjectStore('sync_queue', { keyPath: 'clientUuid' });
          syncStore.createIndex('by-tenant', 'tenantId');
          syncStore.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('stock_deductions')) {
          const deductionStore = db.createObjectStore('stock_deductions', { keyPath: 'clientUuid' });
          deductionStore.createIndex('by-tenant', 'tenantId');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveCatalogSnapshot(snapshot: CachedTenantCatalog): Promise<void> {
  const db = await getDb();
  await db.put('catalog_snapshots', snapshot);
}

export async function getCatalogSnapshot(tenantId: string): Promise<CachedTenantCatalog | undefined> {
  const db = await getDb();
  return db.get('catalog_snapshots', tenantId);
}

export async function saveLocalOrder(order: PosOrder): Promise<void> {
  const db = await getDb();
  await db.put('local_orders', order);
}

/**
 * Atomically persists an offline order, its sync queue entry, and its local
 * recipe deductions. The clientUuid key makes repeated calls idempotent.
 */
export async function persistOfflineOrderWithStockDeduction(
  order: PosOrder,
  queueItem: SyncQueueItem,
  deltas: Array<{ ingredientId: string; quantity: number }>
): Promise<Ingredient[]> {
  const db = await getDb();
  const tx = db.transaction(
    ['catalog_snapshots', 'local_orders', 'sync_queue', 'stock_deductions'],
    'readwrite'
  );
  const snapshots = tx.objectStore('catalog_snapshots');
  const deductions = tx.objectStore('stock_deductions');
  const [snapshot, existing] = await Promise.all([
    snapshots.get(order.tenantId),
    deductions.get(order.clientUuid),
  ]);
  const normalized = deltas
    .filter((d) => d.ingredientId && Number.isFinite(d.quantity) && d.quantity > 0)
    .map((d) => ({ ingredientId: d.ingredientId, quantity: Number(d.quantity.toFixed(3)) }));

  let ingredients = snapshot?.ingredients ?? [];
  if (!existing && snapshot) {
    const byId = new Map<string, number>(normalized.map((d) => [d.ingredientId, d.quantity] as const));
    ingredients = ingredients.map((ingredient) => {
      const deduction = byId.get(ingredient.id) ?? 0;
      return deduction > 0
        ? { ...ingredient, currentStock: Math.max(0, Number((ingredient.currentStock - deduction).toFixed(3))) }
        : ingredient;
    });
    await snapshots.put({ ...snapshot, ingredients, cachedAt: new Date().toISOString() });
  }
  await Promise.all([
    tx.objectStore('local_orders').put(order),
    tx.objectStore('sync_queue').put(queueItem),
    ...(!existing ? [deductions.put({
      clientUuid: order.clientUuid,
      tenantId: order.tenantId,
      deltas: normalized,
      createdAt: order.createdAt,
    })] : []),
  ]);
  await tx.done;
  return ingredients;
}

/**
 * Rebuilds local stock from the latest authoritative cloud stock plus only
 * offline deductions whose orders are not yet present in the cloud snapshot.
 * This resolves the "server committed but response was lost" retry case.
 */
export async function reconcileOfflineStock(
  tenantId: string,
  cloudIngredients: Ingredient[],
  serverClientUuids: ReadonlySet<string>
): Promise<Ingredient[]> {
  const db = await getDb();
  const tx = db.transaction(['catalog_snapshots', 'stock_deductions'], 'readwrite');
  const ledger = tx.objectStore('stock_deductions');
  const [snapshot, records] = await Promise.all([
    tx.objectStore('catalog_snapshots').get(tenantId),
    ledger.index('by-tenant').getAll(tenantId),
  ]);
  const remaining = records.filter((record) => !record.confirmedAt && !serverClientUuids.has(record.clientUuid));
  const newlyConfirmed = records.filter((record) => !record.confirmedAt && serverClientUuids.has(record.clientUuid));
  const stock = new Map<string, Ingredient>(cloudIngredients.map((ingredient) => [ingredient.id, { ...ingredient }] as const));
  for (const record of remaining) {
    for (const delta of record.deltas) {
      const ingredient = stock.get(delta.ingredientId);
      if (ingredient) {
        ingredient.currentStock = Math.max(0, Number((ingredient.currentStock - delta.quantity).toFixed(3)));
      }
    }
  }
  // Keep a compact confirmation tombstone so replaying the same clientUuid
  // can never apply its local deduction again after cloud acknowledgement.
  await Promise.all(newlyConfirmed.map((record) => ledger.put({ ...record, deltas: [], confirmedAt: new Date().toISOString() })));
  const ingredients = Array.from(stock.values());
  if (snapshot) {
    await tx.objectStore('catalog_snapshots').put({ ...snapshot, ingredients, cachedAt: new Date().toISOString() });
  }
  await tx.done;
  return ingredients;
}

export async function getLocalOrdersByTenant(tenantId: string): Promise<PosOrder[]> {
  const db = await getDb();
  return db.getAllFromIndex('local_orders', 'by-tenant', tenantId);
}

export async function deleteLocalOrder(clientUuid: string): Promise<void> {
  const db = await getDb();
  await db.delete('local_orders', clientUuid);
}

export async function enqueueSyncItem(item: SyncQueueItem): Promise<void> {
  const db = await getDb();
  await db.put('sync_queue', item);
}

export async function getSyncQueueByTenant(tenantId: string): Promise<SyncQueueItem[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('sync_queue', 'by-tenant', tenantId);
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function updateSyncQueueItem(item: SyncQueueItem): Promise<void> {
  const db = await getDb();
  await db.put('sync_queue', item);
}

export async function clearSyncedQueueItems(tenantId: string): Promise<void> {
  const db = await getDb();
  const items = await db.getAllFromIndex('sync_queue', 'by-tenant', tenantId);
  const tx = db.transaction('sync_queue', 'readwrite');
  for (const it of items) {
    if (it.status === 'SYNCED') {
      await tx.store.delete(it.clientUuid);
    }
  }
  await tx.done;
}
