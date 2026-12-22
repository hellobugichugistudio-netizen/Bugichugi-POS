# Google OAuth for Cloudflare POS staging

## Flow

1. The browser requests `POST /api/auth/google/nonce`; the Worker stores a SHA-256 hash of a 5-minute one-time nonce.
2. The Worker generates a short-lived nonce, stores only its SHA-256 hash in D1, and returns the raw nonce.
3. Google Identity Services issues an ID token containing that nonce.
4. The browser posts `credential`, `nonce`, and an optional email hint to `POST /api/auth/google`. The nonce is consumed exactly once in D1 before a session is issued.
5. The Worker validates the RS256 signature against Google's rotating JWKS, issuer, audience, expiry, issued-at time, verified email, nonce, and authorized-party claim when multiple audiences are present.
6. The Worker consumes the nonce once, then either signs in an existing account or attaches pending workspace invitations matching the verified Google email. If public registration is explicitly enabled, a new workspace may be created; it remains disabled in staging.
7. A D1 session is created and returned as a bearer token.

## Required staging configuration

Use the staging Google OAuth Web client already configured on the QA Worker. Add the exact stable QA branch origin below to its Authorized JavaScript origins. Do not modify production OAuth settings.

- Authorized JavaScript origin: the stable QA branch preview origin `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev`.
- Authorized redirect URI: not required for the Google Identity Services ID-token popup flow.
- Cloudflare Worker plain-text variable: `GOOGLE_CLIENT_ID`.
- Cloudflare Pages preview build variable: `VITE_GOOGLE_CLIENT_ID`.
- No Google client secret is required; the Worker verifies signed ID tokens with Google's public JWKS.
- Do not configure either variable on production resources.

The OAuth client ID is public configuration, not a secret. Never commit private keys or client secrets.

## Account creation policy

- `ALLOW_PUBLIC_REGISTRATION=false` remains enforced.
- Existing accounts can sign in with verified Google identity.
- Invited users can sign in and auto-accept pending workspace invitations matching their verified Google email.
- The first owner account is created through the one-time private staging bootstrap, then can link/verify the same email with Google.
- No Firebase Auth or Firestore calls are used by this Worker flow.
- Password recovery delivery remains unavailable until an email provider is configured.
