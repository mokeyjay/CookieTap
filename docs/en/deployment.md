# Deployment Guide

[简体中文](../deployment.md) | English · [Documentation](README.md)

Deploy the CookieTap HTTP server when you want to call CookieTap from scripts, run it in Docker, or access your browser's Cookies from another machine. Once running, switch the extension to **HTTP / remote service** under **Settings** and enter the server URL and `TAP_TOKEN`.

> [!TIP]
> If your AI Agent and browser are on the same machine, [Local MCP](mcp.md) is much simpler.

---

## Option 1: Prebuilt Binary (Recommended)

Download the single-file `cookietap` binary for your platform from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases), generate a `TAP_TOKEN`, and start:

```sh
./cookietap token
TAP_TOKEN='REPLACE_WITH_GENERATED_TOKEN' ./cookietap --port 8787
```

By default, audit logs stay in memory (latest 2000 entries). Pass `--audit-db` or set `TAP_AUDIT_DB` to persist them to SQLite (its parent directory must exist and be writable).

### Configuration Reference

Every option can be set via an environment variable or matching CLI flag (`--listen`, `--port` / `-p`, `--allowed-hosts`, `--audit-db`, `--grace-window`, `--pull-timeout`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `TAP_TOKEN` | Required | Shared password for extensions connecting to the server (separate from access keys) |
| `TAP_LISTEN` | `127.0.0.1:8787` | Listen address and port |
| `TAP_ALLOWED_HOSTS` | Empty | Allowed Host names, comma-separated without ports (`*` disables checks). When empty on loopback, only `localhost` / `127.0.0.1` / `::1` are accepted |
| `TAP_AUDIT_DB` | Empty | SQLite file path; leave empty for in-memory audit (max 2000 entries) |
| `TAP_GRACE_WINDOW` | `3s` | Reconnect grace period after browser disconnect (`0`–`1m`) |
| `TAP_PULL_TIMEOUT` | `5s` | Extension read/write response timeout (`> 0` and `≤ 1m`) |
| `TAP_HEALTH_ADDRESS` | `127.0.0.1:8787` | Target address for `cookietap healthcheck` |

---

## Option 2: Docker / Compose

Prebuilt images are published to `ghcr.io/mokeyjay/cookietap` on release tags (stable releases carry `latest` + version; prereleases carry version tags). You can also run with the included `Dockerfile` and `compose.yml`:

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

Paste the generated token into `.env` as `TAP_TOKEN`, then start:

```sh
docker compose up -d
docker compose logs -f
```

**Container highlights:**

- Publishes `127.0.0.1:8787` by default, running as non-root (`65532:65532`) with a read-only root filesystem
- Persists audit logs in the `audit` named volume at `/data/audit.db` (`docker compose down` keeps data; `down -v` deletes it)
- To change the host port, edit the left side of the port mapping (e.g. `127.0.0.1:8788:8787`); if changing the container listen port, update `TAP_HEALTH_ADDRESS` too

> [!TIP]
> Stop the service or use SQLite's online backup before backing up `audit.db` — avoid copying the file while writes are active.

---

## Remote Access & Reverse Proxy

For remote access, keep the server listening on `127.0.0.1:8787` behind Nginx or Caddy for TLS, then enter your external `https://...` root URL in the extension.

Forward these three routes:

| Route | Requirements |
| --- | --- |
| `/healthz` | Unauthenticated readiness check (the extension needs this to connect) |
| `/ws/client` | WebSocket Upgrade enabled; idle timeout longer than the 20s heartbeat |
| `/api/v1/` | Preserve `Authorization`, disable caching, and avoid logging sensitive bodies |

> [!WARNING]
> **Seeing `403 HOST_DENIED` behind a proxy?**
> The server validates the `Host` header to block DNS rebinding. If your proxy forwards the external hostname as-is (Caddy's default), add it to `TAP_ALLOWED_HOSTS` (e.g. `TAP_ALLOWED_HOSTS=tap.example.com`) — or set it in `.env` for Compose.

Additional notes:

- Never strip the `Origin` header at your proxy — doing so weakens protection against direct webpage calls
- Audit logs record the direct TCP peer IP without trusting `X-Forwarded-For`; combine with proxy logs if you need original client IPs

---

## Rotating `TAP_TOKEN`

You can rotate `TAP_TOKEN` anytime without losing policies, access keys, or SQLite audit logs:

1. Generate a new value with `./cookietap token` (or `docker run --rm ... token` — this only prints a candidate without modifying a running process)
2. Update `TAP_TOKEN` in your env or `.env` and restart the server (`docker compose up -d --force-recreate` for Compose)
3. Update `TAP_TOKEN` in each browser's **Settings** and reconnect

> [!NOTE]
> Restarting drops existing connections. API calls may briefly return `401 INVALID_KEY` until the extension finishes re-registering.

> Prefer building the server from source or running `./start.sh`? See [Build from source](build-from-source.md).
