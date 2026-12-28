# API Reference

[简体中文](../api.md) | English · [Documentation](README.md)

CookieTap exposes a straightforward HTTP JSON API for scripts, backend services, and Agents. The default local base URL is `http://127.0.0.1:8787`; use your HTTPS URL for remote deployments.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/healthz` | None | Readiness and protocol version check |
| `GET` | `/api/v1/status` | Access key | Browser connection and pause state |
| `GET` | `/api/v1/pull` | Access key | Read Cookies matching bound policies |
| `POST` | `/api/v1/set` | Access key | Write a single Cookie under a writable policy |

## Conventions

- **Authentication**: Pass the full `ct_…` access key in `Authorization: Bearer <key>` (not `TAP_TOKEN`, and never via query strings)
- **Browser origin blocking**: Cookie and status endpoints reject direct webpage `fetch` requests carrying an `Origin` header, and all responses disable caching
- **Timestamps**: Cookie expiry uses **Unix seconds**; key expiry and audit timestamps use **Unix milliseconds**
- **Errors**: Errors always return `{"error":{"code":"...","message":"..."}}`. Always branch on `error.code` (unaffected by extension UI language)

> [!NOTE]
> `GET /healthz` needs no credentials and returns `{"ok":true,"service":"CookieTap","protocol":1}`, revealing no browser, key, or Cookie data.

---

## GET /api/v1/pull

Reads matching Cookies live from the browser bound to your key. Without query parameters, every enabled policy bound to the key runs and results are combined. Disabled policies and unauthorized origins are skipped and reported in `policies`.

| Query param | Type | Description |
| --- | --- | --- |
| `policy` | string, optional | Filter by a bound policy ID or name (max 128 chars); omit to run all |

> [!TIP]
> If multiple policies share the same name, filtering by name runs all of them — pass the policy ID for an exact match. Duplicate or unknown query params return `400 INVALID_PARAM`.

### Examples

```sh
# Run all enabled bound policies
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"

