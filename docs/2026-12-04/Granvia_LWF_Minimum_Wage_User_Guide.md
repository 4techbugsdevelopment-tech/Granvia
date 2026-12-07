# Granvia – LWF and Minimum Wage Implementation & User Guide

**Client edition**  
Prepared: 4 December 2026  
Applies to: Granvia Super Admin and Employer portals

> Important: Granvia stores and applies configured rules; it does not replace advice from a qualified labour-law professional. A rule must be checked against the official government notification before approval. No verified local database values or screenshots were available during this documentation run, so this guide does not invent rates or claim that a particular State is fully configured.

## Table of contents

1. Quick overview
2. Part A – Labour Welfare Fund (LWF)
3. Part B – Minimum Wage
4. Part C – Practical user instructions
5. Reports and historical records
6. Frequently asked questions
7. Current limitations and precautions

## 1. Quick overview

LWF and Minimum Wage solve different needs:

| Item | Purpose in Granvia | Main result |
|---|---|---|
| Labour Welfare Fund (LWF) | Applies configured employee and employer contributions for an eligible payroll period | Employee deduction plus employer contribution |
| Minimum Wage | Compares a job's qualifying salary against an approved government wage rule | Compliant, non-compliant, or review required |

Granvia uses effective-dated records. A later rule does not silently rewrite an already finalized payroll result.

# Part A – Labour Welfare Fund (LWF)

## 2. What LWF is

Labour Welfare Fund is a State-based statutory contribution where applicable. A configured rule can contain one amount paid by the employee and a separate amount paid by the employer. Applicability and collection frequency can differ by State and legal context.

## 3. Why Granvia uses LWF

Granvia creates job salary structures and full-period payroll results. Where an approved State policy applies, the system needs to show the employee deduction, employer contribution, resulting net pay, employer cost, and later liability/remittance record without changing historical results.

## 4. How Granvia decides whether LWF applies

For a **Monthly** payroll result, the backend checks:

1. Work State: job site State first; company State is the fallback.
2. Establishment type: taken from the company business type when present.
3. Payroll period end date: used to select the effective policy version.
4. Gross salary: checked against optional minimum/maximum eligibility amounts.
5. Employee category: checked when the policy limits eligible categories.
6. Exemption code: checked when supplied and configured.
7. Contribution schedule: the payroll month must be one of the policy's collection months.

Weekly payroll is currently treated as not applicable for the State-policy LWF engine. Daily/hourly job salary structures do not receive a Monthly LWF deduction automatically.

The result can be:

- **Applied** – a single applicable policy was found.
- **Not applicable** – a policy exists, but the employee/category/amount/period is outside its rule.
- **Not configured** – no effective State policy exists.
- **Ambiguous** – the State cannot be identified or more than one policy matches.

A Monthly payroll result with missing or ambiguous LWF configuration is blocked from approval until the configuration is corrected.

## 5. State-wise configuration

Super Admin opens **Admin Panel → LWF Master** (`/admin/lwf-master`).

Each State policy version contains:

- State.
- Optional establishment type.
- Employee contribution.
- Employer contribution.
- Frequency and collection months.
- Effective-from and optional effective-to dates.
- Optional gross eligibility range.
- Optional eligible employee categories and exemptions.
- Legal reference and notes.
- Draft/active/historical status and audit details.

Only an active Super Admin can manage the standard policy data. Activated or historical versions are immutable: close the old version and create a new version instead of overwriting history. The backend rejects overlapping policy periods for the same scope.

The older Standard/Employer override settings still exist for backward-compatible salary-structure behavior. The State-policy engine is the authoritative path for full-period payroll LWF. A compliance owner should review any legacy override before production use so two policy concepts are not mistaken for each other.

## 6. Employee and employer calculations

When the policy applies in a trigger month:

- Employee LWF is added as a salary deduction.
- Employer LWF is added as an employer contribution.
- Net pay = gross earnings − employee deductions.
- Employer cost = gross earnings + employer contributions.

The system uses fixed amounts stored in the selected policy version. It rounds monetary results to two decimal places and rejects a result where deductions would make net salary negative.

## 7. Contribution frequency and effective dates

Monthly frequency collects in every month. Other configured frequencies use explicit schedule months stored in the policy. Granvia does not guess a half-yearly or annual collection month.

The payroll period end date selects the policy version. On finalization, Granvia stores the chosen policy snapshot and a contribution-period key. A database uniqueness rule prevents the same Associate and contribution period from being finalized twice under the same policy.

## 8. Employer usage

Employers can view their effective LWF setting and policy preview while preparing salary structures. In **Payroll**, they can:

- Create a complete Weekly or Monthly period.
- Create a payroll preview for hired Associates with a matching salary frequency.
- Review gross, deductions, net pay, contributions, and employer cost.
- Approve and finalize a valid run.
- View payslips.
- View State-wise LWF liabilities.
- Record and later void controlled remittances and attach evidence.
- Create correction/reversal runs rather than editing finalized history.

