# Deployment

[简体中文](../deployment.md) | English · [Documentation](README.md)

Use this guide for HTTP gateways, Docker and remote servers. Select **HTTP / remote service** in the extension and enter the server URL and `TAP_TOKEN`. For an Agent on the browser's computer, use [Local MCP](mcp.md) to let the Agent manage the service automatically.

## 🚀 Start with the script

Go is required. The script compiles one binary and defaults to `127.0.0.1:8787`:

```sh
./start.sh
./start.sh --port 8788
```

Update the extension URL after changing the port. `./start.sh 8788`, `--port=8788` and `-p 8788` are also accepted. Valid ports are 1–65535; the option changes the port in `--listen` while keeping its host.

The script generates a token on first run and reuses it later. Set `COOKIETAP_DATA_DIR` to change the default directory:

| File | Purpose |
| --- | --- |
| `.local/tap-token` | Server token, with file mode 600 |
| `.local/cookietap` | Server executable |
| `.local/audit.db` | SQLite audit records |

Press Ctrl+C to stop. For occupied ports, use `lsof -nP -iTCP:8787 -sTCP:LISTEN` to find the process. The script reports startup only after binding and does not terminate other processes.

## Run a standalone binary

```sh
make build
./dist/cookietap token
TAP_TOKEN='REPLACE_WITH_GENERATED_TOKEN' ./dist/cookietap --port 8787
```

For the server alone, run `CGO_ENABLED=0 go build -o cookietap ./cmd/cookietap`; Node.js is not needed, nor is a version file at runtime. `make build` also produces macOS ARM64, Linux AMD64 / ARM64 and Windows AMD64 executables, plus the extension ZIP.

Direct startup keeps audit in memory by default. For SQLite, its parent directory must exist and be writable.

| Environment | Default | Purpose |
| --- | --- | --- |
| TAP_TOKEN | Required | Shared server token for extensions, separate from access keys |
| TAP_LISTEN | 127.0.0.1:8787 | HTTP / WS listen address |
| TAP_ALLOWED_HOSTS | Empty | Allowed Host names, comma-separated without ports; `*` disables the check. When empty, loopback listeners accept only localhost / 127.0.0.1 / ::1 and other listeners are unrestricted |
| TAP_AUDIT_DB | Empty | SQLite path; empty keeps the latest 2000 audit entries in memory |
| TAP_GRACE_WINDOW | 3s | Grace from disconnect time |
| TAP_PULL_TIMEOUT | 5s | Extension response timeout, also used for writes |
| TAP_HEALTH_ADDRESS | 127.0.0.1:8787 | Healthcheck command target |

CLI supports --listen, --port / -p, --allowed-hosts, --audit-db, --grace-window and --pull-timeout. Grace is 0–1 minute; timeout is positive and at most 1 minute. COOKIETAP_DATA_DIR belongs to the script only. An explicit TAP_TOKEN overrides the script's saved file.

## 🐳 Docker / Compose

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

Set TAP_TOKEN in `.env`, then run `docker compose up -d`. View status with `docker compose logs -f`.

`compose.yml` publishes `127.0.0.1:8787`. The scratch image contains one binary, runs as UID/GID 65532 with a read-only root, and stores audit in named volume audit at `/data/audit.db`. Change the host side of the mapping for another port, e.g. `127.0.0.1:8788:8787`; use that host port in the extension.

Release tags trigger CI to publish images to `ghcr.io/mokeyjay/cookietap`. Stable releases carry `latest` and a version tag; prereleases carry only a version tag. Choose an already published tag when pulling.

Normal `docker compose down` retains the volume; `down -v` deletes audit data. Stop the service or use a consistent SQLite backup, rather than copying only the main file while writes are active.

## Remote access

You can keep the server on loopback and handle TLS at a reverse proxy. Expose HTTPS / WSS and set the external HTTPS root URL in the extension. Forward these paths:

| Path | Requirements |
| --- | --- |
| `/healthz` | Unauthenticated readiness check; omitting it prevents the extension from connecting |
| `/ws/client` | WebSocket Upgrade; idle timeout longer than the 20-second heartbeat |
| `/api/v1/` | Preserve `Authorization`, disable caching and avoid logging sensitive request or response bodies |

The server validates Host to block DNS rebinding. If your proxy forwards the external domain unchanged (Caddy does by default), add it to TAP_ALLOWED_HOSTS, for example `TAP_ALLOWED_HOSTS=tap.example.com`; otherwise requests return `403 HOST_DENIED`. For Compose, set the same variable in `.env`. Cookie/status APIs reject webpage Origins; do not strip the header at a proxy to bypass this. Audit records the direct TCP peer without trusting arbitrary X-Forwarded-For; proxy logs can capture the original client. Changing the container listen port also requires TAP_HEALTH_ADDRESS and port-mapping updates.

## Rotate the token

Stop a script-managed server first:

```sh
.local/cookietap token > .local/tap-token
chmod 600 .local/tap-token
./start.sh
```

Adjust custom directory paths. For a binary, generate a token, update environment and restart. For Compose update `.env` and run `docker compose up -d --force-recreate`. The token command alone only generates a candidate; it does not change a running process.

After rotation, update the server token in each browser and reconnect. Existing policies and still-valid access keys remain usable. SQLite history survives; memory audit ends with the process.

Server restarts clear connections and key routes. APIs may return `401 INVALID_KEY` until the extension registers again.
