# Implementation decisions

[简体中文](../implementation-decisions.md) | English · [Documentation](README.md)

The user authorized routine implementation choices to be recorded and reported after completion. This document contains no real credentials. Older dated sections describe historical changes; the current user guide and API reference describe current behavior.

## Scope and stack

- Go standard HTTP, coder/websocket and pure-Go SQLite; CGO_ENABLED=0 binary and Docker.
- TypeScript, Vite, React, shadcn/ui, Tailwind, MV3 and Chrome / Edge 116+.
- Local policy/key management, real on-demand Cookies, safe JSONPath, optional permissions, pause, audit, SQLite, Docker and verified packaging.
- At baseline, MCP, web storage and import/export were future features. The 2026-12-03 addition below implements MCP; the other features still have no partial UI entries.
- A local main repository was initialized with tested stage commits; no remote creation, push or store publishing.

## Requirement boundaries

- Browser means one extension profile with a locally stored browserId. Each key belongs to one browser and may bind several policies.
- Rules use Cookie metadata directly; domains ignore case without stripping leading dots or inferring target URL applicability.
- Pull always returns browser + results. One entry holds a raw string or one JSONPath node in value; array nodes are not flattened and JSON-looking raw strings remain strings.
- One trusted TAP_TOKEN is rotated through a generated value, deployment update and server restart. Old connections/routes expire globally; browsers update manually without resetting their access keys.
- Disconnect retains non-Cookie route metadata in memory. Grace is measured from disconnection rather than restarted for every request.
- Pause persists locally while keeping WS for status/audit. Revocation, reset, pause and connection replacement block undelivered old results.
- Audit is browser-scoped, retains deleted-key history and uses internal hashes. Memory keeps 2000 entries; SQLite persists.

## Safety and limits

- RE2JS provides linear-time regex without unsupported backreferences/lookaround; save rejects invalid syntax.
- JSONPath runs through a local parser, never eval, Function or scripts. It supports properties, quoted names, signed indices, unions, wildcards, recursion, signed slices and comparison/logical/existence filters. No function extensions, arithmetic or claim of full RFC 9535 compliance.
- JSONPath: 512 characters, 64 steps, 10000 visits. Pull: 1000 entries and 1 MiB extension JSON. Local limits: 128 policies, 256 keys/browser, 64 policies/key.
- Policy updatedAt participates in registration revisions; pause has a separate generation so a quick pause/resume cannot release old results.
- Production has optional host permissions only. Positive tests use copied manifests pregranting loopback in isolated Chromium profiles; production denial paths are tested separately.
- HTTP rejects webpage Origin. WS accepts extension Origin or no Origin for script clients, then authenticates the first frame.
- Connection, result, key and in-flight limits fail clearly rather than silently trimming credentials. Both local allowedOrigins and granted site scope must match.

## Validation approach

Commands and results are recorded in [Validation](validation.md). Simulated-client checks and actual browser tests are distinguished; a successful build is not a browser acceptance test.

## Details established during integration

- Official shadcn CLI generated the components; cn aliases were fixed to @/lib/utils and an unnecessary cn package removed.
- Saving connection settings changes URL, token and alias while preserving pause; only its dedicated control changes pause.
- WS callbacks install synchronously before storage awaits to avoid losing a fast local open event.
- auth.err plus WS 1008 / INVALID_TAP_TOKEN stops invalid-token retries.
- Chinese browser/policy names use Unicode character limits rather than UTF-8 byte limits.
- Testing is an explicit click, not a read on every input; background masks preview before UI delivery.
- Only the default Cookie store is used, without incognito or CHIPS enumeration.
- Health exposes readiness without credentials, browser or policy information.
- Caller IP is the TCP peer; arbitrary X-Forwarded-For is not trusted. Proxies can keep original-client logs.
- Third-party notices accompany distributions. CookieTap now uses MIT with attribution to mokeyjay, retaining the copyright and permission notice in source and packages.

## Light UI — 2026-11-29

Management and popup use a fixed shadcn neutral light theme, unaffected by OS dark mode. Official navigation, Sheet, tables, Select, forms, input addons, dialogs, alerts and empty states replace custom layouts. Unnecessary statistics cards, promotional text and subtitles were removed. Icon actions retain accessible labels and tooltips; keys start masked and reset to masked after regeneration. Sidebar state is page-local without SSR Cookies. Condition edits clear previews; stale asynchronous responses cannot overwrite current results.

## Sidebar and policy form — 2026-11-29

