# POS Bootstrap API

Endpoint: `GET /api/pos/bootstrap` (authenticated; workspace selected by `X-Business-ID`).

The endpoint returns the active workspace profile and the POS snapshot shape: categories, products, tables, orders, ingredients, movements, suppliers, purchase orders, customers, staff, expenses and audit logs. Every record is scoped by the server-resolved membership. Empty workspaces return empty arrays. The query is capped at 5,000 total business records and 500 per collection; `truncated` identifies collections exceeding their cap.

Orders from the dedicated D1 `orders` table are merged with compatible `business_records` order rows by ID. The bootstrap does not return payment secrets or private session fields.

Status: **COMPLETE (API)**. The Cloudflare frontend calls this endpoint through the same-origin Pages proxy; CI confirms the active import graph contains no Firebase runtime imports. Empty-workspace and tenant-isolation behavior are covered by Worker integration tests. First-owner creation and authenticated browser onboarding remain blocked until the staging OAuth client ID and one-time bootstrap secret are configured. Apply migrations `0001`–`0010` to the clean staging database before deploying this Worker revision.
