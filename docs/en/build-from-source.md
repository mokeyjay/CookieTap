# Build from Source

[简体中文](../build-from-source.md) | English · [Documentation](README.md)

For normal usage, install the MCP CLI from npm, get the extension from the [Chrome Web Store](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn), or grab prebuilt server binaries from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases). Use this guide if you want to compile from source, hack on the code, or test local changes.

## Prerequisites

- Go 1.27.5+
- Node.js 22.12+ and npm
- Python 3 (for packaging the extension ZIP)
- Chrome / Edge 116+

> Building only the extension doesn't require Go; building only the server binary doesn't require Node.js.

## Build & Install Local MCP + Extension

On macOS / Linux:

```sh
git clone https://github.com/mokeyjay/CookieTap.git
cd CookieTap
npm --prefix extension ci
make build mcp
mcp_version=$(node -p "require('./version.json').version")
npm install -g "./dist/cookie-tap-${mcp_version}.tgz"
```

After the build finishes:

1. The `cookie-tap` CLI is installed globally
2. The built extension is in `dist/extension`: open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, and click **Load unpacked** on that folder

> [!NOTE]
> Click **Reload** on the browser's extensions page after every rebuild. Local `.tgz` installs don't auto-update from npm — rebuild and reinstall manually or switch to `npm install -g cookie-tap`.

## Build the Extension Only

```sh
npm --prefix extension ci
npm --prefix extension run build
```

Output lands in `dist/extension`; load it via **Developer mode** as above.

## Build the Server Binary Only

```sh
CGO_ENABLED=0 go build -o ./dist/cookietap ./cmd/cookietap
```

See [Deployment](deployment.md) for startup flags and environment variables.

## Quick Local HTTP Server Script

During development, the helper script compiles and starts the HTTP server in one command (listening on `127.0.0.1:8787` by default):

```sh
./start.sh
./start.sh --port 8788   # Also accepts ./start.sh 8788 or -p 8788
```

On first run, it generates a `TAP_TOKEN` and reuses it across restarts. Files live in `.local/` (override with `COOKIETAP_DATA_DIR`):

| File | Purpose |
| --- | --- |
| `.local/tap-token` | Server password (mode `600`) |
| `.local/cookietap` | Compiled server binary |
| `.local/audit.db` | SQLite audit database |

- Press `Ctrl+C` to stop; an explicit `TAP_TOKEN` env var overrides `.local/tap-token`
- If the port is occupied, the script exits clearly (check with `lsof -nP -iTCP:8787 -sTCP:LISTEN`)
- To rotate the script token: stop the server, then run `.local/cookietap token > .local/tap-token && chmod 600 .local/tap-token && ./start.sh`
