<img src="assets/icon.svg" width="64" height="64" alt="DriveX">

# DriveX

A self-hosted, open-source file drive with Google Drive's mental model — files live on your own
server, managed through a native Android app and a fast modern web app.

**Status: M2 (native Android v1).** Web + API files core (file tree, resumable uploads,
streaming Range downloads, safe previews, rename/move, trash/restore, full grid/list web UI)
plus the first-class native Android app (Kotlin/Compose): login, browse, preview, resumable
background uploads + share target, download, manage, offline folder cache. Signed APK:
[`drivex-native-v1.0.0.apk`](https://git.xeroneon.dev/xeroneon/drivex-releases) (Obtainium
source: `https://git.xeroneon.dev/xeroneon/drivex-releases`). See the milestone ladder in
[docs/PLAN.md](docs/PLAN.md).

## What's here

- **Web** — TanStack Start + React 19, Linear-ish dark/light tokens (`@drivex/ui`): folder
  browser (grid/list, sort, breadcrumbs, multi-select, context menu, details panel), rename/move
  dialogs, trash + restore, preview modal (images, PDFs, text/code, audio, video), drag-drop /
  paste / button uploads with a resumable progress tray, live storage meter.
- **API** — Fastify 5 + SQLite (WAL, better-sqlite3): `/api/v1/health`, `/api/v1/auth/*`,
  `/api/v1/nodes/*` (tree, children, rename/move, trash/restore, content with Range/ETag),
  `/api/v1/uploads/*` (chunked resumable uploads + completion), `/api/v1/trash`. Cookie sessions
  for the web, Bearer device sessions for the Android app.
- **Android** — native Kotlin + Jetpack Compose client (`apps/android`, `dev.xeroneon.drivex`):
  instance-agnostic server setup, device bearer auth, My Drive grid/list + thumbnails,
  in-app previews, SAF upload + share target, resumable foreground uploads with progress
  notification, rename/move/trash/restore, signed-in devices, Room offline cache.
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

Then expose port `3200` through your reverse proxy / tunnel. First user to sign up becomes the
administrator; set `DRIVEX_ALLOW_SIGNUP=false` afterwards to lock the instance.

## License

AGPL-3.0 — see [LICENSE](LICENSE).
