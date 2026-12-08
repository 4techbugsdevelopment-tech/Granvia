# Attendance Location Role and Permission Matrix

| Action | Associate | Employer | Granvia Employee | Super Admin |
|---|---|---|---|---|
| Submit own live GPS evidence | Own assigned attendance | No | No | No |
| Request own attendance review | Own assigned job/record | No | No | No |
| View own attendance result | Own records | No | No | Platform-wide through authorised UI/report |
| View Employer attendance evidence | No | Own Employer/company only | Assigned company Attendance module | Platform-wide Attendance module |
| Approve/reject normal attendance | No | Own Employer only | Assigned company Attendance module where routed | Attendance permission |
| Approve/reject exception | No | Own Employer only | Existing delegated Employer context only | Existing platform control where implemented |
| Create/confirm site coordinates | No | Own company | Assigned company Sites module | Through existing authorised Employer context |
| Change location policy | No | No | `platform.settings` within permission ceiling | Yes |
| View policy audit | No | No | `platform.settings` within permission ceiling | Yes |

Backend ownership and assignment checks remain authoritative. Hiding a menu does not grant or revoke access. No unrestricted attendance-approval role was introduced.
