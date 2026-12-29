# DriveX — Initial Logic & Architecture Plan

**Status:** v0.2 — **decisions locked 2026-12-25** · **M0 shipped 2026-12-25** · **M1 shipped 2026-12-25** · **M2 shipped 2026-12-25** · **M3 shipped 2026-12-25** · **M4 shipped 2026-12-25** · **M5 shipped 2026-12-25** · **M6 shipped 2026-12-25** · **M7 shipped 2026-12-26** · **M8.1 shipped 2026-12-26** · **M8.2 shipped 2026-12-26** · **M8.3 shipped 2026-12-26** · **M8.4 shipped 2026-12-26** · **M8.5 shipped 2026-12-26** · **M8.6 shipped 2026-12-26** · **M8.7 shipped 2026-12-26** · **M8.8–M8.10 shipped 2026-12-26 — M8 COMPLETE** · **M9 UI polish shipped 2026-12-26, visual pass 2** · **Android Local files tab v1.15.0 shipped 2026-12-27** · **Paper Signal visual identity shipped 2026-12-28 (Android v1.17.0)** · **Dark theme (Carbon) + appearance toggle shipped 2026-12-29 (Android v1.18.0)** (live at https://drive.xeroneon.dev on Tower; Android v1.17.0 on `xeroneon/drivex-releases`, release 236/asset 211)
**Date:** 2026-12-25
**Working name:** DriveX (project dir `~/.t3/projects/drivex`)

**Goal:** a self-hosted, open-source file drive with Google Drive's mental model and as much of its
feature set as we can hillclimb to — files live on the user's own server, accessed through a
native Android app (primary client) and a fast, modern web app (Linear-ish like CalendarX,
rounded/floating like Orb), plus API and WebDAV.

**Architecture in one line:** DriveX owns an index + metadata (SQLite) and a content-addressed
blob store for files it manages, and can additionally *mount* existing server directories as
read-only volumes; one Fastify API process does auth, ACL, streaming file I/O, uploads and a
small job loop; two first-class clients — a native Android app (Kotlin/Compose) and a
TanStack Start web app — talk to one versioned API through one origin.

### Decisions locked (2026-12-25)

| # | Decision | Answer |
|---|---|---|
| D1 | Deployment & bytes | **Runs on Tower** (Docker compose on the Unraid box). Managed store goes on the array in a new `drivex` share; **free/add storage before real uploads** (array was ~95% full). Mounts (`/mnt/user/...`) cost no copy. |
| D2 | Storage model | **Hybrid**: managed content-addressed blob store is the spine; read-only mounted volumes of existing server folders (M7, or earlier on request). |
| D3 | Docs/Sheets/Slides | **OnlyOffice DocumentServer integration** (already on Tower) — editor open/save-as-version; hooks in the model from day 1. |
| D4 | Product framing | **Open source from day 1**: Forgejo `xeroneon/drivex` + public GitHub mirror, **AGPL-3.0**, self-host compose + docs first-class. |
| D5 | Clients | **Native Android app is a first-class client from the start** (primary daily driver), web UI ships alongside. Not a Capacitor wrapper, not web-first-then-mobile. |

### Build status

- **M0 — shipped 2026-12-25.** Monorepo (`apps/api`, `apps/web`, placeholder `apps/android`; `packages/{core,contract,db,ui}`), SQLite schema + repos, cookie + bearer sessions (`/api/v1/auth/*`), contract with JSON fixtures, web shell (login / signup / My Drive), one-origin Docker stack, Forgejo `xeroneon/drivex` + public GitHub mirror (AGPL-3.0). Live on Tower at `https://drive.xeroneon.dev`; deployment notes in [DEPLOY.md](DEPLOY.md).
- **M1 — shipped 2026-12-25.** Files core (API + web): content-addressed blob store
  (`<dataDir>/blobs/aa/bb/<sha256>`, dedupe, temp parts in `tmp/`), node tree APIs
  (`GET/POST /nodes`, `GET /nodes/:id/children?sort=&order=`, `PATCH /nodes/:id` rename+move,
  `DELETE /nodes/:id` trash, `POST /nodes/:id/restore`, `GET /trash`), streaming content
  (`GET /nodes/:id/content` with `Range`, `ETag`/`If-None-Match`, safe inline-type allow-list,
  attachment fallback, `CSP: sandbox` + `nosniff`), resumable chunked uploads
  (`POST /uploads`, `GET/PUT/DELETE /uploads/:id`, `POST /uploads/:id/complete`, sha256 at
  complete, quota enforcement, expiry TTL), storage meter in `auth/me`. Web: folder routes
  (`/f/:nodeId`), breadcrumbs, grid/list views with sort, multi-select (click/ctrl/shift/
  cmd-A), context menus, Details panel, rename/move dialogs with folder tree, trash view with
  restore, preview modal (image, PDF, text/code with 256 KB cap, audio, video, safe fallback),
  uploads via button / drag-drop / paste with progress tray (cancel, retry, resume on network
  error), dedupe "(1)" names, keyboard shortcuts (Enter, Space, arrows, F2, Delete/Backspace,
  Escape). Contract fixtures extended (`nodes-children`, `upload-created`, `upload-complete`).
  Tests: **101 passing** (`pnpm check` green).
- **M2 — shipped 2026-12-25.** Native Android v1 (`apps/android`, `dev.xeroneon.drivex`,
  Kotlin + Compose, Material 3 with DriveX tokens, minSdk 26 / target 36, Kotlin 2.0.21 /
  AGP 8.13.0 / Compose BOM 1.7.6 — same proven toolchain as Orb/CalendarX): first-run server
  probe + login/signup with a device bearer token (EncryptedSharedPreferences), My Drive
  grid/list with Coil thumbnails + breadcrumbs + natural sort + folder create + storage
  meter, previews (images, SVG/text/code, MediaPlayer audio, VideoView video; PDF/Office/open
  with via FileProvider; Save via SAF), upload from SAF picker + share-target "Save to
  DriveX", resumable chunked uploads persisted across app kills with a foreground `dataSync`
  service + progress notification (channel `drivex_uploads`, icon `ic_stat_drivex`), download
  via SAF save, share-out, rename/move/trash/restore, Settings → signed-in devices revoke,
  Room cache of visited folders with offline banner, dark/light/system theme. JVM tests:
  15 (contract fixtures + domain logic). Signed release `drivex-native-v1.0.0.apk` (cert
  SHA-256 `b49b6a10…`) published non-draft on Forgejo `xeroneon/drivex-releases`
  (`android-v1.0.0`, Obtainium-compatible, anonymous download sha256-verified); build/release
  runbook in [build-apk.md](build-apk.md). Implementation notes: uploads use a foreground
  service + persisted queue instead of WorkManager; thumbnails are Coil-loaded from the
  content endpoint (no server thumbnail jobs yet); device touch/share-sheet flows remain
  manual QA (no emulator/phone on the build host).
- **Cloud logo (2026-12-25).** Replaced the box/D monogram with the cloud mark (indigo
  gradient plate + white cloud): web `Logo.tsx`, favicon, `assets/icon.svg`, Android adaptive
  icon (gradient background + foreground + monochrome layers), 24dp status-bar glyph. One
  geometry source (`docs/icon-concepts/generate.py`) + preview sheet; rules in
  [LOGO.md](LOGO.md).
- **M3 — shipped 2026-12-25.** Discovery & views (API + web + Android). DB: additive tables
  `stars`, `recent`, `activity`, `jobs`, FTS5 `node_fts` (name indexed; content extraction
  later), `uploads.replace_node_id` + `node_versions.note` columns; boot `ensureColumn`.
  API: `POST/DELETE /nodes/:id/star`, `GET /starred`, `GET /recent` (touch on detail +
  content), `GET /search?q=` (FTS5 prefix/phrase search + pure parser in
  `packages/core/src/search.ts`: `type:image|video|audio|pdf|text|document|spreadsheet|
  presentation|archive|folder|other`, `is:starred|trashed`, `owner:me`,
  `modified:>YYYY-MM-DD|<|exact`, quoted phrases; access-filtered to caller drives, errors
  returned not thrown), `POST /nodes/:id/copy` (recursive, file copies share the blob),
  `GET /nodes/:id/versions`, `GET /nodes/:id/versions/:version/content` (Range/ETag/safe
  inline), `POST /nodes/:id/versions/:version/restore` (creates v(n+1)), `POST /uploads`
  accepts `replaceNodeId` (new version upload), `GET /nodes/:id/activity`, `GET /trash`
  now carries `retentionDays` (default 30, `DRIVEX_TRASH_RETENTION_DAYS`),
  `DELETE /nodes/:id/permanent`, `POST /trash/empty`, `GET /storage` overview (usage,
  trash/versions bytes, counts, `statfs` disk). Maintenance sweep on boot + hourly in the
  API process: purge trash past retention, clean expired upload stage files, mark-and-sweep
  GC blobs unreferenced for 24 h. Serializers include the caller-relative `starred` flag.
  Web: sidebar Starred/Recent/Trash + storage overview modal, top-bar Search link with
  Cmd/Ctrl-K, `/starred` `/recent` `/search?q=` routes via shared `NodeCollection`, presence
  filters/chips, context-menu Star/Copy, Details panel with version history (download/
  restore + upload new version) and activity feed, Trash countdown + Delete forever + Empty
  trash confirms, folder browser star badges + Make a copy. Android v1.1.0: eye-icon password
  toggle, Starred/Recent/Search views, Trash countdown + delete forever + empty trash, copy,
  item Details screen (versions open/restore, new-version upload via `replaceNodeId`,
  activity), storage overview in Settings, star badges/actions in the folder browser.
  Tests: **130 TS** (core 35, contract 21, db 18, api 46, web 10) + **23 Android JVM**;
  browser QA covered every new web view/action on scratch servers. Contract fixtures added:
  search, starred, recent, trash, versions, activity, storage. Release `android-v1.1.0`.
- **Android updates (2026-12-25):** `android-v1.0.1` fixed auth (password masked by default
  with Show/Hide toggle; native `EditText` autofill hints + `AutofillManager.commit` save
  prompt); `android-v1.1.0` adds the M3 surface and swaps the Show/Hide words for an eye
  glyph (web sign-in uses the same eye icon); `android-v1.1.1` fixes star state in the
  offline Room cache (schema v2 migration adds `starred`) and makes Search live-as-you-type
  (350 ms debounce). Web UX fixes same day: single click on a folder in the grid/list opens
  it (modifier-clicks still multi-select), custom sort dropdown replacing the native select,
  Cmd/Ctrl+K capture-phase shortcut (platform-aware hint), search icon/placeholder spacing,
  and 300 ms debounced live search (old results cleared when the query is emptied).
- **M4 — shipped 2026-12-25.** Sharing & permissions (API + web + Android). DB: additive
  tables `grants`, `groups`, `group_members`, `share_links` (unique token, optional password
  hash, expiry, `allow_download`, immediate revoke), `users.status` + admin quota updates.
  API: `GET/POST /nodes/:id/grants`, `DELETE /nodes/:id/grants/:grantId`,
  `POST/GET/DELETE /nodes/:id/link` (link create/update/revoke; returns `url` from
  `DRIVEX_PUBLIC_URL`), `GET /links/:token` (public metadata; 404/410-style errors for
  unknown/expired/revoked, `link_password_required`, unlock via cookie/session grant),
  `GET/POST /links/:token/children`, `GET /links/:token/content` (inline/attachment, Range;
  `allow_download=false` blocks attachment), `GET /shared-with-me` (grouped by owner on web),
  `GET/POST /admin/users`, `PATCH /admin/users/:id` (role, status, quota); admin-only
  guard, role matrix viewer/commenter/editor enforced in `access.ts`, group grants resolve
  through membership, inheritance when moving into shared folders. Web: Share dialog from
  the context menu / Details panel (people list with remove, add by email + role picker,
  link section with copy/expiry/password/download toggle/revoke), `/shared` Shared with me
  grouped by owner with role chips + preview/details, `/admin` users & quotas (create user,
  quota edit, role + disable toggles), shared badges on cards/rows, public `/s/:token` page
  (password gate, text/image/pdf/audio/video preview, folder browsing with breadcrumbs,
  download only when allowed). Android v1.2.0: top-bar overflow (Shared with me / Starred /
  Recent / Trash / Settings), Shared with me screen grouped by owner with role chips,
  Share screen (people add/remove, link create/copy/open/save/revoke, password, expiry,
  downloads toggle), Admin users & quotas screen from Settings, Share action in item sheet
  and Details. Tests: **139 TS** (core 35, contract 25, db 18, api 51, web 10) + **31
  Android JVM**; browser QA covered admin create/quota, share dialog, public password link
  + revoke 404, Bob's shared-with-me and admin denial. Contract fixtures added: grants,
  link-public, shared-with-me, admin-users. Release `android-v1.2.0`; `android-v1.2.1` replaces
  the Android 3-dot overflow with a sidebar navigation drawer mirroring the web app
  (My Drive, Recent, Starred, Shared with me, Trash, Admin, Settings, account + storage).
- **M5 — shipped 2026-12-25.** Collaboration (API + web + Android). DB: additive
  `comment_threads`, `comments`, `notifications`, `push_subscriptions`; activity actions
  `comment_added/replied/resolved/reopened/deleted`. API: `GET/POST /nodes/:id/comments`,
  `POST /threads/:id/replies`, `PATCH/DELETE /threads/:id` (viewer reads only; commenter
  posts/replies/resolves; author/editor deletes), `POST /nodes/templates` (docx/xlsx/pptx
  blank OOXML templates bundled under `apps/api/templates`), OnlyOffice
  `POST /nodes/:id/onlyoffice/config` (signed editor config; ticket variant for Android),
  `POST /nodes/:id/onlyoffice/link` (15-min browser ticket), `GET /onlyoffice/files/:id`
  (short-lived JWT source), `POST /onlyoffice/callback/:id` (verifies DS JWT signature,
  downloads edited file, creates a new version with note "Edited in OnlyOffice", updates
  node size/hash/version, activity `new_version` detail `{editor:"onlyoffice"}`, notifies the
  owner), notifications `GET /notifications`, `POST /notifications/:id/read|read-all`,
  `POST /push/register|unregister`; share/reply/new-version notifications fan out to
  UnifiedPush endpoints. Web: Details tabs Details/Comments, New → Document/Spreadsheet/
  Presentation, full-page `/edit/$nodeId` OnlyOffice editor (DocsAPI dynamic script, CSP
  extended for the configured editor origin via `DRIVEX_ONLYOFFICE_PUBLIC_URL`), "Open in
  OnlyOffice"/"Edit in OnlyOffice" actions, notification bell with unread badge/panel/
  mark-all/click-through. Android v1.3.0: sidebar Notifications with badge, Notifications
  centre, Comments screen (role-aware), Edit in browser via ticket link, UnifiedPush
  connector 3.0.10 + `DrivePushService` (registers endpoint, local notification, re-register
  on launch). Tests: **152 TS** (core 35, contract 31, db 18, api 58, web 10) + **35 Android
  JVM**; live QA: docx template → OnlyOffice edit → callback created v2 (40,731 B, note
  "Edited in OnlyOffice", edited text in word/document.xml); comments posted/resolved/
  reopened/replied in web UI; share → notification bell badge → comment notification →
  mark read; OnlyOffice reachable at https://office.xeroneon.dev (tunnel ingress + CNAME)
  with API→DS internal URL `http://192.168.1.108:8435`; tower JWT secret stored root-only at
  `/mnt/user/appdata/drivex/onlyoffice.env` (not in repo). Release `android-v1.3.0`.
- **M6 — shipped 2026-12-25.** Web access anywhere (API + web + Android). DB: additive
  `api_tokens` (`id, user_id, name, token_hash UNIQUE, scopes, last_used_at, created_at,
  revoked_at`). Tokens use the `dx_` prefix, are shown once and stored as SHA-256; scopes are
  `webdav` and/or `api`. Auth: `Authorization: Bearer dx_…` authenticates REST API calls with
  the `api` scope (never interactive sessions: cannot mint tokens, list sessions or log out),
  HTTP Basic `email + dx_…` with the `webdav` scope authenticates `/dav`. API routes:
  `GET/POST /api/v1/tokens`, `DELETE /api/v1/tokens/:id` (interactive session only),
  `GET /api/v1/openapi.json` and `/api/v1/docs` (generated OpenAPI 3.0 description).
  WebDAV gateway `/dav/` (custom Fastify methods registered with `addHttpMethod`, raw-body
  encapsulated plugin scope): OPTIONS advertises DAV 1,2; PROPFIND depth 0/1 root
  (`/dav/` → drives) and drive paths; GET/HEAD with Range/ETag; PUT creates a node or adds a
  new version (`WebDAV upload`); MKCOL creates folders; MOVE/COPY with Destination +
  Overwrite rules; DELETE moves to trash; LOCK/UNLOCK are accepted no-ops. Paths are
  `/dav/<drive name>/...`; effective ACLs use `nodeAccess` (viewer read-only, editor write).
  Web: sidebar **Developers** page (`/developers`) with WebDAV URL/username/copy-URL, app
  password create modal (scopes, secret shown once with copy), token list + revoke, REST
  curl examples and API reference table from OpenAPI. PWA: `manifest.webmanifest` + PNG icons
  (192/512/maskable/apple-touch), service worker `/sw.js` (versioned caches, network-first
  navigation with static `/offline.html` fallback, asset caching, API/DAV excluded), install
  button when `beforeinstallprompt` fires, root meta/manifest links. Caddy forwards `/dav`
  and `/dav/*` to the API and serves `/sw.js` with `Cache-Control: no-store` (Cloudflare was
  caching it for 4h). Android v1.4.0: Settings → App passwords & WebDAV screen
  (`AppPasswordsScreen`, `Screen.AppPasswords`), list/create/revoke tokens + copy WebDAV URL
  and one-time secret. Tests: **162 TS** (core 35, contract 33, db 18, web 10, api 66) +
  **36 Android JVM** (including `api-tokens` contract fixtures). Live QA: Developers page
  create/revoke token; curl WebDAV PROPFIND/MKCOL/PUT/GET over Cloudflare; rclone `lsd`,
  `copyto` and `cat` against `https://drive.xeroneon.dev/dav/`; Bearer `dx_` token on
  `/api/v1/auth/me`; revoked token 401 for both WebDAV and API; Chrome PWA manifest no
  errors, `installabilityErrors: []`, service worker active, shell cache present, true
  offline navigation rendered the cached `/offline.html` screen. Release `android-v1.4.0`.
- **M7 — shipped 2026-12-26.** Server-wide storage (API + web + Android). DB: additive
  `volumes` (`id, name, driver, root_path, url, drive_id, status, last_scan_at, last_error,
  created_at`) and `drive_members` (`drive_id, user_id, role, created_at`, drive-level roles
  viewer/commenter/editor/organizer); mount drives have `kind='mount'`, `owner_id` = admin and
  `root_node_id`. The schema gains `nodes.volume_id`/`nodes.rel_path` with a unique per-volume
  path index (scanned nodes are read-only, `serializeNode.readOnly` true). Storage driver
  abstraction (`apps/api/src/volumes/*`): `local` driver reads an absolute host path, `agent`
  driver talks to `drivex-agent` (`apps/agent`, `@drivex/agent`) over authenticated HTTP
  (`/v1/statfs|readdir|stat|content`, bearer `DRIVEX_AGENT_TOKEN`, path-escape rejection,
  Range support); scans index directories/files into the node tree (created/updated/missing
  counts, `status`, `lastScanAt`, missing nodes hidden from listings, returning paths revive
  the same node id) with a debounced watcher and cleanup on unmount; content route proxies
  Range/ETag from local/agent blobs; search includes mount nodes and granted mount folders.
  API routes: admin `GET/POST /api/v1/admin/volumes`, `POST /api/v1/admin/volumes/:id/scan`,
  `DELETE /api/v1/admin/volumes/:id`; shared drives `GET/POST /api/v1/drives`,
  `PATCH/DELETE /api/v1/drives/:id`, `GET/POST /api/v1/drives/:id/members`,
  `PATCH/DELETE /api/v1/drives/:id/members/:userId`, `GET /api/v1/drives/:id/trash`,
  `POST /api/v1/drives/:id/trash/empty`; all node/upload/template/OnlyOffice/WebDAV write paths
  reject mount-backed nodes with `403 read_only` while grant copy/read/preview/search work.
  Web: Admin **Mounted volumes** (local path or agent URL form, status/last scan, Rescan,
  Remove), Shared **Shared drives** (create/list/open, delete, member add/role/remove modal,
  drive trash list/empty), sidebar lists shared/mount drives with read-only tags, Reader
  folder toolbar hides New folder/Upload, hides Move/Trash/Rename/OnlyOffice edit on read-only
  mounts while keeping Download/Copy/Details, and drop/paste uploads are disabled.
  Android v1.5.0: `NodeSummary.readOnly`, sidebar lists shared/mount drives, read-only mounts
  hide New folder/Upload/Rename/Move/Trash/OnlyOffice edit and show a read-only pill.
  Tests: **169 TS** (core 35, contract 33, db 18, web 10, api 69, agent 4) + **37 Android
  JVM**, including `apps/api/test/m7.test.ts` (local volume scan/browse/search/Range/
  read-only/grant; agent volume via HTTP; shared drive members/roles/trash) and agent tests
  (auth, listing/stat/Range, traversal rejection), `NodeCacheTest` readOnly round-trip.
  Live QA on Tower: local mount at `/data/qa-mount` (browse, FTS search, content + Range
  206, REST mkdir/rename/delete/upload 403 `read_only`), viewer grant to a second account
  (Shared with me, browse, search, write 403), shared drive create/editor member/folder/
  template/trash/empty (editor 403, organizer 200)/delete; `drivex-agent` running on the
  Hermes VM (second host, `http://192.168.1.105:3210`) mounted via admin API (online,
  browse, content + Range, rescan created 1, write 403, volume delete 200); QA volumes/users
  removed afterwards. Web/API deployed on Tower (Docker image rebuilt with `apps/agent`);
  Caddy unchanged. Release `android-v1.5.0` (release 153/asset 135:
  `drivex-native-v1.5.0.apk` 9,800,606 B, SHA-256
  `0b6a82b9abe281adfbe03afc862006e388ce0a0336fb9e4f50de8349f8088d81`, versionCode 10500,
  same release cert). Fixed `.gitignore`: `data/` now `/data/` so the Android `data` package
  (previously ignored) is committed.

- **M7 UI refinement (2026-12-26).** Recent, Starred, Shared with me and Trash were moved out of
  the sidebar into filter tabs on the My Drive list. Web: `DriveFilterBar.tsx` renders
  All files / Recent / Starred / Shared with me / Trash at the top of the personal-drive folder
  browser, Recent/Starred collections, Shared with me and Trash; AppShell sidebar keeps My Drive,
  shared/mount drives, Developers and Admin (My Drive stays active on filter routes). Android:
  `DriveFilterRow.kt` chips on DriveScreen (personal-drive folders), DiscoveryScreen (Starred/
  Recent), SharedScreen and TrashScreen; drawer keeps My Drive, drives, Notifications, Admin and
  Settings. Web deployed on Tower (live chunk `DriveFilterBar-BZxZmU7H.js`). Android v1.5.1
  release 156/asset 138: `drivex-native-v1.5.1.apk` 9,816,990 B, SHA-256
  `93c7a6b9402bfc99b25105be2136119d5280f3a970bb5719a1970372b89f5dd8`, versionCode 10501, same
  release cert; 37 Android JVM tests green; full `pnpm check` green (169 TS).

- **M8.1 — Admin audit log + runtime server settings (2026-12-26).** DB: additive `settings`
  (`key PK, value, updated_at`) and `audit_log` (`id, actor_id, actor_email, action,
  target_type, target_id, detail_json, ip, created_at` + created/action/actor indexes).
  API: `GET /api/v1/admin/settings` returns effective `{trashRetentionDays, mountPurgeDays,
  defaultQuotaBytes, maxUploadBytes, allowSignup}`; `PATCH` validates with zod, stores overrides,
  mutates the live `ApiConfig` immediately (retention, mount purge, default quota for new
  accounts, max upload size, signup toggle) and writes audit; `GET /api/v1/admin/audit` is
  admin-only newest-first with `limit` (1–200), `before` cursor, `action` exact, `actor`
  substring and `from`/`to` timestamps. Audit events recorded for auth signup/login/login_failed/
  logout/session revoke, admin user create/update, settings update, volumes create/scan/delete,
  sharing grants/links, token create/revoke, shared drives create/rename/delete and member
  changes/drive trash empty; audit failures are logged and never fail the request. Web Admin
  adds **Server settings** form (fields + signup checkbox) and **Audit log** (filters, refresh,
  cursor Load older, detail JSON + IP); Android Admin screen adds editable settings card and
  recent audit rows. Tests: **171 TS** (core 35, contract 33, db 18, web 10, api 71, agent 4) +
  **37 Android JVM**; new `apps/api/test/m8.test.ts` covers defaults, validation, runtime
  quota/upload/signup/retention effects, settings persistence across restart, audit events/
  filters/pagination. Live QA on Tower: temp admin settings PATCH → blocked signup 403,
  failed login audit 401, audit listing/pagination, settings restored exactly, QA rows removed.
  Deployed live (chunk `admin-RkH1C1Jn.js`). Android **v1.6.0** release 158/asset 140:
  `drivex-native-v1.6.0.apk` 9,833,374 B, SHA-256
  `ddb6a6f6550465a9e47c3f6d5fe4831af06eb0bad163c7abf3ce51a2d4bb458d`, versionCode 10600,
  same release cert.

- **M8.2 — content-text search extraction (2026-12-26).** `apps/api/src/extract.ts` extracts
  text from uploaded/versioned/copied managed blobs and writes it into `node_fts.text`
  (name still in `node_fts.name`): plain text/code/markdown/CSV/JSON/XML/HTML (markup stripped),
  PDF (content-stream literal/hex strings, FlateDecode inflate), and OOXML ZIP parts
  (`word/*.xml`, `xl/sharedStrings.xml` + inline sheet cells, `ppt/slides/*.xml`) using a
  dependency-free central-directory ZIP reader. Caps: 12 MiB input, 200k indexed chars; invalid
  text/unsupported binary skipped; indexing is best-effort and never fails the request.
  `ftsIndexNode(db, id, name, text?)` now preserves existing text when `text` is omitted so
  rename/metadata updates no longer wipe content matches. Indexing fires after upload complete
  (new file + new version), OnlyOffice save callback, version restore, and file copy. Search
  UI copy updated on web/Android to mention contents. Tests: **177 TS** (core 35, contract 33,
  db 18, web 10, api 77, agent 4) + **37 Android JVM**, including `extract.test.ts` (text/HTML,
  PDF plain+Flate, docx/xlsx/pptx, caps/binary) and `m8-search.test.ts` (content match without
  name, rename preserves, copy indexes, new version replaces, trash excludes, PDF upload).
  Live QA on Tower: temp user uploaded text → content search found it; rename preserved;
  v2 replaced old token with new; PDF upload searchable; QA user/blobs/audit cleaned.
  Android **v1.7.0** release 163/asset 145: `drivex-native-v1.7.0.apk` 9,833,374 B, SHA-256
  `0b3ed431afc41c154512774ed164a2094d6477b4c22844e2f61ec365c40ed046`, versionCode 10700, same
  cert. Note: PDF extraction is heuristic (no external parser); mounted-volume files and files
  uploaded before M8.2 are not content-indexed until re-uploaded/reindexed.

- **M8.3 — Rate limiting, web device sessions, folder uploads (2026-12-26).** DB additive
  `rate_limits(key PK, attempts, window_started_at, locked_until)` with `rateLimitCheck` /
  `rateLimitFailure` / `rateLimitClear` / `pruneRateLimits` (maintenance sweep). Sign-in locks
  5 failed attempts per normalized email and 20 per IP in 15 min for 15 min; link unlock locks
  10 per grant and 30 per IP in 15 min for 15 min; blocked requests get
  `429 rate_limited` + `Retry-After` and `retryAfterSeconds`; successes clear keys, invalid
  password failures count, blocked logins are audited (`auth.login_blocked`). Error code
  `rate_limited` added to contract. Web Developers adds **Devices & sessions** using existing
  `/api/v1/auth/sessions` (GET/DELETE), current-device chip, refresh, sign out other devices.
  Web folder upload: `lib/folderUpload.ts` builds nested trees from `webkitRelativePath` and
  reads dropped entries via `webkitGetAsEntry`/`createReader`; FolderBrowser adds hidden
  `webkitdirectory` input, **Upload folder** toolbar button + sidebar New menu action, and
  drag/drop folder traversal that creates folders via API, dedupes sibling names, enqueues
  files per created folder, and still queues plain files; read-only mounts keep uploads
  disabled. Tests: **182 TS** (core 35, contract 33, db 18, web 12, api 80, agent 4) + Android
  JVM 37, including `m8-rate-limit.test.ts` (login lock/unlock/audit, link unlock lock/retry,
  success clears) and `folderUpload.test.ts` (tree building, batched recursive reader). Live
  QA on Tower: temp user device login → sessions list 2 → revoke other → 1 current; 5 bad
  logins → correct password 429 `rate_limited` with `Retry-After`; link with password after
  10 bad unlocks → 429; QA rows/rate_limits/audit removed. Web/API deployed live; browser
  bundles contain Upload folder, Drop files or folders, Devices & sessions. No Android code
  changed this slice (v1.7.0 remains current; it already has device sessions and surfaces the
  new errors). Remaining M8: 2FA, share-link toggles beyond throttling, AI ask-your-drive,
  Google Takeout import, offline write queue, camera auto-upload, folder upload on Android.

- **M8.4 — TOTP two-factor authentication + recovery codes (2026-12-26).** DB additive
  `user_totp(user_id PK, secret, pending_at, enabled_at, recovery_hashes JSON, last_used_step)`
  and `two_factor_challenges(token_hash PK, user_id, created_at, expires_at, consumed_at)`;
  maintenance prunes expired/consumed challenges. `apps/api/src/totp.ts` implements RFC 4648
  base32, RFC 6238 SHA-1 6-digit 30s TOTP (±1 step, timing-safe compare, `last_used_step`
  replay rejection), `otpauth://` URI, 8 recovery codes (`xxxx-xxxx`) hashed SHA-256 and
  consumed one at a time. Endpoints: `POST /auth/login` returns
  `{twoFactorRequired:true, challengeToken, expiresAt}` when 2FA is enabled (5 min challenge);
  `POST /auth/login/2fa` accepts TOTP or a recovery code and issues the normal session/token;
  `GET /auth/2fa` status; `POST /auth/2fa/setup` (10 min pending, returns secret/otpauth URL/8
  recovery codes once); `POST /auth/2fa/enable`; `POST /auth/2fa/disable` (password + TOTP or
  recovery code). Second-factor attempts rate-limited 10/user and 30/IP per 15 min → 15 min
  lock (`429 rate_limited`, `Retry-After`); successes clear keys; audit actions
  `auth.2fa_setup`, `auth.2fa_enabled`, `auth.2fa_disabled`, `auth.login_2fa_challenge`,
  `auth.login_2fa_failed`, `auth.login` detail `method: 2fa:totp|recovery`. Error codes
  `invalid_two_factor_code` and `two_factor_challenge_invalid`; contract adds `LoginResult`
  union and 2FA schemas/types. Web: login two-step screen with code/recovery input and
  start-over; Developers **Two-factor authentication** card (setup key/otpauth link/copy,
  recovery codes, enable code, disable form). Android: `LoginResult`/2FA models + ApiClient +
  controller `LoginOutcome`, `AuthScreen` challenge step, Settings **Two-factor authentication**
  card (setup key + otpauth URL selectable, recovery codes, enable/disable). Tests: **187 TS**
  (core 35, contract 33, db 18, web 12, api 85, agent 4) + Android JVM 37, including
  `totp.test.ts` (RFC 6238 vector, window/replay, recovery normalization) and
  `m8-2fa.test.ts` (enroll → challenge → wrong code → TOTP/recovery single use → replay/
  expiry rejection → rate limit → disable). Live QA on Tower: temp user setup/enable,
  password challenge, wrong 401, recovery login + single-use rejection, TOTP login next step,
  disable with recovery, plain login restored; QA rows cleaned. Note: Hermes VM clock was
  ~242s behind Tower during QA, so TOTP test codes were generated with the measured offset
  (normal clients rely on system clock sync). Android **v1.8.0** release 168/asset 150:
  `drivex-native-v1.8.0.apk` 9,849,758 B, SHA-256
  `3a5c0e1e04bc28e5a4601f101a0fd87853784b59f26e78b79fa0a29e963d2e4a`, versionCode 10800, same
  cert. Web API docs include the 2FA endpoints.

- **M8.5 — Android folder upload via SAF tree picker (2026-12-26).** New
  `upload/SafTree.kt` traverses `DocumentsContract` child queries from `OpenDocumentTree`
  (recursive, depth cap 32), copies each document into app-private `upload-src` while the URI
  grant is live using `FileIntake`, and builds a nested tree (root folder name from document
  metadata, filenames sanitized). `DriveXController.enqueueTreeUri` persists the tree grant,
  creates matching DriveX folders recursively with `POST /api/v1/nodes` (`kind: folder`),
  dedupes sibling folder/file names, enqueues files per created folder through
  `UploadManager`, and refreshes the parent; errors surface as a notice. `DriveScreen` adds
  `ActivityResultContracts.OpenDocumentTree()` launcher, turns the Upload toolbar button into
  a Files/Folder menu, and adds an "Upload a folder instead" action in empty folders;
  read-only mounts keep uploads hidden. No server/API changes (uses existing M1/M8.3 folder
  creation). Tests: **187 TS** unchanged + Android JVM **37**, Gradle `:app:testDebugUnitTest`
  and `:app:assembleRelease` green. No emulator/phone available, so the SAF picker and
  permission flow need manual device QA. Android **v1.9.0** release 169/asset 151:
  `drivex-native-v1.9.0.apk` 9,866,142 B, SHA-256
  `65e6912df11cd217af8ff7a19d9ecfeff57c14314d8ea49144d98a1b9a791d7f`, versionCode 10900, same
  cert; anonymously re-downloaded and verified.

- **M8.6 — Android camera auto-upload (2026-12-26).** New `upload/CameraUploader.kt` +
  `upload/CameraUploadJobService.kt`, prefs (`cameraUploadEnabled`, `cameraUploadFolderId`,
  `cameraLastMediaId`), manifest permissions (`READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`,
  `READ_EXTERNAL_STORAGE` maxSdk 32, `RECEIVE_BOOT_COMPLETED`) and JobService declaration.
  Enabling stores the current max MediaStore `_ID` (so only newly added photos/videos upload),
  creates or reuses My Drive / **Camera Uploads** via the API, schedules a persisted 15-minute
  JobScheduler job, and scans. Each scan queries `MediaStore.Files` images/videos with `_ID >
  watermark` ascending (batch 200), copies files through `FileIntake` while readable, dedupes
  names against folder/cache/active uploads, enqueues into the existing resumable queue, and
  advances the watermark. Foreground app scans on entering Ready and every 2 minutes while open;
  Settings adds a Camera auto-upload card (permission request flow, On/Off, Check now, status).
  Tests: **187 TS** unchanged + Android JVM **37**; `:app:testDebugUnitTest` and
  `:app:assembleRelease` green. No server/API changes. Caveats: no device/emulator here, so
  MediaStore query, Android 13+ permission dialogs and JobScheduler behavior need manual QA;
  Android background foreground-service restrictions can pause network transfer until the app is
  open (copies + queue are persisted and resume), and JobScheduler cadence is OS-controlled
  (~15 min minimum). Android **v1.10.0** release 173/asset 155: `drivex-native-v1.10.0.apk`
  9,866,342 B, SHA-256 `c28a9ad491fe141e1a21f8a9fb0eaf14d92c21f93e7a3836fb232d9f53f9ba62`,
  versionCode 11000, same cert; anonymously re-downloaded and verified.

- **M8.7 — Google Takeout ZIP import (2026-12-26).** New `apps/api/src/takeout.ts` classic ZIP
  central-directory reader + streaming entry extractor (`stored`/`deflate`, encrypted/unsupported
  methods skipped, byte-cap limiter, rejects ZIP64) and `relativeTakeoutPath` (strips leading
  `Takeout/` then `Drive/`/`Google Drive/`, rejects traversal, skips `archive_browser.html`,
  `__MACOSX`, `.DS_Store`, `Thumbs.db`, `desktop.ini`). `POST /api/v1/import/takeout?parentId=…`
  (raw ZIP stream, max upload cap, defaults to personal root) validates write access/read-only
  mount, precomputes quota from central-directory sizes (403 `quota_exceeded` before creating),
  extracts/stores blobs, creates folders/files with `(2)` name dedupe, records activity and
  `import.takeout` audit, and indexes text (`indexNodeContent`). Contract adds
  `takeoutImportDataSchema`/`TakeoutImportData`; OpenAPI lists the endpoint. Web API helper
  `importTakeoutZip`, `FolderActions.importTakeout`, AppShell New → **Import Google Takeout**,
  FolderBrowser hidden `.zip` input with progress/result/error toasts and cache invalidation.
  Tests: **189 TS** (core 35, contract 33, db 18, web 12, api 87, agent 4) + Android JVM 37,
  including `m8-takeout.test.ts` (stored/deflated entries, junk skipping, empty folders,
  structure, content/search, re-import dedupe, non-ZIP 400, quota 403 with no files). Live QA on
  Tower: temp user imported Python-built deflate Takeout ZIP (2 files/2 folders/3 skipped),
  verified structure/nested file/search hit and second-import dedupe; QA user/audit removed.
  Web bundle + OpenAPI verified live. No Android changes (v1.10.0 remains current; imported
  files are visible via the normal client). Limits: classic non-ZIP64 archives only (Takeout
  split parts must be imported one by one), raw ZIP must fit max upload bytes and quota; Google
  Docs exports are imported in whatever format Takeout produced; no JSON sidecar conversion.

- **M8.8 — Ask DriveX on your own inference (2026-12-26).** Config adds `ai` from
  `DRIVEX_AI_BASE_URL`, `DRIVEX_AI_MODEL`, optional `DRIVEX_AI_API_KEY`, timeout clamp
  5–120 s. `GET /api/v1/ai/status`, `POST /api/v1/ai/ask` (1–1000 char question; 503
  `ai_unavailable` when unconfigured): extracts question terms, searches accessible drives
  + shared node IDs through existing FTS (`node_fts`, names + indexed file text), takes up to
  6 file excerpts (1.8k chars each, 8k budget), returns a deterministic "couldn't find"
  answer without calling upstream when none match, otherwise POSTs OpenAI-compatible
  `/chat/completions` with a grounded system prompt and numbered excerpts, returns
  `{answer, citations[{nodeId,name,mime,snippet}], usedContext, model}`, audits `ai.ask`/
  `ai.ask_failed`; upstream errors/timeouts → 502 `ai_upstream_error`. Contract adds
  `AiStatus`/`AskRequest`/`AskCitation`/`AskAnswer`, error codes `ai_unavailable`/
  `ai_upstream_error`; OpenAPI entries. Web `/ask` route + `AskView` + sidebar Ask DriveX
  (configured status, explanation when unset, answer + source links via node content).
  Android models/ApiClient/controller + `AskScreen` + drawer item. Tests: mock OpenAI server
  verifies bearer/model/excerpts, citation list, isolation between users (Bob's file never
  sent to Alice's query), no-match no upstream call, unconfigured 503, upstream 500 → 502,
  validation. Live Tower (2026-12-26): configured with OpenCode Go (`deepseek-v4.1-flash`)
  after adding `DRIVEX_AI_SESSION_ID` support for the required `x-opencode-session` header
  (60s timeout); live QA: `/ai/status` configured true and `/ai/ask` answered from an
  uploaded text file in ~2s with citation `[1]`; QA account removed.
- **M8.9 — Android offline write queue (2026-12-26).** New `data/OfflineQueue.kt`
  (`OfflineMutation` + JSON file `offline-mutations.json`), Room DAO optimistic queries
  (rename/rename folder/move/trash/star/delete placeholder), repository helpers including
  placeholder folders. Controller queues on `network_error` for createFolder, rename, move
  (remaining IDs after partial network failure), trash, toggleStar; applies local cache
  immediately; `pendingOfflineCount` state; `syncOfflineMutations` replays in FIFO order,
  remaps temp folder IDs via `idMap` for dependent ops, stops on first `network_error`,
  drops permanent 4xx with skipped count, refreshes current/root folders and storage, shows
  a summary notice; sign-out/toLogin clear the queue. DriveXApp retries every 10 s while
  pending and on Ready; Settings → Offline changes card shows count + Sync now. Tests:
  compile/JVM green (no Android instrumentation here); manual device QA required (airplane
  mode create/rename/move/trash/star → reconnect). Limits: covers metadata mutations only
  (not uploads/comments/perms), no background sync while app is killed, temp IDs aren't
  persisted across process death for dependent follow-up ops (queue persists; placeholder UI
  refreshes after replay).
- **M8.10 — Share-link comment visibility toggle (2026-12-26).** Additive grants column
  `link_allow_comments INTEGER NOT NULL DEFAULT 0` (ensureColumn migration), GrantRecord/
  upsertLinkGrant, linkShareRequest optional `allowComments`, link summary/public link info
  include `allowComments`; default off, existing setting preserved when omitted. New public
  read-only endpoint `GET /api/v1/links/:token/nodes/:nodeId/comments`: resolves link/password,
  requires `allowComments` (403 otherwise), restricts to link subtree, returns public threads
  with author displayName only (no emails) and replies; tests cover default off, enable,
  disable, email omission, outside-root 404. Web ShareDialog checkbox "Allow visitors to read
  comments", PublicLinkView loads/displays threads when enabled; Android ShareScreen toggle
  + models/ApiClient/controller param. Live Tower QA: temp user folder + comment + link
  default false → public comments 403; update allowComments true → public info true and
  endpoint returns the comment with displayName/no email; QA rows cleaned. Tests total
  **192 TS** (core 35, contract 33, db 18, web 12, api 90, agent 4) + **37 Android JVM**.
  Android **v1.11.0** release 176/asset 158: `drivex-native-v1.11.0.apk` 9,899,106 B,
  SHA-256 `2258588fcd0533136a5df482cd2d8a4c39e1a3fd728fa5d05ddf388913b65b73`, versionCode 11100,
  same cert; anonymously re-downloaded and verified. M8 is complete.

- **M8.9 follow-up — offline snapshots for special views (2026-12-26, Android v1.12.0).**
  User found Trash, Recent and Shared with me showed offline UI with no items because those
  endpoints had no cache (only folder listings were in Room). Added `data/CollectionCache.kt`
  (`collection-cache.json`, per-user id, last successful Trash/Starred/Recent/Shared snapshots),
  `NodeListResult`/`SharedListResult`/`TrashData.fromCache`; controller loaders save snapshots
  online and return cached `fromCache` results on `network_error`; cache updates on star/rename/
  trash/restore/delete/empty; sign-out/to-login clear. Trash Restore now queues offline
  (`op:"restore"`, Room `restoreNode`, snapshot removal) and replays through the existing FIFO;
  Delete forever / Empty trash stay online-only. Discovery/Trash/Shared screens show saved items
  with an offline pill, and an explicit "No saved … yet" state when never cached; cached Trash
  restore notice says queued. Android JVM 37 green; release **v1.12.0** 180/162
  (`drivex-native-v1.12.0.apk`, 9,915,490 B, SHA-256
  `b7615da97c430733b9bfef57bb1b91b9c6e0d3feb7504443260787803cb4bfea`, vc 11200, same cert,
  anonymous re-download verified). Server/API/web unchanged. Manual phone QA still needed
  (airplane mode: open each view online once, go offline, verify saved rows; restore offline).

## M9 — UI flow & feel polish (shipped 2026-12-26)

**Research inputs (web, 2026-12-26):** Google Drive's late-2025 refresh reporting (clearer
toolbar, redesigned file menu, modernised file-viewer navigation), NN/g breadcrumb wayfinding
and user-control guidance, Material 3 touch-target guidance (48 dp targets, comfortable
toolbar height), and the vendored Vercel Web Interface Guidelines (skip link, focus states,
touch targets, `text-wrap: balance`, tabular nums, reduced motion). Vision analysis was
unavailable in this session (OpenRouter ZDR 404), so the visual review used captured
screenshots for the record plus computed-layout/DOM measurements and contrast math.

- **M9.1 Web flow & visual polish.** (1) Real typography: self-hosted
  `apps/web/public/fonts/InterVariable.woff2` + OFL license, `@font-face` with weight range
  100–900 / `font-display: swap`, root `<link rel="preload" as="font">`, `font-optical-sizing`;
  **pitfall:** `@import './files.css'` must stay before `@font-face` or browsers/Vite drop
  the entire browser stylesheet. (2) Tokens/app CSS: slightly cooler light canvas
  (`#f4f5f9`), calmer borders, 264px sidebar / 60px topbar, 36px controls with subtle primary
  elevation, skip-to-files link, `#dx-main` target, `aria-current` on sidebar links,
  interactive hover/focus on the search pill, balanced titles. (3) Hierarchy: page heading,
  count and actions come first, then the segmented My Drive filter strip, then content —
  applied uniformly in FolderBrowser, NodeCollection, SharedWithMeView and TrashView.
  Removed the sidebar **New** duplicate; folder pages now have a single page-level **New**
  menu (New folder, Upload files, Upload folder, Import Google Takeout, New document /
  spreadsheet / presentation) with a quiet sort/view/refresh group; dialogs still accessible.
  SharedDrivesPanel heading demoted to `h2` + `.dx-section-title` (one h1 per page). (4) Mobile:
  header stacks title→actions, 40px header/toolbar controls, 40px filter tabs inside a
  scrollable pill strip with edge fade, 40px card overflow buttons, wrapping Trash rows with
  actions below, API docs table scroll-contained, 38px human-readable search chips. (5)
  States/copy: list-view loading skeleton rows match list view; shorter empty-folder copy;
  Ask example-question chips; Search chips now say Images/Documents/Spreadsheets/Starred/
  Owned by me/Trash while still applying the operators. (6) `/sw.js` cache bumped
  `drivex-shell-v3`, pre-caches the font, caches `/fonts/`. Served app CSS now ~64 KB (was
  silently 15 KB while the import was shadowed). Live browser QA at 1440×1000 and 390×844:
  font loaded, header→filters→grid order verified, 7-item New menu opens and New folder
  dialog opens, no page horizontal overflow, card overflow/topbar controls 40px, Trash row
  wraps, contrast ratios ≥4.9:1 for subtle text in light/dark, all special views have one h1;
  screenshots in scratch `drivex-m9/m9-web-{1440,mobile}.png`. QA account `m9ui@example.com`
  and rows removed afterwards.
- **M9.2 Android polish (v1.13.0).** DriveScreen drops the persistent StorageMeter (drawer
  storage summary + Settings keep it), combines offline/pending pills
  (`N changes waiting to sync`), uses icon sort arrows with content descriptions, labels
  grid/list toggle for TalkBack, shorter empty-folder copy; Drawer adds a custom
  `SparkleGlyph` for Ask DriveX and separates drives from tools; AskScreen adds tappable
  example questions and clears stale answers on new ask. Android JVM 37 green; release
  **v1.13.0** (versionCode 11300), release 185/asset 166, APK 9,915,490 B, SHA-256
  `f3cef637e19fc8de053eac9fef7215e56d5e00ec24a5a033a3870da43f5c26f7`, same cert, anonymous
  re-download verified. Manual phone QA still required for visual/gesture checks.
- **M9 remaining ideas (not blocking):** virtualise very large web file lists; gesture
  selection / bottom action mode on Android; richer thumbnail/icon contrast testing with a
  real screenshot review session; server-driven avatar colours; onboarding empty states for
  brand-new accounts.

- **M9 visual pass 2 (2026-12-26, vision verification enabled).** Captured 20+ live
  screenshots (grid/list, menus, shared, trash, ask, search, mobile, drawer, preview) and
  used `vision_analyze` plus DOM/layout probes. Changes: (1) **navigation IA** — sidebar now
  carries My Drive, all drives, Recent, Starred, Shared with me, Trash, then tools
  (Ask/Developers/Admin); removed `DriveFilterBar.tsx` and all four in-page filter strips,
  fixing double-nav and mobile clipping; Android drawer mirrors the same items and
  `DriveFilterRow.kt` is deleted. (2) **Grid/list polish** — card names 2-line clamp/610
  weight; compact metadata (`Dec 26` folders, `Dec 26 · 74 B` files; full modified date in
  tooltip); list Size header/data right-aligned (DOM rect x=1125–1217 both), stronger header
  contrast, visible checkbox surface, row overflow menus dim until hover. (3) **Search** —
  topbar search pill hidden on `/search`; chips toggle operators with `aria-pressed`; removed
  “Back to My Drive”; global-view breadcrumbs top-level. (4) **Ask DriveX** — composer card,
  suggestions above Ask, spinner, answer header + model badge, lighter snippets, inline model
  note; live browser ask “What did we decide about the budget?” returned grounded Q2/Q3
  citations. Android AskScreen suggestions moved above button. (5) **Shared drives** — create
  form and empty explanation merged into one `.dx-shared-create` card (18–20px padding,
  42px icon); spacing tightened. (6) **Preview** — opaque `--dx-surface` modal, framed image
  with border/shadow/canvas padding; verified computed bg `rgb(255,255,255)` (earlier “ghost”
  was a mis-captured list view). Tests: **192 TS** + Android JVM **37**. Android release
  **v1.14.0** (release 187/asset 168): `drivex-native-v1.14.0.apk`, 9,915,494 B, SHA-256
  `69e7efc54cf0a1d8ad255430a0c0d06db833831fc43f09c5b3cd5064fe7d8819`, vc 11400, same cert,
  anonymous re-download verified. QA accounts `m9bui`, `jordan.m9b` and their rows removed.
  Remaining nits: preview tiny images could upscale more; folder item counts; list virtualization.

- **Android Local files tab (2026-12-27, v1.15.0).** Drawer → **Local files**
  (`Screen.Local`, `LocalFilesScreen.kt`) browses device storage with the My Drive look:
  storage roots (internal storage + SD cards), breadcrumbs, grid/list toggle, name/modified/size
  sort, refresh, folder-first ordering, file badges/image thumbnails, and per-item actions
  (upload to My Drive, open with, share, copy path). `LocalPreviewScreen.kt` previews local
  images, text/code, audio and video, with Upload/Open with/Share. `domain/LocalBrowse.kt`
  holds pure listing/sort/breadcrumb/MIME helpers; `ui/LocalAccess.kt` handles permission
  probing, storage roots and StatFs; `FileIntake.intakeFile` copies local files into the
  existing resumable upload queue (`DriveXController.uploadLocalFile` → My Drive root).
  Android 11+ uses `MANAGE_EXTERNAL_STORAGE` (All files access opened from app settings;
  rechecked on ON_RESUME); Android 10- requests `READ_EXTERNAL_STORAGE` with
  `requestLegacyExternalStorage`. FileProvider adds `<root-path>` so Share/Open with can
  expose device files. No server/API/DB changes. Tests: Android JVM **43** (+6
  `LocalBrowseTest`). Release **v1.15.0** release 205/asset 184 (`drivex-native-v1.15.0.apk`,
  9,981,162 B, SHA-256 `f7b2dd3085bc8c4795f03dd5a001af2f94e407be6cc39d8a053aba2a3d876e27`,
  vc 11500, same cert, anonymous re-download verified). Device QA still needed for the
  All-files-access prompt, directory listing, previews and share/open intents.

---

## 1. What "Google Drive parity" actually decomposes into

Google Drive is a stack of layers. We hit them in this order (each is a milestone in §8):

| Layer | Drive capability | DriveX equivalent |
|---|---|---|
| L1 File manager | My Drive, folders, upload/download, preview, rename, move, trash/restore, multi-select, grid/list, details | **M1** managed store + tree + streaming I/O (API + web) |
| L2 On the phone | the same core in a native Android app | **M2** Kotlin/Compose v1 client |
| L3 Discovery | Starred, Recent, Trash, search (name → content), sort/filter, type icons | **M3** views + FTS5 + versions/activity (web + Android) |
| L4 Sharing | users/groups, viewer/commenter/editor/owner, link sharing + expiry/password/download toggle, Shared with me | **M4 done** grants + inheritance + share links + public page + admin (web + Android) |
| L5 Collaboration | comments + replies + resolve, version history, activity, real-time doc editing | **M5** comments/versions + OnlyOffice + push (web + Android) |
| L6 Access from elsewhere | WebDAV/sync client, API tokens, PWA | **M6** WebDAV gateway, app passwords, PWA |
| L7 Server-wide storage | files across the machine(s), shared drives | **M7** mounted volumes, remote agent, shared drives |
| L8 Long tail | AI search, approvals, Google import, 2FA, encryption, offline sync | **M8** opt-in |

**Explicit non-goals for v1** (say so and stop re-litigating):
- Writing our own Docs/Sheets/Slides engine. Parity there = **embed OnlyOffice DocumentServer**
  (already running on Tower) through a save callback that creates DriveX versions. The data model
  (mime + versions + callbacks) is built from day 1 so this drops in at M5.
- Google-specific SaaS glue (Gmail attachments, Meet, Workspace admin, Google Photos).
- True desktop sync client. Substitute = WebDAV gateway (Finder/Explorer/rclone) at M6;
  a native sync client is a "maybe never" (rclone bisync covers it).
- Capacitor/WebView wrap for the phone app — the Android client is native Compose (D5).

---

## 2. Architecture at a glance

```
      Native Android app (Kotlin/Compose)          Browser (TanStack Start UI)
         Bearer /api/v1/*  (primary)               cookie /api/v1/* + SSR pages
                    │                                        │
                    └──────────► https://drive.xeroneon.dev ◄┘    (one origin)
                                       ▼
                              Reverse proxy (Caddy)
                 /api/*  /dav/*  ──────────────►  apps/api  (Fastify 5, :3201)
                 everything else ──────────────►  apps/web  (TanStack Start SSR, :3200)
                                                        │ server-fns / SSR fetch over loopback
                                                        ▼
┌──────────────────────────────── apps/api ────────────────────────────────┐
│  auth & sessions   │  ACL engine (grants + ancestor walk)                 │
│  nodes / drives    │  uploads (stream → tmp → sha256 → blob)               │
│  shares / links    │  content streaming (Range, ETag, safe inline policy) │
│  search (FTS5)     │  job loop (thumbnails, gc, trash purge, scans)       │
│  webdav gateway    │  onlyoffice callback + signed editor config          │
└───────────────┬───────────────────────────────┬──────────────────────────┘
                │                               │
     DRIVEX_DATA_DIR (on the storage host)     StorageDriver adapters
     ├─ drivex.db      SQLite WAL + FTS5       ├─ managed  (blob store, default)
     ├─ blobs/aa/bb/<sha256>  immutable        ├─ local    (bind-mounted dirs, RO)
     ├─ tmp/           upload staging          └─ agent    (M7: remote host dirs)
     └─ thumbs/        generated previews
```

**Why two apps (same split as CalendarX, different reason):** file streaming (Range requests,
chunked uploads, WebDAV) is plain streaming HTTP — Fastify does it well and it should not sit
behind the SSR framework. The web tier does UI + SSR and only needs JSON from the API.

**One origin, one versioned API, two first-class clients.** The API and web sit behind one
reverse proxy: the web app uses the first-party `dx_session` cookie and fetches `/api/v1/...`
directly (no cookie relay like CalendarX needed); the **native Android app** calls the same
`/api/v1/...` routes with a Bearer device session (§5.1, §7.1). In dev, Vite proxies `/api` →
`:3201`.

**Runtime shape:** `drivex-api` (one Node process: routes + in-process job ticker on a `jobs`
table), `drivex-web` (srvx prod server), Caddy. One `docker compose up` = the whole app.
Job loop can be split into a separate worker process later without changing the model.

---

## 3. Storage logic — the one big design decision

Two ways bytes can be "in DriveX". We support both as **volumes**, but only one is the product's
spine:

### 3.1 Managed volume (recommended spine) — DriveX owns the bytes
- Google Drive semantics: files live in an opaque, content-addressed blob store owned by DriveX;
  the *tree* (names, folders, ownership, shares, trash, versions) lives in SQLite.
- `blobs/ab/cd/<sha256>` — immutable, deduplicated by content hash, written tmp→fsync→rename.
- Every node has an id; renames/moves are metadata-only and atomic. Trash is a flag, not a move.
  Versions are extra references to old blobs. Copy is a new node pointing at the same blob (free).
- The DB is the source of truth; blobs are pure content. Mark-and-sweep GC deletes blobs no node
  or version references (with a grace window for in-flight uploads).
- Trade-off: files are not directly visible in a file manager. Accepted — it is what buys Drive
  parity. A CLI export/restore tool is trivial (tree walk).

### 3.2 Mounted volume (the "files across my server" bridge) — filesystem is truth
- A volume is a directory on the server (e.g. `/mnt/user/media`) exposed as a read-only DriveX
  "drive" (e.g. "Media"). A scanner + watcher mirrors the directory into the nodes table
  keyed by `(volume_id, rel_path)`; the index is a cache, rebuildable at any time.
- Read-only in v1: browse, preview, download, search, and you can share a mounted folder with
  other accounts (grants attach to the indexed node). No uploads/writes/versions on mounts.
- Why read-only: the FS has no versioning, unique-name constraints, external renames break
  path-keyed metadata, and symlink/escape handling is a security surface. Writes to mounts, if
  ever, come much later.
- The Unraid shares (`/mnt/user/media`, `backups`, `immich`, ...) are exactly this use case. So
  are arbitrary folders on the VM/LXC via a local bind mount or the M7 agent.

### 3.3 Volumes & the driver interface
```
volumes(id, name, driver 'managed'|'local'|'agent', driver_config JSON,
        read_only, status 'online'|'scanning'|'offline', last_scan_at)
```
Drivers implement a small interface (only the parts a volume needs):
```
stat(relPath) / readdir(relPath)
openRead(relPath, {start,end})        // Range
createDir / writeStream / move / delete   // writable drivers only
statfs()                              // capacity + free for the admin storage meter
```
- `managed`: implemented directly by the blob store; `rel_path` unused (nodes carry `blob_id`).
- `local`: Node `fs` under a configured root; every path is normalized and containment-checked
  (`realpath` inside root) — no `..`, no absolute, no symlink escape.
- `agent` (M7): `apps/agent` on another host exposes the same ops over an authenticated HTTP
  RPC; the server treats it as a driver. That's how DriveX reaches a directory on a host where
  it cannot bind-mount (e.g. hub on the LXC, files on the VM/Tower).

### 3.4 Where the bytes physically go (decided: Tower)
**Locked (D1):** DriveX runs **on Tower** via Docker compose (same box as the data, no NFS hop;
Tower has no NFS exports anyway). `DRIVEX_DATA_DIR` binds to the array so the managed store is
parity-protected — target a new Unraid share at `/mnt/user/drivex` (the appdata share is
cache-only).

**Capacity is a known gap:** the array was ~95% full (~70 GB free); cache ~335 GB free. The user
is freeing/adding storage. Until that's done, M0/M1 development runs against a local/dev data dir
and the deployed instance starts with metadata only; real uploads wait for space. The admin/storage
meter reads `statfs` on each volume and warns below 10% free. Mounts (D2) cost zero copy.

**Hybrid confirmed (D2):** managed blob store is the spine; read-only mounted volumes land at M7
(or earlier if asked).

---

## 4. Domain model (SQLite)

One database file (`drivex.db`, WAL, `PRAGMA foreign_keys=ON`). IDs are opaque strings
(`usr_`, `drv_`, `nd_`, `grt_` … prefixes + UUIDv7). Timestamps are unix ms integers.

### 4.1 Identity & sessions (web cookie + Android bearer)
```sql
users(id PK, email UNIQUE, display_name, password_hash, role 'admin'|'user',
      quota_bytes, status 'active'|'disabled', created_at)
sessions(id PK, token_hash UNIQUE, user_id, kind 'browser'|'device',
         device_name NULL, created_at, last_used_at, expires_at, revoked_at NULL)
api_tokens(id PK, user_id, name, token_hash UNIQUE, scopes, last_used_at, revoked_at)  -- M6 WebDAV/scripts
```
First registered user becomes admin; `DRIVEX_ALLOW_SIGNUP=false` closes registration
(admin can still create users). scrypt password hashing. **One session table, two transports:**
the web gets an HttpOnly `dx_session` cookie (SameSite=Lax, Secure on https, 30-day sliding
expiry); the native app gets the raw token once in the login response body and sends
`Authorization: Bearer <token>` on every call. Only the SHA-256 of the token is stored. Tokens
are per-device (`kind='device'`, `device_name` from the client) and revocable in Settings →
Signed-in devices. `api_tokens` (app passwords for WebDAV / scripts) are separate and never
valid for interactive API sessions unless explicitly scoped so.

### 4.2 Storage & the node tree
```sql
volumes(id PK, name, driver, driver_config_json, read_only, status, last_scan_at)

drives(id PK, kind 'personal'|'shared'|'mount', name,
       owner_id NULL, volume_id, root_path DEFAULT '', created_at)
drive_members(drive_id, user_id, role 'organizer'|'editor'|'commenter'|'viewer', added_at)

nodes(
  id PK, drive_id, parent_id NULL,            -- NULL = drive root
  kind 'folder'|'file', name,
  volume_id,                                   -- where bytes live (managed vol or mount vol)
  blob_id NULL,                                -- managed files: sha256 content hash
  rel_path NULL,                               -- mount-backed nodes: path relative to volume root
  mime, size_bytes,
  version INTEGER DEFAULT 1,                   -- content version counter (managed files)
  owner_id, created_by, modified_by,
  created_at, modified_at,
  trashed_at NULL, trashed_by NULL, in_trash INTEGER DEFAULT 0,
  present INTEGER DEFAULT 1                    -- mount scan: 0 = row missing on disk (hidden)
)
-- indexes: (parent_id, in_trash, name), (drive_id, in_trash, trashed_at),
--          (blob_id), unique(volume_id, rel_path) WHERE rel_path IS NOT NULL
```
Rules:
- Every drive has one root node (`parent_id IS NULL`, `kind='folder'`). A personal drive is
  created with each user (root name "My Drive").
- **Duplicate names are allowed** in managed drives (real Drive behaviour; identity is the id).
  Clients may ask for `replace` / `keep-both` on upload. Mounted volumes auto-unique by the FS.
- **Trash:** trashing sets `trashed_at`/`trashed_by` on the top node only and recomputes
  `in_trash` for its subtree (recursive CTE). Trash view lists `trashed_at IS NOT NULL`.
  Normal listing never shows `in_trash = 1`. Restore clears `trashed_at` and recomputes.
- Moving is only allowed **within a drive** (like Drive: cross-drive is copy + delete). Target
  parent must not be the node itself or a descendant (cycle check) and the actor needs editor
  on both the node (via its current parent chain) and the target parent.
- Folders carry `size_bytes NULL`; UI computes folder size lazily/optional.

### 4.3 Content & versions (managed only)
```sql
blobs(sha256 PK, size_bytes, created_at)                    -- file at blobs/aa/bb/<sha256>

node_versions(id PK, node_id, version, blob_id, size_bytes, mime,
              created_by, created_at, note NULL, UNIQUE(node_id, version))
```
- Version 1 is created with the node; `nodes.blob_id` always equals the newest version's blob.
- Old versions kept up to `DRIVEX_VERSIONS_KEEP` (default 30) or all until quota/disk pressure;
  restore = copy that blob ref as the new newest version.
- **GC (job):** delete blob files not referenced by any `nodes.blob_id` or
  `node_versions.blob_id` and older than a 24 h grace window. Mark-and-sweep, no refcount columns
  to drift. `drivex doctor` re-verifies hashes / rebuilds indexes.

### 4.4 Grants (sharing & permissions)
```sql
grants(id PK, node_id,
       grantee_type 'user'|'group'|'link', grantee_id NULL,   -- user/group id; NULL for link
       role 'viewer'|'commenter'|'editor',
       link_token UNIQUE NULL, link_password_hash NULL, link_allow_download INTEGER DEFAULT 1,
       expires_at NULL, created_by, created_at)
groups(id PK, name), group_members(group_id, user_id)
```
- Grants attach to a node and **inherit down its subtree** (Google Drive semantics: sharing a
  folder shares everything inside; moving a node into a shared folder inherits its grants).
- Link grants are rows on the shared node (`grantee_type='link'`, role + token + optional
  password/expiry/download flag). The link exposes that node's subtree read-only-ish by role.
- No deny rules. Effective role = strongest of all matching grants up the ancestor chain +
  drive-level role.

### 4.5 Per-user views, collaboration, plumbing
```sql
stars(user_id, node_id, created_at, PK(user_id, node_id))
recent(user_id, node_id, accessed_at, PK(user_id, node_id))        -- "Recent" = last accessed
uploads(id PK, user_id, drive_id, parent_id, name, size_bytes, mime,
        chunk_size, received_bytes, temp_path, status, node_id NULL, created_at, expires_at)
comment_threads(id PK, node_id, created_by, body, resolved_at NULL, resolved_by NULL, created_at)
comments(id PK, thread_id, author_id, body, created_at)
activity(id INTEGER PK AUTOINCREMENT, node_id, actor_id, action, detail_json, created_at)
jobs(id INTEGER PK AUTOINCREMENT, kind, payload_json, status 'queued'|'running'|'done'|'failed',
     attempts, run_after, started_at, finished_at, error)
settings(key PK, value)
node_fts USING fts5(node_id UNINDEXED, name, text)   -- kept in sync by triggers + app
```

---

## 5. Core logic flows

### 5.1 Auth transports & authorization — `effectiveRole(user, node)`
**Transports (same handlers, both clients):** the web browser calls `/api/v1/*` with the session
cookie (SSR server-fns forward the cookie over loopback; mutating cookie requests also check
`Origin` against `DRIVEX_PUBLIC_URL`). Native Android calls the same routes with
`Authorization: Bearer <device session token>` — no cookie, no CSRF surface. The auth hook
resolves either into `request.user` + `request.sessionId`; every route below is transport-
agnostic. `POST /api/v1/auth/login` sets the cookie for `kind='browser'` and returns
`{token, user}` in the body for `kind='device'`.

Pure ranking in `packages/core` (`owner > organizer > editor > commenter > viewer`), data lookup
in the API:

```
role = null
if drive.kind == 'personal' and drive.owner_id == user:            return 'owner'
if drive_member(drive, user) exists:                               role = max(role, member.role)
for n in [node, parent(node), parent(parent(node)), ... drive root]:
    for grant in grants(node_id = n):
        if grant.expires_at && expired: continue
        if grant.grantee_type == 'user'  and grant.grantee_id == user:      role = max(role, grant.role)
        if grant.grantee_type == 'group' and user ∈ grant.group members:    role = max(role, grant.role)
        # 'link' grants only apply when the request carries the link token (public routes)
return role  # null = no access (404, never 403, to avoid existence leaks)
```
Action map: `read` → viewer+; `comment` → commenter+; `write` (name/move/content/trash) → editor+;
`share` → drive owner/organizer, or editor on the node; `delete forever` → owner/organizer (or
editor on a trashed node they can access); `manage members` → organizer/admin. Admins are **not**
implicitly omniscient inside users' drives (admin panel can manage users/volumes, not read files).

Every route resolves `node` from the URL and calls `requireRole(user, node, action)` — never
trusts a `parent_id` from the client for the child's permission.

### 5.2 Upload pipeline (resumable, streaming)
1. `POST /api/uploads {driveId, parentId, name, size, mime}` → editor check on parent, name
   validation, quota pre-check (`used + size <= quota_bytes`, `size <= DRIVEX_MAX_UPLOAD_BYTES`),
   insert `uploads` row → `{uploadId, chunkSize}`.
2. Data transfer: single streaming `PUT /api/uploads/:id` for small files; for big files
   `PATCH /api/uploads/:id` with `Content-Range: bytes s-e/total` appends to
   `tmp/<uploadId>.part` (server tracks `received_bytes`; `GET /api/uploads/:id` reports offset
   for resume). Streams straight to disk — never buffered in memory.
3. `POST /api/uploads/:id/complete`:
   ```
   assert received == size
   sha = sha256(tmp file)                                 # one streaming pass
   blob = blobs/<sha[0:2]>/<sha[2:4]>/<sha>
   if !exists(blob): fsync(tmp); rename(tmp, blob); chmod(0444)   # atomic on same fs
   else: unlink(tmp)                                      # dedupe: content already stored
   tx: upsert blobs; insert node(kind=file, blob_id=sha, version=1);
       insert node_versions(1); insert activity('uploaded');
       fts upsert; enqueue job('thumbnail')
   ```
4. Cancel/expire: abandoned uploads cleaned by job after `DRIVEX_UPLOAD_TTL` (24 h).
5. Uploading a **new version** of an existing file uses the same upload session with
   `replaceNodeId` → completes into `addVersion` (§5.6) instead of a new node.

### 5.3 Content serving & preview
- `GET /api/nodes/:id/content?disposition=inline|attachment` → ACL `read` →
  managed: `sendFile`-style stream from blob; mounts: driver `openRead`.
  Supports `Range`, `ETag` (= blob sha or `node.version`+mtime for mounts), `HEAD`.
- **Active content safety:** HTML/SVG/XML/JS and unknown types are *never* served inline with
  main-origin privileges. Inline responses carry
  `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:`,
  `X-Content-Type-Options: nosniff`, and `Content-Disposition` filename in the right
  disposition. Text previews are fetched and rendered as escaped text, not via iframe. Share
  links get the same policy (plus password gate). Treat `Content-Type` as advisory only.
- Thumbnails: job `thumbnail` → `thumbs/<sha>/<size>.webp` (sharp for images; PDF first page via
  pdfium/poppler; video frame via ffmpeg in the container). `GET /api/nodes/:id/thumbnail` returns
  404 when none → UI falls back to a type icon.
- Preview kinds in v1: image, PDF, video/audio (native `<video>`/`<audio>` with Range), text/code
  (escaped, syntax optional), markdown (rendered safe), fallback "download to view".

### 5.4 Views, listing, search
- `GET /api/nodes?parent=<id>&sort=name|modified|size|type&order=asc|desc&cursor=`
  → folders first, natural name sort (registered SQLite collation), cursor pagination.
  Each row includes `kind, name, mime, size, modified_at, owner, version, has_thumbnail`,
  `starred(me)`, `in_trash`. Listing a folder requires `read` on it.
- **Breadcrumb**: recursive CTE up the parent chain; stops at the highest ancestor the user can
  read (a folder shared to you shows as its own root — exactly like Drive's "Shared with me").
- **Search (M3):** `GET /api/search?q=...` → FTS5 over names (and extracted text later), filter
  by access, cap + cursor. Drive-style operators parsed in a pure helper: `type:image`,
  `owner:me`, `is:starred`, `is:trashed`, `modified:>2026-01-01`. Fast path: scope=my-drive (all
  owned). Global search filters candidates through `effectiveRole`.
  Content text extraction (text files, PDF, office docs from OnlyOffice) is a job enqueued on
  upload in a later slice; OCR is optional/horizon.
- **Starred** = `stars` rows; **Recent** = `recent` rows updated (throttled) whenever the user
  opens/previews a file; **Trash** = `trashed_at NOT NULL` for drives the user owns/can edit.
  Trash retention job purges after `DRIVEX_TRASH_RETENTION_DAYS` (default 30), hard-deleting rows
  and cascading; GC reclaims blobs.

### 5.5 Trash, restore, permanent delete — exact semantics
- Trash: editor+ on the node. Sets `trashed_at`, `trashed_by` on the node; recursive CTE sets
  `in_trash=1` on the whole subtree (children keep their own `trashed_at` untouched).
- Restore: editor+ on the trashed node and editor+ on the original parent (if the original parent
  is gone → restore into drive root). Clears the flag on the root and recomputes `in_trash` for
  the subtree (any inner node that was independently trashed stays trashed).
- Delete forever / empty trash: drive owner or admin; hard-delete rows (subtree), enqueue GC.
  A node shared by link disappears for link visitors immediately (grants cascade-deleted).
- Node currently opened in OnlyOffice when trashed: callback for a missing node is a no-op 404.

### 5.6 Versions & the conflict rule
- **Content is never silently overwritten.** Any new bytes for an existing file create a new
  `node_versions` row and move `nodes.blob_id` forward. Clients may send
  `If-Match: <node.version>`; mismatch → `409 conflict` with the current version (UI offers
  "save as copy"). Metadata edits (rename/move/star) are last-write-wins.
- `GET /api/nodes/:id/versions` (metadata + who/when), `.../versions/:v/content` (download),
  `POST /api/nodes/:id/versions` (upload new version → same pipeline as §5.2 step 5),
  `POST /api/nodes/:id/versions/:v/restore` (creates a new newest version from an old blob).
- Activity row per version change; node `modified_at`/`modified_by` updated.

### 5.7 Sharing
- Share dialog on any node (folder or file): add **people** (users by email → role) or
  **groups**, or create a **link** (role + optional password + expiry + allow-download toggle).
  All are rows in `grants` on that node.
- Link URLs: `https://drive.xeroneon.dev/s/<token>` → web page renders the shared node
  (list/preview/download) from public API `GET /api/links/:token[/nodes/:id/content]`; 404 after
  revoke/expiry; password → unlock endpoint sets a short-lived link cookie; brute-force throttle
  on unlock. `allow_download=0` hides download buttons and forces attachment-disposition off
  (not DRM — inline bytes are still bytes; say so in UI copy).
- "Shared with me" = nodes with a direct user/group grant to me that are not in a drive I own,
  grouped by sharing owner; opening one shows its subtree read-only/role-based.
- Drive membership roles cover shared/mount drives; a personal drive has no members — only
  grants. `shared` badge on any node where an ancestor or self carries a grant.

### 5.8 Collaborative editors (OnlyOffice, M5)
- OnlyOffice DocumentServer is already on Tower. On "open in editor": API builds a signed
  (JWT) OnlyOffice config pointing at a short-lived internal file URL
  (`/api/onlyoffice/files/:nodeId?token=...`) + callback URL; the web UI renders the editor
  iframe. On `status 2/6` callback the API downloads the edited file (with JWT), runs the
  normal finalize path as a new version. "New" menu gains Document / Spreadsheet / Presentation
  (copy an empty template into a new managed file).
- Gives Google Docs/Sheets/Slides-like editing + real-time multi-cursor collaboration inside
  DriveX with zero editor code. Mime stays standard (`docx/xlsx/pptx`), so files remain portable.
- OnlyOffice reachability (browser → DS public URL, API → DS internal URL) is the one ops item;
  config via env (`DRIVEX_ONLYOFFICE_URL`, `DRIVEX_ONLYOFFICE_JWT_SECRET`, public URL).

### 5.9 Mounted-volume scan (M7, driver logic is simple from day 1)
```
scan(volume):
  walk root → entries (skip ignore list: .DS_Store, Thumbs.db, lost+found)
  diff by (volume_id, rel_path) against nodes:
    new on disk        → insert nodes (ensuring folder ancestors)
    mtime/size changed → update size/mime/modified_at (no versions on mounts)
    missing on disk    → present=0 (hidden; revives if the path returns); purge job deletes
                         rows older than retention, cascading grants/comments
  update volume.last_scan_at; enqueue(follow-up) if watcher fired mid-scan
```
Triggered by: admin "Rescan", boot, a debounced watcher (`fs.watch` recursive) per volume, and a
periodic sweep. Scanner is idempotent and safe to interrupt (SQLite tx per batch). Grants on
mount nodes survive rescans because node ids are stable once created.

### 5.10 WebDAV gateway + tokens (M6)
- `/dav/` on the same origin, HTTP Basic with **app passwords** (`api_tokens`; `dx_` prefix,
  hashed at rest, revocable). Space layout: `/dav/My Drive/...`, `/dav/<shared drive>/...`, with
  node-id lookup by path walk. Methods: OPTIONS, PROPFIND (depth 0/1), GET/HEAD (Range), PUT
  (→ new version), MKCOL, MOVE (rename/move), COPY, DELETE (→ trash), LOCK/UNLOCK accepted as
  no-ops (single-writer assumption). This is the "mount it in Finder/Explorer/rclone" substitute
  for a desktop sync client.
- REST API tokens for scripts (`/api/tokens`), documented with a generated OpenAPI-ish doc page.

---

## 6. Security model (rules, not afterthoughts)

- Deny-by-default ACL helper on every node route; unknown/unauthorized node → **404**.
- Path safety on all drivers: reject absolute/`..`/NUL; after `realpath` the target must stay
  under the volume root; symlinks are not followed out of a mount.
- Storage XSS: sandbox CSP + nosniff on all user content; HTML/SVG never inline-equivalent to app
  origin; share pages are a separate lightweight shell with the same policy.
- Auth: scrypt; hashed session tokens and app passwords; login + link-unlock throttling; cookie
  `HttpOnly`/`SameSite=Lax`/`Secure`; mutating requests check `Origin` (plus SameSite).
- Uploads: size caps, per-user concurrent upload limit, temp-dir cleanup, declared mime
  re-derived from extension + magic bytes (sniff header) — never trust the client.
- Secrets: OnlyOffice JWT, agent tokens in env/0600 files; never logged or returned by APIs.
- No admin-omniscience: admins manage users/volumes/settings; they cannot read other users'
  files. (Admin can disable a user and delete their data explicitly.)
- Everything in a Docker container runs unprivileged; `/data` is the only writable mount
  besides configured RO volumes.

---

## 7. Stack, repo layout, deployment

- **Monorepo:** pnpm + Turborepo (same as CalendarX/life-dash). TS 6, Node ≥ 24 (host 26).
- **apps/web** — TanStack Start (React 19 + Router + Query), srvx prod server, Vite 8,
  Vitest, `--dx-*` Linear-style tokens from `packages/ui`; adopt `@ui-sdk/react` parts where
  they earn their keep (assess per component — dialogs/menus focus mgmt, not calendar parts).
  Orb/CalendarX aesthetic: near-black + indigo-violet accent, hairline borders, floating
  translucent panels, spring motion, keyboard-first (Cmd/Ctrl-K palette, grid selection keys,
  context menus, drag-drop upload overlay, multi-select action bar, right-side details panel).
- **apps/api** — Fastify 5, better-sqlite3 (WAL), streaming I/O, in-process job ticker over the
  `jobs` table, `/api/v1` JSON with cookie/bearer auth. Vitest route tests via
  `fastify.inject()` against a temp DB/data dir.
- **apps/android** — native Android client (see §7.1).
- **apps/agent** (M7) — the same driver interface, served for one host.
- **packages/core** — pure logic, unit-tested: ACL ranking, action matrix, name/path validation,
  natural sort, mime/type classification + icons, search-operator parsing, trash/retention &
  quota math, safe-Range parsing.
- **packages/db** — schema bootstrap + migrations (additive, idempotent, per the
  sqlite-schema-migrations rules), repository functions.
- **packages/storage** — driver interface, managed blob store, local fs driver, agent client.
- **packages/contract** — shared API types + zod schemas.
- **packages/ui** — tokens, shell (Sidebar, Topbar, Dialog, Menu, Toast), icons.
- **Deploy shape (locked: Tower):** `docker compose` (api + web + caddy) on **Tower**,
  `DRIVEX_DATA_DIR` on the array (target `/mnt/user/drivex` share; RO bind mounts for any local
  volumes), tunnel host `drive.xeroneon.dev → :3200` via the consolidated ingress.
  Env: `DRIVEX_DATA_DIR`, `DRIVEX_PUBLIC_URL`, `DRIVEX_ALLOW_SIGNUP`, `DRIVEX_MAX_UPLOAD_BYTES`,
  `DRIVEX_TRASH_RETENTION_DAYS`, `DRIVEX_VERSIONS_KEEP`, `DRIVEX_API_URL` (web),
  `DRIVEX_ONLYOFFICE_*`.
- **Repo/license (locked):** Forgejo `xeroneon/drivex` + public GitHub `xeroneon/drivex`,
  **AGPL-3.0**; APK releases go to Forgejo `xeroneon/drivex-releases`.

### 7.1 Native Android client (`apps/android`) — first-class (scoped at M0, shipped M2)
- **Stack:** Kotlin + Jetpack Compose, Material 3 themed with DriveX tokens (indigo-violet accent,
  near-black surfaces — not stock M3 purple), minSdk 26, compile/target 36, toolchain pinned to
  the Orb / CalendarX-native known-good set (Kotlin/Gradle/AGP/Compose BOM). OkHttp +
  kotlinx.serialization, Coil thumbnails, Room (offline index), WorkManager (uploads), token in
  EncryptedSharedPreferences/DataStore backed by Android Keystore. Builds serialized with
  `flock /tmp/orb-gradle.lock`, `ANDROID_HOME=~/android-sdk`.
- **First run:** server URL (prefilled `https://drive.xeroneon.dev`; `GET /api/v1/health`
  returns `{name:"drivex"}`) → email/password login → bearer token stored → My Drive. One
  instance per install (instance-agnostic, so self-hosters can point it at their own DriveX).
- **M2 surface:** My Drive grid/list with thumbnails, breadcrumbs, folder create, preview
  (images, text, video/audio in-app; PDF/Office via system handler or OnlyOffice web URL),
  upload from SAF picker + **share-target "Save to DriveX"** (receive files from any app),
  background resumable uploads with progress notification (WorkManager; foreground service for
  large files), download/save/share-out via FileProvider, rename/move/trash/restore, storage
  meter, Settings → signed-in devices (revoke).
- **Offline (basic at M2, grows later):** Room caches listings of visited folders; opened/
  downloaded files are pinned in app cache; writes need network until an offline queue exists.
- **Notifications (M5):** UnifiedPush through the self-hosted ntfy gateway (no Google/FCM — same
  stack as CalendarX) for shares, comments and upload events.
- **UI craft:** Orb/CalendarX Android bar — floating translucent pills, spring motion, custom
  Canvas glyphs or one strict icon set, custom dialogs/pickers, ≥48 dp targets, dark-first.
  App icon: 3 concepts, user picks (`android-app-icon-design`).
- **Distribution:** signed release APK on Forgejo `xeroneon/drivex-releases`
  (`android-v<semver>` tags, Obtainium-compatible); signing env in `~/.secrets/` like CalendarX;
  verify per `calendarx-app` release procedure (cert, sha256, anonymous download).
- **Contract discipline:** `packages/contract` is the source of truth; Kotlin DTOs are checked
  against exported JSON fixtures in both test suites so API/client drift fails CI.

**Suggested first vertical slice:** M0 + M1 core — login → My Drive → make folder → upload
(small + chunked) → list grid/list → preview → rename/move → trash/restore → download, with the
API already shaped for the native client (bearer sessions, chunked upload, thumbnails,
`/api/v1`). M2 then brings the same core to Android as a first-class client.

---

## 8. Milestone ladder (hillclimb)

Each milestone ships alone and is demoable. **From M2 on, a milestone isn't done until its
surface exists in both web and Android** (unless listed as web/admin-only). "Done" = acceptance
line verified live (API tests + browser + where relevant APK/device checks), not just built.

**M0 — Foundations.** Forgejo repo `xeroneon/drivex` (AGPL-3.0, dual-origin) + scaffold; DB
bootstrap/migrations; auth with **cookie + bearer sessions** (`/api/v1`); `packages/contract` +
OpenAPI; web app shell; Docker compose on **Tower** + Caddy route `drive.xeroneon.dev`; CI check
(`pnpm check`: lint+typecheck+test+build).
*Accept: fresh compose boots on Tower; sign up creates user + My Drive; cookie session (web) and
bearer session (curl `Authorization: Bearer`) both work; logout/revoke kills both; `/api/v1/health`
200; unauth API → 401.*

**M1 — Files core (API + web).** Managed drive tree, listing (grid/list, natural sort, cursor),
breadcrumbs, folder create, rename, move (dialog + drag), upload (button/drag-drop/paste, chunked
+ resumable, streaming to disk, progress tray), download, preview (image/PDF/text/video/audio with
Range, safe inline policy), thumbnails, trash → restore, multi-select + bulk actions, context
menus, keyboard shortcuts, details panel, quota meter.
*Accept: upload a 1 GB file and resume an interrupted upload; preview all kinds with Range; move
a folder (cycle refused); trash→restore; quota reflects usage; keyboard-only workflow.*

**M2 — Native Android v1 (primary client).** Kotlin/Compose app per §7.1: first-run server probe
+ login (bearer), My Drive grid/list with thumbnails, breadcrumbs, folder create, preview
(images/video/audio/text in-app; PDF/Office open path), upload from SAF + share-target "Save to
DriveX", background resumable uploads, download/save/share-out, rename/move/trash/restore,
storage meter, signed-in devices settings; Room cache for visited folders + pinned files.
Signed APK to `xeroneon/drivex-releases` (Obtainium).
*Accept: install APK, log in to the live Tower instance, browse/upload/preview/download a file
end-to-end; kill + resume a large upload; share a file into DriveX from another app; APK sha256 +
version verified; JVM unit tests green.*

**M3 — Discovery & views (API + web + Android).** Trash view with countdown + delete-forever (and
purge job), Starred, Recent, FTS search with operators/filters, copy ("make a copy"), version
history (new version, restore, download), activity panel, storage overview.
*Accept: search only returns permitted nodes; version restore creates v(n+1); copy shares the
blob; all four views exist on Android too.*

**M4 — Sharing & permissions (API + web + Android).** Share dialog (people, groups-lite, link w/
expiry+password+download toggle), inheritance, revoke, Shared-with-me, shared badges, admin users
+ quotas, public `/s/:token` page (web route; Android opens it in the browser).
*Accept: automated ACL matrix over every endpoint (owner/editor/commenter/viewer/link/stranger)
green; revoking a link 404s immediately; moving into a shared folder inherits access; Android
"Shared with me" respects the same roles.*

**M5 — Collaboration (API + web + Android).** Comments (threads/replies/resolve), OnlyOffice
open/save-as-version for docx/xlsx/pptx, new doc/sheet/slide templates, activity feed,
UnifiedPush notifications on Android (ntfy) + in-app centre.
*Accept: edit a .docx in OnlyOffice → callback creates v2 and node size/hash update; comment
thread resolves and persists; viewer reads comments but can't post; Android gets a push for a
new share/comment.*

**M6 — Web access anywhere.** WebDAV gateway + app passwords, API tokens + API docs page, PWA
(installable, offline shell).
*Accept: mount `/dav` in rclone/Finder; PUT creates a node/version; PWA installs.*

**M7 — Server-wide storage.** Local mounted volumes (admin adds root, scan/watcher, RO browse/
search/preview + grants on mount nodes), `drivex-agent` for other hosts, shared drives (members
+ roles, drive-level trash).
*Accept: mount `/mnt/user/media` read-only, browse/search it; grants on a mounted folder work for
another account; agent serves a directory from a second host.*

**M8 — Long tail (pick per appetite).** Admin audit log + retention/quota/limits settings, 2FA +
session/device list, share-link throttling hardening, content-text search extraction (PDF/
office/text), optional AI "ask your drive" on own inference, Google Takeout import, offline
write queue, camera auto-upload, drag-drop folder upload.

---

## 9. Validation strategy

- **Pure logic** (`packages/core`): vitest unit tests — ACL ranking + action matrix, name/
  path safety, natural sort, mime/type mapping, search operators, quota/retention math.
- **API**: vitest + `fastify.inject()` against a temp `DRIVEX_DATA_DIR` (real SQLite + blob
  files): upload→preview round trips, Range, bearer + cookie auth equivalently, permission matrix
  (the M4 acceptance), trash/restore/purge, GC refs, share-link expiry/password, scan idempotency.
- **Contract:** `packages/contract` exports JSON fixtures; a TS test and a Kotlin unit test both
  parse them so API↔DTO drift fails before either client ships.
- **Web**: SSR smoke (build + srvx boot + 200), typecheck/build in `pnpm check`; interactive
  flows (drag-drop upload, keyboard shortcuts, context menus, multi-select) verified in a real
  browser over CDP/preview, not jsdom (same rule as CalendarX).
- **Android** (`apps/android`): `./gradlew testDebugUnitTest` for pure Kotlin/ViewModel logic
  (contract fixtures, upload queue state machine, path formatting, MIME/icon mapping, token store
  round-trip); `assembleDebug` + signed `assembleRelease`, then `aapt2 dump badging` /
  `apksigner verify` for version/cert; touch, upload-resume and share-sheet flows on emulator
  where the host allows it — some device flows remain manual QA (listed honestly). One Gradle
  build at a time, `flock /tmp/orb-gradle.lock`, `ANDROID_HOME=~/android-sdk`.
- **Deploy verification**: per `webapp-deploy-verification` — served bundle matches disk, API
  proxied, cookie flow, real upload/download on the live origin; APK release verified per
  `calendarx-app` release procedure (anonymous download, sha256, cert).

---

## 10. Risks / limits (honest list)

- **Disk:** managed storage needs real capacity (D1 — the user is freeing/adding storage). Tower
  array is ~95% full (70 GB free). The app surfaces volume free space and warns below 10%; trash
  retention/versions default to modest values.
- **Single SQLite writer:** fine for one API process and a personal/family scale (100k–1M nodes).
  If multi-process/multi-host ever happens, move to Postgres — repository layer keeps that open.
- **Blob store is opaque on disk:** accepted trade-off; export CLI + integrity doctor cover ops.
- **Mounts are read-only and path-keyed:** external renames show as delete+add (grants on the
  old path are lost after purge). Documented; fine for "show me my server folders".
- **OnlyOffice dependency** for Docs parity: it's an existing Tower service, not bundled; if it
  is down, editing is unavailable but files still download/preview.
- **Not building sync:** WebDAV/rclone is the story; a native sync client is out of scope.
- **Share-link anti-download** is a UX flag, not DRM.
- **Backups:** `drivex.db` + `blobs/` must be backed up (DB via `.backup`, blobs via rsync);
  document it in the self-host guide. No built-in backup product in v1.
- **Two clients = two surfaces to verify.** Android is the user's daily driver and web is the
  full admin/desktop surface; from M2 every milestone ships both, so UI scope roughly doubles.
  Keep business logic on the server / `packages/core` so both clients stay thin.
- **Device-only QA:** this VM has no physical phone; Android is proven by JVM tests, APK
  build/inspect (`aapt2`/`apksigner`), contract fixtures and as much emulator QA as the host
  allows — some touch/battery/share-sheet flows stay manual on the device. Gradle builds are slow
  here and serialized with `flock /tmp/orb-gradle.lock`.

---

## 11. Locked decisions & folded assumptions

Locked 2026-12-25 (see table at top): **D1** Tower deployment + managed store on the array after
freeing space; **D2** hybrid storage (managed spine first, read-only mounts later); **D3**
OnlyOffice integration; **D4** open source (Forgejo + public GitHub, AGPL-3.0); **D5** native
Android first-class client.

**Folded in with D5 unless vetoed (all reversible):**
- Native stack = **Kotlin + Jetpack Compose**, Material 3 with DriveX tokens (same toolchain
  family as Orb / CalendarX native), minSdk 26, compile/target 36; signed APKs on Forgejo
  `xeroneon/drivex-releases` (Obtainium-compatible).
- **Bearer device sessions from day 1**; web keeps HttpOnly cookie sessions; one session store,
  revocable per device. `/api/v1` versioned JSON; contract fixtures tested in TS and Kotlin.
- **Ladder order:** M0 foundations → M1 files core (API+web) → **M2 native Android v1** → M3
  discovery → M4 sharing → M5 collaboration → M6 WebDAV/tokens/PWA → M7 mounts/agent/shared
  drives → M8 long tail. Every milestone from M2 ships both web and Android surfaces.
- Native app is **instance-agnostic**: first-run server URL (blank, example
  `https://drive.example.com`) + login, so self-hosters can point it at their own DriveX.
- **Notifications = UnifiedPush** via the self-hosted ntfy gateway (no Google/FCM), landing M5.
  **No Capacitor wrapper** for DriveX.

**Standing assumptions** (already true of the draft): accounts from day 1; duplicate filenames
allowed in managed drives; admins can't read users' files; Linux + Docker deployment.

**Operational to-do that isn't a design question:** free (or add) space on the Tower array before
real uploads; pick the final bind path then (intended: new share `/mnt/user/drivex`). Until then,
M0/M1 dev/test uses a local data dir and the live deploy holds metadata only.

---

## 12. Next step

1. Promote this doc to `docs/PLAN.md` in the repo (decisions now locked).
2. M0 build: create the Forgejo repo + dual origin, scaffold the monorepo (`apps/api` fastify +
   `apps/web` tanstack-start + `apps/android` placeholder + `packages/*`), DB schema, cookie+bearer
   auth, `/api/v1` contract, web shell, compose on Tower + Caddy route `drive.xeroneon.dev`.
3. M1 build: tree + uploads + preview + trash (API + web), live on Tower.
4. M2 build: `apps/android` scaffold with the Orb-pinned toolchain, then the client per §7.1.

---

## 13. M10 — self-hosting & account lifecycle (shipped 2026-12-27)

Goal: anyone can host DriveX without hand-editing SQLite or relying on xeroneon infrastructure.

- **Accounts:** `POST /auth/password` self-service change (revokes other sessions),
  `POST /auth/password/forgot` + `POST /auth/password/reset` (optional SMTP, 30-min single-use
  tokens, rate-limited, no user enumeration), `POST /admin/users/:id/password` admin reset,
  invite-link user creation (`POST /admin/users` without password / `sendInvite`), public
  `GET /auth/config` (`{passwordReset, signup}`). DB `password_reset_tokens`.
- **Defaults:** sign-up closed after the first admin (`DRIVEX_ALLOW_SIGNUP` default false);
  default max upload 2 GiB; generic compose/web/Android defaults (no hardcoded
  `drive.xeroneon.dev`).
- **Email:** optional nodemailer SMTP (`DRIVEX_SMTP_*`), reset/invite emails, optional
  notifications (`DRIVEX_EMAIL_NOTIFICATIONS`).
- **Portability:** streaming tar.gz backup + restore CLI (`apps/api/dist/backup-cli.js` /
  `restore-cli.js`, `pnpm backup` / `pnpm restore`) and `GET /admin/backup`; streaming stored-ZIP
  folder export `GET /nodes/:id/export` + web **Download as ZIP**; SQLite online snapshot,
  integrity check before swap, `--force` keeps `.bak-<timestamp>` copies.
- **Deploy:** compose optional `office` (OnlyOffice DS 8.2) and `push` (ntfy) profiles, GHCR
  image reference + build fallback, full env pass-through; GitHub Actions CI + GHCR publish;
  `docs/SELF-HOSTING.md` complete self-host guide; README/DEPLOY/.env.example updated.
- **Clients:** web forgot/reset page (`/reset`), Developers change-password card, Admin
  reset-password dialog + invite link copy + backup card, context-menu ZIP export; Android
  generic first-run server URL, forgot-password screen, Settings change-password, Admin
  new-user/invite + reset-password + backup download, folder ZIP export.


---

## 14. Paper Signal visual identity (shipped 2026-12-28)

Design process: same two-pass approach as the MailX Paper Signal redesign. A first pass
proposed an original “Blue Line” cyanotype direction; the user redirected to reuse the
**MailX Paper Signal** theme family directly, so DriveX now shares the graphic-realism
vocabulary (warm paper, carbon ink, acid lime, die-cut slabs, frosted glass) with its own
sheet-stack mark.

- **Concept — Paper Signal (Graphic Realism, same family as MailX):** warm paper `#F0EFE8`
  with `#FBFAF4` sheets, carbon ink `#0A0B09`, acid lime `#C8FF14` wedge/seals, alert
  `#FF5A1F`; lime ink wedge bleeding off the top-right, paper grain overlay, die-cut
  zero-radius controls, ink slabs with lime text, frosted-glass auth/modals/empty states.
  Fixed single light scheme; theme picker remains removed.
- **Type:** Archivo 100–900 (900 italic-free display uppercase titles, UI 400–700),
  Anton numerals (storage hero), Plex Mono 400/500/600 metadata and mono uppercase buttons/
  labels. Self-hosted woff2 on web + OFL licenses (Archivo, Anton, Plex Mono), TTFs in
  Android `res/font` (archivo, anton, plex_mono_*).
- **Web:** new `apps/web/src/styles/paper-signal.css` (Archivo/Anton/Plex Mono fonts, paper
  body + lime wedge + grain, mono uppercase sidebar/meta, ink active nav slab with lime
  rule, paper-hi cards with ink borders and offset shadows, lime folder/glyph washes, ink/
  lime buttons, segmented filter tabs, frosted-glass auth/modals/empty states, restyled
  Ask/Developers/Admin/Public/Notifications/Comments/OnlyOffice, mobile rules). Utility
  classes `.dx-btn-primary`, `.dx-chip-btn`, `.dx-filter-tab` etc follow MailX Paper Signal
  (ink slabs, lime text/hover). `__root.tsx` loads `paper-signal.css` after `app.css`,
  preloads Archivo/Anton/Plex Mono, theme-color `#f0efe8`. New `Logo.tsx` mark; offline pages/
  manifest/sw cache `drivex-shell-v5` (`sw.js?v=4`). Fixed list-row thumbnail sizing and
  mobile list columns.
- **Icon:** `docs/icon-concepts/generate.py` rewritten for Paper Signal — paper plate
  `#F0EFE8`, lime wedge `M108,0 V108 H0 Z`, carbon-ink chamfered slab (0.93 scale), paper-hi
  back sheet outline `(45,35,25×28)`, lime index tab `(57,32,10×8, ink outline)` and front
  sheet `(39,41,25×29)` with ink bars (dropped in web mark); raster safe-circle QA max
  radius 29.11 ≤ 33. Regenerates assets/icon.svg, favicon SVG + 16/32 PNGs, opaque PWA
  192/512/maskable/apple-touch, Android adaptive layers, 24dp status icon, colors.xml
  (`#FFF0EFE8`), master + concept sheet `docs/icon-concepts/paper-signal/`.
- **Android:** `ui/theme/Tokens.kt` Paper Signal palette + `DxCut`/`DxCutSmall` chamfers,
  `DxFont`/`DxDisplay` Archivo, `DxNumber` Anton, `DxMono` Plex Mono; light color scheme
  with dark ink on paper and lime on ink; Settings theme picker gone. `Blueprint.kt`
  `dxField` now paints paper + lime wedge on every root. `Glyphs.kt`: Paper Signal
  `LogoMark`, category washes with ink glyphs, cut-corner `PillButton`/`StatusPill`/
  `MonogramAvatar`, `FileBadge` ink tiles; drawer active row is an ink slab with lime text/
  icon; `MainActivity` light transparent system bars (dark icons). All UI radii mapped to
  square/chamfer. **Fixed drawer auto-opening on launch** (Material3 anchor bug when
  `drawerContent` was empty during boot) with a 304dp boot placeholder.
- **Verification:** `pnpm check` green; built web CSS includes the Paper Signal sheet and
  self-hosted fonts. Browser QA at 1440×1000 + 390×844 with seeded folders/files: auth,
  grid/list, mobile; computed Archivo body. Android compile + 43 JVM tests + emulator
  (mailx-test API 34) drive/drawer screenshots reviewed; system bars corrected. Release
  APK v1.17.0 built with the Paper Signal icon/theme and verified (badging/cert/SHA
  `00ae16ab…1db7`, 9,731,906 B), published to `xeroneon/drivex-releases` as release
  236/asset 211 (`drivex-native-v1.17.0.apk`); downloaded copy SHA-verified. Web deployed
  live on Tower (Paper Signal bundles `paper-signal-Cihs-sBd.css` + `tokens-CO9IkNlD.css`,
  `/api/v1/health` ok, `/login` 200, `/auth/me` 401).


---

## 15. Paper Signal dark theme — Carbon + appearance toggle (2026-12-29)

- **Direction:** Carbon is Paper Signal's night shift — warm carbon paper `#11120E` (never
  blue-grey), carbon sheets `#1A1C16` / hover `#22251C`, warm paper ink `#F2F0E7` (muted 78%,
  subtle 64%), alert `#FF6A3D`. The corner **lime wedge keeps full-strength `#C8FF14` in dark**
  (user requirement — never dimmed). Active sidebar, primary buttons and filter tabs invert to
  lime slabs with `#0A0B09` ink; selected cards/rows use lime hairline + lime-tinted plate.
  Grain switches to soft-light; shadows deepen to black; cards keep a warm 1px border; file
  glyphs use dark category washes; folders stay lime plates with ink glyph.
- **Toggle UX:** System (default) / Paper / Carbon. Web: `lib/theme.ts` external store
  (localStorage `drivex-theme`, `prefers-color-scheme` when System, `storage` events across
  tabs, updates `<html data-theme>`, `color-scheme` and `theme-color`), pre-paint inline script
  in `__root.tsx` (no flash, `suppressHydrationWarning`), `ThemeToggle` (Auto icon / Paper /
  Carbon) in the AppShell topbar with toast confirmation and on the login screen. Controls
  that can overlap the lime wedge sit on opaque dark plates (topbar, search, secondary
  buttons, filter tabs, theme switch, all icon buttons) so warm text never sits on lime.
  `paper-signal-dark.css` holds component overrides after `paper-signal.css`; tokens.css has
  the `:root[data-theme="dark"]` Carbon block. Offline pages are theme-aware. SW cache v6
  (`sw.js?v=5`). No dedicated web Settings page exists; topbar/login toggle covers the choice.
- **Android:** `ui/theme/Tokens.kt` splits `DxPaperSignal` and `DxCarbon`; `DriveXTheme(mode)`
  resolves `ThemeMode.SYSTEM` with `isSystemInDarkTheme()`, emits light/dark Material schemes
  and `LocalDx`; `DriveXApp` sets status/nav bar icon appearance per resolved theme.
  `dxField` keeps the full lime wedge but in dark clips it below the top bar/actions (and
  drawer/splash suppress it so centered text and the lime active drawer row don't collide with
  lime). `Glyphs.kt` dark category washes + ink badges; `DriveScreen` sort/grid/refresh
  controls get dark plates; folder thumbnails use dark surface in Carbon; Settings →
  Appearance card restored with equal-width System / Paper / Carbon buttons
  (`controller.updateThemeMode`, persisted in `AppPrefs`).
- **Verified:** `pnpm check` EXIT 0; TS tests all green (core 35, contract 33, db 18, web 12,
  api 102 — 200 total); browser QA: Carbon grid/list/mobile/auth, contrast audit (auth 0 failures, drive
  grid/list no real failures after row-head/skip-link fixes; auth labels 9.5:1 muted / 6.9:1
  subtle, lime↔ink 16.7:1), System auto resolves dark from `prefers-color-scheme` on load,
  explicit Paper/Carbon persist across reload and update `theme-color`; light theme computed
  values unchanged. Android: `assembleDebug` + `testDebugUnitTest` green, emulator (mailx-test
  API 34) Carbon drive/drawer/settings/Auth screenshots reviewed; wedge full lime, controls
  readable, drawer/splash clean, Appearance equal-width buttons. Release APK v1.18.0
  (versionCode 11800, 9,731,906 B, SHA-256
  `c05bd5dc712de255cd20833e75d92bde8e4aee0ff48094cbfb2c99493d484a5d`, same cert) published
  to `xeroneon/drivex-releases` as release **240**/asset **214**
  (`drivex-native-v1.18.0.apk`, downloaded copy SHA-verified). Web live on Tower
  (`drivex:local` rebuilt, api/web recreated with `api.env`/`web.env`; bundles
  `paper-signal-BR1fXQHM.css` + `paper-signal-dark-DWJxFxxi.css` + `tokens-DmYQYpZH.css`
  with `--dx-paper:#11120e`; pre-paint `drivex-theme` script present; `/api/v1/health` ok,
  `/login` 200, `/api/v1/auth/me` 401).
