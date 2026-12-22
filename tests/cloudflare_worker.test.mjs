import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../workers/api/src/index.js';
import { convertRecipeQuantityToIngredientUnit, computeRecipeVersion, roundHalfUpMinor } from '../workers/api/src/recipeCosting.js';

const migrationPaths = [
  new URL('../workers/api/migrations/0001_init.sql', import.meta.url),
  new URL('../workers/api/migrations/0002_auth_workspace_security.sql', import.meta.url),
  new URL('../workers/api/migrations/0003_business_bootstrap_fields.sql', import.meta.url),
  new URL('../workers/api/migrations/0004_business_record_indexes.sql', import.meta.url),
  new URL('../workers/api/migrations/0005_order_kitchen_status.sql', import.meta.url),
  new URL('../workers/api/migrations/0006_order_creation.sql', import.meta.url),
  new URL('../workers/api/migrations/0007_payment_settlement.sql', import.meta.url),
  new URL('../workers/api/migrations/0008_workspace_invitation_owner_role.sql', import.meta.url),
  new URL('../workers/api/migrations/0009_google_oauth_nonces.sql', import.meta.url),
  new URL('../workers/api/migrations/0010_order_history_pagination.sql', import.meta.url),
  new URL('../workers/api/migrations/0011_universal_stock_ledger.sql', import.meta.url),
  new URL('../workers/api/migrations/0012_supplier_payment_idempotency.sql', import.meta.url),
  new URL('../workers/api/migrations/0013_cash_ledger_accounting.sql', import.meta.url),
  new URL('../workers/api/migrations/0014_cash_accounts_daily_closing.sql', import.meta.url),
  new URL('../workers/api/migrations/0015_customer_refund_reconciliation.sql', import.meta.url),
  new URL('../workers/api/migrations/0016_bank_statement_match_uniqueness.sql', import.meta.url),
  new URL('../workers/api/migrations/0017_ai_assistant_usage.sql', import.meta.url),
];

function makeDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  for (const path of migrationPaths) sqlite.exec(readFileSync(path, 'utf8'));
  return {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        first() { return sqlite.prepare(sql).get(...params) ?? null; },
        all() { return { results: sqlite.prepare(sql).all(...params) }; },
        run() {
          const result = sqlite.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes) } };
        },
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    exec(sql, ...params) { return sqlite.prepare(sql).run(...params); },
    close() { sqlite.close(); },
  };
}

function makeEnv(overrides = {}) {
  return {
    DB: makeDatabase(),
    ALLOWED_ORIGINS: 'https://bugichugi-pos-preview.pages.dev',
    ALLOW_PUBLIC_REGISTRATION: 'false',
    DEBUG_ERRORS: 'true',
    ...overrides,
  };
}

