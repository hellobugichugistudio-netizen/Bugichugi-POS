# Step 3.2 — Offline Sync & Inventory Reconciliation E2E Checklist

## Safety gate

- [ ] Use a dedicated staging Firebase project and disposable test tenant only.
- [ ] Confirm the app is configured for staging before signing in.
- [ ] Do not run this checklist against production Firebase, real customer data, or the live POS tenant.
- [ ] Record the test build/commit SHA and browser/device version.
- [ ] Start with a known cloud ingredient stock of 100 units.

## Test scenario: offline orders survive refresh and reconcile exactly once

1. [ ] Sign in to the staging tenant while online and wait for the catalog/stock snapshot to finish loading.
2. [ ] Confirm the ingredient's authoritative cloud stock is 100.
3. [ ] Switch the browser/device network to offline.
4. [ ] Create Order A consuming 5 units of the ingredient.
5. [ ] Create Order B consuming 3 units of the same ingredient.
6. [ ] Confirm local stock is 92 and both orders are visible as pending sync.
7. [ ] Refresh the page while still offline.
8. [ ] Confirm both orders, pending queue entries, and stock 92 survive the refresh.
9. [ ] Restore network access and wait for automatic sync to finish.
10. [ ] Confirm both orders exist in the staging cloud exactly once.
11. [ ] Confirm cloud stock is 92 and local stock reconciles to 92.
12. [ ] Refresh again while online; confirm stock remains 92 and neither order is duplicated.

## Retry/recovery scenario

- [ ] In staging only, make a sync attempt fail transiently (for example, temporarily block the staging API request).
- [ ] Confirm the order remains queued and local stock is not deducted a second time.
- [ ] Restore connectivity and verify automatic retry succeeds.
- [ ] Confirm one cloud order and one inventory deduction effect for that client UUID.
- [ ] Reload during a pending or SYNCING state and verify the interrupted item is recovered.

## Evidence to capture

- [ ] Screenshot/video of the offline indicator and pending queue.
- [ ] Screenshot of local stock after both offline orders (expected 92).
- [ ] Staging cloud order records showing unique client UUIDs for A and B.
- [ ] Staging cloud stock after sync (expected 92).
- [ ] Network/request log showing retry and final successful acknowledgement.
- [ ] Browser console output and any errors.

## Pass criteria

All checkboxes in both scenarios pass; A and B each appear exactly once in the cloud; inventory ends at 92 locally and in staging cloud; refresh/retry/replay causes no additional deduction.

## Current verification boundary

The GitHub Actions workflow verifies the automated persistence/security tests, TypeScript check, and production build. It does not perform this browser/device E2E procedure. Mark this checklist complete only after the staging run is executed and evidence is reviewed.
