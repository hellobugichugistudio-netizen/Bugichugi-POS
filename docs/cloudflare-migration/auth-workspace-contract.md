# Cloudflare Authentication & Workspace Contract (Phase 1)

Status: **PARTIAL**. This contract is the migration target; the frontend is not yet switched from Firebase.

## Authentication

- `POST /api/auth/login` — `{ email, password }`; returns a 7-day bearer token, user, primary workspace and workspace list.
- `POST /api/auth/register` — closed unless `ALLOW_PUBLIC_REGISTRATION=true`. It remains disabled in staging. Passwords must be 12–128 characters.
- `GET /api/auth/me` — current user and current workspace membership.
- `POST /api/auth/refresh` — rotates the bearer token and extends its 7-day expiry. Clients must replace the in-memory token immediately.
- `POST /api/auth/logout` — revokes the current session.
- `POST /api/auth/password/change` — `{ currentPassword, newPassword }`; updates the password and revokes other sessions.
- `POST /api/auth/password/recovery` — intentionally returns 503 until a verified email-delivery provider and recovery workflow are configured. No recovery token is disclosed.

Bearer tokens are random 256-bit values; only SHA-256 token hashes are stored in D1. Passwords use PBKDF2-SHA-256 with per-password random salt and a bounded iteration count; derived digests are compared in constant time. The 120,000-iteration setting still requires production Worker CPU profiling against the 10 ms Free-plan invocation limit before wider rollout. Login and registration attempts use hashed IP/email keys in D1 with a 15-minute window.

## Workspace contract

- `GET /api/workspaces` — returns only workspaces for which the authenticated user has a membership.
- `POST /api/workspaces` — creates a workspace owned by the current user.
- `POST /api/workspaces/select` — `{ businessId }`; validates membership and returns the selected workspace.
- Subsequent requests send `X-Business-ID: <workspace-id>`. The Worker resolves that ID against the authenticated user's active memberships (`is_active = 1`); inactive or unassigned IDs are rejected before tenant-scoped handlers run.

Stored membership roles remain `owner`, `admin`, `manager`, `cashier`, and `staff`. The existing frontend's `KITCHEN_STAFF` role maps to the least-privileged `staff` membership until the complete role matrix is migrated and regression-tested. No client-supplied tenant ID is trusted for authorization.

## Security and rollout limitations

- Public registration remains disabled.
- Password recovery is blocked pending an email delivery provider.
- Email verification and Google OAuth are not yet implemented in the Worker; settlement therefore fails closed for all currently unverified accounts.
- Google sign-in remains in the existing Firebase frontend until OAuth migration is implemented and tested in Phase 7; it has not been silently removed.
- Invitation records are provisioned in the schema, but issue/accept endpoints and email delivery are not yet implemented.
- This phase does not migrate POS CRUD, bootstrap, orders, settlement, offline replay, or frontend auth.
- Do not deploy until D1 migration and Worker tests pass in isolated staging.


## Staff invitations

- `POST /api/pos/staff` creates a seven-day, tenant-scoped invitation for manager, cashier, kitchen staff, or (primary owner only) another owner.
- The D1 table stores only a SHA-256 token hash. The raw one-time invitation token is returned once for the owner/admin to share manually.
- `POST /api/workspaces/invitations/accept` requires an authenticated account with a verified email matching the invitation. The membership insert and invitation acceptance are performed in a D1 batch.
- `PATCH /api/pos/staff/:id` can revoke a pending invitation or update an existing membership role/active state. The primary owner cannot be deactivated.
- Kitchen staff maps to the least-privileged D1 role `staff`; the API serializes it back as `KITCHEN_STAFF`.
- No invitation email is sent automatically. Email verification is currently blocked until the staging Google OAuth / verification flow is configured.


## One-time staging owner bootstrap

- `POST /api/auth/bootstrap` is separate from public registration and only accepts `Authorization: Bootstrap <token>`.
- Configure `STAGING_BOOTSTRAP_TOKEN` as a Worker **Secret** (never a plain-text variable or repository file) before using it.
- The endpoint checks that both `users` and `businesses` are empty, rate-limits attempts by client IP, creates the first owner/business/session atomically, and returns HTTP 409 after the first account exists.
- It does not set `email_verified_at`. Payment settlement therefore remains fail-closed until a verified Google identity flow is configured.
- After creating the first owner, remove the `STAGING_BOOTSTRAP_TOKEN` secret from the staging Worker. Public `/api/auth/register` remains disabled.
- The endpoint is staging-only and must not be configured on production resources.
