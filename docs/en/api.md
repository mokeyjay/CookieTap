# API reference

[简体中文](../api.md) | English · [Documentation](README.md)

The default base URL is `http://127.0.0.1:8787`; use your HTTPS deployment URL for remote access. APIs target terminal scripts, services and agents rather than fetch from ordinary webpages. Cookie expiry is in Unix **seconds**; audit and key expiry timestamps use Unix **milliseconds**.

| Method | Path | Authentication | Purpose |
| --- | --- | --- | --- |
| GET | /healthz | None | Readiness and protocol check |
| GET | /api/v1/status | Access key | Browser connection and pause state |
| GET | /api/v1/pull | Access key | Read under bound policies |
| POST | /api/v1/set | Access key | Set one Cookie under an explicitly writable policy |

## Credentials and access

The extension authenticates WS with TAP_TOKEN in the first frame. HTTP clients use a generated access key exclusively in `Authorization: Bearer <key>`, never query parameters. All responses disable caching; errors do not echo credentials or Cookie values. Cookie/status APIs reject any Origin header. Normal server-side scripts do not send one.

`COOKIETAP_KEY` in examples means the complete `ct_…` access key, not TAP_TOKEN. Requests and responses are JSON. UI language does not change protocol fields, error codes or server error messages; branch on `error.code`.

`GET /healthz` needs no credential and returns `{"ok":true,"service":"CookieTap","protocol":1}`. It reveals no browser, key or Cookie metadata. Only this endpoint permits a valid extension Origin for cross-origin readiness checks; ordinary webpage Origins remain denied.

## GET /api/v1/pull

Without `policy`, all enabled policies bound to the key execute and their matching entries are combined. Disabled policies and unauthorized site scopes are skipped. `policy` selects by bound policy ID or name. Multiple policies with the same name all match that name; use an ID for exact selection. No browser or output-format selector exists.

| Query | Type | Rule |
| --- | --- | --- |
| policy | Optional string | One ID or name, at most 128 characters; empty means no filter |

Repeated `policy` or other query parameters return `400 INVALID_PARAM`.

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

URL-encode a selector:

```sh
curl --fail-with-body --get http://127.0.0.1:8787/api/v1/pull \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  --data-urlencode 'policy=REPLACE_WITH_POLICY_ID'
```

Success always contains `browser` and a `results` array:

```json
{
  "browser": { "id": "browser-id", "alias": "Chrome 147.0.1" },
  "results": [{
    "policyId": "policy-id", "policyName": "Example session", "type": "cookie",
    "name": "session", "domain": "app.example.com", "path": "/", "value": "example-value",
    "expirationDate": null, "size": 20, "httpOnly": true, "secure": true,
    "session": true, "hostOnly": true, "sameSite": "lax", "storeId": "0"
  }]
}
```

| Field | Meaning |
| --- | --- |
| policyId / policyName | Matching policy identity and display name |
| type | cookie or json_extract |
| name / domain / path | Original Cookie metadata |
| value | One raw string or one extracted JSON node |
| expirationDate | Unix seconds; null for a session Cookie |
| size | UTF-8 bytes of the original name plus value, excluding attributes and HTTP headers; unchanged after JSONPath extraction |
| httpOnly / secure | HttpOnly and Secure flags |
| session / hostOnly | Session-only and host-only flags |
| sameSite | lax / strict / no_restriction (None) / unspecified |
| storeId | Browser Cookie store identifier, when available |