async function call(env, path, { method = 'GET', body, token, businessId, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  if (body !== undefined) requestHeaders.set('content-type', 'application/json');
  if (token) requestHeaders.set('authorization', `Bearer ${token}`);
  if (businessId) requestHeaders.set('x-business-id', businessId);
  return worker.fetch(new Request(`https://api.test${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
}

let nextRegistrationTestIp = 1;

async function createAccount(env, email = 'owner@example.com') {
  // Give each synthetic test registration a distinct client IP. The production
  // limiter remains enabled and is tested independently; this avoids coupling
  // unrelated test cases to a shared in-memory IP bucket.
  const testIp = `198.51.100.${nextRegistrationTestIp++}`;
  const response = await call(env, '/api/auth/register', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': testIp },
    body: { email, password: 'Correct-Horse-2026!', displayName: 'Staging Owner', businessName: 'Staging Cafe' },
  });
  assert.equal(response.status, 201);
  const result = await response.json();
  return result;
}

test('health endpoint confirms D1 binding', async () => {
  const env = makeEnv();
  try {
    const response = await call(env, '/health');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, service: 'bugichugi-pos-api', database: 'd1' });
  } finally { env.DB.close(); }
});

test('AI assistant is read-only, tenant-scoped, role-gated and capped at ten questions per day', async () => {
  let modelCalls = 0;
  const env = makeEnv({
    ALLOW_PUBLIC_REGISTRATION: 'true',
    AI: {
      async run(model, input) {
        modelCalls += 1;
        assert.equal(model, '@cf/google/gemma-4-26b-a4b-it');
        assert.equal(input.messages[1].role, 'user');
        assert.equal(input.chat_template_kwargs.enable_thinking, false);
        return { choices: [{ message: { content: 'Your seven-day sales summary is ready.' } }] };
      },
    },
  });
  try {
    const account = await createAccount(env, 'ai-owner@example.com');
    const first = await call(env, '/api/ai/assistant', {
      method: 'POST', token: account.token, businessId: account.business.id,
      body: { message: 'Summarize my recent sales.' },
    });
    assert.equal(first.status, 200);
    const result = await first.json();
    assert.match(result.answer, /seven-day sales summary/i);
    assert.equal(result.usage.usedToday, 1);
    assert.equal(result.usage.remainingToday, 9);
    assert.equal(result.contextScope, 'aggregate_workspace_metrics');

    for (let index = 1; index < 10; index += 1) {
      const response = await call(env, '/api/ai/assistant', {
        method: 'POST', token: account.token, businessId: account.business.id,
        body: { message: 'Give me a short business tip.' },
      });
      assert.equal(response.status, 200);
    }
    const limited = await call(env, '/api/ai/assistant', {
      method: 'POST', token: account.token, businessId: account.business.id,
      body: { message: 'One more question.' },
    });
    assert.equal(limited.status, 429);
    assert.equal(modelCalls, 10);
    const counts = env.DB.prepare('SELECT request_count FROM ai_assistant_usage WHERE business_id=? AND user_id=?')
      .bind(account.business.id, account.user.id).first();
    assert.equal(counts.request_count, 10);
  } finally { env.DB.close(); }
});

test('AI assistant refuses access without the Workers AI binding', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const account = await createAccount(env, 'ai-unconfigured@example.com');
    const response = await call(env, '/api/ai/assistant', {
      method: 'POST', token: account.token, businessId: account.business.id,
      body: { message: 'Help me.' },
    });
    assert.equal(response.status, 503);
  } finally { env.DB.close(); }
});

test('public registration is closed by default', async () => {
  const env = makeEnv();
  try {
    const response = await call(env, '/api/auth/register', {
      method: 'POST',
      body: { email: 'demo@example.com', password: 'Correct-Horse-2026!', displayName: 'Demo', businessName: 'Demo Shop' },
    });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /temporarily closed/i);
  } finally { env.DB.close(); }
});

test('preflight only allows the configured preview origin', async () => {
  const env = makeEnv();
  try {
    const allowed = await call(env, '/api/auth/login', { method: 'OPTIONS', headers: { Origin: 'https://bugichugi-pos-preview.pages.dev' } });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://bugichugi-pos-preview.pages.dev');
    const blocked = await call(env, '/api/auth/login', { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
    assert.equal(blocked.status, 204);
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  } finally { env.DB.close(); }
});

test('QA Pages deployment origins are accepted only when the dedicated QA project is configured', async () => {
  const env = makeEnv({
    ALLOWED_ORIGINS: 'https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev',
  });
  try {
    const previewOrigin = 'https://4d69b2a8.bugichugi-pos-qa-preview.pages.dev';
    const allowed = await call(env, '/api/auth/login', {
      method: 'OPTIONS', headers: { Origin: previewOrigin },
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), previewOrigin);
    const blocked = await call(env, '/api/auth/login', {
      method: 'OPTIONS', headers: { Origin: 'https://4d69b2a8.attacker.pages.dev' },
    });
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  } finally { env.DB.close(); }
});

test('bootstrap sets a session cookie for a generated QA Pages deployment origin', async () => {
  const previewOrigin = 'https://4d69b2a8.bugichugi-pos-qa-preview.pages.dev';
  const env = makeEnv({
    STAGING_BOOTSTRAP_TOKEN: 'one-time-staging-bootstrap-token',
    ALLOWED_ORIGINS: 'https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev',
  });
  try {
    const response = await call(env, '/api/auth/bootstrap', {
      method: 'POST',
      headers: {
        Origin: previewOrigin,
        authorization: 'Bootstrap one-time-staging-bootstrap-token',
      },
      body: {
        email: 'preview-owner@example.com',
        password: 'Correct-Horse-2026!',
        displayName: 'Preview Owner',
        businessName: 'QA Preview Restaurant',
      },
    });
    assert.equal(response.status, 201, await response.clone().text());
    assert.match(response.headers.get('set-cookie') || '', /__Host-bugichugi_pos_session=/);
    const body = await response.json();
    assert.equal(body.token, undefined);
  } finally { env.DB.close(); }
});

test('registration, login, /me, workspace creation and workspace selection work against SQLite D1 contract', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env);
    const login = await call(env, '/api/auth/login', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'Correct-Horse-2026!' },
    });
    assert.equal(login.status, 200);
    const session = await login.json();
    assert.ok(session.token);
    assert.equal(session.expiresAt.length > 0, true);

    const me = await call(env, '/api/auth/me', { token: session.token });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.user.email, 'owner@example.com');
    assert.equal(meBody.business.id, created.business.id);

    const createdWorkspace = await call(env, '/api/workspaces', {
      method: 'POST', token: session.token, body: { name: 'Second Shop', businessType: 'retail' },
    });
    assert.equal(createdWorkspace.status, 201);
    const second = (await createdWorkspace.json()).workspace;

    const selected = await call(env, '/api/workspaces/select', {
      method: 'POST', token: session.token, body: { businessId: second.id },
    });
    assert.equal(selected.status, 200);
    const selectedData = await call(env, '/api/auth/me', { token: session.token, businessId: second.id });
    assert.equal((await selectedData.json()).business.id, second.id);

    const denied = await call(env, '/api/auth/me', { token: session.token, businessId: 'not-a-member-workspace' });
    assert.equal(denied.status, 401);
  } finally { env.DB.close(); }
});

test('POS bootstrap returns an empty tenant snapshot for a new workspace', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env);
    const response = await call(env, '/api/pos/bootstrap', { token: created.token, businessId: created.business.id });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.tenant.id, created.business.id);
    for (const key of ['categories','products','tables','orders','ingredients','movements','suppliers','purchaseOrders','customers','staff','expenses','auditLogs']) {
      assert.deepEqual(data[key], [], key);
    }
  } finally { env.DB.close(); }
});

test('record CRUD is tenant-scoped, role-checked and optimistic-versioned', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env);
    const headers = { token: created.token, businessId: created.business.id };
    const add = await call(env, '/api/records', {
      method: 'POST', ...headers,
      body: { type: 'products', id: 'product-1', data: { name: 'Tea', sellingPriceMinor: 1500, tenantId: 'attacker-tenant' } },
    });
    assert.equal(add.status, 201);
    const record = (await add.json()).record;
    assert.equal(record.tenantId, created.business.id);

    const list = await call(env, '/api/records?type=products', headers);
    assert.equal(list.status, 200);
    assert.equal((await list.json()).records[0].name, 'Tea');

    const update = await call(env, '/api/records', {
      method: 'PATCH', ...headers,
      body: { type: 'products', id: 'product-1', expectedVersion: 1, data: { sellingPriceMinor: 1800 } },
    });
    assert.equal(update.status, 200);
    assert.equal((await update.json()).version, 2);

    const stale = await call(env, '/api/records', {
      method: 'PUT', ...headers,
      body: { type: 'products', id: 'product-1', expectedVersion: 1, data: { name: 'Stale write' } },
    });
    assert.equal(stale.status, 409);

    const remove = await call(env, '/api/records?type=products&id=product-1&expectedVersion=2', {
      method: 'DELETE', ...headers,
    });
    assert.equal(remove.status, 200);
  } finally { env.DB.close(); }
});

test('bank statement matching validates tenant account amount direction date and prevents duplicate ledger links', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'bank-match-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const accountResponse = await call(env, '/api/pos/cash-accounts', {
      method: 'POST', ...auth,
      body: { name: 'Reconciliation Bank', accountType: 'BANK', openingBalanceMinor: 0, idempotencyKey: 'bank-match-account-001' },
    });
    assert.equal(accountResponse.status, 201, await accountResponse.clone().text());
    const account = await accountResponse.json();
    const today = new Date().toISOString().slice(0, 10);
    const ledgerEntry = {
      id: 'bank-ledger-entry-001', tenantId: owner.business.id, entryType: 'EXPENSE',
      direction: 'OUT', amountMinor: 24500, accountId: account.id, method: 'BANK_TRANSFER',
      category: 'OPERATING', description: 'Office supplies', sourceType: 'expenses',
      sourceId: 'expense-source-001', createdAt: new Date().toISOString(),
    };
    const ledgerCreate = await call(env, '/api/records', {
      method: 'POST', ...auth, body: { type: 'cashLedger', id: ledgerEntry.id, data: ledgerEntry },
    });
    assert.equal(ledgerCreate.status, 201, await ledgerCreate.clone().text());

    const makeStatement = async (id, overrides = {}) => {
      const statement = {
        id, tenantId: owner.business.id, accountId: account.id, accountName: account.name,
        transactionDate: today, description: 'Office supplies debit', amountMinor: 24500,
        direction: 'OUT', importBatchId: 'bank-batch-001', importedAt: new Date().toISOString(),
        matchStatus: 'UNMATCHED', ...overrides,
      };
      const response = await call(env, '/api/records', {
        method: 'POST', ...auth, body: { type: 'bankStatementTransactions', id, data: statement },
      });
      assert.equal(response.status, 201, await response.clone().text());
      return statement;
    };

    await makeStatement('bank-statement-001');
    const matched = await call(env, '/api/finance/bank-statement-matches', {
      method: 'POST', ...auth,
      body: { statementTransactionId: 'bank-statement-001', ledgerEntryId: ledgerEntry.id, expectedVersion: 1 },
    });
    assert.equal(matched.status, 200, await matched.clone().text());
    const matchedBody = await matched.json();
    assert.equal(matchedBody.transaction.matchStatus, 'MATCHED');
    assert.equal(matchedBody.transaction.matchedLedgerEntryId, ledgerEntry.id);
    assert.equal(matchedBody.version, 2);

    const spoofMatchedCreate = await call(env, '/api/records', {
      method: 'POST', ...auth,
      body: { type: 'bankStatementTransactions', id: 'bank-statement-spoof', data: {
        id: 'bank-statement-spoof', tenantId: owner.business.id, accountId: account.id,
        transactionDate: today, amountMinor: 24500, direction: 'OUT', importBatchId: 'spoof-batch',
        matchStatus: 'MATCHED', matchedLedgerEntryId: ledgerEntry.id,
      } },
    });
    assert.equal(spoofMatchedCreate.status, 400);

    const deleteMatched = await call(env, '/api/records?type=bankStatementTransactions&id=bank-statement-001&expectedVersion=2', {
      method: 'DELETE', ...auth,
    });
    assert.equal(deleteMatched.status, 409);

    const secondStatement = { ...(await makeStatement('bank-statement-002')), id: 'bank-statement-002' };
    const duplicate = await call(env, '/api/finance/bank-statement-matches', {
      method: 'POST', ...auth,
      body: { statementTransactionId: secondStatement.id, ledgerEntryId: ledgerEntry.id, expectedVersion: 1 },
    });
    assert.equal(duplicate.status, 409);

    const genericUpdate = await call(env, '/api/records', {
      method: 'PUT', ...auth,
      body: { type: 'bankStatementTransactions', id: 'bank-statement-002', expectedVersion: 1, data: { matchStatus: 'MATCHED', matchedLedgerEntryId: ledgerEntry.id } },
    });
    assert.equal(genericUpdate.status, 405);

    const mismatchStatement = await makeStatement('bank-statement-mismatch', { amountMinor: 24501 });
    const mismatch = await call(env, '/api/finance/bank-statement-matches', {
      method: 'POST', ...auth,
      body: { statementTransactionId: mismatchStatement.id, ledgerEntryId: ledgerEntry.id, expectedVersion: 1 },
    });
    assert.equal(mismatch.status, 422);

    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE business_id=? AND action='bank_statement.matched' AND entity_id='bank-statement-001'")
      .bind(owner.business.id).first();
    assert.equal(Number(audit.count), 1);
  } finally {
    env.DB.close();
  }
});


test('bank statement review resolves unmatched rows with audit trail and without changing cash ledger', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'bank-review-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const account = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Review Bank', accountType: 'BANK', openingBalanceMinor: 0, idempotencyKey: 'review-bank-account-001' } })).json();
    const statement = { id: 'bank-review-statement-001', tenantId: owner.business.id, accountId: account.id, accountName: account.name, transactionDate: new Date().toISOString().slice(0, 10), description: 'Monthly bank service fee', amountMinor: 5000, direction: 'OUT', importBatchId: 'review-batch-001', importedAt: new Date().toISOString(), matchStatus: 'UNMATCHED' };
    const created = await call(env, '/api/records', { method: 'POST', ...auth, body: { type: 'bankStatementTransactions', id: statement.id, data: statement } });
    assert.equal(created.status, 201, await created.clone().text());
    const before = await env.DB.prepare("SELECT COUNT(*) AS count FROM business_records WHERE business_id=? AND record_type='cashLedger'").bind(owner.business.id).first();
    const resolved = await call(env, '/api/finance/bank-statement-resolutions', { method: 'POST', ...auth, body: { statementTransactionId: statement.id, expectedVersion: 1, resolution: 'BANK_FEE', reason: 'Monthly bank service fee confirmed' } });
    assert.equal(resolved.status, 200, await resolved.clone().text());
    const result = await resolved.json();
    assert.equal(result.transaction.matchStatus, 'RESOLVED');
    assert.equal(result.transaction.resolution, 'BANK_FEE');
    assert.equal(result.version, 2);
    const duplicate = await call(env, '/api/finance/bank-statement-resolutions', { method: 'POST', ...auth, body: { statementTransactionId: statement.id, expectedVersion: 1, resolution: 'IGNORED', reason: 'Duplicate review attempt' } });
    assert.equal(duplicate.status, 409);
    const after = await env.DB.prepare("SELECT COUNT(*) AS count FROM business_records WHERE business_id=? AND record_type='cashLedger'").bind(owner.business.id).first();
    assert.equal(Number(after.count), Number(before.count));
    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE business_id=? AND action='bank_statement.resolved' AND entity_id=?").bind(owner.business.id, statement.id).first();
    assert.equal(Number(audit.count), 1);
  } finally { env.DB.close(); }
});

test('universal catalog records are mirrored into the POS sales catalog atomically', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env, 'catalog-owner@example.com');
    const headers = { token: created.token, businessId: created.business.id };
    const item = { id: 'universal-service-1', tenantId: created.business.id, ownerUid: created.user.id, memberUids: [created.user.id], kind: 'SERVICE', categoryId: null, name: 'Consultation', description: 'One-hour consultation', sku: 'CONSULT-01', unit: 'hour', sellingPriceMinor: 250000, costPriceMinor: null, trackStock: false, currentStock: null, customAttributes: {}, isActive: true };
    const add = await call(env, '/api/records', { method: 'POST', ...headers, body: { type: 'catalogItems', id: item.id, data: item } });
    assert.equal(add.status, 201);
    const mirror = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id, item.id).first();
    assert.ok(mirror);
    const posProduct = JSON.parse(mirror.data_json);
    assert.equal(posProduct.name, 'Consultation');
    assert.equal(posProduct.sellingPriceMinor, 250000);
    assert.equal(posProduct.isAvailable, true);
    assert.equal(posProduct.sourceUniversalCatalog, true);
    assert.equal(posProduct.universalKind, 'SERVICE');
    const update = await call(env, '/api/records', { method: 'PUT', ...headers, body: { type: 'catalogItems', id: item.id, expectedVersion: 1, data: { ...item, sellingPriceMinor: 275000 } } });
    assert.equal(update.status, 200);
    const updatedMirror = await env.DB.prepare("SELECT data_json,version FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id, item.id).first();
    assert.equal(JSON.parse(updatedMirror.data_json).sellingPriceMinor, 275000);
    assert.equal(updatedMirror.version, 2);
    const sale = await call(env, '/api/pos/orders', { method: 'POST', ...headers, body: {
      clientUuid: 'universal-service-sale-01', orderType: 'TAKEAWAY', tableId: null,
      guestCount: 1, customerId: null, billDiscountMinor: 0, notes: '', priority: 'NORMAL',
      items: [{ productId: item.id, quantity: 1, addonNames: [], itemDiscountMinor: 0 }], payments: [],
    } });
    assert.equal(sale.status, 201, await sale.clone().text());
    const saleResult = await sale.json();
    assert.equal(saleResult.totalMinor, 288750);
    env.DB.exec("UPDATE users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=?", created.user.id);
    const salesCashAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...headers, body: { name: 'Service Sales Cash', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'service-sales-cash-001' } })).json();
    const settlement = await call(env, '/api/payments/settle', { method: 'POST', ...headers, body: {
      tenantId: created.business.id, orderId: saleResult.orderId, idempotencyKey: 'universal-service-payment-01',
      payments: [{ method: 'CASH', amountMinor: 288750, reference: 'TEST-CASH', accountId: salesCashAccount.id }],
    } });
    assert.equal(settlement.status, 200, await settlement.clone().text());
    assert.equal((await settlement.json()).paymentStatus, 'PAID');
    const tracked = { ...item, id: 'universal-stock-1', kind: 'PRODUCT', trackStock: true, currentStock: 12, lowStockThreshold: 5, sku: 'RICE-01', name: 'Rice Bag' };
    const trackedAdd = await call(env, '/api/records', { method: 'POST', ...headers, body: { type: 'catalogItems', id: tracked.id, data: tracked } });
    assert.equal(trackedAdd.status, 201);
    const trackedMirror = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id, tracked.id).first();
    const trackedProduct = JSON.parse(trackedMirror.data_json);
    assert.equal(trackedProduct.trackStock, true);
    assert.equal(trackedProduct.isAvailable, true);
    const openingMovement = await env.DB.prepare("SELECT movement_type,quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=?")
      .bind(created.business.id,tracked.id).first();
    assert.equal(openingMovement.movement_type,'OPENING');
    assert.equal(openingMovement.quantity_delta,12);
    assert.equal(openingMovement.previous_balance,0);
    assert.equal(openingMovement.resulting_balance,12);
    const stockIn = await call(env,'/api/pos/inventory/universal-adjust',{method:'POST',...headers,body:{itemId:tracked.id,movementType:'STOCK_IN',quantity:5,idempotencyKey:'universal-stock-in-0001',reason:'Supplier receipt'}});
    assert.equal(stockIn.status,200,await stockIn.clone().text());
    assert.equal((await stockIn.json()).currentStock,17);
    const duplicateStockIn = await call(env,'/api/pos/inventory/universal-adjust',{method:'POST',...headers,body:{itemId:tracked.id,movementType:'STOCK_IN',quantity:5,idempotencyKey:'universal-stock-in-0001',reason:'Supplier receipt'}});
    assert.equal(duplicateStockIn.status,200);
    assert.equal((await duplicateStockIn.json()).deduplicated,true);
    const stockOut = await call(env,'/api/pos/inventory/universal-adjust',{method:'POST',...headers,body:{itemId:tracked.id,movementType:'STOCK_OUT',quantity:18,idempotencyKey:'universal-stock-out-0001'}});
    assert.equal(stockOut.status,409);
    const updatedStock = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(updatedStock.data_json).currentStock,17);
    const updatedPosMirror = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(updatedPosMirror.data_json).currentStock,17);
    const forbiddenDirectStockWrite = await call(env,'/api/records',{method:'PUT',...headers,body:{type:'catalogItems',id:tracked.id,expectedVersion:2,data:{...tracked,currentStock:99}}});
    assert.equal(forbiddenDirectStockWrite.status,409);

    const universalSale = await call(env,'/api/pos/orders',{method:'POST',...headers,body:{
      clientUuid:'universal-stock-sale-001',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:3,addonNames:[],itemDiscountMinor:0}],
    }});
    assert.equal(universalSale.status,201,await universalSale.clone().text());
    const universalSaleResult=await universalSale.json();
    const afterSale=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(afterSale.data_json).currentStock,14);
    const mirrorAfterSale=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(mirrorAfterSale.data_json).currentStock,14);
    const saleMovement=await env.DB.prepare("SELECT movement_type,quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='SALE'").bind(created.business.id,tracked.id).first();
    assert.equal(saleMovement.movement_type,'SALE');
    assert.equal(saleMovement.quantity_delta,-3);
    assert.equal(saleMovement.previous_balance,17);
    assert.equal(saleMovement.resulting_balance,14);
    const repeatedSale=await call(env,'/api/pos/orders',{method:'POST',...headers,body:{clientUuid:'universal-stock-sale-001',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:3,addonNames:[],itemDiscountMinor:0}]}});
    assert.equal(repeatedSale.status,200);
    assert.equal((await repeatedSale.json()).deduplicated,true);
    const afterRetry=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(afterRetry.data_json).currentStock,14);
    const insufficientSale=await call(env,'/api/pos/orders',{method:'POST',...headers,body:{clientUuid:'universal-stock-sale-002',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:15}]}});
    assert.equal(insufficientSale.status,409);

    const partialRefund=await call(env,`/api/pos/orders/${universalSaleResult.orderId}/refund-void`,{method:'POST',...headers,body:{action:'REFUNDED',reverseStock:true,returnedItems:[{productId:tracked.id,quantity:2}],reason:'Two units returned'}});
    assert.equal(partialRefund.status,200,await partialRefund.clone().text());
    assert.deepEqual((await partialRefund.json()).universalStockRestored,[{productId:tracked.id,quantity:2}]);
    const afterRefund=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(afterRefund.data_json).currentStock,16);
    const refundMovement=await env.DB.prepare("SELECT movement_type,quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='SALE_REVERSAL'").bind(created.business.id,tracked.id).first();
    assert.equal(refundMovement.movement_type,'SALE_REVERSAL');
    assert.equal(refundMovement.quantity_delta,2);
    assert.equal(refundMovement.previous_balance,14);
    assert.equal(refundMovement.resulting_balance,16);
    const duplicateRefund=await call(env,`/api/pos/orders/${universalSaleResult.orderId}/refund-void`,{method:'POST',...headers,body:{action:'REFUNDED',reverseStock:true,returnedItems:[{productId:tracked.id,quantity:2}]}});
    assert.equal(duplicateRefund.status,409);
    const fractionalSale=await call(env,'/api/pos/orders',{method:'POST',...headers,body:{clientUuid:'universal-stock-sale-fractional-001',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:0.75,addonNames:[],itemDiscountMinor:0}]}});
    assert.equal(fractionalSale.status,201,await fractionalSale.clone().text());
    const fractionalSaleResult=await fractionalSale.json();
    const afterFractionalSale=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(afterFractionalSale.data_json).currentStock,15.25);
    const fractionalRetry=await call(env,'/api/pos/orders',{method:'POST',...headers,body:{clientUuid:'universal-stock-sale-fractional-001',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:0.75,addonNames:[],itemDiscountMinor:0}]}});
    assert.equal(fractionalRetry.status,200);
    assert.equal((await fractionalRetry.json()).deduplicated,true);
    const fractionalRefund=await call(env,`/api/pos/orders/${fractionalSaleResult.orderId}/refund-void`,{method:'POST',...headers,body:{action:'REFUNDED',reverseStock:true,returnedItems:[{productId:tracked.id,quantity:0.25}],reason:'Quarter unit returned'}});
    assert.equal(fractionalRefund.status,200,await fractionalRefund.clone().text());
    assert.deepEqual((await fractionalRefund.json()).universalStockRestored,[{productId:tracked.id,quantity:0.25}]);
    const afterFractionalRefund=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(afterFractionalRefund.data_json).currentStock,15.5);
    const fractionalMovement=await env.DB.prepare("SELECT quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='SALE' AND idempotency_key=?").bind(created.business.id,tracked.id,`SALE-${fractionalSaleResult.orderId}-${tracked.id}`).first();
    assert.equal(fractionalMovement.quantity_delta,-0.75);
    assert.equal(fractionalMovement.previous_balance,16);
    assert.equal(fractionalMovement.resulting_balance,15.25);

    const history=await call(env,`/api/pos/inventory/universal-movements?itemId=${tracked.id}`,{token:created.token,businessId:created.business.id});
    assert.equal(history.status,200,await history.clone().text());
    const historyRows=(await history.json()).movements;
    assert.ok(historyRows.some((row)=>row.type==='SALE'));
    assert.ok(historyRows.some((row)=>row.type==='SALE_REVERSAL'));
    const stockOutToZero=await call(env,'/api/pos/inventory/universal-adjust',{method:'POST',...headers,body:{itemId:tracked.id,movementType:'STOCK_OUT',quantity:15.5,idempotencyKey:'universal-stock-zero-0001',reason:'Count correction'}});
    assert.equal(stockOutToZero.status,200,await stockOutToZero.clone().text());
    const zeroMirror=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(created.business.id,tracked.id).first();
    assert.equal(JSON.parse(zeroMirror.data_json).currentStock,0);
    assert.equal(JSON.parse(zeroMirror.data_json).isAvailable,false);
    const zeroStockSale=await call(env,'/api/pos/orders',{method:'POST',...headers,body:{clientUuid:'universal-stock-sale-zero-001',orderType:'TAKEAWAY',items:[{productId:tracked.id,quantity:1}]}});
    assert.equal(zeroStockSale.status,409);
  } finally { env.DB.close(); }
});

test('cashier membership cannot read staff records or write product catalog records', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'manager@example.com');
    const cashier = await createAccount(env, 'cashier@example.com');
    env.DB.exec("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?, 'cashier')", owner.business.id, cashier.user.id);
    const staffRead = await call(env, '/api/records?type=staff', { token: cashier.token, businessId: owner.business.id });
    assert.equal(staffRead.status, 403);
    for (const type of ['expenses', 'cashLedger', 'refunds', 'cashAccounts', 'cashClosings', 'bankStatementTransactions', 'purchaseOrders', 'supplierPayments']) {
      const deniedRead = await call(env, '/api/records?type=' + type, { token: cashier.token, businessId: owner.business.id });
      assert.equal(deniedRead.status, 403, 'cashier must not read ' + type);
    }
    const kitchen = await createAccount(env, 'kitchen-record-reader@example.com');
    env.DB.exec("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?, 'staff')", owner.business.id, kitchen.user.id);
    for (const type of ['customers', 'expenses', 'cashLedger', 'bankStatementTransactions']) {
      const deniedRead = await call(env, '/api/records?type=' + type, { token: kitchen.token, businessId: owner.business.id });
      assert.equal(deniedRead.status, 403, 'kitchen staff must not read ' + type);
    }
    const managerRead = await call(env, '/api/records?type=cashLedger', { token: owner.token, businessId: owner.business.id });
    assert.equal(managerRead.status, 200);
    const productWrite = await call(env, '/api/records', {
      method: 'POST', token: cashier.token, businessId: owner.business.id,
      body: { type: 'products', id: 'forbidden-product', data: { name: 'Forbidden' } },
    });
    assert.equal(productWrite.status, 403);
    const customerWrite = await call(env, '/api/records', {
      method: 'POST', token: cashier.token, businessId: owner.business.id,
      body: { type: 'customers', id: 'cashier-customer', data: { name: 'Walk-in' } },
    });
    assert.equal(customerWrite.status, 201);
    const cashierCustomers = await call(env, '/api/records?type=customers', { token: cashier.token, businessId: owner.business.id });
    assert.equal(cashierCustomers.status, 200);
  } finally { env.DB.close(); }
});

test('login attempts are throttled by IP and email without revealing account existence', async () => {
  const env = makeEnv();
  try {
    for (let i = 0; i < 8; i += 1) {
      const response = await call(env, '/api/auth/login', {
        method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.9' },
        body: { email: 'missing@example.com', password: 'wrong-password' },
      });
      assert.equal(response.status, 401);
      assert.match((await response.json()).error, /incorrect/i);
    }
    const limited = await call(env, '/api/auth/login', {
      method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.9' },
      body: { email: 'missing@example.com', password: 'wrong-password' },
    });
    assert.equal(limited.status, 429);
  } finally { env.DB.close(); }
});

test('password change, token refresh and logout revoke sessions safely', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env);
    const login = await call(env, '/api/auth/login', {
      method: 'POST', body: { email: 'owner@example.com', password: 'Correct-Horse-2026!' },
    });
    const session = await login.json();
    const changed = await call(env, '/api/auth/password/change', {
      method: 'POST', token: session.token,
      body: { currentPassword: 'Correct-Horse-2026!', newPassword: 'New-Strong-Password-2026!' },
    });
    assert.equal(changed.status, 200);
    const oldRegistrationSession = await call(env, '/api/auth/me', { token: created.token });
    assert.equal(oldRegistrationSession.status, 401);

    const refreshed = await call(env, '/api/auth/refresh', { method: 'POST', token: session.token });
    assert.equal(refreshed.status, 200);
    const nextSession = await refreshed.json();
    assert.ok(nextSession.token);
    const oldToken = await call(env, '/api/auth/me', { token: session.token });
    assert.equal(oldToken.status, 401);

    const logout = await call(env, '/api/auth/logout', { method: 'POST', token: nextSession.token });
    assert.equal(logout.status, 200);
    const afterLogout = await call(env, '/api/auth/me', { token: nextSession.token });
    assert.equal(afterLogout.status, 401);
  } finally { env.DB.close(); }
});

test('password recovery remains unavailable until email delivery is configured', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const created = await createAccount(env);
    const response = await call(env, '/api/auth/password/recovery', {
      method: 'POST', token: created.token, body: { email: 'owner@example.com' },
    });
    assert.equal(response.status, 503);
  } finally { env.DB.close(); }
});


test('domain CRUD aliases preserve role gates and tenant ownership', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'domain-owner@example.com');
    const cashier = await createAccount(env, 'domain-cashier@example.com');
    env.DB.exec("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?, 'cashier')", owner.business.id, cashier.user.id);
    const category = await call(env, '/api/pos/categories', {
      method: 'POST', token: owner.token, businessId: owner.business.id, body: { name: 'Hot Drinks', sortOrder: 1 },
    });
    assert.equal(category.status, 201);
    const duplicateCategory = await call(env, '/api/pos/categories', {
      method: 'POST', token: owner.token, businessId: owner.business.id, body: { name: 'hot drinks' },
    });
    assert.equal(duplicateCategory.status, 409);
    const categoryData = await category.json();
    const product = await call(env, '/api/pos/menu', {
      method: 'POST', token: owner.token, businessId: owner.business.id,
      body: { name: 'Milk Tea', categoryId: categoryData.id, sellingPriceMinor: 1800, sku: 'MT001', recipe: [] },
    });
    assert.equal(product.status, 200);
    const duplicateSku = await call(env, '/api/pos/menu', {
      method: 'POST', token: owner.token, businessId: owner.business.id,
      body: { name: 'Milk Tea Copy', categoryId: categoryData.id, sellingPriceMinor: 1800, sku: 'mt001' },
    });
    assert.equal(duplicateSku.status, 409);
    const productId = (await product.json()).id;
    const toggle = await call(env, `/api/pos/menu/${productId}/toggle`, {
      method: 'PATCH', token: owner.token, businessId: owner.business.id, body: { isAvailable: false },
    });
    assert.equal(toggle.status, 200);
    const forbidden = await call(env, '/api/pos/menu', {
      method: 'POST', token: cashier.token, businessId: owner.business.id,
      body: { name: 'Blocked', categoryId: 'x', sellingPriceMinor: 100 },
    });
    assert.equal(forbidden.status, 403);
    const customer = await call(env, '/api/pos/customers', {
      method: 'POST', token: cashier.token, businessId: owner.business.id, body: { name: 'Walk-in', phone: '0123' },
    });
    assert.equal(customer.status, 201);
  } finally { env.DB.close(); }
});


test('business settings update preserves bounded tax and service charge rules', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'settings-owner@example.com');
    const response = await call(env, '/api/pos/settings', {
      method: 'PATCH', token: owner.token, businessId: owner.business.id,
      body: { name: 'Updated Cafe', vatRateBps: 9000, serviceChargeBps: -500, phone: '01700000000' },
    });
    assert.equal(response.status, 200);
    const bootstrap = await call(env, '/api/pos/bootstrap', { token: owner.token, businessId: owner.business.id });
    const bootstrapData = await bootstrap.json();
    const tenant = bootstrapData.tenant;
    assert.equal(tenant.name, 'Updated Cafe');
    assert.equal(tenant.vatRateBps, 3000);
    assert.equal(tenant.serviceChargeBps, 0);
    assert.equal(tenant.phone, '01700000000');
    assert.ok(bootstrapData.auditLogs?.some((entry) => entry.action === 'business.settings.updated'));
  } finally { env.DB.close(); }
});


test('kitchen queue enforces role access and valid status transitions', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'kitchen-owner@example.com');
    env.DB.exec(
      "INSERT INTO orders (id,business_id,order_number,status,currency,subtotal_minor,discount_minor,tax_minor,total_minor,payload_json,created_by,kitchen_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      'order-kitchen-1', owner.business.id, 'ORD-10001', 'open', 'BDT', 1000, 0, 0, 1000,
      JSON.stringify({ id: 'order-kitchen-1', status: 'OPEN', kitchenStatus: 'PENDING', items: [] }),
      owner.user.id, 'PENDING',
    );
    const queue = await call(env, '/api/pos/kitchen/orders', { token: owner.token, businessId: owner.business.id });
    assert.equal(queue.status, 200);
    assert.equal((await queue.json()).orders[0].kitchenStatus, 'PENDING');

    const invalid = await call(env, '/api/pos/orders/order-kitchen-1/kitchen-status', {
      method: 'PATCH', token: owner.token, businessId: owner.business.id, body: { kitchenStatus: 'SERVED' },
    });
    assert.equal(invalid.status, 409);

    for (const kitchenStatus of ['PREPARING','READY','SERVED']) {
      const update = await call(env, '/api/pos/orders/order-kitchen-1/kitchen-status', {
        method: 'PATCH', token: owner.token, businessId: owner.business.id, body: { kitchenStatus },
      });
      assert.equal(update.status, 200, kitchenStatus);
    }
    const repeated = await call(env, '/api/pos/orders/order-kitchen-1/kitchen-status', {
      method: 'PATCH', token: owner.token, businessId: owner.business.id, body: { kitchenStatus: 'SERVED' },
    });
    assert.equal((await repeated.json()).deduplicated, true);
    const after = await call(env, '/api/pos/kitchen/orders', { token: owner.token, businessId: owner.business.id });
    assert.equal((await after.json()).orders.length, 0);
  } finally { env.DB.close(); }
});


test('Worker recipe costing reuses the existing unit conversion and rounding engine', () => {
  const conversion = convertRecipeQuantityToIngredientUnit(1, 'kg', 'g');
  assert.equal(conversion.ok, true);
  assert.equal(conversion.convertedQuantity, 1000);
  assert.equal(roundHalfUpMinor(1.5), 2);
  assert.equal(roundHalfUpMinor(1.4), 1);
  assert.match(computeRecipeVersion([{ ingredientId: 'flour-1', quantity: 1, unit: 'kg' }]), /^rv_/);
});


test('order creation is server-priced, idempotent and atomic across stock and table occupancy', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'order-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const categoryResponse = await call(env, '/api/pos/categories', {
      method: 'POST', ...auth, body: { name: 'Beverages' },
    });
    const category = await categoryResponse.json();
    const ingredientResponse = await call(env, '/api/pos/inventory/ingredients', {
      method: 'POST', ...auth,
      body: { name: 'Milk', unit: 'ml', currentStock: 1000, minStockLevel: 100, costPerUnitMinor: 2 },
    });
    const ingredient = await ingredientResponse.json();
    const productResponse = await call(env, '/api/pos/menu', {
      method: 'POST', ...auth,
      body: {
        name: 'Milk Tea', categoryId: category.id, sellingPriceMinor: 2500, sku: 'TEA-01',
        recipe: [{ ingredientId: ingredient.id, ingredientName: 'Milk', unit: 'ml', quantity: 100 }],
      },
    });
    const product = await productResponse.json();
    const tableResponse = await call(env, '/api/pos/tables', {
      method: 'POST', ...auth, body: { tableNumber: 'T-01', capacity: 4 },
    });
    const table = await tableResponse.json();

    const orderBody = {
      clientUuid: 'offline-order-001', orderType: 'DINE_IN', tableId: table.id, guestCount: 2,
      items: [{ productId: product.id, quantity: 2, addonNames: [], itemDiscountMinor: 0 }],
      payments: [{ method: 'CASH', amountMinor: 5000 }],
    };
    const created = await call(env, '/api/pos/orders', { method: 'POST', ...auth, body: orderBody });
    const createdText = await created.text();
    assert.equal(created.status, 201, createdText);
    const result = JSON.parse(createdText);
    assert.equal(result.paymentStatus, 'UNPAID');
    assert.equal(result.totalMinor, 5500);
    assert.equal(result.deduplicated, false);

    const stock = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id, ingredient.id).first();
    assert.equal(JSON.parse(stock.data_json).currentStock, 800);
    const tableRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='tables' AND id=?")
      .bind(owner.business.id, table.id).first();
    assert.equal(JSON.parse(tableRow.data_json).status, 'OCCUPIED');
    assert.equal(JSON.parse(tableRow.data_json).activeOrderId, result.orderId);

    const repeated = await call(env, '/api/pos/orders', { method: 'POST', ...auth, body: orderBody });
    assert.equal(repeated.status, 200);
    assert.equal((await repeated.json()).deduplicated, true);
    const stockAfterRetry = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id, ingredient.id).first();
    assert.equal(JSON.parse(stockAfterRetry.data_json).currentStock, 800);

    const conflictingTable = await call(env, '/api/pos/orders', {
      method: 'POST', ...auth,
      body: { ...orderBody, clientUuid: 'offline-order-002' },
    });
    assert.equal(conflictingTable.status, 409);
    const orderCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM orders WHERE business_id=?")
      .bind(owner.business.id).first();
    assert.equal(Number(orderCount.count), 1);
  } finally { env.DB.close(); }
});


test('payment settlement enforces verified identity, partial/full payment, cash change and idempotency', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'payments-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const cashAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'POS Cash Drawer', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'pos-cash-account-001' } })).json();
    const walletAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Merchant Wallet', accountType: 'MOBILE_WALLET', openingBalanceMinor: 0, idempotencyKey: 'pos-wallet-account-001' } })).json();
    const bankAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Settlement Bank', accountType: 'BANK', openingBalanceMinor: 0, idempotencyKey: 'pos-bank-account-001' } })).json();
    const category = await (await call(env, '/api/pos/categories', { method: 'POST', ...auth, body: { name: 'Meals' } })).json();
    const customer = await (await call(env, '/api/pos/customers', { method: 'POST', ...auth, body: { name: 'Loyal Customer' } })).json();
    const table = await (await call(env, '/api/pos/tables', { method: 'POST', ...auth, body: { tableNumber: 'P-01' } })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth, body: { name: 'Rice Bowl', categoryId: category.id, sellingPriceMinor: 2500, recipe: [] },
    })).json();
    const orderResponse = await call(env, '/api/pos/orders', {
      method: 'POST', ...auth,
      body: { clientUuid: 'settle-order-001', orderType: 'DINE_IN', tableId: table.id, customerId: customer.id, items: [{ productId: product.id, quantity: 2 }] },
    });
    assert.equal(orderResponse.status, 201);
    const order = await orderResponse.json();
    const requestBody = {
      tenantId: owner.business.id, orderId: order.orderId, idempotencyKey: 'settle-key-001',
      payments: [{ method: 'BKASH', amountMinor: 1000, reference: 'TX-001', accountId: walletAccount.id }],
    };
    const unverified = await call(env, '/api/payments/settle', { method: 'POST', ...auth, body: requestBody });
    assert.equal(unverified.status, 403);
    env.DB.exec("UPDATE users SET email_verified_at = ? WHERE id = ?", '2026-12-20T00:00:00.000Z', owner.user.id);

    const partial = await call(env, `/api/pos/orders/${order.orderId}/settle`, { method: 'POST', ...auth, body: { idempotencyKey: requestBody.idempotencyKey, payments: requestBody.payments } });
    assert.equal(partial.status, 200, await partial.clone().text());
    const partialData = await partial.json();
    assert.equal(partialData.paymentStatus, 'PARTIALLY_PAID');
    assert.equal(partialData.paidMinor, 1000);

    const duplicate = await call(env, `/api/pos/orders/${order.orderId}/settle`, { method: 'POST', ...auth, body: { idempotencyKey: requestBody.idempotencyKey, payments: requestBody.payments } });
    assert.equal((await duplicate.json()).deduplicated, true);
    const conflict = await call(env, '/api/payments/settle', {
      method: 'POST', ...auth, body: { ...requestBody, payments: [{ method: 'BKASH', amountMinor: 2000, reference: 'TX-002', accountId: walletAccount.id }] },
    });
    assert.equal(conflict.status, 409);

    const overDigital = await call(env, '/api/payments/settle', {
      method: 'POST', ...auth,
      body: { ...requestBody, idempotencyKey: 'settle-key-002', payments: [{ method: 'CARD', amountMinor: 5000, accountId: bankAccount.id }] },
    });
    assert.equal(overDigital.status, 400);

    const finalPayment = await call(env, '/api/sync', {
      method: 'POST', ...auth,
      body: { type: 'SETTLE_ORDER', clientUuid: 'settle-queue-003', payload: { orderId: order.orderId, idempotencyKey: 'settle-key-003', payments: [{ method: 'CASH', amountMinor: 5000, accountId: cashAccount.id }] } },
    });
    assert.equal(finalPayment.status, 200, await finalPayment.clone().text());
    const finalData = await finalPayment.json();
    assert.equal(finalData.status, 'PAID');
    assert.equal(finalData.paymentStatus, 'PAID');
    assert.equal(finalData.changeMinor, 500);

    const ledger = await call(env, `/api/orders/${order.orderId}/payments`, auth);
    const ledgerData = await ledger.json();
    assert.equal(ledgerData.payments.length, 2);
    assert.equal(ledgerData.payments[1].appliedMinor, 4500);
    assert.equal(ledgerData.payments[1].changeMinor, 500);
    assert.equal(ledgerData.payments[0].status, 'manual_recorded');
    const cashCollections = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='cashLedger' AND json_extract(data_json,'$.entryType')='SALE_COLLECTION' ORDER BY created_at")
      .bind(owner.business.id).all();
    assert.equal(cashCollections.results.length, 2);
    const collectionRows = cashCollections.results.map((row) => JSON.parse(row.data_json));
    assert.deepEqual(collectionRows.map((entry) => entry.amountMinor).sort((a,b)=>a-b), [1000,4500]);
    assert.ok(collectionRows.some((entry) => entry.accountId === walletAccount.id && entry.method === 'BKASH'));
    assert.ok(collectionRows.some((entry) => entry.accountId === cashAccount.id && entry.method === 'CASH'));
    assert.ok(collectionRows.every((entry) => entry.orderId === order.orderId));

    const tableRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='tables' AND id=?")
      .bind(owner.business.id,table.id).first();
    assert.equal(JSON.parse(tableRow.data_json).status, 'AVAILABLE');
    const orderRow = await env.DB.prepare("SELECT paid_minor,change_minor,payment_status FROM orders WHERE business_id=? AND id=?")
      .bind(owner.business.id,order.orderId).first();
    assert.equal(orderRow.paid_minor, 6000);
    assert.equal(orderRow.change_minor, 500);
    assert.equal(orderRow.payment_status, 'PAID');
  } finally { env.DB.close(); }
});


test('offline sync replay idempotently creates orders and advances kitchen status', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'sync-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const category = await (await call(env, '/api/pos/categories', { method: 'POST', ...auth, body: { name: 'Snacks' } })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth, body: { name: 'Samosa', categoryId: category.id, sellingPriceMinor: 1200, recipe: [] },
    })).json();
    const createPayload = {
      tenantId: owner.business.id, orderType: 'TAKEAWAY', billDiscountMinor: 0,
      items: [{ productId: product.id, quantity: 1, addonNames: [], itemDiscountMinor: 0 }],
    };
    const created = await call(env, '/api/sync', {
      method: 'POST', ...auth,
      body: { type: 'CREATE_ORDER', clientUuid: 'sync-order-001', payload: createPayload },
    });
    assert.equal(created.status, 201, await created.clone().text());
    const createdData = await created.json();
    const repeatedCreate = await call(env, '/api/sync', {
      method: 'POST', ...auth,
      body: { type: 'CREATE_ORDER', clientUuid: 'sync-order-001', payload: createPayload },
    });
    const repeatedData = await repeatedCreate.json();
    assert.equal(repeatedData.orderId, createdData.orderId);
    assert.equal(repeatedData.deduplicated, true);

    const kitchen = await call(env, '/api/sync', {
      method: 'POST', ...auth,
      body: { type: 'UPDATE_KITCHEN_STATUS', clientUuid: 'kds-sync-001', payload: { orderId: createdData.orderId, kitchenStatus: 'PREPARING' } },
    });
    assert.equal(kitchen.status, 200);
    assert.equal((await kitchen.json()).kitchenStatus, 'PREPARING');
    const repeatedKitchen = await call(env, '/api/sync', {
      method: 'POST', ...auth,
      body: { type: 'UPDATE_KITCHEN_STATUS', clientUuid: 'kds-sync-001', payload: { orderId: createdData.orderId, kitchenStatus: 'PREPARING' } },
    });
    assert.equal((await repeatedKitchen.json()).deduplicated, true);
  } finally { env.DB.close(); }
});


test('inventory adjustments and table transfers are tenant-scoped, audited and atomic', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'inventory-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const ingredientResponse = await call(env, '/api/pos/inventory/ingredients', {
      method: 'POST', ...auth,
      body: { name: 'Flour', unit: 'kg', currentStock: 10, minStockLevel: 2, costPerUnitMinor: 12000 },
    });
    assert.equal(ingredientResponse.status, 201);
    const ingredient = await ingredientResponse.json();

    const adjusted = await call(env, '/api/pos/inventory/adjust', {
      method: 'POST', ...auth,
      body: { ingredientId: ingredient.id, type: 'STOCK_OUT', quantity: 1.25, reason: 'Kitchen prep' },
    });
    assert.equal(adjusted.status, 200, await adjusted.clone().text());
    assert.equal((await adjusted.json()).currentStock, 8.75);
    const stock = await env.DB.prepare("SELECT data_json,version FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id,ingredient.id).first();
    assert.equal(JSON.parse(stock.data_json).currentStock, 8.75);
    assert.equal(Number(stock.version), 2);
    const movement = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='movements'")
      .bind(owner.business.id).first();
    assert.equal(JSON.parse(movement.data_json).quantityDelta, -1.25);

    const source = await (await call(env, '/api/pos/tables', {
      method: 'POST', ...auth, body: { tableNumber: 'A-01' },
    })).json();
    const target = await (await call(env, '/api/pos/tables', {
      method: 'POST', ...auth, body: { tableNumber: 'A-02' },
    })).json();
    const category = await (await call(env, '/api/pos/categories', {
      method: 'POST', ...auth, body: { name: 'Main' },
    })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth, body: { name: 'Tea', categoryId: category.id, sellingPriceMinor: 1000, recipe: [] },
    })).json();
    const orderResponse = await call(env, '/api/pos/orders', {
      method: 'POST', ...auth,
      body: { clientUuid: 'table-transfer-order-1', orderType: 'DINE_IN', tableId: source.id, guestCount: 3, items: [{ productId: product.id, quantity: 1 }] },
    });
    assert.equal(orderResponse.status, 201, await orderResponse.clone().text());
    const order = await orderResponse.json();
    const transfer = await call(env, '/api/pos/tables/transfer', {
      method: 'POST', ...auth, body: { fromTableId: source.id, toTableId: target.id },
    });
    assert.equal(transfer.status, 200, await transfer.clone().text());
    const rows = await env.DB.prepare("SELECT id,data_json FROM business_records WHERE business_id=? AND record_type='tables' AND id IN (?,?)")
      .bind(owner.business.id,source.id,target.id).all();
    const tableMap = new Map(rows.results.map(row => [row.id,JSON.parse(row.data_json)]));
    assert.equal(tableMap.get(source.id).status, 'AVAILABLE');
    assert.equal(tableMap.get(source.id).activeOrderId, null);
    assert.equal(tableMap.get(target.id).status, 'OCCUPIED');
    assert.equal(tableMap.get(target.id).guestCount, 3);
    assert.equal(tableMap.get(target.id).activeOrderId, order.orderId);

    const unavailable = await call(env, '/api/pos/tables/transfer', {
      method: 'POST', ...auth, body: { fromTableId: source.id, toTableId: target.id },
    });
    assert.equal(unavailable.status, 409);
  } finally { env.DB.close(); }
});


test('inactive workspace memberships are rejected before tenant-scoped handlers run', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'active-owner@example.com');
    const other = await createAccount(env, 'inactive-member@example.com');
    env.DB.exec(
      "INSERT INTO memberships (business_id,user_id,role,is_active) VALUES (?,?,?,0)",
      owner.business.id, other.user.id, 'cashier',
    );
    const response = await call(env, '/api/pos/bootstrap', {
      token: other.token, businessId: owner.business.id,
    });
    assert.equal(response.status, 401);
  } finally { env.DB.close(); }
});


test('supplier payment and purchase order receive/return update stock, balances and audit atomically', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'purchase-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const cashAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Supplier Bank', accountType: 'BANK', openingBalanceMinor: 0, idempotencyKey: 'supplier-account-test-001' } })).json();
    const ingredient = await (await call(env, '/api/pos/inventory/ingredients', {
      method: 'POST', ...auth, body: { name: 'Rice', unit: 'kg', currentStock: 5, minStockLevel: 1, costPerUnitMinor: 10000 },
    })).json();
    const supplier = await (await call(env, '/api/pos/suppliers', {
      method: 'POST', ...auth, body: { name: 'Rice Supplier' },
    })).json();
    const purchase = await call(env, '/api/pos/purchase-orders', {
      method: 'POST', ...auth,
      body: { supplierId: supplier.id, items: [{ ingredientId: ingredient.id, quantity: 2, unitCostMinor: 500 }] },
    });
    assert.equal(purchase.status, 201, await purchase.clone().text());
    const po = await purchase.json();
    assert.equal(po.totalMinor, 1000);

    const received = await call(env, `/api/pos/purchase-orders/${po.id}/receive`, { method: 'POST', ...auth });
    assert.equal(received.status, 200, await received.clone().text());
    assert.equal((await received.json()).status, 'RECEIVED');
    const duplicateReceive = await call(env, `/api/pos/purchase-orders/${po.id}/receive`, { method: 'POST', ...auth });
    assert.equal(duplicateReceive.status, 409);

    let ingredientRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id,ingredient.id).first();
    assert.equal(JSON.parse(ingredientRow.data_json).currentStock, 7);
    let supplierRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='suppliers' AND id=?")
      .bind(owner.business.id,supplier.id).first();
    assert.equal(JSON.parse(supplierRow.data_json).outstandingBalanceMinor, 1000);

    const supplierPayment = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, {
      method: 'POST', ...auth, body: { amountMinor: 400, accountId: cashAccount.id, idempotencyKey: 'supplier-pay-0001', method: 'BANK_TRANSFER', reference: 'TXN-001' },
    });
    assert.equal(supplierPayment.status, 200);
    assert.equal((await supplierPayment.json()).outstandingBalanceMinor, 600);
    const paymentRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='supplierPayments' AND json_extract(data_json,'$.idempotencyKey')=?")
      .bind(owner.business.id,'supplier-pay-0001').first();
    assert.ok(paymentRow);
    assert.equal(JSON.parse(paymentRow.data_json).allocations[0].amountMinor,400);
    const paidOrderRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='purchaseOrders' AND id=?")
      .bind(owner.business.id,po.id).first();
    assert.equal(JSON.parse(paidOrderRow.data_json).paidMinor,400);
    const duplicatePayment = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, {
      method: 'POST', ...auth, body: { amountMinor: 400, accountId: cashAccount.id, idempotencyKey: 'supplier-pay-0001', method: 'BANK_TRANSFER' },
    });
    assert.equal(duplicatePayment.status,200);
    assert.equal((await duplicatePayment.json()).duplicate,true);
    const reusedPaymentReference = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, {
      method: 'POST', ...auth, body: { amountMinor: 500, accountId: cashAccount.id, idempotencyKey: 'supplier-pay-0001', method: 'BANK_TRANSFER' },
    });
    assert.equal(reusedPaymentReference.status,409);
    const overPayment = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, {
      method: 'POST', ...auth, body: { amountMinor: 601, accountId: cashAccount.id, idempotencyKey: 'supplier-pay-over-01' },
    });
    assert.equal(overPayment.status,409);

    const returned = await call(env, `/api/pos/purchase-orders/${po.id}/return`, { method: 'POST', ...auth });
    assert.equal(returned.status, 200, await returned.clone().text());
    assert.equal((await returned.json()).status, 'RETURNED');
    const duplicateReturn = await call(env, `/api/pos/purchase-orders/${po.id}/return`, { method: 'POST', ...auth });
    assert.equal(duplicateReturn.status, 409);

    ingredientRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id,ingredient.id).first();
    assert.equal(JSON.parse(ingredientRow.data_json).currentStock, 5);
    supplierRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='suppliers' AND id=?")
      .bind(owner.business.id,supplier.id).first();
    assert.equal(JSON.parse(supplierRow.data_json).outstandingBalanceMinor, 0);
    assert.equal(JSON.parse(supplierRow.data_json).creditBalanceMinor,400);
    const returnedPoRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='purchaseOrders' AND id=?")
      .bind(owner.business.id,po.id).first();
    assert.equal(JSON.parse(returnedPoRow.data_json).paidMinor,400);
    const movements = await env.DB.prepare("SELECT COUNT(*) AS count FROM business_records WHERE business_id=? AND record_type='movements'")
      .bind(owner.business.id).first();
    assert.equal(Number(movements.count), 2);

    const catalogItem={id:'purchase-universal-product',tenantId:owner.business.id,ownerUid:owner.user.id,memberUids:[owner.user.id],kind:'PRODUCT',categoryId:null,name:'Rice Bag',description:'',sku:'RICE-PO-01',unit:'kg',sellingPriceMinor:1200,costPriceMinor:300,trackStock:true,currentStock:8,lowStockThreshold:2,customAttributes:{},isActive:true};
    const catalogCreated=await call(env,'/api/records',{method:'POST',...auth,body:{type:'catalogItems',id:catalogItem.id,data:catalogItem}});
    assert.equal(catalogCreated.status,201,await catalogCreated.clone().text());
    const catalogItemTwo={...catalogItem,id:'purchase-universal-product-two',name:'Cooking Oil',sku:'OIL-PO-02',currentStock:3};
    const catalogCreatedTwo=await call(env,'/api/records',{method:'POST',...auth,body:{type:'catalogItems',id:catalogItemTwo.id,data:catalogItemTwo}});
    assert.equal(catalogCreatedTwo.status,201,await catalogCreatedTwo.clone().text());
    const universalPurchase=await call(env,'/api/pos/purchase-orders',{method:'POST',...auth,body:{supplierId:supplier.id,items:[{catalogItemId:catalogItem.id,quantity:2.5,unitCostMinor:300},{catalogItemId:catalogItemTwo.id,quantity:1,unitCostMinor:200}]}});
    assert.equal(universalPurchase.status,201,await universalPurchase.clone().text());
    const universalPo=await universalPurchase.json();
    assert.equal(universalPo.totalMinor,950);
    const universalReceived=await call(env,'/api/pos/purchase-orders/'+universalPo.id+'/receive',{method:'POST',...auth});
    assert.equal(universalReceived.status,200,await universalReceived.clone().text());
    assert.equal((await universalReceived.json()).movementsCreated,2);
    let catalogRow=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(owner.business.id,catalogItem.id).first();
    assert.equal(JSON.parse(catalogRow.data_json).currentStock,10.5);
    let posMirror=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(owner.business.id,catalogItem.id).first();
    assert.equal(JSON.parse(posMirror.data_json).currentStock,10.5);
    let universalMovement=await env.DB.prepare("SELECT movement_type,quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='STOCK_IN'").bind(owner.business.id,catalogItem.id).first();
    assert.equal(universalMovement.quantity_delta,2.5);
    assert.equal(universalMovement.previous_balance,8);
    assert.equal(universalMovement.resulting_balance,10.5);
    const secondProductRow=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(owner.business.id,catalogItemTwo.id).first();
    assert.equal(JSON.parse(secondProductRow.data_json).currentStock,4);
    const secondMovement=await env.DB.prepare("SELECT quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='STOCK_IN'").bind(owner.business.id,catalogItemTwo.id).first();
    assert.equal(secondMovement.quantity_delta,1);
    assert.equal(secondMovement.previous_balance,3);
    assert.equal(secondMovement.resulting_balance,4);
    const universalReturned=await call(env,'/api/pos/purchase-orders/'+universalPo.id+'/return',{method:'POST',...auth});
    assert.equal(universalReturned.status,200,await universalReturned.clone().text());
    catalogRow=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(owner.business.id,catalogItem.id).first();
    assert.equal(JSON.parse(catalogRow.data_json).currentStock,8);
    universalMovement=await env.DB.prepare("SELECT movement_type,quantity_delta,previous_balance,resulting_balance FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='STOCK_OUT'").bind(owner.business.id,catalogItem.id).first();
    assert.equal(universalMovement.quantity_delta,-2.5);
    assert.equal(universalMovement.previous_balance,10.5);
    assert.equal(universalMovement.resulting_balance,8);
    const secondReturnedRow=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(owner.business.id,catalogItemTwo.id).first();
    assert.equal(JSON.parse(secondReturnedRow.data_json).currentStock,3);
    supplierRow=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='suppliers' AND id=?").bind(owner.business.id,supplier.id).first();
    assert.equal(JSON.parse(supplierRow.data_json).outstandingBalanceMinor,0);
  } finally { env.DB.close(); }
});


test('refund/void enforces manager permissions, reverses frozen stock once and releases the table', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'refund-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const category = await (await call(env, '/api/pos/categories', {
      method: 'POST', ...auth, body: { name: 'Meals' },
    })).json();
    const ingredient = await (await call(env, '/api/pos/inventory/ingredients', {
      method: 'POST', ...auth, body: { name: 'Rice', unit: 'kg', currentStock: 5, minStockLevel: 1, costPerUnitMinor: 1000 },
    })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth,
      body: { name: 'Rice Bowl', categoryId: category.id, sellingPriceMinor: 1500, recipe: [{ ingredientId: ingredient.id, ingredientName: 'Rice', unit: 'kg', quantity: 1 }] },
    })).json();
    const table = await (await call(env, '/api/pos/tables', {
      method: 'POST', ...auth, body: { tableNumber: 'R-01' },
    })).json();
    const created = await call(env, '/api/pos/orders', {
      method: 'POST', ...auth,
      body: { clientUuid: 'refund-order-001', orderType: 'DINE_IN', tableId: table.id, guestCount: 2, items: [{ productId: product.id, quantity: 2 }] },
    });
    assert.equal(created.status, 201, await created.clone().text());
    const order = await created.json();

    const stockBefore = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id,ingredient.id).first();
    assert.equal(JSON.parse(stockBefore.data_json).currentStock, 3);
    const cashier = await createAccount(env, 'refund-cashier@example.com');
    env.DB.exec("INSERT INTO memberships (business_id,user_id,role) VALUES (?,?,?)", owner.business.id, cashier.user.id, 'cashier');
    const denied = await call(env, `/api/pos/orders/${order.orderId}/refund-void`, {
      method: 'POST', token: cashier.token, businessId: owner.business.id, body: { action: 'REFUNDED', reverseStock: true },
    });
    assert.equal(denied.status, 403);

    const refunded = await call(env, `/api/pos/orders/${order.orderId}/refund-void`, {
      method: 'POST', ...auth, body: { action: 'REFUNDED', reverseStock: true, reason: 'Customer return' },
    });
    assert.equal(refunded.status, 200, await refunded.clone().text());
    assert.deepEqual(await refunded.json(), { ok: true, status: 'REFUNDED', stockReversed: true });

    const stockAfter = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='ingredients' AND id=?")
      .bind(owner.business.id,ingredient.id).first();
    assert.equal(JSON.parse(stockAfter.data_json).currentStock, 5);
    const tableAfter = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='tables' AND id=?")
      .bind(owner.business.id,table.id).first();
    assert.equal(JSON.parse(tableAfter.data_json).status, 'AVAILABLE');
    const orderAfter = await env.DB.prepare("SELECT status,kitchen_status,payload_json FROM orders WHERE business_id=? AND id=?")
      .bind(owner.business.id,order.orderId).first();
    assert.equal(orderAfter.status, 'refunded');
    assert.equal(orderAfter.kitchen_status, 'CANCELLED');
    assert.equal(JSON.parse(orderAfter.payload_json).stockReversed, true);
    const duplicate = await call(env, `/api/pos/orders/${order.orderId}/refund-void`, {
      method: 'POST', ...auth, body: { action: 'REFUNDED', reverseStock: true },
    });
    assert.equal(duplicate.status, 409);
  } finally { env.DB.close(); }
});


test('staff invitations are tenant-scoped, email-bound and require verified identity before acceptance', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'staff-owner@example.com');
    const member = await createAccount(env, 'kitchen-member@example.com');
    const ownerAuth = { token: owner.token, businessId: owner.business.id };
    const invited = await call(env, '/api/pos/staff', {
      method: 'POST', ...ownerAuth,
      body: { name: 'Kitchen Teammate', email: 'kitchen-member@example.com', role: 'KITCHEN_STAFF', shift: 'Evening' },
    });
    assert.equal(invited.status, 201, await invited.clone().text());
    const invite = await invited.json();
    assert.ok(invite.inviteToken);
    const storedInvite = await env.DB.prepare("SELECT token_hash,email,role FROM workspace_invitations WHERE business_id=?")
      .bind(owner.business.id).first();
    assert.notEqual(storedInvite.token_hash, invite.inviteToken);
    assert.equal(storedInvite.role, 'staff');

    const unverified = await call(env, '/api/workspaces/invitations/accept', {
      method: 'POST', token: member.token, businessId: member.business.id, body: { inviteToken: invite.inviteToken },
    });
    assert.equal(unverified.status, 403);
    env.DB.exec("UPDATE users SET email_verified_at=? WHERE id=?", '2026-12-20T00:00:00.000Z', member.user.id);

    const accepted = await call(env, '/api/workspaces/invitations/accept', {
      method: 'POST', token: member.token, businessId: member.business.id, body: { inviteToken: invite.inviteToken },
    });
    assert.equal(accepted.status, 200, await accepted.clone().text());
    assert.equal((await accepted.json()).role, 'STAFF');

    const selected = await call(env, '/api/workspaces/select', {
      method: 'POST', token: member.token, body: { businessId: owner.business.id },
    });
    assert.equal(selected.status, 200);
    const me = await call(env, '/api/auth/me', { token: member.token, businessId: owner.business.id });
    assert.equal((await me.json()).business.role, 'KITCHEN_STAFF');

    const roster = await call(env, '/api/pos/bootstrap', ownerAuth);
    const staff = (await roster.json()).staff;
    assert.equal(staff.some(person => person.email === 'kitchen-member@example.com' && person.role === 'KITCHEN_STAFF'), true);

    const duplicate = await call(env, '/api/workspaces/invitations/accept', {
      method: 'POST', token: member.token, businessId: member.business.id, body: { inviteToken: invite.inviteToken },
    });
    assert.equal(duplicate.status, 404);

    const ownerInvite = await call(env, '/api/pos/staff', {
      method: 'POST', ...ownerAuth,
      body: { name: 'Second Owner', email: 'second-owner@example.com', role: 'OWNER' },
    });
    assert.equal(ownerInvite.status, 201, await ownerInvite.clone().text());
    const secondOwner = await createAccount(env, 'second-owner@example.com');
    env.DB.exec("UPDATE users SET email_verified_at=? WHERE id=?", '2026-12-20T00:00:00.000Z', secondOwner.user.id);
    const ownerAccepted = await call(env, '/api/workspaces/invitations/accept', {
      method: 'POST', token: secondOwner.token, businessId: secondOwner.business.id,
      body: { inviteToken: (await ownerInvite.json()).inviteToken },
    });
    assert.equal(ownerAccepted.status, 200, await ownerAccepted.clone().text());
    const ownerRole = await call(env, '/api/auth/me', { token: secondOwner.token, businessId: owner.business.id });
    assert.equal((await ownerRole.json()).business.role, 'OWNER');

    const managerCannotInviteOwner = await call(env, '/api/pos/staff', {
      method: 'POST', token: member.token, businessId: owner.business.id,
      body: { name: 'Third Owner', email: 'third-owner@example.com', role: 'OWNER' },
    });
    assert.equal(managerCannotInviteOwner.status, 403);

    const adminInvite = await call(env, '/api/pos/staff', {
      method: 'POST', ...ownerAuth,
      body: { name: 'Workspace Admin', email: 'workspace-admin@example.com', role: 'ADMIN' },
    });
    assert.equal(adminInvite.status, 201, await adminInvite.clone().text());
    const adminUser = await createAccount(env, 'workspace-admin@example.com');
    env.DB.exec("UPDATE users SET email_verified_at=? WHERE id=?", '2026-12-20T00:00:00.000Z', adminUser.user.id);
    const adminAccepted = await call(env, '/api/workspaces/invitations/accept', {
      method: 'POST', token: adminUser.token, businessId: adminUser.business.id,
      body: { inviteToken: (await adminInvite.json()).inviteToken },
    });
    assert.equal(adminAccepted.status, 200);
    const adminSelected = await call(env, '/api/workspaces/select', {
      method: 'POST', token: adminUser.token, body: { businessId: owner.business.id },
    });
    assert.equal(adminSelected.status, 200);
    const adminMe = await call(env, '/api/auth/me', { token: adminUser.token, businessId: owner.business.id });
    assert.equal((await adminMe.json()).business.role, 'ADMIN');

    const adminCanInviteManager = await call(env, '/api/pos/staff', {
      method: 'POST', token: adminUser.token, businessId: owner.business.id,
      body: { name: 'Another Manager', email: 'another-manager@example.com', role: 'MANAGER' },
    });
    assert.equal(adminCanInviteManager.status, 201, await adminCanInviteManager.clone().text());
  } finally { env.DB.close(); }
});


test('private staging bootstrap creates only the first owner and leaves public registration disabled', async () => {
  const env = makeEnv({ STAGING_BOOTSTRAP_TOKEN: 'one-time-staging-bootstrap-token' });
  try {
    const denied = await call(env, '/api/auth/bootstrap', {
      method: 'POST', body: { email: 'first-owner@example.com', password: 'Correct-Horse-2026!', displayName: 'First Owner', businessName: 'Staging Shop' },
    });
    assert.equal(denied.status, 403);
    const created = await call(env, '/api/auth/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bootstrap one-time-staging-bootstrap-token' },
      body: { email: 'first-owner@example.com', password: 'Correct-Horse-2026!', displayName: 'First Owner', businessName: 'Staging Shop' },
    });
    assert.equal(created.status, 201, await created.clone().text());
    const result = await created.json();
    assert.ok(result.token);
    assert.equal(result.emailVerified, false);
    const user = await env.DB.prepare("SELECT email_verified_at FROM users WHERE id=?").bind(result.user.id).first();
    assert.equal(user.email_verified_at, null);

    const repeated = await call(env, '/api/auth/bootstrap', {
      method: 'POST',
      headers: { authorization: 'Bootstrap one-time-staging-bootstrap-token' },
      body: { email: 'second-owner@example.com', password: 'Correct-Horse-2026!', displayName: 'Second Owner', businessName: 'Another Shop' },
    });
    assert.equal(repeated.status, 409);
    const publicRegistration = await call(env, '/api/auth/register', {
      method: 'POST', body: { email: 'public@example.com', password: 'Correct-Horse-2026!', displayName: 'Public', businessName: 'Public Shop' },
    });
    assert.equal(publicRegistration.status, 403);
  } finally { env.DB.close(); }
});


test('Google authentication fails closed when the staging OAuth client is missing or credential is malformed', async () => {
  const unconfigured = makeEnv();
  try {
    const response = await call(unconfigured, '/api/auth/google', {
      method: 'POST', body: { credential: 'not-a-jwt' },
    });
    assert.equal(response.status, 503);
  } finally { unconfigured.DB.close(); }

  const configured = makeEnv({ GOOGLE_CLIENT_ID: 'staging-client.apps.googleusercontent.com' });
  try {
    const response = await call(configured, '/api/auth/google', {
      method: 'POST', body: { credential: 'not-a-jwt' },
    });
    assert.equal(response.status, 401);
    const counts = await configured.DB.prepare("SELECT COUNT(*) AS count FROM users").first();
    assert.equal(Number(counts.count), 0);
  } finally { configured.DB.close(); }
});


test('Google OIDC verifies the signed ID token, accepts an email-matched invite and consumes its nonce once', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true', GOOGLE_CLIENT_ID: 'staging-client.apps.googleusercontent.com' });
  const originalFetch = globalThis.fetch;
  try {
    const owner = await createAccount(env, 'google-invite-owner@example.com');
    const inviteResponse = await call(env, '/api/pos/staff', {
      method: 'POST', token: owner.token, businessId: owner.business.id,
      body: { name: 'Google Cashier', email: 'google-cashier@example.com', role: 'CASHIER' },
    });
    assert.equal(inviteResponse.status, 201, await inviteResponse.clone().text());

    const nonceResponse = await call(env, '/api/auth/google/nonce', { method: 'POST' });
    assert.equal(nonceResponse.status, 200);
    const nonce = (await nonceResponse.json()).nonce;

    const pair = await crypto.subtle.generateKey({
      name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: Uint8Array.from([1, 0, 1]), hash: 'SHA-256',
    }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    jwk.kid = 'unit-test-google-key';
    jwk.alg = 'RS256';
    jwk.use = 'sig';
    globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });

    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const header = encode({ alg: 'RS256', typ: 'JWT', kid: jwk.kid });
    const now = Math.floor(Date.now() / 1000);
    const payload = encode({
      iss: 'https://accounts.google.com', aud: 'staging-client.apps.googleusercontent.com',
      sub: 'google-subject-001', email: 'google-cashier@example.com', email_verified: true,
      name: 'Google Cashier', iat: now, exp: now + 300, nonce,
    });
    const signingInput = `${header}.${payload}`;
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(signingInput));
    const credential = `${signingInput}.${Buffer.from(signature).toString('base64url')}`;

    env.ALLOW_PUBLIC_REGISTRATION = 'false';
    const login = await call(env, '/api/auth/google', {
      method: 'POST', body: { credential, nonce, emailHint: 'google-cashier@example.com' },
    });
    assert.equal(login.status, 200, await login.clone().text());
    const session = await login.json();
    assert.equal(session.emailVerified, true);
    assert.equal(session.business.id, owner.business.id);
    assert.equal(session.business.role, 'CASHIER');

    const me = await call(env, '/api/auth/me', { token: session.token, businessId: owner.business.id });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, 'google-cashier@example.com');

    const replay = await call(env, '/api/auth/google', {
      method: 'POST', body: { credential, nonce, emailHint: 'google-cashier@example.com' },
    });
    assert.equal(replay.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
    env.DB.close();
  }
});


test('browser sessions use HttpOnly same-origin cookies and reject cross-origin state changes', async () => {
  const origin = 'https://bugichugi-pos-preview.pages.dev';
  const env = makeEnv({
    ALLOW_PUBLIC_REGISTRATION: 'true',
    ALLOWED_ORIGINS: origin,
  });
  try {
    const register = await worker.fetch(new Request('https://api.example.test/api/auth/register', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'cookie-owner@example.com', password: 'Cookie-Session-2026!',
        displayName: 'Cookie Owner', businessName: 'Cookie Test Workspace',
      }),
    }), env);
    assert.equal(register.status, 201, await register.clone().text());
    const setCookie = register.headers.get('set-cookie') || '';
    assert.match(setCookie, /__Host-bugichugi_pos_session=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /SameSite=Lax/);
    const loginPayload = await register.json();
    assert.equal(Object.hasOwn(loginPayload, 'token'), false);
    const cookie = setCookie.split(';')[0];

    const me = await worker.fetch(new Request('https://api.example.test/api/auth/me', {
      headers: { cookie },
    }), env);
    assert.equal(me.status, 200);

    const allowedMutation = await worker.fetch(new Request('https://api.example.test/api/pos/categories', {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json', 'x-business-id': loginPayload.business.id },
      body: JSON.stringify({ name: 'Cookie Category' }),
    }), env);
    assert.equal(allowedMutation.status, 201, await allowedMutation.clone().text());

    const csrfMutation = await worker.fetch(new Request('https://api.example.test/api/pos/categories', {
      method: 'POST',
      headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json', 'x-business-id': loginPayload.business.id },
      body: JSON.stringify({ name: 'Cross Origin Category' }),
    }), env);
    assert.equal(csrfMutation.status, 401);

    const logout = await worker.fetch(new Request('https://api.example.test/api/auth/logout', {
      method: 'POST', headers: { cookie, origin, 'x-business-id': loginPayload.business.id },
    }), env);
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie') || '', /Max-Age=0/);
    const afterLogout = await worker.fetch(new Request('https://api.example.test/api/auth/me', { headers: { cookie } }), env);
    assert.equal(afterLogout.status, 401);
  } finally { env.DB.close(); }
});


test('catalog backup and restore remain tenant-scoped and never modify orders or payments', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'backup-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const category = await (await call(env, '/api/pos/categories', {
      method: 'POST', ...auth, body: { name: 'Original Category' },
    })).json();
    const ingredient = await (await call(env, '/api/pos/inventory/ingredients', {
      method: 'POST', ...auth, body: { name: 'Flour', unit: 'kg', currentStock: 4, minStockLevel: 1, costPerUnitMinor: 2000 },
    })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth, body: { name: 'Bread', categoryId: category.id, sellingPriceMinor: 500, recipe: [{ ingredientId: ingredient.id, quantity: 0.1, unit: 'kg' }] },
    })).json();
    const table = await (await call(env, '/api/pos/tables', {
      method: 'POST', ...auth, body: { tableNumber: 'B-01' },
    })).json();

    const backupResponse = await call(env, '/api/pos/backup-catalog', auth);
    assert.equal(backupResponse.status, 200);
    const backup = await backupResponse.json();
    assert.equal(backup.data.categories.length, 1);
    assert.equal(backup.data.ingredients.length, 1);
    assert.equal(backup.data.products.length, 1);
    assert.equal(backup.data.tables.length, 1);

    const altered = {
      ...backup,
      data: {
        ...backup.data,
        categories: [{ ...backup.data.categories[0], name: 'Restored Category' }],
        tables: [...backup.data.tables, { id: 'restore_table_001', tableNumber: 'B-02', status: 'AVAILABLE', guestCount: 0 }],
      },
    };
    const restored = await call(env, '/api/pos/restore-catalog', { method: 'POST', ...auth, body: altered });
    assert.equal(restored.status, 200, await restored.clone().text());
    assert.equal((await restored.json()).ordersAndPaymentsUntouched, true);

    const after = await (await call(env, '/api/pos/backup-catalog', auth)).json();
    assert.equal(after.data.categories.find(item => item.id === category.id).name, 'Restored Category');
    assert.equal(after.data.products.some(item => item.id === product.id), true);
    assert.equal(after.data.ingredients.some(item => item.id === ingredient.id), true);
    assert.equal(after.data.tables.length, 2);

    const repeated = await call(env, '/api/pos/restore-catalog', { method: 'POST', ...auth, body: altered });
    assert.equal(repeated.status, 200);
    const afterRepeated = await (await call(env, '/api/pos/backup-catalog', auth)).json();
    assert.equal(afterRepeated.data.tables.length, 2);

    const crossTenant = await call(env, '/api/pos/restore-catalog', {
      method: 'POST', ...auth, body: { ...altered, tenantId: 'another-workspace' },
    });
    assert.equal(crossTenant.status, 403);
    const orderCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM orders WHERE business_id=?").bind(owner.business.id).first();
    const paymentCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM payment_ledger WHERE business_id=?").bind(owner.business.id).first();
    assert.equal(Number(orderCount.count), 0);
    assert.equal(Number(paymentCount.count), 0);
  } finally { env.DB.close(); }
});


test('POS bootstrap includes tenant settings, discounts, taxes and only the current user preferences', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'bootstrap-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const records = [
      ['businessProfiles', 'primary', { displayName: 'Workspace Profile' }],
      ['businessCategories', 'business_cat_1', { name: 'Dine In' }],
      ['catalogCategories', 'catalog_cat_1', { name: 'Hot Drinks' }],
      ['catalogItems', 'catalog_item_1', { name: 'Tea' }],
      ['customFieldDefinitions', 'custom_field_1', { label: 'Table Reference' }],
      ['discounts', 'discount_1', { name: 'Lunch Discount', amountMinor: 100 }],
      ['taxes', 'tax_1', { name: 'VAT', rateBps: 500 }],
      ['userPreferences', 'prefs_owner', { userId: owner.user.id, density: 'compact' }],
    ];
    for (const [type, id, data] of records) {
      const response = await call(env, '/api/records', {
        method: 'POST', ...auth, body: { type, id, data },
      });
      assert.equal(response.status, 201, `${type}: ${await response.clone().text()}`);
    }

    const otherPreference = await call(env, '/api/records', {
      method: 'POST', ...auth,
      body: { type: 'userPreferences', id: 'prefs_other', data: { userId: 'another-user', density: 'comfortable' } },
    });
    assert.equal(otherPreference.status, 403);

    const preferenceList = await call(env, '/api/records?type=userPreferences', auth);
    assert.equal((await preferenceList.json()).records.length, 1);

    const response = await call(env, '/api/pos/bootstrap', auth);
    assert.equal(response.status, 200);
    const snapshot = await response.json();
    assert.equal(snapshot.businessProfiles.some(item => item.id === 'primary'), true);
    assert.equal(snapshot.businessCategories.some(item => item.id === 'business_cat_1'), true);
    assert.equal(snapshot.catalogCategories.some(item => item.id === 'catalog_cat_1'), true);
    assert.equal(snapshot.catalogItems.some(item => item.id === 'catalog_item_1'), true);
    assert.equal(snapshot.customFieldDefinitions.some(item => item.id === 'custom_field_1'), true);
    assert.equal(snapshot.discounts.some(item => item.id === 'discount_1'), true);
    assert.equal(snapshot.taxes.some(item => item.id === 'tax_1'), true);
    assert.equal(snapshot.userPreferences.some(item => item.id === 'prefs_owner'), true);
    assert.equal(snapshot.userPreferences.some(item => item.id === 'prefs_other'), false);
  } finally { env.DB.close(); }
});


test('financial order history is paginated, date-bounded and tenant-isolated', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'report-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const category = await (await call(env, '/api/pos/categories', {
      method: 'POST', ...auth, body: { name: 'Report Category' },
    })).json();
    const product = await (await call(env, '/api/pos/menu', {
      method: 'POST', ...auth,
      body: { name: 'Report Item', categoryId: category.id, sellingPriceMinor: 1500, recipe: [] },
    })).json();
    const from = new Date(Date.now() - 60_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    for (let index = 1; index <= 3; index += 1) {
      const created = await call(env, '/api/pos/orders', {
        method: 'POST', ...auth,
        body: {
          clientUuid: `report-order-${index}`, tenantId: owner.business.id,
          orderType: 'TAKEAWAY', items: [{ productId: product.id, quantity: 1, addonNames: [], itemDiscountMinor: 0 }],
        },
      });
      assert.equal(created.status, 201, await created.clone().text());
    }

    const first = await call(env, `/api/pos/orders?limit=2&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, auth);
    assert.equal(first.status, 200);
    const firstPage = await first.json();
    assert.equal(firstPage.orders.length, 2);
    assert.equal(firstPage.hasMore, true);
    assert.ok(firstPage.nextCursor);

    const second = await call(env, `/api/pos/orders?limit=2&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&cursor=${encodeURIComponent(firstPage.nextCursor)}`, auth);
    const secondPage = await second.json();
    assert.equal(secondPage.orders.length, 1);
    assert.equal(secondPage.hasMore, false);
    assert.equal(new Set([...firstPage.orders, ...secondPage.orders].map(order => order.id)).size, 3);

    const other = await createAccount(env, 'report-other@example.com');
    const isolated = await call(env, '/api/pos/orders?limit=10', {
      token: other.token, businessId: other.business.id,
    });
    assert.equal(isolated.status, 200);
    assert.deepEqual((await isolated.json()).orders, []);
    const invalidLimit = await call(env, '/api/pos/orders?limit=501', auth);
    assert.equal(invalidLimit.status, 400);
  } finally { env.DB.close(); }
});


