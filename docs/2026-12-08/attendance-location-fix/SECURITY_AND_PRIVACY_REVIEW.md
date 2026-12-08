# Security and Privacy Review

## Controls implemented

- Backend validates finite coordinate ranges, accuracy, freshness, future timestamps, assignment, site ownership/verification, duplicates and geofence uncertainty.
- Server uses stored site coordinates; Associate-supplied site coordinates are never authoritative.
- Native bridge location actions are accepted only from the configured application origin.
- Android requests foreground Fine/Precise permission only; no background tracking was added.
- Acquisition subscriptions stop on success, timeout, cancellation, backgrounding or unmount.
- Reported mock-location evidence is audited/reviewed/blocked by policy without claiming tamper-proof detection.
- Policy and site-coordinate modifications are audited.
- Exception-to-attendance uniqueness and existing payment checks reduce duplicate attendance/settlement risk.

## Privacy boundaries

- Precise coordinates are stored only in attendance/site evidence already scoped to authorised users.
- Coordinates are not added to general analytics or error logs.
- Employer views remain ownership-scoped; Admin access continues through existing permissions.
- Address names are advisory and may be absent without invalidating verified coordinates.
- Historical accuracy is not fabricated.

## Residual risks

- Rooted/modified devices and sophisticated spoofing can evade client indicators.
- Browser permission APIs cannot reliably distinguish precise versus approximate permission on every platform.
- Google/Nominatim rural address labels can differ despite identical coordinates.
- Public browser Google Maps keys must be restricted by API and allowed HTTP referrers; they are not secrets.
- Device GPS accuracy is an estimate, not proof of physical presence.

## Required operational controls

- Limit evidence access and retention under the client's privacy policy.
- Review anomalous volume without exposing precise coordinates in ordinary support channels.
- Require reviewer remarks and investigate repeat mock/stale patterns.
- Do not use location evidence as the sole disciplinary decision without human review.
