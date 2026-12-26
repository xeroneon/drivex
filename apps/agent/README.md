# drivex-agent (M7)

Standalone read-only HTTP server that exposes one host directory to DriveX for
**agent volumes**. The API indexes the directory and proxies file reads; nothing
is ever written to the agent host.

## Run

```bash
# from a checkout (after `pnpm build`)
DRIVEX_AGENT_ROOT=/mnt/media \
DRIVEX_AGENT_TOKEN=change-me \
DRIVEX_AGENT_PORT=3210 \
node apps/agent/dist/index.js
```

Or with the single DriveX Docker image:

```bash
docker run -d --name drivex-agent --restart unless-stopped \
  -p 3210:3210 \
  -e DRIVEX_AGENT_ROOT=/volume \
  -e DRIVEX_AGENT_TOKEN=change-me \
  -v /mnt/user/media:/volume:ro \
  drivex:local node apps/agent/dist/index.js
```

Set the same `DRIVEX_AGENT_TOKEN` on the DriveX API container, then in **Admin →
Mounted volumes** add a volume with driver `agent` and URL
`http://<agent-host>:3210`.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `DRIVEX_AGENT_ROOT` | required | Absolute directory to serve (symlinks escaping root are skipped). |
| `DRIVEX_AGENT_TOKEN` | required | Bearer token required on `/v1/*`. |
| `DRIVEX_AGENT_PORT` | `3210` | Listen port. |
| `DRIVEX_AGENT_HOST` | `0.0.0.0` | Listen address. |

## API

All `/v1/*` routes require `Authorization: Bearer <token>`.

- `GET /health` — unauthenticated liveness (`{ok, data:{name, version, status}}`).
- `GET /v1/statfs` — `{totalBytes, freeBytes}` for the root filesystem.
- `GET /v1/readdir?path=<rel>` — sorted entries (`folder`/`file`, bytes, mtime ms), skipping
  symlinks and OS noise (`.DS_Store`, `Thumbs.db`, `lost+found`, `@eaDir`).
- `GET /v1/stat?path=<rel>` — type, size and mtime for one entry.
- `GET /v1/content?path=<rel>` — file stream with `Range` (`206`), `ETag`, `Last-Modified`.

Paths are relative to `DRIVEX_AGENT_ROOT`; `..`, absolute paths, backslashes and symlink
escapes are rejected.
