# Self-hosting DriveX

DriveX is a self-hosted file drive: an SQLite database plus a content-addressed blob store on
local disk, served by one container image (Fastify API + TanStack Start web app + Caddy reverse
proxy). You can run it on any Docker host — Linux, macOS or Windows with Docker Desktop — with
no cloud services required. Everything optional (email, document editing, push notifications, AI
search) can be enabled later through environment variables or compose profiles.

## 1. Quick start (Docker Compose)

Requirements: Docker Engine 24+ with the Compose plugin. (Building from source instead of pulling
the prebuilt image also needs network access during `docker build`; Node is not required on the host.)

```bash
cp .env.example .env
# Edit .env: set DRIVEX_PUBLIC_URL to the origin you will browse (e.g. https://drive.example.com).
# For a quick local test on http://localhost:3200 it can stay as-is.

docker compose up -d --build
```

- Open `http://localhost:3200` (or your `DRIVEX_PUBLIC_URL`).
- **The first account you create becomes the administrator.** Sign-up is closed after that by
  default — invite additional people from **Admin → Users & quotas → New user** (or turn on
  *Allow new sign-ups* in **Admin → Server settings**).
- State lives in `./data` on the host: `drivex.db` (SQLite + FTS5), `blobs/aa/bb/<sha256>`,
  `tmp/`, `thumbs/`. Back up that directory (or use the built-in backup, below).

### Prebuilt image vs local build

`docker-compose.yml` uses `image: ghcr.io/xeroneon/drivex:latest` by default and declares
`build: .` as a fallback. `docker compose up -d --build` builds locally from this checkout;
once the GitHub mirror has published an image, `docker compose pull && docker compose up -d`
uses the registry image. Pin a release with `DRIVEX_TAG=v1.16.0` (or any published `ghcr.io`
tag/commit SHA) in `.env`, or override the whole image with `DRIVEX_IMAGE=...`.

### Reverse proxy and TLS

Put your reverse proxy or tunnel in front of Caddy on port `3200` (`DRIVEX_HTTP_PORT`). It must:

- forward **one origin** for the web app, `/api/*` and `/dav/*` (Caddy already splits these to
  the API and web containers);
- send `X-Forwarded-Proto: https` for HTTPS requests (Caddy forwards it to the app, which sets
  Secure cookies, HSTS and redirects plain HTTP on the public host);
- forward `Host` unchanged and support WebSocket/streaming responses for uploads; request body
  size limits should be at least your `DRIVEX_MAX_UPLOAD_BYTES` (for WebDAV PUTs and Takeout
  imports, plus a small overhead).

Set `DRIVEX_PUBLIC_URL` to the exact public origin (scheme + host + port, no trailing slash) —
cookies, CSRF checks, password-reset/invite links and public share links all use it. If you need
to browse through additional origins (LAN IP, hostname alias), list them comma-separated in
`DRIVEX_ALLOWED_ORIGINS`.

Example Caddy on the host (replaces the bundled container if you prefer):

```caddy
drive.example.com {
  reverse_proxy 127.0.0.1:3200
}
```

Example nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:3200;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  client_max_body_size 2g;
  proxy_request_buffering off;
}
```

## 2. Configuration

All variables are documented in [`.env.example`](../.env.example). The important ones:

| Variable | Default | Purpose |
|---|---|---|
| `DRIVEX_PUBLIC_URL` | `http://localhost:3200` | Public origin; **set this for any real deployment** |
| `DRIVEX_ALLOW_SIGNUP` | `false` | First account always bootstraps; thereafter admins invite/create users unless enabled |
| `DRIVEX_DATA_DIR` | `.data` (`/data` in Docker) | SQLite DB + blobs + tmp + thumbs |
| `DRIVEX_MAX_UPLOAD_BYTES` | `2147483648` (2 GiB) | Per-file upload cap (also editable at runtime in Admin → Server settings) |
| `DRIVEX_DEFAULT_QUOTA_BYTES` | `16106127360` (15 GiB) | Default quota for new users |
| `DRIVEX_TRASH_RETENTION_DAYS` | `30` | Days before trash is purged |
| `DRIVEX_SESSION_TTL_DAYS` | `30` | Sliding session lifetime (web + Android) |
| `DRIVEX_SMTP_*`, `DRIVEX_EMAIL_NOTIFICATIONS` | unset | Optional SMTP for reset links, invites and notification emails |

Runtime settings (trash retention, mount purge, default quota, max upload, sign-up toggle) can
be changed from **Admin → Server settings** and persist in the database; environment values are
the defaults.

## 3. Accounts, invites and password recovery

- **Self-service password change:** signed-in web users go to **Developers → Change password**;
  Android users go to **Settings → Change password**. Changing a password signs out all other
  devices/sessions for that account.
- **Admin password reset:** **Admin → Users & quotas → Reset password** (Android: Admin screen).
  This signs the user out everywhere immediately.
