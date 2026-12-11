# Validation record

[简体中文](../validation.md) | English · [Documentation](README.md)

## Stage 1: requirements and initialization

Started from a directory containing only prd.md and initialized a local main repository. The final stack was fixed to Go and TypeScript + Vite + React + shadcn/ui. Decisions were recorded locally; no remote repository or push was created.

## Stage 2: Go gateway and audit

Go race tests passed for browser routing, arrays/empty values, pause/revocation of in-flight reads, grace reconnect, connection replacement, timeout, Origin rules, token authentication, cross-browser registration/log isolation and Singleflight. SQLite reopening/filtering and the 2000-entry memory ring passed, as did go vet and native build.

## Stage 3: engine and management UI

Official shadcn/Radix components were integrated. Thirty extension tests passed for matching, origins, regex, JSONPath selection/filtering/slicing, script rejection, non-flattened arrays, empty values, decoding, key generation and encrypted remote URLs. Strict types/build passed. A recursive traversal reverse mutation was fixed with order/value regression coverage. Actual browser validation followed separately.

## Stage 4: real browser and containers

Temporary Playwright Chromium profiles and fictional Cookies exercised real HTTP Set-Cookie including HttpOnly → Chrome Cookie API → local policy → WS → Go HTTP, confirming JSON and no-store. Array nodes stayed in one value, multiple nodes became multiple results, and previews were background-masked.

Policy/key creation/editing, popup pause/resume, preserving pause on save, reset/delete and deleted-key history passed. Two profiles routed distinct Cookies and logs; a third production manifest with no grants returned empty silently. Token replacement invalidated every old route; manual updates restored valid keys and preserved SQLite history. Repeated reconnects, over-30-second MV3 keepalive, close/offline/503 and same-profile restart passed. Audit contained no fixture values, plaintext keys or TAP_TOKEN.

Desktop/390px screenshots showed no overflow or JS errors. AST and optional-permission checks passed. Docker scratch, UID 65532, read-only root, real WS/HTTP, health and persistent SQLite volume passed. The fixture was corrected to re-read random host port mappings after restart; product Compose uses a fixed port.

## Verification boundaries

- Real extension tests use isolated Chromium, not the user's daily Chrome / Edge profiles.
- Positive copies pregrant loopback; production no-grant denial is separate. Native permission allow/deny was verified in stage 8. Store installation/publication was not performed.
- macOS and Docker/Linux ran; Windows was cross-compiled, not run on Windows hardware.
- MCP, web storage and import/export remain future scope. JSONPath/RE2 limitations are documented in API and decisions.

## Stage 5: delivery build

Go race/vet, thirty extension tests, strict types and production builds passed after formatting. macOS ARM64, Linux AMD64/ARM64 and Windows AMD64 artifacts had the expected formats; Linux ELF files were static and native macOS version ran. ZIP matched dist/extension file-for-file, had no fixed site permissions and included notices. SHA256SUMS and server/extension/Docker notices were provided with build instructions, API, privacy and decisions.

## Stage 6: light shadcn UI — 2026-11-29

make test/build and thirty extension tests passed. Isolated Chromium covered sidebar/mobile navigation, keyboard Select, policy/key dialogs, preview clearing, key masking, reset/delete confirmation and popup pause. Real Cookie/JSONPath/isolation/permission/token/keepalive/restart regressions passed without JS errors. Forced OS dark mode remained light; 390px page/dialog screenshots had no overflow. AST, ZIP consistency, notices and hashes passed. Docker used stage 4 results without rerunning.

## Stage 7: sidebar and defaults — 2026-11-29

Forty extension tests covered UA naming, full Client Hints version priority/fallback, aliases, concurrent identity initialization and origin inference. Browser checks passed for default versioned aliases, hidden collapsed text, visible footer version in both states, mobile navigation, shared pause/resume controls at least 44px high and preserving pause on settings save. Generated scopes followed domains, manual overrides persisted, and incomplete keywords did not infer all-site access. Case defaults, full regressions, screenshots, ZIP and hashes passed; Docker was not repeated.

