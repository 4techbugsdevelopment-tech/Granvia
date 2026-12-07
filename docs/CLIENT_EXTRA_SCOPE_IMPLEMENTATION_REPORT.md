# Granvia Platform — Additional Client Scope Implementation Report

**Prepared:** 2 December 2026
**Purpose:** Explain the additional client-requested capabilities, the implementation work involved across the user interface, backend, and database, and the estimated manual engineering effort.
**Effort basis:** Engineering effort estimates, not timesheet entries. The repository does not contain verified person-hour records for these items. Estimates include analysis, implementation, integration, and focused testing/documentation; they exclude waiting for client decisions, legal approvals, provider credentials, and production release windows.

## Executive summary

The additional scope covers role-based access, delegated employer support, employee classifications, statutory wage/LWF handling, multi-company/site operations, company-document management, and Associate onboarding agreements.

The codebase contains implementation for these areas, but source-code completion is not the same as production readiness. In particular:

- State-specific minimum-wage and LWF rules require verified legal data and compliance approval.
- eSign production use requires an approved provider, credentials, and provider certification.
- Database migrations, backend restart, frontend publication, and role-by-role acceptance must be completed in the target environment.
- Company document files require durable, backed-up production storage.

## 1. Role-based access for Employer and Granvia users

**Client request:** Give Employer and Granvia users access according to their assigned role and responsibilities.

**Implementation steps**

1. Separated Granvia employee accounts and roles from Employer/company staff roles so that the two account types do not share an unrestricted permission model.
2. Added role definitions built from selectable modules, allowing a role to be tailored to the functions the employee needs.
3. Added employee administration flows to create, edit, activate, deactivate, and assign roles.
4. Connected role permissions to frontend navigation and workspace routing so permitted modules are presented to the right user.
5. Added backend authorization checks on protected requests. The server validates the account, role, active status, and permission instead of relying on a hidden menu or a changed URL.
6. Added access revocation through account/role inactivation and permission changes; the backend applies the updated access rules on subsequent requests.
7. Added focused automated checks for employee access, authorization, and regression-sensitive behavior.

**Result:** Granvia employees and Employer employees can be given distinct, limited access. Super Admin remains separate from delegated employee accounts.

**Readiness note:** Production use depends on applying the required migrations, rebuilding/restarting the deployed backend, publishing the frontend, and completing real-account acceptance testing.

**Estimated manual effort:** **36–48 hours**

## 2. Granvia staff managing assigned Employer data

**Client request:** An authorised Granvia employee, such as a Granvia HR executive, can perform their assigned responsibilities for multiple Employers.

**Implementation steps**

1. Added explicit Employer/company assignments to Granvia employee access rather than assuming that a Granvia employee can access every Employer.
2. Connected assignment permissions to company departments and related operations, such as HR, Sales, Operations, and Accounts, where enabled for the role.
3. Added the selected-company context in the workspace so the employee can see which Employer/company they are working on.
4. Restricted backend queries and writes to the companies assigned to that employee and the enabled department/module.
5. Preserved the acting employee identity for delegated actions and added audit records for supported company-work changes.
6. Made role/company changes and inactivation remove access without treating a menu change as sufficient security.

**Result:** A Granvia employee can work across multiple explicitly assigned Employer companies, but cannot access an unassigned company merely by changing a URL or record identifier.

**Estimated manual effort:** **22–32 hours**

## 3. Associate/employee type classification

**Client request:** Support more than one type of Associate/employee, for example Staff, Plumber, Technician, or Supervisor.

**Implementation steps**

1. Added an Associate Type master for administrators to create, edit, and activate/deactivate type records.
2. Connected active type choices to Associate creation and profile/job forms.
3. Saved the selected type with the Associate and used the configured type list instead of relying only on a fixed set of labels.
4. Added validation and backend handling so type records and references remain consistent.
5. Included type information in relevant management and reporting views.

**Result:** The organisation can configure and use multiple Associate classifications across onboarding and job operations.

**Estimated manual effort:** **12–18 hours**

## 4. LWF master and employer/employee contribution handling

**Client request:** Configure Labour Welfare Fund rules and apply the relevant employee and employer portions.

**Implementation steps**

