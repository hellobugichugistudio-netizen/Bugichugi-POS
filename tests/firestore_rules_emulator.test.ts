import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const root = path.resolve(process.cwd());
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const functions = fs.readFileSync(path.join(root, 'functions/src/index.ts'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
const vercel = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');

function block(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, 'Missing source marker: ' + startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, 'Missing end marker: ' + endMarker);
  return source.slice(start, end);
}

function baseUrl(host: string): string {
  return host.startsWith('http://') || host.startsWith('https://') ? host : 'http://' + host;
}

type Encoded = Record<string, unknown>;
function encodeValue(value: unknown): Encoded {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (value && typeof value === 'object') return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  throw new Error('Unsupported Firestore fixture value: ' + String(value));
}
function encodeFields(data: Record<string, unknown>): Record<string, Encoded> {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encodeValue(value)]));
}
async function json(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  return text ? JSON.parse(text) as Record<string, unknown> : {};
}

const fsHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'demo-bugichugi-pos';
const emulatorReady = Boolean(fsHost && authHost);

async function authPost(endpoint: string, body: Record<string, unknown>, token?: string) {
  assert.ok(authHost);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const payload = token ? { ...body, idToken: token } : body;
  return fetch(baseUrl(authHost) + '/identitytoolkit.googleapis.com/v1/' + endpoint + '?key=fake-api-key', {
    method: 'POST', headers, body: JSON.stringify(payload),
  });
}
async function verifiedUser(email: string, password: string): Promise<{ token: string; uid: string }> {
  const signup = await authPost('accounts:signUp', { email, password, returnSecureToken: true });
  const created = await json(signup);
  assert.equal(signup.ok, true, 'Auth signup failed: ' + JSON.stringify(created));
  const uid = String(created.localId || '');
  assert.ok(uid, 'Auth emulator did not return a local UID');
  const verify = await authPost('accounts:update', { emailVerified: true, returnSecureToken: true }, String(created.idToken));
  const verified = await json(verify);
  assert.equal(verify.ok, true, 'Auth email verification failed: ' + JSON.stringify(verified));
  return { token: String(verified.idToken), uid };
}
function docUrl(pathname: string): string {
  assert.ok(fsHost);
  return baseUrl(fsHost) + '/v1/projects/' + projectId + '/databases/(default)/documents/' + pathname;
}
async function seed(collection: string, id: string, data: Record<string, unknown>) {
  const response = await fetch(docUrl(collection) + '?documentId=' + encodeURIComponent(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  const result = await json(response);
  assert.equal(response.ok, true, 'Fixture seed failed: ' + JSON.stringify(result));
}
async function commit(token: string, pathName: string, changed: Record<string, unknown>) {
  assert.ok(fsHost);
  const write = {
    update: {
      name: 'projects/' + projectId + '/databases/(default)/documents/' + pathName,
      fields: encodeFields(changed),
    },
    updateMask: { fieldPaths: Object.keys(changed) },
    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
  };
  const response = await fetch(baseUrl(fsHost) + '/v1/projects/' + projectId + '/databases/(default)/documents:commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ writes: [write] }),
  });
  return { response, body: await json(response) };
}
async function get(token: string, pathName: string) {
  const response = await fetch(docUrl(pathName), { headers: { Authorization: 'Bearer ' + token } });
  return { response, body: await json(response) };
}
function member(uid: string, ownerUid: string, tenantId: string, role: string, email: string) {
  return {
    uid, tenantId, ownerUid, name: 'Test ' + role, email, phone: '+8801700000000',
    role, isActive: true, shift: 'Morning', todayAttendance: 'PRESENT',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('Firestore security policy assertions', () => {
  it('keeps default-deny and verified-owner Super Admin bootstrap', () => {
    assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
    assert.match(rules, /request\.auth\.token\.email_verified == true/);
    assert.match(rules, /request\.auth\.token\.email == 'hello\.bugichugistudio@gmail\.com'/);
  });
  it('blocks manager OWNER escalation for members and invitations', () => {
    const members = block(rules, 'match /members/{memberUid}', 'match /categories/{categoryId}');
    const invites = block(rules, 'match /staffInvites/{inviteId}', 'match /tenants/{tenantId}');
    assert.match(members, /existing\(\)\.role != 'OWNER' && incoming\(\)\.role != 'OWNER'/);
    assert.match(invites, /existing\(\)\.role != 'OWNER' && incoming\(\)\.role != 'OWNER'/);
    assert.match(invites, /incoming\(\)\.role != 'OWNER'/);
  });
  it('limits category updates to explicit non-overlapping field groups', () => {
    const categories = block(rules, 'match /categories/{categoryId}', 'match /products/{productId}');
    const update = categories.slice(categories.indexOf('allow update:'), categories.indexOf('allow delete:'));
    assert.match(update, /hasOnly\(\['memberUids', 'invitedEmails', 'updatedAt'\]\)/);
    assert.match(update, /hasOnly\(\['name', 'sortOrder', 'isActive', 'updatedAt'\]\)/);
    assert.equal((update.match(/isTenantManager\(tenantId\)/g) || []).length, 2);
  });
  it('requires full payment before PAID and preserves immutable order totals', () => {
    const orders = block(rules, 'match /orders/{orderId}', 'match /idempotency/{clientUuid}');
    const update = orders.slice(orders.indexOf('allow update:'), orders.indexOf('allow delete:'));
    assert.match(update, /incoming\(\)\.totalMinor == existing\(\)\.totalMinor/);
    assert.match(update, /incoming\(\)\.paidMinor >= existing\(\)\.paidMinor/);
    assert.match(update, /incoming\(\)\.status != 'PAID' \|\| incoming\(\)\.paidMinor >= existing\(\)\.totalMinor/);
  });
  it('uses a development-only CORS fallback and rejects disallowed browser origins', () => {
    assert.match(functions, /return configured\.length > 0 \? configured : DEFAULT_DEV_ORIGINS/);
    assert.doesNotMatch(functions, /Access-Control-Allow-Origin', '\*'/);
    assert.match(functions, /if \(!originAllowed\)\s*\{\s*res\.status\(403\)/);
  });
  it('keeps the legacy local API disabled and security headers configured', () => {
    assert.match(server, /app\.use\('\/api', \(_req, res\) => \{\s*res\.status\(410\)/);
    assert.doesNotMatch(server, /initDatabase|createApiRouter/);
    assert.match(vercel, /X-Content-Type-Options/);
    assert.match(vercel, /Referrer-Policy/);
    assert.match(vercel, /same-origin-allow-popups/);
  });
});

describe('Firestore Emulator authorization integration', () => {
  it(
    'denies OWNER escalation, mixed category writes, underpaid PAID transitions, and cross-tenant reads',
    { skip: emulatorReady ? false : 'Run firebase emulators:exec --only auth,firestore to execute live authorization checks.' },
    async () => {
      const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
      const tenantA = 'sec_tenant_a_' + suffix;
      const tenantB = 'sec_tenant_b_' + suffix;
      const ownerEmail = 'owner-' + suffix + '@example.test';
      const managerEmail = 'manager-' + suffix + '@example.test';
      const ownerAuth = await verifiedUser(ownerEmail, 'Owner-' + suffix + '-Password1!');
      const managerAuth = await verifiedUser(managerEmail, 'Manager-' + suffix + '-Password1!');
      const ownerUid = ownerAuth.uid;
      const managerUid = managerAuth.uid;
      const ownerToken = ownerAuth.token;
      const managerToken = managerAuth.token;
      const now = '2026-01-01T00:00:00.000Z';

      await seed('tenants', tenantA, { subscriptionStatus: 'ACTIVE', ownerUid });
      await seed('tenants', tenantB, { subscriptionStatus: 'ACTIVE', ownerUid: 'other_owner_' + suffix });
      await seed('tenants/' + tenantA + '/members', ownerUid, member(ownerUid, ownerUid, tenantA, 'OWNER', ownerEmail));
      await seed('tenants/' + tenantA + '/members', managerUid, member(managerUid, ownerUid, tenantA, 'MANAGER', managerEmail));
      const categoryId = 'cat_' + suffix;
      await seed('tenants/' + tenantA + '/categories', categoryId, {
        id: categoryId, tenantId: tenantA, ownerUid, memberUids: [ownerUid, managerUid],
        name: 'Original category', sortOrder: 1, isActive: true, updatedAt: now,
      });
      const orderId = 'ord_' + suffix;
      await seed('tenants/' + tenantA + '/orders', orderId, {
        id: orderId, clientUuid: 'client_' + suffix, orderNumber: 'TEST-' + suffix,
        tenantId: tenantA, ownerUid, memberUids: [ownerUid, managerUid],
        orderType: 'TAKEAWAY', guestCount: 1, staffId: managerUid, staffName: 'Test Manager',
        items: [{ productId: 'test_product', name: 'Test item', quantity: 1 }],
        subtotalMinor: 10000, itemDiscountsMinor: 0, billDiscountMinor: 0,
        taxMinor: 0, serviceChargeMinor: 0, totalMinor: 10000, paidMinor: 0, changeMinor: 0,
        payments: [], paymentStatus: 'UNPAID', status: 'OPEN', kitchenStatus: 'PENDING',
        priority: 'NORMAL', notes: '', stockDeducted: false, stockReversed: false,
        createdAt: now, updatedAt: now,
      });
      await seed('tenants/' + tenantB + '/orders', 'private_' + suffix, { id: 'private-order' });

      const ownerEscalation = await commit(managerToken, 'tenants/' + tenantA + '/members/' + ownerUid, { role: 'MANAGER' });
      assert.equal(ownerEscalation.response.status, 403, 'Manager edited OWNER record: ' + JSON.stringify(ownerEscalation.body));
      const selfEscalation = await commit(managerToken, 'tenants/' + tenantA + '/members/' + managerUid, { role: 'OWNER' });
      assert.equal(selfEscalation.response.status, 403, 'Manager promoted self to OWNER: ' + JSON.stringify(selfEscalation.body));
      const mixedCategory = await commit(managerToken, 'tenants/' + tenantA + '/categories/' + categoryId, {
        name: 'Changed category', memberUids: [ownerUid, managerUid],
      });
      assert.equal(mixedCategory.response.status, 403, 'Mixed category field update allowed: ' + JSON.stringify(mixedCategory.body));
      const underpaid = await commit(managerToken, 'tenants/' + tenantA + '/orders/' + orderId, {
        paidMinor: 5000, status: 'PAID', paymentStatus: 'PAID',
      });
      assert.equal(underpaid.response.status, 403, 'Underpaid order marked PAID: ' + JSON.stringify(underpaid.body));
      const crossTenant = await get(managerToken, 'tenants/' + tenantB + '/orders/private_' + suffix);
      assert.equal(crossTenant.response.status, 403, 'Cross-tenant read allowed: ' + JSON.stringify(crossTenant.body));
      const ownerRead = await get(ownerToken, 'tenants/' + tenantA + '/members/' + ownerUid);
      assert.equal(ownerRead.response.ok, true, 'Owner cannot read own member record: ' + JSON.stringify(ownerRead.body));
    }
  );
});