## Stage 8: save-and-authorize fix — 2026-11-29

The original wildcard permission error was reproduced with generated *://127.0.0.1/* scope. Fresh production-manifest profiles without pregrants used fictional cookietap-allow.test and cookietap-deny.test scopes: the native Allow path saved with permission true, Deny saved with permission false and a later grant action. No real site/personal profile was used. Automated scopes no longer substituted HTTP manually. Forty tests, Go race/vet, strict types, production and full browser regressions passed. ZIP/manifest/hashes were updated; existing installs needed reload.

## Stage 9: names, buttons and startup script — 2026-11-29

Go checks passed for persisted key-name snapshots, browser-scoped name filters, ignored forged browserId and deleted-key history. start.mjs passed outside-project startup, paths with spaces, compile, mode-600 token reuse, environment override without overwriting saved token, SQLite, WS authentication and normal SIGTERM. Browser verified names/filtering, no hash-copy action, hidden offline/auth-failure controls, pause and the historical More panel. Forty tests, types, production checks, cross-build, ZIP, screenshots and hashes passed; Docker was not repeated.

## Stage 10: connection feedback and occupied ports — 2026-11-29

Port 8787 was confirmed to belong to old project go-run PID 9161; health returned 404. After verifying its directory/executable, SIGTERM released the port without affecting unrelated services. Invalid TAP_TOKEN showed auth_error, explanatory management/popup alerts, aria-invalid and hidden pause; correction recovered. An HTTP-only incompatible fixture showed the proper error and recovery. Occupied-port startup returned nonzero with an alternative address and no false startup log. Normal script/auth/SQLite/shutdown and all forty tests/build/browser regressions passed; Docker was not repeated.

## Stage 11: port options and attributes — 2026-11-29

start.sh --port, --port= and positional ports actually started with matching terminal/listener addresses and authenticated WS. Invalid/overridden port Go tests passed. Real Cookies verified path, HttpOnly, Secure, Session, HostOnly, SameSite, expiry and size; unit tests checked UTF-8 size and preservation after JSONPath.

## Stage 12: policy writes and cold start — 2026-11-29

Fifty-four extension tests, Go race/vet and strict types passed. Server tests covered selectors, duplicate-name denial, read-only default, distinct unmerged writes, cancellation before dispatch, uncertain timeout, pause and value-free audit. Real Chromium enabled a writable policy and wrote through HTTP → WS → chrome.cookies.set; Cookie API and Pull confirmed value/flags/expiry. Default read-only, name/path bounds, unbound policy, pause and missing permissions denied writes.

Developer mode confirmed empty runtimeErrors/manifestErrors while the server was down, including cold boot with saved configuration. Recovery, auth feedback, token rotation and >30s keepalive passed. A no-grant manifest could probe health but could not read/write sites. Go verified health extension CORS while Cookie HTTP Origin restrictions remained. Full regressions, no-plaintext audit, builds and artifacts passed; Docker was not rerun and no personal Cookies were used.

## Stage 13: Basic/Advanced and preview — 2026-11-29

Sixty-four extension tests and strict types passed, adding long/short, Unicode and serialized object/array masking. Chromium verified grouping, preserved path/value/JSONPath/write settings when switching tabs and Test on both tabs. Preview showed first/last five characters; direct background RPC was also masked. Multi-node preview omitted full values; desktop/advanced/mobile screenshots were inspected. Full Cookie/lifecycle/isolation/permission/auth/cold-start/token/keepalive regressions passed without audit plaintext. Production builds, ZIP consistency and hashes passed; Docker was not repeated.

### Multi-policy Pull check

A key bound to raw and JSONPath policies returned three entries by default: one raw and two nodes. ID filtering returned one; name filtering returned two. Disabling the JSONPath policy reduced default results to one, reenabling restored three. Selection stayed within the key's enabled scope.

