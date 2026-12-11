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

`make docs` independently checks language pairs, local links, anchors and JSON examples. It is also included in make test.

make test runs Go race, vet, Vitest and strict types. make build collects notices, builds the extension, verifies production permissions and JS AST, cross-compiles Go and generates the ZIP in ignored dist.

make mcp generates `dist/cookie-tap-<version>.tgz` with six native platforms and no runtime downloads. The npm package is `cookie-tap`, its command is `cookie-tap`, and the template remains in npm/cookietap. Root version.json overrides the template manifest version during the build. Publishing to the public npm registry is enabled in the package configuration; building only generates files. Follow [npm publishing](npm-publishing.md) to upload manually.

make release builds the server, extension and MCP sequentially, then generates dist/SHA256SUMS. The manifest includes only this version's distribution files, project license and server notices. The extension ZIP, npm package and Docker image also include LICENSE.

## CI and draft releases

.github/workflows/ci.yml runs only when a v-prefixed version tag is pushed. Branch pushes, PRs and manual actions do not trigger it:

1. Go race/vet, frontend tests/types, bilingual documentation, npm audit and govulncheck.
2. Full distribution builds, isolated Chromium HTTP/MCP integration, startup and Docker acceptance.
3. Installation of the same MCP package on Linux, macOS and Windows, checking its checksum, attribution/license, stdio, shared relay and automatic shutdown.

Tags such as v0.0.1 and v0.0.1-alpha.1 are the CI version source. The workflow writes the complete version without v into the build checkout's version.json, so builds and native tests agree without changing the committed development version first. It uploads cookietap-distribution and creates a draft GitHub Release after all checks pass. Tags containing - mark the draft as a Pre-release, including on reruns. Maintainers review and publish the Release, then upload the same verified `.tgz` following the npm publishing guide. CI does not automatically publish npm packages or container images. No additional Secrets are required. Only the draft release job has contents: write; other jobs are read-only. External Actions are pinned to commit SHAs.

Run make mcp-smoke locally to reproduce package installation and lifecycle checks. An actual GitHub Actions run is required after repository creation to confirm hosted runner results.

## Isolated integration tests

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

Browser tests use temporary profiles and fictional Cookies, never personal profiles. Positive copies pregrant loopback only; a production manifest without pregrants verifies denial. Coverage includes real reads/writes, isolation, language sync, permissions, reconnect and lifecycle. make browser rebuilds the native test binary; run make build again for final artifacts. Startup tests use temporary directories/free ports, and container tests remove their temporary containers/volumes. Windows has cross-compilation only; see [Validation](validation.md).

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

Public Chinese documentation needs English counterparts and reciprocal language links. README contains introduction, quick start and entries only. The PRD remains a local Chinese file, excluded from Git, Docker and public documentation checks, with no English version maintained. Keep third-party legal terms in their original wording.

## Production checks

scripts/verify-extension.mjs checks version, optional permissions, resources, dynamic execution and remote imports. Production has no fixed host_permissions. Never put real Cookies/tokens in logs, audit or screenshots; use fictional fixtures.

scripts/licenses.mjs collects frontend/Go dependency notices for extension, server and Docker. CookieTap uses MIT with attribution to mokeyjay; redistribution must retain the copyright and permission notice. Third-party components retain their own terms. Store publishing has not been performed.
