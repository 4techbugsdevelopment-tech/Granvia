# Database migration guide

## Scope

This delivery adds one additive SQL Server migration:

`nodebackend/prisma/migrations/20261204120000_play_store_review_accounts/migration.sql`

It adds three columns to `users`, an index, and `review_account_audits` with two indexes and a restricted foreign key to `users`.

| Object | Change |
|---|---|
| `users.is_review_account` | Required bit, default `0` |
| `users.review_data_scope` | Nullable `NVARCHAR(50)` |
| `users.review_revoked_at` | Nullable `DATETIME2` |
| `users_is_review_account_role_idx` | Review/role lookup index |
| `review_account_audits` | Provisioning, revocation, login/request, and blocked-action audit |
| `review_account_audits_user_id_fkey` | Prevents an audited review user being deleted while audit history exists |

Dashboard transactions, Associate profiles, document email, job layout, and GC presentation reuse existing tables and require no schema changes.

## Do not run on production yet

First restore an anonymized production backup into a disposable SQL Server database. Never point the local `.env` at the live database during migration testing.

## Backup checklist

1. Confirm database server, database name, maintenance window, and rollback owner.
2. Take a full SQL Server backup and verify it can be restored.
3. Record the current migration history and application commit.
4. Stop background workers that could create users during the schema change.
5. Confirm disk space and permissions.
6. Keep review switches disabled.

Example backup command to adapt with the DBA (do not paste unverified paths into production):

```sql
BACKUP DATABASE [granvia]
TO DISK = N'<approved-backup-path>\granvia_pre_20261204.bak'
WITH COPY_ONLY, CHECKSUM, INIT, STATS = 10;
RESTORE VERIFYONLY
FROM DISK = N'<approved-backup-path>\granvia_pre_20261204.bak'
WITH CHECKSUM;
```

## Local migration procedure

```powershell
cd C:\reactprojects\granvia\nodebackend
npm.cmd install
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run build
```

Then verify:

```sql
SELECT TOP (10) is_review_account, review_data_scope, review_revoked_at
FROM users;

SELECT name FROM sys.indexes
WHERE name IN ('users_is_review_account_role_idx',
               'review_account_audits_user_id_created_at_idx',
               'review_account_audits_action_created_at_idx');

SELECT name FROM sys.foreign_keys
WHERE name = 'review_account_audits_user_id_fkey';
```

All existing users should have `is_review_account = 0`.

## Migration test

1. Apply to a disposable restored database.
2. Start the API with `REVIEW_ACCOUNTS_ENABLED=false` and `REVIEW_DATA_MODE=disabled`.
3. Confirm all normal logins and user lists still work.
4. Configure an isolated database and provision test review users using secret environment input.
5. Confirm the audit table records provision, login, request, blocked action, revoke, and restore events.
6. Confirm the FK refuses deletion of an audited user.
7. Re-run backend tests and both production builds.

## Rollback

Prisma migrations are forward-only and this migration has no automatic down script. The safest rollback after an unsuccessful production deployment is:

1. Keep review flags disabled.
2. Roll the application back to the previous build.
3. Restore the verified pre-deployment database backup if the migration caused incompatibility.

If a DBA chooses a manual schema-only rollback on a verified non-production copy, remove objects in dependency order: FK, audit table, review index, default constraint, then the three `users` columns. Do not use a hand-written rollback in production without checking for audit data and taking another backup.

## Primary Super Admin data update

This is a controlled data operation, not a migration:

```powershell
cd C:\reactprojects\granvia\nodebackend
$env:PRIMARY_SUPER_ADMIN_ID='<existing-account-id>'
$env:PRIMARY_SUPER_ADMIN_NAME='Gurpreet'
$env:PRIMARY_SUPER_ADMIN_EMAIL='admin@granvia.llc'
npm.cmd run admin:update-primary -- --dry-run
```

Review the before/after output. Apply only during an approved maintenance window by rerunning without `--dry-run`. It preserves password and account ID, checks email uniqueness, and revokes old sessions. It was not executed in this delivery.
