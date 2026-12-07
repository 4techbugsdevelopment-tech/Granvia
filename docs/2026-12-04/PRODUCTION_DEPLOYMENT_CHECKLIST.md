# Production deployment checklist

This is a future approval checklist. No production deployment was performed on 4 December 2026.

## 1. Release approval

- [ ] Client accepts the partial/completed statuses in the traceability matrix.
- [ ] Remaining critical UI and review-data work is completed.
- [ ] Code review and security review are approved.
- [ ] Statutory configuration is approved by the named compliance owner.
- [ ] Maintenance window, deployment owner, DBA, and rollback owner are confirmed.
- [ ] Exact release commit/tag is recorded.

## 2. Environment and secrets

- [ ] Production `DATABASE_URL`, URLs, CORS, storage, SMTP, SMS, and payment settings are verified without printing secrets.
- [ ] `MAIL_MOCK` is chosen deliberately; never test with customer documents.
- [ ] `REVIEW_ACCOUNTS_ENABLED=false` and `REVIEW_DATA_MODE=disabled` in the customer environment.
- [ ] Any Play review deployment uses a separate isolated database/environment.
- [ ] `REVIEW_ACCOUNT_CONFIG_JSON` is stored only in the approved secret manager and removed from the process environment after provisioning where supported.
- [ ] Primary Super Admin target ID/current email is verified independently.
- [ ] No `.env`, password, OTP, token, or private document is committed.

## 3. Backup and migration

- [ ] Full SQL Server backup completed with checksum.
- [ ] Restore verification completed on another database.
- [ ] Current migration history recorded.
- [ ] Migration tested on an anonymized restored copy.
- [ ] `20261204120000_play_store_review_accounts` reviewed by DBA.
- [ ] Review audit foreign key and all three indexes verified after migration.
- [ ] Existing users confirmed with `is_review_account = 0`.

Commands after setting the approved environment:

```powershell
cd nodebackend
npm.cmd ci
npx.cmd prisma generate
npx.cmd prisma migrate deploy
npm.cmd run build
```

Do not use `prisma db push` for the controlled production release.

## 4. Frontend build

```powershell
cd frontend
npm.cmd ci
npm.cmd run build
```

- [ ] Build warnings reviewed.
- [ ] Correct API base URL and CORS origin verified.
- [ ] Built asset directory deployed atomically.
- [ ] Cache/service-worker strategy reviewed so old clients do not retain incompatible assets.

## 5. Primary Super Admin update

- [ ] Existing account ID, current email, role, and target-email uniqueness confirmed.
- [ ] Dry-run output reviewed by two authorized people.
- [ ] Apply performed only after DB backup.
- [ ] Account ID and password unchanged.
- [ ] Old sessions revoked and new login verified.

```powershell
$env:PRIMARY_SUPER_ADMIN_ID='<verified-id>'
$env:PRIMARY_SUPER_ADMIN_NAME='Gurpreet'
$env:PRIMARY_SUPER_ADMIN_EMAIL='admin@granvia.llc'
npm.cmd run admin:update-primary -- --dry-run
# Remove --dry-run only after approval.
```

## 6. Pre-release tests

- [ ] Backend and frontend builds pass.
- [ ] All automated suites pass in the deployment-equivalent Node version.
- [ ] Frontend lint baseline is resolved or an explicit exception is approved.
- [ ] Cross-employer read/write security matrix passes.
- [ ] Document access/email mock tests pass.
- [ ] Dashboard transaction totals reconcile to source ledgers.
- [ ] Salary/LWF/Minimum Wage/payroll regression passes using verified fixtures.
- [ ] Desktop, tablet, mobile, and WebView checks pass.
- [ ] Migration rollback rehearsal succeeds.

## 7. Post-deployment smoke test

- [ ] API health and application shell load.
- [ ] Super Admin, limited Granvia employee, Employer, Employer Staff, and Associate login.
- [ ] Permission menus and direct API denials.
- [ ] Dashboard transaction filter, reset, total, and pagination.
- [ ] Admin Associate profile, attendance dates/hours, document preview/download, and mock-safe email path.
- [ ] Employer ownership restrictions using a second employer's IDs.
- [ ] Admin/Employer job create/edit on desktop and mobile widths.
- [ ] Salary structure, LWF preview, Minimum Wage result, payroll report, and historical record.
- [ ] Review accounts remain disabled in the customer environment.
- [ ] Error, audit, email, and application logs contain no secrets.

## 8. Monitoring

- [ ] Monitor login/403/404/422/500 rates.
- [ ] Monitor DB query time for dashboard pagination and profile queries.
- [ ] Review `review_account_audits` only in isolated review environments.
- [ ] Reconcile wallet-ledger dashboard totals with existing financial reports.
- [ ] Confirm no duplicate payroll LWF occurrence or payment record.
- [ ] Keep previous backend/frontend artifacts available for rollback.

## 9. Rollback

Trigger rollback for authentication regression, cross-employer exposure, incorrect financial/statutory output, migration incompatibility, or material transaction mismatch.

1. Disable review-account flags immediately.
2. Route traffic away from the new build or stop affected workers.
3. Restore the previous frontend and backend artifacts.
4. Restore the verified pre-deployment database backup when schema/data rollback is required.
5. Verify old health, login, permissions, wallet, attendance, and payroll flows.
6. Preserve logs/audit evidence and document the incident.

Do not manually delete financial, payroll, LWF, wallet, or audit rows as a shortcut.

## 10. Final release record

- Release commit/tag:
- Migration version:
- Backup identifier:
- Deployment start/end (IST):
- Deployer:
- DBA:
- Client approver:
- Compliance approver:
- Smoke-test evidence:
- Rollback decision/result:
