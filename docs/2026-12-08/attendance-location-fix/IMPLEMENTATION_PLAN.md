# Attendance Location Reliability — Implementation Plan

## Phase 1 — Compatibility foundation

- Add nullable location evidence and site snapshot fields.
- Add audited policy settings with safe compatibility defaults.
- Accept legacy clients in monitor mode; do not fabricate historical accuracy.
- Add structured server validation codes and retain existing assignment/geofence controls.

## Phase 2 — Updated clients and site verification

- Require Android Fine/Precise foreground permission.
- Acquire multiple fresh readings within a bounded timeout and retain the best reading.
- Send accuracy, timestamp, precision, mock flag, source and duration through the WebView contract.
- Add explicit address search, result selection, pin adjustment and confirmation.
- Standardise attendance/site address resolution through a Google-primary, Nominatim-fallback abstraction.

## Phase 3 — Review, security and visibility

- Extend exception evidence and preserve existing authorised approval/settlement handling.
- Show Employer device/site snapshot, distance, accuracy, validation status and acquisition time.
- Audit policy and site-coordinate revisions.
- Restrict native privileged messages to the configured application origin.

## Phase 4 — Validation and release

- Run focused and financial regression suites.
- Build backend/frontend; type-check Expo.
- Rehearse migration on a restored database.
- Field-test updated Android 1.0.5 / versionCode 6.
- Deploy in compatibility mode, monitor, then obtain approval before strict enforcement.

## Explicit exclusions

- No production deployment, live migration or production policy change.
- No background location tracking.
- No new paid mapping service.
- No changes to salary, wallet, LWF, minimum-wage or payroll formulas.
