# Deploying DriveX

## Live instance (xeroneon)

- **URL:** https://drive.xeroneon.dev
- **Host:** Tower (Unraid, `192.168.1.108`) — see decision D1 in [PLAN.md](PLAN.md)
- **Stack directory:** `/mnt/user/appdata/drivex` (source synced from the repo, `data/` next to it)
- **Data dir:** `/mnt/user/appdata/drivex/data` → `/data` in the API container — SQLite DB plus
  `blobs/`, `tmp/`, `thumbs/`. Uploads currently land on the cache pool (`/mnt/cache`, ~330 GB
  free); move the data dir to a `/mnt/user/drivex` array share once array space is freed. New DB
  tables (`blobs`, `node_versions`, `uploads`) are created additively on boot — existing accounts
  and nodes are preserved.
- **Public route:** Cloudflare tunnel `xeroneon-apps` ingress
  `drive.xeroneon.dev → http://127.0.0.1:3200` + proxied CNAME to the tunnel; TLS at the edge.
  Alias hostname `files.xeroneon.dev` points at the same ingress (useful while a LAN resolver
  is still holding a negative DNS cache entry for `drive` — see the DNS cache note below).

### Containers

Unraid does not ship the `docker compose` plugin, so the live stack is three `docker run`
containers on a user-defined bridge network. Caddy reaches the API and web by their
`--network-alias` names (`api`, `web`), matching the compose topology.

```bash
docker network create drivex-net          # once

docker build -t drivex:local /mnt/user/appdata/drivex

docker run -d --name drivex-api --restart unless-stopped \
  --network drivex-net --network-alias api \
  -v /mnt/user/appdata/drivex/data:/data \
  -e DRIVEX_DATA_DIR=/data -e DRIVEX_HOST=0.0.0.0 -e DRIVEX_PORT=3201 \
  -e DRIVEX_PUBLIC_URL=https://drive.xeroneon.dev -e DRIVEX_ALLOW_SIGNUP=true \
  -e DRIVEX_LOG_LEVEL=info \
  drivex:local node apps/api/dist/index.js

docker run -d --name drivex-web --restart unless-stopped \
  --network drivex-net --network-alias web \
  -e PORT=3200 -e HOST=0.0.0.0 -e NODE_ENV=production \
  drivex:local pnpm --dir apps/web start

docker run -d --name drivex-caddy --restart unless-stopped \
  --network drivex-net -p 3200:80 \
  -v /mnt/user/appdata/drivex/Caddyfile:/etc/caddy/Caddyfile:ro \
  caddy:2
```

- Caddy listens on host port 3200 (all interfaces; LAN + `127.0.0.1` for the tunnel) and splits
  `/api/*` + `/dav/*` → `api:3201`, everything else → `web:3200`.
- The `Caddyfile` has no global `auto_https off` block — the `caddy:2` image on Tower rejected
  that global option; the bare `:80` site is HTTP-only anyway.
- `--network-alias api|web` is required for the `docker run` path: container *names* resolve
  (`drivex-api`) but service aliases (`api`) do not exist unless declared.

### Update procedure

```bash
# from the dev checkout
rsync -az --exclude node_modules --exclude dist --exclude .git --exclude .hermes --exclude .turbo \
  --exclude 'apps/web/.output' --exclude 'apps/web/.vite' --exclude data \
  -e "ssh -i ~/.ssh/id_ed25519 -o IdentitiesOnly=yes" ./ root@192.168.1.108:/mnt/user/appdata/drivex/

ssh root@192.168.1.108 'cd /mnt/user/appdata/drivex && docker build -t drivex:local . \
  && docker rm -f drivex-api drivex-web >/dev/null; <re-run the api+web docker run commands above>'
```

`drivex-caddy` only needs a restart when `Caddyfile` changes.

### Verify

