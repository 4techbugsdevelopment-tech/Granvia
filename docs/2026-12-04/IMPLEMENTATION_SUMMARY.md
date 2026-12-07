# Granvia meeting implementation summary

Date: 4 December 2026  
Environment: local source workspace only  
Deployment status: **not deployed**

## Outcome

This delivery adds the shared foundations for dashboard transaction monitoring, scoped Associate profiles, individual document email, four-column job forms, controlled Super Admin identity updates, and protected Google Play review accounts. It also preserves and reuses the existing salary, payroll, LWF, Minimum Wage, role, report, wallet, and attendance implementations.

The production frontend and backend builds pass. This is not yet a production-approval declaration: several meeting requirements remain partial and local database/browser/device testing was not possible in this workspace.

## Implemented in this delivery

### Dashboard transactions

- Added a reusable dashboard transaction table for Super Admin and Employer.
- Reads existing employer and Associate wallet ledgers; no duplicate financial store was introduced.
- Supports today, week, month, custom dates, user type, transaction type, pagination, reset, summaries, visible role labels, and a colour legend.
- Super Admin queries are platform-wide. Employer queries are restricted by the authenticated employer ID at database-query level.
- Delegated Granvia employees require the existing `platform.wallet` permission.

### Associate profile and document sharing

- Added a platform-wide Super Admin profile API and an employer-scoped profile API.
- Profiles return personal/verification data, employment and hiring history, attendance summary/detail, and authorized documents.
- Employer queries require an existing relationship with the Associate and return only that employer's jobs and attendance.
- Added an Admin profile detail experience with attendance date filters and document email action.
- Added protected Admin and Employer document-email APIs, email validation, file-existence checks, access checks, attachments, and email audit details.
- `MAIL_MOCK=true` or `NODE_ENV=test` prevents external delivery during testing.

### Job editing and calculation review

- Admin and Employer job forms now use a responsive one/two/four-column grid.
- Existing job fields and validation were retained.
- Calculation inputs already used reactive `onChange` handling; the server remains authoritative for salary, LWF, and Minimum Wage calculation.

### Granvia Currency display

- Added shared `CurrencyAmount` and `formatGC` utilities using the existing Granvia logo.
- Applied them to the new dashboard transactions and selected job, wallet, and salary views.
- Stored values, payment gateway currency, statutory calculations, and legally meaningful INR displays were not changed.
- A full application-wide GC conversion remains pending.

### Super Admin identity update

- Added `npm run admin:update-primary -- --dry-run` and controlled apply mode.
- It updates the existing account selected by ID or current email, preserves ID/password/relations, checks email uniqueness, and revokes existing sessions after an applied identity change.
- Defaults are `Gurpreet` and `admin@granvia.llc`; no password or production data is embedded.
- The command was not applied to any database.

### Protected Google Play review accounts

- Added review-account flags, isolated-scope metadata, revocation time, and audit history.
- OTP-free direct login is restricted to database-designated review accounts and requires both `REVIEW_ACCOUNTS_ENABLED=true` and `REVIEW_DATA_MODE=isolated`.
- Normal users retain the existing login/OTP behavior.
- Review users are hidden and protected in normal administration paths.
- Review Super Admin mutations are blocked. Financial/external mutations are blocked for every review account. Requests are audited.
- Added an operator-only provision/revoke/restore command driven by secret JSON; plaintext credentials are not committed.
- Representative isolated jobs, attendance, and documents are not yet seeded; review accounts must not be enabled until this is completed and verified.

## Existing functionality verified and retained

- Granular Granvia employee and Employer Staff permission models.
- Employer Staff company scoping and company-role assignment.
- Dynamic salary structures and server-side calculation.
- Effective-dated LWF policy versions, payroll snapshots, duplicate-period controls, liabilities, remittances, corrections, and reversals.
- Minimum Wage notifications, approval workflow, mappings, resolution, compliance audits, and advisory job warnings.
- Operational and financial report foundations.
- Existing wallet and attendance stores as the financial/operational sources of truth.

## Important architectural decisions

1. Ownership checks are applied in backend queries; frontend filtering is never treated as authorization.
2. Existing ledgers are reused for dashboard data.
3. Historical payroll stores salary, attendance, and policy snapshots; new policy versions do not silently rewrite old results.
4. Minimum Wage remains advisory in the present product contract: below-rate or unresolved results are recorded but do not block job save/approval.
5. GC is presentation branding, not a new currency or conversion system.
6. Review access fails closed unless isolated mode is explicitly enabled.
7. No production migration, live email/SMS, payment, account update, deployment, push, or Play submission was performed.

## Partial or pending meeting scope

- Employer UI integration for the comprehensive Associate profile and document-email button.
- Full job/company/site drill-down analytics and all requested clickable detail paths.
- Full comprehensive Employer profile drill-down.
- Full application-wide GC replacement, especially mobile, notifications, all reports, wallets, and settlements.
- Complete review-role provisioning for every supported staff variant and representative isolated review data.
- Local migrated-database, browser, tablet, mobile, WebView, SMTP delivery, and end-to-end testing.
- Word guide generation because no DOCX generator is installed.

See `REQUIREMENT_TRACEABILITY_MATRIX.md` and `LOCAL_TESTING_REPORT.md` for the exact status and evidence.
