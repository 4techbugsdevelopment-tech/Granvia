# Database Migration Guide

Migration: `nodebackend/prisma/migrations/20261208120000_attendance_location_reliability/migration.sql`

## Safety characteristics

- Additive SQL Server migration only.
- No table/column deletion, truncation or historical update.
- New attendance evidence fields are nullable.
- Existing sites receive `legacy_unverified`; coordinates are preserved.
- Default policy is compatibility mode: accuracy and site enforcement are off, legacy clients are monitored.

## Added structures

- Site verification fields and `company_site_location_revisions`.
- Check-in/check-out evidence and site-coordinate snapshots.
- Location-attempt and exception evidence.
- `attendance_location_settings` singleton and audit table.
- Unique nullable `attendance_exception_id` on attendance records.

## Required rehearsal

1. Take a checksummed backup and prove restore on another SQL Server instance.
2. Record current Prisma migration status.
3. Restore an anonymised production copy.
4. Run `npm.cmd ci`, `npx.cmd prisma generate`, then `npx.cmd prisma migrate deploy` from `nodebackend`.
5. Run `npm.cmd run build` and focused tests.
6. Verify existing attendance counts and financial/payment counts are unchanged.
7. Verify all existing site coordinates remain identical and are labelled `legacy_unverified`.
8. Verify filtered unique index creation and the singleton compatibility settings row.

## Production sequence

Apply the reviewed migration before restarting a backend built from the new Prisma schema. Do not use `prisma db push`, `migrate reset`, `migrate dev`, fresh, truncate or seed commands.

## Rollback

Application rollback does not require immediately dropping additive columns. Disable strict settings, restore the prior backend/frontend, and retain new evidence for investigation. Schema removal requires separate DBA approval and a verified backup; do not drop evidence during an incident.

## Status

Prisma generation and compilation passed locally. No database migration was executed.
