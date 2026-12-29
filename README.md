<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="DriveX icon">
</p>

<h1 align="center">DriveX</h1>

<p align="center">
  A self-hosted, open-source file drive with the simplicity of Google Drive —
  your files, your server, your rules.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg"></a>
  <img alt="Node 24" src="https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg">
  <img alt="Docker" src="https://img.shields.io/badge/docker-ready-2496ED.svg">
</p>

DriveX is a complete personal/family file cloud: a web app and installable PWA, a native
Kotlin/Compose Android app, WebDAV and a documented REST API — backed by a single SQLite
database and a content-addressed blob store on your own disk.

**Current release:** v1.16.0 (Android client v1.17.0)

## Features

### Files and storage
- Folder browsing (grid + list), breadcrumbs, multi-select, drag-and-drop and folder uploads,
  resumable chunked uploads, copy, move, rename and delete.
- In-browser previews for images, PDFs, text/code, audio and video; thumbnails; full-text search
  across file names and contents (plain text, PDF, Office OOXML), with filters.
- Version history with restore and upload-new-version, per-file activity, Starred and Recent views.
- Trash with configurable retention, restore, delete-forever and empty-trash.
- Storage usage overview and per-file/folder **Download as ZIP** export.
- SHA-256 deduplicated, content-addressed blob store (`blobs/aa/bb/<sha256>`).

### Sharing and collaboration
- People and group grants with viewer / commenter / editor roles and folder inheritance.
- Public share links with optional password, expiry, download toggle and instant revoke.
- File comments and replies; in-app notification centre plus Android UnifiedPush notifications.
- Shared drives with members, roles and drive-level trash.
- Optional OnlyOffice DocumentServer integration to edit and create `.docx`, `.xlsx` and `.pptx`
  in the browser, with document templates.
- Read-only **mounted volumes**: expose existing folders on the API host, or other machines through
  the lightweight `drivex-agent`, and index them into DriveX without copying.
- Google Takeout import to bring a Google Drive archive into DriveX.

### Accounts and administration
- First account becomes administrator; sign-up is closed afterwards by default.
- Admin user management (roles, quota, disable/reset password), invite links, runtime server
  settings and an audit log.
- Self-service password change and optional email-based password reset and invites via SMTP.
- TOTP two-factor authentication with recovery codes; device/session management.
- Scoped app passwords for WebDAV and API access.

### Clients
- **Web/PWA** (TanStack Start + React 19): installable progressive web app with offline shell.
  Both clients wear the **Paper Signal** graphic-realism design system (same family as MailX), with **Paper** (light) and **Carbon** (dark) themes plus a System option — toggle in the web topbar/login or Android **Settings → Appearance**. See [docs/DESIGN.md](docs/DESIGN.md).