test('order creation stays within D1 bind and batch limits with many distinct products and ingredients', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'large-order-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const cashAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Bulk Sales Cash', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'bulk-sales-cash-001' } })).json();
    const items = [];
    for (let index = 0; index < 40; index += 1) {
      const ingredientId = `bulk-ingredient-${index}`;
      const productId = `bulk-product-${index}`;
      await env.DB.prepare("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?, 'ingredients', ?)")
        .bind(ingredientId,owner.business.id,JSON.stringify({
          id:ingredientId,tenantId:owner.business.id,name:`Ingredient ${index}`,unit:'g',
          currentStock:100,minStockLevel:0,costPerUnitMinor:1,
        })).run();
      await env.DB.prepare("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?, 'products', ?)")
        .bind(productId,owner.business.id,JSON.stringify({
          id:productId,tenantId:owner.business.id,name:`Product ${index}`,
          sellingPriceMinor:1000,costPriceMinor:0,isAvailable:true,
          recipe:[{ingredientId,ingredientName:`Ingredient ${index}`,quantity:1,unit:'g'}],
        })).run();
      items.push({productId,quantity:1,addonNames:[],itemDiscountMinor:0});
    }
    const created = await call(env, '/api/pos/orders', {
      method:'POST', ...auth,
      body:{clientUuid:'bulk-order-001',tenantId:owner.business.id,orderType:'TAKEAWAY',items},
    });
    assert.equal(created.status,201,await created.clone().text());
    const data=await created.json();
    assert.equal(data.totalMinor,42000); // 40,000 subtotal plus the 5% workspace VAT.
    const deductions=await env.DB.prepare("SELECT COUNT(*) AS count FROM order_inventory_deductions WHERE business_id=? AND order_id=?")
      .bind(owner.business.id,data.orderId).first();
    assert.equal(Number(deductions.count),40);
    const stock=await env.DB.prepare("SELECT CAST(json_extract(data_json,'$.currentStock') AS REAL) AS quantity FROM business_records WHERE business_id=? AND record_type='ingredients' AND id='bulk-ingredient-0'")
      .bind(owner.business.id).first();
    assert.equal(Number(stock.quantity),99);

    await env.DB.prepare("UPDATE users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=?").bind(owner.user.id).run();
    const settled = await call(env, '/api/payments/settle', {
      method:'POST', ...auth,
      body:{
        tenantId:owner.business.id,orderId:data.orderId,idempotencyKey:'bulk-settle-001',
        payments:[{method:'CASH',amountMinor:42000,accountId:cashAccount.id}],
      },
    });
    assert.equal(settled.status,200,await settled.clone().text());
    const settlement=await settled.json();
    assert.equal(settlement.paidMinor,42000);
    assert.equal(settlement.paymentStatus,'PAID');
  } finally { env.DB.close(); }
});


