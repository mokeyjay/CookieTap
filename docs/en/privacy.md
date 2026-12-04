# CookieTap privacy

[简体中文](../privacy.md) | English · [Documentation](README.md)

CookieTap is for personal developer use. Its developer operates no collection endpoint and does not collect, sell or share Cookies, keys, history or other personal data. No telemetry, ads or analytics SDK is included.

## Local data

Policies, origin allowlists, access keys, server URL, TAP_TOKEN, browser identity, pause state and language preference stay in this profile's extension storage.local without account sync. Temporary connection information uses storage.session. Cookie values are not cached or persisted by the extension.

## Reads

Reads happen only on a valid-key request under configured policies and site permissions, or explicit policy Test. The official Cookie API supplies data and matching runs locally. Unauthorized scopes are skipped; pause blocks new reads and discards undelivered results.

Background masks previews before sending them to the management page: first/last five characters with ***** between, fully masked at ten or fewer. JSONPath objects/arrays are serialized first. Actual matching values go only to the configured self-hosted server. Remote addresses require WSS, loopback permits WS. Agents should use HTTPS remotely.

## Writes

Policies default to read only. After explicit write permission, a bound-key holder may submit one raw Cookie. The extension verifies policy, site access and pause state before the Chrome Cookie API writes to the default non-partitioned store. Values remain in request memory and are never audited.

## Server data

In-memory gateway routes contain SHA-256 key hashes and browser associations. HTTP / remote mode stores no plaintext keys or Cookie values. Cookie references exist only during in-flight requests and are released afterward; there is no offline cache.

For local MCP, the host supplies COOKIETAP_KEY and may persist its configuration. The shared relay temporarily holds plaintext keys in active memory leases for mutual HMAC challenge authentication; the extension never sends plaintext keys to it. Private control files contain relay address, version, PID and a control credential, without access keys or Cookies. SQLite audit defaults to the user config directory, and the relay exits automatically after MCP clients close. See the [MCP guide](mcp.md) for paths and lifecycle.

MCP returns complete authorized Cookies to the Agent. They may enter model context, tool records and conversation history retained by its provider. Manage retention in that host; CookieTap cannot delete third-party history.

Audit contains time, browser identity, key hash/name, operation, matching policy names, Cookie names, caller IP, User-Agent, status and latency. It contains no plaintext key, Cookie value or extracted value. Memory mode retains 2000 entries; users may configure their own SQLite file. Deleting a key keeps history; storage retention is controlled by the user.

## Permissions

- cookies: read authorized sites and write when a policy explicitly permits it.
- storage: local policies, keys and configuration.
- alarms: connection checks and recovery.
- optional_host_permissions: site access granted on demand.

No webpage scripts are injected. The extension does not read LocalStorage / SessionStorage or send downstream website requests. Revoke site access, pause, disable/delete keys or uninstall to clear local configuration.

## Third-party notices

About → Third-party notices opens bundled [THIRD_PARTY_NOTICES.txt](../../extension/public/THIRD_PARTY_NOTICES.txt). Server notices are [third-party-server.txt](../third-party-server.txt), and `/THIRD_PARTY_NOTICES.txt` in Docker. These legal texts retain their original wording, shared by both documentation languages; license terms are not rewritten or translated.
