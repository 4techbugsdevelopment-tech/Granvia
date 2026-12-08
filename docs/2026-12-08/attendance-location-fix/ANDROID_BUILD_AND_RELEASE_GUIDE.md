# Android Build and Release Guide

Date: 8 December 2026  
Release prepared in source: **1.0.5** (`versionCode` **6**)

## Scope

The Android wrapper now requests foreground precise location only, collects several high-accuracy readings, returns the best fresh reading to the web application, and exposes recovery actions for disabled services or denied permission. It does not request background location.

## Prerequisites

1. Confirm the production `APP_URL` is HTTPS and is the intended trusted Granvia origin.
2. Confirm the API, database migration, frontend build and Attendance Location Settings are ready before distributing the new app.
3. Install the exact locked Expo dependencies and authenticate with the approved Granvia Expo/Play Console account. Do not place credentials in the repository.
4. Complete the physical-device checklist before production signing.

## Validation and build

Run from `expo/`:

```powershell
npm.cmd ci
npx.cmd expo-doctor
npx.cmd tsc --noEmit --jsx react-jsx --esModuleInterop --skipLibCheck --moduleResolution node --target ES2021 App.tsx
```

Build an internal test artifact first using the project's approved EAS profile, for example:

```powershell
npx.cmd eas build --platform android --profile preview
```

After device acceptance, build the production AAB with the approved production profile:

```powershell
npx.cmd eas build --platform android --profile production
```

These commands are operational guidance only. No APK/AAB was produced or uploaded during this implementation.

## Release checks

- Verify package identity, signing certificate, `versionName 1.0.5`, and `versionCode 6`.
- Install over the current production version and also test a clean installation.
- Test Precise enabled, Approximate only, permission denied, services disabled, indoor weak signal, outdoor good signal, and check-in/check-out cancellation.
- Confirm repeated taps cannot create overlapping requests or duplicate attendance.
- Confirm a location request stops when the app is backgrounded or the attendance screen is closed.
- Confirm the WebView bridge ignores location requests from any origin other than the configured trusted Granvia origin.
- Confirm the submitted record includes accuracy, capture time, source, app version and policy version.

## Distribution

1. Publish to an internal test track.
2. Complete the signed device matrix in `PHYSICAL_DEVICE_TESTING_CHECKLIST.md`.
3. Use a staged Play rollout with monitoring; do not force full enforcement merely because the binary is available.
4. Keep the previous signed artifact and Play release details for rollback.

## Important compatibility note

Older Android clients do not send the complete GPS evidence contract. The server can temporarily accept or monitor them through `legacy_compatibility_policy`. Strict blocking is a separate Super Admin decision and is a no-go until migration, browser and physical-device acceptance are complete.
