# Requirement Traceability Matrix

| Requirement | Implementation | Status |
|---|---|---|
| Precise Android permission | `expo/App.tsx` distinguishes Fine/Coarse and provides Open Settings | Complete; device test pending |
| Multi-reading GPS | Native `watchPositionAsync`; browser `watchPosition`; best fresh fix selected | Complete; field test pending |
| Accuracy metadata | WebView v2 contract and attendance API fields | Complete |
| Configurable policy | `AttendanceLocationSetting`, Admin API/UI, audit table | Complete; migration pending |
| Backend authority | `attendanceLocationPolicy.ts` validates evidence and stored site coordinates | Complete |
| Uncertainty-aware geofence | distance ± accuracy classification | Complete; unit-tested |
| Structured errors | Precise, accuracy, stale, metadata, outside, boundary, site and mock codes | Complete |
| Verified Employer site | Search results, pin adjustment, explicit confirmation and revision audit | Complete; browser test pending |
| Preserve existing sites | Migration labels them `legacy_unverified`; strict requirement defaults off | Complete |
| Historical site snapshot | New check-in/check-out snapshots; existing rows remain nullable | Complete for new live records |
| Central geocoding | `geocodingService.ts`, Google primary and Nominatim fallback | Complete; provider acceptance pending |
| Reverse failure non-blocking | Address lookup is optional/advisory; coordinates drive eligibility | Complete |
| Exception workflow | Existing workflow extended with evidence and mandatory reviewer remarks | Complete |
| Duplicate financial prevention | Existing payment idempotency plus unique exception reference/recovery | Complete; integration rehearsal pending |
| Employer details | Device/site snapshot, distance, accuracy, validation and acquisition time | Complete |
| Mock indicator | Captured when Expo provides it; configurable audit/review/block policy | Complete with stated limitation |
| Native bridge origin protection | Privileged messages accepted only from configured app origin | Complete |
| Backward compatibility | Legacy accept/monitor/block policy; default monitor | Complete |
| Physical India coverage | Manual checklist prepared | Pending |
| Production deployment | Guides prepared | Not authorised/not performed |