## Stage 14: icons, About and version — 2026-11-29

### Library icons

The hand-drawn generator was replaced with Lucide Cookie rendering at 16/32/48/128px. Toolbar, manifest and favicons use it. Generation ran and the 128px image was inspected. UI source scanning found no custom SVG shapes.

### About

Chromium verified About access in collapsed navigation, active state and a readable new-tab notice link. At 390px the drawer closed, version remained visible and no horizontal overflow appeared. Both screenshots were inspected.

### One version

Go race/vet, sixty-four extension tests/types passed. Source JSON, built manifest, native version, sidebar and About agreed. Offline npm ci dry-run accepted the versionless private package lock. A rebuilt Docker image reported the same version and passed scratch/non-root/read-only/WS/HTTP/health/SQLite restart checks. Full browser regressions and no-plaintext audit passed. ZIP matched build files and PNG dimensions; cross-platform artifacts and hashes were refreshed.

## Stage 15: navigation, About status and languages — 2026-11-29

make test/build passed Go race/vet, sixty-eight extension tests, types and production checks. Language tests cover Chinese default, unknown-language fallback, preserving user placeholders, save failure and initial-read/update races.

Chromium checked Chinese/English navigation, Basic/Advanced, translated errors, notices, popup synchronization and persisted preference on reload. Switching neither reconnects nor loses draft settings. Both HTML titles stay CookieTap. About showed correct online/paused/offline status, no stale offline registered count and no token; English/About/form/390px Settings screenshots had no overflow. Full Cookie bounds, keys, isolation, permission, auth, cold boot, rotation, heartbeat and restart passed with no audit plaintext. Server code was unchanged; Docker evidence is stage 14.

## Stage 16: bilingual API and user documentation — 2026-11-29

README now contains introduction, quick start and entry links only. Chinese is default. User, API, deployment, development, privacy, requirements, decisions and validation have English counterparts and reciprocal links; original legal notices stay unchanged.

make docs passed ten document pairs, 91 local links/anchors and sixteen JSON / curl body examples, and is included in make test. External links were not probed over the network. Parameters, defaults, fields, time units, selectors, multi-policy behavior and errors were cross-checked against HTTP/WS and extension write code. Documentation distinguishes TAP_TOKEN/access keys and requires reading after SET_STATUS_UNKNOWN before retrying.

## Stage 17: local MCP package and shared relay — 2026-12-03

- make test/build passed full Go race/vet, seventy-two extension tests, TypeScript and production permission/AST checks. New Go coverage includes mutual authentication, replay/reflection denial, private control endpoints, lease release/shutdown races, per-key registration proof and cross-key request signatures.
- The npm tarball was installed into a temporary directory. Version, stdio initialization, tool discovery, text/structuredContent and actual browser HttpOnly Cookie reads/writes passed. Tools expose no key override; wrong keys, unbound policies and read-only writes were rejected.
- Isolated Chromium rejected a fake relay's invalid proof and racing auth.ok. Even a fake relay holding a read-only key could not sign another key's write request; the real Cookie remained unchanged.
- Multiple hosts shared one relay. The original starter exited while another host continued reading/writing. Pause, disable, expiry, recovery and changed allowed origins followed existing rules. After the relay was killed, surviving MCP restarted it and the extension reconnected, retaining SQLite history.
- Final stdin EOF exited MCP normally, and the relay reclaimed itself after the test's two-second idle delay. POSIX directory/control modes were 700/600. No fixture key or Cookie value appeared in state files, audit or stderr.
- Six native targets cross-compiled: macOS, Linux and Windows on x64/arm64. The tarball contains executables with execution permission and notices. All sixteen extension ZIP files match the build directory, and SHA256SUMS includes the new tgz.
- Bilingual checks passed eleven pairs, 117 local links and twenty-two JSON examples. The inspected MCP Settings screenshot needs no TAP_TOKEN. Existing HTTP real read/write, two-profile, localization, cold boot, rotation and heartbeat regression passed.
- No registry publishing, personal MCP configuration edit, everyday-browser installation or Git commit was performed. Actual MCP/browser tests used isolated macOS; Linux/Windows have cross-compilation only, without device interaction. Docker runtime acceptance was not repeated this round.

