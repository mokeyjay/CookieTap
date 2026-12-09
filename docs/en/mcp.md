# Local MCP guide

[简体中文](../mcp.md) | English · [Documentation](README.md)

The Agent host launches CookieTap over stdio. The package starts or reuses a shared local relay, while the browser extension connects through WebSocket and enforces policies, site access and Cookie operations. Several Agents, sessions and browsers can share one relay; each key still belongs to one browser.

## Install

The npm package is `cookie-tap`, which installs the `cookie-tap` command. Node.js 22+ and npm are required. After the first registry release, install from the public npm registry:

```sh
npm install -g cookie-tap
cookie-tap --version
```

Before the first registry release, build and install locally as described below. The package includes macOS, Linux and Windows executables for x64 and arm64, with no postinstall script, runtime download, Go requirement or system service registration. Install the browser extension separately: download and extract its ZIP from a GitHub Release, enable developer mode in Chrome / Edge, then load the extracted directory.

Build the extension and complete package from source:

```sh
npm --prefix extension ci
make build mcp
npm install -g ./dist/cookie-tap-0.1.0.tgz
```

This requires the [development environment](development.md). Outputs include `dist/extension`, its ZIP and `dist/cookie-tap-0.1.0.tgz`. The filename version comes from root version.json; use the actual generated version when installing. Load the extension directory using Chrome / Edge developer mode.

### Updates and migration

After installing from the registry, update to the stable version selected by `latest`:

```sh
npm update -g cookie-tap
cookie-tap --version
```

Close MCP instances using CookieTap and wait for the shared relay to exit before updating and restarting the Agent. Normal shutdown waits 30 seconds by default; abnormal termination may also need the lease to expire. Update the extension separately and reload it on the browser's extensions page; npm does not update it.

If you previously installed a local `.tgz` named `cookietap`, run `npm uninstall -g cookietap` before installing `cookie-tap`. Change `command` from `cookietap-mcp` to `cookie-tap` in old MCP configurations, or copy fresh configuration from the extension; reuse existing keys. Installing a local `.tgz` does not make npm discover new GitHub Releases; switch to a registry install for future updates or install newer tarballs manually.

## Agent configuration

1. New extension settings default to **Local MCP**. Existing configured servers retain their mode; switch manually in Settings.
2. Create a policy, grant site access and create a key bound to it. No online service is needed for configuration.
3. Choose **Copy MCP configuration** in the key menu, or configure this example manually. Replace the placeholder with the complete generated key.

```json
{
  "mcpServers": {
    "cookie-tap": {
      "command": "cookie-tap",
      "args": [],
      "env": {
        "COOKIETAP_KEY": "ct_REPLACE_WITH_YOUR_ACCESS_KEY"
      }
    }
  }
}
```

4. Reload the configuration as required by the host. It starts MCP and the relay, and the extension reconnects automatically with backoff. **Reconnect** triggers an immediate attempt.

The JSON example uses mcpServers; host formats vary, while the command and environment remain the same. GUI applications may not inherit npm's global PATH. If necessary, replace command with the absolute path printed by `which cookie-tap` (`where cookie-tap` on Windows). MCP must execute on the browser's computer. A cloud, SSH, container or WSL loopback address usually belongs to a different environment and needs a separately designed connection.

Each MCP instance uses exactly one configured key; tools cannot override it. Use separate keys for different Agents to control policies, expiry and revocation independently. Restart an MCP instance after changing its configured key.

## Tools

| Tool | Inputs and behavior |
| --- | --- |
| get_status | No input; online and paused state of this key's browser |
| pull_cookies | Optional policy, accepting a bound policy ID or name; omission runs all enabled bound policies |
| set_cookie | Exactly one of policyId / policy, plus a cookie object; requires explicit write permission |

Reads preserve the HTTP browser + results envelope, returned as both text and structuredContent. An array node stays inside a single result's value. See the [API reference](api.md) for Cookie attributes, fields, write inputs and policy boundaries.

Read example:

```json
{"policy":"REPLACE_WITH_POLICY_ID_OR_NAME"}
```

Write example:

```json
{
  "policyId": "REPLACE_WITH_POLICY_ID",
  "cookie": {
    "url": "https://app.example.com/",
    "name": "session",
    "value": "example-value"
  }
}
```

Enabled state, expiry, revocation, policy matching, site permissions and pause apply to all calls. Writes are never automatically retried. After SET_STATUS_UNKNOWN, read to confirm the actual state first.

## Connection and lifecycle

- The host uses stdio. stdout contains MCP messages only; startup errors use stderr.
- The relay binds only to `127.0.0.1:17877`, validates the fixed Host and rejects webpage requests to Cookie APIs. The extension and relay prove possession of the same key through a random HMAC-SHA256 challenge with separate roles. The extension never sends the plaintext key. No separate TAP_TOKEN or pairing code is needed.
- Each key registration separately proves key possession. Every read/write is signed with its target key and bound to the current connection, complete request body, timestamp and unique request ID. The extension rejects unsigned, cross-key, cross-connection and repeated requests, so a low-privilege key cannot call another key.
- Each MCP process reads the relay identity from a private control file and holds a time-limited memory lease. Control endpoints reject every Origin header and never disclose their credential to the extension.
- MCP processes share the relay. Closing its original starter leaves other clients connected. A surviving MCP can restart a crashed relay on a tool call or heartbeat.
- After the last normal disconnect, the relay exits after 30 seconds. A killed client first waits up to 20 seconds for lease expiry, then the idle countdown. The extension waits for the next Agent launch and reconnects.
- A different version does not replace an active relay automatically. Close all old MCP instances, wait for relay exit, then launch the update.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| COOKIETAP_KEY | Required | Complete ct_… access key from the extension, supplied in host configuration |
| COOKIETAP_RELAY_PORT | 17877 | Local port; also update the extension's Local relay port |
| COOKIETAP_STATE_DIR | User config directory / CookieTap / mcp | Private control file and SQLite audit directory |
| COOKIETAP_IDLE_TIMEOUT | 30s | No-client shutdown delay, within 1s–1h |

The OS chooses the user config root: `~/Library/Application Support` on macOS, usually `~/.config` on Linux, `%AppData%` on Windows. Control files are `relay-PORT.json` and audit databases `audit-PORT.db`. POSIX directory permissions are 700, control files 600. Do not log or share their contents.

The host persists its configured key. The relay temporarily holds plaintext keys in active lease memory for mutual authentication, never in the control file or audit. Cookies exist only during current requests. Complete returned Cookies may enter the Agent's model context, tool records or provider history; manage retention in that host. See [Privacy](privacy.md).

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Waiting for Agent | Check that MCP is enabled, its executable path and startup errors; try Reconnect |
| MCP key does not match / INVALID_KEY | Use an enabled, unexpired key from this profile with bound policies; allow initial registration to finish |
| Occupied port | Update both COOKIETAP_RELAY_PORT and the extension port; other services are never terminated |
| Another version running | Close old hosts/sessions and wait for automatic relay exit |
| Tool error | Follow the returned code; MCP preserves the same boundaries as HTTP |

For HTTP, Docker and remote use, follow [Deployment](deployment.md) and select **HTTP / remote service**, providing the URL and TAP_TOKEN.