test('supplier payments allocate FIFO across multiple received purchase orders without crossing workspaces', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'supplier-fifo-owner@example.com');
    const other = await createAccount(env, 'supplier-fifo-other@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const account = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'FIFO Cash', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'fifo-account-open-001' } })).json();
    const otherAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', token: other.token, businessId: other.business.id, body: { name: 'Other Cash', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'fifo-account-other-001' } })).json();
    const supplier = await (await call(env, '/api/pos/suppliers', { method: 'POST', ...auth, body: { name: 'FIFO Supplier' } })).json();
    const product = { id: 'fifo-stock-item', tenantId: owner.business.id, ownerUid: owner.user.id, memberUids: [owner.user.id], kind: 'PRODUCT', categoryId: null, name: 'FIFO Stock', description: '', sku: 'FIFO-01', unit: 'piece', sellingPriceMinor: 2000, costPriceMinor: 500, trackStock: true, currentStock: 0, lowStockThreshold: 1, customAttributes: {}, isActive: true };
    const createdProduct = await call(env, '/api/records', { method: 'POST', ...auth, body: { type: 'catalogItems', id: product.id, data: product } });
    assert.equal(createdProduct.status, 201, await createdProduct.clone().text());
    const createPO = async (quantity, unitCostMinor) => {
      const response = await call(env, '/api/pos/purchase-orders', { method: 'POST', ...auth, body: { supplierId: supplier.id, items: [{ catalogItemId: product.id, quantity, unitCostMinor }] } });
      assert.equal(response.status, 201, await response.clone().text());
      return response.json();
    };
    const first = await createPO(2, 500);
    await new Promise((resolve) => setTimeout(resolve, 10)); // Keep createdAt ordering deterministic for FIFO allocation.
    const second = await createPO(1, 500);
    for (const po of [first, second]) {
      const received = await call(env, `/api/pos/purchase-orders/${po.id}/receive`, { method: 'POST', ...auth });
      assert.equal(received.status, 200, await received.clone().text());
    }
    const paid = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, { method: 'POST', ...auth, body: { amountMinor: 1200, accountId: account.id, idempotencyKey: 'supplier-fifo-pay-001', method: 'CASH' } });
    assert.equal(paid.status, 200, await paid.clone().text());
    const payment = await paid.json();
    assert.equal(payment.outstandingBalanceMinor, 300);
    assert.deepEqual(payment.allocations.map(item => item.amountMinor), [1000, 200]);
    const ledger = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='cashLedger' AND json_extract(data_json,'$.sourceId')=?")
      .bind(owner.business.id, payment.paymentId).first();
    assert.ok(ledger);
    const cashEntry = JSON.parse(ledger.data_json);
    assert.equal(cashEntry.entryType, 'SUPPLIER_PAYMENT');
    assert.equal(cashEntry.direction, 'OUT');
    assert.equal(cashEntry.amountMinor, 1200);
    assert.equal(cashEntry.sourceType, 'supplierPayments');
    const rows = await env.DB.prepare("SELECT id,data_json FROM business_records WHERE business_id=? AND record_type='purchaseOrders' AND id IN (?,?) ORDER BY json_extract(data_json,'$.createdAt') ASC,id ASC")
      .bind(owner.business.id, first.id, second.id).all();
    const amounts = new Map(rows.results.map(row => [row.id, JSON.parse(row.data_json).paidMinor]));
    assert.equal(amounts.get(first.id), 1000);
    assert.equal(amounts.get(second.id), 200);
    const foreignAttempt = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, { method: 'POST', token: other.token, businessId: other.business.id, body: { amountMinor: 1, accountId: otherAccount.id, idempotencyKey: 'supplier-fifo-foreign-01', method: 'CASH' } });
    assert.equal(foreignAttempt.status, 404);
  } finally {
    env.DB.close();
  }
});