- **Invites without email:** **Admin → Users & quotas → New user**, leave *Create an invite link*
  checked. Copy the one-time link (valid 30 minutes) and share it with the person; they open
  `/reset?token=…` and set their own password.
- **Invites with email (SMTP configured):** the invite link is also emailed. Configure:

  ```dotenv
  DRIVEX_SMTP_HOST=smtp.example.com
  DRIVEX_SMTP_PORT=587
  DRIVEX_SMTP_SECURE=false
  DRIVEX_SMTP_USER=drivex@example.com
  DRIVEX_SMTP_PASSWORD=app-password
  DRIVEX_SMTP_FROM=DriveX <drivex@example.com>
  # optional: also email share/comment/new-version notifications
  # DRIVEX_EMAIL_NOTIFICATIONS=true
  ```

  With SMTP configured, the sign-in screen shows **Forgot password?**: the user enters their
  email and receives a 30-minute single-use reset link. Without SMTP the endpoint returns 503
  `mail_unavailable` and admins reset passwords directly.

- **Sign-up policy:** open registration is off by default. Turn it on in **Admin → Server
  settings** if you want people to self-register.

## 4. Optional features

### OnlyOffice (edit docx/xlsx/pptx in the browser)

DriveX stays fully functional without it (editor endpoints return 503 `onlyoffice_unavailable`).
To enable it with the bundled profile:

```bash
# Add to .env:
#   DRIVEX_ONLYOFFICE_JWT_SECRET=<long random secret>
#   DRIVEX_ONLYOFFICE_PUBLIC_URL=https://office.example.com
#   DRIVEX_ONLYOFFICE_URL=http://onlyoffice:80
#   DRIVEX_INTERNAL_URL=https://drive.example.com
docker compose --profile office up -d
```

Route `office.example.com` to host port `8435` (`DRIVEX_ONLYOFFICE_PORT`) through your proxy/tunnel.
The `onlyoffice` service is `onlyoffice/documentserver:8.2` with named volumes. Keep the JWT
secret identical between DriveX and DocumentServer.

### Push notifications (Android UnifiedPush)

In-app notifications always work. For background push on Android, DriveX uses UnifiedPush:
install an Android UnifiedPush distributor (for example the **ntfy** app) and either use the
public `https://ntfy.sh` server (the default) or self-host ntfy from the compose profile:

```bash
# Optional in .env: NTFY_BASE_URL=https://ntfy.example.com
docker compose --profile push up -d
```

Set the distributor app's server URL to `https://ntfy.example.com` (route it to port `8080` /
`DRIVEX_NTFY_PORT`), and allow notifications for DriveX. No Google/FCM dependency.

### Ask DriveX (optional AI over your files)

Configure an OpenAI-compatible `/chat/completions` endpoint on the `api` service:

```dotenv
DRIVEX_AI_BASE_URL=http://host.docker.internal:11434/v1   # e.g. local Ollama
DRIVEX_AI_MODEL=llama3.2
DRIVEX_AI_API_KEY=
DRIVEX_AI_TIMEOUT_MS=30000
```

Without it `/ask` explains setup and `/api/v1/ai/ask` returns 503 `ai_unavailable`.

### Mounted volumes and drivex-agent

Existing folders can be exposed read-only without copying them into the blob store:

- **Local volume (same host):** mount a host directory into the `api` container under `/mnt/files`
  (see the commented volume line in `docker-compose.yml`) and add a **local** volume in
  **Admin → Mounted volumes** with root `/mnt/files` or a subfolder.
- **Remote volume (`drivex-agent`):** run `drivex-agent` on another host with the same image:

  ```bash
  docker run -d --name drivex-agent --restart unless-stopped -p 3210:3210 \
    -e DRIVEX_AGENT_ROOT=/volume -e DRIVEX_AGENT_TOKEN=change-me \
    -v /mnt/media:/volume:ro drivex:local node apps/agent/dist/index.js
  ```

  Set the same `DRIVEX_AGENT_TOKEN` on `api` and add an **agent** volume pointing at
  `http://<agent-host>:3210`. See [`apps/agent/README.md`](../apps/agent/README.md).

## 5. Backup, restore and data portability

Everything durable is under `DRIVEX_DATA_DIR` (`./data` in compose). Two consistent backup paths:

