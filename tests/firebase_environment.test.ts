import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isStagingFirebaseEnvironment } from '../src/services/firebaseEnvironment';

describe('Firebase environment isolation', () => {
  it('routes all Vercel preview deployments to the dedicated staging project', () => {
    assert.equal(isStagingFirebaseEnvironment(undefined, 'preview'), true);
  });

  it('routes explicitly selected local staging runs to the staging project', () => {
    assert.equal(isStagingFirebaseEnvironment('staging', 'development'), true);
  });

  it('keeps Vercel production on the production Firebase project', () => {
    assert.equal(isStagingFirebaseEnvironment(undefined, 'production'), false);
  });

  it('keeps local development on production unless staging is explicitly selected', () => {
    assert.equal(isStagingFirebaseEnvironment(undefined, 'development'), false);
    assert.equal(isStagingFirebaseEnvironment(), false);
  });

  it('exposes process.env.VERCEL_ENV to Vite builds and aligns staging templates with bugichugi-pos-staging', () => {
    const rootDir = path.resolve(process.cwd());
    const viteConfig = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
    const firebaseTs = fs.readFileSync(path.join(rootDir, 'src/services/firebase.ts'), 'utf8');
    const stagingEnv = fs.readFileSync(path.join(rootDir, '.env.staging.example'), 'utf8');
    const firebasercExample = fs.readFileSync(path.join(rootDir, '.firebaserc.example'), 'utf8');

    assert.match(viteConfig, /'import\.meta\.env\.VERCEL_ENV':\s*JSON\.stringify\(process\.env\.VERCEL_ENV \?\? ''\)/);
    assert.match(firebaseTs, /IS_STAGING_FIREBASE/);
    assert.match(stagingEnv, /FIRESTORE_DATABASE_ID=\(default\)/);
    assert.match(stagingEnv, /bugichugi-pos-staging/);
    assert.doesNotMatch(stagingEnv, /gen-lang-client-0999744249/);
    assert.match(firebasercExample, /"staging":\s*"bugichugi-pos-staging"/);
  });
});
