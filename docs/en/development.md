# Development

[简体中文](../development.md) | English · [Documentation](README.md)

## Layout and builds

| Path | Purpose |
| --- | --- |
| cmd/cookietap | Go CLI, startup and health commands |
| cmd/cookietap-mcp, internal/mcpserver | Official Go SDK stdio entry and three MCP tools |
| internal/localrelay, npm/cookietap | Shared relay, mutual key authentication, npm launcher and package template |
| internal/gateway, internal/audit | HTTP / WS, routing, read/write dispatch, audit |
| extension/src | React dashboard, popup, background and policy engine |
| extension/manifest.json | Versionless manifest template |
| version.json / version.go | Single version source and Go embedding |
| scripts, tests | Builds, icons, notices, checks and isolated integration tests |
| docs, docs/en | Chinese documentation and English counterparts |

Use Go 1.27.5+, Node.js 22.12+, npm, Python 3 and Chrome / Edge 116+. Go-only builds need no frontend tools. Both root and extension/.npmrc use the official npm registry; the lockfile has no third-party mirror URLs.

```sh
npm --prefix extension ci
make test
make build
make mcp
```

| Command | What it does |
| --- | --- |
| `make docs` | Checks language pairs, local links, anchors and JSON examples |
| `make test` | Runs version tests, Go race / vet, frontend tests, types and documentation checks |
| `make build` | Collects notices, builds the extension, checks permissions and JS AST, cross-compiles Go and creates the extension ZIP |
| `make mcp` | Creates `dist/cookie-tap-<version>.tgz` with six native platforms and no runtime downloads |
| `make release` | Builds the server, extension and MCP, then generates this version's `dist/SHA256SUMS` |

Outputs go to ignored `dist/`. The npm template is in `npm/cookietap`; its package and command are both `cookie-tap`, with the version injected from root `version.json`. Builds only create files; follow [npm publishing](npm-publishing.md) to upload manually. Distribution packages include the project license and relevant third-party notices.

## CI and draft releases

The [CI workflow](../../.github/workflows/ci.yml) runs these checks for PRs and v-prefixed version tags. Ordinary branch pushes and manual actions do not trigger it:

1. Go race/vet, frontend tests/types, bilingual documentation, npm audit and govulncheck.
2. Full distribution builds, isolated Chromium HTTP/MCP integration, startup and Docker acceptance.
3. Installation of the same MCP package on Linux, macOS and Windows, checking its checksum, attribution/license, stdio, shared relay and automatic shutdown.

Tag builds use the tag as the version source: `v0.1.0-beta.1` writes `0.1.0-beta.1` into the build checkout's `version.json`. PR builds keep the committed development version.

Successful checks upload `cookietap-distribution`. Version tags also trigger GHCR image publishing and a draft GitHub Release; prerelease tags mark the draft as a Pre-release. Maintainers review and publish the Release, then manually upload the same verified npm `.tgz`. CI does not publish to npm automatically.

CI uses GitHub's built-in token without extra Secrets. The image job has `packages: write`, the draft Release job has `contents: write`, and other permissions are read-only. External Actions are pinned to commit SHAs. Configured checks are not proof of passing; use the matching Actions run as evidence. Run `make mcp-smoke` locally to check MCP installation and lifecycle.

## Isolated integration tests

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

Browser tests use temporary profiles and fictional Cookies. Positive copies pregrant loopback only; the production manifest verifies denial without permissions. Coverage includes reads/writes, isolation, language sync, permissions, reconnect and lifecycle. `make browser` rebuilds the test binary; run `make build` again when preparing release artifacts.

Startup tests use temporary directories and free ports. Container tests clean up temporary containers and volumes. CI includes native Windows installation checks; see [Validation](validation.md) for historical verification scope.

make mcp-browser additionally checks real npm installation, stdio, a fake relay racing authentication, wrong keys, policy boundaries, shared processes, pause/revocation/expiry, crash recovery, value-free audit and idle exit. It uses temporary ports/state and never installs globally or edits personal MCP configuration.

## Version and icons

The root version.json holds the local development version; CI overrides this build input from its tag. Versions have exactly three numeric parts, optionally followed by -alpha.1, -beta.2, -rc.1 or another prerelease suffix. Numeric parts are at most 65535, have no leading zeros and cannot all be zero. The UI, Go executables and ZIP/tgz filenames retain the full version.

Chrome manifest.version uses the three numeric parts; version_name retains the full version. npm metadata, Go executables and package filenames use that same full version directly, without a fourth-part mapping. Stable npm releases use `latest`; prereleases use `next`. A package name and version combination cannot be published twice.

| Project version | Chrome version / version_name | npm metadata version |
| --- | --- | --- |
| 0.1.0 | 0.1.0 / 0.1.0 | 0.1.0 |
| 0.0.1-alpha.1 | 0.0.1 / 0.0.1-alpha.1 | 0.0.1-alpha.1 |

The root `logo.png` is the brand source. Run `npm --prefix extension run icons` with installed Chromium to remove faint specks in transparent areas, center the artwork and export 16, 32, 48 and 128 px extension icons, a 256 px UI logo and a 512 px documentation logo. These assets serve the sidebar, popup, About page, favicons, extension manifest and both READMEs. Commit generated PNGs; normal builds need no browser. Keep lucide-react for functional icons and shadcn/ui for interaction components.

## Localization and docs

extension/src/lib/i18n.ts uses Chinese messages as keys for English translations, t(), subscriptions and persistence. Default is zh-CN, English en. The preference is storage.local.language, separate from connection settings, so changing it neither changes read state generations nor reconnects. Pages load it before rendering and synchronize through storage events.

Cover text, aria-labels, tooltips, empty states, confirmations and errors. Use placeholders; preserve user-defined policy/key names. Dates follow locale, HTML lang updates and title remains CookieTap. Manifest metadata uses public/_locales/zh_CN and en.

Public Chinese documentation needs English counterparts and reciprocal language links. README explains the purpose, main features and quick start; detailed instructions belong in `docs/`. The PRD remains a local Chinese file, excluded from Git, Docker and public documentation checks, with no English version maintained. Keep third-party legal terms in their original wording.

## Production checks

scripts/verify-extension.mjs checks version, optional permissions, resources, dynamic execution and remote imports. Production has no fixed host_permissions. Never put real Cookies/tokens in logs, audit or screenshots; use fictional fixtures.

scripts/licenses.mjs collects frontend/Go dependency notices for extension, server and Docker. CookieTap uses MIT with attribution to mokeyjay; redistribution must retain the copyright and permission notice. Third-party components retain their own terms.
