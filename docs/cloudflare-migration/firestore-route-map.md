# Firebase / Firestore → Cloudflare API Route Map

Source inspected: `src/services/firestoreData.ts` (`handleFirestoreRequest`), `src/services/universalBusiness.ts`, `src/context/PosContext.tsx`, and `functions/src/index.ts`.

Status legend: **IMPLEMENTED (partial)** means a Worker route exists but is not yet proven equivalent to the Firebase behavior. **NOT IMPLEMENTED** means frontend callers must remain on Firebase until a matching API and regression tests exist.

## Authentication and workspace

| Existing operation | Existing method/path | Cloudflare status | Notes |
|---|---|---|---|
| Session identity | GET `/auth/me` | IMPLEMENTED (partial) | Worker `/api/auth/me`; profile shape still needs frontend adapter and role mapping. |
| Profile update | PATCH `/auth/profile` | IMPLEMENTED (partial) | Worker endpoint added; profile UI not migrated. |
| Password change | `/auth/change-password` | NOT IMPLEMENTED | Firebase flow previously delegated to Google identity; Worker password change is `/api/auth/password/change`. |
| Login / registration | Firebase Google OAuth / Firestore onboarding | PARTIAL | Email/password Worker login exists; public registration remains disabled; Google OAuth not ported. |
| Workspace list/select/create | Firebase tenant membership resolution | IMPLEMENTED (partial) | Worker `/api/workspaces` and `/api/workspaces/select`; invitations not yet supported. |

## POS operations

| Existing operation | Existing method/path | Cloudflare status |
|---|---|---|
| POS snapshot | GET `/pos/bootstrap` | IMPLEMENTED (partial) — `/api/pos/bootstrap`; D1 migration 0003 required; no D1 integration tests yet. |
| Order create | POST `/pos/orders` and POST `/sync` type `CREATE_ORDER` | PARTIAL | `POST /api/pos/orders` now server-prices, uses the existing recipe-costing engine, idempotency, transactional stock deductions, table occupancy and audit; edit/hold/cancel/delivery workflows and sync replay remain. |
| Kitchen status | PATCH `/pos/orders/:id/kitchen-status` / `/sync` type `UPDATE_KITCHEN_STATUS` | PARTIAL | Worker queue and validated `PENDING → PREPARING → READY → SERVED` transitions are implemented; order creation/replay and browser synchronization remain. |
| Payment settlement | POST `/pos/orders/:id/settle` / `/sync` type `SETTLE_ORDER` | PARTIAL | Worker `/api/payments/settle` implements verified-identity, partial/full settlement, manual tender ledger, cash change, idempotency and audit. OAuth/email verification is not configured; refunds/reversals and frontend cutover remain blocked. |
| Refund / void | POST `/pos/orders/:id/refund-void` | PARTIAL | Worker supports manager-only VOIDED/REFUNDED, optional reversal from frozen D1 stock deductions, table release, idempotent status guard and audit. Payment ledger reversal is not implemented because the legacy refund flow did not mutate the authoritative ledger; reconciliation policy still needs review. |
| Table transfer/create/update | POST `/pos/tables/transfer`, POST `/pos/tables`, PATCH `/pos/tables/:id` | PARTIAL | Create/update plus atomic two-table transfer are implemented with optimistic versions and audit. More table-management regression coverage remains. |
| Category create | POST `/pos/categories` | PARTIAL | Create alias implemented; uniqueness and category editing still need domain tests. |
| Menu create/update | POST `/pos/menu`; PATCH `/pos/menu/:id/toggle` | PARTIAL | Create/update/toggle aliases exist; full catalog/recipe validation and archive semantics remain. |
| Ingredient create/update | POST `/pos/inventory/ingredients`; PATCH `/pos/inventory/ingredients/:id` | PARTIAL | Create/update aliases exist; unit conversion, stock adjustments and recipe-linked concurrency remain. |
| Inventory adjustment | POST `/pos/inventory/adjust` | PARTIAL | Worker now updates ingredient stock, creates a movement and audit event in one D1 batch with version checking; kitchen-role parity and broader regression remain. |
| Supplier create/update/payment | POST `/pos/suppliers`; PATCH `/pos/suppliers/:id`; POST `/pos/suppliers/:id/pay` | PARTIAL | Create/update and balance payment adjustment are implemented with optimistic versioning/audit; a separate supplier payment ledger is not part of the legacy behavior. |
| Purchase orders | POST `/pos/purchase-orders`; POST `/:id/receive`; POST `/:id/return` | PARTIAL | Create, receive and return are implemented. Receive/return update ingredients, supplier balance, PO state, movement records and audit atomically; more UI and concurrency regression remains. |
| Customers | POST `/pos/customers`; PATCH `/pos/customers/:id` | PARTIAL | Create/update aliases exist; loyalty awards and settlement integration remain. |
| Staff | POST `/pos/staff`; PATCH `/pos/staff/:id` | NOT IMPLEMENTED | Current product uses staff invitation/member records; role mapping must be preserved. |
| Expenses | POST `/pos/expenses` | PARTIAL | Create alias implemented; report aggregation and date/currency regression tests remain. |
| Business settings | PATCH `/pos/settings` | PARTIAL | Business name, contact, VAT, service charge, hours and receipt footer update; remaining settings schema and UI migration remain. |
| Kitchen queue | GET `/pos/kitchen/orders` | PARTIAL | Tenant-scoped queue with a 200-order cap; frontend still uses Firebase. |
| Settings | PATCH `/pos/settings` | NOT IMPLEMENTED | Includes tax/service charge, receipt and business settings. |
| Subscription request | POST `/pos/subscription/renewal-request` | NOT IMPLEMENTED | No billing automation should be added as part of this migration. |
| Catalog restore | POST `/pos/restore-catalog` | NOT IMPLEMENTED | Needs validation and transactional replacement/restore semantics. |
| Starter menu | POST `/pos/starter-menu` | NOT IMPLEMENTED | Must be safe for non-empty workspaces. |

