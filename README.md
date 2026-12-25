<img src="assets/icon.svg" width="64" height="64" alt="DriveX">

# DriveX

A self-hosted, open-source file drive with Google Drive's mental model — files live on your own
server, managed through a native Android app and a fast modern web app.

**Status: M0 (foundations).** Auth (web cookie + Android bearer sessions), SQLite schema, the
`/api/v1` contract, the web shell, and a single-origin Docker stack. File management arrives in
M1, the native Android client in M2 (see the milestone ladder in [docs/PLAN.md](docs/PLAN.md)).

## What's here

- **Web** — TanStack Start + React 19, Linear-ish dark/light tokens (`@drivex/ui`), login/signup,
  authenticated app shell (sidebar, topbar, My Drive).
- **API** — Fastify 5 + SQLite (WAL, better-sqlite3): `/api/v1/health`, `/api/v1/auth/*`
  (signup, login, logout, me, sessions list/revoke). Cookie sessions for the web, Bearer device
  sessions for the Android app.
- **Contract** — `@drivex/contract` (zod schemas + JSON fixtures validated in tests, shared by
  TS clients and the future Kotlin client).
- **Storage** — SQLite schema for users/sessions/volumes/drives/nodes; managed content-addressed
  blob store lands in M1.
- **Deploy** — one Docker image (API + web) behind Caddy on one origin; `docker-compose.yml` and
  `.env.example` included.

## Layout

```
apps/
  api/       Fastify API (/api/v1) — auth, sessions, future nodes/uploads
  web/       TanStack Start web app (SSR shell + auth + app shell)
  android/   Native Android client (placeholder — built in M2)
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
