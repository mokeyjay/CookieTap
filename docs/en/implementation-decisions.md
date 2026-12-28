# Implementation Decisions

[简体中文](../implementation-decisions.md) | English · [Documentation](README.md)

A concise record of key design trade-offs made while building CookieTap. Older dated entries capture historical context; for current behavior, see the [User guide](user-guide.md) and [API reference](api.md).

---

## Core Architecture & Boundaries

### Tech Stack
- **Server**: Go standard library HTTP and WebSocket — compiles to a static binary with no CGO and runs in a minimal scratch Docker image
- **Extension**: TypeScript, React, Vite, shadcn/ui, and Tailwind CSS on Manifest V3 for Chrome / Edge 116+

### Model & Semantics
- **Profile-level isolation**: One browser profile equals one independent browser instance; each access key belongs to one browser and binds one or more policies
- **Literal metadata matching**: Domain, path, and name match the Cookie's literal fields (domains ignore case; the site and single-domain modes ignore leading dots, other modes match literally, and site applicability is never guessed)
- **Consistent response shape**: Reads always return browser info plus a `results` list; extracted array nodes stay inside one entry rather than flattening, and raw JSON-like Cookies stay plain strings
- **Read-only by default**: Writes require explicit opt-in per policy, accept one raw Cookie at a time, never reverse-edit JSONPath nodes, never delete or batch-write, and never auto-retry
- **Intentionally out of scope**: Incognito profiles, writing partitioned Cookies, LocalStorage / SessionStorage, and config import/export have no half-finished entries

### Security & Resource Limits
- **Safe regex & JSONPath**: Regular expressions use a linear-time engine to prevent backtracking stalls; JSONPath uses a local parser with zero JavaScript evaluation
- **On-demand permissions**: Production builds declare no fixed host permissions — permissions are requested per site when saving a policy, and every read/write checks both policy scope and actual browser grants
- **Abuse & leak guards**: Direct webpage HTTP calls are rejected; explicit caps bound policies, keys, results, payload size, and concurrent reads, failing clearly instead of truncating credentials
- **Stale results discarded**: Pausing, key revocation, policy edits, or connection swaps discard any in-flight responses immediately
- **Value-free auditing**: Audit logs record metadata and key name snapshots only — never Cookie values or plaintext keys. Caller IP records the direct TCP peer without blindly trusting proxy headers

---

## Changelog of Key Decisions

### 2026-11-29 · UI, Permissions & Ergonomics
- **Clean light UI**: Management dashboard and popup use a consistent neutral light theme without promotional clutter; all functional icons come from `lucide-react`
- **Sidebar & quick pause**: Collapsed sidebar hides labels cleanly while keeping the version visible; header and popup share a prominent **Pause / Resume** control, and saving settings preserves pause state
- **Basic / Advanced tabs & masked previews**: Policy forms split basic and advanced options while keeping form state across tabs; **Test** masks values in the background (first and last 5 chars, fully masked if 10 or fewer) before sending to the UI
- **Optional permissions & auto-inferred origins**: Full domains auto-populate allowed origins and stay in sync unless edited manually; the manifest declares wildcard optional host permissions so auto-generated `*://host/*` requests work while still prompting per site
- **Human-readable key names in logs**: Logs snapshot key names at request time so history stays readable after renaming or deletion, without displaying raw key hashes
- **Connection diagnostics & port flags**: Extension probes `/healthz` before opening WebSockets to keep cold starts clean; invalid `TAP_TOKEN` halts retries immediately; added `./start.sh` and `--port` / `-p` flags
- **Policy-scoped Cookie writes**: Added `POST /api/v1/set` enforcing all policy rules, site grants, and pause checks, requiring callers to verify state on uncertain timeouts/disconnects
- **Multi-policy reads & full Cookie attributes**: Omitting a filter runs all enabled bound policies and returns full attributes (expiry, UTF-8 size, HttpOnly, Secure, SameSite, etc.)
- **Single version source & bilingual UI/docs**: Root `version.json` drives every build artifact; added the **About** page, instant Chinese / English switching without reconnecting, and automated bilingual doc verification

