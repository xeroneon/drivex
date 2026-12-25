# apps/android — native Android client (M2)

This directory will hold the first-class native Android client (Kotlin + Jetpack Compose,
Material 3 with DriveX tokens, minSdk 26 / compile+target 36). It is scoped in M0 (the API and
contract are already shaped for it: `/api/v1`, bearer device sessions, resumable uploads), and
implemented in M2 per `docs/PLAN.md` §7.1.

Planned contents:

- Gradle project (`settings.gradle.kts`, `app/`) with the Orb/CalendarX-native pinned toolchain.
- `DrivexApi` (OkHttp + kotlinx.serialization) with DTOs checked against
  `packages/contract/fixtures/*.json` in a JVM unit test.
- Token storage via Android Keystore / EncryptedSharedPreferences.
- Room cache for visited folders, WorkManager for resumable uploads, Coil for thumbnails.
- Signed release APKs published to Forgejo `xeroneon/drivex-releases` (`android-v<semver>`).