Attributes follow the [Chrome Cookie API](https://developer.chrome.com/docs/extensions/reference/api/cookies). Only the default non-partitioned store is used.

- `type=cookie`: the raw value is a string, even if it looks like JSON.
- `type=json_extract`: preserve the matched node's JSON type.
- One array or object node is one result; its `value` is not flattened, including an empty array.
- Multiple nodes, Cookies or policies produce separate entries, even for the same Cookie name. Identify sources by policyId, domain and path.
- No match returns HTTP 200 with `results: []`.
- Zero, false, empty string, null, empty object and empty array are valid extracted values.

Identical in-flight reads for the same key, filter, connection and state generation share a Singleflight operation. Completion releases the result: this is not a Cookie cache. Every HTTP call is audited separately.

### Read errors

The error envelope is `{"error":{"code":"...","message":"..."}}`.

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | INVALID_PARAM | Unsupported, duplicate or invalid query parameter |
| 401 | INVALID_KEY | Missing, unknown, revoked or expired key; also not yet registered after server restart |
| 403 | POLICY_DENIED | Policy outside the key's scope |
| 403 | ORIGIN_DENIED | Direct webpage request |
| 429 | BUSY | Too many in-flight requests for the browser |
| 500 | AUDIT_ERROR | Audit failed; unaudited Cookie results are withheld |
| 502 | EXTENSION_ERROR / INVALID_RESPONSE / RESULT_LIMIT | Extension failure, invalid response or excessive results |
| 503 | BROWSER_OFFLINE | Offline after the disconnect grace window |
| 503 | BROWSER_PAUSED | Paused; no grace wait |
| 503 | BROWSER_CHANGED | State generation changed during a read; old results discarded, caller may request again |
| 504 | PULL_TIMEOUT | Connected browser did not respond in time |

## GET /api/v1/status

Use the same access key. `online` means authenticated and registered; `paused` is independent, so a browser may be online and paused. A known offline key returns 200; an unregistered key after server restart returns 401. Status does not read Cookies.

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/status \
  -H "Authorization: Bearer $COOKIETAP_KEY"
```

```json
{"online":true,"paused":false,"browser":{"id":"browser-id","alias":"Chrome 147.0.1","state":"online"}}
```

`browser.state` is online, reconnecting, offline or paused. Paused takes precedence in this string; the online boolean still reflects the connection separately.

## POST /api/v1/set

Use the same Bearer key and `Content-Type: application/json` to set one Cookie:

```sh
curl --fail-with-body http://127.0.0.1:8787/api/v1/set \
  -H "Authorization: Bearer $COOKIETAP_KEY" \
  -H 'Content-Type: application/json' \
  --data '{"policyId":"REPLACE_WITH_POLICY_ID","cookie":{"url":"https://app.example.com/","name":"session","value":"new-value","httpOnly":true}}'
```

```json
{
  "policy": "Example session",
  "cookie": {
    "url": "https://app.example.com/", "name": "session", "value": "new-value",
    "path": "/", "httpOnly": true, "secure": true, "sameSite": "lax", "expirationDate": 2000000000
  }
}
```

| JSON field | Type | Required / default |
| --- | --- | --- |
| policyId / policy | string | Exactly one; policyId is an ID, policy is an ID or unique name |
| cookie | object | Required |
| cookie.url | string | Required HTTP(S) URL, without credentials, query or fragment |
| cookie.name | string | Required Cookie token name, at most 256 bytes |
| cookie.value | string | Required raw string; empty permitted; no implicit serialization or encoding |
| cookie.domain | string | Optional; omitted creates host-only, explicit creates a Domain Cookie |
| cookie.path | string | Defaults to /, must start with / |
| cookie.secure | boolean | Defaults to whether URL is HTTPS |
| cookie.httpOnly | boolean | Defaults to false |
| cookie.sameSite | string | Defaults to lax; lax / strict / no_restriction / unspecified |
| cookie.expirationDate | number | Optional future Unix seconds; omission creates a session Cookie |

Unknown JSON fields, query parameters, multiple JSON documents, null / non-string cookie.value, forbidden control characters and semicolons are rejected. The request limit is 64 KiB; name and value together must not exceed 4096 UTF-8 bytes. Arbitrary storeId and partitionKey are unsupported.

Enable **Allow Cookie writes** in the policy's **Advanced** tab first. The policy must be bound, enabled and match domain, path, name, raw value, JSONPath / extracted-value conditions and existing permissions. Pause, expiry or revocation blocks writes. Duplicate names require an explicit ID; fill only one selector.

An omitted domain creates host-only. An explicit domain requires permission covering the entire Cookie domain; exact access to one subhost cannot authorize a parent-domain Cookie. SameSite None (`no_restriction`) requires HTTPS and Secure. The API sets raw strings, never reverse-edits a JSONPath node, and does not delete Cookies. Browser expiry limits may affect the actual returned attributes.

Success is `{"browser":{...},"cookie":{"name":"session","value":"new-value","domain":"app.example.com","path":"/",...}}`. The cookie object includes the actual value and the same attributes listed for Pull.

Additional errors: `400 INVALID_COOKIE`, `403 POLICY_DENIED / HOST_PERMISSION_REQUIRED`, `502 SET_FAILED`. Writes are not merged or automatically resent. After dispatch, timeout, disconnect or state change may return `SET_STATUS_UNKNOWN` with 504 / 502 / 409: the write may have happened, so Pull before retrying. `500 AUDIT_ERROR` also requires checking actual state. Audit stores operation and Cookie names, never values.

Cancellation before dispatch may return `408 REQUEST_CANCELLED`; a state change detected by the extension before writing may return `409 BROWSER_CHANGED`. These differ from an uncertain dispatched write. Unsupported methods return `405 METHOD_NOT_ALLOWED`; unknown paths return `404 NOT_FOUND`.

## Matching rules

Rules match Cookie metadata directly: domain, path, name and raw value. Nonempty conditions are ANDed and short-circuited. JSONPath runs after base matching, with an optional extracted-value rule using the same operators.

| Mode | Meaning |
| --- | --- |
| exact | Entire string equal |
| prefix | Starts with the pattern |
| suffix | Ends with the pattern |
| contains | Contains the keyword |
| regex | RE2 search; add ^ / $ for full matching |

Domains ignore case; other rules default to case sensitive and can opt out. RE2JS does not support backreferences or unsupported assertion extensions. A literal suffix `.example.com` does not match `example.com`; this is metadata matching, not URL applicability inference.

### Safe JSONPath subset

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

Supports ==, !=, <, <=, >, >=, &&, ||, !, grouping and path-existence filters without implicit type conversion. Missing fields are distinct from JSON null. JavaScript functions, script arithmetic, eval, remote code and JSONPath function extensions are unsupported; this is not a full RFC 9535 implementation.

Default decoding is URL then JSON parsing; None, Base64/Base64url and URL then Base64 are optional. Failed decoding, invalid JSON or no node skips that Cookie. Traversal or result limits fail the whole operation without truncating partial credentials. Objects and arrays use compact JSON for secondary value matching.

### Limits

- 128 local policies, 256 keys per browser, 64 policies per key, 32 allowed origins per policy.
- Patterns: 1024 characters; JSONPath: 512 characters, 64 steps and 10000 visited nodes.
- 1000 results; extension result JSON up to 1 MiB; server WS frames up to 2 MiB.
- Server: 128 browsers, 4096 key metadata entries, 64 distinct in-flight Pulls per browser.
- Disconnect grace defaults to 3 seconds from disconnection; Pull timeout defaults to 5 seconds. Environment / CLI can change them.

## Audit protocol

The extension queries its authenticated WS with `audit.query`: keyName substring, status, time `[from,to)`, offset and limit up to 200. The internal protocol retains keyHashes filters. Browser scope always comes from the authenticated connection; another browserId in the request is ignored.

keyName is captured at call time and survives renaming or deletion. UI shows names without exposing/copying hashes; older unnamed entries show Historical key. operation is pull or set; older missing operations display as reads.

Authentication failure sends auth.err / INVALID_TAP_TOKEN and closes with WS 1008 / INVALID_TAP_TOKEN. The extension stops retrying until corrected. Network retries use exponential backoff. Connection replacement, policy changes, pause and revocation prevent delivery of old results.
