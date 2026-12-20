# POS Bootstrap API

Endpoint: `GET /api/pos/bootstrap` (authenticated; workspace selected by `X-Business-ID`).

The endpoint returns the active workspace profile and the POS snapshot shape: categories, products, tables, orders, ingredients, movements, suppliers, purchase orders, customers, staff, expenses and audit logs. Every record is scoped by the server-resolved membership. Empty workspaces return empty arrays. The query is capped at 5,000 total business records and 500 per collection; `truncated` identifies collections exceeding their cap.

Orders from the dedicated D1 `orders` table are merged with compatible `business_records` order rows by ID. The bootstrap does not return payment secrets or private session fields.

Status: **PARTIAL**. The endpoint is implemented but the frontend remains Firebase-backed, and D1 integration tests plus full onboarding initialization remain outstanding. Apply migrations `0001`–`0005` to the clean staging database before deploying this Worker revision.
