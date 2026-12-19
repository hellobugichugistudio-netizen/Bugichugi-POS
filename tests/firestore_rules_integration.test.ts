import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

const projectId = process.env.GCLOUD_PROJECT || 'demo-bugichugi-pos';
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [host, portText] = emulatorHost.split(':');
const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: {
    host,
    port: Number(portText || 8080),
    rules,
  },
});

after(async () => {
  await testEnv.cleanup();
});

function buildOrderFixture(
  id: string,
  tenantId: string,
  ownerUid: string,
  memberUids: string[],
  overrides: Record<string, unknown> = {},
) {
  const now = new Date('2026-01-01T10:00:00.000Z');
  return {
    id,
    clientUuid: `uuid-${id}`,
    orderNumber: `ORD-${id.toUpperCase()}`,
    tenantId,
    ownerUid,
    memberUids,
    orderType: 'DINE_IN',
    guestCount: 2,
    staffId: ownerUid,
    staffName: 'QA Staff',
    items: [{ id: 'line-1', productId: 'prod-1', productName: 'Burger', quantity: 1, lineTotalMinor: 50000 }],
    subtotalMinor: 50000,
    itemDiscountsMinor: 0,
    billDiscountMinor: 0,
    taxMinor: 0,
    serviceChargeMinor: 0,
    totalMinor: 50000,
    paidMinor: 0,
    changeMinor: 0,
    payments: [],
    paymentStatus: 'UNPAID',
    status: 'OPEN',
    kitchenStatus: 'PENDING',
    priority: 'NORMAL',
    notes: '',
    stockDeducted: false,
    stockReversed: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const now = new Date('2026-01-01T10:00:00.000Z');

    await Promise.all([
      setDoc(doc(db, 'tenants/restaurant_alpha'), {
        id: 'restaurant_alpha',
        name: 'QA Restaurant Alpha',
        ownerUid: 'owner-alpha',
        ownerName: 'Alpha Owner',
        email: 'owner@alpha.example',
        phone: '+8801700000001',
        industryId: 'restaurant-pos',
        address: 'Dhaka',
        currency: 'BDT',
        planId: 'starter',
        billingCycle: 'MONTHLY',
        subscriptionStatus: 'TRIAL',
        trialStartDate: '2026-01-01',
        trialEndDate: '2026-01-15',
        renewalDate: '2026-01-15',
        vatRateBps: 500,
        serviceChargeBps: 0,
        memberUids: ['owner-alpha', 'cashier-alpha', 'kitchen-alpha'],
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/owner-alpha'), {
        uid: 'owner-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        name: 'Owner Alpha',
        email: 'owner@alpha.example',
        phone: '+8801700000001',
        role: 'OWNER',
        isActive: true,
        shift: 'Day',
        todayAttendance: 'PRESENT',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/cashier-alpha'), {
        uid: 'cashier-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        name: 'Cashier Alpha',
        email: 'cashier@alpha.example',
        phone: '+8801700000002',
        role: 'CASHIER',
        isActive: true,
        shift: 'Day',
        todayAttendance: 'PRESENT',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/kitchen-alpha'), {
        uid: 'kitchen-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        name: 'Kitchen Alpha',
        email: 'kitchen@alpha.example',
        phone: '+8801700000003',
        role: 'KITCHEN_STAFF',
        isActive: true,
        shift: 'Day',
        todayAttendance: 'PRESENT',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/inactive-alpha'), {
        uid: 'inactive-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        name: 'Inactive Alpha',
        email: 'inactive@alpha.example',
        phone: '+8801700000004',
        role: 'CASHIER',
        isActive: false,
        shift: 'Day',
        todayAttendance: 'OFF_DUTY',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(
        doc(db, 'tenants/restaurant_alpha/orders/order-alpha'),
        buildOrderFixture('order-alpha', 'restaurant_alpha', 'owner-alpha', ['owner-alpha', 'cashier-alpha', 'kitchen-alpha']),
      ),
      setDoc(
        doc(db, 'tenants/restaurant_alpha/orders/order-paid'),
        buildOrderFixture('order-paid', 'restaurant_alpha', 'owner-alpha', ['owner-alpha', 'cashier-alpha', 'kitchen-alpha'], {
          paidMinor: 50000,
          paymentStatus: 'PAID',
          status: 'PAID',
        }),
      ),
      setDoc(
        doc(db, 'tenants/restaurant_alpha/paymentLedger/ledger-1'),
        {
          id: 'ledger-1',
          tenantId: 'restaurant_alpha',
          ownerUid: 'owner-alpha',
          memberUids: ['owner-alpha', 'cashier-alpha'],
          orderId: 'order-paid',
          orderNumber: 'ORD-ORDER-PAID',
          idempotencyKey: 'settle-seed-01',
          method: 'CASH',
          amountMinor: 50000,
          appliedMinor: 50000,
          changeMinor: 0,
          reference: '',
          verificationStatus: 'MANUAL_RECORDED',
          recordedByUid: 'cashier-alpha',
          recordedByName: 'Cashier Alpha',
          source: 'COUNTER',
          createdAt: now,
        },
      ),
      setDoc(doc(db, 'tenants/restaurant_alpha/settlementRequests/settle-seed-01'), {
        id: 'settle-seed-01',
        tenantId: 'restaurant_alpha',
        orderId: 'order-paid',
        idempotencyKey: 'settle-seed-01',
        addedMinor: 50000,
        nextStatus: 'PAID',
        nextPaymentStatus: 'PAID',
        createdAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_beta'), {
        id: 'restaurant_beta',
        name: 'QA Restaurant Beta',
        ownerUid: 'owner-beta',
        subscriptionStatus: 'TRIAL',
        memberUids: ['owner-beta'],
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_beta/members/owner-beta'), {
        uid: 'owner-beta',
        tenantId: 'restaurant_beta',
        ownerUid: 'owner-beta',
        role: 'OWNER',
        isActive: true,
      }),
      setDoc(
        doc(db, 'tenants/restaurant_beta/orders/order-beta'),
        buildOrderFixture('order-beta', 'restaurant_beta', 'owner-beta', ['owner-beta']),
      ),
      setDoc(doc(db, 'tenants/restaurant_suspended'), {
        id: 'restaurant_suspended',
        name: 'Suspended Cafe',
        ownerUid: 'owner-suspended',
        subscriptionStatus: 'SUSPENDED',
        memberUids: ['owner-suspended'],
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_suspended/members/owner-suspended'), {
        uid: 'owner-suspended',
        tenantId: 'restaurant_suspended',
        ownerUid: 'owner-suspended',
        name: 'Suspended Owner',
        email: 'suspended@example.com',
        phone: '+8801700000099',
        role: 'OWNER',
        isActive: true,
        shift: 'Day',
        todayAttendance: 'PRESENT',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_expired'), {
        id: 'restaurant_expired',
        name: 'Expired Bistro',
        ownerUid: 'owner-expired',
        subscriptionStatus: 'EXPIRED',
        planId: 'growth',
        memberUids: ['owner-expired'],
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'tenants/restaurant_expired/members/owner-expired'), {
        uid: 'owner-expired',
        tenantId: 'restaurant_expired',
        ownerUid: 'owner-expired',
        name: 'Expired Owner',
        email: 'expired@example.com',
        phone: '+8801700000098',
        role: 'OWNER',
        isActive: true,
        shift: 'Day',
        todayAttendance: 'PRESENT',
        createdAt: now,
        updatedAt: now,
      }),
      setDoc(doc(db, 'admins/super-admin-uid'), {
        uid: 'super-admin-uid',
        email: 'hello.bugichugistudio@gmail.com',
        name: 'Bootstrapped Super Admin',
        role: 'SUPER_ADMIN',
        createdAt: now,
      }),
    ]);
  });
});

