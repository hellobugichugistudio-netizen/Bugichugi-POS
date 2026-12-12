import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrderAtomicInFirestore,
  handleFirestoreRequest,
  setFirestoreDriverForTesting,
  type FirestoreDriver,
} from '../src/services/firestoreData';
import { calculateFinancialReport } from '../src/services/financialReports';
import { evaluateProductRecipeCost } from '../src/services/recipeCosting';
import type {
  ExpenseRecord,
  Ingredient,
  MenuCategory,
  MenuProduct,
  PosOrder,
  UserAccount,
} from '../src/types/domain';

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

  let seqTs = Date.parse('2026-06-01T09:00:00.000Z');
  const nextIso = () => {
    seqTs += 1000;
    return new Date(seqTs).toISOString();
  };

  const resolveSentinels = (value: unknown): unknown => {
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      if (obj.__serverTimestamp === true) {
        return nextIso();
      }
      if (Array.isArray(value)) {
        return value.map(resolveSentinels);
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        assert.notEqual(v, undefined, `Firestore received undefined field "${k}"`);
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

function seedKitchenTenant(tenantId = 'tenant_fin_test') {
  const ownerUid = 'uid_owner_fin';
  const cashierUid = 'uid_cashier_fin';
  const nowIso = '2026-06-01T08:00:00.000Z';
  const futureTrial = '2026-07-01T08:00:00.000Z';

  return createInMemoryFirestoreDriver({
    [`tenants/${tenantId}`]: {
      id: tenantId,
      name: 'FinTest Bistro',
      ownerUid,
      ownerName: 'Amina Chowdhury',
      email: 'owner@fintest.com',
      phone: '+8801711111111',
      industryId: 'restaurant-pos',
      address: 'Gulshan, Dhaka',
      currency: 'BDT',
      planId: 'growth',
      billingCycle: 'MONTHLY',
      subscriptionStatus: 'ACTIVE',
      trialStartDate: nowIso,
      trialEndDate: futureTrial,
      renewalDate: futureTrial,
      vatRateBps: 500,
      serviceChargeBps: 500,
      businessHours: '10:00 AM - 11:00 PM',
      receiptFooter: 'Thanks',
      memberUids: [ownerUid, cashierUid],
      invitedEmails: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/categories/cat_mains`]: {
      id: 'cat_mains',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      name: 'Mains',
      sortOrder: 1,
    },
    [`tenants/${tenantId}/ingredients/ing_beef`]: {
      id: 'ing_beef',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      name: 'Beef Patty',
      unit: 'kg',
      currentStock: 10,
      minStockLevel: 2,
      costPerUnitMinor: 60000, // ৳600/kg
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/ingredients/ing_bun`]: {
      id: 'ing_bun',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      name: 'Brioche Bun',
      unit: 'pcs',
      currentStock: 50,
      minStockLevel: 10,
      costPerUnitMinor: 3000, // ৳30/pcs
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/ingredients/ing_milk`]: {
      id: 'ing_milk',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      name: 'Whole Milk',
      unit: 'l',
      currentStock: 8,
      minStockLevel: 2,
      costPerUnitMinor: 10000, // ৳100/l
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/products/prod_smash`]: {
      id: 'prod_smash',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      categoryId: 'cat_mains',
      name: 'Double Smash Burger',
      sellingPriceMinor: 40000,
      costPriceMinor: 15000,
      vatApplicable: true,
      isAvailable: true,
      variations: [],
      addons: [],
      recipe: [
        { ingredientId: 'ing_beef', ingredientName: 'Beef Patty', unit: 'g', quantity: 200 }, // 0.2kg * 60000 = 12000
        { ingredientId: 'ing_bun', ingredientName: 'Brioche Bun', unit: 'pcs', quantity: 1 }, // 3000 -> total 15000/unit
      ],
    },
    // Foreign tenant records to test strict tenant ownership boundary
    [`tenants/tenant_other/products/prod_foreign`]: {
      id: 'prod_foreign',
      tenantId: 'tenant_other',
      ownerUid: 'uid_other',
      name: 'Foreign Burger',
      sellingPriceMinor: 50000,
      costPriceMinor: 10000,
      vatApplicable: true,
      isAvailable: true,
      variations: [],
      addons: [],
      recipe: [],
    },
    [`tenants/${tenantId}/products/prod_poison_ing`]: {
      id: 'prod_poison_ing',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, cashierUid],
      categoryId: 'cat_mains',
      name: 'Cross-Tenant Ingredient Product',
      sellingPriceMinor: 20000,
      costPriceMinor: 0,
      vatApplicable: true,
      isAvailable: true,
      variations: [],
      addons: [],
      recipe: [{ ingredientId: 'ing_foreign_doc', unit: 'g', quantity: 100 }],
    },
    [`tenants/${tenantId}/ingredients/ing_foreign_doc`]: {
      id: 'ing_foreign_doc',
      tenantId: 'tenant_other', // mismatched tenantId inside doc payload
      ownerUid: 'uid_other',
      name: 'Leaked Foreign Beef',
      unit: 'kg',
      currentStock: 5,
      minStockLevel: 1,
      costPerUnitMinor: 50000,
      updatedAt: nowIso,
    },
  });
}

function makeUser(role: UserAccount['role'], tenantId = 'tenant_fin_test'): UserAccount {
  return {
    id: role === 'OWNER' ? 'uid_owner_fin' : role === 'CASHIER' ? 'uid_cashier_fin' : 'uid_kitchen_fin',
    email: `${role.toLowerCase()}@fintest.com`,
    name: `User ${role}`,
    phone: '+8801711111111',
    role,
    tenantId,
    isActive: true,
    createdAt: '2026-06-01T08:00:00.000Z',
  };
}

describe('Payment Settlement Integrity — Phase 01', () => {
  let mem: ReturnType<typeof seedKitchenTenant>;

  beforeEach(() => {
    mem = seedKitchenTenant();
    setFirestoreDriverForTesting(mem.driver);
  });

  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  async function createUnpaidOrder() {
    const cashier = makeUser('CASHIER');
    const created = await createOrderAtomicInFirestore(cashier, 'tenant_fin_test', {
      clientUuid: `pay_test_${crypto.randomUUID()}`,
      orderType: 'TAKEAWAY',
      items: [{ productId: 'prod_smash', quantity: 1 }],
      payments: [],
    });
    return { cashier, order: mem.store.get(`tenants/tenant_fin_test/orders/${created.orderId}`) as Record<string, unknown> };
  }

  it('always creates unpaid orders even when a client submits forged initial payments', async () => {
    const cashier = makeUser('CASHIER');
    const created = await createOrderAtomicInFirestore(cashier, 'tenant_fin_test', {
      clientUuid: `forged_payment_${crypto.randomUUID()}`,
      orderType: 'TAKEAWAY',
      items: [{ productId: 'prod_smash', quantity: 1 }],
      payments: [{ method: 'CASH', amountMinor: 999999, reference: 'CLIENT-FORGED' }],
    });
    const order = mem.store.get(`tenants/tenant_fin_test/orders/${created.orderId}`) as Record<string, unknown>;
    assert.equal(order.paidMinor, 0);
    assert.equal(order.changeMinor, 0);
    assert.deepEqual(order.payments, []);
    assert.equal(order.paymentStatus, 'UNPAID');
    assert.equal(order.status, 'OPEN');
  });

  it('rejects invalid methods, fractional amounts and overpayments', async () => {
    const { cashier, order } = await createUnpaidOrder();
    const orderId = String(order.id);
    const due = Number(order.totalMinor);
    await assert.rejects(() => handleFirestoreRequest(
      `/pos/orders/${orderId}/settle`,
      { method: 'POST', body: JSON.stringify({ idempotencyKey: 'settle_invalid_method_001', payments: [{ method: 'CRYPTO', amountMinor: 10 }] }) },
      cashier
    ), (err: unknown) => (err as { status?: number })?.status === 400);
    await assert.rejects(() => handleFirestoreRequest(
      `/pos/orders/${orderId}/settle`,
      { method: 'POST', body: JSON.stringify({ idempotencyKey: 'settle_fraction_001', payments: [{ method: 'CASH', amountMinor: 10.5 }] }) },
      cashier
    ), (err: unknown) => (err as { status?: number })?.status === 400);
    await assert.rejects(() => handleFirestoreRequest(
      `/pos/orders/${orderId}/settle`,
      { method: 'POST', body: JSON.stringify({ idempotencyKey: 'settle_overpay_001', payments: [{ method: 'CASH', amountMinor: due + 1 }] }) },
      cashier
    ), (err: unknown) => (err as { status?: number })?.status === 400);
    const unchanged = mem.store.get(`tenants/tenant_fin_test/orders/${orderId}`)!;
    assert.equal(unchanged.paidMinor, 0);
    assert.equal(unchanged.status, 'OPEN');
  });

  it('records partial payment separately and deduplicates a retried settlement request', async () => {
    const { cashier, order } = await createUnpaidOrder();
    const orderId = String(order.id);
    const half = Math.floor(Number(order.totalMinor) / 2);
    const request = {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: 'settle_partial_request_001', payments: [{ method: 'BKASH', amountMinor: half, reference: 'MANUAL-REF' }] }),
    };
    const first = await handleFirestoreRequest<{ paymentStatus: string; paidMinor: number }>(`/pos/orders/${orderId}/settle`, request, cashier);
    assert.equal(first.paymentStatus, 'PARTIALLY_PAID');
    const saved = mem.store.get(`tenants/tenant_fin_test/orders/${orderId}`)!;
    assert.equal(saved.status, 'OPEN');
    assert.equal(saved.paymentStatus, 'PARTIALLY_PAID');
    assert.equal((saved.payments as Array<Record<string, unknown>>)[0].verificationStatus, 'MANUAL_RECORDED');

    const retry = await handleFirestoreRequest<{ deduplicated?: boolean }>(`/pos/orders/${orderId}/settle`, request, cashier);
    assert.equal(retry.deduplicated, true);
    const afterRetry = mem.store.get(`tenants/tenant_fin_test/orders/${orderId}`)!;
    assert.equal(afterRetry.paidMinor, half);
    assert.equal((afterRetry.payments as unknown[]).length, 1);
  });

  it('marks the order paid only when the exact remaining balance is settled', async () => {
    const { cashier, order } = await createUnpaidOrder();
    const orderId = String(order.id);
    const due = Number(order.totalMinor);
    const half = Math.floor(due / 2);
    await handleFirestoreRequest(`/pos/orders/${orderId}/settle`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: 'settle_first_half_001', payments: [{ method: 'CASH', amountMinor: half }] }),
    }, cashier);
    const finalResult = await handleFirestoreRequest<{ status: string; paymentStatus: string; paidMinor: number }>(`/pos/orders/${orderId}/settle`, {
      method: 'POST',
      body: JSON.stringify({ idempotencyKey: 'settle_final_part_001', payments: [{ method: 'CASH', amountMinor: due - half }] }),
    }, cashier);
    assert.equal(finalResult.status, 'PAID');
    assert.equal(finalResult.paymentStatus, 'PAID');
    assert.equal(finalResult.paidMinor, due);
  });
});

