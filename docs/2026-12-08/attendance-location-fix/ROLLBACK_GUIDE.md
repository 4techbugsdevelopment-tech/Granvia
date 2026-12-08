# Rollback Guide

Date: 8 December 2026

## Fast operational rollback

If users are being incorrectly blocked but the platform is otherwise stable:

1. In Super Admin Attendance Location Settings, change boundary uncertainty and mock-location outcomes to `review` where approved.
2. Set legacy compatibility to `monitor` or `accept` according to incident authority.
3. Increase timeout or accepted accuracy only when field evidence justifies it.
4. Retain all captured GPS evidence and policy audits; do not edit historical attendance rows.

This is the preferred first response because it is immediate, audited and does not lose evidence.

## Application rollback

1. Stop the rollout and record incident time, affected version and policy version.
2. Restore the previous backend and frontend artifacts together if their API contract requires it.
3. Restart all backend workers on the same artifact and verify health checks.
4. Re-publish the previous frontend and clear/revalidate CDN caches.
5. Pause the Android staged rollout. Play Store rollback cannot instantly remove an already installed binary, so keep the server compatibility path available.
6. Run attendance, exception and settlement smoke tests before reopening operations.

## Database rollback policy

The migration is additive and the safest rollback is normally to leave the new nullable columns/tables in place while the old application ignores them. Dropping them would destroy captured evidence and policy audit history.

Only consider a schema reversal when an authorised database owner has:

- confirmed no new evidence must be retained;
- taken and verified a backup;
- checked foreign keys and the unique exception index;
- prepared an explicit reviewed SQL change for that exact database.

Never run destructive reset, fresh, force or seed commands against production.

## Financial and attendance safety

- Do not delete an attendance row to retry settlement.
- Use the unique exception-to-attendance link to determine whether an approved exception was already materialized.
- Reconcile Employer and Associate wallet ledgers before any manual correction.
- Keep Weekly and Monthly work in payroll; never convert it into a Daily settlement workaround.

## Verification after rollback

- Supported old and new clients can load the public configuration.
- Existing attendance history and site snapshots remain readable.
- Check-in/check-out and exception approval cannot create duplicates.
- Wallet and payroll reports match pre-incident totals.
- Settings and site revision audits remain available.

Record the final incident decision, artifact versions, database state and any temporary compatibility setting. Schedule a controlled forward fix instead of leaving emergency values undocumented.
