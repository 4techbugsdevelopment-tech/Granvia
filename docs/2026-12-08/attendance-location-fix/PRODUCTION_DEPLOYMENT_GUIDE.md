# Production Deployment Guide

Date: 8 December 2026

## Release decision

The source implementation is ready for staging deployment. **Strict production GPS enforcement is currently NO-GO** because the migration has not been rehearsed against a production-like SQL Server and physical-device/browser acceptance is pending.

## Required deployment order

1. **Change control and backup**
   - Record the current frontend, backend and Android versions.
   - Take a verified SQL Server backup and confirm the rollback owner.
   - Export the current environment configuration without exposing secrets.
2. **Database**
   - Review and run `20261208120000_attendance_location_reliability` on staging first.
   - Verify new columns, tables, foreign keys and the filtered unique exception index.
   - Confirm existing attendance and site rows remain readable.
3. **Backend**
   - Configure the fallback environment values.
   - Generate Prisma client, build the backend and restart every API/worker process from the same release.
   - Verify public policy, Admin settings, site and attendance endpoints.
4. **Frontend**
   - Build and publish the matching frontend.
   - Clear/revalidate CDN caches and verify the build talks to the intended API.
5. **Configuration**
   - Open Super Admin > Settings > Attendance Location.
   - Start with legacy compatibility set to `monitor` and uncertainty/mock cases routed to review.
   - Keep policy values within the approved field-tested range.
6. **Android**
   - Distribute version 1.0.5 / code 6 through an internal then staged Play track.
7. **Acceptance and monitoring**
   - Complete role, browser and physical-device checks.
   - Monitor validation codes, accuracy distribution, timeouts, exception volume, duplicate attempts and settlement errors.

## Suggested initial compatibility profile

Use these as cautious starting values only; the Super Admin remains responsible for approval:

- accuracy validation: enabled
- precise location: required for new native clients
- maximum accepted accuracy: 50 metres
- poor-accuracy review threshold: 100 metres
- acquisition timeout: 20 seconds
- maximum location age: 30 seconds
- boundary uncertainty: review
- mock-location signal: review
- legacy client: monitor
- site verification: enable only after every active site pin is reviewed

The stored settings record is authoritative when the migration is deployed. Environment values are fallback defaults, not a substitute for audited Admin configuration.

## Smoke tests

- Existing site can be viewed and edited without silently changing its pin.
- New site cannot be saved until an exact pin is explicitly confirmed.
- New app submits rich GPS evidence; an old app follows the selected compatibility policy.
- Inside, outside, uncertain, stale, inaccurate and precise-denied outcomes produce the expected structured codes.
- Exception approval requires reviewer remarks and materializes at most one attendance record.
- Daily approval still settles once; Weekly/Monthly attendance continues through payroll and is not paid as Daily.
- Employer and Admin displays show the historical site snapshot, not only the site's current coordinates.

## Go-live gates for strict enforcement

Strict enforcement may be enabled only when all are true:

- migration rehearsal and backup restore evidence are signed off;
- active company sites have confirmed coordinates;
- device matrix passes on real Punjab operating locations and representative weak-signal areas;
- supported mobile browsers pass;
- Android adoption meets the client-approved threshold;
- exception reviewers and response times are operational;
- monitoring shows acceptable false-rejection and timeout rates;
- Finance confirms attendance settlement regression tests.

## No deployment performed

This work did not connect to or modify the production database, restart production workers, publish the frontend, or upload an Android build.
