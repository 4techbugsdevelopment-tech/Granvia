# Consolidated local testing report

Date: 4 December 2026  
Scope: source workspace only; no production or shared database mutations

## Executive result

- Production builds: **2 passed, 0 failed**.
- Focused automated assertions: **84 executed, 82 passed, 2 failed**.
- Frontend lint: **failed against the existing repository baseline** with 358 errors and 26 warnings.
- Reporting TypeScript check: **passed**.
- Full frontend TypeScript check: **failed against the existing application baseline**.
- Local migrated-database integration: **blocked/not run**.
- Browser, tablet, mobile, WebView, and physical-device testing: **not run**.
- Live SMTP/SMS/payment testing: **not run by design**.

The two assertion failures are documented below. Neither was hidden or reclassified as passed.

## Test cases

| ID | Module / role | Scenario | Expected | Actual | Result |
|---|---|---|---|---|---|
| BUILD-BE-01 | Backend | Prisma generate, TypeScript compile, document assets | Clean production build | Passed | Pass |
| BUILD-FE-01 | Frontend | Vite production build | Clean production bundle | Passed; large-chunk and outdated Browserslist warnings | Pass |
| TYPE-RPT-01 | Frontend reports | Reporting TypeScript project | No type errors | Passed | Pass |
| TYPE-APP-01 | Full frontend | Application TypeScript project | No type errors | Existing unused symbols, legacy model mismatches, ES target issues, and document-editor state errors remain | Fail |
| RA-01..03 | Review accounts | Isolation flags, login restriction, protected mutations/audit | Review-only access fails closed | 3/3 passed | Pass |
| CE-01..02 | Employer company employees | Scoped role/access behavior | Company-scoped permission behavior | 2/2 passed | Pass |
| AEA-01..10 | Admin employer access/deletion | Access ownership and archival protections | Unauthorized access rejected; history retained | 10/10 passed | Pass |
| FIN-01..40 | Salary/LWF/Minimum Wage | Calculation, policy, payroll and wage engine suites | Existing financial contracts retained | 39 passed; one permission-label expectation differs | 1 fail |
| MW-SMOKE-01..05 | Minimum Wage compiled smoke | resolution, exact total, Basic/DA, HRA exclusion, shortfall | Five exact assertions | 5/5 passed | Pass |
| AE-01..24 | Granvia employees | auth, roles, permissions, ownership, CRUD, routes | Access fails closed | 23 passed; one mock fell through to configured SQL Server and connection was refused | 1 blocked/fail |
| LINT-01 | Frontend | Full ESLint scan | No lint errors | 358 errors, 26 warnings across legacy/current tree | Fail |
| WS-01 | Git | `git diff --check` | No whitespace errors | No whitespace errors; line-ending warnings only | Pass |

## Commands used

```powershell
cd C:\reactprojects\granvia\nodebackend
npm.cmd run build
node --require ./scripts/tsx-windows-userinfo-shim.cjs --import tsx --test tests/reviewAccounts.test.ts
node --require ./scripts/tsx-windows-userinfo-shim.cjs --import tsx --test tests/employerCompanyEmployees.test.ts
node --require ./scripts/tsx-windows-userinfo-shim.cjs --import tsx --test tests/adminEmployerAccess.test.ts tests/adminEmployerDeletion.test.ts
node --require ./scripts/tsx-windows-userinfo-shim.cjs --import tsx --test tests/salaryStructure.test.ts tests/lwfPayroll.test.ts tests/minimumWage.test.ts
node --require ./scripts/tsx-windows-userinfo-shim.cjs --import tsx --test tests/adminEmployees.test.ts
npm.cmd run test:minimum-wage:compiled

cd C:\reactprojects\granvia\frontend
npm.cmd run build
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run typecheck:reports
```

## Failed / blocked details

### Financial suite: one stale permission expectation

An existing assertion expects the legacy label `Job Management`. The current granular permission resolver correctly returns `platform.jobs` plus `platform.lwf` for the effective LWF route. Actual calculation assertions passed. The expectation should be updated only as part of an approved legacy-test cleanup.

### Admin employee list: test mock fell through

The test mocked the main employee query but not the inherited employer-company lookup. The latter attempted the configured SQL Server at `103.30.75.22:1433` and failed to connect. No write occurred. The other 23 access assertions passed. The safe fix is to complete the test mock; live connectivity is not a substitute for a unit test.

### Frontend lint baseline

The full repository scan reports 384 findings, principally existing `no-explicit-any`, unused imports, hook dependency warnings, and other issues across many modules. New production builds still pass. Lint debt should be handled as a separate controlled cleanup because broad mechanical changes would risk unrelated behavior.

## Host test-runner issue

Direct `tsx --test` commands on this Windows host fail before loading tests with `uv_os_get_passwd returned ENOMEM`. A test-only preload at `scripts/tsx-windows-userinfo-shim.cjs` was used so Node could execute the TypeScript suites. It does not affect the application build or runtime.

## Not tested and not claimed

- Migration apply/rollback against a disposable local SQL Server.
- Dashboard queries against representative ledger data.
- Cross-employer API tampering in a running local environment.
- Document preview/download/email end-to-end; only mock-safe implementation was source/build checked.
- Super Admin update dry-run against a local database.
- Review account provisioning and representative isolated review data.
- Browser navigation, responsive screenshots, modal behavior, or accessibility tooling.
- Live email, SMS, payment, wallet mutation, or Google Play submission.

## Manual acceptance prerequisites

1. Restore an anonymized database backup to a disposable local SQL Server.
2. Apply migrations locally and seed isolated test/review records.
3. Set `MAIL_MOCK=true`, SMS disabled, and payment integrations to sandbox/mock.
4. Execute the API ownership matrix for Employer A, Employer B, Employer Staff, Super Admin, Granvia employee, Associate, and review users.
5. Run desktop/tablet/mobile browser checks and capture approval screenshots.
6. Re-run all suites in a normal Node host and resolve/update the two failed test expectations.