1. Added a state-wise LWF policy workflow with state, establishment scope, employee and employer contribution amounts, frequency/schedule, effective dates, eligibility, categories, exemptions, and legal reference.
2. Added draft/activation/closure lifecycle controls, effective-date overlap validation, and audit snapshots. Activated policy versions are treated as historical records rather than silently overwritten.
3. Added a policy resolver that uses the employment location and policy context to return a specific outcome such as applied, not applicable, not configured, or ambiguous.
4. Connected policy resolution to monthly payroll preview so employee LWF is represented as a deduction and employer LWF as an employer contribution, rather than reducing employee net pay for both portions.
5. Added payroll review/approval/finalisation paths, payslip access, and correction/reversal support in the source.
6. Added LWF liability records tied to policy, state, contribution period, and payroll results, plus remittance tracking structures and related Employer endpoints.
7. Added UI/API validation and focused tests around salary calculations, LWF rules, payroll, and settlement-sensitive behavior.

**Result:** The source contains more than a simple global LWF amount: it includes versioned state-policy and payroll/liability workflows.

**Important boundary:** The application records and tracks configured policy/liability information; this report does not claim that statutory money is paid to a government authority. Official rates, applicability, establishment rules, schedules, and legal references must be supplied and approved by the client’s compliance owner. The database migration and complete live payroll/remittance acceptance must also be verified before statutory use.

**Estimated manual effort:** **56–80 hours**

## 5. State-wise minimum wage implementation

**Client request:** Apply the relevant minimum wage based on the job’s State, role/type, and effective date.

**Implementation steps**

1. Added minimum-wage data structures for jurisdictions, legal notifications, rates, mappings, coverage, and compliance audit snapshots.
2. Added administrative workflows to import and review notifications, approve/reject/revoke them, map Granvia job roles or skills, and inspect coverage.
3. Added backend resolution for the job’s State, effective date, mapped role/skill, and qualifying wage components.
4. Added salary/job-form checks for Employer and Admin users so the result can be reviewed during job creation and approval.
5. Saved the assessment and audit snapshot with the job so the evaluated result can be traced later.
6. Added coverage and compliance views to identify missing or stale rules rather than silently treating missing data as a valid wage rate.
7. Added focused resolver/comparison tests and build checks as documented in the implementation notes.

**Result:** The application can assess and record a minimum-wage result against configured rules.

**Important boundary:** The result is advisory in the current workflow; it does not automatically block job saving, activation, or approval. No official rate should be treated as legally approved until the client provides and approves the authoritative notification and mappings. Production database migration, legal data loading, and live acceptance remain prerequisites.

**Estimated manual effort:** **40–60 hours**

## 6. Multi-location access and company switching

**Client request:** Let authorised users work with more than one Employer/company location.

**Implementation steps**

1. Added explicit company assignments for Granvia employees who need to support multiple companies.
2. Added a single **Working Company** selector for switching between the companies assigned to a Granvia employee.
3. Restricted Employer company employees to exactly one assigned company and locked their company context.
4. Connected site/department views to the selected company and ensured the backend checks the assignment on each request.
5. Added access-removal behavior for reassignment, role changes, and account/role inactivation.

**Result:** One Granvia employee login can switch among assigned companies; a company employee login is scoped to one company.

**Clarification:** This is permission-based company/site access, not geofenced authentication or a separate login credential for every physical site. The current guide describes the company selector and assignment rules.

**Estimated manual effort:** **18–28 hours**

## 7. Company document management

**Client request:** Upload, review, organise, and manage company documents.

**Implementation steps**

1. Added Employer-facing document controls for common items such as company registration, GST, PAN, address proof, authorised-person ID, and other supporting files.
2. Added document upload and metadata storage, including document type, company ownership, file details, and verification status.
3. Added backend checks to ensure an Employer can manage documents only for its own company.
4. Added file validation for supported PDF/JPG/PNG formats and a maximum upload size.
5. Added list, view/download, document-type edit, and delete operations.
6. Added Admin review/status handling and document reporting so authorised reviewers can see verification state and remarks.

**Result:** Company documents can be uploaded, associated with a company, reviewed, and managed through the application.

**Readiness note:** The current backend file-storage configuration must be checked for production. Durable storage, access controls, retention, and backups should be confirmed before relying on uploaded files for long-term records.

**Estimated manual effort:** **12–18 hours**

## 8. Multiple companies with multiple sites

**Client request:** Support multiple companies and multiple work sites/branches under an Employer.

**Implementation steps**