Collapsed brand/menu labels hide explicitly. Directional collapse control and version moved to the footer; mobile uses Sheet. Header/popup share a 44px pause/play Button indicating the next action. Default aliases prefer full UA Client Hints versions, then UA; custom aliases, identity and pause are preserved and initialization shares one identity.

Names/paths default to case sensitive; domains ignore case. Optional local case folding does not change browser Cookie semantics. References: [Cookies](https://httpwg.org/http-extensions/draft-ietf-httpbis-rfc6265bis.html#name-cookies), [path matching](https://www.rfc-editor.org/rfc/rfc6265.html#section-5.1.4).

Origin inference uses explicit hosts and match mode without broadening to unrelated substring matches. Manual overrides persist; Generate automatically restores tracking. Unresolvable keywords/regex require explicit scope rather than all-site access.

## Optional-permission fix — 2026-11-29

Generated *:// patterns were not covered by separately declared http:// and https:// patterns in Chrome's permission request validation. The production declaration became `*://*/*`, covering HTTP(S), while actual requests remain site-specific. No fixed host permission was added. Tests keep automatic scopes and verify the declaration. Manifest updates require extension reload. References: [permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions), [match patterns](https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns).

## Key names in logs — 2026-11-29

Registration includes names but never plaintext keys. Audit snapshots names so renaming, regeneration and deletion preserve history. Name substring filtering is forced to the authenticated browser; request-supplied browserId cannot widen scope. UI neither shows nor copies hashes. Older unnamed audit entries display Historical key; extra JSON fields require no SQLite schema migration.

## Startup and UI cleanup — 2026-11-29

start.sh / make start compile Go, default to loopback, generate/reuse a mode-600 token and keep binary/SQLite in ignored .local, with environment overrides and normal Ctrl+C shutdown. Logs/popup use key names and UI uses the key terminology consistently. Pause/Resume appears only while connected. At that stage, a shadcn Collapsible held path/value fields; the later Basic/Advanced change supersedes that layout.

## Connection failures and port diagnosis — 2026-11-29

Management/popup show explicit authentication/network reasons and invalid-token input state. Invalid credentials stop retries; network failures retain backoff. Saving settings asks the background to reconnect and waits for actual status instead of claiming connection success. Go binds before startup logs; occupied ports suggest another address without killing an unknown process. An identified old project go-run service at PID 9161 occupied 8787 and returned health 404; after verifying ownership it was stopped with SIGTERM and no test server was left behind.

## Ports and Cookie attributes — 2026-11-29

Go --port / -p overrides the listen port while retaining host; start.sh accepts positional, --port and --port= forms, within 1–65535. Pull adds expirationDate, size, httpOnly, secure, session, hostOnly, sameSite and storeId. Expiry uses Unix seconds/null for sessions; size counts UTF-8 original name/value rather than extracted data or headers.

## Policy-based writes — 2026-11-29

POST /api/v1/set routes Bearer keys to one browser and selects one bound policy by ID or unique name. allowWrite defaults off and is explicitly enabled in Advanced (formerly More). Domain/path/name/raw value/JSONPath/secondary conditions and real site permissions are all checked. Pause, disabled/expired/revoked keys or missing permission deny writes without remote prompts.

Only the default non-partitioned store is written. Omitted domain is host-only; explicit Domain Cookies need domain-wide scope, not exact subhost permission. Defaults: path /, SameSite lax, HttpOnly false, Secure follows HTTPS; omitted expiry is session, specified expiry must be future. Inputs are raw strings, without JSONPath reverse-edit, batch or delete. Name/value total is at most 4096 bytes and request 64 KiB.

Writes have no Singleflight or automatic resend. Post-dispatch failures may follow an actual write, so uncertain errors require reading before retry; no rollback is claimed. Audit adds pull/set operation and Cookie names but no values.

## Startup with server unavailable — 2026-11-29

Before WS, a credential-free health probe requires service=CookieTap, protocol=1. An unavailable server stays offline and retries; incompatibility has a separate message. Only health allows exact extension-Origin CORS; Cookie HTTP Origin restrictions and optional site permissions remain unchanged. Reconnect is background-owned. Actual extension errors are inspected with developer mode, including cold boot with saved settings while the server is down. A network race between probe and WS can still create native Chrome diagnostics; console is not suppressed to hide them.

## Basic / Advanced and preview — 2026-11-29

The common name stays above tabs. Basic contains domain, Cookie name and origins; Advanced contains path, value, write permission, JSONPath, decoding and secondary matching. Basic opens first; switching preserves state. Test uses FlaskConical. Background exposes only first/last five Unicode characters with ***** between; at ten or fewer, all is masked. Non-string JSON is serialized first. Real Pull/Set values are unchanged.

## Multi-policy Pull — 2026-11-29

No selector executes all enabled bound policies. ID/name selects within the key; duplicate names may select several, so IDs are precise. Unauthorized origins skip; duplicate Cookie hits across policies remain separate.

## Library icons and About — 2026-11-29

All UI icons use lucide-react. The hand-drawn PNG generator was removed; four Chrome PNG sizes and favicons render the same Lucide Cookie component through existing Playwright Chromium. Generated assets are committed; normal builds require no browser or extra raster library. About uses shadcn Card/Badge/Button/Separator, app name, version and a new-tab third-party notice link, with collapsed/mobile navigation and no unnecessary descriptive text.

## One version source — 2026-11-29

Root version.json feeds APP_VERSION, Vite manifest and ZIP naming. Private npm package/lock files have no duplicate version. Go embeds the same file; Docker copies it and removes a separate linker override. Direct builds and start.sh require no version flag. The existing development version stays unchanged. Build checks enforce matching source/manifest and Chrome-compatible formatting.

## Navigation, About state and languages — 2026-11-29

Navigation is Policies, Keys, Logs, Settings, About. Both HTML titles stay CookieTap. About uses Table for connection/access, sanitized server URL, alias, policy/key counts and last connection; registered count is — offline, never a stale online claim. Tokens and keys are not displayed.

Chinese defaults, with English selectable immediately in Settings. storage.local.language is independent of connection fields, does not submit drafts or trigger reconnect/read-generation changes. New storage events take precedence over stale initialization. Multiple pages/popup synchronize. t() covers dates, accessible names, tooltips, dialogs, errors and empty states. User data and protocol identifiers remain unchanged; server error messages are not localized by UI preference.

## Bilingual documentation — 2026-11-29

README.md is the Chinese entry, README.en.md English, with brief introduction/quick start/links only. User, API, deployment, development, privacy, decisions and validation are under docs with English in docs/en. Requirements now remain a local Chinese file for Agents, without public distribution or an English version. Public pages link reciprocally, defaulting to Chinese. Historical sections are records rather than current instructions. Original third-party legal wording is linked from both languages without translation; examples contain no real credentials.

## Local MCP and shared relay — 2026-12-03

- Local Agents default to an installed package using the official Go SDK over stdio. Existing Go HTTP / remote service and TAP_TOKEN remain available. New extension settings default to Local MCP; complete existing server configurations retain their mode.
- The user explicitly retained keys. Each MCP instance receives one manually configured COOKIETAP_KEY; tools cannot override it or expand its scope. get_status, pull_cookies and set_cookie reuse gateway policy, pause, key lifecycle, audit and no-write-retry semantics.
- The npm tarball includes six native Go platforms and a dependency-free Node launcher. It registers no system service and downloads no runtime binary. Only a local installable tgz is produced; nothing is published. The command is cookietap-mcp, and root version.json supplies the package version.
- Each host has an independent stdio process and reuses a shared loopback relay. The relay detaches from its starter's process group; a private control file, expiring leases and heartbeats manage it. Normal last disconnect starts a 30-second idle timeout; killed clients first wait up to 20 seconds for expiry. Surviving MCP processes can restart a crashed relay.
- The extension and relay mutually authenticate through random key challenges without separate TAP_TOKEN or pairing codes. Per-key registration proofs and request signatures bind the target key, connection nonce, complete body, timestamp and unique ID, rejecting replay and preventing low-privilege keys from impersonating another key's browser or permissions.
- Configured keys live temporarily in active relay memory for authentication/signing. Private files and SQLite audit contain no access key or Cookie value. Agent results can enter upstream model/host history, whose retention is controlled by that provider.
- Default port 17877 can be changed on both sides. POSIX control files use mode 600, directories 700. Control endpoints reject Origin, fixed Host prevents DNS rebinding, and Cookie APIs retain webpage-Origin denial.
- MCP must execute on the browser's computer. Cloud/container/SSH/WSL loopback networks are not automatically bridged; remote deployment retains the existing service mode.

## Unified npm package and command names — 2026-12-04

- The npm package, installed command, packaged launcher and native executable all use `cookie-tap`. MCP configuration copied from the extension uses `cookie-tap` for both the server name and command.
- Change command from `cookietap-mcp` to `cookie-tap` in old configuration. Access keys, protocols and relay data directories remain compatible. See [npm publishing](npm-publishing.md) for registry releases.