```bash
# from a host that resolves the name (the Hermes VM's resolver does not — use --resolve)
curl -s --resolve drive.xeroneon.dev:443:172.67.132.28 https://drive.xeroneon.dev/api/v1/health
curl -s --resolve drive.xeroneon.dev:443:172.67.132.28 -o /dev/null -w '%{http_code}\n' \
  https://drive.xeroneon.dev/login            # 200
curl -s --resolve drive.xeroneon.dev:443:172.67.132.28 -w '%{http_code}\n' \
  https://drive.xeroneon.dev/api/v1/auth/me   # 401 auth_required
```

- **First account becomes admin.** Sign up at https://drive.xeroneon.dev, then set
  `DRIVEX_ALLOW_SIGNUP=false` on `drivex-api` to lock public registration.
- Public responses carry CSP/HSTS because Cloudflare sets `X-Forwarded-Proto: https` and Caddy
  forwards it to the API (cookie `Secure` flag depends on it) and the web server (HSTS + http→https
  redirect).

### DNS cache note (newly created hostnames)

The LAN router resolver (`192.168.1.254`) — which both the Hermes VM's Tailscale MagicDNS and
LAN clients (Mac/phone on Wi-Fi) forward to — caches **NXDOMAIN** for a freshly created subdomain
for up to the zone SOA minimum (1800 s). `dig @192.168.1.254 drive.xeroneon.dev` returns NXDOMAIN
with the SOA TTL counting down, while public DNS (`@1.1.1.1`, `@8.8.8.8`, DoH) already resolves
it. Result: browsers on the LAN show nothing / "can't resolve" for up to ~30 min even though the
public URL works from any other network. Check with `dig @192.168.1.254 <host>`; either wait out
the SOA TTL or add/use an alias hostname the resolver hasn't negatively cached (e.g.
`files.xeroneon.dev`). From the VM, `curl --resolve <host>:443:<edge-ip>` bypasses it.

## Self-hosting

**See [docs/SELF-HOSTING.md](SELF-HOSTING.md) for the complete self-hosting guide** (quickstart,
reverse proxy/TLS, accounts/invites/password recovery, optional OnlyOffice/ntfy/AI/agent, backup,
restore, ZIP export, upgrades and moving hosts).

```bash
cp .env.example .env      # set DRIVEX_PUBLIC_URL to your public origin
docker compose up -d --build
```

Compose runs the same image as `api`, `web` and `caddy` services; put your tunnel/reverse proxy
in front of port `3200`. `DRIVEX_DATA_DIR` maps to `./data` on the host. The first account
becomes admin; additional users are invited or created from **Admin → Users & quotas**.

## Environment

All variables are documented in [.env.example](../.env.example). Highlights:

| Variable | Default | Purpose |
|---|---|---|
| `DRIVEX_DATA_DIR` | `.data` (container `/data`) | SQLite DB + `blobs/`, `tmp/`, `thumbs/` |
| `DRIVEX_PUBLIC_URL` | `http://localhost:3200` | Public origin for cookie security + CSRF origin check + reset/invite links |
| `DRIVEX_ALLOW_SIGNUP` | `false` | First account always bootstraps; toggle or invite users after |
| `DRIVEX_SESSION_TTL_DAYS` | `30` | Sliding lifetime for web cookies and device bearers |
| `DRIVEX_HOST` / `DRIVEX_PORT` | `127.0.0.1` / `3201` | API bind address (set host `0.0.0.0` in Docker) |
| `PORT` / `HOST` | `3200` / — | Web SSR server bind address (srvx) |
| `DRIVEX_MAX_UPLOAD_BYTES` | `2147483648` (2 GiB) | Per-file upload cap enforced before an upload session starts |
| `DRIVEX_UPLOAD_CHUNK_BYTES` | `4194304` (4 MiB) | Chunk size advertised to clients (clamped 16 KiB–64 MiB) |
| `DRIVEX_UPLOAD_TTL_HOURS` | `24` | Unfinished upload sessions (and their temp parts) expire after this |
| `DRIVEX_TRASH_RETENTION_DAYS` | `30` | Trashed items older than this are purged by the hourly maintenance sweep (blob GC follows after 24 h grace) |
