# Bugichugi POS — Firebase Staging Setup

## Safety boundary

- The existing Firebase project `gen-lang-client-0999744249` is already referenced by the repository's `firebase-applet-config.json`.
- Treat that project as the existing POS environment. Do not use it for Step 3.2 staging tests until its role is explicitly confirmed.
- Create a separate Firebase project for staging. Suggested display name: `Bugichugi POS Staging`. Choose a globally unique project ID such as `bugichugi-pos-staging-<unique-suffix>`.
- Do not copy production customer, order, inventory, or authentication data into staging.
- Use a disposable staging tenant and synthetic test records only.

## Create the staging Firebase project

1. Open Firebase Console and choose **Add project**.
2. Set the project name to **Bugichugi POS Staging**.
3. Use a new project ID (Firebase will validate availability). Do not reuse `gen-lang-client-0999744249`.
4. Google Analytics is not required for offline-sync validation; it can remain disabled.
5. In the new project, create a Web App named **Bugichugi POS Staging Web**.
6. Enable **Cloud Firestore** in Native mode and choose a region appropriate for the staging environment. Record the database ID.
7. Enable only the Authentication providers that the staging test requires.
8. If the application uses Firebase Storage, enable it in this staging project with restrictive rules.
9. Configure authorized domains for the staging preview URL only.

## What to send back

Share only the new web app's Firebase configuration fields:
- `projectId`
- `appId`
- `authDomain`
- `messagingSenderId`
- `storageBucket` (if Storage is enabled)

Do not send service-account JSON, private keys, passwords, OAuth client secrets, or user data. The browser Firebase API key is not a password, but it should still have appropriate API restrictions.

## Repository implementation after project creation

- Keep the existing `firebase-applet-config.json` unchanged.
- Add a separate staging config file and wire staging selection to an explicit build-time environment flag.
- Ensure the default/production build continues to use the existing configuration.
- Add a CI guard that fails if the staging build resolves to the existing project ID.
- Keep all implementation on `fix/step-3-2-offline-inventory-sync`; do not merge to `main` or deploy.

## Staging acceptance test

Use a disposable tenant with ingredient stock 100:
1. Go offline and create Order A consuming 5; local stock should be 95.
2. Still offline, create Order B consuming 3; local stock should be 92.
3. Refresh while offline; both orders, queue entries, and stock 92 must persist.
4. Restore connectivity; both orders should sync once and cloud stock should become 92.
5. Refresh online; stock must remain 92 (no duplicate deduction).
6. Simulate an interrupted sync and verify retry/recovery without duplicate order creation or inventory deduction.

Record screenshots/logs and test timestamps. Never run this checklist against the existing project until its staging status is verified.
