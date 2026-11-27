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
}

let dbPromise: Promise<IDBPDatabase<BugichugiOfflineSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BugichugiOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BugichugiOfflineSchema>('bugichugi_pos_offline_v1', 1, {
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
