# BUGICHUGI POS — Backup, Disaster Recovery & Monitoring SOP

**Audit date:** 2026-12-22  
**Product:** BUGICHUGI POS (BUGICHUGI DIGITAL)  
**Timezone:** `Asia/Dhaka` (UTC+06:00)  
**Current transition:** Cloudflare Workers + D1 is the prepared production backend; the selected Vercel URL still serves an older Firebase build. Follow the release-path decision in `docs/PRODUCTION_DEPLOYMENT_AND_ROLLBACK_PLAN.md`.

## 1. Current database inventory and backup truth

| Environment | Database | Current verified state |
|---|---|---|
| Existing staging | `bugichugi-pos-clean-staging` | Contains existing staging users/business data. Do not use for disposable QA. |
| Isolated QA | `bugichugi-pos-qa-20261222` | Separate APAC database; migrations 0001–0017 applied; zero users, businesses, memberships, orders, payments and AI usage rows at audit time. |
| Production | `bugichugi-pos-production` | Migrations 0001–0016; migration 0017 not applied; core business tables were verified empty at audit time. |

- A production D1 export job was generated during the audit, but its SQL file was not downloaded and archived. This is **not** a verified durable backup.
- A D1 Time Travel bookmark was created/available, but a bookmark is not a portable SQL export and is not a restore rehearsal.
- `PRAGMA integrity_check` could not be verified through the Cloudflare API because it returned `SQLITE_AUTH`. Do not mark database integrity as passed.
- No production database writes or migrations were performed in this audit.

## 2. D1 backup procedure

Use the Wrangler version and D1 bindings defined by the repository. Confirm the selected database name before running any command.

### Full schema + data export

Run during a low-traffic window because a D1 export can temporarily block other database requests:

```bash
mkdir -p ./private-backups
npx wrangler d1 export bugichugi-pos-production \
  --remote \
  --output="./private-backups/bugichugi-pos-production-$(date +%F-%H%M).sql"
```

Then:
1. Confirm the command completed successfully and the output file exists and is non-empty.
2. Calculate a SHA-256 checksum and record the export timestamp, database name and migration state.
3. Encrypt the export and store it in an approved private backup location with access limited to authorized operators.
4. Do not commit production SQL exports, database dumps, credentials or customer data to Git.
5. Record retention and deletion dates. Keep at least one separately stored backup before a production migration or release.

### Schema-only export

Use `--no-data` only when a schema snapshot is specifically required. It is not a substitute for a full backup:

```bash
npx wrangler d1 export bugichugi-pos-production \
  --remote \
  --no-data \
  --output="./private-backups/bugichugi-pos-production-schema-$(date +%F).sql"
```

Official command reference: https://developers.cloudflare.com/d1/cli-commands/

## 3. Restore rehearsal — disposable database only

Do not restore a production export over production as a test.

1. Create a new disposable D1 database with a clearly marked restore-test name.
2. Restore the archived SQL export into that disposable database using Wrangler's remote file execution/import procedure.
3. Verify expected tables, indexes, migration state, row counts and representative records.
4. Run the application/API against the disposable database only.
5. Record restore duration, any warnings, row-count comparisons and the operator who completed the rehearsal.
6. Delete the disposable restore-test database only after the evidence has been recorded and the owner approves cleanup.

Example restore command after creating and confirming a disposable target database:

```bash
npx wrangler d1 execute bugichugi-pos-restore-test \
  --remote \
  --file="./private-backups/bugichugi-pos-production-YYYY-MM-DD-HHMM.sql"
```

Never substitute the production database name in the restore command. A production restore/replacement requires a separate explicit founder approval and a reviewed recovery plan.

## 4. Backup cadence and recovery targets

The following are operational recommendations, not a public SLA. Final cadence, retention, RPO and RTO must be approved against the support/monitoring capacity.

- Before every production schema migration or release: full D1 export and verified archive.
- Daily: scheduled full export once automation, private storage, alerting and restore testing are implemented.
- Before major menu/recipe changes: workspace catalog JSON export by the workspace owner.
- After any restore: compare row counts, migration state, tenant boundaries and critical ledger totals.

Do not publish RPO/RTO numbers until scheduled backup completion and restore rehearsal have been measured.

## 5. Workspace-level catalog backup

Where the active application exposes the Account Profile backup feature:
1. Export the workspace catalog before major menu, ingredient or recipe changes.
2. Store the JSON in a private, access-controlled location.
3. Restore only into the intended workspace after verifying the selected business ID.
4. Confirm categories, products, ingredients, recipes and tables before returning the outlet to service.

A catalog JSON export is not a full D1 database backup. It does not replace a database export.

## 6. Offline queue and shift-close recovery

- Check the POS sync status and open `/pos/sync` before clearing browser data or changing devices.
- Never clear site data, uninstall the browser or reset the terminal while pending or failed offline queue items remain.
- Review sanitized diagnostics and the last sync error. Retry only after resolving the underlying condition.
- Confirm the server response and the workspace ledger before treating an offline action as synchronized.
- Cash, bKash, Nagad, Card and Bank Transfer entries are manual records. Do not represent them as verified gateway payments.
- At shift close, reconcile cash and manual payment records against the POS ledger and supporting provider/bank evidence.

## 7. Monitoring and incident response

Monitoring is not considered complete until an owner, alert route and response coverage are confirmed.

Minimum checks to implement and verify:
- Cloudflare Worker error rate, CPU/duration and deployment/version status.
- D1 availability, query errors, database size and migration state.
- Pages build/deployment status and production deployment gate state.
- Authentication failures, Google OAuth errors and repeated session failures.
- Offline queue failure/retry trends and payment-ledger reconciliation exceptions.
- Backup job success, backup age, archive integrity and restore-test age.

For an incident:
1. Record time in `Asia/Dhaka`, affected environment, deployment SHA and Worker version.
2. Stop further release activity; do not disable or delete audit/payment records.
3. Preserve logs and sanitized diagnostics. Do not copy passwords, tokens or API secrets into tickets.
4. If the issue is deployment-related, use the frontend/Worker rollback procedure in `docs/PRODUCTION_DEPLOYMENT_AND_ROLLBACK_PLAN.md`.
5. If data integrity is uncertain, freeze risky write operations and escalate to the founder before any database restore or destructive repair.
6. Communicate only verified impact and next update time to affected customers.

## 8. Current outstanding backup/monitoring gates

- [ ] Download and archive a full production D1 SQL export in an approved private location.
- [ ] Perform a restore rehearsal into a disposable D1 database and record evidence.
- [ ] Verify a repeatable backup schedule, retention and alerting.
- [ ] Verify Worker/D1 monitoring and alert ownership.
- [ ] Verify an incident owner, support coverage hours and escalation route.
- [ ] Verify D1 integrity using an approved method; the API `SQLITE_AUTH` response means this audit did not pass `PRAGMA integrity_check`.

**Production safety:** Do not run production migrations, restore production data, or enable production traffic as part of routine backup testing.
