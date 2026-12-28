# User Guide

[简体中文](../user-guide.md) | English · [Documentation](README.md)

This guide walks you through setting up CookieTap, configuring policies and keys, testing rules safely, and fixing common issues.

## Choose a Connection Mode

Pick the mode that fits how you work:

| Setup | Recommended mode | Next step |
| --- | --- | --- |
| AI Agent and browser on the same machine | **Local MCP** (default) | [Local MCP guide](mcp.md) |
| HTTP scripts, standalone server / Docker, or remote access | **HTTP / remote service** | [Deployment](deployment.md) |

> [!TIP]
> Each browser profile acts as its own independent "browser" in CookieTap. Windows in the same profile share policies and keys; separate profiles stay completely isolated.

### Option 1: Local MCP (Recommended)

After installing `cookie-tap` (`npm install -g cookie-tap`) and the [Chrome Web Store extension](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn) (works on Chrome and Edge), keep the default **Local MCP** mode:

1. Create a policy under **Policies** and grant access to the target site
2. Create an access key under **Keys** and bind your policy
3. Click **Copy MCP configuration** next to the key, paste it into your Agent's MCP settings, and reload

See the [Local MCP guide](mcp.md) for full details and tools.

### Option 2: HTTP / Remote Service

If you want to call CookieTap from `curl`, scripts, or another machine, start the prebuilt server binary (or Docker — see [Deployment](deployment.md)):

