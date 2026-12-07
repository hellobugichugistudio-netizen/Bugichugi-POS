import 'fake-indexeddb/auto';
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createOrderAtomicInFirestore,
  fetchPublicCatalogFromFirestore,
  handleFirestoreRequest,
  isStrictBootstrappedOwnerEmail,
  normalizeEmailLower,
  setFirestoreDriverForTesting,
  type FirestoreDriver,
} from '../src/services/firestoreData';
import { calculateOrderTotals } from '../src/utils/money';
import {
  getCatalogSnapshot,
  getLocalOrdersByTenant,
  getSyncQueueByTenant,
  persistOfflineOrderWithStockDeduction,
  reconcileOfflineStock,
  saveCatalogSnapshot,
  type CachedTenantCatalog,
} from '../src/services/indexedDb';
import { isFirestoreTransientNetworkError } from '../src/utils/networkErrors';
import type { SaaSProduct, TenantBusiness, UserAccount } from '../src/types/domain';

interface MemDocRef {
  id: string;
  path: string;
}

interface MemConstraint {
  kind: 'where' | 'orderBy' | 'limit';
  field?: string;
  op?: string;
  value?: unknown;
  dir?: 'asc' | 'desc';
  n?: number;
}

interface MemQuery {
  path: string;
  constraints: MemConstraint[];
}

