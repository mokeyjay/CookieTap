# Deployment

[简体中文](../deployment.md) | English · [Documentation](README.md)

Local Agents default to the [MCP package](mcp.md), whose relay is managed by the host. This guide covers the retained HTTP, Docker and remote server modes; select **HTTP / remote service** in the extension.

## Startup script

Go is required. The script compiles one binary and defaults to `127.0.0.1:8787`:

```sh
./start.sh
./start.sh --port 8788
```

`./start.sh 8788`, `--port=8788` and `-p 8788` are also accepted. The port option overrides the port in --listen while retaining its host, within 1–65535. Update the extension URL when changing it.

First run creates `.local/tap-token` with mode 600, then reuses it. The binary is `.local/cookietap`, audit `.local/audit.db`. COOKIETAP_DATA_DIR changes the directory. Ctrl+C stops the server. Startup is logged only after binding successfully. Diagnose occupied ports with `lsof -nP -iTCP:8787 -sTCP:LISTEN`; the script never kills unknown processes.

## Standalone Go binary

```sh
make build
./dist/cookietap token
TAP_TOKEN='REPLACE_WITH_GENERATED_TOKEN' ./dist/cookietap --port 8787
```

Server-only builds use `CGO_ENABLED=0 go build -o cookietap ./cmd/cookietap`, without Node or a runtime version file. `make build` additionally produces macOS ARM64, Linux AMD64 / ARM64, Windows AMD64 and the extension ZIP. Direct startup defaults to memory audit; a SQLite parent directory must already exist and be writable.

| Environment | Default | Purpose |
| --- | --- | --- |
| TAP_TOKEN | Required | One shared trusted extension access token |
| TAP_LISTEN | 127.0.0.1:8787 | HTTP / WS listen address |
| TAP_AUDIT_DB | Empty | SQLite path; empty keeps the latest 2000 audit entries in memory |
| TAP_GRACE_WINDOW | 3s | Grace from disconnect time |
| TAP_PULL_TIMEOUT | 5s | Extension response timeout, also used for writes |
| TAP_HEALTH_ADDRESS | 127.0.0.1:8787 | Healthcheck command target |

CLI supports --listen, --port / -p, --audit-db, --grace-window and --pull-timeout. Grace is 0–1 minute; timeout is positive and at most 1 minute. COOKIETAP_DATA_DIR belongs to the script only. An explicit TAP_TOKEN overrides the script's saved file.

## Docker / Compose

```sh
docker build -t cookietap:local .
docker run --rm cookietap:local token
cp .env.example .env
```

Set TAP_TOKEN in `.env`, then run `docker compose up -d`. View status with `docker compose logs -f`.

`compose.yml` publishes `127.0.0.1:8787`. The scratch image contains one binary, runs as UID/GID 65532 with a read-only root, and stores audit in named volume audit at `/data/audit.db`. Change the host side of the mapping for another port, e.g. `127.0.0.1:8788:8787`; use that host port in the extension.

On release tags, CI builds and pushes the same image to `ghcr.io/mokeyjay/cookietap`: stable releases carry `latest` plus a version tag, prereleases only a version tag. Pull it directly, or point `image` in `compose.yml` at it.

Normal `docker compose down` retains the volume; `down -v` deletes audit data. Stop the service or use a consistent SQLite backup, rather than copying only the main file while writes are active.

## Remote access

Keep the server on loopback and terminate TLS at a reverse proxy if desired. Expose HTTPS / WSS and forward `/healthz` (unauthenticated readiness), `/ws/client` (WebSocket Upgrade, idle timeout longer than the 20-second heartbeat), and `/api/v1/` (preserve Authorization, disable caching, avoid logging sensitive bodies). Set the external HTTPS root URL in the extension. Omitting health forwarding prevents connection.

Cookie/status APIs reject webpage Origins; do not strip the header at a proxy to bypass this. Audit records the direct TCP peer without trusting arbitrary X-Forwarded-For; proxy logs can capture the original client. Changing the container listen port also requires TAP_HEALTH_ADDRESS and port-mapping updates.

## Rotate the token

Stop a script-managed server first:

```sh
.local/cookietap token > .local/tap-token
chmod 600 .local/tap-token
./start.sh
```

Adjust custom directory paths. For a binary, generate a token, update environment and restart. For Compose update `.env` and run `docker compose up -d --force-recreate`. The token command alone only generates a candidate; it does not change a running process.

Once effective, all old connections/routes are invalid. Update each browser manually to register again. Existing policies and still-valid access keys remain usable; SQLite history survives, memory audit ends with the process. Every server restart also clears routes, returning `401 INVALID_KEY` until registration.
