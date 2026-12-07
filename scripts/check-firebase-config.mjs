import fs from 'node:fs';
import assert from 'node:assert/strict';

const production = JSON.parse(fs.readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const staging = JSON.parse(fs.readFileSync(new URL('../firebase-staging-config.json', import.meta.url), 'utf8'));
const firebaseService = fs.readFileSync(new URL('../src/services/firebase.ts', import.meta.url), 'utf8');

assert.equal(production.projectId, 'gen-lang-client-0999744249', 'Existing production config must remain unchanged.');
assert.equal(staging.projectId, 'bugichugi-pos-staging', 'Staging build must target the dedicated staging project.');
assert.notEqual(staging.projectId, production.projectId, 'Staging and production Firebase projects must be different.');
assert.ok(staging.appId && staging.authDomain && staging.apiKey && staging.messagingSenderId, 'Staging Firebase web config is incomplete.');
assert.match(firebaseService, /VITE_FIREBASE_ENV\s*===\s*'staging'/, 'Firebase service must use explicit staging environment selection.');
assert.match(firebaseService, /stagingFirebaseConfig\s*:\s*productionFirebaseConfig/, 'Production must remain the default Firebase config.');

console.log('Firebase environment safety checks passed.');