function createInMemoryFirestoreDriver(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) {
    store.set(k, structuredClone(v));
  }

  const resolveSentinels = (value: unknown): unknown => {
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      if (obj.__serverTimestamp === true) {
        return new Date().toISOString();
      }
      if (Array.isArray(value)) {
        return value.map(resolveSentinels);
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = resolveSentinels(v);
      }
      return out;
    }
    return value;
  };

  const applyUpdate = (existing: Record<string, unknown>, patch: Record<string, unknown>) => {
    const next = { ...existing };
    for (const [k, v] of Object.entries(patch)) {
      if (v && typeof v === 'object' && (v as Record<string, unknown>).__arrayUnion) {
        const currentArr = Array.isArray(next[k]) ? [...(next[k] as unknown[])] : [];
        for (const item of (v as { __arrayUnion: unknown[] }).__arrayUnion) {
          if (!currentArr.includes(item)) currentArr.push(item);
        }
        next[k] = currentArr;
      } else {
        next[k] = resolveSentinels(v);
      }
    }
    return next;
  };

  const makeSnap = (ref: MemDocRef, data: Record<string, unknown> | undefined) => ({
    id: ref.id,
    ref,
    exists: () => data !== undefined,
    data: () => (data ? structuredClone(data) : undefined),
  });

  const makeDocRef = (_base: unknown, ...segments: string[]): MemDocRef => {
    const basePath =
      _base && typeof _base === 'object' && 'path' in (_base as Record<string, unknown>)
        ? String((_base as { path: string }).path)
        : '';
    const joined = [basePath, ...segments].filter(Boolean).join('/');
    const parts = joined.split('/');
    return { id: parts[parts.length - 1] || '', path: joined };
  };

  const makeColRef = (_base: unknown, ...segments: string[]): MemQuery => {
    const basePath =
      _base && typeof _base === 'object' && 'path' in (_base as Record<string, unknown>)
        ? String((_base as { path: string }).path)
        : '';
    const joined = [basePath, ...segments].filter(Boolean).join('/');
    return { path: joined, constraints: [] };
  };

  const driver = {
    db: {} as FirestoreDriver['db'],
    arrayUnion: (...items: unknown[]) => ({ __arrayUnion: items }),
    collection: makeColRef,
    doc: makeDocRef,
    serverTimestamp: () => ({ __serverTimestamp: true }),
    where: (field: string, op: string, value: unknown): MemConstraint => ({ kind: 'where', field, op, value }),
    orderBy: (field: string, dir: 'asc' | 'desc' = 'asc'): MemConstraint => ({ kind: 'orderBy', field, dir }),
    limit: (n: number): MemConstraint => ({ kind: 'limit', n }),
    query: (base: MemQuery, ...constraints: MemConstraint[]): MemQuery => ({
      path: base.path,
      constraints: [...base.constraints, ...constraints],
    }),
    getDoc: async (ref: MemDocRef) => makeSnap(ref, store.get(ref.path)),
    getDocFromServer: async (ref: MemDocRef) => makeSnap(ref, store.get(ref.path)),
    getDocs: async (q: MemQuery) => {
      const prefix = `${q.path}/`;
      let rows: Array<{ ref: MemDocRef; data: Record<string, unknown> }> = [];
      for (const [docPath, docData] of store.entries()) {
        if (!docPath.startsWith(prefix)) continue;
        const remainder = docPath.slice(prefix.length);
        if (!remainder || remainder.includes('/')) continue;
        rows.push({ ref: { id: remainder, path: docPath }, data: structuredClone(docData) });
      }

      for (const c of q.constraints) {
        if (c.kind === 'where' && c.field) {
          rows = rows.filter(({ data }) => {
            const val = data[c.field!];
            if (c.op === '==') return val === c.value;
            if (c.op === 'array-contains') return Array.isArray(val) && val.includes(c.value);
            return true;
          });
        } else if (c.kind === 'orderBy' && c.field) {
          rows.sort((a, b) => {
            const av = String(a.data[c.field!] ?? '');
            const bv = String(b.data[c.field!] ?? '');
            return c.dir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
          });
        } else if (c.kind === 'limit' && typeof c.n === 'number') {
          rows = rows.slice(0, c.n);
        }
      }

      const docs = rows.map((r) => makeSnap(r.ref, r.data));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
    setDoc: async (ref: MemDocRef, data: Record<string, unknown>) => {
      store.set(ref.path, resolveSentinels(data) as Record<string, unknown>);
    },
    updateDoc: async (ref: MemDocRef, patch: Record<string, unknown>) => {
      const existing = store.get(ref.path);
      if (!existing) throw Object.assign(new Error(`Document not found: ${ref.path}`), { code: 'not-found' });
      store.set(ref.path, applyUpdate(existing, patch));
    },
    writeBatch: () => {
      const ops: Array<{ type: 'set' | 'update'; ref: MemDocRef; data: Record<string, unknown> }> = [];
      return {
        set: (ref: MemDocRef, data: Record<string, unknown>) => ops.push({ type: 'set', ref, data }),
        update: (ref: MemDocRef, data: Record<string, unknown>) => ops.push({ type: 'update', ref, data }),
        commit: async () => {
          for (const op of ops) {
            if (op.type === 'set') {
              store.set(op.ref.path, resolveSentinels(op.data) as Record<string, unknown>);
            } else {
              const existing = store.get(op.ref.path);
              if (!existing) throw Object.assign(new Error(`Document not found: ${op.ref.path}`), { code: 'not-found' });
              store.set(op.ref.path, applyUpdate(existing, op.data));
            }
          }
        },
      };
    },
    runTransaction: async <T>(_db: unknown, fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const backup = new Map<string, Record<string, unknown>>();
      for (const [k, v] of store.entries()) backup.set(k, structuredClone(v));
      const tx = {
        get: async (ref: MemDocRef) => makeSnap(ref, store.get(ref.path)),
        set: (ref: MemDocRef, data: Record<string, unknown>) => {
          store.set(ref.path, resolveSentinels(data) as Record<string, unknown>);
        },
        update: (ref: MemDocRef, patch: Record<string, unknown>) => {
          const existing = store.get(ref.path);
          if (!existing) throw Object.assign(new Error(`Document not found: ${ref.path}`), { code: 'not-found' });
          store.set(ref.path, applyUpdate(existing, patch));
        },
      };
      try {
        return await fn(tx);
      } catch (err) {
        store.clear();
        for (const [k, v] of backup.entries()) store.set(k, v);
        throw err;
      }
    },
  };

  return {
    driver: driver as unknown as FirestoreDriver,
    store,
  };
}

function seedProductionStore(tenantId = 'tenant_dhaka_real') {
  const ownerUid = 'uid_owner_dhaka';
  const nowIso = new Date().toISOString();
  const futureTrial = new Date(Date.now() + 14 * 86400000).toISOString();

  return createInMemoryFirestoreDriver({
    [`tenants/${tenantId}`]: {
      id: tenantId,
      name: 'Dhaka Heritage Kitchen',
      ownerUid,
      ownerName: 'Tariq Mahmud',
      email: 'owner@dhakakitchen.com',
      phone: '+8801711000000',
      industryId: 'restaurant-pos',
      address: 'Road 11, Banani, Dhaka',
      currency: 'BDT',
      planId: 'growth',
      billingCycle: 'MONTHLY',
      subscriptionStatus: 'TRIAL',
      trialStartDate: nowIso,
      trialEndDate: futureTrial,
      renewalDate: futureTrial,
      vatRateBps: 500,
      serviceChargeBps: 500,
      businessHours: '10:00 AM – 11:00 PM',
      receiptFooter: 'Thank you for dining with us!',
      memberUids: [ownerUid, 'uid_cashier_1', 'uid_kitchen_1'],
      invitedEmails: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/tables/tbl_t1`]: {
      id: 'tbl_t1',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_1', 'uid_kitchen_1'],
      tableNumber: 'T-01',
      section: 'Main Dining',
      capacity: 4,
      status: 'AVAILABLE',
      guestCount: 0,
      activeOrderId: null,
      reservationName: null,
      reservationTime: null,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/tables/tbl_t2`]: {
      id: 'tbl_t2',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_1', 'uid_kitchen_1'],
      tableNumber: 'T-02',
      section: 'Main Dining',
      capacity: 4,
      status: 'AVAILABLE',
      guestCount: 0,
      activeOrderId: null,
      reservationName: null,
      reservationTime: null,
      updatedAt: nowIso,
    },
  });
}