# Filter to a single policy by ID or name
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=REPLACE_WITH_POLICY_ID'
```

### Response

```json
{
  "browser": { "id": "browser-id", "alias": "Chrome 147.0.1" },
  "results": [
    {
      "policyId": "policy-id",
      "policyName": "Example session",
      "type": "cookie",
      "name": "session",
      "domain": "app.example.com",
      "path": "/",
      "value": "example-value",
      "expirationDate": null,
      "size": 20,
      "httpOnly": true,
      "secure": true,
      "session": true,
      "hostOnly": true,
      "sameSite": "lax",
      "storeId": "0"
    }
  ],
  "policies": [
    { "policyId": "policy-id", "policyName": "Example session", "status": "ok" }
  ]
}
```

### Fields

| Field | Meaning |
| --- | --- |
| `policyId` / `policyName` | Matched policy ID and display name |
| `type` | `cookie` (raw string) or `json_extract` (JSONPath result) |
| `name` / `domain` / `path` | Original Cookie name, domain, and path |
| `value` | Raw string or single extracted JSON node (preserves JSON type) |
| `expirationDate` | Expiry timestamp in Unix seconds; `null` for session Cookies |
| `size` | UTF-8 byte length of the original name + value (unchanged after JSONPath extraction) |
| `httpOnly` / `secure` | `HttpOnly` and `Secure` flags |
| `session` / `hostOnly` | Session-only and host-only flags |
| `sameSite` | `lax`, `strict`, `no_restriction` (None), or `unspecified` |
| `storeId` | Browser Cookie store ID (default store only) |
| `partitionKey` | Present only on partitioned (CHIPS) Cookies: the top-level site they belong to. Ordinary Cookies are listed first |

**Response notes:**

- No matches returns HTTP 200 with `results: []`; see [Policy Status](#policy-status) for the reason
- `type=cookie` always returns a plain string, even if it looks like JSON
- `type=json_extract` keeps matched array nodes (including `[]`) intact inside a single result's `value`
- `0`, `false`, `""`, `null`, `{}`, and `[]` all count as valid extracted matches
- A Cookie matching multiple policies produces one entry per match rather than overwriting by name
- Identical concurrent reads are deduplicated into a single browser call and immediately released with no caching; each HTTP request is audited separately

### Policy Status

`policies` explains the outcome of each policy in the request with `policyId`, `policyName`, and `status`. It never reveals Cookie names or values, and is omitted when an older extension is connected.

| `status` | Meaning |
| --- | --- |
| `ok` | At least one result returned |
| `no_match` | No Cookie met the conditions; the user may not be logged in |
| `extract_failed` | Cookies were found, but decoding, JSON parsing, or extraction produced no matching value; also returned, with no results for that policy, when JSONPath exceeds its traversal or match limits |
| `not_authorized` | Site access for this policy is not fully granted and nothing was read |
| `disabled` | The policy is disabled |

### Read Errors

| HTTP | `error.code` | Meaning |
| --- | --- | --- |
| `400` | `INVALID_PARAM` | Invalid, duplicate, or unsupported query parameter |
| `401` | `INVALID_KEY` | Missing, unknown, revoked, or expired key (also returned right after a server restart before re-registration) |
| `403` | `POLICY_DENIED` | Requested policy is outside this key's bindings |
| `403` | `ORIGIN_DENIED` | Direct browser webpage request rejected |
| `429` | `BUSY` | Too many concurrent reads for this browser |
| `502` | `EXTENSION_ERROR` / `INVALID_RESPONSE` / `RESULT_LIMIT` | Extension read error, invalid payload, or result limit exceeded |
| `503` | `BROWSER_OFFLINE` | Browser offline after the disconnect grace window |
| `503` | `BROWSER_PAUSED` | Browser is paused |
| `503` | `BROWSER_CHANGED` | Browser state changed mid-read (e.g. paused or policy updated); safe to retry |
| `504` | `PULL_TIMEOUT` | Browser connected but did not reply in time |

---

## GET /api/v1/status

Checks whether the key's browser is online or paused without reading any Cookies.

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/status \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

```json
{
  "online": true,
  "paused": false,
  "browser": {
    "id": "browser-id",
    "alias": "Chrome 147.0.1",
    "state": "online"
  },
  "policies": [
    { "id": "policy-id", "name": "Example session", "type": "cookie", "enabled": true, "allowWrite": false }
  ]
}
```

- `policies` lists the policies bound to this key, for use with the `policy` parameter; match conditions are not included
- `online` and `paused` are independent — a browser can be online and paused at the same time
- `browser.state` is `online`, `reconnecting`, `offline`, or `paused` (`paused` takes precedence)
- Known keys return `200` even when offline; unregistered keys after a server restart return `401`

---

## POST /api/v1/set

Writes a single raw Cookie to the key's browser. Requires `Content-Type: application/json`, and the target policy must have **Allow Cookie writes** turned on under **Advanced**.

### Examples

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/set \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"policyId":"REPLACE_WITH_POLICY_ID","cookie":{"url":"https://app.example.com/","name":"session","value":"new-value","httpOnly":true}}'
```

Full request body:

```json
{
  "policy": "Example session",
  "cookie": {
    "url": "https://app.example.com/",
    "name": "session",
    "value": "new-value",
    "path": "/",
    "httpOnly": true,
    "secure": true,
    "sameSite": "lax",
    "expirationDate": 2000000000
  }
}
```

### Request Fields

| Field | Type | Required / default |
| --- | --- | --- |
| `policyId` / `policy` | string | **Exactly one**. `policyId` takes an ID; `policy` takes an ID or unique name (use ID if names collide) |
| `cookie` | object | Required |
| `cookie.url` | string | Required HTTP(S) URL without credentials, query string, or `#` fragment |
| `cookie.name` | string | Required valid Cookie token name (max 256 bytes) |
| `cookie.value` | string | Required raw string (empty string allowed); no automatic encoding or serialization |
| `cookie.domain` | string | Optional. Omit for a host-only Cookie; provide explicitly for a Domain Cookie |
| `cookie.path` | string | Defaults to `/`; must start with `/` |
| `cookie.secure` | boolean | Defaults to `true` for HTTPS URLs, `false` otherwise |
| `cookie.httpOnly` | boolean | Defaults to `false` |
| `cookie.sameSite` | string | Defaults to `lax`; accepts `lax`, `strict`, `no_restriction`, or `unspecified` |
| `cookie.expirationDate` | number | Optional future Unix timestamp in seconds; omit for a session Cookie |

### Validation & Boundaries

