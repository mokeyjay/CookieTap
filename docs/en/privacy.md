# Privacy Policy

[简体中文](../privacy.md) | English · [Documentation](README.md)

CookieTap is an open-source developer tool that **runs entirely on your machine or your own server**. Its author operates no data-collection server and includes no ads, telemetry, or analytics SDKs. CookieTap never collects, sells, or shares your Cookies, keys, or browsing history.

## Where Your Data Lives

| Data | Stored in | Notes |
| --- | --- | --- |
| Policies, keys, connection settings, language | This browser profile's local extension storage | No browser account sync; profiles stay isolated |
| Cookie values (reads & writes) | In-flight request memory only | Never cached or persisted by the extension or server |
| HTTP / remote server key registry | Server memory (hashes only) | Server never stores plaintext access keys |
| Local MCP access key | Your Agent host config + active relay memory | Used for local mutual verification; never written to relay state files or call logs |
| Call logs | Browser extension storage (IndexedDB, 1000 entries by default, adjustable in Settings; oldest entries are deleted first) | Records timestamp, key name, policy name, Cookie name, caller IP, status, and latency — **never Cookie values or plaintext keys** |

---

## When Cookies Are Accessed

- **Reads** happen only when you explicitly click **Test** or **Pick from browser** in a policy (the latter shows only names and domains), or when an Agent / script makes an authorized call with a valid key. Matching runs locally inside the extension; unauthorized sites are skipped, and pausing blocks new reads and discards undelivered results.
- **Masked previews**: **Test** masks values in the background before sending them to the UI (first and last 5 characters with `*****` in between; fully masked at 10 characters or fewer).
- **Writes**: Policies are read-only by default. A Cookie is written only when you explicitly enable **Allow Cookie writes** on a policy and every rule and site permission passes, targeting only the normal profile's default Cookie store.
- **Transport security**: Remote connections require `WSS`; plain `WS` is allowed only on local loopback (`127.0.0.1` / `localhost`).

> [!IMPORTANT]
> **Agent & Model Provider Retention**
> Complete Cookies returned over MCP or HTTP may enter your Agent's model context, tool logs, or provider conversation history. CookieTap cannot erase third-party logs — grant only the minimum scope to tools you trust and configure retention in your Agent host.

---

## Browser Permissions

CookieTap follows least privilege. It **never injects page scripts, never reads LocalStorage / SessionStorage, and never makes requests to third-party sites**:

- **Active tab**: Gets the current site's domain only when you open the extension popup, to prefill a new policy; page content is never read
- **Cookies**: Read authorized sites' Cookies, and write only when a policy explicitly allows it
- **Storage**: Keep your local policies, keys, and settings
- **Alarms**: Periodically check and recover background connections
- **Optional host permissions**: No broad site access requested at install — permissions are requested only when you save a policy for specific sites

You can revoke site permissions in browser settings, pause access, delete keys, or uninstall the extension to wipe all local config at any time.

---

## Third-party notices

- Extension notices: open **About → Third-party notices** in the extension, or view [THIRD_PARTY_NOTICES.txt](../../extension/public/THIRD_PARTY_NOTICES.txt)
- Server notices: view [third-party-server.txt](../third-party-server.txt) (or `/THIRD_PARTY_NOTICES.txt` inside the Docker image)

These license texts remain in their original wording without alteration or translation.
