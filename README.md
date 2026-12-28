<img src="assets/icon.svg" width="64" height="64" alt="DriveX">

# DriveX

A self-hosted, open-source file drive with Google Drive's mental model — files live on your own
server, managed through a native Android app and a fast modern web app.

**Status: M10 self-hosting & account lifecycle shipped · Android v1.16.0 · M8 complete · M9 UI polish** — M10 makes DriveX easy for anyone to host: self-service password change (web + Android), admin password reset, admin user creation with invite links (web + Android), optional SMTP mailer for forgot-password links, emailed invites and notification emails, closed-by-default sign-up after the first admin, 2 GiB default upload cap, a streaming `.tar.gz` backup/restore CLI + admin download (web + Android), ZIP folder export (web + Android), compose optional `office`/`ntfy` profiles, GitHub CI + GHCR publish workflow, generic defaults (no hardcoded domain) and a full [Self-hosting guide](docs/SELF-HOSTING.md). M8 added admin audit & runtime settings, content-text search, rate limits, folder uploads, device sessions, TOTP two-factor auth, Google Takeout import, Android camera auto-upload, Ask DriveX, Android offline write queue, and share-link comment visibility. M9 focuses on flow and finish: self-hosted Inter variable type, calmer surfaces/elevation, single page-level New menu, header-before-tabs hierarchy, refined mobile touch targets/wrapping/breadcrumbs, human-readable search chips, Ask example prompts, and matching Android navigation/empty-state polish. Android v1.16.0 includes the full M10 surface: change password, forgot password, admin reset/create user (invite or password), backup download and folder ZIP export. Web + API files core plus discovery, sharing, collaboration, remote access and server-wide storage:
people/group grants with viewer/commenter/editor roles and inheritance, public links with
password, expiry, download toggle and instant revoke, public `/s/:token` page, Shared with
me, shared badges, admin users & quotas. M5 adds comments, OnlyOffice editing for docx/xlsx/pptx, templates,
the in-app notification centre and UnifiedPush delivery. **M6 adds a WebDAV gateway at
`/dav/`** (HTTP Basic with app passwords; PROPFIND, GET/HEAD Range, PUT → new version,
MKCOL, MOVE, COPY, DELETE → trash, LOCK/UNLOCK; mount in Finder/Explorer/rclone), **app
passwords / REST API tokens** (`/api/v1/tokens`, `dx_` prefix hashed at rest, scoped to
WebDAV and/or REST API, revocable) managed on the web **Developers** page and Android
Settings, a generated **OpenAPI JSON + HTML API reference** (`/api/v1/openapi.json`,
`/api/v1/docs`), and an **installable PWA** (manifest, icons, service worker with offline
fallback shell + install button when offered). Plus Starred, Recent, FTS search with
operators (`type:`, `is:starred`, `owner:me`, `modified:`), copy, version history with
restore + new-version upload, activity feed, trash retention countdown with delete-forever
/ empty-trash and an hourly purge + blob-GC sweep, storage overview. The native Android app
(Kotlin/Compose, v1.16.0) ships the same surface: first-class login (autofill + eye-toggle
password), browse/upload/preview/manage, sidebar navigation, Starred/Recent/Search, Shared
with me, Share screen, comments, notifications + UnifiedPush, edit Office files in browser,
app passwords/WebDAV info, admin users & quotas, Trash purge, details with
versions/activity, storage overview, offline folder cache.
**M8 adds Google Takeout import:** web **New → Import Google Takeout** streams a Takeout ZIP to `POST /api/v1/import/takeout?parentId=…`, strips `Takeout/Drive/` (or the archive’s top structure), recreates folders/files with name dedupe, checks quota up front, skips `archive_browser.html`, `__MACOSX`, `.DS_Store`, and indexes imported file contents for search. Raw ZIP body; classic ZIP (non-ZIP64) up to the upload cap.

**M8 adds Android camera auto-upload:** turn it on in Settings to upload new photos/videos (added after enabling) into My Drive / Camera Uploads, with a foreground app check loop, a persisted ~15-minute JobScheduler background check, a “Check now” action, and Android 13+ photo/video permissions.

**M8 adds Android folder uploads:** DriveX → Upload → Folder opens Android's system folder picker, recreates the folder tree on the server via the API, copies files while the SAF grant is live, and queues them through the resumable uploader (empty folders included).

**M8 adds Ask DriveX (configured live on Tower with OpenCode Go `deepseek-v4.1-flash` via `DRIVEX_AI_SESSION_ID`):** sidebar **Ask DriveX** and Android drawer screen ask questions grounded in excerpts from files you can access (name/content FTS over text, PDF and Office imports), then call your own OpenAI-compatible inference endpoint configured with `DRIVEX_AI_BASE_URL`, `DRIVEX_AI_MODEL`, optional `DRIVEX_AI_API_KEY` / `DRIVEX_AI_TIMEOUT_MS` (plus `DRIVEX_AI_SESSION_ID` for OpenCode Go’s `x-opencode-session` header); answers cite source files. Without config the page explains setup and `/api/v1/ai/ask` returns 503 `ai_unavailable`.

