# Server-authoritative Payment Settlement

## Endpoints

- `POST /api/payments/settle` — partial/full settlement with an idempotency key.
- `GET /api/orders/:id/payments` — order ledger history.
- `GET /api/payments/:id` — one ledger entry.

## Preserved rules

- Requires active `owner`, `manager` or `cashier` membership and a verified account email.
- Revalidates product/variation/add-on prices, discounts, VAT and dine-in service charge against current tenant catalog/settings before settlement.
- Supports `CASH`, `BKASH`, `NAGAD`, `CARD` and `BANK_TRANSFER` as manual ledger records; no gateway automation is activated.
- Non-cash tender cannot exceed the outstanding balance. Cash may exceed it; change is calculated and stored separately.
- Payment amounts are integer minor units. The ledger records tender, applied amount, change, reference, manual verification status, cashier and idempotency key.
- D1 batch updates order balance, settlement request, ledger rows, loyalty points, table release and audit event atomically.
- Repeated identical idempotency requests return the previous result; reusing a key with a different order or fingerprint returns HTTP 409.
- The client cannot set paid totals or settlement status. New orders remain `UNPAID` regardless of client-supplied payment arrays.

## Fail-closed identity gate

Migration `0007_payment_settlement.sql` adds `users.email_verified_at`, active membership state, ledger detail columns and `settlement_requests`. The settlement endpoint rejects users without a verified email, matching the existing Firebase function's verified-Google-account requirement.

Google OAuth verification and staging client configuration are not yet implemented, so no staging user can currently pass this gate. Password recovery delivery, refunds/reversals, gateway automation and frontend settlement cutover remain incomplete.

Status: **PARTIAL**. SQLite tests cover unverified rejection, partial payment, full settlement, cash change, duplicate retry, conflicting idempotency, non-cash overpayment rejection, ledger history and table release.
