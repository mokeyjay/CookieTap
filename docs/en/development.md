# Development Guide

[简体中文](../development.md) | English · [Documentation](README.md)

Want to hack on CookieTap, run the test suite, or contribute? Here's the project layout, commands, and conventions. If you just want to compile and install locally, see [Build from source](build-from-source.md).

## Project Layout

| Path | Responsibility |
| --- | --- |
| `cmd/cookietap` | HTTP server CLI, token generator, and healthcheck command |
| `cmd/cookietap-mcp`, `internal/mcpserver` | MCP stdio entry point and the three MCP tools |
| `internal/localrelay`, `npm/cookietap` | Shared local relay, mutual auth, and npm package template |
| `internal/gateway`, `internal/audit` | HTTP / WebSocket gateway, request routing, and audit storage |
| `extension/src` | Extension dashboard, popup, background worker, and policy engine |
| `version.json` / `version.go` | Single source of truth for version numbers |
| `scripts`, `tests` | Build scripts, icon generator, safety checks, and integration tests |
| `docs`, `docs/en` | Chinese docs and English counterparts |

## Common Build & Check Commands

See [Build from source](build-from-source.md) for prerequisites. Lockfiles point strictly to the official npm registry:

```sh
npm --prefix extension ci
make test
make build
make mcp
```

| Command | What it does |
| --- | --- |
| `make docs` | Verifies bilingual links, local links, anchors, and JSON examples |
| `make test` | Runs version tests, Go race & vet, frontend unit tests, TypeScript check, and doc checks |
| `make build` | Collects third-party notices, builds the extension, runs safety checks, cross-compiles Go, and zips the extension |
| `make mcp` | Builds `dist/cookie-tap-<version>.tgz` bundling all six native platforms |
| `make release` | Builds server, extension, and MCP package, then generates `dist/SHA256SUMS` |

All build outputs go into git-ignored `dist/`.

---

## Isolated Integration Tests

```sh
cd extension && npx playwright install chromium
cd .. && make browser
make mcp-browser
node tests/start.mjs
docker build -t cookietap:local .
node tests/docker.mjs
```

- **Fully isolated**: Browser tests launch fresh temporary Chromium profiles with fictional Cookies — personal browsers and real accounts are never touched
- **Broad coverage**: Live Cookie reads/writes, JSONPath, multi-browser isolation, language sync, permissions, reconnects, MCP concurrency, and crash recovery
- **Auto-cleaned**: Start script and Docker tests use temp directories, free ports, and temporary containers that clean up after themselves

> [!NOTE]
> `make browser` rebuilds a local test binary. Run `make build` again afterward if you're preparing release artifacts.

---

## CI & Releases

The [CI workflow](../../.github/workflows/ci.yml) runs on pull requests and `v*` version tags (ordinary branch pushes don't trigger it):

1. Runs Go/frontend tests, type checks, bilingual doc checks, and vulnerability scans
2. Builds all release artifacts and runs isolated HTTP, MCP, start-script, and Docker acceptance tests
3. Installs the exact same MCP tarball on Linux, macOS, and Windows to verify checksums, licenses, and lifecycle

On version tags, CI sets the build version from the tag, pushes container images to GHCR, and opens a draft GitHub Release (prerelease tags are marked Pre-release automatically).

---

## Versioning & Icons

- **Single version source**: Edit root `version.json` only — extension manifest, UI display, Go binaries, and package filenames all pick it up automatically
- **Format**: Three numeric segments with an optional prerelease suffix such as `-alpha.1`, `-beta.2`, or `-rc.1` (Chrome's numeric manifest version uses the first three segments while the display version keeps the suffix)

| Project version | Chrome version / display version | npm version |
| --- | --- | --- |
| `0.1.0` | `0.1.0` / `0.1.0` | `0.1.0` |
| `0.0.1-alpha.1` | `0.0.1` / `0.0.1-alpha.1` | `0.0.1-alpha.1` |

- **Regenerating icons**: The brand artwork lives in root `logo.png`. Run `npm --prefix extension run icons` after updating it to regenerate all extension PNGs and doc logos (commit the generated PNGs). Functional UI icons use `lucide-react` and UI primitives use `shadcn/ui`.

---

## Localization, Docs & Safety Checks

- **Bilingual UI**: Defaults to Simplified Chinese with instant English switching stored per browser without reconnecting. Add English translations for every new UI label, accessible name, tooltip, confirmation, and error; use placeholders for dynamic values and never translate user-created policy or key names.
- **Bilingual docs**: Every guide in `docs/` needs an English counterpart in `docs/en/` with reciprocal links at the top. Keep README friendly and concise, putting advanced details in `docs/`. Keep third-party legal notices untranslated.
- **Production checks**: Builds automatically verify versions, optional-only permissions, and scan output JS to confirm zero dynamic code execution or remote imports. Always use fictional data for tests and screenshots — never commit real Cookies or tokens.
