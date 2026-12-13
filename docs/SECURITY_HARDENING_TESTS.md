# Security Hardening — Emulator Verification

This branch adds real Auth + Firestore Emulator authorization checks alongside deterministic source-policy assertions.

## Run locally

Requirements: Node.js supported by the project, Firebase CLI, and Java 17 or newer (required by the Firestore Emulator).

From the repository root:

    GCLOUD_PROJECT=demo-bugichugi-pos FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 firebase emulators:exec --only auth,firestore --project demo-bugichugi-pos "npm test"

The integration test uses the Auth Emulator to create verified test identities and the Firestore Emulator to seed isolated fixtures. Test documents use unique IDs and are created only in the emulator. No production Firebase project is contacted by this command.

If emulator environment variables are not present, static policy assertions still run and the live authorization test is explicitly skipped. A skipped emulator test is not a passing security verification.

## Authorization scenarios covered

1. A MANAGER cannot change an existing OWNER member's role.
2. A MANAGER cannot promote their own member record to OWNER.
3. A MANAGER cannot combine category membership and business-field edits in one update when the rules define separate field groups.
4. An order cannot transition to PAID when paidMinor is below immutable totalMinor.
5. A member of tenant A cannot read a document under tenant B.
6. The tenant OWNER can still read their own member record.

## Deployment boundary

This branch is for review and verification only. It does not deploy Firestore Rules, Cloud Functions, Hosting, or Vercel. Do not merge or deploy until the emulator suite passes in a Java-enabled environment and the production ALLOWED_ORIGINS value is confirmed to contain the exact approved browser origins.