## Stage 18: Open-source license, dependency updates and CI (2026-12-04)

- Go baseline, Docker and development documentation now use 1.27.4. Used Go dependencies and test dependencies were updated; module verification and tidy diff checks passed. govulncheck reports zero vulnerabilities, resolving the previous standard-library advisory.
- Frontend dependencies were resolved and installed from the official npm registry. All 203 tarball URLs use registry.npmjs.org; npm outdated reports no pending updates and npm audit reports zero vulnerabilities.
- CookieTap uses MIT, Copyright (c) 2026 mokeyjay. The extension ZIP, npm package, standalone distribution directory and Docker image retain LICENSE. npm author/license metadata and the packaged license were checked.
- make test passed Go race/vet, 72 frontend tests, TypeScript and 11 bilingual document pairs. Full isolated HTTP/MCP browser, startup and Docker acceptance passed without personal profiles.
- make release passed four server cross-compilation targets, six MCP targets and the extension ZIP. All six MCP executables were confirmed to use Go 1.27.4. All nine generated SHA256SUMS entries match, and the extension ZIP matches its build directory.
- The new native MCP smoke script passed on macOS ARM64: package checksum, real npm installation, attribution/license, stdio, tool discovery, shared relay and automatic shutdown.
- GitHub Actions includes tests/audits, integration, three-platform native smoke tests and tagged draft Releases. External Actions are pinned to commit SHAs; actionlint passed. No remote repository or hosted runner execution exists yet. Native Linux/Windows smoke results await the first CI run. No publishing or Git commit was performed.

## Stage 19: fixes from the release review — 2026-12-11

- The Go baseline, Docker build image and bilingual environment requirements now use 1.27.5. Local Go 1.27.5 reports zero vulnerabilities with govulncheck; module verification and tidy diff checks passed.
- Browser grants now support `*://*/*`, `https://*/*`, `http://*/*` and `<all_urls>` through shared parsing for reads and writes. Policy allowlists still require specific domains. HTTP grants cannot read Secure Cookies, and exact-host policies cannot write Domain Cookies affecting the parent domain.
- Regression tests first reproduced failed reads/writes under all-host grants and zombie relay children during concurrent MCP startup on the old implementation. make test then passed Go race/vet, 85 extension tests, TypeScript and bilingual documentation checks with the fixes.
- Relay children are reaped with asynchronous Wait without blocking MCP hosts or interrupting the shared relay. Native smoke now covers 12 concurrent cold starts and concurrent recovery after a forced relay termination. On macOS ARM64, while MCP parents remained alive, only one running relay child remained, with no zombies; final automatic shutdown passed. Existing three-platform CI runs this smoke script. Updated native Linux/Windows regressions were not executed in this round.
- The isolated Chromium MCP fixture actually grants all-host access and verifies live reads/writes inside the policy, empty reads and denied writes outside it, invalid proofs, cross-key forgery rejection, expiry during permission queries, shared relay behavior, pause/revocation and crash recovery. The production manifest still declares only optional host permissions.
- Full HTTP browser regression, startup script acceptance, and the Go 1.27.5 Docker build/container checks passed. Audits contained no Cookie values or plaintext credentials, and no personal browser profiles were accessed.
- make release regenerated the extension ZIP, npm package and checksum manifest. All 11 server/MCP native binaries were confirmed to use Go 1.27.5; all nine SHA256 entries and extension ZIP files matched. Third-party notices were regenerated. No Git commit, npm publication or image publication was performed.
