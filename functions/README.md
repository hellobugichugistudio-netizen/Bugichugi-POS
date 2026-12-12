# POS payment settlement function

This callable function is the trusted settlement boundary for Firebase Authentication + the named Cloud Firestore database.

- Verifies Firebase Authentication and verified email claims.
- Reads tenant membership and role from Firestore; client-supplied roles are not trusted.
- Validates payment method, safe-integer amount, outstanding balance and order lifecycle.
- Writes a tenant-scoped immutable payment ledger record and idempotency request record in the same Firestore transaction as the order update.
- Records non-cash entries as `MANUAL_RECORDED`; it does not verify bKash, Nagad, card or bank transactions.

## Deployment prerequisites

Before deploying, confirm that the Firebase project has Cloud Functions billing/runtime enabled and that the deployed function is configured for the same named Firestore database. Do not deploy or switch the client to this function until Firestore rules and client integration are reviewed together.
