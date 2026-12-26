# apps/android — native Android client (M8.11 · v1.12.0)

Kotlin + Jetpack Compose client for DriveX (`dev.xeroneon.drivex`). It is a first-class
client, not a WebView wrapper: it talks directly to a DriveX server's `/api/v1` API with a
revocable device bearer token.

## Features

- **First run:** server URL probe (`GET /api/v1/health`, prefilled `https://drive.xeroneon.dev`),
  then sign in or create an account. Password is masked by default with an eye-icon show/hide
  toggle; fields are native autofill-aware (`AutofillManager` save prompt on success).
  Instance-agnostic — point it at any DriveX server.
- **My Drive:** grid/list views, image thumbnails (Coil, authenticated), breadcrumbs,
  folder create, sort by name/modified/size with natural ordering, storage meter,
  dark/light/system theme.
- **Preview:** images, SVG/text/code, audio (MediaPlayer) and video (VideoView) in-app;
  PDF/Office/other opens via a device app (FileProvider); Save via Android's file picker.
- **Uploads:** multi-file SAF picker + Android share target "Save to DriveX"; chunked
  resumable uploads with progress, cancel/retry, a foreground `dataSync` service and a
  progress notification. The queue and byte offsets persist to `upload-queue.json`, so a
  dropped connection or app restart resumes from the server's offset. Source files are
  copied into app storage on enqueue so resuming never depends on a SAF permission.
- **Manage:** rename, move (folder picker), move to trash, restore from Trash, delete forever
  and Empty trash with a retention countdown; star/unstar, make a copy; Details screen with
  version history (open a version, restore an older version, upload a new version) and the
  activity feed; Settings → storage overview + signed-in devices with revoke; sign out.
- **Discovery (M3):** Starred, Recent, and Search views (FTS operators like `type:image`,
  `is:starred`, `owner:me`, `modified:>2026-01-01`), reachable from the folder-browser top bar.
  Search runs live as you type with a 350 ms debounce; starred state is cached with folders
  (Room schema v2).
- **Navigation sidebar:** a modal sidebar drawer mirroring the web app (hamburger in the
  top bar on top-level screens, or swipe from the left edge) with account header, My Drive,
  Recent, Starred, Shared with me, Trash, Users & quotas (admins only), Settings and a
  storage summary, Notifications (with unread badge) and Settings. Top bar keeps Search.
- **Collaboration (M5):** Comments screen from the item sheet or Details (threads, replies,
  resolve/reopen, delete; viewers read-only); Notifications centre (shares, comments,
  replies, new versions; mark read / mark all read; tap opens the folder or preview);
  UnifiedPush receiver (`DrivePushService`, connector 3.0.10) registers the distributor
  endpoint with the server, posts local notifications for incoming pushes, and re-registers
  on launch (requires a UnifiedPush distributor such as the ntfy app); Office files get
  "Edit in browser" using a short-lived ticket link to the web OnlyOffice editor.
- **Developer access (M6):** Settings → App passwords & WebDAV — see the WebDAV URL for the
  server, create app passwords/tokens with WebDAV and/or REST API scopes (shown once, copied
  to clipboard), list active tokens and revoke them immediately; the app itself still uses its
  revocable device session.
- **Sharing (M4):** Share screen from the item sheet or Details adds/removes people by
  email with viewer/commenter/editor roles, creates and manages public links (copy/open in
  browser, expiry in days, password, downloads toggle, revoke); Shared with me is grouped
  by owner with role chips; admin users manage quotas, roles and disabled status from the
  sidebar / Settings (new users are created on the web admin page). Public links open in
  the device browser.
- **Offline:** Room caches listings of visited folders (offline banner when the server is
  unreachable); network mutations require a connection.
- **Logo/icon:** adaptive icon (gradient background + cloud foreground + monochrome layer)
  and a 24dp status-bar glyph generated from `docs/icon-concepts/generate.py`; brand rules
  in `docs/LOGO.md`.

## Layout

```
apps/android/
  app/src/main/java/dev/xeroneon/drivex/
    MainActivity.kt            single activity + share-intent intake
    DriveXApplication.kt       wiring, Room DB, Coil auth image loader
    auth/                      AppPrefs (non-secret) + TokenStore (EncryptedSharedPreferences)
    data/                      ApiClient (OkHttp + kotlinx.serialization), DTOs, Room cache, repo
    domain/                    Format, FileVisuals, NodeSort, NavState, UploadRules, OriginRules, TrashRules
    upload/                    FileIntake, ShareInbox, UploadManager queue, UploadService
    ui/                        DriveXController, DriveXApp, theme tokens, components, screens
  app/src/test/java/...        JVM unit tests (contract fixtures + domain logic)
```

## Build

See [docs/build-apk.md](../../docs/build-apk.md) for prerequisites (JDK 21, SDK 36,
keystore), commands, versioning (`-PversionCode`/`-PversionName`) and the release procedure
(Forgejo `xeroneon/drivex-releases`, tag `android-v<semver>`, Obtainium-compatible).

Quick check:

```bash
cd apps/android
ANDROID_HOME=~/android-sdk JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 \
  flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug
```
