# Bugichugi POS — Firebase Staging Setup

## Safety boundary

- Dedicated staging Firebase project is already created: **Bugichugi POS Staging** (`bugichugi-pos-staging`).
- The staging web-app configuration is already stored in `firebase-staging-config.json` on branch `fix/step-3-2-offline-inventory-sync`.
- The existing project `gen-lang-client-0999744249` remains the default production configuration. Never use it for Step 3.2 tests.
- Staging uses the Firestore **(default)** database. Do not create or select a named database for this test.
- Do not copy production customer, order, inventory, or authentication data into staging.
- Use only a disposable staging tenant and synthetic test records.

## Firebase Console checklist

1. Open the [Bugichugi POS Staging project](https://console.firebase.google.com/project/bugichugi-pos-staging).
2. Under **Build → Firestore Database**, confirm a Cloud Firestore database named **(default)** exists. If it does not, create it in Native mode. Choose a region appropriate for staging; the database location cannot be changed later.
3. Under **Build → Authentication → Sign-in method**, enable **Google**. The app uses Google popup/redirect sign-in; email/password is not the sign-in flow for this test.
4. Under **Authentication → Settings → Authorized domains**, add the preview hostname:
   - `bugichugi-gmlmcd1qe-hellobugichugistudio-netizen.vercel.app`
   - Keep production domains out of this staging allowlist unless independently required.
5. If Firestore Security Rules are not configured, do not use open test mode for real data. Apply the project's intended restrictive rules before creating any staging tenant.
6. Do not enable or configure production integrations for this test.

## Vercel preview configuration

The Vercel project `bugichugi-pos` has a branch-scoped Preview environment variable:

- `VITE_FIREBASE_ENV=staging`
- Git branch: `fix/step-3-2-offline-inventory-sync`

The staging preview was rebuilt and its generated JavaScript bundle was checked: it contains the staging project ID and does not contain the existing production project ID. The production environment variable/default remains unchanged.

Preview URL: https://bugichugi-gmlmcd1qe-hellobugichugistudio-netizen.vercel.app

## What to send back

No additional Firebase API keys or service-account credentials are needed for this step. Confirm in chat when:
- Firestore **(default)** exists and is enabled;
- Google Authentication is enabled;
- the preview hostname is listed under Authorized domains;
- restrictive staging Firestore rules are in place.

Never send service-account JSON, private keys, passwords, OAuth client secrets, or user data.

## Staging acceptance test

Only after the console checklist is confirmed, use a disposable tenant and synthetic ingredient stock of 100:

1. Sign in to the staging preview with a dedicated test account.
2. Create or select a disposable staging tenant; do not use the live POS tenant.
3. Confirm authoritative cloud ingredient stock is 100.
4. Go offline and create Order A consuming 5; local stock should be 95.
5. Still offline, create Order B consuming 3; local stock should be 92.
6. Refresh while offline; both orders, queue entries, and stock 92 must persist.
7. Restore connectivity; both orders should sync once and cloud stock should become 92.
8. Refresh online; stock must remain 92 (no duplicate deduction).
9. Simulate an interrupted sync and verify retry/recovery without duplicate order creation or inventory deduction.

Record screenshots/logs and test timestamps. The automated GitHub Actions checks do not replace this browser/device E2E run. Never run this checklist against production Firebase, real customer data, or the live POS tenant.
