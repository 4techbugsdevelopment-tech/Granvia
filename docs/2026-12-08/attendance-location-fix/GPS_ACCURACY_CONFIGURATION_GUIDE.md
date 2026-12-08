# GPS Accuracy Configuration Guide

## Initial safe rollout values

| Setting | Initial value | Purpose |
|---|---:|---|
| Accuracy validation | Off | Compatibility deployment before updated-app adoption |
| Precise location required | Off | Enable after Android 1.0.5 adoption |
| Maximum accepted accuracy | 50 m | Normal attendance-quality reading |
| Poor accuracy threshold | 100 m | Operational monitoring/escalation threshold |
| Acquisition timeout | 30 s | Bounded foreground acquisition |
| Maximum location age | 30 s | Reject stale/replayed readings in strict mode |
| Geofence radius | 250 m | Existing Granvia business radius |
| Site verification required | Off | Enable after active sites are reviewed |
| Boundary uncertainty | Review | Avoid unfair automatic rejection near boundary |
| Exception workflow | On | Genuine GPS failure path |
| Mock policy | Review | Avoid unsupported tamper-proof claims |
| Legacy compatibility | Monitor | Accept legacy coordinate contract and identify it |

## Staged activation

1. Compatibility: keep strict toggles off; deploy migration/backend/frontend and updated Android app.
2. Monitor: verify accuracy distributions, timeouts, exception volume and site verification coverage.
3. Enable accuracy validation and precise permission after app adoption and field acceptance.
4. Enable site verification only after every active attendance site is confirmed.
5. Change legacy policy to block only after business approval and an adoption report.

## Environment fallback

Environment variables mirror the database defaults and are used when the settings table is unavailable. See `nodebackend/.env.example`. Once the migration is applied, audited database settings are authoritative.

Do not increase the geofence to hide poor GPS. Adjust thresholds only from measured field evidence and approved business policy.
