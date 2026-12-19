# BUGICHUGI POS — Production Deployment, Verification & Rollback Plan

**Production Firebase Project:** `gen-lang-client-0999744249`  
**Production Firestore Database ID:** `ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd`  
**Staging Firebase Project (Rehearsal First):** `bugichugi-pos-staging` (Database: `(default)`)  
**Frontend Host:** Vercel (`https://bugichugi-pos.vercel.app`)

> **Release Safety Rule:** Never deploy directly to `gen-lang-client-0999744249` without first completing staging CI, staging Firestore Rules deployment (`DEPLOY-STAGING`), and staging browser OAuth + restaurant pilot smoke tests.

---

## 1. Pre-Deployment Checklist (Gates Before Touching Production)

- [ ] `npm run lint`, `npm test`, `npm run test:vitest`, `npm run build`, and `npm --prefix functions run build` all pass on the release commit.
- [ ] GitHub Actions CI (`ci.yml`) and Staging Rules workflow (`deploy-firestore-rules-staging.yml` with `DEPLOY-STAGING`) succeeded on `main`.
- [ ] Verify GCP Workload Identity Federation (WIF) provider for `bugichugi-pos-staging`:
  - Because `deploy-firestore-rules-staging.yml` uses `environment: staging`, GitHub OIDC emits `environment: staging` in `sub` (`repo:hellobugichugistudio-netizen/Bugichugi-POS:environment:staging`).
  - Ensure the WIF `attributeCondition` allows `assertion.repository == 'hellobugichugistudio-netizen/Bugichugi-POS' && assertion.environment == 'staging'` (do **not** restrict to `assertion.ref == 'refs/heads/main'` on environment-scoped jobs unless verified against your OIDC claims).
- [ ] Staging Google OAuth login, 14-day trial onboarding, offline order queue, receipt/KOT print (`80mm` & `58mm`), and Super Admin access lock verified in `bugichugi-pos-staging`.
- [ ] Pre-deploy Firestore export taken on `gen-lang-client-0999744249` (database `ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd`).

---

## 2. Production Firestore Backup Setup (Google Cloud)

Create a versioned GCS bucket and schedule automated daily exports for the named production Firestore database:

```bash
# Set target project
gcloud config set project gen-lang-client-0999744249

# One-time: create uniform-access bucket in matching multi-region/region
gcloud storage buckets create gs://bugichugi-pos-prod-firestore-backups \
  --location=US \
  --uniform-bucket-level-access \
  --public-access-prevention

# Immediate pre-release snapshot
gcloud firestore export gs://bugichugi-pos-prod-firestore-backups/pre-release-$(date +%F-%H%M) \
  --database=ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd

# Schedule recurring daily export (Cloud Firestore Native Backups / Schedules)
gcloud firestore backups schedules create \
  --database=ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd \
  --recurrence=daily \
  --retention=14d
```

---

## 3. Controlled Production Deployment Sequence

### Mandatory Payment Environment Isolation
- `functions/src/index.ts` now refuses payment settlement unless `FIRESTORE_DATABASE_ID` is explicitly configured. It never silently falls back to the default or production database.
- Staging must use its own database ID (currently `(default)` for `bugichugi-pos-staging`) and a staging-only Cloud Function URL.
- Production must use `FIRESTORE_DATABASE_ID=ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd` and its production Cloud Function URL.
- Set `ALLOWED_ORIGINS` to the exact frontend origins for each environment. Do not share staging and production settlement URLs or database IDs.
- `VITE_SETTLEMENT_API_URL` is mandatory for payment actions. If missing, settlement fails closed; there is no client-side Firestore fallback.

### Step A: Deploy Firestore Rules (`gen-lang-client-0999744249` Named Database)
> **Important Named-Database Note:** Production uses the named Firestore database `ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd`, whereas `firebase.json` currently sets `"firestore": { "rules": "firestore.rules" }` without `"database"` (used by `(default)` on `bugichugi-pos-staging`). Either deploy production rules through the AI Studio Firebase integration (`DeployRules`) or add a named-database target in `firebase.json` / multi-db config before running `firebase deploy --only firestore:rules`.

