# User guide

[简体中文](../user-guide.md) | English · [Documentation](README.md)

## Install and connect

For a local Agent, use [Local MCP](mcp.md): install the npm package, load the extension, create policies and a key, then place that key in the Agent's MCP configuration. The extension defaults to Local MCP without a manually started server or TAP_TOKEN. The startup instructions below cover HTTP scripts, Docker and remote servers.

Source builds require Go 1.27.5+, Node.js 22.12+, npm and Python 3:

```sh
make build
./start.sh
```

Artifacts are in `dist/`; the extension is in `dist/extension`. The startup script listens on `http://127.0.0.1:8787`, prints `TAP_TOKEN`, and stores the token and SQLite audit in `.local/`. Keep the terminal running; Ctrl+C stops it. See [Deployment](deployment.md) for an existing binary or Docker.

Enable developer mode at `chrome://extensions` or `edge://extensions`, select **Load unpacked**, and choose `dist/extension`; alternatively extract the extension ZIP first. After each rebuild, select **Reload** on the browser's extensions page.

The UI starts in Chinese. Open 设置 (Settings) → 语言 (Language) → English; a connection is not required to switch. In **Settings**, select **HTTP / remote service**, enter the server root URL, `TAP_TOKEN` and browser alias, then **Save and connect**. The default alias uses the browser name and version and can be changed. HTTP(S) and WS(S) are accepted; remote servers require HTTPS / WSS, while loopback permits HTTP / WS. Existing configured servers retain this mode.

`TAP_TOKEN` authenticates the extension. The `ct_…` access key created later authenticates HTTP calls from scripts. Invalid tokens show a reason and stop authentication retries; network failures reconnect with backoff.

One browser profile is one independent **browser**. Windows in that profile share extension data; another profile has separate policies, keys and identity.

## Policies

Under **Policies**, choose **New policy** and enter a name. Switching tabs preserves the form.

| Tab | Fields |
| --- | --- |
| Basic | Domain, Cookie name, allowed origins |
| Advanced | Path, Cookie value, JSONPath, decoding, extracted-value matching, Cookie write permission |

Domain, path, name, raw value and extracted value support exact, prefix, suffix, contains and regex matching. Nonempty conditions are ANDed; empty optional conditions are unrestricted. Domains ignore case; other fields are case sensitive by default with a toggle to ignore case.

Domain rules match literal Cookie `domain` metadata, including a possible leading dot. Suffix `.example.com` does not match the literal `example.com`. To cover both, use contains `example.com` and restrict origins to `*://*.example.com/*`, excluding unrelated hosts containing the same text.

### Site permissions

An explicit domain can generate allowed origins automatically and follow domain edits. Manual edits keep the custom scope; **Generate automatically** restores automatic mode. When a keyword or regex cannot identify a host, enter patterns such as `https://app.example.com/*`, one per line or comma separated.

**Save and authorize** opens the browser permission prompt. Declining still saves the policy; grant access later from the list. Both policy scope and actual browser permission must match. Unauthorized scopes are skipped without remotely opening prompts.

### JSONPath

Suppose URL decoding a Cookie yields:

```json
{"tokens":[{"value":"example-a"},{"value":"example-b"}]}
```

- `$.tokens` matches one array node: one result whose `value` contains the whole array.
- `$.tokens[*].value` matches two nodes: two results.
- Without JSONPath, a raw value remains a string even if it looks like JSON.

URL decoding followed by JSON parsing is the default. None, Base64 and URL → Base64 are also available. Decoding failures, invalid JSON and no matching nodes skip that Cookie. See the [supported subset](api.md#safe-jsonpath-subset).

### Test

**Test** reads existing Cookies without requesting additional permissions. Preview keeps the first and last five Unicode characters, masking the middle with `*****`; values of ten characters or fewer are entirely masked. Objects and arrays are serialized first. Editing conditions clears the old preview. Actual API values are unaffected.

## Keys and the first request

Under **Keys**, choose **New key**, enter a name, bind one or more policies and optionally set an expiry. A key belongs to this browser only; results never merge across browsers. Keys are stored locally and masked by default, with show and copy actions. Gateway routes register hashes and necessary metadata only. Local MCP also temporarily holds the configured key in expiring memory leases for mutual authentication.

For local MCP, select **Copy MCP configuration** in the key menu and add it to your host. COOKIETAP_KEY is this access key, and tools cannot override it; see the [MCP guide](mcp.md). The curl examples below use HTTP mode's default port 8787. While the MCP relay is running, Copy curl also supports its actual port.

Choose **Copy curl** from the key menu and run it in a terminal. For a manual call, set `COOKIETAP_KEY` to the complete generated key:

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

Omitting `policy` executes all enabled policies bound to the key. Select one precisely by ID:

```sh
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=REPLACE_WITH_POLICY_ID'
```

`results` is the collection of matches; each `value` is one raw or extracted value. No matches returns HTTP 200 and `results: []`. A Cookie matching multiple policies retains each entry rather than being overwritten by name.

Disabling, deleting or regenerating a key invalidates the previous key immediately. Deleting a policy removes bindings and disables keys bound only to it. Existing logs remain.

## Write a Cookie

Policies are read only by default. Enable **Allow Cookie writes** in **Advanced** to call `POST /api/v1/set`. Each request sets one raw Cookie and must satisfy domain, path, name, value, JSONPath conditions and site permissions.

Reverse-editing JSONPath nodes, deletion, batch writes, arbitrary stores and partitions are not supported. `SET_STATUS_UNKNOWN` means the write may have happened: read before retrying. See [API examples and parameters](api.md#post-apiv1set).

## Pause, logs, settings and About

- **Pause / Resume** affects all keys of this browser and blocks reads and writes. WS and log queries remain available; pause survives restarts. Its button appears only while connected.
- **Logs** is limited to this browser. It shows the key name captured at call time and filters by name substring, status, start time and exclusive end time. Reads and writes are labeled separately; values and plaintext keys are not stored.
- **Settings** switches immediately between 简体中文 and English, defaulting to Chinese. The choice stays in this browser, updates open management pages and popups, and survives reopening. It does not submit connection drafts or reconnect.
- **About** shows version, connection and Cookie access state, server URL, alias, enabled / authorized policy counts, local key count, online registered count and last connection time. Registered count is `—` while offline. It never shows tokens or plaintext keys.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Port occupied | Use `./start.sh --port 8788` and update the extension URL |
| TAP_TOKEN incorrect or invalidated | Check the server token and save again; see Deployment for rotation |
| Cannot connect / incompatible service | Check URL, port and process; health must report `service: CookieTap`, `protocol: 1` |
| No matches | Check existing Cookies, permissions, domain leading dots, case, JSONPath and decoding |
| INVALID_KEY | Check the complete key, enabled state and expiry; after server restart wait for registration |
| BROWSER_PAUSED | Resume the browser associated with that key; another browser cannot resume it |
| Updates not visible | Reload the extension and page; load the newest `dist/extension` |
| Webpage fetch denied | HTTP APIs target scripts and agents and reject requests with an Origin header |

Only the default non-partitioned Cookie store in a normal context is used. Incognito profiles and CHIPS partitions are not enumerated. Import/export, automatic sync and LocalStorage / SessionStorage are outside the current feature set.
