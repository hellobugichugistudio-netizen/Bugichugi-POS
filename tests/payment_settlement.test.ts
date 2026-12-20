import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeSettlementTransition,
  derivePaymentStatus,
  SettlementValidationError,
} from '../src/services/paymentSettlement';
import {
  createOrderAtomicInFirestore,
  handleFirestoreRequest,
  setFirestoreDriverForTesting,
  type FirestoreDriver,
} from '../src/services/firestoreData';
import type { UserAccount } from '../src/types/domain';
import { ApiError, isRetryableApiError } from '../src/services/api';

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

function createMemDriver(initialDocs: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [k, v] of Object.entries(initialDocs)) {
    store.set(k, structuredClone(v));
  }

  const resolveSentinels = (value: unknown): unknown => {
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      if (obj.__serverTimestamp === true) return new Date().toISOString();
      if (Array.isArray(value)) return value.map(resolveSentinels);
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) out[k] = resolveSentinels(v);
      return out;
    }
    return value;
  };

  const makeSnap = (ref: MemDocRef, data: Record<string, unknown> | undefined) => ({
    id: ref.id,
    ref,
    exists: () => data !== undefined,
    data: () => (data ? structuredClone(data) : undefined),
  });

  const makeDocRef = (_base: unknown, ...segments: string[]): MemDocRef => {
    const joined = segments.filter(Boolean).join('/');
    const parts = joined.split('/');
    return { id: parts[parts.length - 1] || '', path: joined };
  };

  const makeColRef = (_base: unknown, ...segments: string[]): MemQuery => ({
    path: segments.filter(Boolean).join('/'),
    constraints: [],
  });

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
      if (!existing) throw new Error(`Document not found: ${ref.path}`);
      const next = { ...existing };
      for (const [k, v] of Object.entries(patch)) next[k] = resolveSentinels(v);
      store.set(ref.path, next);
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
              if (!existing) throw new Error(`Missing doc: ${op.ref.path}`);
              const next = { ...existing };
              for (const [k, v] of Object.entries(op.data)) next[k] = resolveSentinels(v);
              store.set(op.ref.path, next);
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
          if (!existing) throw new Error(`Missing doc in tx: ${ref.path}`);
          const next = { ...existing };
          for (const [k, v] of Object.entries(patch)) next[k] = resolveSentinels(v);
          store.set(ref.path, next);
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

  return { driver: driver as unknown as FirestoreDriver, store };
}