**Android v1.15.0 adds Local files:** drawer → **Local files** browses the phone's own storage (internal storage and SD cards) in the same grid/list layout as My Drive, with breadcrumbs, sort, refresh, image thumbnails, local previews (image, text, audio, video), **Open with**, **Share**, **Copy path**, and **Upload to My Drive** through the resumable upload queue. Android 11+ asks for All files access the first time; Android 10 and below asks for storage read permission. No server changes.

**Android v1.16.0 adds the M10 self-hosting surface:** forgot-password request from the sign-in screen (when SMTP is configured), invite-aware sign-up gating from `/auth/config`, Settings → **Change password**, Admin → **New user** (invite link with copy or password, role, quota), per-user **Reset password**, **Backup & restore** card that saves the server `.tar.gz` backup via Android's document picker, and **Download as ZIP** for folders in the item action sheet. First-run server URL is blank with a generic hint (no hardcoded domain).

**M9 visual pass 2 (2026-12-26, web + Android v1.14.0):** with screenshot vision enabled, file-manager navigation moved out of in-page pill rows and into the sidebar/drawer (My Drive, drives, Recent, Starred, Shared with me, Trash; tools below), eliminating double navigation and mobile filter clipping. Grid cards use two-line names and compact metadata (short date for folders; date + size for files); list Size is right-aligned, headers are stronger, checkboxes visible, row menus dim until hover. Search hides the topbar search pill on the search page and filter chips toggle active filters (aria-pressed). Ask DriveX is a composer card with suggestions above Ask, spinner, inline model note, and richer answer card/citations. Shared drives merges create form and empty state into one card; breadcrumbs for global views are top-level; preview modal is opaque with a framed image. Android mirrors the drawer nav, simplifies card/list metadata, and moves Ask suggestions above the button.

**M9 UI polish (2026-12-26, web + Android v1.14.0):** web loads self-hosted `InterVariable` with preload/`font-display: swap` (cached by SW v3); light/dark tokens and button/sidebar/topbar geometry refined; every special view now runs page heading → segmented My Drive filters → content; folder actions collapse into one **New** menu (folder, uploads, Takeout, office docs) with a quiet sort/view/refresh group (sidebar duplicate removed); mobile gets 40 px header/toolbar controls, scroll-fading 40 px filter tabs, stacked header, wrapping Trash actions, contained API table, and larger overflow buttons. Search chips are human labels (Images, Documents, Starred…); Ask adds example questions. Android drops the persistent storage meter from the folder screen, adds a pending-sync pill, icon sort arrows, screen-reader labels, an Ask sparkle glyph/drawer divider, and Ask example prompts.

**M8 adds offline saved views (v1.14.0):** Android caches the last successful Trash, Starred, Recent and Shared with me responses per account (`collection-cache.json`), shows them offline with an **Offline — showing saved …** pill, and queues offline Trash restores alongside folder/rename/move/trash/star changes. Views never opened online show an explicit no-saved-items message; Delete forever and Empty trash remain online-only.

**M8 adds Android offline writes:** offline folder creation, rename, move, trash and star are applied optimistically to the local Room cache, persisted to `offline-mutations.json`, shown in Settings → **Offline changes**, and replayed in order when the server returns (temp folder IDs remapped for dependent operations). Ten-second foreground retry loop; permanent rejections are skipped with a count.

**M8 adds link comment toggle:** share links have **Allow visitors to read comments** (default off). `GET /api/v1/links/:token/nodes/:nodeId/comments` returns read-only threads with author display names only (no emails) when enabled and 403 otherwise; web public link pages show the comments section.

**M8 adds two-factor authentication:** TOTP (6-digit, SHA-1, 30s) with 8 one-time recovery codes, a 5-minute password-login challenge, replay protection, enrollment/disable in web Developers and Android Settings, and second-factor rate limiting; APIs are `GET/POST /api/v1/auth/2fa*`, `POST /api/v1/auth/login/2fa`. Login responses may now be `{twoFactorRequired, challengeToken, expiresAt}` instead of `AuthData`.

**M8 adds sharing/security & upload polish:** persisted rate limits now lock sign-in after 5 failed passwords per email (15 min) and link password unlock after 10 failed attempts per link (15 min), returning `429 rate_limited` with `Retry-After`; Web Developers adds **Devices & sessions** (list sessions, current badge, sign out other devices); Web supports **Upload folder** / dragging folders with recursive folder-tree creation and uploads. Android already has device sessions and shows the new rate-limit errors.