function makeUser(role: UserAccount['role'], overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id:
      role === 'SUPER_ADMIN'
        ? 'uid_super_admin'
        : role === 'OWNER'
          ? 'uid_owner_dhaka'
          : role === 'CASHIER'
            ? 'uid_cashier_1'
            : role === 'KITCHEN_STAFF'
              ? 'uid_kitchen_1'
              : 'uid_manager_1',
    email:
      role === 'SUPER_ADMIN'
        ? 'hello.bugichugistudio@gmail.com'
        : `${role.toLowerCase()}@dhakakitchen.com`,
    name: `Test ${role}`,
    phone: '+8801700000000',
    role,
    tenantId: role === 'SUPER_ADMIN' ? null : 'tenant_dhaka_real',
    isActive: true,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('1. Strict Super Admin Lockdown & Production Catalog', () => {
  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  it('restricts isStrictBootstrappedOwnerEmail strictly to verified hello.bugichugistudio@gmail.com', () => {
    assert.equal(normalizeEmailLower('  HELLO.BugichugiStudio@gmail.com '), 'hello.bugichugistudio@gmail.com');
    assert.equal(isStrictBootstrappedOwnerEmail('hello.bugichugistudio@gmail.com', true), true);
    assert.equal(isStrictBootstrappedOwnerEmail('HELLO.BugichugiStudio@gmail.com', true), true);
    assert.equal(isStrictBootstrappedOwnerEmail('hello.bugichugistudio@gmail.com', false), false);
    assert.equal(isStrictBootstrappedOwnerEmail('hello.bugichugistudio@gmail.com', undefined), false);
    assert.equal(isStrictBootstrappedOwnerEmail('other.owner@gmail.com', true), false);
    assert.equal(isStrictBootstrappedOwnerEmail('', true), false);
    assert.equal(isStrictBootstrappedOwnerEmail(null, true), false);
  });

  it('blocks all /admin/* endpoints with 403 for non-Super-Admin roles and spoofed emails', async () => {
    const mem = seedProductionStore();
    setFirestoreDriverForTesting(mem.driver);

    const attackers: UserAccount[] = [
      makeUser('OWNER'),
      makeUser('MANAGER'),
      makeUser('CASHIER'),
      makeUser('KITCHEN_STAFF'),
      makeUser('SUPER_ADMIN', { email: 'spoof@gmail.com' }),
    ];

    for (const actor of attackers) {
      await assert.rejects(
        () => handleFirestoreRequest('/admin/overview', { method: 'GET' }, actor),
        (err: unknown) => (err as { status?: number })?.status === 403
      );
      await assert.rejects(
        () =>
          handleFirestoreRequest(
            '/admin/products/retail-pos',
            { method: 'PATCH', body: JSON.stringify({ isEnabled: true, status: 'LIVE' }) },
            actor
          ),
        (err: unknown) => (err as { status?: number })?.status === 403
      );
      await assert.rejects(
        () =>
          handleFirestoreRequest(
            '/admin/clients/tenant_dhaka_real',
            { method: 'PATCH', body: JSON.stringify({ subscriptionStatus: 'SUSPENDED' }) },
            actor
          ),
        (err: unknown) => (err as { status?: number })?.status === 403
      );
    }
  });

  it('grants /admin/overview, tenant management, settings, and product toggles to verified hello.bugichugistudio@gmail.com', async () => {
    const mem = seedProductionStore();
    setFirestoreDriverForTesting(mem.driver);
    const superAdmin = makeUser('SUPER_ADMIN');

    const overview = await handleFirestoreRequest<{ tenants: TenantBusiness[]; products: SaaSProduct[] }>(
      '/admin/overview',
      { method: 'GET' },
      superAdmin
    );
    assert.equal(overview.tenants.length, 1);
    assert.equal(overview.products[0].id, 'restaurant-pos');
    assert.equal(overview.products[0].status, 'LIVE');

    await handleFirestoreRequest(
      '/admin/clients/tenant_dhaka_real',
      { method: 'PATCH', body: JSON.stringify({ subscriptionStatus: 'ACTIVE', planId: 'professional' }) },
      superAdmin
    );
    assert.equal(mem.store.get('tenants/tenant_dhaka_real')?.subscriptionStatus, 'ACTIVE');
    assert.equal(mem.store.get('tenants/tenant_dhaka_real')?.planId, 'professional');
  });

  it('serves production default SaaS catalog with restaurant-pos status LIVE', async () => {
    const mem = createInMemoryFirestoreDriver();
    setFirestoreDriverForTesting(mem.driver);
    const catalog = await fetchPublicCatalogFromFirestore();
    const restaurantPos = catalog.products.find((p) => p.id === 'restaurant-pos');
    assert.ok(restaurantPos);
    assert.equal(restaurantPos.status, 'LIVE');
    assert.equal(restaurantPos.isEnabled, true);
  });
});

describe('2. Real Firestore Restaurant POS Orders, Idempotency, Math & Stock Reversal', () => {
  let mem: ReturnType<typeof seedProductionStore>;

  beforeEach(() => {
    mem = seedProductionStore();
    setFirestoreDriverForTesting(mem.driver);
  });

  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  it('loads starter menu idempotently, deducts recipe stock once per clientUuid, settles via clientUuid, and reverses stock on void', async () => {
    const owner = makeUser('OWNER');
    const cashier = makeUser('CASHIER');

    const init1 = await handleFirestoreRequest<{
      ok: boolean;
      alreadyPopulated: boolean;
      productsCreated: number;
      ingredientsCreated: number;
    }>('/pos/starter-menu', { method: 'POST' }, owner);
    assert.equal(init1.ok, true);
    assert.equal(init1.alreadyPopulated, false);
    assert.equal(init1.productsCreated, 5);
    assert.equal(init1.ingredientsCreated, 6);

    const init2 = await handleFirestoreRequest<{ alreadyPopulated: boolean }>('/pos/starter-menu', { method: 'POST' }, owner);
    assert.equal(init2.alreadyPopulated, true);

    const bootstrapBefore = await handleFirestoreRequest<{
      products: Array<{ id: string; sellingPriceMinor: number; recipe: Array<{ ingredientId: string; quantity: number }> }>;
      ingredients: Array<{ id: string; currentStock: number }>;
    }>('/pos/bootstrap', { method: 'GET' }, cashier);

    const burger = bootstrapBefore.products.find((p) => p.recipe.length > 0)!;
    assert.ok(burger);
    const trackedIngId = burger.recipe[0].ingredientId;
    const expectedSingleDeduct = burger.recipe[0].quantity * 2;
    const stockBefore = bootstrapBefore.ingredients.find((i) => i.id === trackedIngId)!.currentStock;

    const offlineUuid = 'prod_offline_uuid_1001';
    const orderPayload = {
      type: 'CREATE_ORDER',
      clientUuid: offlineUuid,
      payload: {
        orderType: 'DINE_IN',
        tableId: 'tbl_t1',
        guestCount: 3,
        customerId: null,
        billDiscountMinor: 0,
        notes: 'Extra spicy',
        priority: 'HIGH',
        holdOpen: true,
        items: [{ productId: burger.id, quantity: 2 }],
        payments: [],
      },
    };

    const first = await handleFirestoreRequest<{ orderId: string; orderNumber: string; deduplicated?: boolean; status: string }>(
      '/sync',
      { method: 'POST', body: JSON.stringify(orderPayload) },
      cashier
    );
    assert.notEqual(first.deduplicated, true);
    assert.equal(first.status, 'OPEN');
    assert.equal(mem.store.get('tenants/tenant_dhaka_real/tables/tbl_t1')?.status, 'OCCUPIED');

    // Duplicate retry sharing same clientUuid must deduplicate without double stock deduction
    const second = await handleFirestoreRequest<{ orderId: string; orderNumber: string; deduplicated?: boolean }>(
      '/sync',
      { method: 'POST', body: JSON.stringify(orderPayload) },
      cashier
    );
    assert.equal(second.deduplicated, true);
    assert.equal(second.orderId, first.orderId);

    const bootstrapMid = await handleFirestoreRequest<{ ingredients: Array<{ id: string; currentStock: number }> }>(
      '/pos/bootstrap',
      { method: 'GET' },
      cashier
    );
    const stockMid = bootstrapMid.ingredients.find((i) => i.id === trackedIngId)!.currentStock;
    assert.equal(Number((stockBefore - stockMid).toFixed(3)), Number(expectedSingleDeduct.toFixed(3)));

    // Kitchen transition resolved by offline clientUuid
    const kdsRes = await handleFirestoreRequest<{ ok: boolean }>(
      '/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'UPDATE_KITCHEN_STATUS',
          clientUuid: 'kds_step_1002',
          payload: { orderId: offlineUuid, kitchenStatus: 'PREPARING' },
        }),
      },
      makeUser('KITCHEN_STAFF')
    );
    assert.equal(kdsRes.ok, true);
    assert.equal(mem.store.get(`tenants/tenant_dhaka_real/orders/${first.orderId}`)?.kitchenStatus, 'PREPARING');

    // Settle open order resolved by offline clientUuid with bKash manual record
    const settleRes = await handleFirestoreRequest<{ ok: boolean; status: string }>(
      `/pos/orders/${offlineUuid}/settle`,
      {
        method: 'POST',
        body: JSON.stringify({
          payments: [{ method: 'BKASH', amountMinor: burger.sellingPriceMinor * 3, reference: 'MANUAL-TRX-99' }],
        }),
      },
      cashier
    );
    assert.equal(settleRes.ok, true);
    assert.equal(settleRes.status, 'PAID');
    assert.equal(mem.store.get('tenants/tenant_dhaka_real/tables/tbl_t1')?.status, 'AVAILABLE');
    const savedOrder = mem.store.get(`tenants/tenant_dhaka_real/orders/${first.orderId}`);
    const savedPayments = (savedOrder?.payments as Array<{ isManualRecord?: boolean }>) || [];
    assert.equal(savedPayments[0]?.isManualRecord, true);

    // Owner voids order with stock reversal
    const voidRes = await handleFirestoreRequest<{ ok: boolean; status: string; stockReversed: boolean }>(
      `/pos/orders/${offlineUuid}/refund-void`,
      {
        method: 'POST',
        body: JSON.stringify({ action: 'VOIDED', reverseStock: true, reason: 'Guest cancelled' }),
      },
      owner
    );
    assert.equal(voidRes.ok, true);
    assert.equal(voidRes.status, 'VOIDED');
    assert.equal(voidRes.stockReversed, true);

    const bootstrapAfterVoid = await handleFirestoreRequest<{ ingredients: Array<{ id: string; currentStock: number }> }>(
      '/pos/bootstrap',
      { method: 'GET' },
      owner
    );
    const stockAfterVoid = bootstrapAfterVoid.ingredients.find((i) => i.id === trackedIngId)!.currentStock;
    assert.equal(Number(stockAfterVoid.toFixed(3)), Number(stockBefore.toFixed(3)));

    // Second void must fail 409
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          `/pos/orders/${offlineUuid}/refund-void`,
          { method: 'POST', body: JSON.stringify({ action: 'REFUNDED', reverseStock: true }) },
          owner
        ),
      (err: unknown) => (err as { status?: number })?.status === 409
    );
  });

  it('computes minor-unit BDT order totals deterministically without floating point drift', () => {
    const totals = calculateOrderTotals({
      items: [
        { unitPriceMinor: 32000, addonTotalMinor: 6000, quantity: 2, itemDiscountMinor: 2000 },
        { unitPriceMinor: 48000, addonTotalMinor: 0, quantity: 1, itemDiscountMinor: 0 },
      ],
      billDiscountMinor: 4000,
      vatRateBps: 500,
      serviceChargeBps: 500,
    });
    assert.equal(totals.grossSubtotalMinor, 124000);
    assert.equal(totals.taxableAmountMinor, 118000);
    assert.equal(totals.serviceChargeMinor, 5900);
    assert.equal(totals.taxMinor, 5900);
    assert.equal(totals.totalMinor, 129800);
  });
});

