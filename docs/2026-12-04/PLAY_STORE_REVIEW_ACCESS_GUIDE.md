# Google Play review access guide

## Current readiness

The protected review-account mechanism is implemented, but the review environment is **not ready to enable** until an isolated database contains representative demo jobs, attendance, documents, applications, and payroll-safe data. No credentials are included here.

## Security model

- Review status is a database flag, not an email naming convention.
- Direct password login without OTP is permitted only for flagged review users.
- Both `REVIEW_ACCOUNTS_ENABLED=true` and `REVIEW_DATA_MODE=isolated` are required.
- Normal users continue through the normal authentication behavior.
- Review users cannot use the normal OTP verification endpoint.
- Review accounts are hidden/protected in normal management screens and APIs.
- Review Super Admin write requests are blocked.
- Financial and external side effects are blocked for every review role.
- Requests and operator actions are written to `review_account_audits`.
- Revocation blocks the account and deletes all active tokens.

## Supported actual roles

The operator script accepts the roles already present in Granvia: `super_admin`, `admin_employee`, `employer`, `employer_employee`, `guard`, `sub_admin`, `sales_executive`, `operations`, and `finance`.

Only provision the roles exposed by the submitted mobile build. Do not create a separate “Associate Partner” role unless the deployed application maps that experience to an actual existing role/profile contract.

Employer and Associate (`guard`) base profiles are currently provisioned automatically. Staff-role assignments and representative business records require an isolated seed procedure before use.

## Environment requirements

```dotenv
REVIEW_ACCOUNTS_ENABLED=false
REVIEW_DATA_MODE=disabled
REVIEW_ACCOUNT_CONFIG_JSON=
```

The review environment must use a database containing no real customer records. External SMTP, SMS, payment, and production storage integrations must be disabled or replaced by mocks/sandboxes.

## Provision securely

Store a JSON array in the deployment secret manager and inject it into `REVIEW_ACCOUNT_CONFIG_JSON`. Each object requires `full_name`, `email`, `password` (minimum 12 characters), and an actual `role`; `mobile` and `profile_type` are optional.

Never place the JSON in Git, this guide, a shell-history screenshot, CI logs, or a Play listing.

```powershell
cd C:\reactprojects\granvia\nodebackend
$env:REVIEW_DATA_MODE='isolated'
$env:REVIEW_ACCOUNT_CONFIG_JSON='<value injected from approved secret store>'
npm.cmd run review:accounts -- provision
```

After representative demo data is loaded and verified, enable:

```dotenv
REVIEW_ACCOUNTS_ENABLED=true
REVIEW_DATA_MODE=isolated
```

Restart the API and test every submitted role from a clean device/session.

## Emergency revoke and restore

```powershell
npm.cmd run review:accounts -- revoke reviewer@example.invalid
npm.cmd run review:accounts -- restore reviewer@example.invalid
```

Revocation is immediate and removes active sessions. Restore should be used only after the incident/expiry reason is resolved. Rotate the secret password by reprovisioning before a new review cycle.

## Reviewer login instructions

1. Open the submitted Granvia application.
2. Choose the portal/role corresponding to the supplied account.
3. Enter the review email and password supplied in Google Play Console App Access.
4. Select sign in. No SMS or email OTP is required for that designated review account.
5. Use only the prepared demonstration records.

Suggested review navigation after the isolated dataset exists:

- Employer: Dashboard → Transactions → Manage Jobs → Applications → Attendance → Payroll/Reports.
- Associate: Dashboard → Jobs/Applications → Attendance → Payslips/Documents/Profile.
- Staff role: sign in to its assigned company modules and demonstrate that other menus/actions are unavailable.
- Demonstration Super Admin: read-only dashboard, jobs, Associates, Employers, reports, and configuration views; mutations remain blocked.

## Google Play Console App Access entry

Enter the following in Play Console, not in Git:

- A concise statement that the supplied accounts are dedicated isolated review accounts.
- One credential pair per applicable submitted role.
- Exact portal/role selection and login steps.
- A note that OTP is intentionally not requested for those designated accounts.
- Any navigation required to reach restricted features.
- A support contact and review availability window.

Transmit credentials only through the Play Console's restricted App Access fields or the approved secret-sharing channel.

## Pre-submission acceptance checklist

- [ ] Review database contains no customer records.
- [ ] Representative jobs, applications, attendance, documents, and safe reports exist.
- [ ] Employer/Staff ownership and permission assignments are complete.
- [ ] Direct login works after a clean install without OTP.
- [ ] Normal accounts cannot bypass OTP.
- [ ] Cross-employer and real-data access is impossible.
- [ ] Payments, wallet mutations, SMS, email, and external notifications are blocked/mock.
- [ ] Review Super Admin cannot mutate data.
- [ ] Protected accounts do not appear in normal management lists.
- [ ] Revoke flow and audit history are verified.
- [ ] Credentials have been rotated for this review cycle.
- [ ] Instructions match the exact submitted build.

## Present limitation

The account/security infrastructure and base Employer/Associate profile provisioning are implemented. Full representative data seeding, all staff-role setup, deployed-environment testing, and Play Console submission are pending and must not be described as complete.