**M8 adds content-text search:** uploaded/restored/copied files are text-indexed for full-text search — plain text/code/markdown/CSV/JSON/HTML, PDF (literal/Flate content streams), and Office OOXML (docx/xlsx/pptx); renames preserve indexed text and new versions replace it; `/api/v1/search` matches both names and inside-file text on web and Android. Mounted volumes and pre-existing files are not backfilled yet.

**M8 adds admin platform controls:** an **Audit log** (sign-ins, failed logins, account changes, settings updates, shares, tokens, drives and mounted volumes; filterable by action/actor with cursor pagination) and **Server settings** (trash retention, missing-mount purge, default quota for new users, max upload size, sign-ups toggle) applied immediately without restart; web Admin and Android Admin screen both surface these, and the API adds `/api/v1/admin/settings` (GET/PATCH) and `/api/v1/admin/audit`.

**M7 adds server-wide storage:** admins mount existing directories read-only as
drives (local API-host paths or a remote `drivex-agent` over authenticated HTTP,
with periodic/rescan indexing, FTS search, preview/content Range and grants on
mounted folders), and create **shared drives** with members/roles and a
drive-level trash. Web Admin gains **Mounted volumes**; Shared gains **Shared
drives** + member/trash management; the sidebar lists mount/shared drives and
read-only mounts disable write actions in Web and Android. New `apps/agent`
package (`@drivex/agent`) serves a host directory read-only. Signed APK:
[`drivex-native-v1.14.0.apk`](https://git.xeroneon.dev/xeroneon/drivex-releases) (Obtainium
source: `https://git.xeroneon.dev/xeroneon/drivex-releases`). See the milestone ladder in
[docs/PLAN.md](docs/PLAN.md).

## What's here

- **Web** — TanStack Start + React 19, Linear-ish dark/light tokens (`@drivex/ui`): folder
  browser (grid/list, sort, breadcrumbs, multi-select, context menu, details panel), rename/move
  dialogs, trash + restore, preview modal (images, PDFs, text/code, audio, video), drag-drop /
  paste / button uploads with a resumable progress tray, live storage meter (click for the
  storage overview), My Drive filter tabs (All files / Recent / Starred / Shared with me / Trash)
  in the main list area, Search page, version history + activity in Details,
  copy, Trash countdown + delete-forever / empty-trash, Share dialog (people + link
  sharing with expiry/password/download toggle), Shared with me, admin users & quotas,
  public `/s/:token` viewer, comments tab in Details (threads/replies/resolve), New →
  Document/Spreadsheet/Presentation templates, full-page OnlyOffice editor at
  `/edit/$nodeId`, notification bell with unread count and mark-all-read, Developers page
  (app passwords, WebDAV mount info, API reference), PWA manifest + service worker +
  offline shell (`/offline.html`), install prompt button.
- **API** — Fastify 5 + SQLite (WAL + FTS5, better-sqlite3): `/api/v1/health`, `/api/v1/auth/*`,
  `/api/v1/nodes/*` (tree, children, rename/move, trash/restore, copy, star, content with
  Range/ETag, versions + restore, activity), `/api/v1/uploads/*` (chunked resumable uploads +
  completion, `replaceNodeId` for new versions), `/api/v1/trash` (+ permanent delete, empty,
  retention),  `/api/v1/starred`, `/api/v1/recent`, `/api/v1/search`, `/api/v1/storage`, sharing
  (`/api/v1/nodes/:id/grants`, `/api/v1/nodes/:id/link`, `/api/v1/links/:token*`,
  `/api/v1/shared-with-me`), admin (`/api/v1/admin/users`), comments
  (`/api/v1/nodes/:id/comments`, `/api/v1/threads/:id*`), templates
  (`/api/v1/nodes/templates`), OnlyOffice (`/api/v1/nodes/:id/onlyoffice/config|link`,
  `/api/v1/onlyoffice/files/:id`, `/api/v1/onlyoffice/callback/:id`) and notifications +
  UnifiedPush (`/api/v1/notifications*`, `/api/v1/push/register|unregister`), app passwords
  (`/api/v1/tokens*`), OpenAPI (`/api/v1/openapi.json`, `/api/v1/docs`), WebDAV at `/dav/*`,
  admin volumes (`/api/v1/admin/volumes*`) and drives/shared drives (`/api/v1/drives*`, members,
  drive trash).
  Cookie
  sessions for the web, Bearer device sessions for the Android app. In-process hourly
  maintenance sweep purges expired trash, expired upload staging and unreferenced blobs.