## Platform administration

| Existing operation | Existing method/path | Cloudflare status |
|---|---|---|
| Admin overview | GET `/admin/overview` | NOT IMPLEMENTED | Separate platform-admin authorization model required. |
| Admin client create/update | POST `/admin/clients`; PATCH `/admin/clients/:id` | NOT IMPLEMENTED | Must not expose cross-tenant access to business users. |
| SaaS product controls | PATCH `/admin/products/:id` | NOT IMPLEMENTED | Platform administration only. |
| Platform settings | PATCH `/admin/settings` | NOT IMPLEMENTED | Platform administration only. |
| Support tickets / invoices | PATCH `/admin/tickets/:id`, PATCH `/admin/invoices/:id` | NOT IMPLEMENTED | Platform administration only. |

## Universal business module

`src/services/universalBusiness.ts` directly reads/writes Firestore collections: `businessProfiles`, `businessCategories`, `catalogCategories`, `catalogItems`, and `customFieldDefinitions`. No Cloudflare equivalents exist yet. These must become tenant-scoped typed APIs; they must not be silently dropped.

## Current Cloudflare Worker surface

- GET `/health`
- POST `/api/auth/register` (closed by default)
- POST `/api/auth/login`
- GET `/api/auth/me`
- POST `/api/auth/refresh`
- POST `/api/auth/logout`
- PATCH `/api/auth/profile`
- POST `/api/auth/password/change`
- POST `/api/auth/password/recovery` (fails closed; email delivery not configured)
- GET/POST `/api/workspaces`
- POST `/api/workspaces/select`
- GET `/api/pos/bootstrap`
- GET/POST/PUT/PATCH/DELETE `/api/records` (tenant-scoped, versioned generic CRUD; not a substitute for domain transactions)
- POST `/api/pos/categories`
- POST `/api/pos/menu`; PATCH `/api/pos/menu/:id/toggle`
- POST `/api/pos/tables`; PATCH `/api/pos/tables/:id`; POST `/api/pos/tables/transfer`
- POST/PATCH `/api/pos/inventory/ingredients`; POST `/api/pos/inventory/adjust`
- POST/PATCH `/api/pos/suppliers`
- POST/PATCH `/api/pos/customers`
- POST `/api/pos/purchase-orders`; POST `/api/pos/purchase-orders/:id/receive`; POST `/api/pos/purchase-orders/:id/return`
- POST `/api/pos/expenses`
- PATCH `/api/pos/settings`
- GET `/api/pos/kitchen/orders`
- PATCH `/api/pos/orders/:id/kitchen-status`
- POST `/api/payments/settle`
- GET `/api/orders/:id/payments`
- GET `/api/payments/:id`
- POST `/api/pos/orders`
- POST `/api/pos/orders/:id/refund-void`
- POST `/api/sync` (CREATE_ORDER, UPDATE_KITCHEN_STATUS, SETTLE_ORDER)
- POST `/api/pos/orders/:id/settle` (compatibility alias)

**No frontend cutover is authorized by this map.** `AuthContext.tsx`, `firestoreData.ts`, `universalBusiness.ts`, and `settlementClient.ts` still contain active Firebase paths. The old Firebase implementation must remain until the corresponding Cloudflare route and regression suite pass.
