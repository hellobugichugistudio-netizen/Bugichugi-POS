# Server-authoritative Order Creation

## Endpoint

`POST /api/pos/orders` accepts a `clientUuid` idempotency key, order type, optional table/customer details, bill discount, notes, and 1–100 product items.

## Server-side rules

- Requires owner, admin, manager or cashier membership in the active tenant.
- Resolves every product and recipe ingredient from the active D1 tenant; client totals are ignored.
- Uses the existing compiled `src/services/recipeCosting.ts` engine for unit conversion, recipe versions, cost snapshots, offline snapshot reconciliation and stock deductions.
- Uses current catalog prices, variation deltas, recognized add-ons, item discounts, tenant VAT and dine-in service charge; stores currency values as integer minor units.
- The payment array supplied by a client is ignored. New orders remain `UNPAID`; only the future settlement API may change paid totals.
- D1 `batch` inserts the order, sync idempotency result, inventory deductions, table assignment and audit event as one transaction.
- SQL triggers deduct recipe stock (clamped at zero with a warning and movement record), occupy dine-in tables, and prevent concurrent assignment of an occupied table.
- Product, ingredient and table versions are checked at commit time. A stale catalog or stock snapshot returns HTTP 409 without creating a partial order.
- Repeated `clientUuid` requests return the prior result without deducting stock twice.

## Schema

Migration `0006_order_creation.sql` adds order idempotency and payment-state columns plus `order_inventory_deductions` and `order_table_assignments` with transactional triggers.

Status: **PARTIAL**. Order creation, server-side pricing, stock/table effects and idempotency have SQLite integration coverage. Order edit/hold/cancel, delivery workflow, full order history API, remote authenticated staging tests, payment settlement and offline replay remain.