- **Agent (`apps/agent`)** — standalone read-only HTTP directory server for agent volumes
  (`DRIVEX_AGENT_ROOT`, `DRIVEX_AGENT_TOKEN`); see [apps/agent/README.md](apps/agent/README.md).
- **Android** — native Kotlin + Jetpack Compose client (`apps/android`, `dev.xeroneon.drivex`):
  instance-agnostic server setup, device bearer auth, My Drive grid/list + thumbnails,
  in-app previews, SAF upload + share target, resumable foreground uploads with progress
  notification, rename/move/trash/restore, Starred/Recent/Search views, copy, Details with
  version history (open/restore/upload new version) and activity, Trash countdown + delete
  forever/empty, storage overview, signed-in devices, Room offline cache.
- **Contract** — `@drivex/contract` (zod schemas + JSON fixtures validated in tests, shared by
  the TS clients and the Kotlin client — `ContractFixturesTest.kt`).
- **Storage** — SQLite metadata + content-addressed blob store (`blobs/aa/bb/<sha256>`), atomic
  temp→rename writes, sha256 dedupe, shared blobs across nodes.
- **Deploy** — one Docker image (API + web) behind Caddy on one origin; `docker-compose.yml` and
  `.env.example` included. Android build + release runbook: [docs/build-apk.md](docs/build-apk.md);
  brand/logo rules: [docs/LOGO.md](docs/LOGO.md).

## Layout

```
apps/
  agent/     drivex-agent — read-only directory server for remote mounts
  api/       Fastify API (/api/v1) — auth, nodes, uploads, content
  web/       TanStack Start web app (SSR shell + file browser)
  android/   Native Android client (Kotlin + Jetpack Compose)
packages/
  core/      pure logic: roles/action matrix, input validation, scrypt + token helpers
  contract/  zod schemas, types, JSON fixtures for the /api/v1 surface
  db/        SQLite schema (additive boot DDL) + repositories
  ui/        design tokens (--dx-*)
docs/        PLAN.md (architecture + milestone ladder)
```

## Development

Requirements: Node >= 24, pnpm 9.

```bash
pnpm install
pnpm build          # build packages + api + web (also generates web/src/routeTree.gen.ts)

# terminal 1 — API on http://127.0.0.1:3201
cd apps/api && pnpm dev

# terminal 2 — web on http://localhost:3200 (Vite proxies /api to the API)
cd apps/web && pnpm dev
```

Checks: `pnpm check` (lint, typecheck, test, build).

API env vars are documented in [.env.example](.env.example). Defaults are fine for local dev;
data goes to `apps/api/.data` (or `DRIVEX_DATA_DIR`).

## Self-hosting

```bash
cp .env.example .env      # set DRIVEX_PUBLIC_URL to your public origin
docker compose up -d --build
```

Then expose port `3200` through your reverse proxy / tunnel. The first account to sign up becomes
the administrator; sign-up is locked afterwards by default (invite people from **Admin → Users &
quotas**). Optional profiles: `docker compose --profile office up -d` for OnlyOffice editing and
`--profile push` for a self-hosted ntfy server for Android notifications. Configure SMTP
(`DRIVEX_SMTP_HOST`, `DRIVEX_SMTP_FROM`, …) to enable **Forgot password?**, emailed invites and
optional notification emails; without it admins can reset passwords and copy invite links.

**Full guide:** [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) — configuration reference, reverse
proxy/TLS, invites and password recovery, OnlyOffice, UnifiedPush/ntfy, Ask DriveX, mounted
volumes, backup/restore, ZIP export, upgrades, moving to another host, PWA/iOS and Android
clients, and troubleshooting.

Quick backup/restore (inside the compose stack):

```bash
docker compose exec api node apps/api/dist/backup-cli.js --out /data/backups/drivex.tar.gz
# stop api+web, then restore:
docker compose run --rm --no-deps api node apps/api/dist/restore-cli.js \
  /data/backups/drivex.tar.gz --data-dir /data --force
```

**Optional OnlyOffice editing:** point DriveX at an OnlyOffice DocumentServer by setting
`DRIVEX_ONLYOFFICE_PUBLIC_URL` (browser-facing editor origin, e.g. `https://office.example.com`),
`DRIVEX_ONLYOFFICE_URL` (internal origin the API uses to fetch saved files, e.g.
`http://onlyoffice:80` with the compose `office` profile), `DRIVEX_ONLYOFFICE_JWT_SECRET` (must
match DocumentServer's JWT secret) and `DRIVEX_INTERNAL_URL` (origin DocumentServer uses to fetch
`/api/v1/onlyoffice/*`, usually your public DriveX origin). Without these the editor endpoints
return `503 onlyoffice_unavailable` and the rest of DriveX works normally.

## License

AGPL-3.0 — see [LICENSE](LICENSE).
