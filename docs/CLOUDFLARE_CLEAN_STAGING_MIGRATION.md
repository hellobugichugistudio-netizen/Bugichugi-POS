# Cloudflare clean staging (migration)

This branch starts a clean Cloudflare backend for Bugichugi POS. It does not import Firebase staging or production data.

## Resources
- Cloudflare D1: `bugichugi-pos-clean-staging` (APAC)
- Database ID: `3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`
- Git branch: `migration/cloudflare-clean-staging`

## Scope
- Keep the current Cloudflare Pages frontend.
- Add one Cloudflare Worker API backed by this D1 database.
- Keep browser offline data in IndexedDB.
- Do not enable R2, paid Workers plans, Firebase Blaze, or production changes.

## Data model
The initial schema keeps common tenant records in `business_records` to avoid creating a large table for every POS feature. Orders, payment ledger, users, memberships, sessions, sync idempotency, and audit events have dedicated tables.

Financial amounts are stored as integer minor units (poisha for BDT). Client-supplied payment status must never be treated as verified.

## Status
- [x] Clean migration branch created
- [x] Empty D1 database created
- [ ] Schema applied and verified
- [ ] Worker API implemented and tested
- [ ] Frontend transport switched on staging branch
- [ ] Existing POS feature regression tests pass
- [ ] Preview deployed and smoke-tested

Do not merge to `main` or change production until the staging acceptance tests pass.