test('purchase returns create supplier credit that is automatically reconciled against a future receipt', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'supplier-credit-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const cashAccount = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Credit Cash', accountType: 'CASH', openingBalanceMinor: 0, idempotencyKey: 'supplier-credit-account-001' } })).json();
    const supplier = await (await call(env, '/api/pos/suppliers', { method: 'POST', ...auth, body: { name: 'Credit Supplier' } })).json();
    const product = { id: 'credit-stock-item', tenantId: owner.business.id, ownerUid: owner.user.id, memberUids: [owner.user.id], kind: 'PRODUCT', categoryId: null, name: 'Credit Stock', description: '', sku: 'CREDIT-01', unit: 'piece', sellingPriceMinor: 2000, costPriceMinor: 500, trackStock: true, currentStock: 0, lowStockThreshold: 1, customAttributes: {}, isActive: true };
    const createdProduct = await call(env, '/api/records', { method: 'POST', ...auth, body: { type: 'catalogItems', id: product.id, data: product } });
    assert.equal(createdProduct.status, 201, await createdProduct.clone().text());
    const createPO = async (key) => {
      const response = await call(env, '/api/pos/purchase-orders', { method: 'POST', ...auth, body: { supplierId: supplier.id, items: [{ catalogItemId: product.id, quantity: 2, unitCostMinor: 500 }] } });
      assert.equal(response.status, 201, await response.clone().text());
      return response.json();
    };
    const first = await createPO('first');
    const firstReceipt = await call(env, `/api/pos/purchase-orders/${first.id}/receive`, { method: 'POST', ...auth });
    assert.equal(firstReceipt.status, 200, await firstReceipt.clone().text());
    const payment = await call(env, `/api/pos/suppliers/${supplier.id}/pay`, { method: 'POST', ...auth, body: { amountMinor: 600, accountId: cashAccount.id, idempotencyKey: 'supplier-credit-pay-001', method: 'CASH' } });
    assert.equal(payment.status, 200, await payment.clone().text());
    const returned = await call(env, `/api/pos/purchase-orders/${first.id}/return`, { method: 'POST', ...auth });
    assert.equal(returned.status, 200, await returned.clone().text());
    const afterReturn = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='suppliers' AND id=?").bind(owner.business.id, supplier.id).first();
    const supplierAfterReturn = JSON.parse(afterReturn.data_json);
    assert.equal(supplierAfterReturn.outstandingBalanceMinor, 0);
    assert.equal(supplierAfterReturn.creditBalanceMinor, 600);

    const second = await createPO('second');
    const secondReceipt = await call(env, `/api/pos/purchase-orders/${second.id}/receive`, { method: 'POST', ...auth });
    assert.equal(secondReceipt.status, 200, await secondReceipt.clone().text());
    const receiptResult = await secondReceipt.json();
    assert.equal(receiptResult.creditAppliedMinor, 600);
    const afterReceipt = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='suppliers' AND id=?").bind(owner.business.id, supplier.id).first();
    const supplierAfterReceipt = JSON.parse(afterReceipt.data_json);
    assert.equal(supplierAfterReceipt.outstandingBalanceMinor, 400);
    assert.equal(supplierAfterReceipt.creditBalanceMinor, 0);
    const poRow = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='purchaseOrders' AND id=?").bind(owner.business.id, second.id).first();
    const secondPO = JSON.parse(poRow.data_json);
    assert.equal(secondPO.paidMinor, 600);
    assert.equal(secondPO.creditAppliedMinor, 600);
  } finally {
    env.DB.close();
  }
});