Partial-period proration is not configured. The current system requires explicit confirmation of a full closed Weekly or Monthly period.

## 9. LWF worked example – illustration only

This example demonstrates the implemented formula; it is **not a verified statutory rate**.

Assume an approved policy version contains:

| Example input | Value |
|---|---:|
| Gross salary | 20,000.00 |
| Other deductions | 500.00 |
| Configured employee LWF | 20.00 |
| Configured employer LWF | 40.00 |

Then Granvia would calculate:

- Employee deductions = 500.00 + 20.00 = 520.00.
- Net salary = 20,000.00 − 520.00 = 19,480.00.
- Employer contributions include 40.00.
- Employer cost from these shown items = 20,000.00 + 40.00 = 20,040.00.

If the same policy collects only in June and December, the 20.00/40.00 lines are added only when the period end month is June or December. Use the actual approved values shown in the application; do not copy the illustration into configuration.

# Part B – Minimum Wage

## 10. What Minimum Wage is

Minimum Wage is the government-notified minimum payable wage for a legal classification, location, skill, period, and wage unit. The official notification—not Granvia—is the legal source.

## 11. Why Granvia validates it

The check helps an Employer and Super Admin see whether the configured qualifying salary components meet the approved rate before deciding how to proceed with a job. It creates an auditable result rather than relying on a manual comparison.

## 12. How Granvia selects a rate

The backend uses the information available for the job and mapping:

1. Job site State/Union Territory and location identifiers.
2. Appropriate jurisdiction and approved notification.
3. Associate/job role mapping to employment category, occupation, and skill.
4. Optional district/zone and employment category.
5. Job start/effective date.
6. Wage unit, such as Monthly, Daily, Weekly, or Hourly.
7. Qualifying salary component codes named by the approved rate.

The engine does not silently convert Monthly rates into Daily/Hourly rates. Missing, conflicting, stale, or non-matching data returns a review-required result.

## 13. Basic Salary, DA, and other components

Each approved rate stores:

- Basic wage.
- Variable Dearness Allowance (VDA/DA).
- Other mandatory amount.
- Total notified minimum wage.
- Salary component codes allowed to count toward the comparison.

The backend requires the notified total to equal Basic + VDA + other mandatory components. The job's offered amount is the sum of only the named qualifying salary components. For example, HRA does not count when the approved rate names only Basic Salary and DA.

## 14. Effective dates and revisions

Super Admin imports each government notification as a separate record with publication and effective dates, official source URL/reference, and rate rows. Imported rules remain inactive until approved. When government rates change, add a new notification/version and retain the old one for historical checks.

Approved records may be revoked with a reason. Audit history records import, approval, rejection, revocation, mapping, and compliance-check activity.

## 15. Create/Edit Job behavior

On Create Job or Edit Job, the **Applicable Minimum Wage** section resolves the rule using current job details. It displays required wage, offered qualifying wage, source information, compliance result, and shortfall where applicable.

The backend validates again when relevant job actions occur. Frontend values alone are not authoritative.

### Current product rule: advisory, not blocking

A below-minimum, missing, stale, or ambiguous result is recorded for review, but currently does **not** block saving a Draft/Active job or Super Admin approval. This behavior is intentional in the current source. It must not be described to users as a legal approval. Any change to a hard block requires a separately approved business/statutory decision.

## 16. Super Admin instructions

Open **Admin Panel → Minimum Wage** (`/admin/minimum-wages`).

### Add and approve a notification

1. Select **Notifications → Add Notification**.
2. Select the jurisdiction.
3. Enter notification number/title, issuing authority, publication/effective dates, and official source URL.
4. Enter each rate's State/UT, optional district/zone, employment/occupation/skill classification, wage unit, Basic, VDA, other amount, total, and qualifying component codes.
5. Select **Import for Review**. The rule is not active yet.
6. Compare every value to the official source document.
7. Approve only after authorized legal/compliance review.

### Map a Granvia role

1. Open **Role & Skill Mapping**.
2. Select **Add Mapping**.
3. Enter the Granvia Associate Type/role code and legal employment, occupation, skill, and jurisdiction mapping.
4. Add the legal reference.
5. Save as Approved only after verification.

### Monitor coverage

- **India Coverage** shows State/UT data readiness.
- **Job Compliance** shows job results.
- **Audit History** shows who performed each action.

An assigned Granvia employee needs the `platform.minimum_wages` permission. LWF management uses the separate `platform.lwf` permission.

## 17. Employer instructions

1. Open **Post Job** or edit a job in **Manage Jobs**.
2. Select company/site, Associate Type, job category, job start date, and payment type.
3. Enter the salary components.
4. Review the **Applicable Minimum Wage** result.
5. If compliant, continue and retain the displayed source details.
6. If non-compliant or review required, contact the compliance owner, correct classification/location/salary where appropriate, and recheck.
7. Saving may still be allowed; that does not remove the legal review requirement.

## 18. Minimum Wage worked example – illustration only

