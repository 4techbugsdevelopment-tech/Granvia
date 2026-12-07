# Role and permission matrix

## Core ownership rule

Authorization is enforced by authenticated role, assigned permission, parent employer, and record ownership. Hiding a menu is only a convenience; backend queries and mutation checks are the security boundary.

| Capability | Super Admin | Granvia employee | Employer | Employer Staff | Associate | Review account |
|---|---|---|---|---|---|---|
| Platform dashboard | All platform data | Only with `platform.dashboard`; financial feed also requires `platform.wallet` | Own organization | Parent employer and assigned module | No | Isolated demo only |
| Employers | View/manage all non-review employers | `platform.employers` | Own profile | Authorized parent-company profile only | No | Protected/isolated |
| Associates | Platform-wide non-review users | `platform.associates` | Only Associates linked through own jobs/applications | Parent employer plus assigned role | Own profile | Isolated demo only |
| Jobs | All jobs | `platform.jobs` | Own jobs | Parent employer plus job permission | Browse/apply as supported | Isolated demo only |
| Hiring | Platform-wide | `platform.hiring` or relevant job permission | Own applications | Parent employer plus hiring permission | Own applications | Isolated demo only |
| Attendance | Platform-wide | `platform.attendance` | Own job/site attendance | Parent employer plus attendance permission | Own attendance | Financial/external writes blocked |
| Wallet/transactions | Platform-wide ledgers | `platform.wallet` | Own organization ledgers | Only if explicitly authorized | Own wallet | Financial writes blocked |
| Reports | Platform-wide authorized reports | `platform.reports` | Own organization | Parent employer and report/module grant | Own supported reports | Isolated demo only |
| LWF master/policies | Manage with `platform.lwf` | Assigned `platform.lwf` | View/apply own effective setting; own payroll/remittance | Only assigned employer permissions | Payslip view only | Mutations restricted |
| Minimum Wage master | Manage with `platform.minimum_wages` | Assigned permission | Resolve for own job data | Parent employer job permission | No | Mutations restricted |
| Granvia employees | Manage | Only `platform.access`, without granting above own access | No | No | No | Protected |
| Employer Staff roles | Platform oversight | `platform.employer_roles` where applicable | Own staff/roles | Only allowed by parent role | No | Protected |
| Review credentials | Deployment operator only | No | No | No | No | Operator script only |

## Granvia employee platform permissions

- `platform.dashboard`
- `platform.associates`
- `platform.employers`
- `platform.jobs`
- `platform.attendance`
- `platform.hiring`
- `platform.wallet`
- `platform.reports`
- `platform.email_logs`
- `platform.access`
- `platform.employer_roles`
- `platform.associate_types`
- `platform.locations`
- `platform.lwf`
- `platform.minimum_wages`
- `platform.settings`

Company-scoped permissions are `company.profile`, `company.jobs`, `company.associates`, `company.sites`, `company.attendance`, `company.billing`, and `company.invoices`. Company access also requires an explicit company assignment; a permission string alone does not grant another company's data.

## Sensitive-data restrictions

- Employer Associate profile access requires an application relationship to that employer.
- Employer profile responses include only that employer's applications, jobs, sites, and attendance.
- Document preview/download/email use the same ownership check; private file locations are not sent as public URLs.
- Review users are excluded from normal Admin/Employer management lists and protected from normal update, password reset, blocking, and deletion paths.
- A review Super Admin has read-oriented demonstration access only. All review users are blocked from financial and external side effects.
- Primary Super Admin identity changes are operator-controlled and are not available as a normal UI action.

## Permission change behavior

Granvia employee and Employer Staff authorization is checked on each protected API request. Account/role inactivity stops access. Review revocation deletes active sessions immediately. The controlled primary-admin update also revokes active sessions after an applied email/name change.

## Required manual security matrix

Before production, run read and write tests for each route using Super Admin, limited Granvia employee, Employer A, Employer B, Employer A Staff, Associate, and review users. Test direct URLs, changed record IDs, query-string manipulation, and raw API requests. This matrix was source-reviewed but not executed end-to-end against a local migrated database during this delivery.