function seedSettlementStore(tenantId = 'tenant_settle_test') {
  const ownerUid = 'uid_owner_settle';
  const nowIso = new Date().toISOString();
  const futureTrial = new Date(Date.now() + 14 * 86400000).toISOString();

  return createMemDriver({
    [`tenants/${tenantId}`]: {
      id: tenantId,
      name: 'Banani Spice House',
      ownerUid,
      ownerName: 'Nadia Rahman',
      email: 'owner@bananispice.com',
      phone: '+8801711223344',
      industryId: 'restaurant-pos',
      address: 'Banani, Dhaka',
      currency: 'BDT',
      planId: 'growth',
      billingCycle: 'MONTHLY',
      subscriptionStatus: 'ACTIVE',
      trialStartDate: nowIso,
      trialEndDate: futureTrial,
      renewalDate: futureTrial,
      vatRateBps: 500,
      serviceChargeBps: 500,
      memberUids: [ownerUid, 'uid_cashier_settle', 'uid_kitchen_settle'],
      invitedEmails: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/tables/tbl_1`]: {
      id: 'tbl_1',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_settle'],
      tableNumber: 'T-01',
      section: 'Main Dining',
      capacity: 4,
      status: 'AVAILABLE',
      guestCount: 0,
      activeOrderId: null,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/customers/cus_1`]: {
      id: 'cus_1',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_settle'],
      name: 'Arif Hasan',
      phone: '+8801811000000',
      email: '',
      notes: '',
      loyaltyPoints: 10,
      segment: 'REGULAR',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/ingredients/ing_rice`]: {
      id: 'ing_rice',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_settle'],
      name: 'Chinigura Rice',
      unit: 'kg',
      currentStock: 50,
      minStockLevel: 5,
      costPerUnitMinor: 16000,
      updatedAt: nowIso,
    },
    [`tenants/${tenantId}/products/prd_biryani`]: {
      id: 'prd_biryani',
      tenantId,
      ownerUid,
      memberUids: [ownerUid, 'uid_cashier_settle'],
      categoryId: 'cat_main',
      name: 'Chicken Dum Biryani',
      description: 'Slow-cooked biryani',
      sku: 'SKU-BIR-1',
      regularPriceMinor: 50000,
      sellingPriceMinor: 40000, // 400 BDT + 5% VAT + 5% SVC = 440 BDT (44000 minor) for dine-in
      costPriceMinor: 10000,
      variations: [],
      addons: [],
      recipe: [{ ingredientId: 'ing_rice', unit: 'kg', quantity: 0.25 }],
      isAvailable: true,
      isArchived: false,
      updatedAt: nowIso,
    },
  });
}

function makeActor(role: UserAccount['role']): UserAccount {
  const uid =
    role === 'OWNER'
      ? 'uid_owner_settle'
      : role === 'CASHIER'
        ? 'uid_cashier_settle'
        : 'uid_kitchen_settle';
  return {
    id: uid,
    email: `${role.toLowerCase()}@bananispice.com`,
    name: `Staff ${role}`,
    phone: '+8801700000000',
    role,
    tenantId: 'tenant_settle_test',
    isActive: true,
    createdAt: new Date().toISOString(),
  };
}

describe('P0 Payment Settlement Engine, Ledger & Offline Sync Tests', () => {
  let mem: ReturnType<typeof seedSettlementStore>;

  beforeEach(() => {
    mem = seedSettlementStore();
    setFirestoreDriverForTesting(mem.driver);
  });

  afterEach(() => {
    setFirestoreDriverForTesting(null);
  });

  it('derives accurate paymentStatus and computes partial -> full settlements with cash change', () => {
    assert.equal(derivePaymentStatus({ totalMinor: 44000, paidMinor: 0, orderStatus: 'OPEN' }), 'UNPAID');
    assert.equal(derivePaymentStatus({ totalMinor: 44000, paidMinor: 20000, orderStatus: 'OPEN' }), 'PARTIALLY_PAID');
    assert.equal(derivePaymentStatus({ totalMinor: 44000, paidMinor: 44000, orderStatus: 'OPEN' }), 'PAID');

    // Partial bKash payment (200 BDT of 440 BDT)
    const partial = computeSettlementTransition({
      orderTotalMinor: 44000,
      existingPaidMinor: 0,
      currentOrderStatus: 'OPEN',
      holdOpen: false,
      customerId: 'cus_1',
      loyaltyAwarded: false,
      payments: [{ method: 'BKASH', amountMinor: 20000, reference: 'BK-TXN-101' }],
      recordedByUid: 'uid_cashier_settle',
      recordedByName: 'Cashier',
      idempotencyKey: 'stl_partial_1',
      recordedAtIso: '2026-12-11T10:00:00.000Z',
    });

    assert.equal(partial.nextOrderStatus, 'OPEN');
    assert.equal(partial.nextPaymentStatus, 'PARTIALLY_PAID');
    assert.equal(partial.nextPaidMinor, 20000);
    assert.equal(partial.nextChangeMinor, 0);
    assert.equal(partial.shouldAwardLoyalty, false);
    assert.equal(partial.newPayments[0].verificationStatus, 'MANUAL_RECORDED');

    // Remaining settled in Cash (300 BDT tendered for 240 BDT due => 60 BDT change)
    const final = computeSettlementTransition({
      orderTotalMinor: 44000,
      existingPaidMinor: partial.nextPaidMinor,
      currentOrderStatus: partial.nextOrderStatus,
      holdOpen: false,
      customerId: 'cus_1',
      loyaltyAwarded: partial.shouldAwardLoyalty,
      payments: [{ method: 'CASH', amountMinor: 30000, reference: '' }],
      recordedByUid: 'uid_cashier_settle',
      recordedByName: 'Cashier',
      idempotencyKey: 'stl_final_2',
      recordedAtIso: '2026-12-11T10:05:00.000Z',
    });

    assert.equal(final.nextOrderStatus, 'PAID');
    assert.equal(final.nextPaymentStatus, 'PAID');
    assert.equal(final.nextPaidMinor, 50000);
    assert.equal(final.nextChangeMinor, 6000);
    assert.equal(final.shouldAwardLoyalty, true);
    assert.equal(final.loyaltyPointsToAward, 4);
  });

  it('rejects non-cash overpayment beyond remaining due and rejects settling VOIDED/PAID orders', () => {
    assert.throws(
      () =>
        computeSettlementTransition({
          orderTotalMinor: 44000,
          existingPaidMinor: 20000,
          currentOrderStatus: 'OPEN',
          holdOpen: false,
          customerId: null,
          loyaltyAwarded: false,
          payments: [{ method: 'NAGAD', amountMinor: 30000, reference: 'NG-99' }],
          recordedByUid: 'u1',
          recordedByName: 'Cashier',
          idempotencyKey: 'stl_overpay',
          recordedAtIso: '2026-12-11T10:00:00.000Z',
        }),
      (err: unknown) => err instanceof SettlementValidationError && err.status === 400
    );

    assert.throws(
      () =>
        computeSettlementTransition({
          orderTotalMinor: 44000,
          existingPaidMinor: 44000,
          currentOrderStatus: 'PAID',
          holdOpen: false,
          customerId: null,
          loyaltyAwarded: true,
          payments: [{ method: 'CASH', amountMinor: 1000, reference: '' }],
          recordedByUid: 'u1',
          recordedByName: 'Cashier',
          idempotencyKey: 'stl_already_paid',
          recordedAtIso: '2026-12-11T10:00:00.000Z',
        }),
      (err: unknown) => err instanceof SettlementValidationError && err.status === 409
    );

    assert.throws(
      () =>
        computeSettlementTransition({
          orderTotalMinor: 44000,
          existingPaidMinor: 0,
          currentOrderStatus: 'VOIDED',
          holdOpen: false,
          customerId: null,
          loyaltyAwarded: false,
          payments: [{ method: 'CASH', amountMinor: 44000, reference: '' }],
          recordedByUid: 'u1',
          recordedByName: 'Cashier',
          idempotencyKey: 'stl_voided',
          recordedAtIso: '2026-12-11T10:00:00.000Z',
        }),
      (err: unknown) => err instanceof SettlementValidationError && err.status === 409
    );
  });

  it('fails closed without the settlement endpoint and never falls back to client-side payment writes', async () => {
    const cashier = makeActor('CASHIER');
    const created = await createOrderAtomicInFirestore(cashier, 'tenant_settle_test', {
      clientUuid: 'ord_tab_uuid_1',
      orderType: 'DINE_IN',
      tableId: 'tbl_1',
      guestCount: 2,
      customerId: 'cus_1',
      holdOpen: true,
      items: [{ productId: 'prd_biryani', quantity: 1 }],
      payments: [{ method: 'CASH', amountMinor: 44000 }],
    });

    assert.equal(created.status, 'OPEN');
    assert.equal(created.totalMinor, 44000);
    const orderPath = `tenants/tenant_settle_test/orders/${created.orderId}`;
    const orderBefore = mem.store.get(orderPath)!;
    assert.equal(orderBefore.paidMinor, 0);
    assert.equal(orderBefore.changeMinor, 0);
    assert.deepEqual(orderBefore.payments, []);
    assert.equal(orderBefore.paymentStatus, 'UNPAID');
    assert.equal(orderBefore.loyaltyAwarded, false);
    assert.equal(mem.store.get('tenants/tenant_settle_test/tables/tbl_1')?.status, 'OCCUPIED');

    await assert.rejects(
      () => handleFirestoreRequest(
        `/pos/orders/${created.orderId}/settle`,
        { method: 'POST', body: JSON.stringify({
          idempotencyKey: 'stl_missing_endpoint',
          payments: [{ method: 'CASH', amountMinor: 44000, reference: '' }],
        }) },
        cashier
      ),
      (err: unknown) => (err as { status?: number })?.status === 503
    );

    assert.deepEqual(mem.store.get(orderPath)?.payments, []);
    assert.equal(mem.store.get(orderPath)?.paidMinor, 0);
    assert.equal(mem.store.get('tenants/tenant_settle_test/tables/tbl_1')?.status, 'OCCUPIED');
    assert.equal(mem.store.get('tenants/tenant_settle_test/customers/cus_1')?.loyaltyPoints, 10);
    assert.equal(Array.from(mem.store.keys()).filter((key) => key.startsWith('tenants/tenant_settle_test/paymentLedger/')).length, 0);
    assert.equal(Array.from(mem.store.keys()).filter((key) => key.startsWith('tenants/tenant_settle_test/settlementRequests/')).length, 0);
  });

  it('denies KITCHEN_STAFF from settling payments', async () => {
    const owner = makeActor('OWNER');
    const kitchen = makeActor('KITCHEN_STAFF');

    const created = await createOrderAtomicInFirestore(owner, 'tenant_settle_test', {
      clientUuid: 'ord_kitchen_deny_1',
      orderType: 'TAKEAWAY',
      holdOpen: true,
      items: [{ productId: 'prd_biryani', quantity: 1 }],
    });

    await assert.rejects(
      () =>
        handleFirestoreRequest(
          `/pos/orders/${created.orderId}/settle`,
          {
            method: 'POST',
            body: JSON.stringify({
              idempotencyKey: 'stl_kitchen_attempt',
              payments: [{ method: 'CASH', amountMinor: 42000, reference: '' }],
            }),
          },
          kitchen
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );
  });

  it('enforces auth verification, transaction read-before-write ordering, tenant checks, and fail-closed configuration', () => {
    const fnPath = path.resolve(process.cwd(), 'functions/src/index.ts');
    const fnSource = fs.readFileSync(fnPath, 'utf8');
    assert.match(fnSource, /verifyIdToken\(token,\s*true\)/);
    assert.match(fnSource, /decoded\.email_verified !== true/);
    assert.match(fnSource, /settlementRequests/);
    assert.match(fnSource, /paymentLedger/);
    assert.match(fnSource, /if \(!DATABASE_ID\)/);
    assert.match(fnSource, /status\(501\)/);
    assert.match(fnSource, /Live bKash\/Nagad merchant gateway credentials and HMAC webhook secrets are not yet provisioned/);
    const readsComplete = fnSource.indexOf('// All transaction reads are complete.');
    const firstWrite = fnSource.indexOf('for (const entry of ledgerWrites) tx.set');
    const customerRead = fnSource.indexOf('custSnap = await tx.get');
    const tableRead = fnSource.indexOf('const tableSnap = tableRef ? await tx.get(tableRef) : null;');
    assert.ok(customerRead > 0 && customerRead < readsComplete && readsComplete < firstWrite);
    assert.ok(tableRead > 0 && tableRead < readsComplete && readsComplete < firstWrite);

    const firestoreData = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreData.ts'), 'utf8');
    assert.match(firestoreData, /holdOpen: payload\.holdOpen === true/);
    assert.match(firestoreData, /Order idempotency record points to a missing order/);
  });

  it('creates PENDING renewal invoice + ticket for owner and activates tenant only when verified Super Admin marks PAID', async () => {
    const owner = makeActor('OWNER');
    const cashier = makeActor('CASHIER');
    const superAdmin: UserAccount = {
      id: 'uid_super_admin',
      email: 'hello.bugichugistudio@gmail.com',
      name: 'Super Admin',
      phone: '+8801700000001',
      role: 'SUPER_ADMIN',
      tenantId: null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    // Cashier is blocked from requesting subscription renewal
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          '/pos/subscription/renewal-request',
          {
            method: 'POST',
            body: JSON.stringify({ planId: 'professional', billingCycle: 'MONTHLY' }),
          },
          cashier
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );

    // Owner creates PENDING renewal invoice + OPEN support ticket
    const reqRes = await handleFirestoreRequest<{
      ok: boolean;
      ticketId: string;
      invoiceId: string | null;
      invoiceNumber: string | null;
      amountMinor: number;
      status: string;
    }>(
      '/pos/subscription/renewal-request',
      {
        method: 'POST',
        body: JSON.stringify({
          planId: 'professional',
          billingCycle: 'YEARLY',
          paymentReference: 'BKASH-TX-9988',
          notes: 'Urgent annual upgrade',
        }),
      },
      owner
    );

    assert.equal(reqRes.ok, true);
    assert.ok(reqRes.invoiceId);
    assert.equal(reqRes.status, 'PENDING');
    assert.equal(reqRes.amountMinor, 199900 * 12);
    assert.equal(mem.store.get(`billingInvoices/${reqRes.invoiceId}`)?.status, 'PENDING');
    assert.equal(mem.store.get(`supportTickets/${reqRes.ticketId}`)?.status, 'OPEN');

    // Non-Super-Admin cannot mark invoice PAID
    await assert.rejects(
      () =>
        handleFirestoreRequest(
          `/admin/invoices/${reqRes.invoiceId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'PAID', activateTenant: true }),
          },
          owner
        ),
      (err: unknown) => (err as { status?: number })?.status === 403
    );

    // Verified hello.bugichugistudio@gmail.com marks invoice PAID -> activates tenant
    const paidRes = await handleFirestoreRequest<{ ok: boolean }>(
      `/admin/invoices/${reqRes.invoiceId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'PAID', activateTenant: true }),
      },
      superAdmin
    );
    assert.equal(paidRes.ok, true);
    assert.equal(mem.store.get(`billingInvoices/${reqRes.invoiceId}`)?.status, 'PAID');
    assert.equal(mem.store.get('tenants/tenant_settle_test')?.planId, 'professional');
    assert.equal(mem.store.get('tenants/tenant_settle_test')?.billingCycle, 'YEARLY');
    assert.equal(mem.store.get('tenants/tenant_settle_test')?.subscriptionStatus, 'ACTIVE');
  });
});


describe('Cloudflare settlement retry classification', () => {
  it('queues only network and transient server failures, never authorization or validation errors', () => {
    assert.equal(isRetryableApiError(new ApiError('network down', 0, true)), true);
    assert.equal(isRetryableApiError(new ApiError('request timeout', 408)), true);
    assert.equal(isRetryableApiError(new ApiError('rate limited', 429)), true);
    assert.equal(isRetryableApiError(new ApiError('worker unavailable', 503)), true);
    assert.equal(isRetryableApiError(new ApiError('invalid tender', 400)), false);
    assert.equal(isRetryableApiError(new ApiError('session expired', 401)), false);
    assert.equal(isRetryableApiError(new ApiError('verified email required', 403)), false);
    assert.equal(isRetryableApiError(new ApiError('idempotency conflict', 409)), false);
    assert.equal(isRetryableApiError(new Error('unexpected client error')), false);
  });
});
