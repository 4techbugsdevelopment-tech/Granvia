# Attendance Location Reliability — Root Cause Analysis

## Finding

The Punjab report exposed a system-wide reliability issue, not a Punjab-specific coordinate conversion defect.

## Confirmed source causes

1. The Android shell accepted either Fine or Coarse permission. Approximate permission could therefore be treated as attendance-grade GPS.
2. Native and browser acquisition discarded horizontal accuracy, timestamp, permission precision and mock-location metadata.
3. The first coordinate was submitted without waiting for a better reading or rejecting a stale/poor fix.
4. The backend validated coordinate ranges and straight-line distance but had no accuracy, freshness, permission, mock, uncertainty or site-verification policy.
5. Attendance names used Nominatim while site selection used Google Maps, producing different rural locality/tehsil/district labels.
6. Site forms automatically accepted the first geocoding result and could overwrite a manually selected pin after address edits.
7. Employer attendance displayed distance against the site's current coordinates instead of a coordinate snapshot retained with the attendance event.

## What was not defective

- The existing Haversine distance formula is mathematically correct.
- Attendance eligibility already uses coordinates rather than locality text.
- Existing assignment, duplicate-attendance and employer ownership checks remain in place.
- Daily settlement and Weekly/Monthly payroll contracts were not changed.

## User-visible failure modes

| Symptom | Likely cause |
|---|---|
| Correct pin, unexpected village/district label | Reverse-geocoder coverage or administrative naming |
| Device pin far from the person | Approximate/low-accuracy/stale device reading |
| Device pin correct, site pin wrong | Ambiguous/unconfirmed Employer site geocoding |
| Reading near 250 m boundary rejected inconsistently | GPS uncertainty was previously ignored |

## Evidence boundary

This analysis is source-verified. No affected production attendance row, device, or live database was inspected. Incident-level confirmation still requires the affected attendance/request ID and device/site evidence.