1. Download the `cookietap` binary for your platform from [GitHub Releases](https://github.com/mokeyjay/CookieTap/releases)
2. Generate a `TAP_TOKEN` and start the server (listens on `http://127.0.0.1:8787` by default):

```sh
./cookietap token
TAP_TOKEN='REPLACE_WITH_GENERATED_TOKEN' ./cookietap
```

3. Install the extension from the **[Chrome Web Store](https://chromewebstore.google.com/detail/cookietap/fhejijcjnmclmkpmgcbndijchdhebafn)** (Chrome & Edge)
4. Open **Settings** (to switch the UI to English: `设置` → `语言` → `English`), choose **HTTP / remote service**, enter your server root URL, `TAP_TOKEN`, and browser alias, then click **Save and connect**

> [!NOTE]
> - Remote servers must use `HTTPS / WSS`; local loopback (`127.0.0.1` / `localhost`) allows `HTTP / WS`.
> - Don't mix up the two credentials: `TAP_TOKEN` connects the extension to your HTTP server, while `ct_…` access keys (created under **Keys**) authenticate API calls.
> - If `TAP_TOKEN` is wrong, the extension reports an error and stops retrying until corrected; for network drops, it reconnects automatically.

---

## Configuring Policies

A policy decides which Cookies your Agent can read. Under **Policies**, click **New policy** and fill in your conditions; the side panel shows what your Agent will be able to access once you save. Switching between the **Basic** and **Advanced** tabs preserves everything you've typed.

| Tab | Fields |
| --- | --- |
| **Basic** | Domain, Cookie name, Allowed origins |
| **Advanced** | Excluded Cookie names, Path, Cookie value, JSONPath extraction, Decoding, Extracted value filter, Allow Cookie writes |

### Matching Tips

- **Domain**: Defaults to **Site and subdomains** — `example.com` covers itself and every subdomain. Choose **This domain only** to leave subdomains out. You can paste a full URL; the domain is extracted for you
- **Cookie name**: Defaults to **Any of**, which accepts several comma-separated names. Leave it blank to return **every** Cookie within the site scope
- **Exclude Cookie names**: Found under **Advanced**; it only narrows the current policy. If the key is bound to another policy matching that Cookie, it is still returned
- **Other modes**: Domain, path, Cookie name, raw value, and extracted value also support **Contains**, **Starts with**, **Ends with**, **Exact**, and **Regex**
- **Combined rules**: All filled fields must match (`AND`); leave optional fields blank to match anything
- **Case sensitivity**: Domain matching always ignores case; other fields are case sensitive by default and can be toggled off

### Picking Cookies from the Browser

No need to look up Cookie names in DevTools:

1. Open the target site, click the extension icon, then **New policy for …** — the domain is filled in for you
2. Login Cookies often live on the parent domain; click **Widen to parent domain** if you need them
3. Click **Pick from browser**, grant access, and tick the Cookies you want; click the button again to hide the list. The list shows names and domains only, never values

> [!NOTE]
> For domains, **Contains**, **Starts with**, **Ends with**, **Exact**, and **Regex** match the literal Cookie domain, including any leading dot: **Ends with** `.example.com` does not match a Cookie whose domain is `example.com`. Existing policies keep these modes and behave as before; prefer **Site and subdomains** for new ones.

### Site Permissions

- Entering a full domain automatically fills **Allowed origins** and keeps it in sync
- Manual edits are preserved; click **Generate automatically** to restore auto-sync
- If you match by keyword or regex, enter explicit origins yourself (e.g. `https://app.example.com/*`), separated by new lines or commas

Clicking **Save and authorize** triggers the browser's native site permission prompt. Even if you decline, the policy is saved and you can click **Authorize** later from the list.

> [!NOTE]
> Both the policy's allowed origins and the browser's granted permissions must cover a Cookie. Unauthorized sites are silently skipped — CookieTap never triggers remote permission popups.

### Extracting Fields with JSONPath

Many sites pack a JSON blob inside a single Cookie. For example, after URL decoding:

```json
{"tokens":[{"value":"example-a"},{"value":"example-b"}]}
```

- `$.tokens` matches the array itself → **1 result**, whose `value` is the full array
- `$.tokens[*].value` matches both elements → **2 results**
- With JSONPath disabled, raw Cookie values always come back as plain strings even if they look like JSON

By default, CookieTap runs **URL decoding** before parsing JSON; you can also choose **None**, **Base64**, or **URL → Base64**. Cookies that fail to decode, contain invalid JSON, or match no nodes are skipped. See [API reference · JSONPath syntax](api.md#jsonpath-syntax) for supported expressions.

### Testing Before You Save

No policy name is needed yet: click **Test** to run your current form rules against this browser's existing Cookies (the browser asks for site access first if it has not been granted):

- Previews mask values in the background: only the **first and last 5 characters** are shown with `*****` in between (values of 10 characters or fewer are fully masked)
- With no results, it tells you whether no Cookie was found or a field could not be extracted
- Editing any rule clears stale preview results; real API / MCP calls always return the full unmasked value

---

## Creating Keys & Making Your First Request

Under **Keys**, click **New key**, give it a descriptive name, bind one or more policies, and optionally set an expiry date.

- With many policies, search by name, domain, or Cookie, or turn on **Selected only** to review. Policies already bound are listed first
- Each key works only for this browser profile and stays hidden by default; you can reveal, copy, disable, regenerate, or delete it anytime
- Disabling, deleting, or regenerating a key invalidates the previous key **immediately**
- Deleting a policy unbinds it from all keys and disables any key bound only to it; past logs are preserved

### Try a Request

- **Local MCP**: Click **Copy MCP configuration** next to the key and paste it into your Agent — see the [Local MCP guide](mcp.md)
- **HTTP / scripts**: Click **Copy curl** next to the key, then run it in your terminal (with Local MCP it is in the key's action menu and targets the active relay port)

Manual `curl` example (set `COOKIETAP_KEY` to your full generated key):

```sh
# Run all enabled policies bound to this key
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"

# Filter to a specific policy by ID
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=REPLACE_WITH_POLICY_ID'
```

`results` holds all matched entries; when nothing matches, the API returns HTTP 200 with `results: []` and the reason in `policies` ([Policy Status](api.md#policy-status)). If the same Cookie matches multiple policies, each match is returned separately rather than overwriting by name.

---

## Allowing Cookie Writes

Policies are **read-only by default**. When an Agent or script really needs to set a Cookie:

1. Edit the policy, set a **Cookie name**, then open the **Advanced** tab and turn on **Allow Cookie writes**
2. Call `POST /api/v1/set` or the MCP `set_cookie` tool

Write access belongs to the policy, so **every key bound to it gains write access**; the editor lists those keys before you save.

A few things to keep in mind:

- Each call sets a single raw Cookie and must satisfy every rule on the policy (domain, path, name, value, JSONPath conditions, and site permissions)
- Patching a field inside JSON, deleting Cookies, and batch writes are not supported
- If a write returns `SET_STATUS_UNKNOWN`, the browser may have already saved it — **read to confirm before retrying**

See [API reference · POST /api/v1/set](api.md#post-apiv1set) for full fields and examples.

---

## Everyday Controls

| Control | What it does |
| --- | --- |
| **Pause / Resume** | Blocks all reads and writes for every key in this browser while keeping logs viewable; persists across restarts. Also available while disconnected, for example to pause before starting an Agent |
| **Logs** | Lists reads and writes for this browser, filterable by key name, status, and time range (start inclusive, end exclusive), and shows whether each call came through Local MCP or a remote service. Logs are stored in the extension, so they stay viewable after switching connection modes or when no relay is running. Up to 1000 entries are kept by default (adjust in **Settings → Maximum log entries**); the oldest entries are deleted first. Never stores Cookie values or plaintext keys |
| **Settings** | Switch connection mode, port / server URL, browser alias, and language (Simplified Chinese / English updates live without reconnecting) |
| **About** | Shows version, connection & access status, endpoint, policy/key counts, and last connected time |

---

## Troubleshooting

| Problem | What to try |
| --- | --- |
| Port already in use | Start on another port with `--port 8788` and update the URL in Settings |
| `TAP_TOKEN` invalid or expired | Check the server's current token and reconnect; see [Deployment](deployment.md) for rotation |
| Cannot connect / incompatible server | Verify URL, port, and server status; `/healthz` should identify `CookieTap` |
| Empty results (no matches) | Check that the Cookie exists, the site is authorized, leading dots in domains, case sensitivity, JSONPath, and decoding |
| `INVALID_KEY` | Verify the full key, enabled toggle, and expiry; wait a few seconds after a server restart for re-registration |
| `BROWSER_CHANGED` | A policy, key, or connection changed mid-read. Just request again; the key is still valid |
| `BROWSER_PAUSED` | Click **Resume** in the browser tied to that key |
| Manually loaded extension not updating | Click **Reload** on your browser's extensions page |
| Webpage `fetch` rejected | HTTP APIs are for scripts and Agents only and reject browser requests carrying an `Origin` header |

> [!NOTE]
> CookieTap works with your normal browsing profile's default Cookie store only. CHIPS partitioned Cookies can be read but not written. Incognito windows, config import/export, cloud sync, and LocalStorage / SessionStorage are outside the current scope. To compile the extension or server yourself, see [Build from source](build-from-source.md).