function signedIn(uid: string, email: string, emailVerified = true) {
  return testEnv.authenticatedContext(uid, {
    email,
    email_verified: emailVerified,
  }).firestore();
}

describe('Firestore Security Rules — real emulator authorization', () => {
  it('allows a verified restaurant owner to read their own tenant and order', async () => {
    const db = signedIn('owner-alpha', 'owner@alpha.example');
    await assertSucceeds(getDoc(doc(db, 'tenants/restaurant_alpha')));
    await assertSucceeds(getDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha')));
  });

  it('allows an active cashier to read only their assigned restaurant workspace and orders', async () => {
    const db = signedIn('cashier-alpha', 'cashier@alpha.example');
    await assertSucceeds(getDoc(doc(db, 'tenants/restaurant_alpha')));
    await assertSucceeds(getDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha')));
    await assertFails(getDoc(doc(db, 'tenants/restaurant_beta')));
    await assertFails(getDoc(doc(db, 'tenants/restaurant_beta/orders/order-beta')));
  });

  it('denies cross-tenant reads even when the target document exists', async () => {
    const db = signedIn('owner-alpha', 'owner@alpha.example');
    await assertFails(getDoc(doc(db, 'tenants/restaurant_beta')));
    await assertFails(getDoc(doc(db, 'tenants/restaurant_beta/orders/order-beta')));
    await assertFails(getDoc(doc(db, 'tenants/restaurant_beta/members/owner-beta')));
  });

  it('denies access to inactive tenant memberships', async () => {
    const db = signedIn('inactive-alpha', 'inactive@alpha.example');
    await assertFails(getDoc(doc(db, 'tenants/restaurant_alpha')));
    await assertFails(getDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha')));
  });

  it('denies unauthenticated and unverified users', async () => {
    const anonymousDb = testEnv.unauthenticatedContext().firestore();
    const unverifiedDb = signedIn('owner-alpha', 'owner@alpha.example', false);
    await assertFails(getDoc(doc(anonymousDb, 'tenants/restaurant_alpha')));
    await assertFails(getDoc(doc(unverifiedDb, 'tenants/restaurant_alpha')));
  });

  it('denies writes to platform admin records from ordinary restaurant users', async () => {
    const db = signedIn('owner-alpha', 'owner@alpha.example');
    await assertFails(setDoc(doc(db, 'admins/owner-alpha'), {
      uid: 'owner-alpha',
      email: 'owner@alpha.example',
      name: 'Not a platform admin',
      role: 'SUPER_ADMIN',
      createdAt: new Date(),
    }));
  });

  it('blocks cashiers from creating products, voiding orders, or escalating their own role', async () => {
    const db = signedIn('cashier-alpha', 'cashier@alpha.example');

    await assertFails(setDoc(doc(db, 'tenants/restaurant_alpha/products/prod-hack'), {
      id: 'prod-hack',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      categoryId: 'cat-1',
      name: 'Unauthorized Item',
      description: '',
      sku: 'SKU-HACK',
      regularPriceMinor: 10000,
      sellingPriceMinor: 10000,
      costPriceMinor: 5000,
      variations: [],
      addons: [],
      recipe: [],
      isAvailable: true,
      isArchived: false,
      updatedAt: serverTimestamp(),
    }));

    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      status: 'VOIDED',
      kitchenStatus: 'CANCELLED',
      stockReversed: false,
      updatedAt: serverTimestamp(),
    }));

    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/members/cashier-alpha'), {
      role: 'OWNER',
      updatedAt: serverTimestamp(),
    }));
  });

  it('allows kitchen staff to advance kitchenStatus but blocks financial settlement writes', async () => {
    const db = signedIn('kitchen-alpha', 'kitchen@alpha.example');

    await assertSucceeds(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      kitchenStatus: 'PREPARING',
      updatedAt: serverTimestamp(),
    }));

    await assertFails(setDoc(doc(db, 'tenants/restaurant_alpha/paymentLedger/ledger-kitchen'), {
      id: 'ledger-kitchen',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha', 'kitchen-alpha'],
      orderId: 'order-alpha',
      orderNumber: 'ORD-ORDER-ALPHA',
      idempotencyKey: 'kitchen-pay-01',
      method: 'CASH',
      amountMinor: 50000,
      appliedMinor: 50000,
      changeMinor: 0,
      reference: '',
      verificationStatus: 'MANUAL_RECORDED',
      recordedByUid: 'kitchen-alpha',
      recordedByName: 'Kitchen Alpha',
      source: 'COUNTER',
      createdAt: serverTimestamp(),
    }));
  });

  it('rejects client SDK VERIFIED ledger writes, underpaid PAID transitions, and reversals of PAID orders', async () => {
    const db = signedIn('cashier-alpha', 'cashier@alpha.example');

    await assertFails(setDoc(doc(db, 'tenants/restaurant_alpha/paymentLedger/ledger-verified-spoof'), {
      id: 'ledger-verified-spoof',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      orderId: 'order-alpha',
      orderNumber: 'ORD-ORDER-ALPHA',
      idempotencyKey: 'spoof-verified-01',
      method: 'BKASH',
      amountMinor: 50000,
      appliedMinor: 50000,
      changeMinor: 0,
      reference: 'TX-FAKE',
      verificationStatus: 'VERIFIED',
      recordedByUid: 'cashier-alpha',
      recordedByName: 'Cashier Alpha',
      source: 'COUNTER',
      createdAt: serverTimestamp(),
    }));

    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      payments: [{ id: 'p-under', method: 'CASH', amountMinor: 10000 }],
      paidMinor: 10000,
      changeMinor: 0,
      status: 'PAID',
      paymentStatus: 'PAID',
      updatedAt: serverTimestamp(),
    }));

    // Even valid-looking manual tenders and partial settlements are server-only writes.
    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      payments: [{ id: 'p-partial', method: 'CASH', amountMinor: 10000, verificationStatus: 'MANUAL_RECORDED' }],
      paidMinor: 10000,
      changeMinor: 0,
      paymentStatus: 'PARTIALLY_PAID',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      totalMinor: 1,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
      status: 'PAID',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(db, 'tenants/restaurant_alpha/paymentLedger/ledger-manual-client'), {
      id: 'ledger-manual-client', tenantId: 'restaurant_alpha', ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'], orderId: 'order-alpha', orderNumber: 'ORD-ORDER-ALPHA',
      idempotencyKey: 'client-manual-01', method: 'CASH', amountMinor: 10000, appliedMinor: 10000,
      changeMinor: 0, reference: '', verificationStatus: 'MANUAL_RECORDED',
      recordedByUid: 'cashier-alpha', recordedByName: 'Cashier Alpha', source: 'COUNTER', createdAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(db, 'tenants/restaurant_alpha/settlementRequests/client-settlement-01'), {
      id: 'client-settlement-01', tenantId: 'restaurant_alpha', orderId: 'order-alpha',
      idempotencyKey: 'client-settlement-01', addedMinor: 10000, nextStatus: 'OPEN',
      nextPaymentStatus: 'PARTIALLY_PAID', createdAt: serverTimestamp(),
    }));

    const ownerDb = signedIn('owner-alpha', 'owner@alpha.example');
    await assertFails(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/orders/order-paid'), {
      payments: [],
      paidMinor: 0,
      changeMinor: 0,
      status: 'OPEN',
      paymentStatus: 'UNPAID',
      updatedAt: serverTimestamp(),
    }));
  });

  it('enforces append-only immutability on paymentLedger and settlementRequests', async () => {
    const ownerDb = signedIn('owner-alpha', 'owner@alpha.example');
    await assertFails(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/paymentLedger/ledger-1'), {
      verificationStatus: 'VERIFIED',
    }));
    await assertFails(deleteDoc(doc(ownerDb, 'tenants/restaurant_alpha/paymentLedger/ledger-1')));
    await assertFails(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/settlementRequests/settle-seed-01'), {
      addedMinor: 99999,
    }));
    await assertFails(deleteDoc(doc(ownerDb, 'tenants/restaurant_alpha/settlementRequests/settle-seed-01')));
  });

  it('blocks operational catalog writes when a tenant subscription is SUSPENDED', async () => {
    const suspendedDb = signedIn('owner-suspended', 'suspended@example.com');
    await assertSucceeds(getDoc(doc(suspendedDb, 'tenants/restaurant_suspended')));
    await assertFails(setDoc(doc(suspendedDb, 'tenants/restaurant_suspended/products/prod-1'), {
      id: 'prod-1',
      tenantId: 'restaurant_suspended',
      ownerUid: 'owner-suspended',
      memberUids: ['owner-suspended'],
      categoryId: 'cat-1',
      name: 'Blocked Burger',
      description: '',
      sku: 'SKU-BLK',
      regularPriceMinor: 25000,
      sellingPriceMinor: 25000,
      costPriceMinor: 10000,
      variations: [],
      addons: [],
      recipe: [],
      isAvailable: true,
      isArchived: false,
      updatedAt: serverTimestamp(),
    }));
  });

  it('enforces tenant isolation and manager-only access for universal business foundation collections', async () => {
    const ownerDb = signedIn('owner-alpha', 'owner@alpha.example');
    const cashierDb = signedIn('cashier-alpha', 'cashier@alpha.example');
    const otherTenantOwnerDb = signedIn('owner-beta', 'owner@beta.example');

    await assertSucceeds(setDoc(doc(ownerDb, 'tenants/restaurant_alpha/businessProfiles/primary'), {
      id: 'primary',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      name: 'Alpha Creative Services',
      categoryId: null,
      customCategoryName: 'Creative Services',
      businessModel: 'SERVICE',
      currency: 'EUR',
      timezone: 'Asia/Dhaka',
      vatRateBps: 0,
      serviceChargeBps: 0,
      enabledModules: ['billing', 'customers'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/businessProfiles/primary'), {
      currency: 'EUR',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/businessProfiles/primary'), {
      currency: 'BDT',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(ownerDb, 'tenants/restaurant_alpha/businessProfiles/primary'), {
      currency: 'EURO',
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(setDoc(doc(ownerDb, 'tenants/restaurant_alpha/businessCategories/creative-services'), {
      id: 'creative-services',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      name: 'Creative Services',
      description: 'Custom tenant-defined business category',
      isCustom: true,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(setDoc(doc(ownerDb, 'tenants/restaurant_alpha/catalogItems/service-website'), {
      id: 'service-website',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      kind: 'SERVICE',
      categoryId: null,
      name: 'Website Design',
      description: '',
      sku: '',
      unit: 'project',
      sellingPriceMinor: 250000,
      costPriceMinor: null,
      trackStock: false,
      currentStock: null,
      customAttributes: {},
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertSucceeds(getDoc(doc(cashierDb, 'tenants/restaurant_alpha/catalogItems/service-website')));
    await assertFails(setDoc(doc(ownerDb, 'tenants/restaurant_alpha/catalogItems/product-in-service-business'), {
      id: 'product-in-service-business',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha'],
      kind: 'PRODUCT',
      categoryId: null,
      name: 'Not allowed product',
      description: '',
      sku: '',
      unit: 'piece',
      sellingPriceMinor: 100,
      costPriceMinor: null,
      trackStock: false,
      currentStock: null,
      customAttributes: {},
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(cashierDb, 'tenants/restaurant_alpha/catalogItems/cashier-spoof'), {
      id: 'cashier-spoof',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha', 'cashier-alpha'],
      kind: 'PRODUCT',
      categoryId: null,
      name: 'Unauthorized product',
      description: '',
      sku: '',
      unit: 'piece',
      sellingPriceMinor: 100,
      costPriceMinor: null,
      trackStock: false,
      currentStock: null,
      customAttributes: {},
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertFails(getDoc(doc(otherTenantOwnerDb, 'tenants/restaurant_alpha/businessProfiles/primary')));
    await assertFails(setDoc(doc(ownerDb, 'tenants/restaurant_beta/catalogItems/cross-tenant'), {
      id: 'cross-tenant',
      tenantId: 'restaurant_beta',
      ownerUid: 'owner-beta',
      memberUids: ['owner-beta'],
      kind: 'PRODUCT',
      categoryId: null,
      name: 'Cross tenant item',
      description: '',
      sku: '',
      unit: 'piece',
      sellingPriceMinor: 100,
      costPriceMinor: null,
      trackStock: false,
      currentStock: null,
      customAttributes: {},
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertFails(setDoc(doc(ownerDb, 'tenants/restaurant_alpha/catalogItems/invalid-service-stock'), {
      id: 'invalid-service-stock',
      tenantId: 'restaurant_alpha',
      ownerUid: 'owner-alpha',
      memberUids: ['owner-alpha'],
      kind: 'SERVICE',
      categoryId: null,
      name: 'Invalid service stock',
      description: '',
      sku: '',
      unit: 'hour',
      sellingPriceMinor: 100,
      costPriceMinor: null,
      trackStock: true,
      currentStock: 4,
      customAttributes: {},
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
  });

  it('keeps public contactInquiries write-only from anonymous clients', async () => {
    const anonymousDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(anonymousDb, 'contactInquiries/inq-qa-1'), {
      id: 'inq-qa-1',
      name: 'Prospect Owner',
      email: 'prospect@example.com',
      phone: '+8801700000010',
      company: 'Dhaka Bistro',
      topic: 'Demo',
      message: 'Please schedule a walkthrough for our café.',
      createdAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(anonymousDb, 'contactInquiries/inq-qa-1')));
    await assertFails(getDocs(collection(anonymousDb, 'contactInquiries')));
  });

  it('allows atomic permanent Free Plan onboarding and rejects paid-plan selection during registration', async () => {
    const newOwnerDb = signedIn('new-owner', 'new@bistro.example');
    const batch = writeBatch(newOwnerDb);

    batch.set(doc(newOwnerDb, 'tenants/restaurant_gamma'), {
      id: 'restaurant_gamma',
      name: 'Gamma Kitchen',
      ownerUid: 'new-owner',
      ownerName: 'Gamma Owner',
      email: 'new@bistro.example',
      phone: '+8801700000020',
      industryId: 'restaurant-pos',
      address: 'Gulshan, Dhaka',
      currency: 'BDT',
      planId: 'free',
      billingCycle: 'MONTHLY',
      subscriptionStatus: 'ACTIVE',
      trialStartDate: '',
      trialEndDate: '',
      renewalDate: '',
      vatRateBps: 500,
      serviceChargeBps: 0,
      memberUids: ['new-owner'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(newOwnerDb, 'tenants/restaurant_gamma/members/new-owner'), {
      uid: 'new-owner',
      tenantId: 'restaurant_gamma',
      ownerUid: 'new-owner',
      name: 'Gamma Owner',
      email: 'new@bistro.example',
      phone: '+8801700000020',
      role: 'OWNER',
      isActive: true,
      shift: 'Day',
      todayAttendance: 'PRESENT',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(newOwnerDb, 'tenants/restaurant_gamma/categories/cat-main'), {
      id: 'cat-main',
      tenantId: 'restaurant_gamma',
      ownerUid: 'new-owner',
      memberUids: ['new-owner'],
      name: 'Mains',
      sortOrder: 1,
      isActive: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(newOwnerDb, 'tenants/restaurant_gamma/suppliers/sup-seed'), {
      id: 'sup-seed',
      tenantId: 'restaurant_gamma',
      ownerUid: 'new-owner',
      memberUids: ['new-owner'],
      name: 'Dhaka Fresh Foods',
      contactPerson: 'Karim',
      phone: '+8801700000021',
      email: 'supply@example.com',
      address: 'Karwan Bazar',
      outstandingBalanceMinor: 0,
      updatedAt: serverTimestamp(),
    });

    await assertSucceeds(batch.commit());
    const createdTenant = await getDoc(doc(newOwnerDb, 'tenants/restaurant_gamma'));
    assert.equal(createdTenant.data()?.planId, 'free');
    assert.equal(createdTenant.data()?.subscriptionStatus, 'ACTIVE');
    assert.equal(createdTenant.data()?.trialStartDate, '');
    assert.equal(createdTenant.data()?.trialEndDate, '');
    assert.equal(createdTenant.data()?.renewalDate, '');

    const paidAttemptDb = signedIn('paid-attempt', 'paid@bistro.example');
    const paidAttempt = writeBatch(paidAttemptDb);
    paidAttempt.set(doc(paidAttemptDb, 'tenants/restaurant_paid_attempt'), {
      id: 'restaurant_paid_attempt', name: 'Paid Attempt', ownerUid: 'paid-attempt',
      ownerName: 'Paid Owner', email: 'paid@bistro.example', phone: '+8801700000022',
      industryId: 'restaurant-pos', address: 'Dhaka', currency: 'BDT', planId: 'starter',
      billingCycle: 'MONTHLY', subscriptionStatus: 'ACTIVE', trialStartDate: '', trialEndDate: '', renewalDate: '',
      vatRateBps: 500, serviceChargeBps: 0, memberUids: ['paid-attempt'],
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    paidAttempt.set(doc(paidAttemptDb, 'tenants/restaurant_paid_attempt/members/paid-attempt'), {
      uid: 'paid-attempt', tenantId: 'restaurant_paid_attempt', ownerUid: 'paid-attempt',
      name: 'Paid Owner', email: 'paid@bistro.example', phone: '+8801700000022', role: 'OWNER',
      isActive: true, shift: 'Day', todayAttendance: 'PRESENT',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await assertFails(paidAttempt.commit());

    // Post-onboarding: isOnboardingTenantOwner is now false, so further onboarding-only supplier writes are blocked;
    // EXPIRED tenants are likewise blocked from catalog writes and cannot re-trigger isOnboardingTenantOwner.
    const expiredDb = signedIn('owner-expired', 'expired@example.com');
    await assertSucceeds(getDoc(doc(expiredDb, 'tenants/restaurant_expired')));
    await assertFails(setDoc(doc(expiredDb, 'tenants/restaurant_expired/categories/cat-expired'), {
      id: 'cat-expired',
      tenantId: 'restaurant_expired',
      ownerUid: 'owner-expired',
      memberUids: ['owner-expired'],
      name: 'Blocked Category',
      sortOrder: 2,
      isActive: true,
      updatedAt: serverTimestamp(),
    }));
  });

  it('enforces Owner vs Super Admin access, blocks kitchen order creation, and blocks cross-tenant paymentLedger writes', async () => {
    const ownerAlphaDb = signedIn('owner-alpha', 'owner@alpha.example');
    const superAdminDb = signedIn('super-admin-uid', 'hello.bugichugistudio@gmail.com');
    const kitchenDb = signedIn('kitchen-alpha', 'kitchen@alpha.example');

    await assertFails(setDoc(doc(ownerAlphaDb, 'platformConfig/default'), {
      annualDiscountPercent: 50,
      annualDiscountLabel: 'Hacked',
      defaultTrialDays: 60,
      maintenanceMode: true,
      supportEmail: 'attacker@example.com',
    }));

    await assertSucceeds(setDoc(doc(superAdminDb, 'platformConfig/default'), {
      annualDiscountPercent: 20,
      annualDiscountLabel: 'Save up to 20%',
      defaultTrialDays: 14,
      maintenanceMode: false,
      supportEmail: 'hello.bugichugistudio@gmail.com',
    }));
    await assertSucceeds(getDoc(doc(superAdminDb, 'tenants/restaurant_alpha')));
    await assertSucceeds(getDoc(doc(superAdminDb, 'tenants/restaurant_beta')));

    await assertFails(setDoc(doc(kitchenDb, 'tenants/restaurant_alpha/orders/order-kitchen-spoof'), {
      ...buildOrderFixture('order-kitchen-spoof', 'restaurant_alpha', 'owner-alpha', ['owner-alpha', 'cashier-alpha', 'kitchen-alpha']),
      staffId: 'kitchen-alpha',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));

    await assertFails(setDoc(doc(ownerAlphaDb, 'tenants/restaurant_beta/paymentLedger/ledger-cross'), {
      id: 'ledger-cross',
      tenantId: 'restaurant_beta',
      ownerUid: 'owner-beta',
      memberUids: ['owner-beta'],
      orderId: 'order-beta',
      orderNumber: 'ORD-ORDER-BETA',
      idempotencyKey: 'cross-pay-01',
      method: 'CASH',
      amountMinor: 50000,
      appliedMinor: 50000,
      changeMinor: 0,
      reference: '',
      verificationStatus: 'MANUAL_RECORDED',
      recordedByUid: 'owner-alpha',
      recordedByName: 'Alpha Owner',
      source: 'COUNTER',
      createdAt: serverTimestamp(),
    }));
  });
});
