# Backward Compatibility Guide

## Legacy definition

A legacy submission has latitude/longitude but no `location_contract_version: v2` and no reliable accuracy metadata.

## Default behaviour

- Existing application requests remain accepted under `monitor` when they pass the original coordinate/geofence checks.
- New records are labelled `legacy_accepted`; no accuracy is invented.
- Existing sites become `legacy_unverified` but remain usable while site-verification enforcement is off.
- Existing attendance/history is not reclassified or recalculated.

## Rollout stages

1. Deploy additive migration and backend in monitor mode.
2. Publish frontend and Android 1.0.5/versionCode 6.
3. Measure updated-app adoption, accuracy, timeouts, boundary reviews and verified-site coverage.
4. Enable accuracy/precise enforcement only after field acceptance.
5. Enable verified-site enforcement only after active sites are confirmed.
6. Block legacy clients only with explicit client approval and support communication.

## Rollback compatibility

Older backend/frontend artifacts ignore additive evidence columns. Leave the schema in place during application rollback. Disable strict settings first so users are not stranded.

The application-version field aids operations but is not treated as a standalone security control.