test('cash accounts support opening balance, account-scoped expense and immutable daily closing', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'cash-close-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const created = await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: {
      name: 'Main Cash Drawer', accountType: 'CASH', openingBalanceMinor: 100000, idempotencyKey: 'cash-account-open-001',
    }});
    assert.equal(created.status, 201, await created.clone().text());
    const { id: accountId } = await created.json();

    const expense = await call(env, '/api/pos/expenses', { method: 'POST', ...auth, body: {
      title: 'Daily supplies', category: 'OPERATING', amountMinor: 25000, method: 'CASH',
      accountId, idempotencyKey: 'cash-account-expense-001',
    }});
    assert.equal(expense.status, 201, await expense.clone().text());

    const closing = await call(env, `/api/pos/cash-accounts/${accountId}/close`, { method: 'POST', ...auth, body: {
      businessDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()), countedBalanceMinor: 77000, idempotencyKey: 'cash-day-close-001',
    }});
    assert.equal(closing.status, 201, await closing.clone().text());
    const closeData = await closing.json();
    assert.equal(closeData.expectedBalanceMinor, 75000);
    assert.equal(closeData.countedBalanceMinor, 77000);
    assert.equal(closeData.varianceMinor, 2000);

    const duplicate = await call(env, `/api/pos/cash-accounts/${accountId}/close`, { method: 'POST', ...auth, body: {
      businessDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()), countedBalanceMinor: 77000, idempotencyKey: 'cash-day-close-002',
    }});
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json()).duplicate, true);

    const ledger = await env.DB.prepare("SELECT COUNT(*) AS count FROM business_records WHERE business_id=? AND record_type='cashLedger' AND json_extract(data_json,'$.accountId')=?").bind(owner.business.id, accountId).first();
    assert.equal(Number(ledger.count), 3);
    const adjustment = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='cashLedger' AND json_extract(data_json,'$.sourceType')='cashClosings'").bind(owner.business.id).first();
    assert.ok(adjustment);
    assert.equal(JSON.parse(adjustment.data_json).entryType, 'CASH_RECONCILIATION');
    assert.equal(JSON.parse(adjustment.data_json).direction, 'IN');
    assert.equal(JSON.parse(adjustment.data_json).amountMinor, 2000);
  } finally {
    env.DB.close();
  }
});

