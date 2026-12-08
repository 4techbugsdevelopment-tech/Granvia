# Automated Test Report

Date: 8 December 2026

## Successful validations

| Command/suite | Result |
|---|---|
| Backend `npm.cmd run build` | Passed |
| Frontend `npm.cmd run build` | Passed; existing bundle-size warning |
| Expo targeted TypeScript validation | Passed |
| Attendance location policy/contracts | 17/17 passed using documented Windows shim |
| Attendance wallet reserve | 5/5 passed |
| Salary structure/attendance settlement | 21/22 passed |
| LWF/payroll | 12/12 passed |
| Minimum wage | 6/6 passed |
| Employer company employee access | 2/2 passed |
| Granvia Admin Employee access | 23/24 passed |

Total executed assertions: **86 passed, 2 failed, 88 total**.

## Failures not caused by this feature

1. Salary suite expects the obsolete label `Job Management`; current permission resolver correctly returns granular `platform.jobs` and `platform.lwf`.
2. Admin Employee list test mock does not mock a new inherited-company query and falls through to the configured SQL Server, which was unreachable. No assertion against this feature failed.

## Host limitation

The first location test attempt did not start because `tsx` hit `uv_os_get_passwd returned ENOMEM`. Rerun with `NODE_OPTIONS=--require=./scripts/tsx-windows-userinfo-shim.cjs` passed; the final focused run passed 17/17. The shim is test-only.

## Frontend type/lint status

- Full frontend typecheck remains red on repository-wide existing errors, including legacy Employer service types, unused symbols and ES library target issues.
- After correction, filtered typecheck output shows no errors in `geoUtils`, Attendance Screen, new geocoding/settings services, Google geocoding or Settings Page.
- Focused ESLint still reports pre-existing `any` usage in Attendance Screen/services/Google map wrappers. Production build passes.

## Not tested

- Migrated SQL Server integration.
- Authenticated browser end-to-end flows.
- Physical GPS devices, APK/AAB or production worker.
