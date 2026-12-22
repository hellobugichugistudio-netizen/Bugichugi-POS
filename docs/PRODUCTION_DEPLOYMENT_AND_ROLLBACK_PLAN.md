# BUGICHUGI POS — Production Deployment, Verification & Rollback Plan

**Audit date:** 2026-12-22  
**Temporary URL selected by founder:** `https://bugichugi-pos.vercel.app`  
**Final custom domain:** Deferred.  
**Release rule:** Production remains disabled until the founder explicitly approves the target backend, exact commit, URL and release actions.

## 1. Current verified production state

This is a hybrid transition. Do not assume the old Firebase production path and the newer Cloudflare path are interchangeable.

| Component | Current verified state |
|---|---|
| Vercel project | `bugichugipos` |
| Vercel production alias | `https://bugichugi-pos.vercel.app` |
| Current Vercel production commit | `08501dc68569bde6e9b8351cef29f3016a4fef1a` (older Firebase build) |
| Vercel login | Live check returned `auth/api-key-not-valid`; not launch-ready |
| Cloudflare Pages project | `bugichugi-pos-preview` |
| Cloudflare Pages production deployment | Disabled |
| Production Worker | `bugichugi-pos-production-api` |
| Production D1 | `bugichugi-pos-production` (`767500bb-704f-4349-b2d9-e58f3890e49e`) |
| Production D1 migrations | `0001`–`0016`; migration `0017` not applied |
| Production Worker AI binding | Not configured |
| Production Worker allowed browser origin | Currently only `https://bugichugi-pos-preview.pages.dev`; the selected Vercel origin is not allowlisted |
| Production registration | Disabled |
| Production AI Assistant | Disabled by `VITE_AI_ASSISTANT_ENABLED=false` in Cloudflare production Pages configuration |

Cloudflare Pages production environment variables and service binding have been prepared for a future same-origin Cloudflare release. This is configuration preparation only; no production build has consumed it and no production traffic was switched.

## 2. Release-path decision — must be explicit

Choose and approve one backend path before preparing the release:

### Path A — retain Firebase on Vercel for the initial launch

- Resolve the Firebase Authentication error on `bugichugi-pos.vercel.app`.
- Verify the production Firebase Web App config belongs to project `gen-lang-client-0999744249` and that its API key exists, matches the Web App, and has the required Firebase Authentication APIs.
- Verify Firebase Authentication authorized domains include the selected Vercel host.
- Rebuild and deploy only after explicit production approval.
- Do not point this build at the Cloudflare D1 Worker.

### Path B — cut Vercel over to the Cloudflare production Worker/D1 backend

- Set and verify Vercel production build variables for the Cloudflare backend; do not rely on the Vercel default Firebase compatibility path.
- Add `https://bugichugi-pos.vercel.app` to the production Worker `ALLOWED_ORIGINS` only after approval.
- Verify the Google OAuth client used by the Cloudflare Worker authorizes the exact Vercel JavaScript origin.
- Verify the production Pages service binding and same-origin API routing remain correct for the Cloudflare Pages path.
- Complete first-owner provisioning safely. Production public registration is disabled.
- Apply migration `0017` only if production AI is explicitly approved. Otherwise keep AI disabled and do not apply the AI usage migration solely for launch.
- Run a complete production acceptance test only after the above gates pass.

Do not combine Firebase Auth with Cloudflare D1 by assumption. The Vercel build currently selects the Firebase-compatible context unless its backend selection is explicitly configured.

## 3. Pre-release gates

- [ ] Founder confirms Path A or Path B and approves the exact production change set.
- [ ] Latest main commit has successful GitHub Actions checks.
- [ ] Latest non-production QA preview is deployed and smoke-tested.
- [ ] QA owner, manager and cashier tests are complete using synthetic data.
- [ ] Google OAuth exact origin and sign-in are verified for the selected host.
- [ ] Production API health and browser-origin/CORS behavior are verified for the selected host.
- [ ] Production D1 backup is downloaded, archived in an approved private location and restore-tested in a disposable database.
- [ ] Production Worker version and D1 migration state are recorded.
- [ ] Support owner, coverage and incident escalation are confirmed.
- [ ] Pricing/trial policy and manual-payment disclosure are approved.
- [ ] AI is either explicitly disabled for launch or separately prepared, approved and tested.

## 4. Controlled production release sequence

1. Record the approved commit SHA, target host, backend path, Worker version, D1 migration state, backup artifact location and rollback owner.
2. Re-run CI on the exact approved commit.
3. Verify the backup artifact can be downloaded and restored to a disposable database. A Time Travel bookmark or an export job without an archived SQL file is not a verified backup.
4. Review the production environment variables, Worker bindings, CORS allowlist and OAuth origins. Compare the diff with the approved release plan.
5. Review any D1 migration SQL. Do not apply migration `0017` unless AI is part of the approved release.
6. Obtain explicit founder confirmation immediately before enabling any production deployment or changing live traffic.
7. Deploy only the approved target. Do not enable both Vercel and Cloudflare production paths simultaneously unless a deliberate traffic strategy has been reviewed.
8. Run read-only health checks, then a controlled synthetic/approved acceptance workflow. Do not create fake payments or real customer transactions.
9. Verify authentication, tenant isolation, role permissions, order creation, inventory/ledger consistency, manual payment records, daily close and offline recovery.
10. Record the final release SHA, deployment URL, Worker version, migration state, test evidence and rollback decision.

## 5. Rollback procedure

### Frontend rollback

- Reassign the selected host to the last known-good deployment using the hosting provider's rollback/alias mechanism.
- Verify the rollback deployment uses the matching backend configuration and API origin.
- Do not assume a previous Firebase frontend can safely use the Cloudflare production Worker, or vice versa.

### Worker rollback

- Record the active production Worker version before deployment.
- If the new Worker causes errors, restore the last known-good Worker version through the approved Cloudflare rollback procedure.
- Re-verify D1 binding, environment variables, allowed origins and API health after rollback.

### D1/schema rollback

- A frontend/Worker rollback does not reverse a D1 schema migration.
- Prefer forward-fix migrations where possible.
- If data restoration is required, restore the verified backup into a separate recovery database first, validate it, and obtain explicit approval before any production database replacement or data replay.
- Never drop tables, delete production rows or run an unreviewed destructive migration as a rollback shortcut.

## 6. Current hard blockers

1. The selected Vercel URL is still on an older Firebase deployment and its sign-in returns `auth/api-key-not-valid`.
2. QA Google sign-in returns `origin_mismatch` until the exact QA preview origin is added to the OAuth client.
3. The isolated QA workspace has no owner account yet; registration remains disabled and the one-time QA bootstrap secret is not configured.
4. No authenticated QA business E2E acceptance has been completed.
5. The production Worker does not allow the selected Vercel origin.
6. Production AI binding and migration `0017` are absent; the feature is disabled in production.
7. A production D1 export job was generated but the SQL file was not downloaded/archived. D1 `PRAGMA integrity_check` was not verified because the API returned `SQLITE_AUTH`.

**No production deployment, production migration, production Worker change or live traffic switch has been performed in this audit.**
