# Requirement traceability matrix

Status meanings: **Completed** = implemented and locally verified to the stated extent; **Partial** = useful implementation exists but the full meeting acceptance criteria are not met; **Already implemented** = source audit found an existing implementation; **Blocked** = the stated verification could not safely be performed.

| ID | Requirement | Status | Implementation evidence | Database | Test evidence / limitation |
|---|---|---|---|---|---|
| 2 | Repository audit | Completed | Existing roles, routes, services, Prisma schema, migrations, dirty Git state, salary, wallet, attendance, LWF and Minimum Wage reviewed | None | Source audit; unrelated changed docs preserved |
| 3 | Super Admin / Employer parity | Partial | Shared dashboard component; shared profile/email services; scoped APIs in `adminRoutes.ts` and `employerRoutes.ts` | None | Query-level ownership implemented; several Employer UI paths remain partial |
| 4 | Dashboard transactions | Completed | `DashboardTransactions.tsx`, `dashboardTransactionService.ts`, `dashboardTransactionController.ts`, Admin and Employer dashboards | None; existing ledgers reused | Both builds pass; no migrated-DB/browser E2E |
| 5 | Hiring workflow and analytics | Partial | Existing hiring/report endpoints and screens retained | None | Existing suites partly exercised; full requested drill-down not added |
| 6 | Attendance management | Partial | Existing attendance filters/reports plus new profile attendance summary, detail, hours and date filters | None | Source/build verified; absent days are explicitly unavailable where no roster exists |
| 7 | Comprehensive Associate profile | Partial | `associateProfileController.ts`, `associateProfileService.ts`, enhanced `GuardList.tsx` | None | Admin UI implemented; Employer API implemented; Employer profile UI not completed |
| 8 | Individual document email | Partial | `guardDocumentController.ts`, `mailService.ts`, Admin UI email action, Admin/Employer routes | Existing email audit store reused | Mock mode added; no real delivery; Employer UI button pending |
| 9 | Four-column Edit Job layout | Completed | `JobApprovals.tsx`, `EmployerApp.tsx` responsive 1/2/4-column grids | None | Frontend build passes; no viewport screenshots |
| 10 | Create/Edit calculations | Already implemented | Existing controlled fields and `SalaryStructurePanel`; backend `salaryStructureService.ts` authoritative | None | Salary/LWF/Minimum Wage suites 39/40; one legacy permission expectation fails |
| 11 | Employer Staff roles | Already implemented | Existing role/company employee controllers, middleware and UI | Existing 20261113 migration | Company employee tests 2/2 pass; access/deletion tests 10/10 pass |
| 12 | Primary Super Admin update | Completed (mechanism) | `scripts/update-primary-super-admin.ts`; `admin:update-primary` | Data update only when operator executes | Not executed; requires dry-run and approved maintenance window |
| 13 | Comprehensive Employer profile | Partial | Existing Admin Employer profile, company, site, staff and job services retained | None | Full posted-job analytics drill-down acceptance not completed |
| 14 | Employer Manage Jobs | Partial | Existing Employer job CRUD/application flows plus responsive form retained | None | Ownership source-reviewed; no browser E2E |
| 15 | Salary reports/bifurcation | Already implemented / Partial | Dynamic salary structures, payroll, payslips, LWF liabilities, Employer reports | Existing salary/LWF/payroll schema | Financial suites mostly pass; full meeting filter/export matrix not browser-tested |
| 16 | GC + Granvia logo | Partial | New `CurrencyAmount.tsx`; selected dashboard/job/wallet/salary views converted | None; stored values unchanged | Frontend build passes; application-wide audit remains |
| 17 | Play review accounts | Partial | Review flags, auth/middleware protection, audit model, operator script, test | `20261204120000_play_store_review_accounts` | New tests 3/3 pass; demo dataset and live review-environment proof pending |
| 18 | Database/migrations | Completed for new schema | Additive review-account migration with index/audit FK | One migration | Migration not executed against any DB; backup/rollback documented |
| 19 | UI/UX/performance | Partial | Shared components, server pagination, loading/empty/error states, responsive job grids | None | Builds pass; full lint baseline fails; device testing not done |
| 20 | Execution sequence | Completed as practical | Audit, implementation, focused checks, documentation | N/A | Independent tasks continued despite environment blockers |
| 21 | Consolidated local testing | Partial / Blocked | Builds and focused Node suites executed locally | No local migrated DB available | 82/84 assertions passed; browser/device/DB integration blocked |
| 22 | LWF and Minimum Wage guide | Partial | Complete Markdown source plus PDF generated from source | None | DOCX unavailable; no screenshots/configured statutory values available |
| 23 | Final deliverables | Partial | All Markdown deliverables under `docs/2026-12-04/`; PDF generated | None | DOCX not generated because dependency is unavailable |
| 24 | Completion report | Completed | This matrix, summary, test report, migration, access, role, deployment and user guides | N/A | Reports distinguish verified, partial and blocked work |
| 25 | Restrictions | Completed | No deployment/live DB/email/SMS/payment/push/Play submission | No live mutation | Git status and execution log reviewed |

## Key file map

### Frontend

- `frontend/src/components/dashboard/DashboardTransactions.tsx`
- `frontend/src/services/dashboardTransactionService.ts`
- `frontend/src/components/currency/CurrencyAmount.tsx`
- `frontend/src/services/associateProfileService.ts`
- `frontend/src/web-admin/pages/Dashboard.tsx`
- `frontend/src/web-admin/pages/GuardList.tsx`
- `frontend/src/web-admin/pages/JobApprovals.tsx`
- `frontend/src/employer/EmployerApp.tsx`
- `frontend/src/components/salary/SalaryStructurePanel.tsx`

### Backend

- `nodebackend/src/controllers/dashboardTransactionController.ts`
- `nodebackend/src/controllers/associateProfileController.ts`
- `nodebackend/src/controllers/guardDocumentController.ts`
- `nodebackend/src/services/mailService.ts`
- `nodebackend/src/controllers/authController.ts`
- `nodebackend/src/middleware/auth.ts`
- `nodebackend/src/utils/adminEmployeeAccess.ts`
- `nodebackend/scripts/manage-review-accounts.ts`
- `nodebackend/scripts/update-primary-super-admin.ts`

### Database and tests

- `nodebackend/prisma/schema.prisma`
- `nodebackend/prisma/migrations/20261204120000_play_store_review_accounts/migration.sql`
- `nodebackend/tests/reviewAccounts.test.ts`
- `nodebackend/scripts/tsx-windows-userinfo-shim.cjs` (test-host workaround only)