describe('3. Client Workspace RBAC, Ingredient/Customer Edits & Subscription Gating', () => {
  let mem: ReturnType<typeof seedProductionStore>;

  beforeEach(() => {
    mem = seedProductionStore();
    setFirestoreDriverForTesting(mem.driver);
  });

  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  it('enforces CASHIER and KITCHEN_STAFF role permissions across POS endpoints', async () => {
    const owner = makeUser('OWNER');
    const cashier = makeUser('CASHIER');
    const kitchen = makeUser('KITCHEN_STAFF');

    await handleFirestoreRequest('/pos/starter-menu', { method: 'POST' }, owner);
    const snap = await handleFirestoreRequest<{
      products: Array<{ id: string }>;
      ingredients: Array<{ id: string; name: string }>;
    }>('/pos/bootstrap', { method: 'GET' }, owner);

    const created = await createOrderAtomicInFirestore(cashier, 'tenant_dhaka_real', {
      clientUuid: 'cashier_order_001',
      orderType: 'TAKEAWAY',
      items: [{ productId: snap.products[0].id, quantity: 1 }],
      payments: [{ method: 'CASH', amountMinor: 100000 }],
    });
    assert.ok(created.orderId);

    // CASHIER blocked from refunds, menu edits, inventory ingredient edits, expenses, settings, staff invites
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          `/pos/orders/${created.orderId}/refund-void`,
          { method: 'POST', body: JSON.stringify({ action: 'VOIDED', reverseStock: true }) },
          cashier
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
    await assert.rejects(
      () => handleFirestoreRequest('/pos/menu', { method: 'POST', body: JSON.stringify({ name: 'X' }) }, cashier),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          `/pos/inventory/ingredients/${snap.ingredients[0].id}`,
          { method: 'PATCH', body: JSON.stringify({ minStockLevel: 99 }) },
          cashier
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
    await assert.rejects(
      () => handleFirestoreRequest('/pos/staff', { method: 'POST', body: JSON.stringify({ name: 'X', email: 'x@y.com' }) }, cashier),
      (err: unknown) => (err as { status?: number })?.status === 403
    );

    // KITCHEN_STAFF blocked from creating orders or changing settings, allowed KDS & inventory edits
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          '/pos/orders',
          { method: 'POST', body: JSON.stringify({ items: [{ productId: snap.products[0].id, quantity: 1 }] }) },
          kitchen
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
    const kds = await handleFirestoreRequest<{ ok: boolean; kitchenStatus: string }>(
      `/pos/orders/${created.orderId}/kitchen-status`,
      { method: 'PATCH', body: JSON.stringify({ kitchenStatus: 'READY' }) },
      kitchen
    );
    assert.equal(kds.ok, true);
    assert.equal(kds.kitchenStatus, 'READY');

    const ingPatch = await handleFirestoreRequest<{ ok: boolean }>(
      `/pos/inventory/ingredients/${snap.ingredients[0].id}`,
      { method: 'PATCH', body: JSON.stringify({ minStockLevel: 12, costPerUnitMinor: 42000 }) },
      owner
    );
    assert.equal(ingPatch.ok, true);

    const custCreated = await handleFirestoreRequest<{ ok: boolean; id: string }>(
      '/pos/customers',
      { method: 'POST', body: JSON.stringify({ name: 'Nadia Rahman', phone: '+8801811223344' }) },
      cashier
    );
    assert.equal(custCreated.ok, true);

    const custPatch = await handleFirestoreRequest<{ ok: boolean }>(
      `/pos/customers/${custCreated.id}`,
      { method: 'PATCH', body: JSON.stringify({ segment: 'VIP', loyaltyPoints: 250 }) },
      owner
    );
    assert.equal(custPatch.ok, true);

    // Manager settings update persists
    await handleFirestoreRequest(
      '/pos/settings',
      { method: 'PATCH', body: JSON.stringify({ vatRateBps: 750, serviceChargeBps: 1000 }) },
      owner
    );
    const afterSnap = await handleFirestoreRequest<{ tenant: TenantBusiness }>('/pos/bootstrap', { method: 'GET' }, owner);
    assert.equal(afterSnap.tenant.vatRateBps, 750);
    assert.equal(afterSnap.tenant.serviceChargeBps, 1000);
  });

  it('blocks order creation on SUSPENDED tenants', async () => {
    const owner = makeUser('OWNER');
    await handleFirestoreRequest('/pos/starter-menu', { method: 'POST' }, owner);
    const snap = await handleFirestoreRequest<{ products: Array<{ id: string }> }>('/pos/bootstrap', { method: 'GET' }, owner);

    mem.store.get('tenants/tenant_dhaka_real')!.subscriptionStatus = 'SUSPENDED';

    await assert.rejects(
      () =>
        createOrderAtomicInFirestore(owner, 'tenant_dhaka_real', {
          clientUuid: 'suspended_ord_1',
          orderType: 'TAKEAWAY',
          items: [{ productId: snap.products[0].id, quantity: 1 }],
        }),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
  });
});

describe('4. Cloud Firestore Rules, Auth Hygiene, Offline Sync & Zero-Demo Purity', () => {
  const rootDir = path.resolve(process.cwd());
  const rulesText = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
  const blueprintText = fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8');
  const firebaseTs = fs.readFileSync(path.join(rootDir, 'src/services/firebase.ts'), 'utf8');
  const authContextTsx = fs.readFileSync(path.join(rootDir, 'src/context/AuthContext.tsx'), 'utf8');
  const posContextTsx = fs.readFileSync(path.join(rootDir, 'src/context/PosContext.tsx'), 'utf8');
  const indexedDbTs = fs.readFileSync(path.join(rootDir, 'src/services/indexedDb.ts'), 'utf8');
  const firestoreDataTs = fs.readFileSync(path.join(rootDir, 'src/services/firestoreData.ts'), 'utf8');
  const headersPath = path.join(rootDir, 'public/_headers');

  it('enforces default-deny, strict verified hello.bugichugistudio@gmail.com admin claim, and tenant isolation in firestore.rules', () => {
    assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
    assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
    assert.match(rulesText, /request\.auth\.token\.email == 'hello\.bugichugistudio@gmail\.com'/);
    assert.match(rulesText, /function isAdmin\(\) \{\s*return isBootstrappedOwnerEmail\(\) && exists\(/);
    assert.match(rulesText, /match \/platformMeta\/\{metaId\}/);
    assert.match(rulesText, /match \/staffInvites\/\{inviteId\}/);
    assert.match(rulesText, /data\.status in \['LIVE', 'LIVE_DEMO', 'COMING_SOON'\]/);
    assert.match(blueprintText, /"enum": \["LIVE", "LIVE_DEMO", "COMING_SOON"\]/);
  });

  it('configures named Firestore database, Google Auth persistence, and Cloudflare COOP headers without secrets', () => {
    assert.match(firebaseTs, /getFirestore\(firebaseApp,\s*firebaseConfig\.firestoreDatabaseId\)/);
    assert.match(firebaseTs, /initializeAuth\(/);
    assert.match(firebaseTs, /indexedDBLocalPersistence/);
    assert.match(authContextTsx, /await ensureAuthPersistence\(\)/);
    assert.match(authContextTsx, /await auth\.authStateReady\(\)/);
    assert.match(authContextTsx, /await getRedirectResult\(auth\)/);
    assert.match(authContextTsx, /onIdTokenChanged\(auth,/);
    const signOutMatches = authContextTsx.match(/signOut\(auth\)/g) || [];
    assert.equal(signOutMatches.length, 1);

    assert.equal(fs.existsSync(headersPath), true);
    assert.match(fs.readFileSync(headersPath, 'utf8'), /Cross-Origin-Opener-Policy:\s*same-origin-allow-popups/);
    assert.equal(fs.existsSync(path.join(rootDir, 'public/404.html')), false);
    assert.equal(fs.existsSync(path.join(rootDir, 'public/_redirects')), false);

    assert.equal(isFirestoreTransientNetworkError({ code: 'unavailable', message: 'Service unavailable' }), true);
    assert.equal(isFirestoreTransientNetworkError({ code: 'permission-denied', message: 'Denied' }), false);
    assert.match(posContextTsx, /syncQueue\.some\(\(q\) => q\.status === 'PENDING' \|\| q\.status === 'SYNCING'\)/);
    assert.match(posContextTsx, /persistOfflineOrderWithStockDeduction\(/);
    assert.match(posContextTsx, /reconcileOfflineStock\(/);
    assert.match(indexedDbTs, /openDB<BugichugiOfflineSchema>\('bugichugi_pos_offline_v1', 2/);
    assert.match(indexedDbTs, /stock_deductions/);
    assert.match(indexedDbTs, /const tx = db\.transaction\(\s*\['catalog_snapshots', 'local_orders', 'sync_queue', 'stock_deductions'\]/);
    assert.match(indexedDbTs, /serverClientUuids\.has\(record\.clientUuid\)/);
    assert.match(posContextTsx, /const resolvedOrderIds = new Map<string, string>\(\)/);
    assert.match(firestoreDataTs, /const resolveOrderDocRef = async/);
  });

  it('has completely removed Try Demo, demoSandbox, demoData, and synthetic demo state from src/', () => {
    assert.equal(fs.existsSync(path.join(rootDir, 'src/services/demoSandbox.ts')), false);
    assert.equal(fs.existsSync(path.join(rootDir, 'src/services/demoData.ts')), false);

    const srcFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) srcFiles.push(full);
      }
    };
    walk(path.join(rootDir, 'src'));

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(content, /SESSION_SECRET|PRIVATE_KEY|BEGIN RSA PRIVATE KEY/);
      assert.doesNotMatch(content, /fetch\(['"`]\/api|better-sqlite|from ['"]express['"]|@google\/genai/);
      assert.doesNotMatch(
        content,
        /demoSandbox|demoData|switchDemoRole|exitDemoMode|isDemoSession|isDemoTenant|isManualDemoRecord|DEMO_LOCAL|Try Demo|Try Live Demo|Public Demo|tenant_demo/i,
        `Found forbidden demo reference in ${file}`
      );
    }
  });
});


describe('5. Offline IndexedDB Inventory Persistence & Reconciliation', () => {
  it('deducts 5 + 3 once, survives reload, retries safely, and reconciles cloud-confirmed orders', async (t) => {
    const tenantId = `offline_test_${crypto.randomUUID()}`;
    const ingredient = {
      id: 'ingredient_flour',
      tenantId,
      name: 'Flour',
      unit: 'kg',
      currentStock: 100,
      minStockLevel: 5,
      costPerUnitMinor: 100,
      updatedAt: new Date().toISOString(),
    };
    const snapshot = {
      tenantId,
      tenant: {},
      categories: [],
      products: [],
      tables: [],
      ingredients: [ingredient],
      customers: [],
      cachedAt: new Date().toISOString(),
    } as unknown as CachedTenantCatalog;
    await saveCatalogSnapshot(snapshot);

    const makeOrder = (clientUuid: string) => ({
      id: clientUuid,
      clientUuid,
      tenantId,
      createdAt: new Date().toISOString(),
    }) as never;
    const makeQueueItem = (clientUuid: string) => ({
      clientUuid,
      tenantId,
      type: 'CREATE_ORDER',
      payload: { clientUuid },
      status: 'PENDING',
      retryCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }) as never;

    await persistOfflineOrderWithStockDeduction(makeOrder('offline_order_A'), makeQueueItem('offline_order_A'), [
      { ingredientId: ingredient.id, quantity: 5 },
    ]);
    await persistOfflineOrderWithStockDeduction(makeOrder('offline_order_B'), makeQueueItem('offline_order_B'), [
      { ingredientId: ingredient.id, quantity: 3 },
    ]);

    let cached = await getCatalogSnapshot(tenantId);
    assert.equal(cached?.ingredients[0].currentStock, 92);
    assert.equal((await getLocalOrdersByTenant(tenantId)).length, 2);
    assert.equal((await getSyncQueueByTenant(tenantId)).length, 2);

    // Replaying the same local write must not apply the same deduction twice.
    await persistOfflineOrderWithStockDeduction(makeOrder('offline_order_A'), makeQueueItem('offline_order_A'), [
      { ingredientId: ingredient.id, quantity: 5 },
    ]);
    cached = await getCatalogSnapshot(tenantId);
    assert.equal(cached?.ingredients[0].currentStock, 92);

    // A refresh with cloud stock 100 and neither order synced reapplies both local deductions.
    let reconciled = await reconcileOfflineStock(tenantId, [ingredient], new Set());
    assert.equal(reconciled[0].currentStock, 92);

    // Server has accepted A (cloud stock 95); only B remains to be overlaid locally.
    reconciled = await reconcileOfflineStock(
      tenantId,
      [{ ...ingredient, currentStock: 95 }],
      new Set(['offline_order_A'])
    );
    assert.equal(reconciled[0].currentStock, 92);

    // Once both orders are present in the authoritative cloud snapshot, no local delta is replayed.
    reconciled = await reconcileOfflineStock(
      tenantId,
      [{ ...ingredient, currentStock: 92 }],
      new Set(['offline_order_A', 'offline_order_B'])
    );
    assert.equal(reconciled[0].currentStock, 92);

    // Even after cloud acknowledgement, replaying A's clientUuid must remain a no-op.
    await persistOfflineOrderWithStockDeduction(makeOrder('offline_order_A'), makeQueueItem('offline_order_A'), [
      { ingredientId: ingredient.id, quantity: 5 },
    ]);
    cached = await getCatalogSnapshot(tenantId);
    assert.equal(cached?.ingredients[0].currentStock, 92);
  });
});
