# Local MCP Guide

[简体中文](../mcp.md) | English · [Documentation](README.md)

To let local AI Agents such as Cursor or Claude Code read and write browser Cookies directly, use **Local MCP**: install `cookie-tap` and the browser extension, paste the config into your Agent, and you're ready.

## Installation

### 1. Install the MCP CLI

Requires Node.js 22+:

```sh
npm install -g cookie-tap
cookie-tap --version
```

### 2. Install the Browser Extension

- **Recommended**: Install from the **[Chrome Web Store](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** (works on both Chrome and Edge, with automatic updates)
- **Manual install**: Download and unzip the extension archive from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases), enable **Developer mode** at `chrome://extensions` or `edge://extensions`, and click **Load unpacked** on the extracted folder

---

## Connect Your Agent

1. Open the extension and make sure **Settings → Connection mode** is set to **Local MCP** (default for fresh installs; switch manually if you previously used an HTTP server)
2. Create a policy with site access under **Policies**, then create an access key bound to it under **Keys**
3. Click **Copy MCP configuration** next to the key, paste it into your Agent's MCP settings, and reload

For manual configuration, use this format:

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

Once your Agent reloads MCP, the extension connects automatically within seconds (or click **Reconnect** in Settings right away).

> [!TIP]
> Desktop GUI apps sometimes don't inherit your shell `PATH`. If your client can't find `cookie-tap`, replace `command` with the full path from `which cookie-tap` (`where cookie-tap` on Windows).

> [!IMPORTANT]
> **MCP must run on the same computer as your browser.**
> Cloud Agents, SSH sessions, containers, and WSL usually have separate loopback networks. For those setups, use the HTTP / remote service mode in [Deployment](deployment.md).

**Using multiple Agents:**
Each MCP instance is locked to the single key in its config — tool calls cannot switch keys or widen scope. Give each Agent its own key so you can manage policies, expiry, and revocation independently. Restart the MCP instance after changing its key.

---

## Available MCP Tools

| Tool | Parameters & behavior |
| --- | --- |
| `get_status` | No arguments. Returns online and paused status for the key's browser, plus the available policies |
| `pull_cookies` | Optional `policy` (bound policy ID or name). Omit to run all enabled bound policies; `policies` in the response explains each outcome ([Policy Status](api.md#policy-status)) |
| `set_cookie` | Either `policyId` or `policy`, plus a `cookie` object. Requires write permission on that policy |

**Read example:**

```json
{"policy": "REPLACE_WITH_POLICY_ID_OR_NAME"}
```

**Write example:**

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

Read results use the same `browser` + `results` structure as the HTTP API (returned as both text and structured content). Array nodes stay intact inside a single result's `value`. See the [API reference](api.md) for full Cookie attributes, write fields, and limits.

> [!WARNING]
> Writes are never retried automatically. If `set_cookie` returns `SET_STATUS_UNKNOWN`, the browser may have already saved the Cookie — call `pull_cookies` first to verify before retrying.

---

## How It Connects & Shuts Down

- **One shared local relay**: Multiple Agents share a single local relay (listening on `127.0.0.1:17877` by default). Closing the first Agent doesn't drop other active sessions, and if the relay ever crashes, a running session restarts it automatically on the next call.
- **Mutual key verification**: The extension and local relay mutually verify possession of your access key without sending the plaintext key over the wire. Every read/write request is individually signed for its target key, so a low-privilege key cannot impersonate another key.
- **Automatic idle exit**: Once all MCP sessions close normally, the relay shuts down automatically after 30 seconds of idle time — no permanent background daemon left behind.
- **Version isolation**: Different versions never share a relay. An idle old relay steps aside automatically; if old Agent sessions still use it, the new version takes over once they close.

> [!NOTE]
> Your Agent host stores `COOKIETAP_KEY` in its MCP config. The relay holds it in memory only while active and never writes keys or Cookie values to disk or audit logs. Keep in mind that Cookies returned to an Agent may enter model context and conversation history — manage retention in your Agent host. See [Privacy](privacy.md).

---

## Upgrading

1. Close all Agents using CookieTap
2. Upgrade and verify the version:

```sh
npm update -g cookie-tap
cookie-tap --version
```

3. Restart your Agent. Extensions installed from the Chrome Web Store update automatically; manually loaded builds need to be replaced and reloaded on the extensions page.

---

## Environment Variables

Defaults work for almost everyone, but you can override them in your MCP `env` block:

| Variable | Default | Purpose |
| --- | --- | --- |
| `COOKIETAP_KEY` | Required | Complete `ct_…` access key from the extension |
| `COOKIETAP_RELAY_PORT` | `17877` | Local relay port (update **Local relay port** in extension Settings to match) |
| `COOKIETAP_STATE_DIR` | OS user config dir / `CookieTap/mcp` | Directory for the relay state file (call logs live in the browser extension) |
| `COOKIETAP_IDLE_TIMEOUT` | `30s` | Wait time before exiting after the last client closes (`1s`–`1h`) |

The default config directory depends on your OS: `~/Library/Application Support` on macOS, usually `~/.config` on Linux, and `%AppData%` on Windows. Permissions are locked down to your user account — don't paste state files into logs or share them.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Stuck on "Waiting for Agent" | Check that CookieTap MCP is enabled in your host, the command path is valid, and there are no startup errors; then click **Reconnect** |
| "MCP key mismatch" or `INVALID_KEY` | Confirm the key belongs to this browser profile, is enabled, unexpired, and bound to a policy; right after the Agent starts, calls wait up to 15 seconds for the extension, so if it still fails check that the browser is open |
| Port already in use | Change both `COOKIETAP_RELAY_PORT` and the extension's **Local relay port** |
| Another version is running | Close all old Agent sessions; the new version takes over automatically without reloading MCP. When upgrading from 0.1.x this can take about 30 seconds |
| Tool call fails | Check the returned error code — MCP enforces the exact same policy and permission rules as HTTP |

> Prefer building from source? See [Build from source](build-from-source.md).