Assume an approved matching rate states Basic 12,000.00 + DA 3,000.00 = total 15,000.00, and qualifying component codes are Basic and DA only.

- Job Basic 12,000.00 + DA 3,000.00 → offered qualifying wage 15,000.00 → compliant.
- Job Basic 11,500.00 + DA 3,000.00 + HRA 2,000.00 → qualifying wage 14,500.00 → shortfall 500.00 if HRA is not a qualifying code.

These figures explain the software calculation only. Use the approved rate and official source displayed in the local application.

# Part C – Practical user instructions

## 19. Create a job with statutory checks

1. Confirm the company and site have the correct State.
2. Choose the correct Associate Type, category, start date, and payment frequency.
3. Enter Basic, DA, HRA, and other components using the job salary form.
4. Read the Minimum Wage result and its source.
5. Read the LWF preview/status for Monthly jobs.
6. Correct missing classification or salary values before approval.
7. Save the job and ask Super Admin/compliance to review warning states.

## 20. Edit an existing job

1. Open **Manage Jobs** and select Edit.
2. Confirm existing values loaded correctly.
3. Change the relevant field; calculations update through reactive field changes, including paste and dropdown selection.
4. Review gross, deductions, net, employer contribution/cost, Minimum Wage, and LWF again.
5. Save. The server recalculates authoritative values and records audit/snapshot information where supported.

## 21. Understand salary bifurcation

- **Earnings** increase gross salary: Basic, DA, HRA, and configured allowances.
- **Employee deductions** reduce net pay: employee LWF and other configured deductions.
- **Employer contributions** increase employer cost but do not reduce employee net pay.
- **Net salary** is calculated, not the same as actual paid amount.
- **Payment status** must be checked separately; a calculated/finalized salary is not proof of bank settlement.

## 22. View payroll and LWF reports

Employer opens **Payroll** to select a period, preview/approve/finalize runs, view payslips, and inspect LWF liabilities/remittances. Super Admin uses LWF Master and platform reports/configuration views. Historical results show stored snapshots rather than recalculating with today's rule.

## 23. Handle warnings

| Message/status | Meaning | Action |
|---|---|---|
| No effective State policy | LWF configuration missing for date/State | Do not finalize Monthly payroll; ask Super Admin to configure and verify |
| State unresolved | Site/company State does not map cleanly | Correct master/location data |
| Multiple policies | More than one policy matches | Close/supersede overlap; do not guess |
| Non-trigger period | Valid LWF policy, but this month is not a collection month | No LWF line expected for this period |
| Minimum Wage non-compliant | Qualifying offered wage is below approved rate | Review salary/classification and official rule |
| Minimum Wage review required | Missing/conflicting/stale data | Correct configuration and obtain compliance review |

## 24. Frequently asked questions

**Does GC change the statutory amount?**  
No. GC is presentation branding in selected application screens. Stored values and statutory/payment currency logic were not converted.

**Can an Employer edit the government Minimum Wage?**  
No. Employers can resolve/check rules for their jobs. Authorized Super Admin users manage and approve source notifications.

**Can a new LWF policy change an old payslip?**  
No. Finalized payroll retains salary, attendance, and policy snapshots. Corrections/reversals use controlled new records.

**Why is absent attendance not always shown?**  
Without a complete expected roster/shift calendar, the system cannot safely infer absence from a missing attendance row.

**Does a green Minimum Wage result prove full legal compliance?**  
No. It proves the configured data matched the configured rule. The source notification, classification, jurisdiction, and employee applicability still require authorized verification.

**Can partial-month payroll be processed?**  
Not through the current full-period payroll engine. Proration remains blocked until an approved rule is implemented.

## 25. Current limitations and precautions

- No database was connected for this guide, so actual configured rates, effective dates, legal references, and coverage could not be listed or verified.
- No local screenshots were captured; use the named current screens as the navigation reference.
- Minimum Wage is advisory and does not currently block job save/approval.
- LWF policy resolution applies to Monthly full-period payroll; Weekly is explicitly not applicable and partial-period proration is not configured.
- Legacy Standard/Employer LWF settings coexist with the newer State policy engine and require compliance review before rollout.
- Official URLs and references are stored per notification/policy where entered, but their legal accuracy depends on the approving administrator.
- Do not populate statutory rates, activate payroll, or remit LWF until a qualified owner verifies the source, classification, frequency, thresholds, effective dates, and establishment applicability.

## 26. Operational sign-off checklist

- [ ] State and site data is correct.
- [ ] Official notification/source document is attached or referenced.
- [ ] Effective dates and non-overlap are verified.
- [ ] Employee/employer LWF amounts and schedule months are verified.
- [ ] Eligibility thresholds/categories/exemptions are approved.
- [ ] Minimum Wage role/skill/zone mapping is approved.
- [ ] Salary qualifying component codes are approved.
- [ ] Test payroll and job checks match independently calculated examples.
- [ ] Historical snapshot and correction/reversal behavior is tested.
- [ ] Compliance, payroll, and deployment owners sign off before production activation.