- **Strict input checks**: Request body max 64 KiB; combined name + value max 4096 UTF-8 bytes; unknown fields, query params, non-string values, and control characters / semicolons are rejected
- **Full policy enforcement**: The Cookie must satisfy the policy's domain, path, name, value, JSONPath conditions, and granted browser site permissions
- **Domain scope rules**: Explicit `domain` writes require site permission covering the full target domain (an exact subdomain grant cannot write a parent-domain Cookie). `sameSite: "no_restriction"` requires HTTPS and `secure: true`
- **Scope limits**: Writes one raw Cookie to the default store only — no JSON field patching, deletion, or batch writes

Success returns `{"browser": {...}, "cookie": {...}}` with the actual attributes saved by the browser.

> [!WARNING]
> **Writes are never merged or retried automatically.**
> If a timeout, disconnect, or state change happens after dispatch, the API returns `SET_STATUS_UNKNOWN` (HTTP `504` / `502` / `409`). In that case the Cookie **may have already been written** — call `/api/v1/pull` to verify before retrying.

Additional write error codes:

- `400 INVALID_COOKIE` — invalid Cookie fields or limits exceeded
- `403 POLICY_DENIED` / `HOST_PERMISSION_REQUIRED` — write not enabled, policy unbound, or site permission missing
- `408 REQUEST_CANCELLED` — cancelled before dispatch to the browser (not written)
- `409 BROWSER_CHANGED` — state changed before the extension wrote the Cookie (not written)
- `502 SET_FAILED` — browser failed to save the Cookie
- `404 NOT_FOUND` / `405 METHOD_NOT_ALLOWED` — unknown path or unsupported HTTP method

---

## Matching Rules & Limits

Rules evaluate the Cookie's literal domain, path, name, and raw value. Non-empty rules are combined with `AND`. Domains ignore case; other fields are case sensitive by default and can opt out.

| Mode | Behavior |
| --- | --- |
| `exact` | Matches the entire string |
| `prefix` | Matches strings starting with the pattern |
| `suffix` | Matches strings ending with the pattern |
| `contains` | Matches strings containing the pattern |
| `list` | Equals any one of the listed names, separated by commas or spaces; Cookie names only |
| `site` | Ignores the leading dot and matches the domain plus all subdomains; domains only |
| `host` | Ignores the leading dot and matches that domain only; domains only |
| `regex` | Linear-time RE2 search (use `^` / `$` for full match; backreferences and lookaround are unsupported) |

### JSONPath syntax

Supports a safe subset with no JavaScript execution or eval:

```text
$.data.access_token
$['data']['access.token']
$.tokens[0]
$.tokens[-1]
$.tokens[0,2]
$.tokens[*].value
$.tokens[0:10:2]
$.tokens[::-1]
$..access_token
$.items[?(@.enabled == true && @.score >= 10)].token
$.items[?@.token].token
```

- Filter expressions support `== != < <= > >=`, `&& || !`, parentheses, and existence checks with strict typing (missing fields are not `null`)
- Defaults to URL decoding before JSON parsing; None, Base64 / Base64url, and URL → Base64 are also available
- Decode errors, invalid JSON, or non-matching paths skip that Cookie; hitting traversal or result limits fails the request cleanly rather than returning partial data
- Secondary matching on extracted objects or arrays runs against their compact JSON string

### Limits

- **Per browser**: 128 policies, 256 keys, 64 policies per key, 32 allowed origins per policy
- **Expressions**: 1024 chars per match pattern; JSONPath max 512 chars, 64 steps, 10000 visited nodes
- **Per response**: 1000 results max, 1 MiB extension response JSON limit
- **Server capacity**: 128 browsers, 4096 key metadata entries, 64 concurrent reads per browser
- **Default timeouts**: 3-second disconnect grace window, 5-second read/write timeout (configurable via env vars or CLI flags)

---

## Audit & Connection Guarantees

- Every audit entry records timestamp, key name snapshot, operation (`pull` / `set`), Cookie names, matched policy names, caller IP, status, and latency — **never Cookie values or plaintext keys**
- Key name snapshots survive renaming or deletion
- The server keeps no logs: each record is pushed to the browser extension that owns the key and stored there, so each browser only sees calls that went through it
- Invalid `TAP_TOKEN` stops reconnect retries immediately with an explicit error; network drops retry automatically with exponential backoff
- Connection replacements, policy edits, browser pause, and key revocation all discard stale in-flight results