- **Web:** Admin → **Download backup** streams a `.tar.gz` containing `manifest.json`, a
  consistent SQLite snapshot (`drivex.db` via SQLite's online backup) plus `blobs/` and `thumbs/`.
  It needs an interactive admin session (app passwords/API tokens are rejected).
- **CLI (can run while the API is up):**

  ```bash
  # inside the running container (writes under /data so it lands in ./data/backups on the host)
  docker compose exec api node apps/api/dist/backup-cli.js \
    --out /data/backups/drivex-$(date +%F-%H%M).tar.gz
  # or on a host checkout after `pnpm build`
  DRIVEX_DATA_DIR=./data pnpm backup --out /path/to/backup.tar.gz
  ```

  Backups placed under `data/backups/` are not included in later backups.

### Restore

**Stop the API first** (SQLite must not be open by a running server while files are swapped).
Restore verifies the manifest, extracts to a staging directory, runs `PRAGMA integrity_check`
and then moves files into place. Without `--force` it refuses if the target already has a
`drivex.db`; with `--force` it moves the old `drivex.db`/`blobs`/`thumbs` aside as
`*.bak-<timestamp>`.

```bash
docker compose stop api web
# restore into the same ./data volume (compose run mounts ./data at /data)
docker compose run --rm --no-deps api \
  node apps/api/dist/restore-cli.js /data/backups/drivex-YYYY-MM-DD-HHMM.tar.gz \
  --data-dir /data --force
docker compose start api web
```

On a host checkout:

```bash
DRIVEX_DATA_DIR=./data pnpm restore -- /path/to/backup.tar.gz --data-dir ./data --force
```

### Getting users' files out

- **Folder export:** right-click any folder → **Download as ZIP** (or select one folder and use
  the selection bar). Files and empty folders are included; duplicate sibling names are
  de-duplicated. Single files can also be exported the same way. Limit: 4 GiB per export/ZIP.
- **WebDAV / rclone:** create an app password on **Developers** and mount `/dav/` in Finder,
  Explorer or rclone (see the Developers page for the exact URL and user).
- **Disk copy:** stop the stack and copy `./data` — database and blobs together — to another host
  or cold storage. Note that blob filenames are SHA-256 hashes; without `drivex.db` the blob
  directory alone is not a readable archive.

Google Takeout **import** exists under **New → Import Google Takeout** (web), but there is no
Takeout-style export; the ZIP/WebDAV/disk paths above are the supported exit routes.

## 6. Upgrades and moving hosts

**Upgrade:** back up first, then `docker compose pull` (or rebuild `--build`) and
`docker compose up -d`. Schema changes are additive and run automatically on API boot; existing
accounts, nodes, versions and shares are preserved. Pin a `DRIVEX_TAG` if you want controlled
upgrades.

**Move to another host:** run `docker compose down`, copy the project directory including
`./data` (and your `.env`) to the new host, set `DRIVEX_PUBLIC_URL` if the origin changed, and
`docker compose up -d`. Nothing is tied to a specific host, cloud account or reverse proxy; if
the origin changes, update `DRIVEX_ALLOWED_ORIGINS`/`DRIVEX_PUBLIC_URL` and recreate the `web`
and `api` containers.

## 7. Clients

- **Web / PWA:** any modern browser. The web app is installable as a PWA (Chrome/Edge/Android
  install prompt, Safari on iPhone/iPad → Share → Add to Home Screen). There is no native iOS
  app; the PWA is the iOS path.
- **Android:** native Kotlin/Compose app; the APK is instance-agnostic and asks for your server
  URL on first run. Releases are published on the Forgejo releases repository
  (`xeroneon/drivex-releases`, Obtainium-compatible), or build your own signed APK following
  [`docs/build-apk.md`](./build-apk.md).
- **WebDAV / rclone / scripts:** see the **Developers** page in the web app and `/api/v1/docs`.

## 8. Known limits

- Single Node.js API process with SQLite on local disk: ideal for personal, family and small-team
  use. There is no object-storage backend or multi-node clustering; run one API container per
  data directory.
- ZIP export supports archives/files up to 4 GiB (ZIP32). Larger trees can be pulled with
  rclone/WebDAV or copied from disk.
- Mounted volumes (local/agent) are read-only; files are indexed and readable but not written.
- Email is limited to account lifecycle (reset/invite) and optional notification emails; there
  is no webmail-style digest.
- OnlyOffice is the only Office editor integration; files are standard OOXML and remain usable
  with other editors when it is not configured.

## 9. Troubleshooting

- **Login works but mutations 403 `csrf_rejected` / cookies not sent:** `DRIVEX_PUBLIC_URL` does
  not match the browser origin, or your proxy is not forwarding `X-Forwarded-Proto: https`.
- **OnlyOffice editor never loads:** `DRIVEX_ONLYOFFICE_PUBLIC_URL` must be set on **both** the
  API and web containers (the web app builds its CSP from it), and the editor origin must be
  reachable in the browser.
- **OnlyOffice saves stall:** `DRIVEX_INTERNAL_URL` must be reachable by DocumentServer; use the
  public DriveX origin rather than a private IP because DocumentServer filters private-network
  requests.
- **Forgot password says email is not configured:** set `DRIVEX_SMTP_HOST` and
  `DRIVEX_SMTP_FROM` (and usually user/password) on `api`, then recreate the container.
- **Large uploads rejected:** raise `DRIVEX_MAX_UPLOAD_BYTES` (or Admin → Server settings) and
  your proxy body-size limit.
- **Backup restore refuses:** stop the API first; pass `--force` only when replacing an existing
  data directory (old files are kept as `*.bak-<timestamp>`).
