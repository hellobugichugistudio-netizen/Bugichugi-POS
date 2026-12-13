# Bugichugi POS — Security Specification & Dirty Dozen Threat Tests

## 1. Data Invariants
1. **Single Atomic Admin Claim**: At most one initial Super Admin claim lock (`/platformMeta/adminClaim`) can ever be created, strictly by the verified platform owner email (`hello.bugichugistudio@gmail.com`) and atomically with `/admins/{uid}` (`existsAfter`). Updates and deletes on `adminClaim` are permanently denied.
2. **Verified Identity Mandate**: All production reads/writes on tenant, admin, user, and billing documents require `request.auth != null && request.auth.token.email_verified == true`.
3. **Tenant Isolation & Master Gate**: Every operational subcollection document under `/tenants/{tenantId}/...` verifies parent membership via `get(/databases/$(database)/documents/tenants/$(tenantId)/members/$(request.auth.uid))` on single-document reads/writes and verifies `ownerUid`/`memberUids` on list queries without `get()`/`exists()` inside `allow list`.
4. **Idempotent Order Synchronization**: Every `/tenants/{tenantId}/orders/{orderId}` creation requires an unused `/tenants/{tenantId}/idempotency/{clientUuid}` lock created atomically in the same Firestore transaction (`!exists(...) && existsAfter(...)`), preventing duplicate order insertion and double stock deduction on offline retry.
5. **Terminal State & Audit Immutability**: Orders in `VOIDED` or `REFUNDED` states, Purchase Orders in `RETURNED` state, `idempotency/*` keys, `settlementRequests/*` keys, `paymentLedger/*` entries, `movements/*` ledger entries, and `auditLogs/*` entries cannot be altered or deleted.
6. **Zero-Demo Production Purity & Verified Settlement**: Unauthenticated sessions cannot read or write tenant POS data; manual cash/bKash/Nagad/card entries are strictly recorded as `MANUAL_RECORDED` (`VERIFIED` is restricted solely to server-side Admin SDK / webhook execution).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Admin Claim Spoof**: Signed-in user with `email: "hello.bugichugistudio@gmail.com"` and `email_verified: false` attempts to create `/platformMeta/adminClaim` -> `PERMISSION_DENIED`.
2. **Unauthorized Admin Claim Hijack**: Verified third-party user (`attacker@example.com`) attempts to claim `/platformMeta/adminClaim` or `/admins/{attackerUid}` -> `PERMISSION_DENIED`.
3. **Repeated Admin Claim After Lock**: Verified user attempts second `create` or `update` on `/platformMeta/adminClaim` after it already exists -> `PERMISSION_DENIED`.
4. **Ghost Field Shadow Injection on Order**: Tenant cashier sends valid order payload plus `{ isVerified: true, debugBypass: 1 }` -> rejected by `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Authenticated owner creates an order or tenant with backdated client `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
6. **Cross-Tenant Order Read/Write**: Authenticated owner of `tenant_A` queries or writes `/tenants/tenant_B/orders/{orderId}` -> `PERMISSION_DENIED`.
7. **Self-Role Escalation in User Profile**: Newly registered owner writes `{ role: "SUPER_ADMIN" }` into `/users/{uid}` or `/tenants/{tenantId}/members/{uid}` -> `PERMISSION_DENIED`.
8. **Duplicate Offline Order Replay**: Cashier replays `/tenants/{tenantId}/orders/{orderId}` with an already-committed `clientUuid` -> rejected by `!exists(.../idempotency/{clientUuid})` -> `PERMISSION_DENIED`.
9. **Terminal Order Tampering**: Manager attempts to update `totalMinor` or `status` on an order already marked `REFUNDED` or `VOIDED` -> `PERMISSION_DENIED`.
10. **PII Blanket Scraping on Users**: Signed-in user of `tenant_A` attempts `get` on `/users/{otherUid}/private/profile` or `list` on `/contactInquiries` -> `PERMISSION_DENIED`.
11. **Oversized Document ID Poisoning**: Attacker writes to `/tenants/{tenantId}/orders/<200-char-junk-id!@#>` -> rejected by `isValidId()` -> `PERMISSION_DENIED`.
12. **Blanket Unscoped List Query**: Signed-in user issues unscoped `getDocs(collection(db, 'tenants'))` without tenant filter -> rejected by `allow list` `resource.data` predicate -> `PERMISSION_DENIED`.
