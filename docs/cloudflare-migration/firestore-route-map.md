# Firebase / Firestore → Cloudflare API Route Map

This route map is based on the current migration branch, the active frontend import graph, the Worker router, and the existing Firebase settlement function. It is not a claim that every user journey has passed browser acceptance.

Status meanings:
- **IMPLEMENTED** — Worker route and automated integration coverage exist.
- **PARTIAL** — route/code exists, but frontend parity, live staging identity, or acceptance remains incomplete.
- **BLOCKED** — external configuration or a security gate is still missing.
- **LEGACY ONLY** — source is retained for rollback/reference but is not imported by the active Cloudflare frontend.

## Authentication and workspace

| Operation | Cloudflare route | Status | Notes |
|---|---|---|---|
| Health | GET `/health`, GET `/api/health` | IMPLEMENTED | D1 binding health response. |
| Email/password login | POST `/api/auth/login` | IMPLEMENTED | 12–128 character passwords; rate limiting; 7-day session. |
| Public registration | POST `/api/auth/register` | BLOCKED BY POLICY | Implemented but `ALLOW_PUBLIC_REGISTRATION=false` in staging. |
| First owner bootstrap | POST `/api/auth/bootstrap` | BLOCKED BY SECRET | One-time empty-D1 bootstrap; requires Worker Secret `STAGING_BOOTSTRAP_TOKEN`. |
| Google OIDC | POST `/api/auth/google/nonce`, POST `/api/auth/google` | BLOCKED BY CONFIG | RS256/JWKS, issuer/audience/email/nonce verification and invitation acceptance are implemented and unit-tested; staging client ID is not configured. |
| Session identity | GET `/api/auth/me` | IMPLEMENTED | User, active business and memberships; email verification state included. |
| Session rotation/logout | POST `/api/auth/refresh`, POST `/api/auth/logout` | IMPLEMENTED | Hash-only D1 sessions; browser uses HttpOnly cookie through Pages same-origin proxy. |
| Profile/password | PATCH `/api/auth/profile`, POST `/api/auth/password/change` | IMPLEMENTED | Password recovery endpoint remains fail-closed until email delivery is configured. |
| Workspace list/select/create | GET/POST `/api/workspaces`, POST `/api/workspaces/select` | IMPLEMENTED | Membership checked server-side; inactive memberships rejected. |
| Staff invitations | POST `/api/pos/staff`, PATCH `/api/pos/staff/:id`, POST `/api/workspaces/invitations/accept` | IMPLEMENTED | Verified email required; manual token sharing; Google sign-in can auto-accept matching pending invitations. |

## POS bootstrap and data operations

| Existing entity/workflow | Cloudflare route(s) | Status | Notes |
|---|---|---|---|
| POS bootstrap | GET `/api/pos/bootstrap` | IMPLEMENTED | Tenant-filtered user/business/settings/catalog/customers/suppliers/inventory/tables/staff/discount/tax/business-profile/custom-field snapshot with bounded collections; user preferences are filtered to the authenticated user. |
| Generic tenant records | GET/POST/PUT/PATCH/DELETE `/api/records` | IMPLEMENTED | Allowlisted record types include categories, products, tables, ingredients, movements, suppliers, purchase orders, customers, staff, expenses, business profiles/categories, catalog categories/items, custom fields, user preferences, discounts and taxes. Version checks and tenant filters apply; userPreferences records are owner-scoped by user ID. |
| Category/menu | POST `/api/pos/categories`, POST `/api/pos/menu`, PATCH `/api/pos/menu/:id/toggle` | IMPLEMENTED | Create/toggle plus generic record CRUD; full UI parity still needs browser QA. |
| Tables | POST `/api/pos/tables`, PATCH `/api/pos/tables/:id`, POST `/api/pos/tables/transfer` | IMPLEMENTED | Tenant-scoped and version-checked; two-table transfer is atomic. |
| Ingredients/inventory | POST/PATCH `/api/pos/inventory/ingredients`, POST `/api/pos/inventory/adjust` | IMPLEMENTED | Ingredient CRUD, stock movement and audit event; recipe-linked concurrency covered by Worker tests. |
| Suppliers | POST/PATCH `/api/pos/suppliers`, POST `/api/pos/suppliers/:id/pay` | IMPLEMENTED | Supplier balance and audit updates. |
| Purchase orders | POST `/api/pos/purchase-orders`, POST `/api/pos/purchase-orders/:id/receive`, POST `/api/pos/purchase-orders/:id/return` | IMPLEMENTED | Receive/return atomically update stock, supplier balance, movement and purchase order state. |
| Customers | POST/PATCH `/api/pos/customers` | IMPLEMENTED | Tenant-scoped; cashier may create/update customers. |
| Expenses | POST `/api/pos/expenses` | IMPLEMENTED | Tenant-scoped create; report aggregation still requires broader regression. |
| Business settings | PATCH `/api/pos/settings` | IMPLEMENTED | Name/contact/VAT/service-charge/hours/receipt fields. |
| Catalog backup/restore | GET `/api/pos/backup-catalog`, POST `/api/pos/restore-catalog` | IMPLEMENTED | Restore upserts categories/ingredients/products and inserts only new tables; orders and payment ledger are untouched. Owner/admin/manager only. |
| Reports | GET `/api/pos/orders?from=&to=&limit=&cursor=` plus tenant bootstrap/records | IMPLEMENTED (PAGINATED SOURCE) | Owner/admin/manager-only, date-bounded cursor pagination, max 500/page; finance reports fetch complete order history rather than relying on the 500-order bootstrap snapshot. Expenses/catalog remain bounded bootstrap collections. |