1. Connected company records to the Employer account and company-management screens.
2. Added site creation and maintenance under the owning company, including address, State/City, contact details, status, and optional map coordinates.
3. Added company/site selectors to job creation and related management screens.
4. Added ownership validation so a selected site must belong to the relevant Employer/company.
5. Connected site and company details to job, hiring, attendance, and location-dependent workflows.
6. Reused the selected site/company context for wage jurisdiction and LWF policy resolution where those flows apply.

**Result:** An Employer can organise work across multiple companies and sites, with job and workforce records connected to their selected operating location.

**Estimated manual effort:** **20–30 hours**

## 9. Digital agreement and Associate onboarding

**Client request:** Include an agreement in the Associate onboarding process and preserve consent/signature evidence.

**Implementation steps**

1. Added a versioned Associate onboarding agreement record, separate from the Employer/job agreement workflow.
2. Added agreement generation and eligibility checks before the Associate can proceed through the agreement flow.
3. Added an Associate-facing screen to review the agreement, provide consent, initiate eSign where configured, monitor status, and access the signed document.
4. Added backend verification of the original document, identity, provider response, transaction correlation, and signed-file evidence before accepting a production signature.
5. Added audit records for generation, viewing/download, consent, initiation/retry, callback, verification, signing, failure, and superseding.
6. Added an Admin view for agreement status, protected document access, and audit history.
7. Added sandbox/production separation so sandbox completion is not presented as production-verified signature evidence.

**Result:** The code contains a traceable digital agreement onboarding workflow.

**Readiness note:** The selected eSign provider’s official integration details, credentials, legal approval of agreement wording, production callback configuration, migration, and end-to-end provider certification are still required before describing the flow as production eSign.

**Estimated manual effort:** **36–52 hours**

## Estimated effort summary

| # | Additional scope item | Estimated manual engineering hours |
|---|---|---:|
| 1 | Role-based access for Employer and Granvia users | 36–48 |
| 2 | Granvia staff managing assigned Employer data | 22–32 |
| 3 | Associate/employee type classification | 12–18 |
| 4 | LWF master and employer/employee contribution handling | 56–80 |
| 5 | State-wise minimum wage implementation | 40–60 |
| 6 | Multi-location access and company switching | 18–28 |
| 7 | Company document management | 12–18 |
| 8 | Multiple companies with multiple sites | 20–30 |
| 9 | Digital agreement and Associate onboarding | 36–52 |
|  | **Indicative total** | **252–366 hours** |

The estimates are ranges because the exact time depends on the client’s final policies, data quality, browser/device acceptance, and the number of integration iterations. Shared access-control work is estimated once across the related access items; the total should not be read as a verified historical timesheet or a commercial quotation.

## Release and acceptance items before declaring everything live

1. Review and apply the correct additive database migrations in the target environment.
2. Rebuild and restart every deployed backend instance, then publish the matching frontend build.
3. Load only authoritative, client-approved State minimum-wage and LWF data; keep unverified entries inactive/draft.
4. Complete role-by-role access tests for Super Admin, Granvia employees, Employer users, and company employees, including denial for unassigned companies and modules.
5. Complete multi-company/site tests and verify that changing company context cannot expose another company’s records.
6. Complete document upload, download, verification, retention, and backup checks using production storage.
7. Approve the agreement text and complete eSign provider sandbox/UAT and production callback verification.
8. Reconcile payroll, employee/employer contribution lines, payslips, liabilities, and remittance evidence against client-approved test cases.

## Source notes

This report was prepared from the repository’s current source and project documentation, including the [client operations manual](./CLIENT_KNOWLEDGE_TRANSFER_AND_OPERATIONS_MANUAL.md), [Granvia employee access guide](./COMPANY_EMPLOYEE_AND_GRANVIA_ACCESS_CLIENT_GUIDE.md), [minimum-wage implementation log](./compliance/MINIMUM_WAGE_IMPLEMENTATION_LOG.md), [LWF implementation audit](./audits/LWF_CURRENT_IMPLEMENTATION_AUDIT.md), and [Associate eSign implementation report](../GRANVIA_ESIGN_IMPLEMENTATION_STATUS.md).

Some older audit notes describe earlier implementation stages. Current source inspection shows additional state-policy and payroll structures beyond those earlier snapshots; this report describes source capability, not proof of production deployment.
