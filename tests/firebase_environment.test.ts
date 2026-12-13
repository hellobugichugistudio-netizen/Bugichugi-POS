import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isStagingFirebaseEnvironment } from '../src/services/firebaseEnvironment';

describe('Firebase environment isolation', () => {
  it('routes all Vercel preview deployments to the dedicated staging project', () => {
    assert.equal(isStagingFirebaseEnvironment({ VERCEL_ENV: 'preview' }), true);
  });

  it('routes explicitly selected local staging runs to the staging project', () => {
    assert.equal(isStagingFirebaseEnvironment({ VITE_FIREBASE_ENV: 'staging', VERCEL_ENV: 'development' }), true);
  });

  it('keeps Vercel production on the production Firebase project', () => {
    assert.equal(isStagingFirebaseEnvironment({ VERCEL_ENV: 'production' }), false);
  });

  it('keeps local development on production unless staging is explicitly selected', () => {
    assert.equal(isStagingFirebaseEnvironment({ VERCEL_ENV: 'development' }), false);
    assert.equal(isStagingFirebaseEnvironment({}), false);
  });
});