## Orders, kitchen and synchronization

| Workflow | Cloudflare route(s) | Status | Notes |
|---|---|---|---|
| Order create | POST `/api/pos/orders` | IMPLEMENTED | Server-priced from catalog, recipe costing, discounts/tax/service charge, stock deduction, table occupancy, audit and client UUID idempotency. Uses JSON-backed version guards and a single bulk stock-deduction insert to avoid D1 bind/batch limits. |
| Offline replay | POST `/api/sync` | PARTIAL | Supports `CREATE_ORDER`, `UPDATE_KITCHEN_STATUS`, `SETTLE_ORDER`; server-side idempotency exists. Browser retry/conflict recovery acceptance remains incomplete. |
| Kitchen queue/status | GET `/api/pos/kitchen/orders`, PATCH `/api/pos/orders/:id/kitchen-status` | IMPLEMENTED | Tenant-filtered queue and validated status transitions; duplicate sync replay is safe. |
| Order payment history | GET `/api/orders/:id/payments`, GET `/api/payments/:id` | IMPLEMENTED | Tenant-scoped ledger reads. |
| Refund/void | POST `/api/pos/orders/:id/refund-void` | PARTIAL | Owner/manager operational state transition (Cloudflare additionally permits workspace admins), optional reversal of the exact frozen stock deductions, table release, kitchen cancellation and audit. The legacy Firestore implementation did not create a payment-ledger reversal or initiate money movement; this route preserves that behavior and must not be represented as an automatic cash refund. |

## Payment settlement

| Workflow | Cloudflare route | Status | Notes |
|---|---|---|---|
| Full/partial settlement | POST `/api/payments/settle` or POST `/api/pos/orders/:id/settle` | BLOCKED BY VERIFIED IDENTITY CONFIG | Server-authoritative prices/balances, D1 ledger, cash change, idempotency and audit are implemented. Verified email is mandatory; staging Google OAuth is not yet configured. |
| Offline settlement replay | POST `/api/sync` type `SETTLE_ORDER` | BLOCKED BY VERIFIED IDENTITY CONFIG | Offline tender remains pending locally; only Worker acknowledgement changes paid totals/status. |
| Gateway automation | None | OUT OF SCOPE | No bKash/Nagad/card gateway credentials or automation are enabled. |

## Frontend migration and legacy isolation

The active frontend now uses Cloudflare for:
- `AuthContext.tsx`, `AuthPages.tsx`, `RouteGuards.tsx`, `PublicNavbar.tsx`
- `cloudflareTransport.ts` and Google Identity Services client
- `universalBusiness.ts` generic D1 records
- `settlementClient.ts`
- `PosContext.tsx` API transport and IndexedDB queue
- Pages Function `functions/api/[[path]].ts` as a same-origin proxy to the staging Worker; `cloudflareTransport.ts` falls back to relative `/api/*` requests if a Vite API URL is not injected at build time.

Legacy files are deliberately retained and are not imported by the active frontend:
- `AuthContext.firebase.tsx`
- `firestoreData.ts`
- `firebase.ts` / `firebaseEnvironment.ts`
- `settlementClient.firebase.ts`

The active runtime dependency scanner `npm run check:cloudflare-runtime` is enforced in CI and passed on commit `106cc6b2bc3e1a8c8d43b151e3dce25e741e0b48`: 55 reachable source modules and no Firebase package imports. The regular CI still runs the legacy Firestore emulator/rules tests as regression coverage; this does not connect the active frontend runtime to a Firebase project. Do not delete the legacy files or Firebase package until preview acceptance and a separate removal approval.