test('expense posting creates one tenant-scoped cash ledger entry atomically', async () => {
  const env = makeEnv({ ALLOW_PUBLIC_REGISTRATION: 'true' });
  try {
    const owner = await createAccount(env, 'cash-ledger-owner@example.com');
    const auth = { token: owner.token, businessId: owner.business.id };
    const account = await (await call(env, '/api/pos/cash-accounts', { method: 'POST', ...auth, body: { name: 'Expense Bank', accountType: 'BANK', openingBalanceMinor: 0, idempotencyKey: 'expense-account-open-001' } })).json();
    const expenseBody = { title: 'Shop rent', category: 'RENT', amountMinor: 125000, method: 'BANK_TRANSFER', accountId: account.id, idempotencyKey: 'rent-expense-2026-001' };
    const first = await call(env, '/api/pos/expenses', { method: 'POST', ...auth, body: expenseBody });
    assert.equal(first.status, 201, await first.clone().text());
    const duplicate = await call(env, '/api/pos/expenses', { method: 'POST', ...auth, body: expenseBody });
    assert.equal(duplicate.status, 200, await duplicate.clone().text());
    assert.equal((await duplicate.json()).duplicate, true);
    const ledgerRows = await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='cashLedger'").bind(owner.business.id).all();
    assert.equal(ledgerRows.results.length, 1);
    const entry = JSON.parse(ledgerRows.results[0].data_json);
    assert.equal(entry.entryType, 'EXPENSE');
    assert.equal(entry.direction, 'OUT');
    assert.equal(entry.amountMinor, 125000);
    assert.equal(entry.method, 'BANK_TRANSFER');
    assert.equal(entry.sourceType, 'expenses');

    const other = await createAccount(env, 'cash-ledger-other@example.com');
    const crossTenant = await call(env, '/api/records?type=cashLedger', { method: 'GET', token: other.token, businessId: other.business.id });
    assert.equal(crossTenant.status, 200);
    assert.deepEqual((await crossTenant.json()).records, []);
  } finally {
    env.DB.close();
  }
});

