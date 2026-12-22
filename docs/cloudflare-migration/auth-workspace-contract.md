# Cloudflare Authentication & Workspace Contract

Status: **PARTIAL** — Worker auth/session/workspace endpoints and the frontend provider are implemented; staging identity secrets and authenticated browser acceptance are still pending.

## Authentication endpoints

| Endpoint | Contract | Status |
|---|---|---|
| `POST /api/auth/login` | Email/password login | Implemented |
| `POST /api/auth/register` | Email/password + initial workspace | Implemented, disabled in staging |
| `POST /api/auth/google/nonce` | Five-minute, one-time OIDC nonce | Implemented |
| `POST /api/auth/google` | Verify Google ID token, sign in, accept matching workspace invitations | Implemented; requires staging `GOOGLE_CLIENT_ID` |
| `POST /api/auth/bootstrap` | One-time first-owner bootstrap | Implemented; requires staging `STAGING_BOOTSTRAP_TOKEN` |
| `GET /api/auth/me` | Current user, active workspace and memberships | Implemented |
| `POST /api/auth/refresh` | Rotate session token and extend expiry | Implemented |
| `POST /api/auth/logout` | Revoke current session | Implemented |
| `POST /api/auth/password/change` | Change password and revoke other sessions | Implemented |
| `POST /api/auth/password/recovery` | Recovery request | Fails closed with 503 until verified email delivery is configured |
| `PATCH /api/auth/profile` | Update user profile | Implemented |

Passwords must be 12–128 characters. Password hashes use PBKDF2-SHA-256 with a per-password random salt and bounded iteration count; only the derived hash is stored. Session tokens are random high-entropy values; D1 stores SHA-256 token hashes, never raw tokens. Login attempts are rate-limited using hashed client/IP identifiers in D1.

## Browser session security

The Cloudflare Pages preview calls the Worker through a same-origin Pages Function proxy. For browser-origin requests, the Worker sets a `__Host-bugichugi_pos_session` cookie with `HttpOnly; Secure; SameSite=Lax; Path=/`; the raw bearer token is omitted from the JSON response. Cookie-authenticated state-changing requests require an allowlisted `Origin`. The frontend uses `credentials: include` and does not persist bearer tokens in localStorage or sessionStorage.

Non-browser API clients and automated tests may use `Authorization: Bearer <token>`. Refresh rotates the token and revokes the previous session hash. Session expiry is seven days.

## Google OIDC

1. Browser requests `POST /api/auth/google/nonce`.
2. Worker stores only the SHA-256 hash of a random nonce with a five-minute expiry.
3. Google Identity Services returns a signed ID token containing that nonce.
4. Browser posts the credential and nonce to `POST /api/auth/google`.
5. Worker verifies RS256 signature against Google's rotating JWKS, issuer, audience, expiry, issued-at time, verified email, nonce and `azp` when applicable.
6. The nonce is consumed once. The Worker signs in an existing account or accepts pending invitations matching the verified Google email.
7. The Worker issues a D1 session.

The verification code is implemented and covered by a signed-JWT integration test. The QA Worker and Pages preview now have `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` configured. Add `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev` to the OAuth client's Authorized JavaScript origins before browser sign-in; the QA Worker CORS allowlist already includes this origin.

## Workspace and role contract

- `GET /api/workspaces` — only memberships belonging to the authenticated user.
- `POST /api/workspaces` — creates a workspace owned by the current user.
- `POST /api/workspaces/select` — validates the requested membership before switching the active workspace.
- Every data request resolves `X-Business-ID` against an active membership; client-supplied tenant IDs are never trusted as authorization.
- Inactive memberships are rejected.
- Stored roles: `owner`, `admin`, `manager`, `cashier`, `staff`. API/UI maps `staff` to `KITCHEN_STAFF`.
- Kitchen staff is restricted to kitchen/order-status capabilities. Financial settlement is limited to owner, manager or cashier and additionally requires verified email.

### Staff invitations

- `POST /api/pos/staff` creates a seven-day tenant-scoped invitation for manager, cashier, kitchen staff, or another owner (primary owner only).
- Only a SHA-256 token hash is stored. The one-time raw token is returned to the inviter for manual sharing.
- `POST /api/workspaces/invitations/accept` requires an authenticated verified email matching the invitation.
- Google OIDC login automatically accepts pending invitations for the verified Google email.
- `PATCH /api/pos/staff/:id` updates membership role/active state or revokes a pending invitation. The primary owner cannot be deactivated.
- No invitation email delivery provider is configured.

## One-time staging owner bootstrap

- `POST /api/auth/bootstrap` accepts `Authorization: Bootstrap <token>`.
- Configure `STAGING_BOOTSTRAP_TOKEN` as a Worker Secret (not a plain-text variable or repository file), then open `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev/auth/bootstrap` to submit the one-time token and first-owner details over HTTPS.
- It only succeeds while both `users` and `businesses` are empty, is rate-limited by client IP, and creates the first owner/business/session atomically.
- It does not mark the email verified. The owner can verify/link the same email with Google after the staging OAuth client is configured.
- The `/auth/bootstrap` form keeps the token only in component memory and clears it after submission. Remove the secret after first-owner creation. Public `/api/auth/register` remains disabled.

## Outstanding acceptance work

- Add the stable QA branch preview origin to the staging Google OAuth Web client's Authorized JavaScript origins. Worker/Pages client ID configuration is already present.
- Set a one-time `STAGING_BOOTSTRAP_TOKEN`, create the staging owner, then remove that secret.
- Configure a verified email-delivery provider before password recovery or invitation emails can be enabled.
- Benchmark PBKDF2 CPU on a real Workers Free invocation; Node/SQLite tests do not prove compliance with the 10 ms Workers Free CPU budget.
- Run authenticated browser E2E for Google/password login, workspace switching, invitation acceptance and logout.
