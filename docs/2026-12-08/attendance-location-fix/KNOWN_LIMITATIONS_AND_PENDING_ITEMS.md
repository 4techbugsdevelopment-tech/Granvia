# Known Limitations and Pending Items

Date: 8 December 2026

## Release status

Source implementation and focused automated validation are complete. Staging validation is required. **Strict production enforcement remains NO-GO.**

## Pending before production enforcement

1. Run the additive migration on a production-like SQL Server and verify backup restoration.
2. Perform authenticated browser end-to-end tests for Employer, Associate, Admin settings, attendance, exception and site flows.
3. Complete the physical-device matrix in actual Punjab operating regions, including rural, indoor, dense-building and weak-network conditions.
4. Build and sign Android 1.0.5 / code 6, then complete internal and staged rollout acceptance.
5. Review every active site pin before turning on mandatory site verification.
6. Approve production accuracy, age, radius, timeout, uncertainty, mock and legacy policies with Operations, Compliance and the client.
7. Define exception-review ownership, evidence retention and response time.
8. Monitor real accuracy and false-rejection rates before moving legacy clients from monitor to block.

## Technical limitations

- Browser APIs generally do not expose whether the operating system delivered Approximate or Precise permission. The server can judge reported accuracy, age and distance but cannot prove the browser permission choice.
- Android mock-location indicators are risk signals, not complete anti-spoofing protection. Rooted devices, instrumentation and replay require a broader device-integrity design if the client needs stronger fraud controls.
- Reverse-geocoded addresses are advisory labels. Attendance decisions use coordinates, accuracy, capture time, the stored site snapshot and server policy.
- Poor satellite geometry, indoor use, battery optimisation, vendor firmware and radio conditions can still cause slow or inaccurate fixes. The exception process remains necessary.
- An app version string supplied by a client is evidence for compatibility handling, not a cryptographic trust guarantee.
- Current UI presents numeric site/attempt evidence and map links. A combined dual-pin uncertainty-circle visualization can be added later if field reviewers need a richer visual investigation tool.
- Supporting photo/file upload for an attendance exception was not added. It requires an approved storage, retention, malware-scanning and privacy policy; textual reason and captured GPS evidence are retained now.
- The existing exception approval workflow is Employer-scoped. A separate Super Admin exception approval queue would require an explicit cross-company governance and permission decision.

## Repository baseline issues observed

- Full frontend typecheck and focused legacy-file lint are not clean because of existing repository-wide type and `any` usage. The production frontend build passes, and filtered checks found no type errors in the newly added location/settings modules.
- Two unrelated regression tests remain red: one stale permission-label expectation and one Admin Employee test whose incomplete mock attempted the configured SQL Server. No production mutation occurred.
- The Windows test host required the existing test-only user-info shim after `tsx` returned `uv_os_get_passwd returned ENOMEM`.

## Deliberately unchanged business rules

- Assignment, job ownership, duplicate-attendance and role-scope checks remain authoritative.
- Daily attendance settlement remains once-only.
- Weekly and Monthly work remains payroll-based and is not paid by the Daily path.
- Historic attendance keeps its captured policy/site evidence even when a site or policy changes later.

## Decision log required from client

Before strict mode, record the approved minimum Android version, browser support list, initial thresholds, legacy adoption target, escalation owner, exception SLA, retention period and evidence-access roles.
