# Physical Device and Field Testing Checklist

Record device model, Android version, app version, permission mode, network mode, expected coordinate, reported coordinate, accuracy, acquisition duration, true site distance and result for every run.

## Locations

- [ ] Delhi NCR outdoor reference point
- [ ] Rural Punjab village reference point
- [ ] Punjab industrial area
- [ ] Indoor work site
- [ ] Underground/metal-roof weak-GPS site
- [ ] Open area with weak mobile data
- [ ] Geofence centre, inside edge, exact boundary and outside edge

## Devices and conditions

- [ ] At least one low-cost Android device
- [ ] Each supported Android major version
- [ ] Cold-start GPS
- [ ] Precise allowed
- [ ] Approximate only, then enable Precise through Open Settings
- [ ] Permission denied and permanently denied
- [ ] GPS off, then enable and return
- [ ] Wi-Fi on/off and mobile data on/off
- [ ] App backgrounded during acquisition
- [ ] Repeated tap/duplicate request attempt
- [ ] Mock provider enabled on a controlled test device

## Expected outcomes

- [ ] Multiple readings improve a poor initial fix
- [ ] Subscription stops after success/timeout/background
- [ ] Accuracy and timestamp match device evidence
- [ ] Address-label failure does not block verified coordinates
- [ ] Inside/outside/boundary classifications match independent coordinates
- [ ] Review request retains evidence and does not auto-pay
- [ ] Approval creates one attendance and at most one permitted settlement
- [ ] Employer sees the attendance-time site snapshot, not a later edited site pin

Status: **Pending — no physical device was available during local implementation.**