describe('Financial Integrity — Historical Snapshots, Price Changes & Recipe Revisions', () => {
  let mem: ReturnType<typeof seedKitchenTenant>;

  beforeEach(() => {
    mem = seedKitchenTenant();
    setFirestoreDriverForTesting(mem.driver);
  });

  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  it('freezes historical cost snapshots across ingredient price changes and reverses exact frozen stock after recipe edits', async () => {
    const owner = makeUser('OWNER');
    const cashier = makeUser('CASHIER');

    // 1. Order 1 at Beef = ৳600/kg (200g = ৳120) + Bun = ৳30 => ৳150/unit (30000 minor for qty 2)
    const ord1 = await createOrderAtomicInFirestore(cashier, 'tenant_fin_test', {
      clientUuid: 'hist_ord_1',
      orderType: 'TAKEAWAY',
      items: [{ productId: 'prod_smash', quantity: 2 }],
      payments: [{ method: 'CASH', amountMinor: 90000 }],
    });

    const savedOrd1 = mem.store.get(`tenants/tenant_fin_test/orders/${ord1.orderId}`) as unknown as PosOrder;
    const snap1 = savedOrd1.items[0].costSnapshot!;
    assert.equal(snap1.status, 'VERIFIED');
    assert.equal(snap1.method, 'RECIPE_BOM');
    assert.equal(snap1.unitCostMinor, 15000);
    assert.equal(snap1.totalCostMinor, 30000);
    assert.equal(snap1.currency, 'BDT');
    assert.equal(snap1.ingredientBreakdown.length, 2);
    assert.equal(snap1.ingredientBreakdown[0].convertedQuantity, 0.2);

    // Stock deducted accurately with unit conversion: 10kg - 0.4kg = 9.6kg; 50 - 2 = 48 pcs
    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_beef')?.currentStock, 9.6);
    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_bun')?.currentStock, 48);

    // 2. Ingredient price increases: Beef rises from ৳600/kg to ৳850/kg
    await handleFirestoreRequest(
      '/pos/inventory/ingredients/ing_beef',
      { method: 'PATCH', body: JSON.stringify({ costPerUnitMinor: 85000 }) },
      owner
    );

    // 3. Order 2 at new Beef price (200g = ৳170) + Bun = ৳30 => ৳200/unit (20000 minor for qty 1)
    const ord2 = await createOrderAtomicInFirestore(cashier, 'tenant_fin_test', {
      clientUuid: 'hist_ord_2',
      orderType: 'TAKEAWAY',
      items: [{ productId: 'prod_smash', quantity: 1 }],
      payments: [{ method: 'CARD', amountMinor: 50000 }],
    });

    const savedOrd2 = mem.store.get(`tenants/tenant_fin_test/orders/${ord2.orderId}`) as unknown as PosOrder;
    assert.equal(savedOrd2.items[0].costSnapshot?.totalCostMinor, 20000);

    // CRITICAL: Re-read Order 1 -> historical snapshot NEVER recalculated from current prices!
    const rereadOrd1 = mem.store.get(`tenants/tenant_fin_test/orders/${ord1.orderId}`) as unknown as PosOrder;
    assert.equal(rereadOrd1.items[0].costSnapshot?.totalCostMinor, 30000);
    assert.equal(rereadOrd1.items[0].costSnapshot?.ingredientBreakdown[0].unitCostPerStockUnitMinor, 60000);

    // Stock after Ord2: 9.6 - 0.2 = 9.4 kg; 48 - 1 = 47 pcs
    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_beef')?.currentStock, 9.4);
    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_bun')?.currentStock, 47);

    // 4. Edit product recipe AFTER Order 1 (now 350g beef + 2 buns)
    await handleFirestoreRequest(
      '/pos/menu',
      {
        method: 'POST',
        body: JSON.stringify({
          id: 'prod_smash',
          categoryId: 'cat_mains',
          name: 'Double Smash Burger',
          sellingPriceMinor: 45000,
          costPriceMinor: 35750,
          recipe: [
            { ingredientId: 'ing_beef', unit: 'g', quantity: 350 },
            { ingredientId: 'ing_bun', unit: 'pcs', quantity: 2 },
          ],
        }),
      },
      owner
    );

    // 5. Void Order 1 -> must reverse Order 1's FROZEN recipe stock (0.4 kg beef + 2 buns), NOT edited 0.7 kg + 4 buns!
    await handleFirestoreRequest(
      `/pos/orders/${ord1.orderId}/refund-void`,
      { method: 'POST', body: JSON.stringify({ action: 'VOIDED', reverseStock: true, reason: 'Historical test' }) },
      owner
    );

    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_beef')?.currentStock, 9.8); // 9.4 + 0.4
    assert.equal(mem.store.get('tenants/tenant_fin_test/ingredients/ing_bun')?.currentStock, 49); // 47 + 2

    // Financial report verifies Order 1 is excluded (VOIDED) while Order 2 historical verified COGS = 20000
    const snap = await handleFirestoreRequest<{
      orders: PosOrder[];
      expenses: ExpenseRecord[];
      ingredients: Ingredient[];
      products: MenuProduct[];
      categories: MenuCategory[];
    }>('/pos/bootstrap', { method: 'GET' }, owner);

    const report = calculateFinancialReport(snap.orders, snap.expenses, snap.ingredients, snap.products, snap.categories);
    assert.equal(report.validOrders.length, 1);
    assert.equal(report.voidedOrders.length, 1);
    assert.equal(report.verifiedRecipeCogsMinor, 20000);
    assert.equal(report.isVerifiedProfit, true);
  });

  it('validates offline cost snapshots on sync, detects stale/tampered payloads, and deduplicates clientUuid retries cleanly', async () => {
    const owner = makeUser('OWNER');
    const cashier = makeUser('CASHIER');

    // Simulate offline catalog captured earlier when Beef was ৳600/kg
    const offlineBeefSnapshot: Ingredient = {
      id: 'ing_beef',
      tenantId: 'tenant_fin_test',
      name: 'Beef Patty',
      unit: 'kg',
      currentStock: 10,
      minStockLevel: 2,
      costPerUnitMinor: 60000,
      updatedAt: '2026-06-01T08:00:00.000Z',
    };
    const offlineBunSnapshot: Ingredient = {
      id: 'ing_bun',
      tenantId: 'tenant_fin_test',
      name: 'Brioche Bun',
      unit: 'pcs',
      currentStock: 50,
      minStockLevel: 10,
      costPerUnitMinor: 3000,
      updatedAt: '2026-06-01T08:00:00.000Z',
    };
    const prod = {
      id: 'prod_smash',
      tenantId: 'tenant_fin_test',
      name: 'Double Smash Burger',
      costPriceMinor: 15000,
      recipe: [
        { ingredientId: 'ing_beef', unit: 'g', quantity: 200 },
        { ingredientId: 'ing_bun', unit: 'pcs', quantity: 1 },
      ],
    };

    const offlineEval = evaluateProductRecipeCost(prod, [offlineBeefSnapshot, offlineBunSnapshot], {
      quantity: 2,
      currency: 'BDT',
      calculatedAt: '2026-06-01T09:15:00.000Z',
      source: 'OFFLINE_CACHE',
      catalogCachedAt: '2026-06-01T08:00:00.000Z',
      tenantId: 'tenant_fin_test',
    });
    // Ensure offline snapshot survives JSON persistence roundtrip (IndexedDB local_orders / sync_queue structure)
    const persistedOfflineSnapshot = JSON.parse(JSON.stringify(offlineEval.snapshot));
    assert.equal(persistedOfflineSnapshot.totalCostMinor, 30000);
    assert.equal(persistedOfflineSnapshot.source, 'OFFLINE_CACHE');

    // A. Matched sync before any server price change
    const syncMatch = await handleFirestoreRequest<{ orderId: string }>(
      '/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'CREATE_ORDER',
          clientUuid: 'offline_sync_matched_1',
          payload: {
            orderType: 'TAKEAWAY',
            items: [{ productId: 'prod_smash', quantity: 2, clientCostSnapshot: persistedOfflineSnapshot }],
            payments: [{ method: 'CASH', amountMinor: 90000 }],
          },
        }),
      },
      cashier
    );
    const matchedOrder = mem.store.get(`tenants/tenant_fin_test/orders/${syncMatch.orderId}`) as unknown as PosOrder;
    assert.equal(matchedOrder.items[0].costSnapshot?.offlineValidation, 'MATCHED');
    assert.equal(matchedOrder.items[0].costSnapshot?.calculatedAt, '2026-06-01T09:15:00.000Z');
    assert.equal(matchedOrder.items[0].costSnapshot?.catalogCachedAt, '2026-06-01T08:00:00.000Z');

    // B. Server price changes BEFORE a second offline order syncs -> server detects STALE_CATALOG_DETECTED
    await handleFirestoreRequest(
      '/pos/inventory/ingredients/ing_beef',
      { method: 'PATCH', body: JSON.stringify({ costPerUnitMinor: 75000 }) },
      owner
    );

    const syncStale = await handleFirestoreRequest<{ orderId: string; deduplicated?: boolean }>(
      '/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'CREATE_ORDER',
          clientUuid: 'offline_sync_stale_2',
          payload: {
            orderType: 'TAKEAWAY',
            items: [{ productId: 'prod_smash', quantity: 2, clientCostSnapshot: persistedOfflineSnapshot }],
            payments: [{ method: 'CASH', amountMinor: 90000 }],
          },
        }),
      },
      cashier
    );
    const staleOrder = mem.store.get(`tenants/tenant_fin_test/orders/${syncStale.orderId}`) as unknown as PosOrder;
    // Server authoritative cost: 2 * (0.2*75000 + 3000) = 36000 minor vs offline 30000
    assert.equal(staleOrder.items[0].costSnapshot?.totalCostMinor, 36000);
    assert.equal(staleOrder.items[0].costSnapshot?.offlineValidation, 'STALE_CATALOG_DETECTED');
    assert.equal(staleOrder.items[0].costSnapshot?.offlineReportedTotalCostMinor, 30000);
    assert.equal(staleOrder.items[0].costSnapshot?.offlineVarianceMinor, 6000);

    // Duplicate retry after another price hike MUST return deduplicated and keep 36000 untouched
    await handleFirestoreRequest(
      '/pos/inventory/ingredients/ing_beef',
      { method: 'PATCH', body: JSON.stringify({ costPerUnitMinor: 95000 }) },
      owner
    );
    const retryStale = await handleFirestoreRequest<{ orderId: string; deduplicated?: boolean }>(
      '/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'CREATE_ORDER',
          clientUuid: 'offline_sync_stale_2',
          payload: {
            orderType: 'TAKEAWAY',
            items: [{ productId: 'prod_smash', quantity: 2, clientCostSnapshot: persistedOfflineSnapshot }],
            payments: [{ method: 'CASH', amountMinor: 90000 }],
          },
        }),
      },
      cashier
    );
    assert.equal(retryStale.deduplicated, true);
    const afterRetryOrder = mem.store.get(`tenants/tenant_fin_test/orders/${syncStale.orderId}`) as unknown as PosOrder;
    assert.equal(afterRetryOrder.items[0].costSnapshot?.totalCostMinor, 36000);

    // C. Client submits tampered forged cost snapshot -> rejected & server-recalculated
    const forgedSync = await handleFirestoreRequest<{ orderId: string }>(
      '/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'CREATE_ORDER',
          clientUuid: 'offline_sync_forged_3',
          payload: {
            orderType: 'TAKEAWAY',
            items: [
              {
                productId: 'prod_smash',
                quantity: 1,
                clientCostSnapshot: {
                  ...persistedOfflineSnapshot,
                  unitCostMinor: 1,
                  totalCostMinor: 1,
                },
              },
            ],
            payments: [{ method: 'CASH', amountMinor: 50000 }],
          },
        }),
      },
      cashier
    );
    const forgedOrder = mem.store.get(`tenants/tenant_fin_test/orders/${forgedSync.orderId}`) as unknown as PosOrder;
    // Server Beef is now 95000/kg -> 0.2*95000 + 3000 = 22000
    assert.equal(forgedOrder.items[0].costSnapshot?.totalCostMinor, 22000);
    assert.equal(forgedOrder.items[0].costSnapshot?.offlineValidation, 'RECALCULATED_FROM_SERVER');
  });

  it('rejects cross-tenant ingredient tampering inside order transaction and enforces existing RBAC rules', async () => {
    const cashier = makeUser('CASHIER');
    const kitchen = makeUser('KITCHEN_STAFF');

    await assert.rejects(
      () =>
        createOrderAtomicInFirestore(cashier, 'tenant_fin_test', {
          clientUuid: 'cross_tenant_ing_1',
          orderType: 'TAKEAWAY',
          items: [{ productId: 'prod_poison_ing', quantity: 1 }],
          payments: [{ method: 'CASH', amountMinor: 30000 }],
        }),
      (err: unknown) => (err as { status?: number })?.status === 403
    );

    await assert.rejects(
      () =>
        handleFirestoreRequest(
          '/pos/orders',
          {
            method: 'POST',
            body: JSON.stringify({
              orderType: 'TAKEAWAY',
              items: [{ productId: 'prod_smash', quantity: 1 }],
            }),
          },
          kitchen
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
  });
});