```bash
# Confirm active account and rules diff before applying
firebase login:list
firebase deploy --only firestore:rules --project gen-lang-client-0999744249 --non-interactive
```

### Step B: Deploy Server Settlement Cloud Functions (`gen-lang-client-0999744249`)
1. Confirm `functions/.env.gen-lang-client-0999744249` (or Google Cloud Secret Manager / runtime env) sets:
   - `FIRESTORE_DATABASE_ID=ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd`
   - `ALLOWED_ORIGINS=https://bugichugi-pos.vercel.app` (plus `<CUSTOM_DOMAIN>` once cut over)
   - Note: `functions/src/index.ts` does not pass a custom `region` option to `onRequest(...)`, so Functions v2 deploys to `us-central1` by default unless configured otherwise. Record the exact `health` and `settleOrderPayment` URLs printed by `firebase deploy`.
2. Build and deploy:
   ```bash
   npm --prefix functions run build
   firebase deploy --only functions --project gen-lang-client-0999744249 --non-interactive
   ```
3. Verify the HTTPS `health` endpoint responds HTTP `200` (using the deployed URL printed in Step B.2):
   ```bash
   curl -fsSL "<DEPLOYED_HEALTH_FUNCTION_URL>"
   ```

### Step C: Update Production Frontend Env & Trigger Vercel Production Deploy
1. In **Vercel -> Project Settings -> Environment Variables (Production only)**:
   - Set `VITE_SETTLEMENT_API_URL=<DEPLOYED_SETTLE_ORDER_PAYMENT_FUNCTION_URL>` (or base function URL; confirm client path matches `src/services/settlementClient.ts`).
   - Verify `VITE_FIREBASE_ENV` is **not** set to `staging` in Production.
2. Promote the verified `main` commit in Vercel Production and wait for completion.

---

## 4. Production Smoke Verification & Monitoring

1. Run HTTP & header checks on `https://bugichugi-pos.vercel.app`:
   - `/`, `/pricing`, `/solutions`, `/demo`, `/faq`, `/robots.txt`, `/sitemap.xml` all return `HTTP 200` with HSTS, `nosniff`, and `same-origin-allow-popups`.
2. Verify Super Admin isolation (`hello.bugichugistudio@gmail.com`) and non-admin denial (`403` / redirect).
3. Verify Cloud Monitoring uptime check & alert policy on `https://bugichugi-pos.vercel.app/` and Cloud Function error rate (`health` + `settleOrderPayment`).
4. Before enabling Sentry (`VITE_SENTRY_DSN`), configure `beforeSend` scrubbing to strip customer emails, phone numbers, and order notes, and add Sentry ingest domain to CSP `connect-src` if needed.

---

## 5. Emergency Rollback Plan (Target < 10 Minutes)

| Failure Layer | Exact Rollback Command / Action | Verification After Rollback |
| :--- | :--- | :--- |
| **1. Vercel Frontend Regression** | In Vercel Dashboard -> **Deployments**, click **Instant Rollback** on the last known good deployment (or `vercel rollback`). | Load `https://bugichugi-pos.vercel.app` in incognito and check `Last-Modified` / smoke route behavior. |
| **2. Firestore Security Rules Regression** | Check out previous verified commit's `firestore.rules` and run:<br>`firebase deploy --only firestore:rules --project gen-lang-client-0999744249 --non-interactive` | Confirm tenant reads/writes succeed for active staff and cross-tenant writes still fail. |
| **3. Cloud Functions (`settleOrderPayment`) Regression** | Roll back the frontend and Cloud Functions together to the last known-good server-settlement release. **Never unset `VITE_SETTLEMENT_API_URL` as a fallback**; missing configuration intentionally blocks payment settlement. | Verify the health endpoint reports the correct environment/database and run a controlled staging payment test; confirm `paymentLedger` + order state are written only by Admin SDK. |
| **4. Accidental Data Corruption** | Restore into a **new staging/recovery database** first (never overwrite blindly without inspecting diff):<br>`gcloud firestore import gs://bugichugi-pos-prod-firestore-backups/<SNAPSHOT> --database=<RECOVERY_DB>` | Compare affected collections (`tenants`, `orders`, `paymentLedger`) before targeted reconciliation. |