### 2026-12-03 · Local MCP & Shared Local Relay
- **Local-first default**: Fresh installs default to **Local MCP** (existing HTTP / remote configs keep their mode), exposing an official Go SDK stdio MCP server
- **Scoped access keys preserved**: Each MCP instance receives one `COOKIETAP_KEY` via host env vars — tools (`get_status`, `pull_cookies`, `set_cookie`) cannot override the key or widen scope
- **Zero-dependency npm distribution**: Prebuilt native binaries for six platforms ship inside the package with a tiny Node launcher — no background login services and no runtime downloads
- **Shared relay & auto-shutdown**: Multiple local Agents share one loopback relay on `127.0.0.1`; closing the first Agent keeps other sessions alive, crashes recover automatically, and the relay exits after 30 seconds once all clients disconnect
- **Mutual key auth without `TAP_TOKEN`**: Extension and relay mutually verify key possession via random challenges without transmitting plaintext keys, and every read/write is individually signed per key to block cross-key impersonation

### 2026-12-04 · Unified Package & Command Naming
- Unified the npm package, CLI command, launcher, and copied MCP config under `cookie-tap` (replacing `cookietap-mcp`) while preserving full compatibility with existing keys, protocols, and state directories

### 2026-12-16 · Call Logs Stored in the Extension
- **Logs follow the browser**: Neither the local relay nor the remote server stores logs anymore. After each call, the record is pushed to the matching browser extension and stored in its local IndexedDB, so Local MCP and remote calls share one history that survives mode switches, idle relay shutdowns, and server restarts
- **Adjustable limit**: Settings adds "Maximum log entries" (1000 by default); the oldest entries are deleted first once the limit is reached
- **Lighter server**: Removed the SQLite dependency and `TAP_AUDIT_DB` / `--audit-db` (still accepted but ignored); the server only prints value-free call summaries to its standard log

### 2026-12-25 · Easier Policies, Explainable Results
- **Site matching**: Added **Site and subdomains** (the default) and **This domain only**, both ignoring leading dots. The literal match modes remain, so existing policies behave as before
- **Multiple and excluded names**: A policy can list several Cookie names (any one matches) and exclude names. Arbitrary nested AND/OR/NOT is intentionally left out: a policy is an authorization boundary and must be readable at a glance
- **Reasons for empty results**: Reads include a status for each policy, and `get_status` lists the available policies, so Agents no longer have to guess
- **Visible write impact**: The UI requires a Cookie name on writable policies and lists the keys that will gain write access before saving
- **Create from the browser**: Added the `activeTab` permission, used only to get the current site's domain when the popup is opened. The picker shows Cookie names and domains only
- **Partitioned Cookies**: Reads include CHIPS Cookies, marked by `partitionKey`; writes still target ordinary Cookies only
- **Redesigned interface**: The neutral theme now uses the logo’s blue as its accent (still light only). Policies and keys are now lists instead of tables, with a one-line description of the site scope and Cookies
- **Self-explanatory form**: A ? icon next to the title explains what a policy does, each match mode describes itself as you type, and a side panel sums up what the Agent will be able to access. A warning appears when no name is set and all Cookies would be returned

### 2026-12-28 · Status hints and smoother upgrades
- **Icon shows problems**: Replaced the toolbar text badge; the icon's blue dot turns red when something needs attention. Waiting for an Agent and key mismatch in local mode stay blue, since the Agent may simply be using another browser
- **Pause anytime**: Pause / Resume no longer depends on the connection, so access can be closed before starting an Agent (replaces the connected-only behavior from 2026-11-29)
- **Old relay steps aside**: A newer MCP asks an idle relay of another version to exit at once; if old sessions still use it, the new MCP stays running and takes over once they close
- **More accurate errors**: Editing a policy mid-read returns the retryable `BROWSER_CHANGED` instead of `INVALID_KEY`; a JSONPath limit in one policy no longer fails the key's other policies
- **Health checks ignore the Host list**: `/healthz` always accepts loopback Hosts, so a custom `TAP_ALLOWED_HOSTS` does not break container probes
