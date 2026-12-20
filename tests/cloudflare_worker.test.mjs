import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/api/src/index.js';

function makeEnv(overrides = {}) {
  return {
    DB: {
      prepare(sql) {
        return {
          bind() { return this; },
          async first() { return { ok: 1 }; },
          async all() { return { results: [] }; },
          async run() { return { success: true }; },
        };
      },
      async batch() { return []; },
    },
    ALLOWED_ORIGINS: 'https://bugichugi-pos-preview.pages.dev',
    ALLOW_PUBLIC_REGISTRATION: 'false',
    ...overrides,
  };
}

test('health endpoint confirms D1 binding', async () => {
  const response = await worker.fetch(new Request('https://api.test/health'), makeEnv());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: 'bugichugi-pos-api', database: 'd1' });
});

test('public registration is closed by default', async () => {
  const response = await worker.fetch(new Request('https://api.test/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'demo@example.com', password: 'long-password', displayName: 'Demo', businessName: 'Demo Shop' }),
  }), makeEnv());
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /temporarily closed/i);
});

test('unknown API routes do not expose data', async () => {
  const response = await worker.fetch(new Request('https://api.test/api/not-a-route'), makeEnv());
  assert.equal(response.status, 401);
});

test('preflight only allows the configured preview origin', async () => {
  const allowed = await worker.fetch(new Request('https://api.test/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://bugichugi-pos-preview.pages.dev' },
  }), makeEnv());
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://bugichugi-pos-preview.pages.dev');

  const blocked = await worker.fetch(new Request('https://api.test/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com' },
  }), makeEnv());
  assert.equal(blocked.status, 204);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
});


test('workspace and session-management endpoints require authentication', async () => {
  for (const path of ['/api/workspaces', '/api/auth/refresh', '/api/auth/password/change']) {
    const method = path === '/api/workspaces' ? 'GET' : 'POST';
    const response = await worker.fetch(new Request(`https://api.test${path}`, {
      method, headers: { 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify({}),
    }), makeEnv());
    assert.equal(response.status, 401, path);
  }
});

test('password recovery is not exposed without an authenticated session', async () => {
  const response = await worker.fetch(new Request('https://api.test/api/auth/password/recovery', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'demo@example.com' }),
  }), makeEnv());
  assert.equal(response.status, 401);
});
