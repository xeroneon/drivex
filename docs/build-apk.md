# Building the DriveX native Android APK yourself

The Android app is **native** (`apps/android`): Kotlin + Jetpack Compose, Material 3 with
DriveX tokens, OkHttp + kotlinx.serialization, Room for the offline folder cache, and a
foreground `dataSync` service for resumable uploads. There is no Capacitor/WebView wrapper.
It talks to a DriveX server's bearer-token `/api/v1` API (the reference server is live at
`https://drive.xeroneon.dev`).

On first launch the app asks for your server URL (blank generic placeholder — no host is
baked in), probes `GET /api/v1/health`, then lets you sign in or create an account. The device token
is stored in EncryptedSharedPreferences and can be revoked from Settings or the web app.

## Prerequisites

- **JDK 21** (AGP 8.13.0 / Kotlin 2.0.21; `java -version` should report 21)
- **Android SDK** with **platform 36** and **build-tools 36.0.0** (`ANDROID_HOME=~/android-sdk`)
- A Java **JKS/PKCS12 keystore** for the release key. **Never regenerate it for an existing
  `applicationId` (`dev.xeroneon.drivex`)** — installs signed with a different key cannot
  update in place. On this host the release keystore lives outside the repo at
  `~/.secrets/drivex/drivex.keystore` (alias `drivex`) with credentials in
  `~/.secrets/xeroneon-drivex-android-signing.env` (chmod 600, never committed).
- `flock` (serializes Gradle with other local Android builds: `flock /tmp/orb-gradle.lock …`)

The Gradle wrapper (`apps/android/gradlew`, Gradle 8.14.3) downloads/caches the
distribution itself.

## 1. Signing configuration

`apps/android/app/build.gradle.kts` reads the release signing values from Gradle `-P`
properties or `DRIVEX_*` environment variables at build time only — nothing is hardcoded,
logged, or committed:

| Gradle `-P` property | Environment variable | Meaning |
|---|---|---|
| `signingStoreFile` | `DRIVEX_KEYSTORE_PATH` | Path to the keystore |
| `signingStorePassword` | `DRIVEX_KEYSTORE_PASSWORD` | Keystore password |
| `signingKeyAlias` | `DRIVEX_KEY_ALIAS` | Key alias (`drivex`) |
| `signingKeyPassword` | `DRIVEX_KEY_PASSWORD` | Key password (PKCS12: same as store password) |

Release certificate SHA-256: `b49b6a104b3ba7041a93684dc017069a44cdce96f161641b929fb1558293aeb0`
(DN `CN=DriveX, O=xeroneon, C=US`).

## 2. Version gate

Version identity is injected at build time with `-PversionCode` / `-PversionName`:

- `versionName` = semantic version (`1.0.0`)
- `versionCode` = `major*10000 + minor*100 + patch` (`1.0.0` → `10000`)

## 3. Build + test

```bash
cd apps/android
export ANDROID_HOME="$HOME/android-sdk" JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64

# JVM unit tests (contract fixtures + domain logic)
flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:testDebugUnitTest

# Signed release APK
set -a; . ~/.secrets/xeroneon-drivex-android-signing.env; set +a
export DRIVEX_KEYSTORE_PATH="$ANDROID_SIGNING_KEYSTORE_PATH"
export DRIVEX_KEYSTORE_PASSWORD="$ANDROID_SIGNING_KEYSTORE_PASSWORD"
export DRIVEX_KEY_ALIAS="$ANDROID_SIGNING_KEY_ALIAS"
export DRIVEX_KEY_PASSWORD="$ANDROID_SIGNING_KEY_PASSWORD"
flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:assembleRelease \
  -PversionCode=10000 -PversionName=1.0.0
```

The signed APK lands at `apps/android/app/build/outputs/apk/release/app-release.apk`.

Verification (mandatory before publishing):

```bash
APK=apps/android/app/build/outputs/apk/release/app-release.apk
~/android-sdk/build-tools/36.0.0/aapt2 dump badging "$APK" | head -4   # package + version + sdk
~/android-sdk/build-tools/36.0.0/apksigner verify --print-certs "$APK" # release cert
sha256sum "$APK"
~/android-sdk/build-tools/36.0.0/aapt2 dump resources "$APK" | grep -E 'drawable/(ic_stat_drivex|ic_launcher_)'
```

Expected: `package: name='dev.xeroneon.drivex' versionCode='10000' versionName='1.0.0'`,
`minSdkVersion:'26'`, `targetSdkVersion:'36'`, release cert SHA-256 above (not the debug cert).

## 4. Release channel & publishing

Public downloads live in **`xeroneon/drivex-releases`** on `git.xeroneon.dev` (code stays in
`xeroneon/drivex`):

- Tag: `android-v<semver>` — e.g. `android-v1.0.0`
- Release title: `DriveX Native v<semver>`
- Asset name: `drivex-native-v<semver>.apk`
- Published non-draft, non-prerelease

Use the Forgejo API with a write token (from the `origin` remote on the build host — never
print it). Upload the APK as a **raw body** (`Content-Type: application/octet-stream`), not
multipart. The release notes state what the app does, the server requirement (M1 `/api/v1`
API), the signature and the APK SHA-256. Verify anonymously: release appears with
`draft: false`, asset downloads, `sha256sum` matches the local build, `apksigner verify`
passes.

## 5. Installing / Obtainium

Add the channel as an Obtainium source:

```
https://git.xeroneon.dev/xeroneon/drivex-releases
```

Or sideload `drivex-native-v<semver>.apk` directly. Uninstall any build signed with a
different key before switching to the release-signed APK; after that Obtainium updates in
place.

## 6. App icon / logo assets

The launcher icon, monochrome layer, paper/lime background and status-bar glyph are
generated by `docs/icon-concepts/generate.py` (Paper Signal mark) — see [LOGO.md](../LOGO.md)
for the brand rules and [DESIGN.md](../DESIGN.md) for the design system.

## 7. Release history

| Tag | APK SHA-256 | Notes |
|---|---|---|
| `android-v1.17.0` | `00ae16ab3a0ebc253be862db0689bcbb263d69e39c64dd94e17bbb11a2641db7` | Paper Signal theme (web + Android, same family as MailX), new icon, drawer auto-open fix; 9,731,906 B, versionCode 11700; Forgejo release 236/asset 211 |
| `android-v1.18.0` | `c05bd5dc712de255cd20833e75d92bde8e4aee0ff48094cbfb2c99493d484a5d` | Paper Signal Carbon (dark) theme + System/Paper/Carbon appearance toggle; 9,731,906 B, versionCode 11800; Forgejo release 240/asset 214 |

