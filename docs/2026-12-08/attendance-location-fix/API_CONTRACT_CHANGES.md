# Attendance Location API Contract Changes

All new request fields are optional for legacy compatibility.

## Check-in, check-out and exception request metadata

```json
{
  "latitude": 30.9011,
  "longitude": 75.8573,
  "location_name": "advisory formatted address",
  "accuracy_meters": 18.4,
  "acquired_at": "2026-12-08T10:00:00.000Z",
  "permission_precision": "precise",
  "mocked": false,
  "location_source": "native_expo",
  "acquisition_duration_ms": 3200,
  "location_contract_version": "v2",
  "app_version": "1.0.5"
}
```

Metadata is untrusted input and is validated server-side. Address text never decides attendance.

## Structured validation error

HTTP 422 includes top-level `code` and `attendance_location_error` with validation status, device/site coordinates, accuracy, distance, radius, uncertainty, policy version and review availability.

Codes include:

- `PRECISE_LOCATION_REQUIRED`
- `LOCATION_ACCURACY_INSUFFICIENT`
- `LOCATION_REVIEW_REQUIRED`
- `LOCATION_STALE`
- `LOCATION_METADATA_MISSING`
- `LOCATION_OUTSIDE_GEOFENCE`
- `LOCATION_BOUNDARY_UNCERTAIN`
- `SITE_LOCATION_UNVERIFIED`
- `LOCATION_MOCK_DETECTED`
- `LOCATION_INVALID`

## Public configuration

`GET /api/config/public` adds `attendance_location_policy`. It contains acquisition and rollout values required by clients; it does not expose audit history.

## Admin settings

- `GET /api/admin/settings/attendance-location`
- `PATCH /api/admin/settings/attendance-location`
- `GET /api/admin/settings/attendance-location/audits`

They require the existing Super Admin/Granvia Settings permission path.

## Site create/update

New fields: `location_confirmed`, `coordinate_source`, `resolved_address`, `locality`, `subdistrict`, `district`, `location_change_reason`. New sites require explicit coordinate confirmation. Existing coordinates remain unchanged until an authorised Employer confirms or modifies them.
