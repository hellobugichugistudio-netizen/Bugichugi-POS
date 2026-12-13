import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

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

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await Promise.all([
      setDoc(doc(db, 'tenants/restaurant_alpha'), {
        id: 'restaurant_alpha',
        name: 'QA Restaurant Alpha',
        ownerUid: 'owner-alpha',
        subscriptionStatus: 'TRIAL',
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/owner-alpha'), {
        uid: 'owner-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        role: 'OWNER',
        isActive: true,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/cashier-alpha'), {
        uid: 'cashier-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        role: 'CASHIER',
        isActive: true,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/members/inactive-alpha'), {
        uid: 'inactive-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        role: 'CASHIER',
        isActive: false,
      }),
      setDoc(doc(db, 'tenants/restaurant_alpha/orders/order-alpha'), {
        id: 'order-alpha',
        tenantId: 'restaurant_alpha',
        ownerUid: 'owner-alpha',
        memberUids: ['owner-alpha', 'cashier-alpha'],
        status: 'OPEN',
      }),
      setDoc(doc(db, 'tenants/restaurant_beta'), {
        id: 'restaurant_beta',
        name: 'QA Restaurant Beta',
        ownerUid: 'owner-beta',
        subscriptionStatus: 'TRIAL',
      }),
      setDoc(doc(db, 'tenants/restaurant_beta/members/owner-beta'), {
        uid: 'owner-beta',
        tenantId: 'restaurant_beta',
        ownerUid: 'owner-beta',
        role: 'OWNER',
        isActive: true,
      }),
      setDoc(doc(db, 'tenants/restaurant_beta/orders/order-beta'), {
        id: 'order-beta',
        tenantId: 'restaurant_beta',
        ownerUid: 'owner-beta',
        memberUids: ['owner-beta'],
        status: 'OPEN',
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
});
