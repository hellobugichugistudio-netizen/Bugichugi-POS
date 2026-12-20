# Offline-first Sync and Replay

## Existing local stores retained

- `catalog_snapshots` — tenant-scoped catalog cache.
- `local_orders` — durable local order drafts.
- `sync_queue` — durable queue keyed by `clientUuid`.

No IndexedDB stores were deleted or renamed. The existing UI still uses the legacy API transport, so the Cloudflare replay route is ready but not yet wired into the active frontend.

## Worker replay contract

`POST /api/sync` accepts `{ type, clientUuid, payload }` and supports:

- `CREATE_ORDER` — forwards to the server-authoritative order API. The order's `clientUuid` is unique per tenant; repeated replay returns the existing order without a second inventory deduction.
- `UPDATE_KITCHEN_STATUS` — forwards to the tenant-scoped kitchen state machine and records a `sync_operations` idempotency result.
- `SETTLE_ORDER` — forwards to `/api/payments/settle`; requires verified identity and a server-side settlement result.

Replay is in-process within the Worker; it does not call the public Worker URL recursively. Product/ingredient/table versions are checked in the order transaction. Kitchen transitions reject invalid or stale changes. Settlement uses its own fingerprinted idempotency table. The frontend queue now stores `nextRetryAt` and uses exponential retry delays starting at 1 second, doubling to a 5-minute cap; manual retry by item ID bypasses the delay.

## Offline payment safety

Offline tender is now stored in the local order as `pendingPayments` with `verificationStatus: PENDING`. Offline code does not increment `paidMinor`, set `paymentStatus=PAID`, change order status, award loyalty points, or release tables. Those changes occur only after the Worker confirms settlement.

## Remaining Phase 6 work

- Verify exponential retry backoff and persisted `nextRetryAt` scheduling in browser E2E tests.
- Surface failed-operation recovery and conflict resolution in the UI.
- Verify local queue persistence/replay in browser E2E tests.
- Switch the frontend API transport to Cloudflare only after Phase 7 integration.

Status: **PARTIAL**. Server replay endpoints and SQLite tests exist; browser persistence/reconnect acceptance and frontend cutover remain.