- **Android** (Kotlin + Jetpack Compose): native client with an instance-agnostic server setup,
  offline folder cache and queued writes, camera auto-upload, local device file browser/folder
  uploads, share target, uploads with progress notifications, previews, sharing, comments,
  admin tools, backup download and folder ZIP export. [Releases](https://git.xeroneon.dev/xeroneon/drivex-releases)
  are published for Obtainium/sideloading; see [docs/build-apk.md](docs/build-apk.md) to build your own.
- **WebDAV / rclone** at `/dav/` (mount in Finder, Explorer or rclone).
- **REST API** with OpenAPI docs at `/api/v1/docs` and `/api/v1/openapi.json`; create tokens on the
  web **Developers** page or Android Settings.

## Self-hosting quick start

Requirements: Docker Engine 24+ with the Compose plugin. The published image supports
`linux/amd64` and `linux/arm64`.

```bash
cp .env.example .env
# Set DRIVEX_PUBLIC_URL to the origin users will visit, e.g. https://drive.example.com
# (http://localhost:3200 is fine for a local trial.)

docker compose up -d --build                       # build locally from this checkout
# or use the published image: docker compose pull && docker compose up -d
```

Open `http://localhost:3200` (or your `DRIVEX_PUBLIC_URL`). **The first account you create becomes
the administrator.** Sign-up is then closed by default — add people from **Admin → Users & quotas →
New user** (invite link or direct password) or enable open sign-up in **Admin → Server settings**.

- **Prebuilt image:** `docker-compose.yml` defaults to `ghcr.io/xeroneon/drivex:latest`. Use
  `docker compose pull && docker compose up -d` for the registry image, pin `DRIVEX_TAG=v1.16.0`,
  or override `DRIVEX_IMAGE` for your own registry. `--build` builds locally from this checkout.
- **Data:** everything durable lives in `./data` (`drivex.db`, `blobs/`, `tmp/`, `thumbs/`).
  Back that directory up, or use the built-in backup/restore below.
- **TLS / reverse proxy:** put Caddy, nginx, or a tunnel in front of host port `3200`. Send
  `Host` and `X-Forwarded-Proto: https` and keep one origin for web, `/api/*` and `/dav/*`.
- **Optional services** (all disabled by default; DriveX works without them):
  - **OnlyOffice:** `docker compose --profile office up -d` plus the `DRIVEX_ONLYOFFICE_*` and
    `DRIVEX_INTERNAL_URL` variables.
  - **Self-hosted ntfy** for Android push: `docker compose --profile push up -d` and set
    `NTFY_BASE_URL`.
  - **SMTP** (`DRIVEX_SMTP_*`): enables forgot-password links, emailed invites and optional
    notification emails. Without SMTP, admins reset passwords and copy invite links directly.
  - **Ask DriveX:** set `DRIVEX_AI_BASE_URL` / `DRIVEX_AI_MODEL` (plus optional API key) to point
    at any OpenAI-compatible chat endpoint, including local Ollama.

**Full documentation:** [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) covers every configuration
variable, reverse proxy/TLS, invites and password recovery, OnlyOffice, UnifiedPush, Ask DriveX,
mounted volumes, backup/restore, upgrades, moving hosts, clients and troubleshooting. All
environment variables are also documented in [.env.example](.env.example).

### Backup, restore and export

```bash
# Consistent .tar.gz of the SQLite snapshot + blobs + thumbs (API may stay up)
docker compose exec api node apps/api/dist/backup-cli.js --out /data/backups/drivex.tar.gz

# Restore (stop the API first)
docker compose stop api web
docker compose run --rm --no-deps api \
  node apps/api/dist/restore-cli.js /data/backups/drivex.tar.gz --data-dir /data --force
docker compose start api web
```

Admins can also download the same backup archive from **Admin → Backup & restore** in the web or
Android app. Export individual files/folders with **Download as ZIP**, or pull larger trees over
WebDAV/rclone.

## Development

Requirements: **Node ≥ 24** and **pnpm 9**. Android builds are separate (JDK 21 + Android SDK) and
documented in [docs/build-apk.md](docs/build-apk.md).

```bash
pnpm install
pnpm build          # build packages, API and web; generates the web route tree

# Terminal 1 — API on http://127.0.0.1:3201
cd apps/api && pnpm dev

# Terminal 2 — web app on http://localhost:3200 (proxies /api to the API)
cd apps/web && pnpm dev
```

- Run all checks: `pnpm check` (lint, typecheck, tests, build).
- Backend tests: `pnpm --filter @drivex/api test` (Vitest, isolated temporary data dirs).
- Android unit tests: see [docs/build-apk.md](docs/build-apk.md).
- Local dev data goes to `apps/api/.data` (override with `DRIVEX_DATA_DIR`). API env vars are
  documented in [.env.example](.env.example); defaults work for local development.

## Project structure

```
apps/
  api/       Fastify 5 API (/api/v1) + WebDAV (/dav) + SQLite/blob storage
  web/       TanStack Start + React 19 web app / PWA
  android/   Native Kotlin + Jetpack Compose Android client
  agent/     drivex-agent — read-only HTTP directory server for remote mounted volumes
packages/
  contract/  Shared zod schemas and API fixtures
  core/      Pure domain logic, roles/permissions, validation and crypto helpers
  db/        SQLite schema and repositories (better-sqlite3, WAL + FTS5)
  ui/        Design tokens and shared UI styling
docs/        Self-hosting guide, deployment notes, architecture/roadmap and client docs
```

## Documentation

- [Self-hosting guide](docs/SELF-HOSTING.md) — deploy, configure, back up, restore and move hosts.
- [Deployment notes](docs/DEPLOY.md) — reference deployment used by the maintainer.
- [Building the Android APK](docs/build-apk.md) — toolchain, signing and release publishing.
- [Architecture and roadmap](docs/PLAN.md) — design decisions and milestone history.
- [Design system](docs/DESIGN.md) — Paper Signal palette, type, layout and motifs.
- [Brand and logo rules](docs/LOGO.md) — icon/logo assets and usage.
- [drivex-agent](apps/agent/README.md) — remote read-only volume agent.

## Known limits

- Designed for personal, family and small-team use: one API process with SQLite and local disk per
  data directory; no object-storage backend or multi-node clustering.
- Folder ZIP export is limited to 4 GiB per archive; use WebDAV/rclone or a data-directory copy for
  larger exports.
- Mounted volumes (local or agent) are read-only.
- Android is distributed as a sideloaded/Obtainium APK (no app-store listing); iOS users use the PWA.
- Email covers account lifecycle and optional notifications only; there is no webmail/digest view.

## Contributing

Issues and pull requests are welcome on [Forgejo](https://git.xeroneon.dev/xeroneon/drivex) or the
[GitHub mirror](https://github.com/xeroneon/drivex). Run `pnpm check` (and Android tests for client
changes) before opening a PR. For security-sensitive reports, avoid pasting live credentials or
user data into public issues.

## License

DriveX is licensed under the **GNU Affero General Public License v3.0** — see [LICENSE](LICENSE).