describe('Financial Reports — Legacy Orders, Taxes, Discounts, Double-Counting & Loss Transparency', () => {
  const baseOrder = (overrides: Partial<PosOrder>): PosOrder => ({
    id: 'ord_1',
    clientUuid: 'uuid_1',
    orderNumber: 'ORD-001',
    tenantId: 'tenant_fin_test',
    orderType: 'DINE_IN',
    tableId: null,
    tableNumber: null,
    guestCount: 2,
    customerId: null,
    customerName: null,
    staffId: 'uid_cashier',
    staffName: 'Cashier',
    items: [],
    subtotalMinor: 100000,
    itemDiscountsMinor: 0,
    billDiscountMinor: 0,
    taxMinor: 5000,
    serviceChargeMinor: 5000,
    totalMinor: 110000,
    paidMinor: 110000,
    changeMinor: 0,
    payments: [],
    status: 'PAID',
    kitchenStatus: 'SERVED',
    priority: 'NORMAL',
    notes: '',
    stockDeducted: true,
    stockReversed: false,
    syncState: 'SYNCED',
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:00:00.000Z',
    ...overrides,
  });

  it('prevents double counting INGREDIENTS expenses against Recipe COGS and fixes split cash tender change math', () => {
    const orders: PosOrder[] = [
      baseOrder({
        id: 'ord_verified',
        subtotalMinor: 100000,
        itemDiscountsMinor: 10000,
        billDiscountMinor: 10000, // net product sales = 80000
        serviceChargeMinor: 4000, // 5% of 80000
        taxMinor: 4000, // 5% of 80000
        totalMinor: 88000,
        paidMinor: 100000,
        changeMinor: 12000, // split cash payments: change deducted ONCE per order!
        payments: [
          {
            id: 'p1',
            method: 'CASH',
            amountMinor: 50000,
            reference: 'CASH-1',
            isManualRecord: false,
            recordedAt: '2026-06-01T10:00:00.000Z',
          },
          {
            id: 'p2',
            method: 'CASH',
            amountMinor: 50000,
            reference: 'CASH-2',
            isManualRecord: false,
            recordedAt: '2026-06-01T10:00:00.000Z',
          },
        ],
        items: [
          {
            id: 'it_1',
            productId: 'p1',
            productName: 'Burger',
            quantity: 2,
            unitPriceMinor: 50000,
            addonNames: [],
            addonTotalMinor: 0,
            itemDiscountMinor: 10000,
            lineTotalMinor: 90000,
            costEstimateMinor: 30000,
            costSnapshot: {
              unitCostMinor: 15000,
              totalCostMinor: 30000,
              currency: 'BDT',
              method: 'RECIPE_BOM',
              status: 'VERIFIED',
              completenessRatio: 1,
              verifiedComponentCount: 2,
              totalComponentCount: 2,
              recipeVersion: 'rv_abc',
              calculatedAt: '2026-06-01T10:00:00.000Z',
              source: 'SERVER_TRANSACTION',
              warnings: [],
              ingredientBreakdown: [],
            },
          },
        ],
      }),
      // Refunded order must be excluded from revenue, VAT, discounts, and COGS
      baseOrder({
        id: 'ord_refund',
        status: 'REFUNDED',
        stockReversed: true,
        totalMinor: 50000,
        items: [
          {
            id: 'it_r',
            productId: 'p1',
            productName: 'Burger',
            quantity: 1,
            unitPriceMinor: 50000,
            addonNames: [],
            addonTotalMinor: 0,
            itemDiscountMinor: 0,
            lineTotalMinor: 50000,
            costEstimateMinor: 15000,
          },
        ],
      }),
    ];

    const expenses: ExpenseRecord[] = [
      {
        id: 'ex_1',
        tenantId: 'tenant_fin_test',
        category: 'INGREDIENTS',
        title: 'Beef restock PO',
        notes: 'Stock replenishment',
        amountMinor: 60000, // stock procurement asset purchase, NOT double-counted against Recipe COGS
        incurredAt: '2026-06-01T09:00:00.000Z',
        recordedBy: 'Owner',
      },
      {
        id: 'ex_2',
        tenantId: 'tenant_fin_test',
        category: 'UTILITIES',
        title: 'Electricity',
        notes: 'Monthly bill',
        amountMinor: 10000,
        incurredAt: '2026-06-01T09:30:00.000Z',
        recordedBy: 'Owner',
      },
    ];

    const report = calculateFinancialReport(orders, expenses, [], [], []);
    assert.equal(report.grossBilledSubtotalMinor, 100000);
    assert.equal(report.totalDiscountsMinor, 20000);
    assert.equal(report.netProductSalesExTaxAndServiceMinor, 80000);
    assert.equal(report.serviceChargeMinor, 4000);
    assert.equal(report.taxCollectedMinor, 4000);
    assert.equal(report.netRevenueExTaxMinor, 84000);
    assert.equal(report.verifiedRecipeCogsMinor, 30000);
    assert.equal(report.isVerifiedProfit, true);
    assert.equal(report.grossProfitMinor, 54000); // 84000 - 30000
    assert.equal(report.ingredientPurchaseExpensesMinor, 60000);
    assert.equal(report.operatingOverheadExpensesMinor, 10000);
    assert.equal(report.estimatedOperatingProfitMinor, 44000); // 54000 - 10000 (NOT -70000!)
    assert.equal(report.cashDrawerMinor, 88000); // 100000 - 12000 once (previously buggy 76000)
    assert.equal(report.refundTotalMinor, 50000);
    assert.equal(report.stockReversedOrderCount, 1);
  });

  it('separates legacy/unavailable COGS honestly and preserves negative gross profit without clamping to zero', () => {
    const orders: PosOrder[] = [
      baseOrder({
        id: 'ord_legacy',
        subtotalMinor: 10000,
        taxMinor: 0,
        serviceChargeMinor: 0,
        totalMinor: 10000,
        items: [
          {
            id: 'it_legacy',
            productId: 'p_old',
            productName: 'Legacy Steak',
            quantity: 1,
            unitPriceMinor: 10000,
            addonNames: [],
            addonTotalMinor: 0,
            itemDiscountMinor: 0,
            lineTotalMinor: 10000,
            costEstimateMinor: 14000, // Cost exceeds revenue (loss) & no costSnapshot
          },
          {
            id: 'it_uncosted',
            productId: 'p_missing',
            productName: 'Uncosted Special',
            quantity: 1,
            unitPriceMinor: 0,
            addonNames: [],
            addonTotalMinor: 0,
            itemDiscountMinor: 0,
            lineTotalMinor: 0,
            costEstimateMinor: 0,
          },
        ],
      }),
    ];

    const report = calculateFinancialReport(orders, [], [], [], []);
    assert.equal(report.verifiedRecipeCogsMinor, 0);
    assert.equal(report.legacyEstimateCogsMinor, 14000);
    assert.equal(report.legacyItemCount, 1);
    assert.equal(report.unavailableItemCount, 1);
    assert.equal(report.isVerifiedProfit, false);
    assert.equal(report.cogsCompletenessTier, 'INCOMPLETE');
    assert.equal(report.grossProfitMinor, -4000); // NOT clamped to 0!
    assert.equal(report.grossMarginPct, -40);
  });
});