test('customer financial refunds reconcile cash ledger atomically and support idempotent partial refunds', async () => {
  const env=makeEnv({ALLOW_PUBLIC_REGISTRATION:'true'});
  try {
    const owner=await createAccount(env,'refund-ledger-owner@example.com');
    const auth={token:owner.token,businessId:owner.business.id};
    const accountResponse=await call(env,'/api/pos/cash-accounts',{method:'POST',...auth,body:{name:'Refund Cash Drawer',accountType:'CASH',openingBalanceMinor:0,idempotencyKey:'refund-cash-account-001'}});
    assert.equal(accountResponse.status,201,await accountResponse.clone().text());
    const account=(await accountResponse.json()).id;
    const orderId='refund-ledger-order-001',now=new Date().toISOString(),productId='refund-stock-item-001';
    const catalogItem={id:productId,tenantId:owner.business.id,kind:'PRODUCT',name:'Refund Stock Item',isActive:true,trackStock:true,currentStock:3,lowStockThreshold:1,sellingPriceMinor:5000,costPriceMinor:2000,unit:'piece'};
    const productMirror={id:productId,tenantId:owner.business.id,name:'Refund Stock Item',sourceUniversalCatalog:true,trackStock:true,currentStock:3,isAvailable:true};
    env.DB.exec("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?,?,?)",productId,owner.business.id,'catalogItems',JSON.stringify(catalogItem));
    env.DB.exec("INSERT INTO business_records (id,business_id,record_type,data_json) VALUES (?,?,?,?)",productId,owner.business.id,'products',JSON.stringify(productMirror));
    const orderPayload={id:orderId,tenantId:owner.business.id,orderNumber:'ORD-REFUND-001',status:'PAID',paidMinor:10000,refundedMinor:0,items:[{productId,quantity:2,sourceUniversalCatalog:true,trackStock:true}]};
    env.DB.exec("INSERT INTO orders (id,business_id,order_number,status,currency,subtotal_minor,discount_minor,tax_minor,total_minor,paid_minor,payment_status,payload_json,created_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",orderId,owner.business.id,'ORD-REFUND-001','paid','BDT',10000,0,0,10000,10000,'PAID',JSON.stringify(orderPayload),owner.user.id,now);
    const first=await call(env,`/api/pos/orders/${orderId}/refunds`,{method:'POST',...auth,body:{amountMinor:2500,method:'CASH',accountId:account,idempotencyKey:'refund-partial-001',reason:'Partial return',returnedItems:[{productId,quantity:1}]}});
    assert.equal(first.status,201,await first.clone().text());
    assert.equal((await first.json()).remainingRefundableMinor,7500);
    const retry=await call(env,`/api/pos/orders/${orderId}/refunds`,{method:'POST',...auth,body:{amountMinor:2500,method:'CASH',accountId:account,idempotencyKey:'refund-partial-001',reason:'Partial return',returnedItems:[{productId,quantity:1}]}});
    assert.equal(retry.status,200);
    assert.equal((await retry.json()).duplicate,true);
    const second=await call(env,`/api/pos/orders/${orderId}/refunds`,{method:'POST',...auth,body:{amountMinor:7500,method:'CASH',accountId:account,idempotencyKey:'refund-final-002',reason:'Final return',returnedItems:[{productId,quantity:1}]}});
    assert.equal(second.status,201,await second.clone().text());
    assert.equal((await second.json()).refundStatus,'REFUNDED');
    const over=await call(env,`/api/pos/orders/${orderId}/refunds`,{method:'POST',...auth,body:{amountMinor:1,method:'CASH',accountId:account,idempotencyKey:'refund-over-003'}});
    assert.equal(over.status,409);
    const refunds=await env.DB.prepare("SELECT COUNT(*) AS count FROM business_records WHERE business_id=? AND record_type='refunds'").bind(owner.business.id).first();
    const ledger=await env.DB.prepare("SELECT COUNT(*) AS count, SUM(json_extract(data_json,'$.amountMinor')) AS total FROM business_records WHERE business_id=? AND record_type='cashLedger' AND json_extract(data_json,'$.entryType')='CUSTOMER_REFUND'").bind(owner.business.id).first();
    assert.equal(refunds.count,2);
    assert.equal(ledger.count,2);
    assert.equal(ledger.total,10000);
    const order=await env.DB.prepare("SELECT status,payload_json FROM orders WHERE business_id=? AND id=?").bind(owner.business.id,orderId).first();
    assert.equal(order.status,'refunded');
    assert.equal(JSON.parse(order.payload_json).refundedMinor,10000);
    const returnedCatalog=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='catalogItems' AND id=?").bind(owner.business.id,productId).first();
    const returnedMirror=await env.DB.prepare("SELECT data_json FROM business_records WHERE business_id=? AND record_type='products' AND id=?").bind(owner.business.id,productId).first();
    assert.equal(JSON.parse(returnedCatalog.data_json).currentStock,5);
    assert.equal(JSON.parse(returnedMirror.data_json).currentStock,5);
    const returnMovements=await env.DB.prepare("SELECT COUNT(*) AS count,SUM(quantity_delta) AS total FROM universal_stock_movements WHERE business_id=? AND catalog_item_id=? AND movement_type='SALE_REVERSAL'").bind(owner.business.id,productId).first();
    assert.equal(returnMovements.count,2);
    assert.equal(returnMovements.total,2);
  } finally { env.DB.close(); }
});
