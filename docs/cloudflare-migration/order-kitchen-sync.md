# Kitchen Queue and Status Synchronization

## Endpoints

- `GET /api/pos/kitchen/orders` — manager and `staff` membership roles only; returns up to 200 active orders, oldest first, excluding served/cancelled kitchen tickets and cancelled orders.
- `PATCH /api/pos/orders/:id/kitchen-status` — `{ kitchenStatus }`; tenant-scoped, role-checked, conditional update and audit log.

## State machine

- `PENDING` → `PREPARING` or `CANCELLED`
- `PREPARING` → `READY` or `CANCELLED`
- `READY` → `SERVED` or `CANCELLED`
- `SERVED` and `CANCELLED` are terminal.
- Repeating the current status is idempotent and returns `deduplicated: true`.
- Concurrent status changes use a conditional D1 update; stale transitions return HTTP 409.

Migration `0005_order_kitchen_status.sql` adds an indexed `kitchen_status` column while retaining the complete order payload in `payload_json`. The bootstrap includes the kitchen status in order records.

Status: **PARTIAL**. Worker state transitions and SQLite integration tests pass. Order creation, kitchen ticket generation from new orders, live browser sync, offline replay, and UI cutover remain incomplete.
